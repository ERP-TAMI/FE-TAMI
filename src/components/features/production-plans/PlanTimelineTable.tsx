import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowRightLeft,
  Calculator,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Edit3,
  History,
  KeyRound,
  Layers,
  Lock,
  Minus,
  Monitor,
  MoreHorizontal,
  MoreVertical,
  Percent,
  Plus,
  Sliders,
  Trash2,
  X,
} from "lucide-react";
import {
  computeDualDeadlineBadges,
  formatIsoDate,
  formatShortDate,
  formatVnNumber,
  getNextYearMonth,
  getWeekdayShortLabel,
  groupTimelineRowsByProduct,
  hasMonthlyInsufficiency,
  isSunday,
  mergeTimelineRowsByProductWorkshop,
  type MergedTimelineRow,
} from "@/lib/productionPlanCalc";
import type {
  PlanPeriodDescriptor,
  PlanViewMode,
  ProductionPlanCapabilities,
  ProductionPlanView,
  WorkshopDailyLoadMap,
} from "@/types/productionPlan";
import { PlanDayCell } from "./PlanDayCell";
import { PlanFeasibilityBadge } from "./PlanFeasibilityBadge";

const COLLAPSED_MONTH_WIDTH = 92;
const VIRTUAL_BUFFER_PX = 900;

export type PlanAdjustHint = {
  plan: ProductionPlanView;
  planDate: string;
  plannedQty: number;
  actualQty: number;
};

type PlanTimelineTableProps = {
  items: ProductionPlanView[];
  periods: PlanPeriodDescriptor[];
  viewMode?: PlanViewMode;
  anchorYear: number;
  anchorMonth: number;
  todayVN: string;
  yesterdayVN: string;
  capabilities: ProductionPlanCapabilities;
  workshopDailyLoad: WorkshopDailyLoadMap;
  tvMode?: boolean;
  toolbarSlot?: ReactNode;
  adjustHint?: PlanAdjustHint | null;
  onApplyAdjustHint?: () => void;
  onDismissAdjustHint?: () => void;
  onViewModeChange?: (mode: PlanViewMode) => void;
  onSelectQuarter?: (quarter: 1 | 2 | 3 | 4) => void;
  onStepPeriod?: (delta: number) => void;
  onSavePlannedDay: (plan: ProductionPlanView, planDate: string, value: number) => void;
  onUnlockDay: (plan: ProductionPlanView, planDate: string) => void;
  onSaveActualDay: (plan: ProductionPlanView, planDate: string, value: number) => void;
  onToggleActualUnlock?: (plan: ProductionPlanView, unlock: boolean) => void;
  onEditPlan: (plan: ProductionPlanView) => void;
  onOpenBulkEdit?: () => void;
  onDeletePlan: (plan: ProductionPlanView) => void;
  onOpenDynamicAdjust: (plan: ProductionPlanView) => void;
  onOpenCalculator: (plan: ProductionPlanView) => void;
  onOpenTransfer: (plan: ProductionPlanView) => void;
  onOpenHistory: (plan: ProductionPlanView) => void;
  onOpenTvForWorkshop: (workshopId: string) => void;
  onViewProduct?: (plan: ProductionPlanView) => void;
  onViewPo?: (plan: ProductionPlanView) => void;
};

type RowMenuState = {
  plan: ProductionPlanView;
  top: number;
  left: number;
};

type RiskTooltipState = {
  top: number;
  left: number;
  productCode: string;
  ycDelayDays: number;
  etdDelayDays: number;
  endDate: string | null;
  deadline: string | null;
};

type DayColDescriptor = {
  iso: string;
  ymKey: string;
  dayNum: number;
  month: number;
  year: number;
  weekday: string;
  sunday: boolean;
  collapsed?: boolean;
  widthPx: number;
};

function findFirstColumnAtOffset(offsets: number[], targetPx: number): number {
  let lo = 0;
  let hi = offsets.length - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (offsets[mid + 1] <= targetPx) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(0, lo);
}

export function PlanTimelineTable({
  items,
  periods,
  viewMode = "1m",
  anchorYear,
  anchorMonth,
  todayVN,
  yesterdayVN,
  capabilities,
  workshopDailyLoad,
  tvMode = false,
  toolbarSlot,
  adjustHint = null,
  onApplyAdjustHint,
  onDismissAdjustHint,
  onViewModeChange,
  onSelectQuarter,
  onStepPeriod,
  onSavePlannedDay,
  onUnlockDay,
  onSaveActualDay,
  onToggleActualUnlock,
  onEditPlan,
  onOpenBulkEdit,
  onDeletePlan,
  onOpenDynamicAdjust,
  onOpenCalculator,
  onOpenTransfer,
  onOpenHistory,
  onOpenTvForWorkshop,
  onViewProduct,
  onViewPo,
}: PlanTimelineTableProps) {
  const [rowMenu, setRowMenu] = useState<RowMenuState | null>(null);
  const [riskTooltip, setRiskTooltip] = useState<RiskTooltipState | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [isColumnsShrunk, setIsColumnsShrunk] = useState(tvMode);
  const [isPercentMode, setIsPercentMode] = useState(false);
  const [isGroupedMode, setIsGroupedMode] = useState(false);
  const [collapsedMonths, setCollapsedMonths] = useState<Set<string>>(new Set());
  const [collapsedWorkshops, setCollapsedWorkshops] = useState<Set<string>>(new Set());
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(1200);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const optionsRef = useRef<HTMLDivElement>(null);
  const pendingScrollEdgeRef = useRef<"start" | "end" | null>(null);

  const dayColWidth = tvMode ? 78 : 64;
  const isMultiMonth = periods.length > 1;
  const showMonthNavEdges = !isMultiMonth && !tvMode && Boolean(onStepPeriod);
  const currentQuarter = (Math.floor((anchorMonth - 1) / 3) + 1) as 1 | 2 | 3 | 4;

  // Khóa định danh tập kỳ đang xem để reset trạng thái thu gọn khi chuyển kỳ/chế độ
  const periodsSignature = useMemo(
    () => periods.map((p) => `${p.year}-${p.month}`).join(","),
    [periods],
  );

  useEffect(() => {
    setCollapsedMonths(new Set());
    setScrollLeft(0);
  }, [periodsSignature]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const syncWidth = () => setViewportWidth(el.clientWidth || 1200);
    syncWidth();
    window.addEventListener("resize", syncWidth);
    return () => window.removeEventListener("resize", syncWidth);
  }, []);

  const openRowMenu = (plan: ProductionPlanView, rect: DOMRect) => {
    const menuHeight = 320;
    const openUp = rect.bottom + menuHeight > window.innerHeight - 12;
    const top = openUp
      ? Math.max(12, rect.top - menuHeight - 4)
      : Math.min(window.innerHeight - menuHeight - 12, rect.bottom + 4);
    const left = Math.max(12, Math.min(window.innerWidth - 232, rect.left));
    setRowMenu((prev) => (prev?.plan.id === plan.id ? null : { plan, top, left }));
  };

  useEffect(() => {
    if (!rowMenu) return;
    const close = () => setRowMenu(null);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [rowMenu]);

  useEffect(() => {
    if (!optionsOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (optionsRef.current && !optionsRef.current.contains(e.target as Node)) {
        setOptionsOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [optionsOpen]);

  // Xây dựng danh sách cột ngày đầy đủ (hỗ trợ thu gọn tháng ở MỌI chế độ nhiều tháng: 3m, quarter, 12m)
  const allDateColumns = useMemo<DayColDescriptor[]>(() => {
    const cols: DayColDescriptor[] = [];
    for (const p of periods) {
      const ymKey = `${p.year}-${String(p.month).padStart(2, "0")}`;
      if (periods.length > 1 && collapsedMonths.has(ymKey)) {
        cols.push({
          iso: `${ymKey}-collapsed`,
          ymKey,
          dayNum: 0,
          month: p.month,
          year: p.year,
          weekday: "",
          sunday: false,
          collapsed: true,
          widthPx: COLLAPSED_MONTH_WIDTH,
        });
        continue;
      }
      for (let d = 1; d <= p.daysInMonth; d++) {
        const iso = formatIsoDate(p.year, p.month, d);
        cols.push({
          iso,
          ymKey,
          dayNum: d,
          month: p.month,
          year: p.year,
          weekday: getWeekdayShortLabel(iso),
          sunday: isSunday(iso),
          widthPx: dayColWidth,
        });
      }
    }
    return cols;
  }, [periods, collapsedMonths, dayColWidth]);

  // Mảng prefix-sum tọa độ ngang giúp virtualization chiều rộng động chuẩn từng pixel
  const colOffsets = useMemo(() => {
    const offsets = new Array<number>(allDateColumns.length + 1);
    offsets[0] = 0;
    for (let i = 0; i < allDateColumns.length; i++) {
      offsets[i + 1] = offsets[i] + allDateColumns[i].widthPx;
    }
    return offsets;
  }, [allDateColumns]);

  const totalDateWidth = colOffsets[allDateColumns.length] ?? 0;

  // Tự động cuộn ngang:
  // 1) Khi người dùng bấm cột chuyển tháng ở 2 đầu bảng 1m (cuộn về đầu/cuối tháng mới)
  // 2) Mặc định ở MỌI chế độ (Tháng, 3 Tháng, Quý, Năm, TV): nếu Hôm nay nằm trong kỳ đang xem,
  //    tự cuộn ngang tới gần Hôm nay (todayVN - 2 ngày) để thấy ngay dữ liệu đang chạy
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const rafId = window.requestAnimationFrame(() => {
      if (pendingScrollEdgeRef.current) {
        const edge = pendingScrollEdgeRef.current;
        pendingScrollEdgeRef.current = null;
        const target = edge === "end" ? el.scrollWidth : 0;
        el.scrollLeft = target;
        setScrollLeft(target);
        return;
      }

      if (todayVN) {
        const todayIdx = allDateColumns.findIndex((c) => !c.collapsed && c.iso === todayVN);
        if (todayIdx >= 0) {
          const nonStickyInfoPx = isColumnsShrunk
            ? !tvMode
              ? 44
              : 0
            : 116 + 64 + 104 + (!tvMode ? 44 : 0);
          const leftEdgePx = showMonthNavEdges ? 46 : 0;
          const targetIdx = Math.max(0, todayIdx - 2);
          const targetPx = nonStickyInfoPx + leftEdgePx + (colOffsets[targetIdx] ?? 0);
          el.scrollLeft = targetPx;
          setScrollLeft(targetPx);
        }
      }
    });

    return () => window.cancelAnimationFrame(rafId);
    // Chỉ chạy khi đổi kỳ hoặc chế độ xem (không kéo lại khi người dùng thu gọn từng tháng)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodsSignature, tvMode, todayVN, items.length > 0]);

  // Prefix-Sum Variable-Width Virtualization cho bảng > 80 cột (chế độ Năm 12 tháng)
  const isVirtual = allDateColumns.length > 80;
  let virtualStart = 0;
  let virtualEnd = allDateColumns.length;
  if (isVirtual) {
    const minPx = Math.max(0, scrollLeft - VIRTUAL_BUFFER_PX);
    const maxPx = scrollLeft + viewportWidth + VIRTUAL_BUFFER_PX;
    virtualStart = findFirstColumnAtOffset(colOffsets, minPx);
    virtualEnd = Math.min(
      allDateColumns.length,
      findFirstColumnAtOffset(colOffsets, maxPx) + 2,
    );
  }
  const visibleDateColumns = isVirtual
    ? allDateColumns.slice(virtualStart, virtualEnd)
    : allDateColumns;
  const virtualBeforePx = isVirtual ? (colOffsets[virtualStart] ?? 0) : 0;
  const virtualAfterPx = isVirtual
    ? Math.max(0, totalDateWidth - (colOffsets[virtualEnd] ?? totalDateWidth))
    : 0;

  // Nhóm header tháng tương ứng với visibleDateColumns (cho 3T, Quý, Năm)
  const visibleMonthGroups = useMemo(() => {
    const groups: Array<{
      ymKey: string;
      year: number;
      month: number;
      count: number;
      collapsed: boolean;
    }> = [];
    for (const col of visibleDateColumns) {
      const last = groups[groups.length - 1];
      if (last && last.ymKey === col.ymKey) {
        last.count += 1;
      } else {
        groups.push({
          ymKey: col.ymKey,
          year: col.year,
          month: col.month,
          count: 1,
          collapsed: Boolean(col.collapsed),
        });
      }
    }
    return groups;
  }, [visibleDateColumns]);

  // Gộp dòng xuyên tháng (3T/Quý/12T) và tùy chọn Gộp mã SP (tổng hợp đa xưởng)
  const mergedRows = useMemo<MergedTimelineRow[]>(() => {
    const base = mergeTimelineRowsByProductWorkshop(items, anchorYear, anchorMonth);
    return isGroupedMode && capabilities.canManagePlans
      ? groupTimelineRowsByProduct(base, todayVN)
      : base;
  }, [items, anchorYear, anchorMonth, isGroupedMode, capabilities.canManagePlans, todayVN]);

  const groupedByWorkshop = useMemo(() => {
    if (isGroupedMode && capabilities.canManagePlans) {
      return [
        {
          workshopId: "ALL_GROUPED",
          workshopCode: "TỔNG HỢP",
          workshopName: "Gộp theo Mã sản phẩm (tất cả xưởng)",
          dailyCapacity: 0,
          rows: mergedRows,
        },
      ];
    }
    const map = new Map<
      string,
      {
        workshopId: string;
        workshopCode: string;
        workshopName: string;
        dailyCapacity: number;
        rows: MergedTimelineRow[];
      }
    >();
    for (const row of mergedRows) {
      const existing = map.get(row.workshopId);
      if (existing) {
        existing.rows.push(row);
      } else {
        map.set(row.workshopId, {
          workshopId: row.workshopId,
          workshopCode: row.workshopCode,
          workshopName: row.workshopName,
          dailyCapacity: row.workshopDailyCapacity,
          rows: [row],
        });
      }
    }
    return [...map.values()];
  }, [mergedRows, isGroupedMode, capabilities.canManagePlans]);

  const atRiskCount = useMemo(
    () => mergedRows.filter((r) => computeDualDeadlineBadges(r.anchorPlan).hasAnyRisk).length,
    [mergedRows],
  );

  const allPeriodYmKeys = useMemo(
    () => periods.map((p) => `${p.year}-${String(p.month).padStart(2, "0")}`),
    [periods],
  );
  const areAllMonthsCollapsed =
    isMultiMonth && allPeriodYmKeys.every((k) => collapsedMonths.has(k));

  const toggleMonthCollapse = (ymKey: string) => {
    setCollapsedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(ymKey)) next.delete(ymKey);
      else next.add(ymKey);
      return next;
    });
  };

  const toggleAllMonths = () => {
    if (areAllMonthsCollapsed) {
      setCollapsedMonths(new Set());
    } else {
      setCollapsedMonths(new Set(allPeriodYmKeys));
    }
  };

  const toggleWorkshopCollapse = (wsId: string) => {
    setCollapsedWorkshops((prev) => {
      const next = new Set(prev);
      if (next.has(wsId)) next.delete(wsId);
      else next.add(wsId);
      return next;
    });
  };

  const handleStepEdgeMonth = (delta: -1 | 1) => {
    if (!onStepPeriod) return;
    pendingScrollEdgeRef.current = delta < 0 ? "end" : "start";
    onStepPeriod(delta);
  };

  // Tính nhãn tháng trước / tháng sau cho 2 cột điều hướng ở chế độ 1 tháng
  const prevMonthInfo = useMemo(
    () => getNextYearMonth(anchorYear, anchorMonth, -1),
    [anchorYear, anchorMonth],
  );
  const nextMonthInfo = useMemo(
    () => getNextYearMonth(anchorYear, anchorMonth, 1),
    [anchorYear, anchorMonth],
  );
  const prevMonthShort =
    prevMonthInfo.year !== anchorYear
      ? `T${String(prevMonthInfo.month).padStart(2, "0")}/${String(prevMonthInfo.year).slice(-2)}`
      : `T${String(prevMonthInfo.month).padStart(2, "0")}`;
  const nextMonthShort =
    nextMonthInfo.year !== anchorYear
      ? `T${String(nextMonthInfo.month).padStart(2, "0")}/${String(nextMonthInfo.year).slice(-2)}`
      : `T${String(nextMonthInfo.month).padStart(2, "0")}`;

  // Tính tổng KH / TT cho 1 dòng sản phẩm trong 1 tháng thu gọn (ymKey)
  const getRowMonthSummary = (row: MergedTimelineRow, ymKey: string) => {
    if (!row.isGrouped) {
      const p = row.plansByMonth[ymKey];
      return {
        planned: p?.plannedQuantity ?? 0,
        actual: p?.totalActualQuantity ?? 0,
      };
    }
    const prefix = `${ymKey}-`;
    let planned = 0;
    let actual = 0;
    for (const [iso, d] of Object.entries(row.dayMap)) {
      if (iso.startsWith(prefix)) {
        planned += d.plannedQuantity;
        actual += d.actualQuantity;
      }
    }
    return { planned, actual };
  };

  // Tính tổng KH / TT cho cả nhóm xưởng trong 1 tháng thu gọn (ymKey)
  const getWorkshopMonthSummary = (
    group: { workshopId: string; rows: MergedTimelineRow[] },
    ymKey: string,
  ) => {
    const prefix = `${ymKey}-`;
    if (isGroupedMode) {
      let planned = 0;
      let actual = 0;
      for (const r of group.rows) {
        const s = getRowMonthSummary(r, ymKey);
        planned += s.planned;
        actual += s.actual;
      }
      return { planned, actual };
    }
    const byDate = workshopDailyLoad[group.workshopId]?.byDate;
    if (!byDate) return { planned: 0, actual: 0 };
    let planned = 0;
    let actual = 0;
    for (const [iso, entry] of Object.entries(byDate)) {
      if (iso.startsWith(prefix)) {
        planned += entry.totalPlanned;
        actual += entry.totalActual;
      }
    }
    return { planned, actual };
  };

  const showActionCol = !tvMode;
  const leftColSpan = (isColumnsShrunk ? 1 : 7) + (showActionCol ? 1 : 0);

  const headerPeriodTitle = (() => {
    if (periods.length === 1) {
      return `Tháng ${String(periods[0].month).padStart(2, "0")} / ${periods[0].year}`;
    }
    if (viewMode === "quarter") {
      return `Quý ${currentQuarter} / ${anchorYear} (T${String(periods[0].month).padStart(2, "0")} – T${String(periods[periods.length - 1].month).padStart(2, "0")})`;
    }
    if (viewMode === "3m") {
      const first = periods[0];
      const last = periods[periods.length - 1];
      return `3 Tháng (T${String(first.month).padStart(2, "0")}/${first.year} – T${String(last.month).padStart(2, "0")}/${last.year})`;
    }
    return `Năm ${anchorYear} (12 tháng)`;
  })();

  // Thanh ngữ cảnh 1 hàng gọn sạch gắn liền đầu bảng: Trái [Cảnh báo / Gợi ý điều chỉnh] | Giữa [Tháng MM/YYYY căn giữa] | Phải [Chú thích + Thu gọn hết + ⋯]
  const contextSubBar = (
    <div className="grid grid-cols-1 items-center gap-2 border-b border-gray-200 bg-white px-4 py-2 sm:grid-cols-3 dark:border-gray-800 dark:bg-gray-900">
      {/* Trái: Gợi ý điều chỉnh động hoặc cảnh báo trễ hạn */}
      <div className="flex min-w-0 items-center gap-2 text-xs">
        {adjustHint ? (
          <div className="flex flex-wrap items-center gap-2">
            <Sliders className="h-3.5 w-3.5 shrink-0 text-brand-600 dark:text-brand-400" />
            <span className="text-gray-700 dark:text-gray-200">
              <strong className="font-semibold text-gray-900 dark:text-white">
                {adjustHint.plan.productCode}
              </strong>{" "}
              ({formatShortDate(adjustHint.planDate)}):{" "}
              {adjustHint.actualQty > adjustHint.plannedQty ? (
                <span className="font-semibold text-success-600 dark:text-success-400">
                  Vượt +{formatVnNumber(adjustHint.actualQty - adjustHint.plannedQty)} sp
                </span>
              ) : (
                <span className="font-semibold text-error-600 dark:text-error-400">
                  Thiếu {formatVnNumber(adjustHint.plannedQty - adjustHint.actualQty)} sp
                </span>
              )}
            </span>
            {onApplyAdjustHint && (
              <button
                type="button"
                onClick={onApplyAdjustHint}
                className="inline-flex cursor-pointer items-center rounded-md bg-brand-500 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-brand-600"
              >
                Điều chỉnh động
              </button>
            )}
            {onDismissAdjustHint && (
              <button
                type="button"
                aria-label="Đóng gợi ý điều chỉnh"
                onClick={onDismissAdjustHint}
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ) : atRiskCount > 0 ? (
          <>
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning-600 dark:text-warning-400" />
            <span className="truncate text-gray-600 dark:text-gray-300">
              <strong className="font-semibold text-gray-900 dark:text-white">
                {atRiskCount} kế hoạch
              </strong>{" "}
              trễ hạn — rê chuột vào{" "}
              <span className="font-semibold text-error-600 dark:text-error-400">⚠</span> ở mã hàng
            </span>
          </>
        ) : (
          <span className="text-gray-500 dark:text-gray-400">
            Hiển thị{" "}
            <strong className="font-semibold text-gray-900 dark:text-white">
              {mergedRows.length}
            </strong>{" "}
            dòng kế hoạch
          </span>
        )}
      </div>

      {/* Giữa: Kỳ đang xem căn giữa tuyệt đối */}
      <div className="text-center text-sm font-semibold tracking-tight text-gray-900 dark:text-white">
        {headerPeriodTitle}
      </div>

      {/* Phải: Chú thích 3 mức + Thu gọn hết + Menu tùy chọn ⋯ */}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-success-500" />
            Đạt
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-error-500" />
            Chưa đạt
          </span>
        </div>

        {isMultiMonth && items.length > 0 && (
          <button
            type="button"
            onClick={toggleAllMonths}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-gray-200 bg-white px-2 text-xs font-medium whitespace-nowrap text-gray-700 transition hover:bg-gray-50 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          >
            {areAllMonthsCollapsed ? (
              <>
                <Plus className="h-3 w-3" />
                Mở hết
              </>
            ) : (
              <>
                <Minus className="h-3 w-3" />
                Thu gọn hết
              </>
            )}
          </button>
        )}

        {items.length > 0 && (
          <div ref={optionsRef} className="relative">
            <button
              type="button"
              onClick={() => setOptionsOpen((v) => !v)}
              title="Tùy chọn hiển thị bảng"
              aria-label="Tùy chọn hiển thị bảng"
              aria-expanded={optionsOpen}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-transparent text-gray-500 transition hover:border-gray-200 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-400 dark:hover:border-gray-700 dark:hover:bg-gray-800 dark:hover:text-white"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {optionsOpen && (
              <div className="shadow-theme-lg absolute top-full right-0 z-40 mt-1.5 w-56 rounded-xl border border-gray-200 bg-white py-1.5 dark:border-gray-800 dark:bg-gray-900">
                <div className="px-3 py-1 text-[11px] font-medium text-gray-400">
                  Hiển thị bảng
                </div>
                <button
                  type="button"
                  onClick={() => setIsColumnsShrunk((v) => !v)}
                  className="text-theme-xs flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <span className="inline-flex items-center gap-2">
                    <Columns2 className="h-3.5 w-3.5 text-gray-400" />
                    Thu gọn cột thông tin
                  </span>
                  <span
                    className={`h-2 w-2 rounded-full ${isColumnsShrunk ? "bg-brand-500" : "bg-gray-200 dark:bg-gray-700"}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setIsPercentMode((v) => !v)}
                  className="text-theme-xs flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <span className="inline-flex items-center gap-2">
                    <Percent className="h-3.5 w-3.5 text-gray-400" />
                    Hiển thị tiến độ %
                  </span>
                  <span
                    className={`h-2 w-2 rounded-full ${isPercentMode ? "bg-brand-500" : "bg-gray-200 dark:bg-gray-700"}`}
                  />
                </button>
                {capabilities.canManagePlans && (
                  <button
                    type="button"
                    onClick={() => setIsGroupedMode((v) => !v)}
                    className="text-theme-xs flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Layers className="h-3.5 w-3.5 text-gray-400" />
                      Gộp theo mã SP
                    </span>
                    <span
                      className={`h-2 w-2 rounded-full ${isGroupedMode ? "bg-success-500" : "bg-gray-200 dark:bg-gray-700"}`}
                    />
                  </button>
                )}
                {capabilities.canManagePlans && !tvMode && onOpenBulkEdit && (
                  <>
                    <div className="my-1 border-t border-gray-100 dark:border-gray-800" />
                    <button
                      type="button"
                      onClick={() => {
                        setOptionsOpen(false);
                        onOpenBulkEdit();
                      }}
                      className="text-theme-xs flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left font-semibold text-brand-600 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-500/15"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Sửa kế hoạch cả tháng
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  // Giữ tương thích với props (onViewModeChange / onSelectQuarter đã chuyển lên PlanFilterBar)
  void onViewModeChange;
  void onSelectQuarter;

  if (items.length === 0) {
    return (
      <div className="shadow-theme-xs overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        {toolbarSlot}
        {contextSubBar}
        <div className="p-12 text-center">
          <p className="text-theme-base font-semibold text-gray-900 dark:text-white">
            Chưa có kế hoạch sản xuất trong kỳ {headerPeriodTitle}.
          </p>
          <p className="text-theme-xs mt-1 text-gray-500 dark:text-gray-400">
            Chuyển sang kỳ khác bằng nút ‹ / › hoặc nhấn Lập kế hoạch để tạo mới.
          </p>
          {showMonthNavEdges && (
            <div className="mt-4 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => handleStepEdgeMonth(-1)}
                className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 transition hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Sang {prevMonthShort}
              </button>
              <button
                type="button"
                onClick={() => handleStepEdgeMonth(1)}
                className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 transition hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
              >
                Sang {nextMonthShort}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Khung bảng hợp nhất chuẩn ERP: Toolbar lọc -> Thanh ngữ cảnh -> Bảng dữ liệu */}
      <div className="shadow-theme-xs overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        {toolbarSlot}
        {contextSubBar}

        <div
          ref={scrollContainerRef}
          className="overflow-x-auto"
          onScroll={(e) => {
            if (isVirtual) setScrollLeft(e.currentTarget.scrollLeft);
          }}
        >
          <table className="w-max min-w-full border-separate border-spacing-0 text-left">
            <thead>
              {/* Hàng nhóm tháng cho TẤT CẢ chế độ nhiều tháng (3T, Quý, Năm) kèm nút [-] / [+] */}
              {isMultiMonth && (
                <tr className="bg-brand-50/70 dark:bg-gray-800">
                  <th
                    colSpan={isColumnsShrunk ? 1 : 4}
                    className={`sticky left-0 z-30 border-r-2 border-b border-gray-200 bg-gray-50 px-4 py-2 text-xs font-semibold text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 ${
                      isColumnsShrunk ? "w-[220px] min-w-[220px]" : "w-[444px] min-w-[444px]"
                    }`}
                  >
                    Các tháng trong kỳ
                  </th>
                  {leftColSpan > (isColumnsShrunk ? 1 : 4) && (
                    <th
                      colSpan={leftColSpan - (isColumnsShrunk ? 1 : 4)}
                      className="border-r border-b border-gray-200 bg-gray-50 px-3 py-2 text-xs font-medium text-gray-400 dark:border-gray-700 dark:bg-gray-800"
                    />
                  )}
                  {virtualBeforePx > 0 && (
                    <th
                      className="border-b border-brand-100 bg-brand-50/80 dark:border-gray-700 dark:bg-gray-800"
                      style={{ width: virtualBeforePx, minWidth: virtualBeforePx }}
                    />
                  )}
                  {visibleMonthGroups.map((grp) => (
                    <th
                      key={grp.ymKey}
                      colSpan={grp.count}
                      className={`border-r border-b border-brand-200/80 px-2.5 py-2 text-xs font-bold last:border-r-0 dark:border-gray-700 ${
                        grp.collapsed
                          ? "bg-brand-100/70 text-center text-brand-900 dark:bg-brand-900/40 dark:text-brand-200"
                          : "bg-brand-50 text-left text-brand-800 dark:bg-brand-950/50 dark:text-brand-200"
                      }`}
                    >
                      <div
                        className={
                          grp.collapsed
                            ? "inline-flex items-center justify-center gap-1 whitespace-nowrap"
                            : `sticky inline-flex items-center gap-2 whitespace-nowrap ${
                                isColumnsShrunk ? "left-[232px]" : "left-[456px]"
                              }`
                        }
                      >
                        <span>
                          {grp.collapsed
                            ? `T${String(grp.month).padStart(2, "0")}`
                            : `Tháng ${String(grp.month).padStart(2, "0")} / ${grp.year}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleMonthCollapse(grp.ymKey)}
                          title={
                            grp.collapsed
                              ? `Mở rộng Tháng ${String(grp.month).padStart(2, "0")}/${grp.year}`
                              : `Thu gọn Tháng ${String(grp.month).padStart(2, "0")}/${grp.year}`
                          }
                          aria-label={
                            grp.collapsed
                              ? `Mở rộng Tháng ${grp.month}`
                              : `Thu gọn Tháng ${grp.month}`
                          }
                          className={`inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded border text-[11px] font-bold transition ${
                            grp.collapsed
                              ? "border-brand-500 bg-brand-600 text-white hover:bg-brand-700"
                              : "border-brand-300 bg-white text-brand-700 hover:bg-brand-100 dark:border-brand-600 dark:bg-gray-900 dark:text-brand-300 dark:hover:bg-brand-900/50"
                          }`}
                        >
                          {grp.collapsed ? (
                            <Plus className="h-3 w-3" />
                          ) : (
                            <Minus className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    </th>
                  ))}
                  {virtualAfterPx > 0 && (
                    <th
                      className="border-b border-brand-100 bg-brand-50/80 dark:border-gray-700 dark:bg-gray-800"
                      style={{ width: virtualAfterPx, minWidth: virtualAfterPx }}
                    />
                  )}
                </tr>
              )}

              {/* Hàng tiêu đề cột + ngày */}
              <tr className="bg-gray-50/90 text-xs font-semibold text-gray-600 dark:bg-gray-800/80 dark:text-gray-300">
                <th className="sticky left-0 z-30 w-[220px] min-w-[220px] border-r border-b border-gray-200 bg-gray-50 px-4 py-2.5 align-middle text-xs font-semibold text-gray-700 dark:border-gray-800 dark:bg-gray-800 dark:text-gray-200">
                  <div className="flex items-center justify-between gap-2">
                    <span>Mã hàng (MH) / PO</span>
                    <button
                      type="button"
                      onClick={() => setIsColumnsShrunk((v) => !v)}
                      title={
                        isColumnsShrunk
                          ? "Mở rộng cột SL KH, SLSX, CÒN (ghim) và thông tin chi tiết"
                          : "Thu gọn các cột thông tin để xem thêm nhiều ngày"
                      }
                      aria-label={
                        isColumnsShrunk ? "Mở rộng cột thông tin" : "Thu gọn cột thông tin"
                      }
                      className={`inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded border text-[11px] font-bold transition ${
                        isColumnsShrunk
                          ? "border-brand-500 bg-brand-500 text-white hover:bg-brand-600"
                          : "border-gray-300 bg-white text-gray-600 hover:border-gray-400 hover:text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-300"
                      }`}
                    >
                      {isColumnsShrunk ? (
                        <Plus className="h-3 w-3" />
                      ) : (
                        <Minus className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                </th>
                {isColumnsShrunk ? (
                  showActionCol && (
                    <th className="w-11 min-w-11 border-r border-b border-gray-200 bg-gray-50 px-1 py-2.5 text-center align-middle dark:border-gray-800 dark:bg-gray-800">
                      ⋯
                    </th>
                  )
                ) : (
                  <>
                    <th className="sticky left-[220px] z-30 w-[76px] min-w-[76px] border-r border-b border-gray-200 bg-gray-50 px-2.5 py-2.5 text-right align-middle dark:border-gray-800 dark:bg-gray-800">
                      SL KH
                    </th>
                    <th className="sticky left-[296px] z-30 w-[76px] min-w-[76px] border-r border-b border-gray-200 bg-gray-50 px-2.5 py-2.5 text-right align-middle dark:border-gray-800 dark:bg-gray-800">
                      SLSX
                    </th>
                    <th className="sticky left-[372px] z-30 w-[72px] min-w-[72px] border-r-2 border-b border-gray-300 bg-gray-50 px-2.5 py-2.5 text-right align-middle shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] dark:border-gray-700 dark:bg-gray-800">
                      CÒN
                    </th>
                    <th className="w-[116px] min-w-[116px] border-r border-b border-gray-200 bg-gray-50 px-3 py-2.5 align-middle dark:border-gray-800 dark:bg-gray-800">
                      Ghi chú
                    </th>
                    <th className="w-[64px] min-w-[64px] border-r border-b border-gray-200 bg-gray-50 px-2 py-2.5 text-center align-middle dark:border-gray-800 dark:bg-gray-800">
                      Xuất
                    </th>
                    <th className="w-[104px] min-w-[104px] border-r border-b border-gray-200 bg-gray-50 px-2.5 py-2.5 align-middle dark:border-gray-800 dark:bg-gray-800">
                      Mục tiêu
                    </th>
                    {showActionCol && (
                      <th className="w-11 min-w-11 border-r border-b border-gray-200 bg-gray-50 px-1 py-2.5 text-center align-middle dark:border-gray-800 dark:bg-gray-800">
                        ⋯
                      </th>
                    )}
                  </>
                )}

                {/* Cột điều hướng Tháng trước ở đầu vùng ngày (chế độ 1 tháng) */}
                {showMonthNavEdges && (
                  <th className="w-[46px] min-w-[46px] border-r border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-800" />
                )}

                {virtualBeforePx > 0 && (
                  <th
                    className="border-r border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-800"
                    style={{ width: virtualBeforePx, minWidth: virtualBeforePx }}
                  />
                )}

                {visibleDateColumns.map((col) => {
                  if (col.collapsed) {
                    return (
                      <th
                        key={col.iso}
                        style={{ width: COLLAPSED_MONTH_WIDTH, minWidth: COLLAPSED_MONTH_WIDTH }}
                        className="border-r border-b border-gray-200 bg-brand-50/40 px-1.5 py-2 text-center align-middle text-[11px] font-bold text-brand-700 dark:border-gray-800 dark:bg-brand-950/25 dark:text-brand-300"
                      >
                        <button
                          type="button"
                          onClick={() => toggleMonthCollapse(col.ymKey)}
                          title={`Bấm để mở rộng Tháng ${String(col.month).padStart(2, "0")}/${col.year}`}
                          className="cursor-pointer hover:underline"
                        >
                          Tổng T{String(col.month).padStart(2, "0")}
                        </button>
                      </th>
                    );
                  }
                  const isToday = col.iso === todayVN;
                  return (
                    <th
                      key={`day-${col.iso}`}
                      className={`border-r border-b border-gray-200 px-1 py-2 text-center align-middle dark:border-gray-800 ${
                        tvMode ? "w-[78px] min-w-[78px]" : "w-[64px] min-w-[64px]"
                      } ${
                        isToday
                          ? "border-t-2 border-t-brand-500 bg-brand-50/80 dark:bg-brand-500/15"
                          : col.sunday
                            ? "bg-gray-100/90 dark:bg-gray-800/90"
                            : "bg-gray-50 dark:bg-gray-800"
                      }`}
                    >
                      <div className="flex flex-col items-center justify-center">
                        <span
                          className={`leading-tight font-bold tabular-nums ${tvMode ? "text-base" : "text-sm"} ${
                            isToday
                              ? "text-brand-700 dark:text-brand-300"
                              : col.sunday
                                ? "text-gray-500 dark:text-gray-400"
                                : "text-gray-900 dark:text-gray-100"
                          }`}
                        >
                          {col.dayNum}
                        </span>
                        <span
                          className={`text-[11px] leading-tight font-medium ${
                            isToday
                              ? "font-semibold text-brand-600 dark:text-brand-300"
                              : col.sunday
                                ? "text-gray-500 dark:text-gray-400"
                                : "text-gray-400 dark:text-gray-500"
                          }`}
                        >
                          {col.weekday}
                        </span>
                      </div>
                    </th>
                  );
                })}

                {virtualAfterPx > 0 && (
                  <th
                    className="border-r border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-800"
                    style={{ width: virtualAfterPx, minWidth: virtualAfterPx }}
                  />
                )}

                {/* Cột điều hướng Tháng sau ở cuối vùng ngày (chế độ 1 tháng) */}
                {showMonthNavEdges && (
                  <th className="w-[46px] min-w-[46px] border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-800" />
                )}
              </tr>
            </thead>

            <tbody>
              {groupedByWorkshop.map((group) => {
                const wsLoad = workshopDailyLoad[group.workshopId];
                const isWsCollapsed = collapsedWorkshops.has(group.workshopId);

                return (
                  <Fragment key={group.workshopId}>
                    {/* Dòng nhóm Xưởng: nền trung tính, vạch nhấn trái brand-500, badge kỹ thuật slate */}
                    <tr className="bg-gray-50 dark:bg-gray-800/60">
                      <td
                        colSpan={
                          leftColSpan +
                          visibleDateColumns.length +
                          (showMonthNavEdges ? 2 : 0) +
                          (virtualBeforePx > 0 ? 1 : 0) +
                          (virtualAfterPx > 0 ? 1 : 0)
                        }
                        className="border-b border-gray-200 border-l-[3px] border-l-brand-500 px-3.5 py-2 dark:border-gray-800"
                      >
                        <div className="sticky left-3.5 inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleWorkshopCollapse(group.workshopId)}
                            aria-label={isWsCollapsed ? "Mở rộng xưởng" : "Thu gọn xưởng"}
                            className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-gray-500 transition hover:bg-gray-200/70 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700"
                          >
                            {isWsCollapsed ? (
                              <ChevronRight className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </button>
                          <span className="rounded-md border border-gray-300 bg-white px-2 py-0.5 font-mono text-xs font-semibold text-gray-800 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200">
                            {group.workshopCode}
                          </span>
                          <span className="text-sm font-semibold text-gray-900 dark:text-white">
                            {group.workshopName}
                          </span>
                          {!isGroupedMode && !tvMode && (
                            <button
                              type="button"
                              onClick={() => onOpenTvForWorkshop(group.workshopId)}
                              title="Mở màn hình TV cho xưởng này"
                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-gray-400 transition hover:bg-gray-200/70 hover:text-brand-600 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-brand-400"
                            >
                              <Monitor className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Các dòng sản phẩm */}
                    {!isWsCollapsed &&
                      group.rows.map((row, rowIdx) => {
                        const groupNavRowSpan = group.rows.length + 1;
                        const plan = row.anchorPlan;
                        const remaining = row.plannedQuantity - row.totalActualQuantity;
                        const deadline = plan.productDeadline ?? plan.poDeadline;
                        const { ycDelayDays, etdDelayDays, hasAnyRisk } =
                          computeDualDeadlineBadges(plan);
                        const insufficient = !row.isGrouped && hasMonthlyInsufficiency(plan, todayVN);

                        const rowBgCls = insufficient
                          ? "bg-error-50/30 hover:bg-error-50/55 dark:bg-error-500/5 dark:hover:bg-error-500/10"
                          : "hover:bg-gray-50/60 dark:hover:bg-gray-800/30";
                        const stickyBgCls = insufficient
                          ? "bg-[#FFF5F5] dark:bg-gray-900"
                          : "bg-white group-hover:bg-gray-50 dark:bg-gray-900 dark:group-hover:bg-gray-800";

                        return (
                          <tr key={row.rowKey} className={`group transition-colors ${rowBgCls}`}>
                            {/* Cột 1: Mã hàng (MH) / PO + ký hiệu ⚠ nhỏ gọn ở góc trên phải */}
                            <td
                              className={`sticky left-0 z-10 border-r border-b border-gray-100 px-4 py-3 align-middle dark:border-gray-800 ${stickyBgCls}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                {onViewProduct && !tvMode ? (
                                  <button
                                    type="button"
                                    onClick={() => onViewProduct(plan)}
                                    title={`Xem chi tiết sản phẩm ${plan.productCode}`}
                                    className="cursor-pointer truncate text-left text-sm font-bold text-gray-900 transition hover:text-brand-600 hover:underline dark:text-white dark:hover:text-brand-400"
                                  >
                                    {plan.productCode}
                                  </button>
                                ) : (
                                  <span
                                    className={`truncate font-bold text-gray-900 dark:text-white ${
                                      tvMode ? "text-base" : "text-sm"
                                    }`}
                                    title={plan.productCode}
                                  >
                                    {plan.productCode}
                                  </span>
                                )}

                                <div className="flex shrink-0 items-center gap-1 pt-0.5">
                                  {plan.isPastActualUnlockedForStaff && !row.isGrouped && (
                                    <span
                                      title="TPKH đang mở khóa chấm bù cho NVKH"
                                      className="inline-flex h-4 w-4 items-center justify-center rounded bg-warning-100 text-warning-700 dark:bg-warning-500/20 dark:text-warning-300"
                                    >
                                      <KeyRound className="h-2.5 w-2.5" />
                                    </span>
                                  )}
                                  {hasAnyRisk && (
                                    <button
                                      type="button"
                                      aria-label={`Cảnh báo trễ hạn cho ${plan.productCode}`}
                                      onMouseEnter={(e) => {
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        const popH = 156;
                                        const openUp = rect.bottom + popH > window.innerHeight - 12;
                                        setRiskTooltip({
                                          top: openUp
                                            ? Math.max(12, rect.top - popH - 6)
                                            : Math.min(window.innerHeight - popH - 12, rect.bottom + 6),
                                          left: Math.max(12, Math.min(window.innerWidth - 304, rect.left - 12)),
                                          productCode: plan.productCode,
                                          ycDelayDays,
                                          etdDelayDays,
                                          endDate: plan.endDate,
                                          deadline,
                                        });
                                      }}
                                      onMouseLeave={() => setRiskTooltip(null)}
                                      className={`inline-flex h-4.5 w-4.5 cursor-help items-center justify-center rounded-full transition ${
                                        etdDelayDays > 0
                                          ? "bg-error-50 text-error-600 hover:bg-error-100 dark:bg-error-500/20 dark:text-error-400"
                                          : "bg-warning-50 text-warning-600 hover:bg-warning-100 dark:bg-warning-500/20 dark:text-warning-400"
                                      }`}
                                    >
                                      <AlertTriangle className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                                {onViewPo && !tvMode ? (
                                  <button
                                    type="button"
                                    onClick={() => onViewPo(plan)}
                                    title={`Xem chi tiết đơn hàng ${plan.poCode}`}
                                    className="shrink-0 cursor-pointer font-mono font-semibold text-brand-600 hover:underline dark:text-brand-400"
                                  >
                                    {plan.poCode}
                                  </button>
                                ) : (
                                  <span className="shrink-0 font-mono font-semibold text-brand-600 dark:text-brand-400">
                                    {plan.poCode}
                                  </span>
                                )}
                                {row.isGrouped ? (
                                  <span className="rounded bg-success-50 px-1.5 py-0.5 text-[10px] font-semibold text-success-700 dark:bg-success-500/15 dark:text-success-300">
                                    {row.workshopCodes.join(" + ")}
                                  </span>
                                ) : (
                                  <span className="truncate" title={plan.productName}>
                                    · {plan.productName}
                                  </span>
                                )}
                              </div>
                            </td>

                            {isColumnsShrunk ? (
                              showActionCol && (
                                <td className="border-r border-b border-gray-100 px-1 py-2 text-center align-middle dark:border-gray-800">
                                  {!row.isGrouped && (
                                    <button
                                      type="button"
                                      aria-label={`Thao tác cho ${plan.productCode}`}
                                      onClick={(e) =>
                                        openRowMenu(plan, e.currentTarget.getBoundingClientRect())
                                      }
                                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800"
                                    >
                                      <MoreVertical className="h-4 w-4" />
                                    </button>
                                  )}
                                </td>
                              )
                            ) : (
                              <>
                                <td
                                  className={`sticky left-[220px] z-10 border-r border-b border-gray-100 px-2.5 py-2 text-right align-middle text-[13px] font-bold text-gray-900 tabular-nums dark:border-gray-800 dark:text-white ${stickyBgCls}`}
                                >
                                  {formatVnNumber(row.plannedQuantity)}
                                </td>

                                <td
                                  className={`sticky left-[296px] z-10 border-r border-b border-gray-100 px-2.5 py-2 text-right align-middle text-[13px] font-semibold text-brand-700 tabular-nums dark:border-gray-800 dark:text-brand-300 ${stickyBgCls}`}
                                >
                                  {formatVnNumber(row.totalActualQuantity)}
                                </td>

                                <td
                                  className={`sticky left-[372px] z-10 border-r-2 border-b border-gray-300 px-2.5 py-2 text-right align-middle text-[13px] font-bold tabular-nums shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] dark:border-gray-700 ${stickyBgCls} ${
                                    remaining <= 0
                                      ? "text-success-600 dark:text-success-400"
                                      : "text-gray-800 dark:text-gray-200"
                                  }`}
                                >
                                  {formatVnNumber(remaining)}
                                </td>

                                <td
                                  title={plan.note ?? undefined}
                                  className="max-w-[116px] truncate border-r border-b border-gray-100 px-3 py-2 align-middle text-xs text-gray-600 dark:border-gray-800 dark:text-gray-300"
                                >
                                  {plan.note || "—"}
                                </td>

                                <td className="border-r border-b border-gray-100 px-2 py-2 text-center align-middle text-xs font-medium text-gray-700 tabular-nums dark:border-gray-800 dark:text-gray-300">
                                  {deadline ? formatShortDate(deadline).slice(0, 5) : "—"}
                                </td>

                                <td className="border-r border-b border-gray-100 px-2 py-2 align-middle dark:border-gray-800">
                                  <PlanFeasibilityBadge
                                    plan={plan}
                                    canManage={capabilities.canManagePlans && !row.isGrouped}
                                    onOpenDynamicAdjust={onOpenDynamicAdjust}
                                    onOpenTransfer={onOpenTransfer}
                                  />
                                </td>

                                {showActionCol && (
                                  <td className="border-r border-b border-gray-100 px-1 py-2 text-center align-middle dark:border-gray-800">
                                    {!row.isGrouped && (
                                      <button
                                        type="button"
                                        aria-label={`Thao tác cho ${plan.productCode}`}
                                        onClick={(e) =>
                                          openRowMenu(plan, e.currentTarget.getBoundingClientRect())
                                        }
                                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                                      >
                                        <MoreVertical className="h-4 w-4" />
                                      </button>
                                    )}
                                  </td>
                                )}
                              </>
                            )}

                            {/* Gộp 1 cột duy nhất chuyển tháng trước cho cả nhóm xưởng (chế độ 1 tháng) */}
                            {showMonthNavEdges && rowIdx === 0 && (
                              <td
                                rowSpan={groupNavRowSpan}
                                onClick={() => handleStepEdgeMonth(-1)}
                                title={`Chuyển sang Tháng ${String(prevMonthInfo.month).padStart(2, "0")}/${prevMonthInfo.year}`}
                                className="w-[46px] min-w-[46px] cursor-pointer border-r border-b border-gray-200 bg-brand-50/35 p-1 text-center align-middle text-brand-700 transition hover:bg-brand-100/80 dark:border-gray-800 dark:bg-brand-950/20 dark:text-brand-300 dark:hover:bg-brand-500/20"
                              >
                                <div className="flex flex-col items-center justify-center gap-0.5">
                                  <ChevronLeft className="h-4 w-4" />
                                  <span className="text-[10px] leading-tight font-bold">
                                    {prevMonthShort}
                                  </span>
                                </div>
                              </td>
                            )}

                            {virtualBeforePx > 0 && (
                              <td
                                className="border-r border-b border-gray-100 dark:border-gray-800"
                                style={{ width: virtualBeforePx, minWidth: virtualBeforePx }}
                              />
                            )}

                            {visibleDateColumns.map((col) => {
                              if (col.collapsed) {
                                const mSum = getRowMonthSummary(row, col.ymKey);
                                const mPct =
                                  mSum.planned > 0
                                    ? Math.round((mSum.actual / mSum.planned) * 100)
                                    : null;
                                const mTone =
                                  mSum.actual <= 0
                                    ? "text-gray-400 dark:text-gray-500"
                                    : mPct !== null && mPct >= 100
                                      ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400"
                                      : "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-400";

                                return (
                                  <td
                                    key={col.iso}
                                    onClick={() => toggleMonthCollapse(col.ymKey)}
                                    title={`Tháng ${String(col.month).padStart(2, "0")}/${col.year} · KH: ${formatVnNumber(mSum.planned)} · TT: ${formatVnNumber(mSum.actual)} (bấm để mở rộng)`}
                                    style={{
                                      width: COLLAPSED_MONTH_WIDTH,
                                      minWidth: COLLAPSED_MONTH_WIDTH,
                                    }}
                                    className="cursor-pointer border-r border-b border-gray-100 bg-brand-50/20 px-1.5 py-1.5 text-center align-middle transition hover:bg-brand-50/60 dark:border-gray-800 dark:bg-brand-950/10"
                                  >
                                    {mSum.planned === 0 && mSum.actual === 0 ? (
                                      <span className="text-xs text-gray-300 dark:text-gray-600">
                                        —
                                      </span>
                                    ) : (
                                      <div className="space-y-0.5 tabular-nums">
                                        <div className="text-xs font-bold text-gray-800 dark:text-gray-100">
                                          {formatVnNumber(mSum.planned)}
                                        </div>
                                        {mSum.actual > 0 && (
                                          <div
                                            className={`inline-block rounded px-1.5 py-0.5 text-[11px] leading-none font-bold ${mTone}`}
                                          >
                                            {isPercentMode && mPct !== null
                                              ? `${mPct}%`
                                              : formatVnNumber(mSum.actual)}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                );
                              }

                              const targetPlan = row.plansByMonth[col.ymKey];
                              const cellDay = row.dayMap[col.iso];

                              return (
                                <PlanDayCell
                                  key={col.iso}
                                  planDate={col.iso}
                                  day={cellDay}
                                  todayVN={todayVN}
                                  yesterdayVN={yesterdayVN}
                                  isPastActualUnlockedForStaff={Boolean(
                                    targetPlan?.isPastActualUnlockedForStaff,
                                  )}
                                  isGrouped={row.isGrouped || !targetPlan}
                                  isPercentMode={isPercentMode}
                                  tvMode={tvMode}
                                  canEditPlanned={capabilities.canManagePlans && Boolean(targetPlan)}
                                  canEditActual={
                                    capabilities.canUpdateActuals && Boolean(targetPlan)
                                  }
                                  canEditFutureActual={capabilities.canEditFutureActuals}
                                  onSavePlanned={(d, val) => {
                                    if (targetPlan) onSavePlannedDay(targetPlan, d, val);
                                  }}
                                  onUnlockDay={(d) => {
                                    if (targetPlan) onUnlockDay(targetPlan, d);
                                  }}
                                  onSaveActual={(d, val) => {
                                    if (targetPlan) onSaveActualDay(targetPlan, d, val);
                                  }}
                                />
                              );
                            })}

                            {virtualAfterPx > 0 && (
                              <td
                                className="border-r border-b border-gray-100 dark:border-gray-800"
                                style={{ width: virtualAfterPx, minWidth: virtualAfterPx }}
                              />
                            )}

                            {/* Gộp 1 cột duy nhất chuyển tháng sau cho cả nhóm xưởng (chế độ 1 tháng) */}
                            {showMonthNavEdges && rowIdx === 0 && (
                              <td
                                rowSpan={groupNavRowSpan}
                                onClick={() => handleStepEdgeMonth(1)}
                                title={`Chuyển sang Tháng ${String(nextMonthInfo.month).padStart(2, "0")}/${nextMonthInfo.year}`}
                                className="w-[46px] min-w-[46px] cursor-pointer border-b border-gray-200 bg-brand-50/35 p-1 text-center align-middle text-brand-700 transition hover:bg-brand-100/80 dark:border-gray-800 dark:bg-brand-950/20 dark:text-brand-300 dark:hover:bg-brand-500/20"
                              >
                                <div className="flex flex-col items-center justify-center gap-0.5">
                                  <ChevronRight className="h-4 w-4" />
                                  <span className="text-[10px] leading-tight font-bold">
                                    {nextMonthShort}
                                  </span>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}

                    {/* Dòng chân nhóm xưởng / Tổng hợp (ghim luôn tổng SL KH / SLSX / CÒN khi mở rộng) */}
                    {(() => {
                      const groupTotalPlanned = group.rows.reduce((s, r) => s + r.plannedQuantity, 0);
                      const groupTotalActual = group.rows.reduce(
                        (s, r) => s + r.totalActualQuantity,
                        0,
                      );
                      const groupTotalRemaining = groupTotalPlanned - groupTotalActual;

                      return (
                        <tr className="bg-gray-50 dark:bg-gray-800/80">
                          <td
                            colSpan={1}
                            className="sticky left-0 z-20 border-t border-r border-b-2 border-gray-200 bg-gray-50 px-4 py-2.5 text-left text-xs font-bold text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                          >
                            {isGroupedMode
                              ? `Tổng tất cả (${group.rows.length} mã)`
                              : `Tổng ${group.workshopCode} (CS ${formatVnNumber(group.dailyCapacity)})`}
                          </td>
                          {!isColumnsShrunk && (
                            <>
                              <td className="sticky left-[220px] z-20 border-t border-r border-b-2 border-gray-200 bg-gray-50 px-2.5 py-2.5 text-right text-xs font-bold text-gray-900 tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-white">
                                {formatVnNumber(groupTotalPlanned)}
                              </td>
                              <td className="sticky left-[296px] z-20 border-t border-r border-b-2 border-gray-200 bg-gray-50 px-2.5 py-2.5 text-right text-xs font-bold text-brand-700 tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-brand-300">
                                {formatVnNumber(groupTotalActual)}
                              </td>
                              <td
                                className={`sticky left-[372px] z-20 border-t border-r-2 border-b-2 border-gray-300 bg-gray-50 px-2.5 py-2.5 text-right text-xs font-bold tabular-nums shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] dark:border-gray-700 dark:bg-gray-800 ${
                                  groupTotalRemaining <= 0
                                    ? "text-success-600 dark:text-success-400"
                                    : "text-gray-800 dark:text-gray-200"
                                }`}
                              >
                                {formatVnNumber(groupTotalRemaining)}
                              </td>
                              <td
                                colSpan={3}
                                className="border-t border-r border-b-2 border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                              />
                            </>
                          )}
                          {showActionCol && (
                            <td className="border-t border-r border-b-2 border-gray-200 bg-gray-50 px-1 py-2.5 text-center text-[11px] font-semibold text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
                              TT
                            </td>
                          )}

                      {showMonthNavEdges && (isWsCollapsed || group.rows.length === 0) && (
                        <td
                          onClick={() => handleStepEdgeMonth(-1)}
                          title={`Chuyển sang Tháng ${String(prevMonthInfo.month).padStart(2, "0")}/${prevMonthInfo.year}`}
                          className="cursor-pointer border-t border-r border-b-2 border-gray-200 bg-gray-50 text-center text-[11px] font-semibold text-brand-600 hover:bg-brand-50 dark:border-gray-700 dark:bg-gray-800 dark:text-brand-300"
                        >
                          ‹ {prevMonthShort}
                        </td>
                      )}

                      {virtualBeforePx > 0 && (
                        <td
                          className="border-t border-r border-b-2 border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                          style={{ width: virtualBeforePx, minWidth: virtualBeforePx }}
                        />
                      )}

                      {visibleDateColumns.map((col) => {
                        if (col.collapsed) {
                          const wsMonth = getWorkshopMonthSummary(group, col.ymKey);
                          return (
                            <td
                              key={col.iso}
                              onClick={() => toggleMonthCollapse(col.ymKey)}
                              title={`Tổng ${group.workshopCode} · T${String(col.month).padStart(2, "0")}/${col.year}: Tổng TT ${formatVnNumber(wsMonth.actual)} · Tổng KH ${formatVnNumber(wsMonth.planned)}`}
                              style={{
                                width: COLLAPSED_MONTH_WIDTH,
                                minWidth: COLLAPSED_MONTH_WIDTH,
                              }}
                              className="cursor-pointer border-t border-r border-b-2 border-gray-200 bg-gray-100/70 py-2.5 text-center tabular-nums transition hover:bg-brand-50 dark:border-gray-700 dark:bg-gray-800"
                            >
                              <div
                                className={
                                  wsMonth.actual > 0
                                    ? "text-[15px] leading-tight font-extrabold text-brand-700 dark:text-brand-300"
                                    : "text-xs leading-tight font-normal text-gray-300 dark:text-gray-600"
                                }
                              >
                                {formatVnNumber(wsMonth.actual)}
                              </div>
                            </td>
                          );
                        }
                        const entry = wsLoad?.byDate[col.iso];
                        const totalPlanned = isGroupedMode
                          ? group.rows.reduce(
                              (s, r) => s + (r.dayMap[col.iso]?.plannedQuantity ?? 0),
                              0,
                            )
                          : (entry?.totalPlanned ?? 0);
                        const totalActual = isGroupedMode
                          ? group.rows.reduce(
                              (s, r) => s + (r.dayMap[col.iso]?.actualQuantity ?? 0),
                              0,
                            )
                          : (entry?.totalActual ?? 0);

                        return (
                          <td
                            key={col.iso}
                            title={`${group.workshopName} · ${col.iso}: Tổng TT ${formatVnNumber(totalActual)} · Tổng KH ${formatVnNumber(totalPlanned)}${
                              !isGroupedMode ? ` / CS ${formatVnNumber(group.dailyCapacity)}` : ""
                            }`}
                            className={`border-t border-r border-b-2 border-gray-200 py-2.5 text-center tabular-nums dark:border-gray-700 ${
                              col.sunday
                                ? "bg-gray-100/80 dark:bg-gray-800/90"
                                : "bg-gray-50 dark:bg-gray-800"
                            }`}
                          >
                            <div
                              className={
                                totalActual > 0
                                  ? "text-[15px] leading-tight font-extrabold text-brand-700 dark:text-brand-300"
                                  : "text-xs leading-tight font-normal text-gray-300 dark:text-gray-600"
                              }
                            >
                              {formatVnNumber(totalActual)}
                            </div>
                          </td>
                        );
                      })}

                      {virtualAfterPx > 0 && (
                        <td
                          className="border-t border-r border-b-2 border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800"
                          style={{ width: virtualAfterPx, minWidth: virtualAfterPx }}
                        />
                      )}

                      {showMonthNavEdges && (isWsCollapsed || group.rows.length === 0) && (
                        <td
                          onClick={() => handleStepEdgeMonth(1)}
                          title={`Chuyển sang Tháng ${String(nextMonthInfo.month).padStart(2, "0")}/${nextMonthInfo.year}`}
                          className="cursor-pointer border-t border-b-2 border-gray-200 bg-gray-50 text-center text-[11px] font-semibold text-brand-600 hover:bg-brand-50 dark:border-gray-700 dark:bg-gray-800 dark:text-brand-300"
                        >
                          {nextMonthShort} ›
                        </td>
                      )}
                        </tr>
                      );
                    })()}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Portal Tooltip chi tiết cảnh báo YC / ETD gọn gàng, trung tính */}
      {riskTooltip &&
        createPortal(
          <div
            style={{ top: riskTooltip.top, left: riskTooltip.left }}
            className="shadow-theme-lg pointer-events-none fixed z-[130] w-72 overflow-hidden rounded-lg border border-gray-200 bg-white text-left dark:border-gray-700 dark:bg-gray-900"
          >
            <div className="flex items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-3.5 py-2 dark:border-gray-800 dark:bg-gray-800/80">
              <div className="flex items-center gap-1.5">
                <AlertTriangle
                  className={`h-3.5 w-3.5 shrink-0 ${
                    riskTooltip.etdDelayDays > 0
                      ? "text-error-600 dark:text-error-400"
                      : "text-warning-600 dark:text-warning-400"
                  }`}
                />
                <span className="text-xs font-semibold text-gray-900 dark:text-white">
                  Cảnh báo tiến độ
                </span>
              </div>
              <span className="truncate font-mono text-xs font-semibold text-gray-600 dark:text-gray-300">
                {riskTooltip.productCode}
              </span>
            </div>

            <div className="divide-y divide-gray-100 px-3.5 py-1 text-xs dark:divide-gray-800">
              {riskTooltip.endDate && (
                <div className="flex items-center justify-between gap-2 py-2">
                  <div>
                    <div className="text-[11px] text-gray-500 dark:text-gray-400">
                      Ngày yêu cầu (YC)
                    </div>
                    <div className="font-semibold text-gray-900 tabular-nums dark:text-white">
                      {formatShortDate(riskTooltip.endDate)}
                    </div>
                  </div>
                  {riskTooltip.ycDelayDays > 0 ? (
                    <span className="shrink-0 rounded-md bg-warning-50 px-2 py-0.5 text-[11px] font-semibold text-warning-700 tabular-nums dark:bg-warning-500/20 dark:text-warning-300">
                      Trễ +{riskTooltip.ycDelayDays} ngày
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-md bg-success-50 px-2 py-0.5 text-[11px] font-semibold text-success-700 dark:bg-success-500/15 dark:text-success-400">
                      Đúng hạn
                    </span>
                  )}
                </div>
              )}

              {riskTooltip.deadline && (
                <div className="flex items-center justify-between gap-2 py-2">
                  <div>
                    <div className="text-[11px] text-gray-500 dark:text-gray-400">
                      Hạn xuất PO (ETD)
                    </div>
                    <div className="font-semibold text-gray-900 tabular-nums dark:text-white">
                      {formatShortDate(riskTooltip.deadline)}
                    </div>
                  </div>
                  {riskTooltip.etdDelayDays > 0 ? (
                    <span className="shrink-0 rounded-md bg-error-50 px-2 py-0.5 text-[11px] font-semibold text-error-700 tabular-nums dark:bg-error-500/20 dark:text-error-300">
                      Trễ +{riskTooltip.etdDelayDays} ngày
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-md bg-success-50 px-2 py-0.5 text-[11px] font-semibold text-success-700 dark:bg-success-500/15 dark:text-success-400">
                      Đúng hạn
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}

      {/* Menu hành động portal cho từng dòng kế hoạch */}
      {rowMenu &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setRowMenu(null)}
              aria-hidden="true"
            />
            <div
              style={{ top: rowMenu.top, left: rowMenu.left }}
              className="shadow-theme-lg fixed z-50 w-56 rounded-xl border border-gray-200 bg-white py-1.5 dark:border-gray-700 dark:bg-gray-900"
            >
              <div className="border-b border-gray-100 px-3.5 py-1.5 text-[10px] font-semibold text-gray-400 uppercase dark:border-gray-800">
                {rowMenu.plan.productCode} · T{String(rowMenu.plan.planMonth).padStart(2, "0")}/
                {rowMenu.plan.planYear}
              </div>
              {capabilities.canManagePlans && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const target = rowMenu.plan;
                      setRowMenu(null);
                      onEditPlan(target);
                    }}
                    className="text-theme-xs flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    <Edit3 className="h-3.5 w-3.5 text-gray-400" />
                    Chỉnh sửa kế hoạch
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = rowMenu.plan;
                      setRowMenu(null);
                      onOpenDynamicAdjust(target);
                    }}
                    className="text-theme-xs flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    <Sliders className="h-3.5 w-3.5 text-gray-400" />
                    Điều chỉnh động
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = rowMenu.plan;
                      setRowMenu(null);
                      onOpenTransfer(target);
                    }}
                    className="text-theme-xs flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5 text-gray-400" />
                    Chuyển xưởng
                  </button>
                  {onToggleActualUnlock && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = rowMenu.plan;
                        setRowMenu(null);
                        onToggleActualUnlock(target, !target.isPastActualUnlockedForStaff);
                      }}
                      className="text-theme-xs flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left font-medium text-warning-700 hover:bg-warning-50 dark:text-warning-300 dark:hover:bg-warning-500/15"
                    >
                      {rowMenu.plan.isPastActualUnlockedForStaff ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          Khóa lại chấm bù NVKH
                        </>
                      ) : (
                        <>
                          <KeyRound className="h-3.5 w-3.5" />
                          Mở khóa chấm bù NVKH (24h)
                        </>
                      )}
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  const target = rowMenu.plan;
                  setRowMenu(null);
                  onOpenCalculator(target);
                }}
                className="text-theme-xs flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <Calculator className="h-3.5 w-3.5 text-gray-400" />
                Máy tính dự báo
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = rowMenu.plan;
                  setRowMenu(null);
                  onOpenHistory(target);
                }}
                className="text-theme-xs flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <History className="h-3.5 w-3.5 text-gray-400" />
                Lịch sử thay đổi
              </button>
              {capabilities.canDeletePlans && (
                <>
                  <div className="my-1 border-t border-gray-100 dark:border-gray-800" />
                  <button
                    type="button"
                    onClick={() => {
                      const target = rowMenu.plan;
                      setRowMenu(null);
                      onDeletePlan(target);
                    }}
                    className="text-theme-xs flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left font-medium text-error-600 hover:bg-error-50 dark:text-error-400 dark:hover:bg-error-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa kế hoạch
                  </button>
                </>
              )}
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}
