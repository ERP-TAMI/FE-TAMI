import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Table2,
} from "lucide-react";
import { Button } from "@/components/shared";
import {
  DRAFT_COLOR_PALETTE,
  PlanMonthCalendar,
} from "@/components/features/production-plans/calendar/PlanMonthCalendar";
import { PlanMultiProductSheet } from "@/components/features/production-plans/sheet/PlanMultiProductSheet";
import {
  PlanQuickSpreadMenu,
  type QuickRangePreset,
} from "@/components/features/production-plans/wizard/PlanQuickSpreadMenu";
import {
  addDaysIso,
  chainRowStartDates,
  computeSuggestedCapacity,
  distributeQuantityPreview,
  distributeSequentialAcrossRows,
  formatIsoDate,
  formatVnNumber,
  getDaysInMonth,
  getNextYearMonth,
  getScheduledSummary,
  isDayLockedForPlan,
  isPastMonth,
  isSunday,
} from "@/lib/productionPlanCalc";
import type {
  DistributionMode,
  ProductionPlanView,
  WorkshopDailyLoadMap,
} from "@/types/productionPlan";
import type { PlanDraftItem } from "./planWizard.types";

type EditorDisplayMode = "sheet" | "calendar";

type PlanStepScheduleCalendarProps = {
  drafts: PlanDraftItem[];
  activeIdx: number;
  isSingleEditMode: boolean;
  isBulkEditMode: boolean;
  calYear?: number;
  calMonth?: number;
  onChangeCalYM?: (year: number, month: number) => void;
  todayVN: string;
  workshopDailyLoad?: WorkshopDailyLoadMap;
  existingWorkshopPlans?: ProductionPlanView[];
  isSavingSingle: boolean;
  onSelectDraft: (idx: number) => void;
  onMoveDraft: (idx: number, dir: -1 | 1) => void;
  onUpdateDraftAt: (
    idx: number,
    updater: (draft: PlanDraftItem) => PlanDraftItem,
    recordUndo?: boolean,
  ) => void;
  onUpdateAllDrafts: (
    updater: (draft: PlanDraftItem) => PlanDraftItem,
    recordUndo?: boolean,
  ) => void;
  onReplaceDrafts: (nextDrafts: PlanDraftItem[], recordUndo?: boolean) => void;
  onUndo: () => void;
  undoCount: number;
  onBackToPick: () => void;
  onSaveSingleNow: () => void;
  onGoToReview: () => void;
};

export function PlanStepScheduleCalendar({
  drafts,
  activeIdx,
  isSingleEditMode,
  isBulkEditMode,
  calYear: controlledYear,
  calMonth: controlledMonth,
  onChangeCalYM,
  todayVN,
  workshopDailyLoad,
  existingWorkshopPlans,
  isSavingSingle,
  onSelectDraft,
  onMoveDraft,
  onUpdateDraftAt,
  onUpdateAllDrafts,
  onReplaceDrafts,
  onUndo,
  undoCount,
  onBackToPick,
  onSaveSingleNow,
  onGoToReview,
}: PlanStepScheduleCalendarProps) {
  const activeDraft = drafts[activeIdx] ?? drafts[0];

  const initialYM = useMemo(() => {
    if (!activeDraft) return { year: 2026, month: 12 };
    const refDate = activeDraft.startDate || todayVN;
    if (refDate && /^\d{4}-\d{2}-\d{2}$/.test(refDate)) {
      const [y, m] = refDate.split("-").map(Number);
      return { year: y, month: m };
    }
    return { year: 2026, month: 12 };
  }, [activeDraft, todayVN]);

  const [displayMode, setDisplayMode] = useState<EditorDisplayMode>("sheet");
  const [calendarShowAll, setCalendarShowAll] = useState(true);
  const [localYear, setLocalYear] = useState(initialYM.year);
  const [localMonth, setLocalMonth] = useState(initialYM.month);
  const calYear = controlledYear ?? localYear;
  const calMonth = controlledMonth ?? localMonth;
  const setCalYM = (y: number, m: number) => {
    setLocalYear(y);
    setLocalMonth(m);
    onChangeCalYM?.(y, m);
  };
  const [lockPastDays, setLockPastDays] = useState(true);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && undoCount > 0) {
        e.preventDefault();
        onUndo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onUndo, undoCount]);

  if (!activeDraft) return null;

  const isCreatingNew = !isSingleEditMode && !isBulkEditMode;

  const suggestedCapacity = computeSuggestedCapacity({
    rows: drafts,
    year: calYear,
    month: calMonth,
    todayVN,
    includeSundays: activeDraft.includeSundays,
    lockPastDays,
  });

  const spreadDraft = (
    draft: PlanDraftItem,
    mode: DistributionMode,
    overrideStart?: string,
    overrideEnd?: string,
    overrideCap?: number,
  ): PlanDraftItem => {
    let start = overrideStart ?? draft.startDate;
    const end = overrideEnd ?? draft.endDate;
    if (lockPastDays && todayVN && start < todayVN) {
      start = todayVN;
    }

    const lockedSet = new Set<string>();
    const allKeys = new Set([
      ...Object.keys(draft.days),
      ...Object.keys(draft.lockedDates),
      ...Object.keys(draft.actualByDate),
    ]);
    for (const k of allKeys) {
      const actual = draft.actualByDate[k] ?? 0;
      if (isDayLockedForPlan(k, todayVN, actual, lockPastDays)) {
        lockedSet.add(k);
      }
    }
    const lockedSum = [...lockedSet].reduce((s, d) => s + (draft.days[d] ?? 0), 0);
    const qtyToSpread = Math.max(0, draft.plannedQuantity - lockedSum);

    const spread = distributeQuantityPreview(
      qtyToSpread,
      start,
      end,
      mode,
      overrideCap ?? (draft.capacityOverride > 0 ? draft.capacityOverride : undefined),
      lockedSet,
      draft.includeSundays,
    );
    const nextDays: Record<string, number> = {};
    for (const ld of lockedSet) {
      if (draft.days[ld]) nextDays[ld] = draft.days[ld];
    }
    for (const [k, v] of Object.entries(spread)) {
      nextDays[k] = v;
    }
    return { ...draft, startDate: start, endDate: end, days: nextDays };
  };

  const handleApplySequential = () => {
    const wsId = activeDraft.workshopId;
    const wsLoadByDate = workshopDailyLoad?.[wsId]?.byDate;
    const externalLoad: Record<string, number> = {};
    if (wsLoadByDate) {
      for (const [iso, entry] of Object.entries(wsLoadByDate)) {
        const oldSelf = drafts.reduce((s, d) => s + (d.originalSelfByDate[iso] ?? 0), 0);
        const ext = Math.max(0, entry.totalPlanned - oldSelf);
        if (ext > 0) externalLoad[iso] = ext;
      }
    }

    const cap =
      activeDraft.capacityOverride > 0
        ? activeDraft.capacityOverride
        : activeDraft.workshopDailyCapacity > 0
          ? activeDraft.workshopDailyCapacity
          : suggestedCapacity || 100;

    const seqResult = distributeSequentialAcrossRows({
      rows: drafts,
      dailyCapacity: cap,
      startYear: calYear,
      startMonth: calMonth,
      todayVN,
      includeSundays: activeDraft.includeSundays,
      lockPastDays,
      externalWorkshopLoadByDate: externalLoad,
      maxMonths: 6,
    });

    onReplaceDrafts(
      drafts.map((d) => ({
        ...d,
        days: seqResult[d.draftKey] ?? d.days,
      })),
      true,
    );
  };

  const handleApplySpread = (mode: DistributionMode, applyToAll: boolean) => {
    if (applyToAll) {
      onUpdateAllDrafts((d) => spreadDraft(d, mode), true);
    } else {
      onUpdateDraftAt(activeIdx, (d) => spreadDraft(d, mode), true);
    }
  };

  const handleApplyRangePreset = (preset: QuickRangePreset) => {
    const dim = getDaysInMonth(calYear, calMonth);
    const monthStart = formatIsoDate(calYear, calMonth, 1);
    const monthEnd = formatIsoDate(calYear, calMonth, dim);
    const todayInMonth =
      todayVN && todayVN >= monthStart && todayVN <= monthEnd ? todayVN : monthStart;

    let start = lockPastDays && todayVN && monthStart < todayVN ? todayInMonth : monthStart;
    let end = monthEnd;
    if (preset === "from_today") {
      start = todayInMonth;
      end = monthEnd;
    } else if (preset === "week") {
      start = todayInMonth;
      end = addDaysIso(start, 6);
    } else if (preset === "two_weeks") {
      start = todayInMonth;
      end = addDaysIso(start, 13);
    }
    onUpdateDraftAt(activeIdx, (d) => spreadDraft(d, "EVEN", start, end), true);
  };

  const handleDistributeSingleRow = (
    rowIdx: number,
    params: { startDate: string; endDate: string; dailyTarget?: number },
  ) => {
    const mode: DistributionMode = params.dailyTarget ? "MAX_CAPACITY" : "EVEN";
    const updated = drafts.map((d, idx) =>
      idx === rowIdx
        ? spreadDraft(d, mode, params.startDate, params.endDate, params.dailyTarget)
        : d,
    );
    const chained = chainRowStartDates(
      updated,
      rowIdx,
      params.endDate,
      drafts[rowIdx]?.includeSundays ?? false,
    );
    onReplaceDrafts(chained, true);
  };

  const handleApplyDragFill = (params: {
    minRowIdx: number;
    maxRowIdx: number;
    isos: string[];
    value: number;
  }) => {
    const next = drafts.map((draft, idx) => {
      if (idx < params.minRowIdx || idx > params.maxRowIdx) return draft;
      const nextDays = { ...draft.days };
      for (const iso of params.isos) {
        const actual = draft.actualByDate[iso] ?? 0;
        if (isDayLockedForPlan(iso, todayVN, actual, lockPastDays)) continue;
        if (!draft.includeSundays && isSunday(iso)) continue;
        nextDays[iso] = params.value;
      }
      return { ...draft, days: nextDays };
    });
    onReplaceDrafts(next, true);
  };

  const handleCopyToNextWorkingDay = (currentIso: string, value: number) => {
    let cursor = addDaysIso(currentIso, 1);
    for (let i = 0; i < 7; i++) {
      if (activeDraft.includeSundays || !isSunday(cursor)) break;
      cursor = addDaysIso(cursor, 1);
    }
    onUpdateDraftAt(
      activeIdx,
      (d) => ({
        ...d,
        days: { ...d.days, [cursor]: value },
      }),
      true,
    );
  };

  const stepMonth = (delta: number) => {
    const next = getNextYearMonth(calYear, calMonth, delta);
    if (isCreatingNew && isPastMonth(next.year, next.month, todayVN)) {
      return;
    }
    setCalYM(next.year, next.month);
  };

  const canStepPrevMonth = !isCreatingNew || !isPastMonth(
    getNextYearMonth(calYear, calMonth, -1).year,
    getNextYearMonth(calYear, calMonth, -1).month,
    todayVN,
  );

  const activeSummary = getScheduledSummary(activeDraft.days);
  const activeRemaining = activeDraft.plannedQuantity - activeSummary.total;
  const wsLoadByDate = workshopDailyLoad?.[activeDraft.workshopId]?.byDate;

  return (
    <div className="space-y-3">
      {/* THANH CÔNG CỤ DUY NHẤT GỌN SẠCH */}
      <div className="shadow-theme-xs flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-gray-200 bg-white px-4 py-2.5 dark:border-gray-800 dark:bg-gray-900">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex h-9 items-center rounded-lg border border-gray-200 bg-gray-100/80 p-0.5 dark:border-gray-700 dark:bg-gray-800">
            <button
              type="button"
              onClick={() => setDisplayMode("sheet")}
              className={`inline-flex h-full cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs font-medium transition ${
                displayMode === "sheet"
                  ? "bg-white font-semibold text-gray-900 shadow-2xs dark:bg-gray-900 dark:text-white"
                  : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Bảng kế hoạch
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode("calendar")}
              className={`inline-flex h-full cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs font-medium transition ${
                displayMode === "calendar"
                  ? "bg-white font-semibold text-gray-900 shadow-2xs dark:bg-gray-900 dark:text-white"
                  : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Lịch tháng
            </button>
          </div>

          {displayMode === "sheet" && (
            <div className="inline-flex h-9 items-center rounded-lg border border-gray-200 bg-white px-1 dark:border-gray-700 dark:bg-gray-900">
              <button
                type="button"
                aria-label="Tháng trước"
                disabled={!canStepPrevMonth}
                onClick={() => stepMonth(-1)}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-30 dark:text-gray-400 dark:hover:bg-gray-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[104px] text-center text-xs font-semibold text-gray-900 tabular-nums dark:text-white">
                Tháng {String(calMonth).padStart(2, "0")}/{calYear}
              </span>
              <button
                type="button"
                aria-label="Tháng sau"
                onClick={() => stepMonth(1)}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="hidden items-center gap-1.5 text-xs text-gray-500 xl:flex dark:text-gray-400">
            <span>Đang chọn:</span>
            <span className="font-bold text-gray-900 dark:text-white">
              {activeDraft.productCode}
            </span>
            <span className="font-mono text-brand-600 dark:text-brand-400">
              ({activeDraft.poCode})
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isSingleEditMode && (
            <Button variant="outline" size="sm" onClick={onBackToPick}>
              <Plus className="h-3.5 w-3.5" />
              {isBulkEditMode ? `Thêm SP (${drafts.length})` : `Chọn SP (${drafts.length})`}
            </Button>
          )}

          <PlanQuickSpreadMenu
            capacityOverride={activeDraft.capacityOverride}
            suggestedCapacity={suggestedCapacity}
            includeSundays={activeDraft.includeSundays}
            lockPastDays={lockPastDays}
            undoCount={undoCount}
            hasMultipleDrafts={drafts.length > 1}
            activeProductCode={activeDraft.productCode}
            onChangeCapacity={(cap) =>
              onUpdateAllDrafts((d) => ({ ...d, capacityOverride: cap }))
            }
            onToggleIncludeSundays={() =>
              onUpdateAllDrafts((d) => ({ ...d, includeSundays: !d.includeSundays }))
            }
            onToggleLockPastDays={() => setLockPastDays((v) => !v)}
            onApplySequential={handleApplySequential}
            onApplySpread={handleApplySpread}
            onApplyRangePreset={handleApplyRangePreset}
            onUndo={onUndo}
            onClearSchedule={() =>
              onUpdateDraftAt(
                activeIdx,
                (d) => {
                  const kept: Record<string, number> = {};
                  for (const [iso, v] of Object.entries(d.days)) {
                    if (isDayLockedForPlan(iso, todayVN, d.actualByDate[iso] ?? 0, lockPastDays)) {
                      kept[iso] = v;
                    }
                  }
                  return { ...d, days: kept, lockedDates: {} };
                },
                true,
              )
            }
          />

          {isSingleEditMode || drafts.length === 1 ? (
            <Button size="sm" loading={isSavingSingle} onClick={onSaveSingleNow}>
              {isSingleEditMode || isBulkEditMode ? "Lưu thay đổi" : "Lưu kế hoạch"}
            </Button>
          ) : (
            <Button size="sm" onClick={onGoToReview}>
              Xem lại &amp; Lưu ({drafts.length})
            </Button>
          )}
        </div>
      </div>

      {/* NỘI DUNG CHÍNH */}
      {displayMode === "sheet" ? (
        <PlanMultiProductSheet
          drafts={drafts}
          activeIdx={activeIdx}
          year={calYear}
          month={calMonth}
          todayVN={todayVN}
          lockPastDays={lockPastDays}
          workshopDailyLoad={workshopDailyLoad}
          existingWorkshopPlans={existingWorkshopPlans}
          onSelectDraft={onSelectDraft}
          onMoveDraft={onMoveDraft}
          onUpdateDraftAt={onUpdateDraftAt}
          onApplyDragFill={handleApplyDragFill}
          onDistributeRow={handleDistributeSingleRow}
        />
      ) : (
        <div className="space-y-3">
          {/* Thanh chọn chế độ xem Lịch tháng: Tất cả SP (tổng quan) hoặc từng SP để nhập trực tiếp */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs dark:border-gray-800 dark:bg-gray-900">
            <div className="flex flex-wrap items-center gap-1.5">
              {drafts.length > 1 && (
                <button
                  type="button"
                  onClick={() => setCalendarShowAll(true)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    calendarShowAll
                      ? "border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-300"
                      : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                  }`}
                >
                  Tất cả SP ({drafts.length})
                </button>
              )}

              {drafts.map((d, idx) => {
                const s = getScheduledSummary(d.days);
                const palette = DRAFT_COLOR_PALETTE[idx % DRAFT_COLOR_PALETTE.length];
                const isActivePill = (!calendarShowAll || drafts.length === 1) && idx === activeIdx;
                return (
                  <button
                    key={d.draftKey}
                    type="button"
                    onClick={() => {
                      onSelectDraft(idx);
                      setCalendarShowAll(false);
                    }}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                      isActivePill
                        ? "border-brand-500 bg-brand-50 text-brand-800 ring-1 ring-brand-500/40 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200"
                        : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700/70"
                    }`}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${palette.dot}`} />
                    <span className="font-bold">{d.productCode}</span>
                    <span className="font-mono text-[11px] text-gray-500 tabular-nums dark:text-gray-400">
                      {formatVnNumber(s.total)}/{formatVnNumber(d.plannedQuantity)}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {calendarShowAll && drafts.length > 1 ? (
                (() => {
                  const sumPlan = drafts.reduce((acc, d) => acc + d.plannedQuantity, 0);
                  const sumAlloc = drafts.reduce((acc, d) => acc + getScheduledSummary(d.days).total, 0);
                  const sumRem = sumPlan - sumAlloc;
                  return (
                    <span className="font-semibold text-gray-700 tabular-nums dark:text-gray-200">
                      Tổng SL KH: <strong className="text-gray-900 dark:text-white">{formatVnNumber(sumPlan)}</strong>
                      {" · "}
                      Phân bổ: <strong className="text-brand-600 dark:text-brand-400">{formatVnNumber(sumAlloc)}</strong>
                      {" · "}
                      Còn:{" "}
                      <strong
                        className={
                          sumRem === 0
                            ? "text-success-600 dark:text-success-400"
                            : "text-warning-700 dark:text-warning-400"
                        }
                      >
                        {formatVnNumber(sumRem)}
                      </strong>
                    </span>
                  );
                })()
              ) : (
                <>
                  <label className="inline-flex items-center gap-1.5 text-gray-600 dark:text-gray-300">
                    <span>SL KH:</span>
                    <input
                      type="number"
                      min={0}
                      value={activeDraft.plannedQuantity}
                      onChange={(e) =>
                        onUpdateDraftAt(activeIdx, (d) => ({
                          ...d,
                          plannedQuantity: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                        }))
                      }
                      className="h-8 w-24 rounded-lg border border-gray-200 bg-white px-2 text-right text-xs font-bold text-gray-900 outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                    />
                  </label>

                  <span className="font-semibold text-gray-700 tabular-nums dark:text-gray-200">
                    Phân bổ:{" "}
                    <strong className="text-brand-600 dark:text-brand-400">
                      {formatVnNumber(activeSummary.total)}
                    </strong>
                    {" · "}
                    Còn:{" "}
                    <strong
                      className={
                        activeRemaining === 0
                          ? "text-success-600 dark:text-success-400"
                          : "text-warning-700 dark:text-warning-400"
                      }
                    >
                      {formatVnNumber(activeRemaining)}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          <PlanMonthCalendar
            mode="editor"
            year={calYear}
            month={calMonth}
            todayVN={todayVN}
            onChangeMonth={(y, m) => {
              if (isCreatingNew && isPastMonth(y, m, todayVN)) return;
              setCalYM(y, m);
            }}
            days={activeDraft.days}
            lockedDates={activeDraft.lockedDates}
            actualByDate={activeDraft.actualByDate}
            startDate={activeDraft.startDate}
            endDate={activeDraft.endDate}
            includeSundays={activeDraft.includeSundays}
            workshopDailyCapacity={activeDraft.workshopDailyCapacity}
            existingWorkshopLoadByDate={wsLoadByDate}
            originalSelfByDate={activeDraft.originalSelfByDate}
            allDrafts={drafts.map((d, idx) => ({
              draftKey: d.draftKey,
              productCode: d.productCode,
              poCode: d.poCode,
              days: d.days,
              originalSelfByDate: d.originalSelfByDate,
              colorIdx: idx,
            }))}
            activeDraftKey={activeDraft.draftKey}
            showAllDrafts={calendarShowAll && drafts.length > 1}
            onSelectDraftForDate={(draftKey) => {
              const idx = drafts.findIndex((d) => d.draftKey === draftKey);
              if (idx >= 0) {
                onSelectDraft(idx);
                setCalendarShowAll(false);
              }
            }}
            onChangeDayValue={(iso, val) => {
              if (
                isDayLockedForPlan(
                  iso,
                  todayVN,
                  activeDraft.actualByDate[iso] ?? 0,
                  lockPastDays,
                )
              ) {
                return;
              }
              onUpdateDraftAt(
                activeIdx,
                (d) => ({
                  ...d,
                  days: { ...d.days, [iso]: val },
                }),
                true,
              );
            }}
            onToggleLock={() => {}}
            onCopyToNextWorkingDay={handleCopyToNextWorkingDay}
          />
        </div>
      )}
    </div>
  );
}
