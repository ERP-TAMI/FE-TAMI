import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { productionPlanApi } from "@/api/productionPlan.api";
import { productionPlanKeys } from "@/api/productionPlan.keys";
import { classifyDayHealthClient } from "@/lib/productionPlanCalc";
import type {
  BatchProductionPlansInput,
  CreateProductionPlanInput,
  ExportFormat,
  ForecastScenarioInput,
  ProductionPlanView,
  ProductionPlansListResponse,
  ProductionPlansQuery,
  RedistributePlanInput,
  TransferWorkshopInput,
  UpdatePlanActualsInput,
  UpdatePlanDaysInput,
  UpdateProductionPlanInput,
} from "@/types/productionPlan";

export function useMyProductionScope(enabled = true) {
  return useQuery({
    queryKey: productionPlanKeys.myScope(),
    queryFn: () => productionPlanApi.getMyScope(),
    enabled,
    staleTime: 60_000,
  });
}

export function useScopedWorkshops(
  params?: { year?: number; month?: number; includeInactive?: boolean },
  enabled = true,
) {
  return useQuery({
    queryKey: productionPlanKeys.workshops(params),
    queryFn: () => productionPlanApi.listWorkshops(params),
    enabled,
  });
}

export function useEligiblePoProducts(
  params: { search?: string; onlyUnallocated?: boolean; page?: number; limit?: number },
  enabled = true,
) {
  return useQuery({
    queryKey: productionPlanKeys.poProducts(params),
    queryFn: () => productionPlanApi.searchPoProducts(params),
    enabled,
  });
}

export function useProductionPlans(query: ProductionPlansQuery, enabled = true) {
  return useQuery({
    queryKey: productionPlanKeys.list(query),
    queryFn: () => productionPlanApi.list(query),
    enabled,
  });
}

export function useProductionPlanDetail(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: productionPlanKeys.detail(id ?? ""),
    queryFn: () => productionPlanApi.getById(id!),
    enabled: Boolean(id) && enabled,
  });
}

export function useProductionPlanMutations() {
  const queryClient = useQueryClient();

  const invalidatePlans = () => {
    void queryClient.invalidateQueries({ queryKey: productionPlanKeys.lists() });
    void queryClient.invalidateQueries({ queryKey: productionPlanKeys.details() });
    void queryClient.invalidateQueries({ queryKey: [...productionPlanKeys.all, "workshops"] });
    void queryClient.invalidateQueries({ queryKey: [...productionPlanKeys.all, "po-products"] });
  };

  const createPlan = useMutation({
    mutationFn: (input: CreateProductionPlanInput) => productionPlanApi.create(input),
    onSuccess: invalidatePlans,
  });

  const batchUpsertPlans = useMutation({
    mutationFn: (input: BatchProductionPlansInput) => productionPlanApi.batchUpsert(input),
    onSuccess: invalidatePlans,
  });

  const updatePlan = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateProductionPlanInput }) =>
      productionPlanApi.update(id, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(productionPlanKeys.detail(updated.id), updated);
      invalidatePlans();
    },
  });

  const patchPlanInListsCache = (updatedPlan: ProductionPlanView) => {
    queryClient.setQueriesData<ProductionPlansListResponse>(
      { queryKey: productionPlanKeys.lists() },
      (old) => {
        if (!old) return old;
        const exists = old.items.some((p) => p.id === updatedPlan.id);
        if (!exists) return old;
        return {
          ...old,
          items: old.items.map((p) => (p.id === updatedPlan.id ? updatedPlan : p)),
        };
      },
    );
  };

  const updatePlanDays = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdatePlanDaysInput }) =>
      productionPlanApi.updateDays(id, input),
    onMutate: async ({ id, input }) => {
      await queryClient.cancelQueries({ queryKey: productionPlanKeys.lists() });
      const previous = queryClient.getQueriesData<ProductionPlansListResponse>({
        queryKey: productionPlanKeys.lists(),
      });
      const updates = input.updates ?? [];
      if (updates.length > 0) {
        queryClient.setQueriesData<ProductionPlansListResponse>(
          { queryKey: productionPlanKeys.lists() },
          (old) => {
            if (!old) return old;
            const todayVN = old.meta.todayVN;
            const nextLoad = { ...old.summary.workshopDailyLoad };
            const nextItems = old.items.map((plan) => {
              if (plan.id !== id) return plan;
              const dayMap = new Map(plan.days.map((d) => [d.planDate, { ...d }]));
              for (const u of updates) {
                const prevDay = dayMap.get(u.planDate);
                const prevPlanned = prevDay?.plannedQuantity ?? 0;
                const actualQty = prevDay?.actualQuantity ?? 0;
                const { rate, health } = classifyDayHealthClient(
                  u.planDate,
                  u.plannedQuantity,
                  actualQty,
                  todayVN,
                );
                dayMap.set(u.planDate, {
                  planDate: u.planDate,
                  plannedQuantity: u.plannedQuantity,
                  actualQuantity: actualQty,
                  isManualOverride: Boolean(u.isManualOverride),
                  rate,
                  health,
                });
                const ws = nextLoad[plan.workshopId];
                if (ws) {
                  const prevEntry = ws.byDate[u.planDate] ?? {
                    totalPlanned: 0,
                    totalActual: 0,
                    isOverCapacity: false,
                  };
                  const nextTotalPlanned = Math.max(
                    0,
                    prevEntry.totalPlanned - prevPlanned + u.plannedQuantity,
                  );
                  nextLoad[plan.workshopId] = {
                    ...ws,
                    byDate: {
                      ...ws.byDate,
                      [u.planDate]: {
                        ...prevEntry,
                        totalPlanned: nextTotalPlanned,
                        isOverCapacity: ws.dailyCapacity > 0 && nextTotalPlanned > ws.dailyCapacity,
                      },
                    },
                  };
                }
              }
              return {
                ...plan,
                days: [...dayMap.values()].sort((a, b) => a.planDate.localeCompare(b.planDate)),
              };
            });
            return {
              ...old,
              items: nextItems,
              summary: { ...old.summary, workshopDailyLoad: nextLoad },
            };
          },
        );
      }
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      ctx?.previous.forEach(([key, data]) =>
        queryClient.setQueryData<ProductionPlansListResponse | undefined>(key, data),
      );
    },
    onSuccess: (updatedPlan) => {
      patchPlanInListsCache(updatedPlan);
      invalidatePlans();
    },
  });

  const updatePlanActuals = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdatePlanActualsInput }) =>
      productionPlanApi.updateActuals(id, input),
    onMutate: async ({ id, input }) => {
      await queryClient.cancelQueries({ queryKey: productionPlanKeys.lists() });
      const previous = queryClient.getQueriesData<ProductionPlansListResponse>({
        queryKey: productionPlanKeys.lists(),
      });
      const entries = input.entries ?? [];
      if (entries.length > 0) {
        queryClient.setQueriesData<ProductionPlansListResponse>(
          { queryKey: productionPlanKeys.lists() },
          (old) => {
            if (!old) return old;
            const todayVN = old.meta.todayVN;
            let summaryActualDelta = 0;
            const nextLoad = { ...old.summary.workshopDailyLoad };
            const nextItems = old.items.map((plan) => {
              if (plan.id !== id) return plan;
              const dayMap = new Map(plan.days.map((d) => [d.planDate, { ...d }]));
              let planActualDelta = 0;
              for (const entry of entries) {
                const prevDay = dayMap.get(entry.planDate);
                const prevActual = prevDay?.actualQuantity ?? 0;
                const plannedQty = prevDay?.plannedQuantity ?? 0;
                const delta = entry.actualQuantity - prevActual;
                planActualDelta += delta;
                summaryActualDelta += delta;
                const { rate, health } = classifyDayHealthClient(
                  entry.planDate,
                  plannedQty,
                  entry.actualQuantity,
                  todayVN,
                );
                dayMap.set(entry.planDate, {
                  planDate: entry.planDate,
                  plannedQuantity: plannedQty,
                  actualQuantity: entry.actualQuantity,
                  isManualOverride: prevDay?.isManualOverride ?? false,
                  rate,
                  health,
                });
                const ws = nextLoad[plan.workshopId];
                if (ws) {
                  const prevLoadEntry = ws.byDate[entry.planDate] ?? {
                    totalPlanned: 0,
                    totalActual: 0,
                    isOverCapacity: false,
                  };
                  nextLoad[plan.workshopId] = {
                    ...ws,
                    byDate: {
                      ...ws.byDate,
                      [entry.planDate]: {
                        ...prevLoadEntry,
                        totalActual: Math.max(0, prevLoadEntry.totalActual + delta),
                      },
                    },
                  };
                }
              }
              return {
                ...plan,
                totalActualQuantity: Math.max(0, plan.totalActualQuantity + planActualDelta),
                days: [...dayMap.values()].sort((a, b) => a.planDate.localeCompare(b.planDate)),
              };
            });
            return {
              ...old,
              items: nextItems,
              summary: {
                ...old.summary,
                totalActualQuantity: Math.max(
                  0,
                  old.summary.totalActualQuantity + summaryActualDelta,
                ),
                workshopDailyLoad: nextLoad,
              },
            };
          },
        );
      }
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      ctx?.previous.forEach(([key, data]) =>
        queryClient.setQueryData<ProductionPlansListResponse | undefined>(key, data),
      );
    },
    onSuccess: (updatedPlan) => {
      patchPlanInListsCache(updatedPlan);
      invalidatePlans();
    },
  });

  const toggleActualUnlock = useMutation({
    mutationFn: ({
      id,
      unlocked,
      hours,
      reason,
    }: {
      id: string;
      unlocked: boolean;
      hours?: number;
      reason?: string;
    }) => productionPlanApi.toggleActualUnlock(id, { unlocked, hours, reason }),
    onSuccess: invalidatePlans,
  });

  const deletePlan = useMutation({
    mutationFn: ({ id, force = false }: { id: string; force?: boolean }) =>
      productionPlanApi.remove(id, force),
    onSuccess: invalidatePlans,
  });

  const recalculatePlan = useMutation({
    mutationFn: ({
      id,
      rowVersion,
      overrideLockedDays,
    }: {
      id: string;
      rowVersion?: number;
      overrideLockedDays?: boolean;
    }) => productionPlanApi.recalculate(id, { rowVersion, overrideLockedDays }),
    onSuccess: invalidatePlans,
  });

  const forecastPlan = useMutation({
    mutationFn: ({ id, scenarios }: { id: string; scenarios: ForecastScenarioInput[] }) =>
      productionPlanApi.forecast(id, scenarios),
  });

  const redistributePlan = useMutation({
    mutationFn: ({ id, input }: { id: string; input: RedistributePlanInput }) =>
      productionPlanApi.redistribute(id, input),
    onSuccess: invalidatePlans,
  });

  const transferWorkshop = useMutation({
    mutationFn: ({ id, input }: { id: string; input: TransferWorkshopInput }) =>
      productionPlanApi.transferWorkshop(id, input),
    onSuccess: invalidatePlans,
  });

  const exportPlans = useMutation({
    mutationFn: (query: ProductionPlansQuery & { format: ExportFormat }) =>
      productionPlanApi.exportExcel(query),
  });

  const importPlans = useMutation({
    mutationFn: ({
      file,
      mode,
      dryRun,
      confirmOverwriteActuals,
    }: {
      file: File;
      mode: "PATCH" | "REPLACE_MONTH";
      dryRun: boolean;
      confirmOverwriteActuals?: boolean;
    }) => productionPlanApi.importExcel(file, { mode, dryRun, confirmOverwriteActuals }),
    onSuccess: (res) => {
      if (!res.dryRun) invalidatePlans();
    },
  });

  return {
    createPlan,
    batchUpsertPlans,
    updatePlan,
    updatePlanDays,
    updatePlanActuals,
    toggleActualUnlock,
    deletePlan,
    recalculatePlan,
    forecastPlan,
    redistributePlan,
    transferWorkshop,
    exportPlans,
    importPlans,
    invalidatePlans,
  };
}
