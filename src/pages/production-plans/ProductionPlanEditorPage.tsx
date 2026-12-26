import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import axios from "axios";
import { ArrowLeft, Factory } from "lucide-react";
import { Alert, Button, PageHeader, Toast } from "@/components/shared";
import PageMeta from "@/components/shared/PageMeta";
import { useToast } from "@/hooks/useToast";
import {
  useMyProductionScope,
  useProductionPlanDetail,
  useProductionPlanMutations,
  useProductionPlans,
  useScopedWorkshops,
} from "@/hooks/useProductionPlans";
import { getApiError } from "@/lib/apiError";
import {
  distributeQuantityPreview,
  formatIsoDate,
  getDaysInMonth,
  getTodayVN,
  isPastMonth,
  splitCrossMonthDays,
} from "@/lib/productionPlanCalc";
import { attachExistingTargets } from "@/lib/productionPlanTargets";
import { useProductionPlanUiStore } from "@/store/productionPlanUiStore";
import type { EligiblePoProductItem, ProductionPlanView, ScopedWorkshopItem } from "@/types/productionPlan";
import type { PlanDraftItem } from "@/components/features/production-plans/wizard/planWizard.types";
import { PlanStepPickProducts } from "@/components/features/production-plans/wizard/PlanStepPickProducts";
import { PlanStepScheduleCalendar } from "@/components/features/production-plans/wizard/PlanStepScheduleCalendar";
import {
  PlanStepReviewBatch,
  type BatchSaveRowStatus,
} from "@/components/features/production-plans/wizard/PlanStepReviewBatch";

type WizardStep = 1 | 2 | 3;

function buildDraftFromProduct(
  product: EligiblePoProductItem,
  workshop: ScopedWorkshopItem,
  defaultYear: number,
  defaultMonth: number,
  todayVN: string,
  initialStartDate?: string | null,
  autoSpread = false,
): PlanDraftItem {
  const dim = getDaysInMonth(defaultYear, defaultMonth);
  const monthStart = formatIsoDate(defaultYear, defaultMonth, 1);
  const monthEnd = formatIsoDate(defaultYear, defaultMonth, dim);
  const requestedStart =
    initialStartDate && /^\d{4}-\d{2}-\d{2}$/.test(initialStartDate)
      ? initialStartDate
      : monthStart;
  const startDate = requestedStart < todayVN ? todayVN : requestedStart;
  const endDate = startDate > monthEnd ? startDate : monthEnd;
  const plannedQuantity = Math.max(0, product.unallocatedOrderQuantity);
  const capacityOverride = workshop.dailyCapacity || 100;
  const days = autoSpread
    ? distributeQuantityPreview(plannedQuantity, startDate, endDate, "EVEN", capacityOverride)
    : {};

  return {
    draftKey: `${product.productId}::${workshop.id}`,
    productId: product.productId,
    poCode: product.poCode,
    customerName: product.customerName,
    productCode: product.productCode,
    productName: product.productName,
    orderQuantity: product.orderQuantity,
    unallocatedOrderQuantity: product.unallocatedOrderQuantity,
    productDeadline: product.productDeadline,
    poDeadline: product.poDeadline,
    colorSummary: product.colorSummary,
    workshopId: workshop.id,
    workshopCode: workshop.workshopCode,
    workshopName: workshop.name,
    workshopDailyCapacity: workshop.dailyCapacity,
    plannedQuantity,
    startDate,
    endDate,
    note: "",
    includeSundays: false,
    capacityOverride,
    days,
    lockedDates: {},
    actualByDate: {},
    originalSelfByDate: {},
  };
}

function buildDraftFromExistingPlan(plan: ProductionPlanView): PlanDraftItem {
  const dim = getDaysInMonth(plan.planYear, plan.planMonth);
  const days: Record<string, number> = {};
  const lockedDates: Record<string, boolean> = {};
  const actualByDate: Record<string, number> = {};
  const originalSelfByDate: Record<string, number> = {};
  for (const d of plan.days) {
    if (d.isManualOverride) lockedDates[d.planDate] = true;
    if (d.plannedQuantity > 0) {
      days[d.planDate] = d.plannedQuantity;
      originalSelfByDate[d.planDate] = d.plannedQuantity;
    }
    if (d.actualQuantity > 0) actualByDate[d.planDate] = d.actualQuantity;
  }

  return {
    draftKey: plan.id,
    productId: plan.productId,
    poCode: plan.poCode,
    customerName: plan.customerName,
    productCode: plan.productCode,
    productName: plan.productName,
    orderQuantity: plan.orderQuantity,
    unallocatedOrderQuantity: plan.unallocatedOrderQuantity,
    productDeadline: plan.productDeadline,
    poDeadline: plan.poDeadline,
    colorSummary: [],
    workshopId: plan.workshopId,
    workshopCode: plan.workshopCode,
    workshopName: plan.workshopName,
    workshopDailyCapacity: plan.workshopDailyCapacity,
    existingPlanId: plan.id,
    existingRowVersion: plan.rowVersion,
    existingPlanYear: plan.planYear,
    existingPlanMonth: plan.planMonth,
    plannedQuantity: plan.plannedQuantity,
    startDate: plan.startDate ?? formatIsoDate(plan.planYear, plan.planMonth, 1),
    endDate: plan.endDate ?? formatIsoDate(plan.planYear, plan.planMonth, dim),
    note: plan.note ?? "",
    includeSundays: false,
    capacityOverride: plan.workshopDailyCapacity || 100,
    days,
    lockedDates,
    actualByDate,
    originalSelfByDate,
  };
}

export default function ProductionPlanEditorPage() {
  const { id: editingPlanId } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isSingleEditMode = Boolean(editingPlanId);
  const isBulkEditMode = !isSingleEditMode && location.pathname.endsWith("/edit-bulk");
  const isManagementArea = location.pathname.startsWith("/management");
  const listPath = isManagementArea ? "/management/plans" : "/plans";

  const { toast, showToast, hideToast } = useToast();
  const { year: storeYear, month: storeMonth } = useProductionPlanUiStore();

  const initialDateParam = searchParams.get("date");
  const initialWorkshopParam = searchParams.get("workshopId");
  const paramYear = Number(searchParams.get("year"));
  const paramMonth = Number(searchParams.get("month"));

  const defaultYM = useMemo(() => {
    if (paramYear >= 2000 && paramMonth >= 1 && paramMonth <= 12) {
      return { year: paramYear, month: paramMonth };
    }
    if (initialDateParam && /^\d{4}-\d{2}-\d{2}$/.test(initialDateParam)) {
      const [y, m] = initialDateParam.split("-").map(Number);
      return { year: y, month: m };
    }
    return { year: storeYear, month: storeMonth };
  }, [paramYear, paramMonth, initialDateParam, storeYear, storeMonth]);

  const scopeQuery = useMyProductionScope(true);
  const [calYear, setCalYear] = useState(defaultYM.year);
  const [calMonth, setCalMonth] = useState(defaultYM.month);

  const workshopsQuery = useScopedWorkshops(
    { year: calYear, month: calMonth },
    true,
  );
  const existingPlanQuery = useProductionPlanDetail(editingPlanId, isSingleEditMode);

  useEffect(() => {
    if (isSingleEditMode && existingPlanQuery.data) {
      setCalYear(existingPlanQuery.data.planYear);
      setCalMonth(existingPlanQuery.data.planMonth);
    }
  }, [isSingleEditMode, existingPlanQuery.data]);

  // Tải tải trọng xưởng hiện có theo đúng năm/tháng đang xem ở Bước 2 (kể cả khi nhảy sang năm sau 2027)
  const loadQuery = useProductionPlans(
    {
      viewMode: isBulkEditMode ? "1m" : "12m",
      year: calYear,
      month: calMonth,
      workshopId: isBulkEditMode ? (initialWorkshopParam || undefined) : undefined,
    },
    true,
  );
  const mutations = useProductionPlanMutations();

  const todayVN = scopeQuery.data?.todayVN ?? getTodayVN();
  const workshops = useMemo(() => workshopsQuery.data?.items ?? [], [workshopsQuery.data?.items]);

  const [step, setStep] = useState<WizardStep>(isSingleEditMode || isBulkEditMode ? 2 : 1);
  const [selectedWorkshopId, setSelectedWorkshopId] = useState<string>(initialWorkshopParam ?? "");
  const [selectedProducts, setSelectedProducts] = useState<EligiblePoProductItem[]>([]);
  const [drafts, setDrafts] = useState<PlanDraftItem[]>([]);
  const [bulkLoaded, setBulkLoaded] = useState(false);
  const [activeDraftIdx, setActiveDraftIdx] = useState(0);
  const [undoStack, setUndoStack] = useState<PlanDraftItem[][]>([]);
  const [rowStatuses, setRowStatuses] = useState<Record<string, BatchSaveRowStatus>>({});
  const [isBatchSaving, setIsBatchSaving] = useState(false);

  // Khởi tạo xưởng mặc định
  useEffect(() => {
    if (!selectedWorkshopId && workshops.length > 0) {
      setSelectedWorkshopId(initialWorkshopParam || workshops[0].id);
    }
  }, [workshops, selectedWorkshopId, initialWorkshopParam]);

  // Nạp dữ liệu khi ở chế độ Chỉnh sửa 1 dòng (chỉ khởi tạo 1 lần mỗi id sau khi fetch xong để SSE không ghi đè form đang nhập)
  const initializedEditIdRef = useRef<string | null>(null);
  useEffect(() => {
    const data = existingPlanQuery.data;
    if (
      !isSingleEditMode ||
      !data ||
      existingPlanQuery.isFetching ||
      initializedEditIdRef.current === data.id
    ) {
      return;
    }
    initializedEditIdRef.current = data.id;
    setDrafts([buildDraftFromExistingPlan(data)]);
    setActiveDraftIdx(0);
    setStep(2);
  }, [isSingleEditMode, existingPlanQuery.data, existingPlanQuery.isFetching]);

  // Nạp toàn bộ dòng của xưởng & tháng khi ở chế độ Sửa cả tháng (Bulk Edit)
  useEffect(() => {
    if (!isBulkEditMode || bulkLoaded || !loadQuery.data) return;
    const targetWs =
      selectedWorkshopId || loadQuery.data.items[0]?.workshopId || workshops[0]?.id || "";
    const matching = loadQuery.data.items.filter((p) => !targetWs || p.workshopId === targetWs);
    if (targetWs && !selectedWorkshopId) setSelectedWorkshopId(targetWs);
    setDrafts(matching.map(buildDraftFromExistingPlan));
    setSelectedProducts(
      matching.map((p) => ({
        productId: p.productId,
        purchaseOrderId: p.purchaseOrderId,
        poCode: p.poCode,
        customerPoCode: p.customerPoCode,
        customerName: p.customerName,
        poStatus: p.poStatus,
        poDeadline: p.poDeadline,
        productCode: p.productCode,
        productName: p.productName,
        category: p.category,
        productStatus: p.productStatus,
        productDeadline: p.productDeadline,
        orderQuantity: p.orderQuantity,
        totalAllocatedAcrossPlans: p.totalAllocatedAcrossPlans,
        unallocatedOrderQuantity: p.unallocatedOrderQuantity,
        colorSummary: [],
        existingPlans: [
          {
            planId: p.id,
            workshopId: p.workshopId,
            workshopCode: p.workshopCode,
            workshopName: p.workshopName,
            planYear: p.planYear,
            planMonth: p.planMonth,
            plannedQuantity: p.plannedQuantity,
          },
        ],
      })),
    );
    setActiveDraftIdx(0);
    setStep(matching.length > 0 ? 2 : 1);
    setBulkLoaded(true);
  }, [isBulkEditMode, bulkLoaded, loadQuery.data, selectedWorkshopId, workshops]);

  const selectedWorkshop = workshops.find((w) => w.id === selectedWorkshopId);

  const handleToggleProduct = (product: EligiblePoProductItem) => {
    setSelectedProducts((prev) => {
      const exists = prev.some((p) => p.productId === product.productId);
      if (exists) return prev.filter((p) => p.productId !== product.productId);
      return [...prev, product];
    });
  };

  const syncDraftsFromSelection = (autoSpread: boolean) => {
    if (!selectedWorkshop || selectedProducts.length === 0) return;
    setDrafts((prev) => {
      // Giữ lại các dòng cũ đang sửa trong chế độ Bulk Edit, rồi ghép thêm sản phẩm mới chọn
      const preservedExisting = isBulkEditMode ? prev.filter((d) => Boolean(d.existingPlanId)) : [];
      const prevByKey = new Map(prev.map((d) => [d.draftKey, d]));
      const existingProdIds = new Set(preservedExisting.map((d) => d.productId));

      const added = selectedProducts
        .filter((prod) => !existingProdIds.has(prod.productId))
        .map((prod) => {
          const key = `${prod.productId}::${selectedWorkshop.id}`;
          const existing = prevByKey.get(key);
          if (existing) {
            if (autoSpread && Object.keys(existing.days).length === 0) {
              return buildDraftFromProduct(
                prod,
                selectedWorkshop,
                defaultYM.year,
                defaultYM.month,
                todayVN,
                initialDateParam,
                true,
              );
            }
            return existing;
          }
          return buildDraftFromProduct(
            prod,
            selectedWorkshop,
            defaultYM.year,
            defaultYM.month,
            todayVN,
            initialDateParam,
            autoSpread,
          );
        });

      return [...preservedExisting, ...added];
    });
    setActiveDraftIdx(0);
    setUndoStack([]);
    setRowStatuses({});
  };

  const handleContinueManual = () => {
    syncDraftsFromSelection(false);
    setStep(2);
  };

  const handleContinueAutoSpread = () => {
    syncDraftsFromSelection(true);
    setStep(3);
  };

  const handleUpdateDraftAt = (
    idx: number,
    updater: (draft: PlanDraftItem) => PlanDraftItem,
    recordUndo = false,
  ) => {
    if (recordUndo) {
      setUndoStack((prev) => [...prev.slice(-19), drafts]);
    }
    setDrafts((prev) => prev.map((d, i) => (i === idx ? updater(d) : d)));
  };

  const handleUpdateAllDrafts = (
    updater: (draft: PlanDraftItem) => PlanDraftItem,
    recordUndo = false,
  ) => {
    if (recordUndo) {
      setUndoStack((prev) => [...prev.slice(-19), drafts]);
    }
    setDrafts((prev) => prev.map((d) => updater(d)));
  };

  const handleMoveDraft = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= drafts.length) return;
    setUndoStack((prev) => [...prev.slice(-19), drafts]);
    setDrafts((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
    if (activeDraftIdx === idx) setActiveDraftIdx(target);
    else if (activeDraftIdx === target) setActiveDraftIdx(idx);
  };

  const handleReplaceDrafts = (nextDrafts: PlanDraftItem[], recordUndo = false) => {
    if (recordUndo) {
      setUndoStack((prev) => [...prev.slice(-19), drafts]);
    }
    setDrafts(nextDrafts);
  };

  const handleUndo = () => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev) return;
    setUndoStack((s) => s.slice(0, -1));
    setDrafts(prev);
  };

  const saveOneDraft = async (draft: PlanDraftItem) => {
    const existingActualTotal = Object.values(draft.actualByDate).reduce((s, v) => s + v, 0);
    const months = splitCrossMonthDays({
      plannedQuantity: draft.plannedQuantity,
      startDate: draft.startDate,
      endDate: draft.endDate,
      note: draft.note,
      days: draft.days,
      lockedDates: draft.lockedDates,
      fallbackYear: draft.existingPlanYear ?? defaultYM.year,
      fallbackMonth: draft.existingPlanMonth ?? defaultYM.month,
      existingPlanId: draft.existingPlanId,
      existingRowVersion: draft.existingRowVersion,
      existingPlanYear: draft.existingPlanYear,
      existingPlanMonth: draft.existingPlanMonth,
      existingActualTotal,
    });

    // Chặn cứng tạo kế hoạch mới trong tháng/ngày quá khứ ngay tại FE
    if (!draft.existingPlanId) {
      for (const m of months) {
        if (isPastMonth(m.planYear, m.planMonth, todayVN)) {
          throw new Error(
            `Không được lập kế hoạch mới cho tháng quá khứ (T${String(m.planMonth).padStart(2, "0")}/${m.planYear}).`,
          );
        }
        const pastDay = m.days?.find((d) => d.plannedQuantity > 0 && d.planDate < todayVN);
        if (pastDay) {
          throw new Error(
            `Không được lập kế hoạch mới cho ngày quá khứ (${pastDay.planDate}). Chỉ được lập từ hôm nay (${todayVN}) trở đi.`,
          );
        }
      }
    }

    if (draft.existingPlanId && months.length === 1 && months[0].planId) {
      const m = months[0];
      await mutations.updatePlan.mutateAsync({
        id: draft.existingPlanId,
        input: {
          rowVersion: draft.existingRowVersion,
          plannedQuantity: m.plannedQuantity,
          startDate: m.startDate,
          endDate: m.endDate,
          note: m.note,
          days: m.days,
        },
      });
      return;
    }

    if (!draft.existingPlanId && months.length === 1) {
      const m = months[0];
      await mutations.createPlan.mutateAsync({
        productId: draft.productId,
        workshopId: draft.workshopId,
        planYear: m.planYear,
        planMonth: m.planMonth,
        plannedQuantity: m.plannedQuantity,
        startDate: m.startDate,
        endDate: m.endDate,
        note: m.note,
        days: m.days,
      });
      return;
    }

    const mergedMonths = await attachExistingTargets(months, draft.productId, draft.workshopId);
    await mutations.batchUpsertPlans.mutateAsync({
      productId: draft.productId,
      workshopId: draft.workshopId,
      months: mergedMonths,
    });
  };

  const handleSaveSingleNow = async () => {
    const draft = drafts[activeDraftIdx];
    if (!draft) return;
    try {
      await saveOneDraft(draft);
      showToast(
        draft.existingPlanId ? "Đã cập nhật kế hoạch sản xuất." : "Đã tạo kế hoạch sản xuất.",
        "success",
      );
      navigate(listPath);
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? getApiError(err, "Không thể lưu kế hoạch.").message
        : err instanceof Error
          ? err.message
          : "Không thể lưu kế hoạch.";
      showToast(msg, "error");
    }
  };

  const handleSaveBatch = async (onlyFailed: boolean) => {
    setIsBatchSaving(true);
    let okCount = 0;
    let errCount = 0;

    for (const draft of drafts) {
      const cur = rowStatuses[draft.draftKey];
      if (cur?.state === "saved") continue;
      if (onlyFailed && cur?.state !== "error") continue;

      setRowStatuses((prev) => ({ ...prev, [draft.draftKey]: { state: "saving" } }));
      try {
        await saveOneDraft(draft);
        okCount += 1;
        setRowStatuses((prev) => ({ ...prev, [draft.draftKey]: { state: "saved" } }));
      } catch (err) {
        errCount += 1;
        const msg = axios.isAxiosError(err)
          ? getApiError(err, "Lưu thất bại.").message
          : err instanceof Error
            ? err.message
            : "Lưu thất bại.";
        setRowStatuses((prev) => ({
          ...prev,
          [draft.draftKey]: {
            state: "error",
            errorMessage: msg,
          },
        }));
      }
    }

    setIsBatchSaving(false);
    if (errCount === 0 && okCount > 0) {
      showToast(`Đã lưu thành công ${okCount} kế hoạch sản xuất.`, "success");
    } else if (errCount > 0) {
      showToast(
        `Đã lưu ${okCount} kế hoạch, còn ${errCount} dòng lỗi cần kiểm tra lại.`,
        "error",
      );
    }
  };

  const canManage = scopeQuery.data?.capabilities.canManagePlans ?? false;
  const activeWorkshopSummary = drafts[0]
    ? {
        code: drafts[0].workshopCode,
        name: drafts[0].workshopName,
        cap: drafts[0].workshopDailyCapacity,
      }
    : selectedWorkshop
      ? {
          code: selectedWorkshop.workshopCode,
          name: selectedWorkshop.name,
          cap: selectedWorkshop.dailyCapacity,
        }
      : null;

  return (
    <>
      <PageMeta
        title={
          isSingleEditMode
            ? "Chỉnh sửa kế hoạch sản xuất | TAMI ERP"
            : isBulkEditMode
              ? "Sửa kế hoạch cả tháng | TAMI ERP"
              : "Lập kế hoạch sản xuất | TAMI ERP"
        }
        description="Lập kế hoạch sản xuất"
      />
      <div className="space-y-4 pb-8">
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
            { label: "Kế hoạch sản xuất", to: listPath },
            {
              label: isSingleEditMode
                ? "Chỉnh sửa"
                : isBulkEditMode
                  ? "Sửa cả tháng"
                  : "Lập kế hoạch",
            },
          ]}
          title={
            isSingleEditMode && existingPlanQuery.data
              ? `Chỉnh sửa · ${existingPlanQuery.data.productCode} (${existingPlanQuery.data.poCode})`
              : isBulkEditMode
                ? `Sửa kế hoạch T${String(defaultYM.month).padStart(2, "0")}/${defaultYM.year}`
                : "Lập kế hoạch sản xuất"
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {activeWorkshopSummary && step !== 1 && (
                <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
                  <Factory className="h-3.5 w-3.5 text-gray-400" />
                  <span className="font-mono font-semibold text-gray-900 dark:text-white">
                    {activeWorkshopSummary.code}
                  </span>
                  <span className="text-gray-400">—</span>
                  <span>{activeWorkshopSummary.name}</span>
                </span>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (step === 1 && drafts.length > 0) {
                    setStep(2);
                  } else {
                    navigate(listPath);
                  }
                }}
              >
                <ArrowLeft className="h-4 w-4" />
                {step === 1 && drafts.length > 0 ? "Quay lại bảng kế hoạch" : "Quay lại"}
              </Button>
            </div>
          }
        />

        {/* Thanh chỉ báo 3 bước gọn tối giản */}
        {!isSingleEditMode && (
          <nav
            aria-label="Các bước lập kế hoạch"
            className="flex flex-wrap items-center gap-6 border-b border-gray-200 text-xs dark:border-gray-800"
          >
            {(
              [
                [1, "1. Chọn xưởng & sản phẩm"],
                [2, "2. Phân bổ theo ngày"],
                [3, "3. Xác nhận lưu"],
              ] as const
            ).map(([s, label]) => {
              const isActive = step === s;
              const isDone = step > s;
              const canJump = (s === 1) || (s === 2 && drafts.length > 0) || (s === 3 && drafts.length > 0);
              return (
                <button
                  key={s}
                  type="button"
                  disabled={!canJump}
                  onClick={() => {
                    if (canJump) setStep(s);
                  }}
                  className={`-mb-px border-b-2 pb-2.5 font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-brand-500/30 ${
                    isActive
                      ? "border-brand-500 font-semibold text-brand-600 dark:text-brand-400"
                      : isDone
                        ? "cursor-pointer border-transparent text-gray-700 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white"
                        : "cursor-default border-transparent text-gray-400 dark:text-gray-500"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>
        )}

        {scopeQuery.isLoading ? (
          <div className="shadow-theme-xs rounded-xl border border-gray-200 bg-white p-12 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">
            Đang kiểm tra quyền truy cập...
          </div>
        ) : !canManage ? (
          <Alert variant="error" title="Không có quyền thao tác">
            Tài khoản của bạn chỉ có quyền xem, không thể lập hoặc chỉnh sửa kế hoạch sản xuất.
          </Alert>
        ) : (isSingleEditMode && existingPlanQuery.isLoading) ||
          (isBulkEditMode && !bulkLoaded && loadQuery.isLoading) ? (
          <div className="shadow-theme-xs rounded-xl border border-gray-200 bg-white p-12 text-center text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">
            Đang tải dữ liệu kế hoạch...
          </div>
        ) : isSingleEditMode && existingPlanQuery.isError ? (
          <Alert variant="error" title="Không tải được kế hoạch">
            {getApiError(existingPlanQuery.error, "Vui lòng quay lại danh sách và thử lại.").message}
          </Alert>
        ) : (
          <>
            {step === 1 && !isSingleEditMode && (
              <PlanStepPickProducts
                workshops={workshops}
                selectedWorkshopId={selectedWorkshopId}
                lockedWorkshopId={isBulkEditMode ? selectedWorkshopId : undefined}
                selectedProducts={selectedProducts}
                todayVN={todayVN}
                onSelectWorkshop={setSelectedWorkshopId}
                onToggleProduct={handleToggleProduct}
                onClearSelectedProducts={() => setSelectedProducts([])}
                onBackToSheet={drafts.length > 0 ? () => setStep(2) : undefined}
                onContinueManual={handleContinueManual}
                onContinueAutoSpread={handleContinueAutoSpread}
              />
            )}

            {step === 2 && (
              <PlanStepScheduleCalendar
                drafts={drafts}
                activeIdx={activeDraftIdx}
                isSingleEditMode={isSingleEditMode}
                isBulkEditMode={isBulkEditMode}
                calYear={calYear}
                calMonth={calMonth}
                onChangeCalYM={(y, m) => {
                  setCalYear(y);
                  setCalMonth(m);
                }}
                todayVN={todayVN}
                workshopDailyLoad={loadQuery.data?.summary.workshopDailyLoad}
                existingWorkshopPlans={loadQuery.data?.items}
                isSavingSingle={
                  mutations.createPlan.isPending ||
                  mutations.updatePlan.isPending ||
                  mutations.batchUpsertPlans.isPending
                }
                onSelectDraft={setActiveDraftIdx}
                onMoveDraft={handleMoveDraft}
                onUpdateDraftAt={handleUpdateDraftAt}
                onUpdateAllDrafts={handleUpdateAllDrafts}
                onReplaceDrafts={handleReplaceDrafts}
                onUndo={handleUndo}
                undoCount={undoStack.length}
                onBackToPick={() => setStep(1)}
                onSaveSingleNow={() => void handleSaveSingleNow()}
                onGoToReview={() => setStep(3)}
              />
            )}

            {step === 3 && !isSingleEditMode && (
              <PlanStepReviewBatch
                drafts={drafts}
                defaultYear={defaultYM.year}
                defaultMonth={defaultYM.month}
                workshopDailyLoad={loadQuery.data?.summary.workshopDailyLoad}
                rowStatuses={rowStatuses}
                isSaving={isBatchSaving}
                onEditDraft={(idx) => {
                  setActiveDraftIdx(idx);
                  setStep(2);
                }}
                onRemoveDraft={(key) => {
                  setDrafts((prev) => prev.filter((d) => d.draftKey !== key));
                  setSelectedProducts((prev) =>
                    prev.filter((p) => `${p.productId}::${selectedWorkshopId}` !== key),
                  );
                }}
                onBackToCalendar={() => setStep(2)}
                onSaveAll={(onlyFailed) => void handleSaveBatch(onlyFailed)}
                onFinishToList={() => navigate(listPath)}
              />
            )}
          </>
        )}
      </div>
    </>
  );
}
