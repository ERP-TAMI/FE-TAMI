import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { Factory } from "lucide-react";
import { Alert, PageHeader, Toast } from "@/components/shared";
import PageMeta from "@/components/shared/PageMeta";
import { EntityHistoryDrawer } from "@/components/features/audit/EntityHistoryDrawer";
import { useToast } from "@/hooks/useToast";
import {
  useMyProductionScope,
  useProductionPlanMutations,
  useProductionPlans,
  useScopedWorkshops,
} from "@/hooks/useProductionPlans";
import { useProductionPlanEvents } from "@/hooks/useProductionPlanEvents";
import { getApiError } from "@/lib/apiError";
import { splitCrossMonthDays } from "@/lib/productionPlanCalc";
import { attachExistingTargets } from "@/lib/productionPlanTargets";
import { useProductionPlanUiStore } from "@/store/productionPlanUiStore";
import { PlanKpiCards } from "@/components/features/production-plans/PlanKpiCards";
import { PlanFilterBar, PlanHeaderActions } from "@/components/features/production-plans/PlanFilterBar";
import { PlanTimelineTable } from "@/components/features/production-plans/PlanTimelineTable";
import { PlanDayDetailDrawer } from "@/components/features/production-plans/PlanDayDetailDrawer";
import { PlanMonthCalendar } from "@/components/features/production-plans/calendar/PlanMonthCalendar";
import { DeletePlanConfirmModal } from "@/components/features/production-plans/DeletePlanConfirmModal";
import { WorkshopAssignmentsModal } from "@/components/features/production-plans/WorkshopAssignmentsModal";
import {
  DynamicAdjustPanel,
  type DynamicAdjustTriggerContext,
} from "@/components/features/production-plans/DynamicAdjustPanel";
import { PlanCalculatorDrawer } from "@/components/features/production-plans/PlanCalculatorDrawer";
import { TransferWorkshopModal } from "@/components/features/production-plans/TransferWorkshopModal";
import { WorkshopDisplayOverlay } from "@/components/features/production-plans/WorkshopDisplayOverlay";
import { ImportPlansModal } from "@/components/features/production-plans/ImportPlansModal";
import { ExportPlansModal } from "@/components/features/production-plans/ExportPlansModal";
import type { DeletePlanConflictDetails, ProductionPlanView } from "@/types/productionPlan";

export default function ProductionPlansPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const isManagementArea = location.pathname.startsWith("/management");
  const basePlanPath = isManagementArea ? "/management/plans" : "/plans";
  const basePoPath = isManagementArea ? "/management/purchase-orders" : "/po";
  const { toast, showToast, hideToast } = useToast();

  const {
    displayMode,
    viewMode,
    year,
    month,
    workshopId,
    category,
    search,
    healthStatus,
    feasibilityStatus,
    tvWorkshopId,
    setDisplayMode,
    setViewMode,
    setYearMonth,
    setQuarter,
    stepPeriod,
    setWorkshopId,
    setCategory,
    setSearch,
    setHealthStatus,
    setFeasibilityStatus,
    setTvWorkshopId,
    resetFilters,
  } = useProductionPlanUiStore();

  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);
  const [deletingPlan, setDeletingPlan] = useState<ProductionPlanView | null>(null);
  const [deleteConflict, setDeleteConflict] = useState<DeletePlanConflictDetails | null>(null);
  const [assignmentsOpen, setAssignmentsOpen] = useState(false);
  const [adjustPlan, setAdjustPlan] = useState<ProductionPlanView | null>(null);
  const [adjustDailyTarget, setAdjustDailyTarget] = useState<number | null>(null);
  const [adjustTrigger, setAdjustTrigger] = useState<DynamicAdjustTriggerContext | null>(null);
  const [adjustHint, setAdjustHint] = useState<{
    plan: ProductionPlanView;
    planDate: string;
    plannedQty: number;
    actualQty: number;
  } | null>(null);

  useEffect(() => {
    if (!adjustHint) return;
    const timer = window.setTimeout(() => setAdjustHint(null), 10_000);
    return () => window.clearTimeout(timer);
  }, [adjustHint]);
  const [calculatorPlan, setCalculatorPlan] = useState<ProductionPlanView | null>(null);
  const [transferPlan, setTransferPlan] = useState<ProductionPlanView | null>(null);
  const [historyPlan, setHistoryPlan] = useState<ProductionPlanView | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const [debouncedSearch, setDebouncedSearch] = useState(search);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const scopeQuery = useMyProductionScope(true);
  const workshopsQuery = useScopedWorkshops({ year, month }, true);

  const listQueryParams = {
    viewMode: displayMode === "calendar" ? ("1m" as const) : viewMode,
    year,
    month,
    workshopId,
    category,
    search: debouncedSearch,
    healthStatus,
    feasibilityStatus,
  };
  const plansQuery = useProductionPlans(listQueryParams, true);
  const mutations = useProductionPlanMutations();

  const handleScopeUpdated = useCallback(() => {
    setWorkshopId(null);
    showToast("Danh sách xưởng phụ trách của bạn vừa được cập nhật.", "success");
  }, [setWorkshopId, showToast]);

  const { status: sseStatus } = useProductionPlanEvents({
    enabled: true,
    onScopeUpdated: handleScopeUpdated,
  });

  // Phím tắt Ctrl+M mở Máy tính dự báo (bỏ qua khi đang gõ trong ô nhập liệu)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "m") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        const firstPlan = plansQuery.data?.items[0];
        if (firstPlan) {
          e.preventDefault();
          setCalculatorPlan((prev) => (prev ? null : firstPlan));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [plansQuery.data?.items]);

  const capabilities = scopeQuery.data?.capabilities ?? {
    canView: true,
    canManagePlans: false,
    canDeletePlans: false,
    canUpdateActuals: false,
    canManageAssignments: false,
    canExport: false,
    canImport: false,
    canEditFutureActuals: false,
    canEditPastActuals: false,
  };

  const workshops = workshopsQuery.data?.items ?? [];
  const plans = plansQuery.data?.items ?? [];

  // Luôn lấy phiên bản mới nhất (rowVersion mới nhất) từ cache khi modal đang mở
  const liveAdjustPlan = adjustPlan
    ? (plans.find((p) => p.id === adjustPlan.id) ?? adjustPlan)
    : null;
  const liveCalculatorPlan = calculatorPlan
    ? (plans.find((p) => p.id === calculatorPlan.id) ?? calculatorPlan)
    : null;
  const liveTransferPlan = transferPlan
    ? (plans.find((p) => p.id === transferPlan.id) ?? transferPlan)
    : null;
  const todayVN = plansQuery.data?.meta.todayVN ?? scopeQuery.data?.todayVN ?? "";
  const yesterdayVN = plansQuery.data?.meta.yesterdayVN ?? scopeQuery.data?.yesterdayVN ?? "";
  const availableCategories = plansQuery.data?.meta.availableCategories ?? [];
  const isUnassignedNvkh =
    scopeQuery.data?.scopeMode === "SCOPED" && scopeQuery.data.assignedWorkshops.length === 0;

  const headerStats =
    scopeQuery.data?.scopeMode === "SCOPED"
      ? [{ label: "xưởng phụ trách", value: scopeQuery.data.assignedWorkshops.length }]
      : workshops.length > 0
        ? [{ label: "xưởng", value: workshops.length }]
        : undefined;

  const handleSavePlannedDay = async (
    plan: ProductionPlanView,
    planDate: string,
    value: number,
  ) => {
    try {
      await mutations.updatePlanDays.mutateAsync({
        id: plan.id,
        input: {
          rowVersion: plan.rowVersion,
          updates: [{ planDate, plannedQuantity: value, isManualOverride: true }],
        },
      });
    } catch (err) {
      showToast(getApiError(err, "Không thể cập nhật kế hoạch ngày.").message, "error");
      mutations.invalidatePlans();
    }
  };

  const handleUnlockDay = async (plan: ProductionPlanView, planDate: string) => {
    try {
      await mutations.updatePlanDays.mutateAsync({
        id: plan.id,
        input: { rowVersion: plan.rowVersion, unlockDates: [planDate] },
      });
      showToast(`Đã mở khóa ngày ${planDate}.`, "success");
    } catch (err) {
      showToast(getApiError(err, "Không thể mở khóa ngày.").message, "error");
    }
  };

  const handleSaveActualDay = async (
    plan: ProductionPlanView,
    planDate: string,
    value: number,
  ) => {
    try {
      const updatedPlan = await mutations.updatePlanActuals.mutateAsync({
        id: plan.id,
        input: { entries: [{ planDate, actualQuantity: value }] },
      });

      // Hiện thanh gợi ý nổi nhẹ (không chắn màn hình) để TPKH bấm 1 chạm mở Điều chỉnh động khi muốn
      const dayRow = updatedPlan.days.find((d) => d.planDate === planDate);
      if (
        capabilities.canManagePlans &&
        dayRow &&
        dayRow.plannedQuantity > 0 &&
        value !== dayRow.plannedQuantity &&
        (!todayVN || planDate <= todayVN)
      ) {
        setAdjustHint({
          plan: updatedPlan,
          planDate,
          plannedQty: dayRow.plannedQuantity,
          actualQty: value,
        });
      }
    } catch (err) {
      showToast(getApiError(err, "Không thể cập nhật sản lượng thực tế.").message, "error");
      mutations.invalidatePlans();
    }
  };

  const handleToggleActualUnlock = async (plan: ProductionPlanView, unlocked: boolean) => {
    try {
      await mutations.toggleActualUnlock.mutateAsync({
        id: plan.id,
        unlocked,
        hours: 24,
      });
      showToast(
        unlocked
          ? `Đã mở khóa chấm bù 24h cho NVKH (${plan.productCode}).`
          : `Đã khóa lại quyền chấm bù của NVKH (${plan.productCode}).`,
        "success",
      );
    } catch (err) {
      showToast(getApiError(err, "Không thể cập nhật trạng thái mở khóa chấm bù.").message, "error");
    }
  };

  const handleConfirmDelete = async (planId: string, force: boolean) => {
    try {
      await mutations.deletePlan.mutateAsync({ id: planId, force });
      showToast("Đã xóa kế hoạch sản xuất.", "success");
      setDeletingPlan(null);
      setDeleteConflict(null);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        const data = err.response.data as {
          code?: string;
          details?: DeletePlanConflictDetails;
        };
        if (data?.code === "PLAN_HAS_ACTUAL_PRODUCTION" && data.details) {
          setDeleteConflict(data.details);
          return;
        }
      }
      showToast(getApiError(err, "Không thể xóa kế hoạch.").message, "error");
    }
  };

  return (
    <>
      <PageMeta title="Kế hoạch sản xuất | TAMI ERP" description="Kế hoạch sản xuất" />
      <div className="space-y-3.5 pb-6">
        <Toast
          open={Boolean(toast)}
          message={toast?.message ?? ""}
          variant={toast?.variant ?? "success"}
          onClose={hideToast}
        />

        <PageHeader
          breadcrumb={[
            {
              label: isManagementArea ? "Quản lý" : "Dashboard",
              to: isManagementArea ? "/management/dashboard" : "/dashboard",
            },
            { label: "Kế hoạch sản xuất" },
          ]}
          title="Kế hoạch sản xuất"
          stats={headerStats}
          actions={
            !isUnassignedNvkh ? (
              <PlanHeaderActions
                displayMode={displayMode}
                capabilities={capabilities}
                hasWorkshops={workshops.length > 0}
                hasPlans={plans.length > 0}
                onDisplayModeChange={setDisplayMode}
                onOpenCreate={() => {
                  const qs = workshopId ? `?workshopId=${encodeURIComponent(workshopId)}` : "";
                  navigate(`${basePlanPath}/new${qs}`);
                }}
                onOpenAssignments={() => setAssignmentsOpen(true)}
                onOpenImport={() => setImportOpen(true)}
                onOpenExport={() => setExportOpen(true)}
                onOpenTv={() => setTvWorkshopId(workshopId ?? workshops[0]?.id ?? null)}
                onOpenCalculator={() => {
                  if (plans[0]) setCalculatorPlan(plans[0]);
                }}
              />
            ) : undefined
          }
        />

        {isUnassignedNvkh ? (
          <div className="rounded-xl border border-dashed border-gray-200 bg-white p-12 text-center dark:border-gray-800 dark:bg-gray-900">
            <Factory className="mx-auto h-8 w-8 text-gray-400" />
            <p className="text-theme-base mt-3 font-semibold text-gray-900 dark:text-white">
              Chưa có xưởng sản xuất được phân công
            </p>
            <p className="text-theme-xs mt-1 text-gray-500 dark:text-gray-400">
              Liên hệ Trưởng phòng Kế hoạch để được phân công xưởng phụ trách.
            </p>
          </div>
        ) : (
          <>
            {plansQuery.data && (
              <PlanKpiCards
                summary={plansQuery.data.summary}
                viewMode={viewMode}
                month={month}
                activeHealth={healthStatus}
                activeFeasibility={feasibilityStatus}
                onSelectHealth={setHealthStatus}
                onSelectFeasibility={setFeasibilityStatus}
              />
            )}

            {plansQuery.isError && (
              <Alert variant="error" title="Không thể tải kế hoạch sản xuất">
                {getApiError(plansQuery.error, "Vui lòng thử lại.").message}
              </Alert>
            )}

            {plansQuery.isLoading ? (
              <div className="shadow-theme-xs overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
                <PlanFilterBar
                  displayMode={displayMode}
                  viewMode={viewMode}
                  year={year}
                  month={month}
                  workshopId={workshopId}
                  category={category}
                  availableCategories={availableCategories}
                  search={search}
                  healthStatus={healthStatus}
                  feasibilityStatus={feasibilityStatus}
                  workshops={workshops}
                  onViewModeChange={setViewMode}
                  onSelectQuarter={(q) => setQuarter(year, q)}
                  onStepPeriod={stepPeriod}
                  onWorkshopChange={setWorkshopId}
                  onCategoryChange={setCategory}
                  onSearchChange={setSearch}
                  onHealthStatusChange={setHealthStatus}
                  onFeasibilityStatusChange={setFeasibilityStatus}
                  onReset={resetFilters}
                />
                <div className="text-theme-sm p-12 text-center text-gray-500">
                  Đang tải kế hoạch sản xuất...
                </div>
              </div>
            ) : plansQuery.data ? (
              displayMode === "calendar" ? (
                <div className="space-y-2.5">
                  <div className="shadow-theme-xs overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
                    <PlanFilterBar
                      displayMode={displayMode}
                      viewMode={viewMode}
                      year={year}
                      month={month}
                      workshopId={workshopId}
                      category={category}
                      availableCategories={availableCategories}
                      search={search}
                      healthStatus={healthStatus}
                      feasibilityStatus={feasibilityStatus}
                      workshops={workshops}
                      onViewModeChange={setViewMode}
                      onSelectQuarter={(q) => setQuarter(year, q)}
                      onStepPeriod={stepPeriod}
                      onWorkshopChange={setWorkshopId}
                      onCategoryChange={setCategory}
                      onSearchChange={setSearch}
                      onHealthStatusChange={setHealthStatus}
                      onFeasibilityStatusChange={setFeasibilityStatus}
                      onReset={resetFilters}
                    />
                    <PlanMonthCalendar
                      mode="overview"
                      embedded
                      year={year}
                      month={month}
                      todayVN={todayVN}
                      onChangeMonth={(y, m) => setYearMonth(y, m)}
                      plans={plans}
                      workshopDailyLoad={plansQuery.data.summary.workshopDailyLoad}
                      selectedWorkshopId={workshopId}
                      canManagePlans={capabilities.canManagePlans}
                      onSelectDay={(iso) => setSelectedDayIso(iso)}
                      onQuickCreateOnDay={(iso) => {
                        const params = new URLSearchParams({ date: iso });
                        if (workshopId) params.set("workshopId", workshopId);
                        navigate(`${basePlanPath}/new?${params.toString()}`);
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-gray-500 dark:text-gray-400">
                    <span>
                      Bấm vào ô ngày để xem chi tiết và nhập sản lượng thực tế (TT).
                    </span>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-success-500" />
                        Đạt
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-error-500" />
                        Chưa đạt
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-orange-500" />
                        Vượt công suất xưởng
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <PlanTimelineTable
                  items={plans}
                  periods={plansQuery.data.meta.periods}
                  viewMode={viewMode}
                  anchorYear={year}
                  anchorMonth={month}
                  todayVN={todayVN}
                  yesterdayVN={yesterdayVN}
                  capabilities={capabilities}
                  workshopDailyLoad={plansQuery.data.summary.workshopDailyLoad}
                  toolbarSlot={
                    <PlanFilterBar
                      displayMode={displayMode}
                      viewMode={viewMode}
                      year={year}
                      month={month}
                      workshopId={workshopId}
                      category={category}
                      availableCategories={availableCategories}
                      search={search}
                      healthStatus={healthStatus}
                      feasibilityStatus={feasibilityStatus}
                      workshops={workshops}
                      onViewModeChange={setViewMode}
                      onSelectQuarter={(q) => setQuarter(year, q)}
                      onStepPeriod={stepPeriod}
                      onWorkshopChange={setWorkshopId}
                      onCategoryChange={setCategory}
                      onSearchChange={setSearch}
                      onHealthStatusChange={setHealthStatus}
                      onFeasibilityStatusChange={setFeasibilityStatus}
                      onReset={resetFilters}
                    />
                  }
                  adjustHint={adjustHint}
                  onApplyAdjustHint={() => {
                    if (!adjustHint) return;
                    setAdjustDailyTarget(null);
                    setAdjustTrigger({
                      planDate: adjustHint.planDate,
                      plannedQty: adjustHint.plannedQty,
                      actualQty: adjustHint.actualQty,
                    });
                    setAdjustPlan(adjustHint.plan);
                    setAdjustHint(null);
                  }}
                  onDismissAdjustHint={() => setAdjustHint(null)}
                  onViewModeChange={setViewMode}
                  onSelectQuarter={(q) => setQuarter(year, q)}
                  onStepPeriod={stepPeriod}
                  onSavePlannedDay={(p, d, v) => void handleSavePlannedDay(p, d, v)}
                  onUnlockDay={(p, d) => void handleUnlockDay(p, d)}
                  onSaveActualDay={(p, d, v) => void handleSaveActualDay(p, d, v)}
                  onToggleActualUnlock={(p, u) => void handleToggleActualUnlock(p, u)}
                  onEditPlan={(p) => navigate(`${basePlanPath}/${p.id}/edit`)}
                  onOpenBulkEdit={() => {
                    const targetWs = workshopId ?? plans[0]?.workshopId ?? workshops[0]?.id ?? "";
                    const params = new URLSearchParams({
                      year: String(year),
                      month: String(month),
                    });
                    if (targetWs) params.set("workshopId", targetWs);
                    navigate(`${basePlanPath}/edit-bulk?${params.toString()}`);
                  }}
                  onDeletePlan={(p) => {
                    setDeleteConflict(null);
                    setDeletingPlan(p);
                  }}
                  onOpenDynamicAdjust={(p) => {
                    setAdjustDailyTarget(null);
                    setAdjustTrigger(null);
                    setAdjustPlan(p);
                  }}
                  onOpenCalculator={(p) => setCalculatorPlan(p)}
                  onOpenTransfer={(p) => setTransferPlan(p)}
                  onOpenHistory={(p) => setHistoryPlan(p)}
                  onOpenTvForWorkshop={(wsId) => setTvWorkshopId(wsId)}
                  onViewProduct={(p) =>
                    navigate(`${basePoPath}/${p.purchaseOrderId}/products/${p.productId}`)
                  }
                  onViewPo={(p) => navigate(`${basePoPath}/${p.purchaseOrderId}`)}
                />
              )
            ) : null}
          </>
        )}

        <PlanDayDetailDrawer
          isoDate={selectedDayIso}
          todayVN={todayVN}
          yesterdayVN={yesterdayVN}
          plans={plans}
          capabilities={capabilities}
          onClose={() => setSelectedDayIso(null)}
          onSavePlannedDay={handleSavePlannedDay}
          onSaveActualDay={handleSaveActualDay}
          onEditPlan={(p) => navigate(`${basePlanPath}/${p.id}/edit`)}
          onQuickCreateOnDay={(iso) => {
            setSelectedDayIso(null);
            const params = new URLSearchParams({ date: iso });
            if (workshopId) params.set("workshopId", workshopId);
            navigate(`${basePlanPath}/new?${params.toString()}`);
          }}
        />

        <DeletePlanConfirmModal
          plan={deletingPlan}
          serverConflictDetails={deleteConflict}
          isDeleting={mutations.deletePlan.isPending}
          onClose={() => {
            setDeletingPlan(null);
            setDeleteConflict(null);
          }}
          onConfirmDelete={handleConfirmDelete}
        />

        <WorkshopAssignmentsModal
          open={assignmentsOpen}
          onClose={() => setAssignmentsOpen(false)}
          onSaved={(msg) => showToast(msg, "success")}
        />

        <DynamicAdjustPanel
          plan={liveAdjustPlan}
          workshopPlans={plans}
          todayVN={todayVN}
          prefilledDailyTarget={adjustDailyTarget}
          triggerContext={adjustTrigger}
          isBusy={
            mutations.recalculatePlan.isPending ||
            mutations.redistributePlan.isPending ||
            mutations.updatePlan.isPending ||
            mutations.batchUpsertPlans.isPending
          }
          onClose={() => {
            setAdjustPlan(null);
            setAdjustDailyTarget(null);
            setAdjustTrigger(null);
          }}
          onRunForecast={(planId, scenarios) =>
            mutations.forecastPlan.mutateAsync({ id: planId, scenarios })
          }
          onRecalculate={async (planId, opts) => {
            try {
              const res = await mutations.recalculatePlan.mutateAsync({
                id: planId,
                rowVersion: opts.rowVersion,
                overrideLockedDays: opts.overrideLockedDays,
              });
              showToast(
                `Đã tái cân đối ${res.recalculationReport.updatedDates.length} ngày.`,
                "success",
              );
              setAdjustPlan(null);
            } catch (err) {
              showToast(getApiError(err, "Không thể tái cân đối.").message, "error");
            }
          }}
          onRedistribute={async (planId, input) => {
            try {
              const res = await mutations.redistributePlan.mutateAsync({ id: planId, input });
              if (!res.monthlyWarning) {
                showToast("Đã áp dụng tái phân bổ.", "success");
              }
              return res;
            } catch (err) {
              showToast(getApiError(err, "Không thể tái phân bổ.").message, "error");
              throw err;
            }
          }}
          onCascadeWorkshop={async (updates) => {
            const savedCodes: string[] = [];
            try {
              for (const u of updates) {
                const lockedDates = Object.fromEntries(
                  u.plan.days.filter((d) => d.isManualOverride).map((d) => [d.planDate, true]),
                );
                const months = splitCrossMonthDays({
                  plannedQuantity: u.plan.plannedQuantity,
                  startDate: u.plan.startDate ?? "",
                  endDate: u.projectedFinishDate ?? u.plan.endDate ?? "",
                  note: u.plan.note ?? "",
                  days: u.allDaysByIso,
                  lockedDates,
                  fallbackYear: u.plan.planYear,
                  fallbackMonth: u.plan.planMonth,
                  existingPlanId: u.plan.id,
                  existingRowVersion: u.plan.rowVersion,
                  existingPlanYear: u.plan.planYear,
                  existingPlanMonth: u.plan.planMonth,
                  existingActualTotal: u.plan.totalActualQuantity,
                });

                const only = months.length === 1 ? months[0] : null;
                if (only && only.planId === u.plan.id) {
                  await mutations.updatePlan.mutateAsync({
                    id: u.plan.id,
                    input: {
                      rowVersion: u.plan.rowVersion,
                      plannedQuantity: only.plannedQuantity,
                      startDate: only.startDate ?? null,
                      endDate: only.endDate ?? null,
                      note: only.note ?? null,
                      days: only.days,
                    },
                  });
                } else {
                  const mergedMonths = await attachExistingTargets(
                    months,
                    u.plan.productId,
                    u.plan.workshopId,
                  );
                  await mutations.batchUpsertPlans.mutateAsync({
                    productId: u.plan.productId,
                    workshopId: u.plan.workshopId,
                    months: mergedMonths,
                  });
                }
                savedCodes.push(u.plan.productCode);
              }
              showToast(`Đã đẩy tiến độ nối tiếp cho ${updates.length} mã trong xưởng.`, "success");
            } catch (err) {
              const baseMsg = getApiError(err, "Không thể đẩy tiến độ nối tiếp.").message;
              const partialNote =
                savedCodes.length > 0 ? ` (Đã lưu được: ${savedCodes.join(", ")})` : "";
              showToast(`${baseMsg}${partialNote}`, "error");
              mutations.invalidatePlans();
              throw err;
            }
          }}
        />

        <PlanCalculatorDrawer
          plan={liveCalculatorPlan}
          allPlans={plans}
          canManage={capabilities.canManagePlans}
          isLoading={mutations.forecastPlan.isPending}
          onSelectPlan={(p) => setCalculatorPlan(p)}
          onClose={() => setCalculatorPlan(null)}
          onRunForecast={(planId, scenarios) =>
            mutations.forecastPlan.mutateAsync({ id: planId, scenarios })
          }
          onApplyToDynamicAdjust={(plan, dailyTarget) => {
            setCalculatorPlan(null);
            setAdjustTrigger(null);
            setAdjustDailyTarget(dailyTarget);
            setAdjustPlan(plan);
          }}
          onApplyDirectRedistribute={async (plan, dailyTarget, includeSundays) => {
            try {
              const res = await mutations.redistributePlan.mutateAsync({
                id: plan.id,
                input: {
                  rowVersion: plan.rowVersion,
                  dailyTarget,
                  includeSundays,
                  allowSpillover: true,
                  overrideLockedDays: false,
                  cleanupEmptySpilloverMonths: true,
                },
              });
              showToast(
                res.monthlyWarning
                  ? res.monthlyWarning.message
                  : `Đã áp dụng kịch bản ${dailyTarget} sp/ngày cho ${plan.productCode}.`,
                res.monthlyWarning ? "error" : "success",
              );
              setCalculatorPlan(null);
            } catch (err) {
              showToast(getApiError(err, "Không thể áp dụng kịch bản.").message, "error");
            }
          }}
          onOpenTransferWorkshop={(plan) => setTransferPlan(plan)}
        />

        <TransferWorkshopModal
          plan={liveTransferPlan}
          workshops={workshops}
          todayVN={todayVN}
          isSubmitting={mutations.transferWorkshop.isPending}
          onClose={() => setTransferPlan(null)}
          onSubmit={async (planId, input) => {
            try {
              const res = await mutations.transferWorkshop.mutateAsync({ id: planId, input });
              if (res.warnings && res.warnings.length > 0) {
                showToast(res.warnings.map((w) => w.message).join(" "), "error");
              } else {
                showToast(
                  `Đã chuyển ${input.transferQuantity} sp sang ${res.targetPlan.workshopName}.`,
                  "success",
                );
              }
              setTransferPlan(null);
            } catch (err) {
              showToast(getApiError(err, "Không thể chuyển xưởng.").message, "error");
            }
          }}
        />

        <WorkshopDisplayOverlay
          open={Boolean(tvWorkshopId)}
          selectedWorkshopId={tvWorkshopId}
          workshops={workshops}
          plans={plans}
          periods={plansQuery.data?.meta.periods ?? []}
          viewMode={viewMode}
          anchorYear={year}
          anchorMonth={month}
          todayVN={todayVN}
          yesterdayVN={yesterdayVN}
          capabilities={capabilities}
          workshopDailyLoad={plansQuery.data?.summary.workshopDailyLoad ?? {}}
          sseStatus={sseStatus}
          onChangeWorkshop={(wsId) => setTvWorkshopId(wsId)}
          onSavePlannedDay={(p, d, v) => void handleSavePlannedDay(p, d, v)}
          onUnlockDay={(p, d) => void handleUnlockDay(p, d)}
          onSaveActualDay={(p, d, v) => void handleSaveActualDay(p, d, v)}
          onOpenCalculator={(p) => setCalculatorPlan(p)}
          onOpenDynamicAdjust={(p) => {
            setAdjustTrigger(null);
            setAdjustDailyTarget(null);
            setAdjustPlan(p);
          }}
          onOpenTransfer={(p) => setTransferPlan(p)}
          onOpenHistory={(p) => setHistoryPlan(p)}
          onEditPlan={(p) => {
            setTvWorkshopId(null);
            navigate(`${basePlanPath}/${p.id}/edit`);
          }}
          onDeletePlan={(p) => {
            setDeleteConflict(null);
            setDeletingPlan(p);
          }}
          onClose={() => setTvWorkshopId(null)}
        />

        <ImportPlansModal
          open={importOpen}
          isBusy={mutations.importPlans.isPending}
          onClose={() => setImportOpen(false)}
          onRunImport={(payload) => mutations.importPlans.mutateAsync(payload)}
          onSuccess={(msg) => showToast(msg, "success")}
        />

        <ExportPlansModal
          open={exportOpen}
          currentQuery={listQueryParams}
          isExporting={mutations.exportPlans.isPending}
          onClose={() => setExportOpen(false)}
          onExport={async (format) => {
            try {
              await mutations.exportPlans.mutateAsync({
                ...listQueryParams,
                viewMode: format === "single_month" ? "1m" : listQueryParams.viewMode,
                format,
              });
              showToast("Đã xuất tệp Excel.", "success");
            } catch (err) {
              showToast(getApiError(err, "Không thể xuất tệp Excel.").message, "error");
            }
          }}
        />

        {historyPlan && (
          <EntityHistoryDrawer
            open={Boolean(historyPlan)}
            onClose={() => setHistoryPlan(null)}
            aggregateType="ProductionPlan"
            aggregateId={historyPlan.id}
            title={`Lịch sử · ${historyPlan.productCode} (${historyPlan.workshopName})`}
          />
        )}
      </div>
    </>
  );
}
