import type { ProductionPlansQuery } from "@/types/productionPlan";

export const productionPlanKeys = {
  all: ["production-plans"] as const,
  myScope: () => [...productionPlanKeys.all, "my-scope"] as const,
  workshops: (params?: { year?: number; month?: number; includeInactive?: boolean }) =>
    [...productionPlanKeys.all, "workshops", params ?? {}] as const,
  poProducts: (params?: { search?: string; onlyUnallocated?: boolean; page?: number }) =>
    [...productionPlanKeys.all, "po-products", params ?? {}] as const,
  lists: () => [...productionPlanKeys.all, "list"] as const,
  list: (query: ProductionPlansQuery) => [...productionPlanKeys.lists(), query] as const,
  details: () => [...productionPlanKeys.all, "detail"] as const,
  detail: (id: string) => [...productionPlanKeys.details(), id] as const,
  assignments: (params?: { search?: string; workshopId?: string }) =>
    [...productionPlanKeys.all, "assignments", params ?? {}] as const,
};
