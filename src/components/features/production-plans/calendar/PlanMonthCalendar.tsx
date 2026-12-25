import { useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Plus,
  X,
} from "lucide-react";
import {
  buildMonthCalendarMatrix,
  formatVnNumber,
  getNextYearMonth,
  type MonthCalendarCell,
} from "@/lib/productionPlanCalc";
import type {
  HealthStatus,
  ProductionPlanView,
  WorkshopDailyLoadMap,
} from "@/types/productionPlan";

const WEEKDAYS_SUN_FIRST = [
  { label: "Chủ nhật", isSunday: true, isSaturday: false },
  { label: "Thứ 2", isSunday: false, isSaturday: false },
  { label: "Thứ 3", isSunday: false, isSaturday: false },
  { label: "Thứ 4", isSunday: false, isSaturday: false },
  { label: "Thứ 5", isSunday: false, isSaturday: false },
  { label: "Thứ 6", isSunday: false, isSaturday: false },
  { label: "Thứ 7", isSunday: false, isSaturday: true },
] as const;

const pillHealthClass: Record<HealthStatus, string> = {
  green:
    "border-l-[2.5px] border-l-success-500 bg-success-50/90 text-success-800 dark:bg-success-500/15 dark:text-success-300",
  yellow:
    "border-l-[2.5px] border-l-error-500 bg-error-50/90 text-error-800 dark:bg-error-500/15 dark:text-error-300",
  red: "border-l-[2.5px] border-l-error-500 bg-error-50/90 text-error-800 dark:bg-error-500/15 dark:text-error-300",
  in_progress:
    "border-l-[2.5px] border-l-brand-500 bg-brand-50/90 text-brand-800 dark:bg-brand-500/15 dark:text-brand-300",
  neutral:
    "border-l-[2.5px] border-l-gray-400 bg-gray-100/80 text-gray-700 dark:bg-gray-800 dark:text-gray-200",
};

export const DRAFT_COLOR_PALETTE = [
  {
    dot: "bg-brand-500",
    chip: "bg-brand-50 text-brand-800 border-brand-200 dark:bg-brand-500/20 dark:text-brand-200 dark:border-brand-500/35",
  },
  {
    dot: "bg-success-500",
    chip: "bg-success-50 text-success-800 border-success-200 dark:bg-success-500/20 dark:text-success-200 dark:border-success-500/35",
  },
  {
    dot: "bg-warning-500",
    chip: "bg-warning-50 text-warning-800 border-warning-200 dark:bg-warning-500/20 dark:text-warning-200 dark:border-warning-500/35",
  },
  {
    dot: "bg-purple-500",
    chip: "bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-500/20 dark:text-purple-200 dark:border-purple-500/35",
  },
  {
    dot: "bg-error-500",
    chip: "bg-error-50 text-error-800 border-error-200 dark:bg-error-500/20 dark:text-error-200 dark:border-error-500/35",
  },
  {
    dot: "bg-cyan-500",
    chip: "bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-500/20 dark:text-cyan-200 dark:border-cyan-500/35",
  },
  {
    dot: "bg-orange-500",
    chip: "bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-500/20 dark:text-orange-200 dark:border-orange-500/35",
  },
  {
    dot: "bg-indigo-500",
    chip: "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-200 dark:border-indigo-500/35",
  },
] as const;

export type PlanMonthCalendarDraftSummary = {
  draftKey: string;
  productCode: string;
  poCode: string;
  days: Record<string, number>;
  originalSelfByDate: Record<string, number>;
  colorIdx: number;
};

export type PlanMonthCalendarEditorProps = {
  mode: "editor";
  embedded?: boolean;
  year: number;
  month: number;
  todayVN: string;
  onChangeMonth: (year: number, month: number) => void;
  days: Record<string, number>;
  lockedDates: Record<string, boolean>;
  actualByDate?: Record<string, number>;
  startDate: string;
  endDate: string;
  includeSundays?: boolean;
  rangePickMode?: boolean;
  pendingRangeStart?: string | null;
  workshopDailyCapacity?: number;
  existingWorkshopLoadByDate?: Record<
    string,
    { totalPlanned: number; totalActual: number; isOverCapacity: boolean }
  >;
  originalSelfByDate?: Record<string, number>;
  allDrafts?: PlanMonthCalendarDraftSummary[];
  activeDraftKey?: string;
  showAllDrafts?: boolean;
  onSelectDraftForDate?: (draftKey: string, isoDate: string) => void;
  onChangeDayValue: (isoDate: string, value: number) => void;
  onToggleLock: (isoDate: string) => void;
  onCopyToNextWorkingDay?: (isoDate: string, value: number) => void;
  onPickRangeDate?: (isoDate: string) => void;
};

export type PlanMonthCalendarOverviewProps = {
  mode: "overview";
  embedded?: boolean;
  year: number;
  month: number;
  todayVN: string;
  onChangeMonth: (year: number, month: number) => void;
  plans: ProductionPlanView[];
  workshopDailyLoad?: WorkshopDailyLoadMap;
  selectedWorkshopId?: string | null;
  canManagePlans?: boolean;
  onSelectDay: (isoDate: string) => void;
  onQuickCreateOnDay?: (isoDate: string) => void;
};

export type PlanMonthCalendarProps =
  | PlanMonthCalendarEditorProps
  | PlanMonthCalendarOverviewProps;

export function PlanMonthCalendar(props: PlanMonthCalendarProps) {
  const { year, month, todayVN, onChangeMonth } = props;
  const [focusedIso, setFocusedIso] = useState<string | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const weeks = useMemo(() => buildMonthCalendarMatrix(year, month, "sun"), [year, month]);

  const flatInMonthCells = useMemo(() => {
    const cells: MonthCalendarCell[] = [];
    for (const w of weeks) {
      for (const c of w) {
        if (c.isCurrentMonth) cells.push(c);
      }
    }
    return cells;
  }, [weeks]);

  const flatMatrixCells = useMemo(() => weeks.flat(), [weeks]);

  // Pre-index plans by date for overview mode
  const overviewByDate = useMemo(() => {
    if (props.mode !== "overview") return null;
    const map = new Map<
      string,
      Array<{
        plan: ProductionPlanView;
        planned: number;
        actual: number;
        health: HealthStatus;
        isManualOverride: boolean;
      }>
    >();

    for (const plan of props.plans) {
      for (const d of plan.days) {
        if (d.plannedQuantity <= 0 && d.actualQuantity <= 0) continue;
        const list = map.get(d.planDate) ?? [];
        list.push({
          plan,
          planned: d.plannedQuantity,
          actual: d.actualQuantity,
          health: d.health,
          isManualOverride: d.isManualOverride,
        });
        map.set(d.planDate, list);
      }
    }
    return map;
  }, [props]);

  const handleStepMonth = (deltaMonths: number) => {
    const next = getNextYearMonth(year, month, deltaMonths);
    onChangeMonth(next.year, next.month);
  };

  const handleJumpToday = () => {
    if (!todayVN) return;
    const [ty, tm] = todayVN.split("-").map(Number);
    if (ty && tm) onChangeMonth(ty, tm);
  };

  const focusCellByIso = (iso: string) => {
    const el = inputRefs.current[iso];
    if (el) {
      el.focus();
      el.select();
    }
  };

  const focusNextWorkingCell = (currentIso: string, includeSundays: boolean) => {
    const idx = flatInMonthCells.findIndex((c) => c.iso === currentIso);
    if (idx < 0) return;
    for (let i = idx + 1; i < flatInMonthCells.length; i++) {
      const candidate = flatInMonthCells[i];
      if (includeSundays || !candidate.isSunday) {
        focusCellByIso(candidate.iso);
        return;
      }
    }
  };

  const moveGridFocus = (currentIso: string, delta: number) => {
    const idx = flatMatrixCells.findIndex((c) => c.iso === currentIso);
    if (idx < 0) return;
    const nextIdx = idx + delta;
    if (nextIdx >= 0 && nextIdx < flatMatrixCells.length) {
      const target = flatMatrixCells[nextIdx];
      if (target.isCurrentMonth) {
        focusCellByIso(target.iso);
      }
    }
  };

  const isEditor = props.mode === "editor";
  const embedded = Boolean(props.embedded);

  return (
    <div
      className={
        embedded
          ? "bg-white dark:bg-gray-900"
          : "shadow-theme-xs overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
      }
    >
      {/* Thanh tiêu đề tháng sáng tinh gọn đồng bộ TailAdmin */}
      <div className="flex items-center justify-between gap-2 border-b border-gray-200 bg-white px-4 py-2.5 dark:border-gray-800 dark:bg-gray-900">
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Năm trước"
            title="Năm trước"
            onClick={() => handleStepMonth(-12)}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
          >
            <ChevronsLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Tháng trước"
            title="Tháng trước"
            onClick={() => handleStepMonth(-1)}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <h3 className="text-sm font-semibold text-gray-900 tabular-nums dark:text-white">
            Tháng {String(month).padStart(2, "0")} / {year}
          </h3>
          {todayVN && (
            <button
              type="button"
              onClick={handleJumpToday}
              className="cursor-pointer rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-700 transition hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
            >
              Hôm nay
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Tháng sau"
            title="Tháng sau"
            onClick={() => handleStepMonth(1)}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Năm sau"
            title="Năm sau"
            onClick={() => handleStepMonth(12)}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
          >
            <ChevronsRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Lưới lịch 7 cột chuẩn CN -> T7 (+ cột Tổng tuần ở chế độ editor) */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[780px] table-fixed border-collapse">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-800/80">
              {WEEKDAYS_SUN_FIRST.map((col) => (
                <th
                  key={col.label}
                  className={`border-r border-gray-200 py-2.5 text-center text-xs font-semibold last:border-r-0 dark:border-gray-800 ${
                    col.isSunday
                      ? "bg-gray-100/90 text-gray-500 dark:bg-gray-800 dark:text-gray-400"
                      : "text-gray-600 dark:text-gray-300"
                  }`}
                >
                  {col.label}
                </th>
              ))}
              {isEditor && (
                <th className="w-[104px] border-l border-gray-200 bg-gray-50 py-2.5 text-center text-xs font-semibold text-gray-600 dark:border-gray-800 dark:bg-gray-800 dark:text-gray-300">
                  Tổng tuần
                </th>
              )}
            </tr>
          </thead>

          <tbody>
            {weeks.map((week, wIdx) => {
              let weekTotal = 0;
              let weekDaysCount = 0;
              if (isEditor) {
                const isMultiOverview = Boolean(
                  props.showAllDrafts && props.allDrafts && props.allDrafts.length > 1,
                );
                for (const c of week) {
                  if (!c.isCurrentMonth) continue;
                  const v = isMultiOverview
                    ? (props.allDrafts ?? []).reduce((s, d) => s + (d.days[c.iso] ?? 0), 0)
                    : (props.days[c.iso] ?? 0);
                  if (v > 0) {
                    weekTotal += v;
                    weekDaysCount += 1;
                  }
                }
              }

              return (
                <tr
                  key={wIdx}
                  className="border-b border-gray-200 last:border-b-0 dark:border-gray-800"
                >
                  {week.map((cell) => {
                    const isToday = cell.iso === todayVN;

                    if (isEditor) {
                      const isMultiOverview = Boolean(
                        props.showAllDrafts && props.allDrafts && props.allDrafts.length > 1,
                      );
                      const wsCap = props.workshopDailyCapacity ?? 0;
                      const existingLoad =
                        props.existingWorkshopLoadByDate?.[cell.iso]?.totalPlanned ?? 0;

                      const allDraftEntries = (props.allDrafts ?? [])
                        .map((d) => ({ ...d, qty: d.days[cell.iso] ?? 0 }))
                        .filter((d) => d.qty > 0);
                      const allDraftsSum = allDraftEntries.reduce((s, d) => s + d.qty, 0);
                      const allOldSelf = (props.allDrafts ?? []).reduce(
                        (s, d) => s + (d.originalSelfByDate[cell.iso] ?? 0),
                        0,
                      );

                      // Chế độ tổng quan nhiều SP trên Lịch tháng
                      if (isMultiOverview) {
                        const projectedLoad = Math.max(0, existingLoad - allOldSelf) + allDraftsSum;
                        const isOverCap = wsCap > 0 && projectedLoad > wsCap;
                        const loadPct =
                          wsCap > 0 ? Math.min(100, Math.round((projectedLoad / wsCap) * 100)) : 0;

                        const dayNumColor = !cell.isCurrentMonth
                          ? "text-gray-300 dark:text-gray-600"
                          : cell.isSunday
                            ? "text-error-600 dark:text-error-400"
                            : cell.isSaturday
                              ? "text-brand-600 dark:text-brand-400"
                              : "text-gray-900 dark:text-gray-100";

                        if (!cell.isCurrentMonth) {
                          const overflowChips = allDraftEntries.slice(0, 2);
                          const overflowExtra = allDraftEntries.length - overflowChips.length;
                          return (
                            <td
                              key={cell.iso}
                              onClick={() => onChangeMonth(cell.year, cell.month)}
                              title={`Chuyển sang Tháng ${String(cell.month).padStart(2, "0")}/${cell.year}`}
                              className="h-[132px] cursor-pointer border-r border-gray-200 bg-gray-50/60 p-2 align-top transition hover:bg-gray-100/80 dark:border-gray-800 dark:bg-gray-900/60"
                            >
                              <div className="flex items-center justify-between">
                                <span className={`text-sm font-semibold ${dayNumColor}`}>
                                  {cell.day}/{cell.month}
                                </span>
                                {allDraftsSum > 0 && (
                                  <span className="rounded bg-brand-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                                    {formatVnNumber(allDraftsSum)}
                                  </span>
                                )}
                              </div>
                              {overflowChips.length > 0 && (
                                <div className="mt-1.5 space-y-1 opacity-75">
                                  {overflowChips.map((entry) => {
                                    const palette =
                                      DRAFT_COLOR_PALETTE[
                                        entry.colorIdx % DRAFT_COLOR_PALETTE.length
                                      ];
                                    return (
                                      <div
                                        key={entry.draftKey}
                                        className={`flex items-center justify-between gap-1 rounded border px-1.5 py-0.5 text-[10px] leading-tight ${palette.chip}`}
                                      >
                                        <span className="truncate font-semibold">
                                          {entry.productCode}
                                        </span>
                                        <span className="shrink-0 font-bold tabular-nums">
                                          {formatVnNumber(entry.qty)}
                                        </span>
                                      </div>
                                    );
                                  })}
                                  {overflowExtra > 0 && (
                                    <div className="px-1 text-[10px] text-gray-400">
                                      +{overflowExtra} SP khác
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>
                          );
                        }

                        const visibleChips = allDraftEntries.slice(0, 4);
                        const extraCount = allDraftEntries.length - visibleChips.length;

                        return (
                          <td
                            key={cell.iso}
                            className={`h-[132px] border-r border-gray-200 p-2 align-top transition-colors dark:border-gray-800 ${
                              isOverCap
                                ? "bg-orange-50/85 dark:bg-orange-500/15"
                                : cell.isSunday && !props.includeSundays
                                  ? "bg-gray-50/85 dark:bg-gray-800/40"
                                  : "bg-white dark:bg-gray-900"
                            } ${isToday ? "ring-2 ring-inset ring-brand-500" : ""}`}
                          >
                            <div className="flex h-full flex-col justify-between gap-1.5">
                              {/* Hàng trên: Ngày + Tổng tải ngày */}
                              <div className="flex items-center justify-between gap-1">
                                <div className="flex items-center gap-1">
                                  <span className={`text-sm leading-none font-bold ${dayNumColor}`}>
                                    {cell.day}
                                  </span>
                                  {isToday && (
                                    <span className="rounded bg-brand-600 px-1 py-0.5 text-[9px] leading-none font-semibold text-white">
                                      Nay
                                    </span>
                                  )}
                                </div>
                                {allDraftsSum > 0 && (
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] leading-none font-bold tabular-nums ${
                                      isOverCap
                                        ? "bg-orange-200 text-orange-900 dark:bg-orange-500/30 dark:text-orange-200"
                                        : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200"
                                    }`}
                                    title={`Tổng phân bổ ngày ${cell.iso}: ${formatVnNumber(allDraftsSum)} / CS ${formatVnNumber(wsCap)}`}
                                  >
                                    {formatVnNumber(allDraftsSum)}
                                  </span>
                                )}
                              </div>

                              {/* Giữa: Danh sách chip từng sản phẩm chạy trong ngày */}
                              <div className="flex-1 space-y-1 overflow-hidden">
                                {visibleChips.length === 0 ? (
                                  <div className="pt-2 text-center text-[11px] text-gray-300 dark:text-gray-600">
                                    {cell.isSunday && !props.includeSundays ? "Nghỉ CN" : "—"}
                                  </div>
                                ) : (
                                  <>
                                    {visibleChips.map((entry) => {
                                      const palette =
                                        DRAFT_COLOR_PALETTE[
                                          entry.colorIdx % DRAFT_COLOR_PALETTE.length
                                        ];
                                      return (
                                        <button
                                          key={entry.draftKey}
                                          type="button"
                                          title={`${entry.productCode} (${entry.poCode}): ${formatVnNumber(entry.qty)} sp — Nhấn để chỉnh sửa sản phẩm này`}
                                          onClick={() =>
                                            props.onSelectDraftForDate?.(entry.draftKey, cell.iso)
                                          }
                                          className={`flex w-full cursor-pointer items-center justify-between gap-1 rounded border px-1.5 py-0.5 text-left text-[11px] leading-tight transition hover:brightness-95 ${palette.chip}`}
                                        >
                                          <span className="flex min-w-0 items-center gap-1">
                                            <span
                                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${palette.dot}`}
                                            />
                                            <span className="truncate font-semibold">
                                              {entry.productCode}
                                            </span>
                                          </span>
                                          <span className="shrink-0 font-bold tabular-nums">
                                            {formatVnNumber(entry.qty)}
                                          </span>
                                        </button>
                                      );
                                    })}
                                    {extraCount > 0 && (
                                      <div
                                        className="px-1 text-[10px] font-semibold text-gray-500 dark:text-gray-400"
                                        title={allDraftEntries
                                          .slice(4)
                                          .map((e) => `${e.productCode}: ${formatVnNumber(e.qty)}`)
                                          .join(" · ")}
                                      >
                                        +{extraCount} SP khác
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>

                              {/* Đáy: Thanh công suất xưởng */}
                              {wsCap > 0 && projectedLoad > 0 && (
                                <div className="space-y-0.5">
                                  <div className="flex items-center justify-between text-[9px] tabular-nums">
                                    <span
                                      className={
                                        isOverCap
                                          ? "font-bold text-orange-700 dark:text-orange-400"
                                          : "text-gray-500 dark:text-gray-400"
                                      }
                                    >
                                      Tải: {formatVnNumber(projectedLoad)}/{formatVnNumber(wsCap)}
                                    </span>
                                    <span className="text-gray-400">{loadPct}%</span>
                                  </div>
                                  <div className="h-1 w-full overflow-hidden rounded-full bg-gray-200/80 dark:bg-gray-700">
                                    <div
                                      className={`h-full rounded-full ${
                                        isOverCap
                                          ? "bg-orange-500"
                                          : loadPct >= 85
                                            ? "bg-brand-500"
                                            : "bg-success-500"
                                      }`}
                                      style={{ width: `${loadPct}%` }}
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          </td>
                        );
                      }

                      // Chế độ chỉnh sửa 1 sản phẩm trên Lịch tháng
                      const val = props.days[cell.iso] ?? 0;
                      const actual = props.actualByDate?.[cell.iso] ?? 0;
                      const inRange =
                        Boolean(props.startDate) &&
                        Boolean(props.endDate) &&
                        cell.iso >= props.startDate &&
                        cell.iso <= props.endDate;
                      const isRangePending = props.pendingRangeStart === cell.iso;

                      const otherDraftsOnDay = allDraftEntries.filter(
                        (d) => d.draftKey !== props.activeDraftKey,
                      );
                      const otherDraftsSum = otherDraftsOnDay.reduce((s, d) => s + d.qty, 0);

                      const selfOld = props.originalSelfByDate?.[cell.iso] ?? 0;
                      const projectedLoad =
                        props.allDrafts && props.allDrafts.length > 0
                          ? Math.max(0, existingLoad - allOldSelf) + allDraftsSum
                          : Math.max(0, existingLoad - selfOld) + val;
                      const isOverCap = wsCap > 0 && projectedLoad > wsCap && (val > 0 || otherDraftsSum > 0);
                      const loadPct = wsCap > 0 ? Math.min(100, Math.round((projectedLoad / wsCap) * 100)) : 0;

                      const isFocused = focusedIso === cell.iso;

                      // Màu nền pastel dịu giống lịch mẫu
                      const cellBg = !cell.isCurrentMonth
                        ? "bg-gray-50/60 dark:bg-gray-900/60"
                        : isRangePending
                          ? "bg-brand-100/80 dark:bg-brand-500/25"
                          : isOverCap
                            ? "bg-orange-50/85 dark:bg-orange-500/15"
                            : val > 0
                              ? "bg-blue-light-50/85 dark:bg-blue-light-500/12"
                              : cell.isSunday && !props.includeSundays
                                ? "bg-gray-50/80 dark:bg-gray-800/40"
                                : inRange
                                  ? "bg-brand-25/60 dark:bg-brand-500/5"
                                  : "bg-white dark:bg-gray-900";

                      const dayNumColor = !cell.isCurrentMonth
                        ? "text-gray-300 dark:text-gray-600"
                        : cell.isSunday
                          ? "text-error-600 dark:text-error-400"
                          : cell.isSaturday
                            ? "text-brand-600 dark:text-brand-400"
                            : "text-gray-900 dark:text-gray-100";

                      if (!cell.isCurrentMonth) {
                        return (
                          <td
                            key={cell.iso}
                            onClick={() => onChangeMonth(cell.year, cell.month)}
                            title={`Chuyển sang Tháng ${String(cell.month).padStart(2, "0")}/${cell.year}`}
                            className={`h-[108px] cursor-pointer border-r border-gray-200 p-2 align-top transition hover:bg-gray-100/80 dark:border-gray-800 dark:hover:bg-gray-800/60 ${cellBg}`}
                          >
                            <div className="flex items-center justify-between">
                              <span className={`text-sm font-semibold ${dayNumColor}`}>
                                {cell.day}/{cell.month}
                              </span>
                              {val > 0 && (
                                <span className="rounded bg-brand-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                                  {formatVnNumber(val)}
                                </span>
                              )}
                            </div>
                          </td>
                        );
                      }

                      return (
                        <td
                          key={cell.iso}
                          onClick={() => {
                            if (props.rangePickMode && props.onPickRangeDate) {
                              props.onPickRangeDate(cell.iso);
                              return;
                            }
                            inputRefs.current[cell.iso]?.focus();
                          }}
                          className={`group/cell relative h-[108px] border-r border-gray-200 p-2 align-top transition-colors dark:border-gray-800 ${cellBg} ${
                            props.rangePickMode ? "cursor-crosshair hover:bg-brand-50/70" : "cursor-text"
                          } ${isToday ? "ring-2 ring-inset ring-brand-500" : ""}`}
                        >
                          <div className="flex h-full flex-col justify-between">
                            {/* Hàng trên: Số ngày to rõ + trạng thái / nút khóa & xóa */}
                            <div className="flex items-start justify-between gap-1">
                              <div className="flex items-center gap-1.5">
                                <span className={`text-base leading-none font-bold ${dayNumColor}`}>
                                  {cell.day}
                                </span>
                                {isToday && (
                                  <span className="rounded bg-brand-600 px-1 py-0.5 text-[9px] leading-none font-semibold text-white">
                                    Nay
                                  </span>
                                )}
                                {isRangePending && (
                                  <span className="rounded bg-brand-600 px-1 py-0.5 text-[9px] leading-none font-semibold text-white">
                                    Bắt đầu
                                  </span>
                                )}
                              </div>

                              {!props.rangePickMode && (
                                <div className="flex items-center gap-1">
                                  {val > 0 && (
                                    <button
                                      type="button"
                                      title="Đặt về 0 (ngày nghỉ)"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        props.onChangeDayValue(cell.iso, 0);
                                      }}
                                      className="cursor-pointer rounded p-0.5 text-gray-400 opacity-0 transition group-hover/cell:opacity-100 hover:bg-white/80 hover:text-error-600 dark:hover:bg-gray-800"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Giữa ô: Ô nhập số trực tiếp sạch sẽ */}
                            <div className="my-1 flex items-center justify-center">
                              {props.rangePickMode ? (
                                <span
                                  className={`text-sm font-bold ${
                                    val > 0
                                      ? "text-gray-900 dark:text-white"
                                      : "text-gray-300 dark:text-gray-600"
                                  }`}
                                >
                                  {val > 0 ? formatVnNumber(val) : cell.isSunday && !props.includeSundays ? "Nghỉ CN" : "—"}
                                </span>
                              ) : (
                                <input
                                  ref={(el) => {
                                    inputRefs.current[cell.iso] = el;
                                  }}
                                  type="text"
                                  inputMode="numeric"
                                  aria-label={`Sản lượng kế hoạch ngày ${cell.iso}`}
                                  value={
                                    isFocused
                                      ? val > 0
                                        ? String(val)
                                        : ""
                                      : val > 0
                                        ? formatVnNumber(val)
                                        : ""
                                  }
                                  placeholder={cell.isSunday && !props.includeSundays ? "Nghỉ CN" : ""}
                                  onFocus={(e) => {
                                    setFocusedIso(cell.iso);
                                    e.currentTarget.select();
                                  }}
                                  onBlur={() => setFocusedIso((cur) => (cur === cell.iso ? null : cur))}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      focusNextWorkingCell(cell.iso, Boolean(props.includeSundays));
                                    } else if (e.key === "ArrowRight") {
                                      e.preventDefault();
                                      moveGridFocus(cell.iso, 1);
                                    } else if (e.key === "ArrowLeft") {
                                      e.preventDefault();
                                      moveGridFocus(cell.iso, -1);
                                    } else if (e.key === "ArrowDown") {
                                      e.preventDefault();
                                      moveGridFocus(cell.iso, 7);
                                    } else if (e.key === "ArrowUp") {
                                      e.preventDefault();
                                      moveGridFocus(cell.iso, -7);
                                    }
                                  }}
                                  onChange={(e) => {
                                    const digits = e.target.value.replace(/[^\d]/g, "");
                                    const num = digits ? Math.max(0, parseInt(digits, 10)) : 0;
                                    props.onChangeDayValue(cell.iso, num);
                                  }}
                                  className={`w-full rounded-md bg-transparent py-1 text-center text-base font-bold outline-none transition placeholder:text-xs placeholder:font-normal placeholder:text-gray-400 focus:bg-white focus:ring-2 focus:ring-brand-500/40 dark:focus:bg-gray-900 ${
                                    val > 0
                                      ? isOverCap
                                        ? "text-orange-800 dark:text-orange-300"
                                        : "text-gray-900 dark:text-white"
                                      : "text-gray-400"
                                  }`}
                                />
                              )}
                            </div>

                            {/* Hàng dưới: SP khác chạy cùng ngày + Tải xưởng + Thực tế + nút Điền ngày kế */}
                            <div className="space-y-1">
                              {otherDraftsOnDay.length > 0 && (
                                <div
                                  className="truncate rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300"
                                  title={otherDraftsOnDay
                                    .map((d) => `${d.productCode}: ${formatVnNumber(d.qty)}`)
                                    .join(" · ")}
                                >
                                  +{otherDraftsOnDay.length} SP khác: {formatVnNumber(otherDraftsSum)}
                                </div>
                              )}
                              <div className="flex items-center justify-between gap-1 text-[10px] leading-none">
                                {isOverCap ? (
                                  <span
                                    title={`Tổng tải xưởng ngày ${cell.iso}: ${formatVnNumber(projectedLoad)} / ${formatVnNumber(wsCap)} (+${formatVnNumber(projectedLoad - wsCap)})`}
                                    className="truncate font-semibold text-orange-700 dark:text-orange-400"
                                  >
                                    {formatVnNumber(projectedLoad)}/{formatVnNumber(wsCap)}
                                  </span>
                                ) : actual > 0 ? (
                                  <span className="truncate font-semibold text-success-700 dark:text-success-400">
                                    TT: {formatVnNumber(actual)}
                                  </span>
                                ) : wsCap > 0 && projectedLoad > 0 ? (
                                  <span className="truncate text-gray-500 dark:text-gray-400">
                                    {formatVnNumber(projectedLoad)}/{formatVnNumber(wsCap)}
                                  </span>
                                ) : (
                                  <span />
                                )}

                                {!props.rangePickMode &&
                                  val > 0 &&
                                  props.onCopyToNextWorkingDay && (
                                    <button
                                      type="button"
                                      title="Điền số này sang ngày làm việc tiếp theo"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        props.onCopyToNextWorkingDay?.(cell.iso, val);
                                      }}
                                      className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded bg-brand-600/10 px-1 py-0.5 text-[9px] font-semibold text-brand-700 opacity-0 transition group-hover/cell:opacity-100 hover:bg-brand-600 hover:text-white dark:bg-brand-500/20 dark:text-brand-300"
                                    >
                                      Tiếp
                                      <ArrowRight className="h-2.5 w-2.5" />
                                    </button>
                                  )}
                              </div>

                              {wsCap > 0 && projectedLoad > 0 && (
                                <div className="h-1 w-full overflow-hidden rounded-full bg-gray-200/80 dark:bg-gray-700">
                                  <div
                                    className={`h-full rounded-full ${
                                      isOverCap
                                        ? "bg-orange-500"
                                        : loadPct >= 85
                                          ? "bg-brand-500"
                                          : "bg-success-500"
                                    }`}
                                    style={{ width: `${loadPct}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      );
                    }

                    // ================= OVERVIEW MODE (TRANG CHÍNH /plans) =================
                    const dayEntries = overviewByDate?.get(cell.iso) ?? [];
                    const totalDayPlanned = dayEntries.reduce((s, e) => s + e.planned, 0);
                    const totalDayActual = dayEntries.reduce((s, e) => s + e.actual, 0);

                    // Kiểm tra quá tải xưởng trong ngày (theo xưởng đang lọc hoặc bất kỳ xưởng nào)
                    let isAnyOverCap = false;
                    let selectedWsCap = 0;
                    if (props.workshopDailyLoad) {
                      if (props.selectedWorkshopId) {
                        const ws = props.workshopDailyLoad[props.selectedWorkshopId];
                        selectedWsCap = ws?.dailyCapacity ?? 0;
                        isAnyOverCap = Boolean(ws?.byDate[cell.iso]?.isOverCapacity);
                      } else {
                        for (const ws of Object.values(props.workshopDailyLoad)) {
                          if (ws.byDate[cell.iso]?.isOverCapacity) {
                            isAnyOverCap = true;
                            break;
                          }
                        }
                      }
                    }

                    const dayNumColor = !cell.isCurrentMonth
                      ? "text-gray-300 dark:text-gray-600"
                      : cell.isSunday
                        ? "text-error-600 dark:text-error-400"
                        : cell.isSaturday
                          ? "text-brand-600 dark:text-brand-400"
                          : "text-gray-900 dark:text-gray-100";

                    const overviewBg = !cell.isCurrentMonth
                      ? "bg-gray-50/50 dark:bg-gray-900/50"
                      : isAnyOverCap
                        ? "bg-orange-50/70 dark:bg-orange-500/10"
                        : cell.isSunday
                          ? "bg-gray-50/80 dark:bg-gray-800/35"
                          : "bg-white dark:bg-gray-900";

                    if (!cell.isCurrentMonth) {
                      return (
                        <td
                          key={cell.iso}
                          onClick={() => onChangeMonth(cell.year, cell.month)}
                          className={`h-[122px] cursor-pointer border-r border-gray-200 p-2 align-top transition hover:bg-gray-100/70 dark:border-gray-800 dark:hover:bg-gray-800/50 ${overviewBg}`}
                        >
                          <span className={`text-sm font-semibold ${dayNumColor}`}>
                            {cell.day}/{cell.month}
                          </span>
                        </td>
                      );
                    }

                    const visibleEntries = dayEntries.slice(0, 3);
                    const overflowCount = dayEntries.length - visibleEntries.length;

                    return (
                      <td
                        key={cell.iso}
                        onClick={() => props.onSelectDay(cell.iso)}
                        className={`group/ov relative h-[122px] cursor-pointer border-r border-gray-200 p-2 align-top transition-colors hover:bg-brand-25/60 dark:border-gray-800 dark:hover:bg-gray-800/60 ${overviewBg} ${
                          isToday ? "ring-2 ring-inset ring-brand-500" : ""
                        }`}
                      >
                        <div className="flex h-full flex-col gap-1.5">
                          {/* Hàng đầu: Số ngày + tổng tải + nút + lập KH nhanh */}
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1.5">
                              <span className={`text-base leading-none font-bold ${dayNumColor}`}>
                                {cell.day}
                              </span>
                              {isToday && (
                                <span className="rounded bg-brand-600 px-1 py-0.5 text-[9px] leading-none font-semibold text-white">
                                  Nay
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              {totalDayPlanned > 0 && (
                                <span
                                  title={
                                    selectedWsCap > 0
                                      ? `Tổng KH: ${formatVnNumber(totalDayPlanned)} / CS ${formatVnNumber(selectedWsCap)} · Thực tế: ${formatVnNumber(totalDayActual)}`
                                      : `Tổng KH: ${formatVnNumber(totalDayPlanned)} · Thực tế: ${formatVnNumber(totalDayActual)}`
                                  }
                                  className={`rounded px-1.5 py-0.5 text-[10px] leading-none font-semibold ${
                                    isAnyOverCap
                                      ? "bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300"
                                      : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"
                                  }`}
                                >
                                  {selectedWsCap > 0
                                    ? `${formatVnNumber(totalDayPlanned)}/${formatVnNumber(selectedWsCap)}`
                                    : formatVnNumber(totalDayPlanned)}
                                </span>
                              )}

                              {props.canManagePlans && props.onQuickCreateOnDay && (
                                <button
                                  type="button"
                                  title={`Lập kế hoạch từ ngày ${cell.iso}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    props.onQuickCreateOnDay?.(cell.iso);
                                  }}
                                  className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded bg-brand-600 text-white opacity-0 transition group-hover/ov:opacity-100 hover:bg-brand-700"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Danh sách thanh sản phẩm trong ngày */}
                          <div className="flex flex-1 flex-col gap-1 overflow-hidden">
                            {visibleEntries.map((entry) => (
                              <div
                                key={entry.plan.id}
                                title={`${entry.plan.poCode} · ${entry.plan.productCode} (${entry.plan.workshopCode}) — KH: ${formatVnNumber(entry.planned)} · TT: ${formatVnNumber(entry.actual)}`}
                                className={`flex items-center justify-between gap-1 rounded border px-1.5 py-0.5 text-[10px] leading-tight font-medium ${pillHealthClass[entry.health]}`}
                              >
                                <span className="truncate font-semibold">
                                  {entry.plan.productCode}
                                </span>
                                <span className="shrink-0 tabular-nums">
                                  {entry.actual > 0 || cell.iso <= todayVN
                                    ? `${entry.actual}/${entry.planned}`
                                    : entry.planned}
                                </span>
                              </div>
                            ))}
                            {overflowCount > 0 && (
                              <span className="px-1 text-[10px] font-semibold text-brand-600 dark:text-brand-400">
                                +{overflowCount} mã khác
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                    );
                  })}

                  {/* Cột Tổng tuần ở chế độ Editor */}
                  {isEditor && (
                    <td className="border-l-2 border-gray-200 bg-gray-50/70 px-2.5 text-right align-middle dark:border-gray-700 dark:bg-gray-800/40">
                      <div
                        className={`text-sm font-bold tabular-nums ${
                          weekTotal > 0
                            ? "text-gray-900 dark:text-white"
                            : "text-gray-300 dark:text-gray-600"
                        }`}
                      >
                        {weekTotal > 0 ? formatVnNumber(weekTotal) : "—"}
                      </div>
                      {weekDaysCount > 0 && (
                        <div className="mt-0.5 text-[10px] text-gray-500 dark:text-gray-400">
                          {weekDaysCount} ngày
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
