import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, CalendarRange, ChevronLeft, ChevronRight, Eye, EyeOff, Lock } from "lucide-react";
import { Button } from "@/components/shared";
import {
  formatIsoDate,
  formatShortDate,
  formatVnNumber,
  getDaysInMonth,
  getScheduledSummary,
  getWeekdayShortLabel,
  isDayLockedForPlan,
  isSunday,
} from "@/lib/productionPlanCalc";
import type { ProductionPlanView, WorkshopDailyLoadMap } from "@/types/productionPlan";
import type { PlanDraftItem } from "@/components/features/production-plans/wizard/planWizard.types";

type PlanMultiProductSheetProps = {
  drafts: PlanDraftItem[];
  activeIdx: number;
  year: number;
  month: number;
  todayVN: string;
  lockPastDays: boolean;
  workshopDailyLoad?: WorkshopDailyLoadMap;
  existingWorkshopPlans?: ProductionPlanView[];
  onSelectDraft: (idx: number) => void;
  onMoveDraft?: (idx: number, dir: -1 | 1) => void;
  onUpdateDraftAt: (
    idx: number,
    updater: (draft: PlanDraftItem) => PlanDraftItem,
    recordUndo?: boolean,
  ) => void;
  onApplyDragFill?: (params: {
    minRowIdx: number;
    maxRowIdx: number;
    isos: string[];
    value: number;
  }) => void;
  onDistributeRow?: (
    rowIdx: number,
    params: { startDate: string; endDate: string; dailyTarget?: number },
  ) => void;
};

type RowDistPopover = {
  rowIdx: number;
  top: number;
  left: number;
  startDate: string;
  endDate: string;
  dailyTarget: string;
};

// Kích thước cố định cho 4 cột ghim trái: Mã hàng (220) + SL KH (108) + Phân bổ (84) + Còn (76) = 488px
const COL_PRODUCT_W = 220;
const COL_PLAN_W = 108;
const COL_ALLOC_W = 84;
const COL_REM_W = 76;
const COL_DEADLINE_W = 72;
const COL_NOTE_W = 136;
const COL_DAY_W = 62;

const LEFT_PLAN = COL_PRODUCT_W;
const LEFT_ALLOC = COL_PRODUCT_W + COL_PLAN_W;
const LEFT_REM = COL_PRODUCT_W + COL_PLAN_W + COL_ALLOC_W;

export function PlanMultiProductSheet({
  drafts,
  activeIdx,
  year,
  month,
  todayVN,
  lockPastDays,
  workshopDailyLoad,
  existingWorkshopPlans,
  onSelectDraft,
  onMoveDraft,
  onUpdateDraftAt,
  onApplyDragFill,
  onDistributeRow,
}: PlanMultiProductSheetProps) {
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [rowPopover, setRowPopover] = useState<RowDistPopover | null>(null);
  const [showMetaCols, setShowMetaCols] = useState(true);
  const [showExistingPlans, setShowExistingPlans] = useState(true);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const scrollWrapRef = useRef<HTMLDivElement>(null);

  // Trạng thái Kéo copy 2 chiều (ngang & dọc)
  const dragOriginRef = useRef<{ rowIdx: number; colIdx: number; value: number } | null>(null);
  const [dragBox, setDragBox] = useState<{
    minRow: number;
    maxRow: number;
    minCol: number;
    maxCol: number;
  } | null>(null);

  const dateColumns = useMemo(() => {
    const dim = getDaysInMonth(year, month);
    return Array.from({ length: dim }, (_, i) => {
      const dayNum = i + 1;
      const iso = formatIsoDate(year, month, dayNum);
      return {
        iso,
        dayNum,
        weekday: getWeekdayShortLabel(iso),
        sunday: isSunday(iso),
        isToday: iso === todayVN,
      };
    });
  }, [year, month, todayVN]);

  const finishDrag = useCallback(() => {
    if (!dragOriginRef.current || !dragBox) {
      dragOriginRef.current = null;
      setDragBox(null);
      return;
    }
    const val = dragOriginRef.current.value;
    const isos = dateColumns.slice(dragBox.minCol, dragBox.maxCol + 1).map((c) => c.iso);

    if (onApplyDragFill) {
      onApplyDragFill({
        minRowIdx: dragBox.minRow,
        maxRowIdx: dragBox.maxRow,
        isos,
        value: val,
      });
    }
    dragOriginRef.current = null;
    setDragBox(null);
  }, [dragBox, dateColumns, onApplyDragFill]);

  useEffect(() => {
    if (!dragBox) return;
    window.addEventListener("mouseup", finishDrag);
    return () => window.removeEventListener("mouseup", finishDrag);
  }, [dragBox, finishDrag]);

  useEffect(() => {
    if (!rowPopover) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRowPopover(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rowPopover]);

  const primaryWorkshop = drafts[0];
  const wsId = primaryWorkshop?.workshopId ?? "";
  const wsCap = primaryWorkshop?.workshopDailyCapacity ?? 0;
  const wsLoadByDate = workshopDailyLoad?.[wsId]?.byDate;

  // Các mã kế hoạch ĐANG CHẠY tại cùng xưởng & tháng (chỉ xem tham khảo, làm mờ để TPKH biết lịch trống/kín)
  const referencePlans = useMemo(() => {
    if (!existingWorkshopPlans || !wsId) return [];
    const editingIds = new Set(
      drafts.map((d) => d.existingPlanId).filter((id): id is string => Boolean(id)),
    );
    const editingProductIds = new Set(drafts.map((d) => d.productId));
    return existingWorkshopPlans.filter(
      (p) =>
        p.workshopId === wsId &&
        p.planYear === year &&
        p.planMonth === month &&
        !editingIds.has(p.id) &&
        !editingProductIds.has(p.productId),
    );
  }, [existingWorkshopPlans, wsId, year, month, drafts]);

  // Tự cuộn ngang tới gần Hôm nay khi đổi tháng để thấy ngay các mã đang chạy và khoảng ngày trống
  useEffect(() => {
    const el = scrollWrapRef.current;
    if (!el || !todayVN) return;
    const prefix = `${year}-${String(month).padStart(2, "0")}-`;
    if (!todayVN.startsWith(prefix)) {
      el.scrollLeft = 0;
      return;
    }
    const dayNum = Number(todayVN.slice(8, 10));
    if (Number.isFinite(dayNum) && dayNum > 3) {
      el.scrollLeft = (dayNum - 3) * COL_DAY_W;
    }
  }, [year, month, todayVN]);

  const dailyTotals = useMemo(() => {
    const totals: Record<string, { draftSum: number; projectedWsTotal: number; overCap: boolean }> =
      {};
    for (const col of dateColumns) {
      let draftSum = 0;
      let oldSelfSum = 0;
      for (const d of drafts) {
        draftSum += d.days[col.iso] ?? 0;
        oldSelfSum += d.originalSelfByDate[col.iso] ?? 0;
      }
      const existingWs = wsLoadByDate?.[col.iso]?.totalPlanned ?? 0;
      const projectedWsTotal = Math.max(0, existingWs - oldSelfSum) + draftSum;
      totals[col.iso] = {
        draftSum,
        projectedWsTotal,
        overCap: wsCap > 0 && projectedWsTotal > wsCap,
      };
    }
    return totals;
  }, [dateColumns, drafts, wsLoadByDate, wsCap]);

  const totalPlanQty = useMemo(
    () => drafts.reduce((s, d) => s + d.plannedQuantity, 0),
    [drafts],
  );
  const totalAllocatedQty = useMemo(
    () => drafts.reduce((s, d) => s + getScheduledSummary(d.days).total, 0),
    [drafts],
  );
  const totalRemainingQty = totalPlanQty - totalAllocatedQty;

  const focusCell = (rowIdx: number, colIdx: number) => {
    const targetDraft = drafts[rowIdx];
    const targetCol = dateColumns[colIdx];
    if (!targetDraft || !targetCol) return;
    const key = `${targetDraft.draftKey}::${targetCol.iso}`;
    const el = inputRefs.current[key];
    if (el) {
      el.focus();
      el.select();
    }
  };

  if (drafts.length === 0) return null;

  const totalTableWidth =
    COL_PRODUCT_W +
    COL_PLAN_W +
    COL_ALLOC_W +
    COL_REM_W +
    (showMetaCols ? COL_DEADLINE_W + COL_NOTE_W : 0) +
    dateColumns.length * COL_DAY_W;

  return (
    <div className="shadow-theme-xs overflow-hidden rounded-xl border border-gray-200 bg-white select-none dark:border-gray-800 dark:bg-gray-900">
      {/* Thanh tiêu đề bảng: thông tin xưởng gọn sạch + bật/tắt dòng đang chạy tham khảo */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-4 py-2 dark:border-gray-700 dark:bg-gray-800/80">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md border border-gray-300 bg-white px-2 py-0.5 font-mono font-semibold text-gray-800 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200">
            {primaryWorkshop.workshopCode}
          </span>
          <span className="text-sm font-semibold text-gray-900 dark:text-white">
            {primaryWorkshop.workshopName}
          </span>
          <span className="text-gray-500 tabular-nums dark:text-gray-400">
            · Công suất <strong className="text-gray-800 dark:text-gray-200">{formatVnNumber(wsCap)}</strong>/ngày ·{" "}
            <strong className="text-gray-800 dark:text-gray-200">{drafts.length}</strong> SP đang lập
          </span>
        </div>

        {referencePlans.length > 0 && (
          <button
            type="button"
            onClick={() => setShowExistingPlans((v) => !v)}
            className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition ${
              showExistingPlans
                ? "border-gray-300 bg-white text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200"
                : "border-gray-200 bg-transparent text-gray-500 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-400"
            }`}
          >
            {showExistingPlans ? (
              <Eye className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
            ) : (
              <EyeOff className="h-3.5 w-3.5 text-gray-400" />
            )}
            <span>
              {showExistingPlans ? "Đang hiện" : "Hiện"} {referencePlans.length} mã đang chạy T
              {String(month).padStart(2, "0")}
            </span>
          </button>
        )}
      </div>

      {/* Khung bảng cuộn 2 chiều, header + footer sticky, 4 cột trái ghim cứng */}
      <div ref={scrollWrapRef} className="max-h-[calc(100vh-225px)] overflow-auto">
        <table
          key={showMetaCols ? "sheet-full" : "sheet-compact"}
          style={{ width: `${totalTableWidth}px` }}
          className="table-fixed border-separate border-spacing-0 text-left"
        >
          <colgroup>
            <col style={{ width: `${COL_PRODUCT_W}px` }} />
            <col style={{ width: `${COL_PLAN_W}px` }} />
            <col style={{ width: `${COL_ALLOC_W}px` }} />
            <col style={{ width: `${COL_REM_W}px` }} />
            {showMetaCols && <col style={{ width: `${COL_DEADLINE_W}px` }} />}
            {showMetaCols && <col style={{ width: `${COL_NOTE_W}px` }} />}
            {dateColumns.map((col) => (
              <col key={`col-${col.iso}`} style={{ width: `${COL_DAY_W}px` }} />
            ))}
          </colgroup>

          <thead className="sticky top-0 z-30">
            {/* Hàng 1: Tiêu đề tháng */}
            <tr className="border-b border-gray-200 dark:border-gray-700">
              <th
                colSpan={4}
                style={{ left: 0 }}
                className="sticky z-40 border-r-2 border-gray-300 bg-gray-100 px-3.5 py-2 text-xs font-bold text-gray-700 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
              >
                <div className="flex items-center justify-between gap-2">
                  <span>Thông tin sản phẩm &amp; Tổng hợp (ghim)</span>
                  {!showMetaCols && (
                    <button
                      type="button"
                      onClick={() => setShowMetaCols(true)}
                      title="Mở rộng cột Xuất & Ghi chú"
                      className="inline-flex cursor-pointer items-center gap-0.5 rounded-md border border-brand-200 bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-700 transition hover:bg-brand-100 dark:border-brand-500/40 dark:bg-brand-500/20 dark:text-brand-300"
                    >
                      <span>Xuất &amp; Ghi chú</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </th>
              {showMetaCols && (
                <th
                  colSpan={2}
                  className="border-r border-gray-200 bg-gray-100/90 px-2 py-2 text-xs font-semibold text-gray-600 dark:border-gray-700 dark:bg-gray-800/90 dark:text-gray-300"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span>Xuất &amp; Ghi chú</span>
                    <button
                      type="button"
                      onClick={() => setShowMetaCols(false)}
                      title="Thu gọn cột Xuất & Ghi chú"
                      aria-label="Thu gọn cột Xuất & Ghi chú"
                      className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-gray-500 transition hover:bg-gray-200 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </th>
              )}
              <th
                colSpan={dateColumns.length}
                className="border-b border-gray-200 bg-gray-50 px-3 py-2 text-left text-sm font-semibold text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              >
                <span className="sticky left-[504px] inline-block whitespace-nowrap">
                  Tháng {String(month).padStart(2, "0")} / {year}
                </span>
              </th>
            </tr>

            {/* Hàng 2: Tên cột + Số ngày 1..31 */}
            <tr className="border-b border-gray-200 bg-gray-100 text-xs font-bold text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200">
              <th
                rowSpan={2}
                style={{ left: 0 }}
                className="sticky z-40 border-r border-gray-200 bg-gray-100 px-3.5 py-2.5 align-middle dark:border-gray-700 dark:bg-gray-800"
              >
                Mã hàng (MH) / PO
              </th>
              <th
                rowSpan={2}
                style={{ left: `${LEFT_PLAN}px` }}
                className="sticky z-40 border-r border-gray-200 bg-gray-100 px-2.5 py-2.5 text-right align-middle dark:border-gray-700 dark:bg-gray-800"
              >
                SL KH
              </th>
              <th
                rowSpan={2}
                style={{ left: `${LEFT_ALLOC}px` }}
                className="sticky z-40 border-r border-gray-200 bg-gray-100 px-2.5 py-2.5 text-right align-middle text-brand-700 dark:border-gray-700 dark:bg-gray-800 dark:text-brand-300"
              >
                Phân bổ
              </th>
              <th
                rowSpan={2}
                style={{ left: `${LEFT_REM}px` }}
                className="sticky z-40 border-r-2 border-gray-300 bg-gray-100 px-2.5 py-2.5 text-right align-middle shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:border-gray-600 dark:bg-gray-800"
              >
                Còn
              </th>
              {showMetaCols && (
                <>
                  <th
                    rowSpan={2}
                    className="border-r border-gray-200 bg-gray-50 px-2 py-2.5 text-center align-middle dark:border-gray-700 dark:bg-gray-800/80"
                  >
                    Xuất
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-gray-200 bg-gray-50 px-2.5 py-2.5 align-middle dark:border-gray-700 dark:bg-gray-800/80"
                  >
                    Ghi chú
                  </th>
                </>
              )}
              {dateColumns.map((col) => (
                <th
                  key={`num-${col.iso}`}
                  className={`border-r border-gray-200 py-1.5 text-center text-sm font-bold dark:border-gray-700 ${
                    col.isToday
                      ? "bg-brand-600 text-white"
                      : col.sunday
                        ? "bg-gray-100 text-gray-500 dark:bg-gray-800/90 dark:text-gray-400"
                        : "bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100"
                  }`}
                >
                  {col.dayNum}
                </th>
              ))}
            </tr>

            {/* Hàng 3: Thứ trong tuần */}
            <tr className="border-b-2 border-gray-300 text-[11px] font-semibold dark:border-gray-600">
              {dateColumns.map((col) => (
                <th
                  key={`wd-${col.iso}`}
                  className={`border-r border-gray-200 py-1 text-center dark:border-gray-700 ${
                    col.isToday
                      ? "bg-brand-500 text-white"
                      : col.sunday
                        ? "bg-gray-100 font-semibold text-gray-500 dark:bg-gray-800/90 dark:text-gray-400"
                        : "bg-gray-50 text-gray-500 dark:bg-gray-800 dark:text-gray-400"
                  }`}
                >
                  {col.weekday}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
            {drafts.map((draft, rowIdx) => {
              const isSelected = rowIdx === activeIdx;
              const summary = getScheduledSummary(draft.days);
              const remaining = draft.plannedQuantity - summary.total;
              const deadline = draft.productDeadline ?? draft.poDeadline;
              const totalActual = Object.values(draft.actualByDate).reduce((s, v) => s + v, 0);
              const stickyBg = isSelected
                ? "bg-brand-25 dark:bg-gray-800"
                : "bg-white dark:bg-gray-900";

              return (
                <tr
                  key={draft.draftKey}
                  onClick={() => onSelectDraft(rowIdx)}
                  className={`transition-colors ${
                    isSelected
                      ? "bg-brand-25/80 dark:bg-brand-500/10"
                      : "bg-white hover:bg-gray-50/70 dark:bg-gray-900 dark:hover:bg-gray-800/40"
                  }`}
                >
                  {/* Cột 1 (Ghim): Thứ tự ưu tiên ↑/↓ + Mã SP / PO */}
                  <td
                    style={{ left: 0 }}
                    className={`sticky z-10 border-r border-gray-200 px-3 py-2.5 align-middle dark:border-gray-800 ${stickyBg} ${
                      isSelected ? "border-l-4 border-l-brand-600" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {onMoveDraft && drafts.length > 1 && (
                        <div className="flex shrink-0 flex-col">
                          <button
                            type="button"
                            disabled={rowIdx === 0}
                            title="Tăng ưu tiên (đưa lên trên)"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveDraft(rowIdx, -1);
                            }}
                            className="cursor-pointer rounded p-0.5 text-gray-400 hover:bg-gray-200 hover:text-gray-700 disabled:cursor-default disabled:opacity-25 dark:hover:bg-gray-700"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={rowIdx === drafts.length - 1}
                            title="Giảm ưu tiên (đưa xuống dưới)"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveDraft(rowIdx, 1);
                            }}
                            className="cursor-pointer rounded p-0.5 text-gray-400 hover:bg-gray-200 hover:text-gray-700 disabled:cursor-default disabled:opacity-25 dark:hover:bg-gray-700"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div
                          className="truncate text-sm font-bold text-gray-900 dark:text-white"
                          title={draft.productCode}
                        >
                          {draft.productCode}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                          <span className="shrink-0 font-mono font-semibold text-brand-600 dark:text-brand-400">
                            {draft.poCode}
                          </span>
                          <span className="truncate" title={draft.productName}>
                            · {draft.productName}
                          </span>
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* Cột 2 (Ghim): SL KH + nút phân bổ riêng dòng */}
                  <td
                    style={{ left: `${LEFT_PLAN}px` }}
                    className={`sticky z-10 border-r border-gray-200 px-2 py-2 align-middle dark:border-gray-800 ${stickyBg}`}
                  >
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`SL kế hoạch ${draft.productCode}`}
                        value={
                          focusedKey === `plan::${draft.draftKey}`
                            ? draft.plannedQuantity > 0
                              ? String(draft.plannedQuantity)
                              : ""
                            : formatVnNumber(draft.plannedQuantity)
                        }
                        onFocus={(e) => {
                          setFocusedKey(`plan::${draft.draftKey}`);
                          e.currentTarget.select();
                        }}
                        onBlur={() => setFocusedKey(null)}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/[^\d]/g, "");
                          const num = digits ? Math.max(0, parseInt(digits, 10)) : 0;
                          onUpdateDraftAt(rowIdx, (d) => ({ ...d, plannedQuantity: num }));
                        }}
                        className="h-9 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-right text-sm font-bold text-gray-900 tabular-nums outline-none focus:bg-white focus:ring-2 focus:ring-brand-500 dark:text-white dark:focus:bg-gray-900"
                      />
                      {onDistributeRow && (
                        <button
                          type="button"
                          title="Phân bổ theo khoảng ngày riêng cho dòng này"
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const safeStart =
                              lockPastDays && todayVN && draft.startDate < todayVN
                                ? todayVN
                                : draft.startDate;
                            const safeEnd = draft.endDate < safeStart ? safeStart : draft.endDate;
                            setRowPopover({
                              rowIdx,
                              top: Math.min(window.innerHeight - 240, rect.bottom + 6),
                              left: Math.max(12, Math.min(window.innerWidth - 300, rect.left - 80)),
                              startDate: safeStart,
                              endDate: safeEnd,
                              dailyTarget: "",
                            });
                          }}
                          className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-gray-400 hover:bg-brand-50 hover:text-brand-600 dark:hover:bg-brand-500/20"
                        >
                          <CalendarRange className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </td>

                  {/* Cột 3 (Ghim): Phân bổ */}
                  <td
                    style={{ left: `${LEFT_ALLOC}px` }}
                    className={`sticky z-10 border-r border-gray-200 px-2.5 py-2 text-right align-middle dark:border-gray-800 ${stickyBg}`}
                  >
                    <div className="text-sm font-bold text-brand-700 tabular-nums dark:text-brand-300">
                      {formatVnNumber(summary.total)}
                    </div>
                    {totalActual > 0 && (
                      <div className="text-[10px] font-semibold text-success-600 tabular-nums dark:text-success-400">
                        TT {formatVnNumber(totalActual)}
                      </div>
                    )}
                  </td>

                  {/* Cột 4 (Ghim): Còn */}
                  <td
                    style={{ left: `${LEFT_REM}px` }}
                    className={`sticky z-10 border-r-2 border-gray-300 px-2.5 py-2 text-right align-middle text-sm font-bold tabular-nums shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:border-gray-600 ${stickyBg} ${
                      remaining === 0
                        ? "text-success-600 dark:text-success-400"
                        : remaining > 0
                          ? "text-warning-700 dark:text-warning-400"
                          : "text-brand-600 dark:text-brand-400"
                    }`}
                  >
                    {formatVnNumber(remaining)}
                  </td>

                  {/* Cột 5 & 6 (Cuộn được & Thu gọn được): Xuất & Ghi chú */}
                  {showMetaCols && (
                    <>
                      <td className="border-r border-gray-200 px-2 py-2 text-center align-middle text-xs font-semibold text-gray-600 tabular-nums dark:border-gray-800 dark:text-gray-300">
                        {deadline ? formatShortDate(deadline).slice(0, 5) : "—"}
                      </td>
                      <td className="border-r border-gray-200 px-2 py-1.5 align-middle dark:border-gray-800">
                        <input
                          type="text"
                          aria-label={`Ghi chú ${draft.productCode}`}
                          value={draft.note}
                          placeholder="Ghi chú..."
                          onChange={(e) =>
                            onUpdateDraftAt(rowIdx, (d) => ({ ...d, note: e.target.value }))
                          }
                          className="h-9 w-full rounded-md bg-transparent px-2 text-xs text-gray-700 outline-none placeholder:text-gray-300 focus:bg-white focus:ring-2 focus:ring-brand-500 dark:text-gray-200 dark:placeholder:text-gray-600 dark:focus:bg-gray-800"
                        />
                      </td>
                    </>
                  )}

                  {/* Các cột ngày 1..31 với Drag-to-Fill 2D & khóa ngày quá khứ */}
                  {dateColumns.map((col, colIdx) => {
                    const val = draft.days[col.iso] ?? 0;
                    const actual = draft.actualByDate[col.iso] ?? 0;
                    const pastLocked = isDayLockedForPlan(col.iso, todayVN, actual, lockPastDays);
                    const cellKey = `${draft.draftKey}::${col.iso}`;
                    const isFocused = focusedKey === cellKey;
                    const overCap = dailyTotals[col.iso]?.overCap && val > 0;
                    const inDrag =
                      dragBox &&
                      rowIdx >= dragBox.minRow &&
                      rowIdx <= dragBox.maxRow &&
                      colIdx >= dragBox.minCol &&
                      colIdx <= dragBox.maxCol &&
                      !pastLocked &&
                      (!col.sunday || draft.includeSundays);

                    return (
                      <td
                        key={col.iso}
                        onMouseEnter={() => {
                          if (!dragOriginRef.current) return;
                          const o = dragOriginRef.current;
                          setDragBox({
                            minRow: Math.min(o.rowIdx, rowIdx),
                            maxRow: Math.max(o.rowIdx, rowIdx),
                            minCol: Math.min(o.colIdx, colIdx),
                            maxCol: Math.max(o.colIdx, colIdx),
                          });
                        }}
                        className={`group/cell relative border-r border-gray-200 p-0 text-center align-middle dark:border-gray-800 ${
                          inDrag
                            ? "bg-brand-100 ring-1 ring-inset ring-brand-400 dark:bg-brand-500/25"
                            : pastLocked
                              ? "bg-gray-100/80 dark:bg-gray-800/70"
                              : col.sunday
                                ? "bg-gray-100/75 dark:bg-gray-800/60"
                                : overCap
                                  ? "bg-orange-50/85 dark:bg-orange-500/15"
                                  : col.isToday
                                    ? "bg-brand-50/40 dark:bg-brand-500/10"
                                    : ""
                        }`}
                      >
                        <input
                          ref={(el) => {
                            inputRefs.current[cellKey] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          disabled={pastLocked}
                          aria-label={`${draft.productCode} ngày ${col.iso}`}
                          title={
                            pastLocked
                              ? actual > 0
                                ? `Đã có thực tế (${actual}) — bị khóa bảo vệ lịch sử`
                                : "Ngày quá khứ — bị khóa bảo vệ (có thể tắt trong Rải nhanh)"
                              : undefined
                          }
                          value={
                            isFocused
                              ? val > 0
                                ? String(val)
                                : ""
                              : val > 0
                                ? formatVnNumber(val)
                                : ""
                          }
                          onFocus={(e) => {
                            onSelectDraft(rowIdx);
                            setFocusedKey(cellKey);
                            e.currentTarget.select();
                          }}
                          onBlur={() => setFocusedKey((cur) => (cur === cellKey ? null : cur))}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === "ArrowRight") {
                              e.preventDefault();
                              let nextCol = colIdx + 1;
                              if (e.key === "Enter") {
                                while (
                                  nextCol < dateColumns.length &&
                                  dateColumns[nextCol].sunday &&
                                  !draft.includeSundays
                                ) {
                                  nextCol += 1;
                                }
                              }
                              focusCell(rowIdx, nextCol);
                            } else if (e.key === "ArrowLeft") {
                              e.preventDefault();
                              focusCell(rowIdx, colIdx - 1);
                            } else if (e.key === "ArrowDown") {
                              e.preventDefault();
                              focusCell(rowIdx + 1, colIdx);
                            } else if (e.key === "ArrowUp") {
                              e.preventDefault();
                              focusCell(rowIdx - 1, colIdx);
                            }
                          }}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/[^\d]/g, "");
                            const num = digits ? Math.max(0, parseInt(digits, 10)) : 0;
                            onUpdateDraftAt(
                              rowIdx,
                              (d) => ({
                                ...d,
                                days: { ...d.days, [col.iso]: num },
                              }),
                              true,
                            );
                          }}
                          className={`h-12 w-full bg-transparent px-1 text-center text-sm font-bold tabular-nums outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-500 disabled:cursor-not-allowed dark:focus:bg-gray-900 ${
                            pastLocked
                              ? "text-gray-400"
                              : overCap
                                ? "text-orange-700 dark:text-orange-300"
                                : val > 0
                                  ? "text-error-600 dark:text-brand-300"
                                  : "text-gray-400"
                          }`}
                        />

                        {pastLocked && val > 0 && (
                          <Lock
                            className="pointer-events-none absolute top-1 right-1 h-2.5 w-2.5 text-gray-400"
                            aria-hidden="true"
                          />
                        )}

                        {/* Tay cầm Kéo copy 2 chiều (ngang & dọc) */}
                        {!pastLocked && onApplyDragFill && (
                          <div
                            title="Kéo ngang hoặc dọc để sao chép nhanh số này"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              dragOriginRef.current = { rowIdx, colIdx, value: val };
                              setDragBox({
                                minRow: rowIdx,
                                maxRow: rowIdx,
                                minCol: colIdx,
                                maxCol: colIdx,
                              });
                            }}
                            className="absolute right-0 bottom-0 z-10 flex h-4 w-4 cursor-crosshair items-end justify-end opacity-0 transition group-hover/cell:opacity-100"
                          >
                            <span className="h-3 w-3 rounded-xs bg-brand-600 ring-1 ring-white" />
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}

            {/* Các dòng kế hoạch ĐANG CHẠY tại xưởng & tháng này (đặt bên dưới, làm mờ tham khảo) */}
            {showExistingPlans && referencePlans.length > 0 && (
              <>
                <tr className="bg-gray-100/80 dark:bg-gray-800/70">
                  <td
                    colSpan={4}
                    style={{ left: 0 }}
                    className="sticky z-10 border-r-2 border-gray-300 bg-gray-100 px-3 py-1 text-[11px] font-semibold text-gray-500 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] dark:border-gray-600 dark:bg-gray-800 dark:text-gray-400"
                  >
                    Đang chạy tại {primaryWorkshop.workshopCode} · T{String(month).padStart(2, "0")}/{year} ({referencePlans.length} mã — tham khảo)
                  </td>
                  <td
                    colSpan={(showMetaCols ? 2 : 0) + dateColumns.length}
                    className="bg-gray-100/70 px-3 py-1 text-[11px] text-gray-400 dark:bg-gray-800/50"
                  />
                </tr>

                {referencePlans.map((refPlan) => {
                  const refDayMap = new Map(refPlan.days.map((d) => [d.planDate, d]));
                  const refAllocated = refPlan.days.reduce((s, d) => s + d.plannedQuantity, 0);
                  const refRemaining = refPlan.plannedQuantity - refPlan.totalActualQuantity;
                  const refDeadline = refPlan.productDeadline ?? refPlan.poDeadline;

                  return (
                    <tr
                      key={`ref-${refPlan.id}`}
                      className="bg-gray-50/70 opacity-65 dark:bg-gray-900/60"
                    >
                      <td
                        style={{ left: 0 }}
                        className="sticky z-10 border-r border-gray-200 bg-gray-50 px-3 py-2 align-middle dark:border-gray-800 dark:bg-gray-900"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className="truncate text-xs font-semibold text-gray-700 dark:text-gray-300"
                            title={refPlan.productCode}
                          >
                            {refPlan.productCode}
                          </span>
                          <span className="shrink-0 rounded bg-gray-200/80 px-1.5 py-0.5 text-[10px] font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-400">
                            Đang chạy
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-gray-400">
                          <span className="font-mono">{refPlan.poCode}</span> · {refPlan.productName}
                        </div>
                      </td>

                      <td
                        style={{ left: `${LEFT_PLAN}px` }}
                        className="sticky z-10 border-r border-gray-200 bg-gray-50 px-2.5 py-2 text-right align-middle text-xs font-semibold text-gray-600 tabular-nums dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400"
                      >
                        {formatVnNumber(refPlan.plannedQuantity)}
                      </td>

                      <td
                        style={{ left: `${LEFT_ALLOC}px` }}
                        className="sticky z-10 border-r border-gray-200 bg-gray-50 px-2.5 py-2 text-right align-middle text-xs font-medium text-gray-500 tabular-nums dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400"
                      >
                        {formatVnNumber(refAllocated)}
                      </td>

                      <td
                        style={{ left: `${LEFT_REM}px` }}
                        className="sticky z-10 border-r-2 border-gray-300 bg-gray-50 px-2.5 py-2 text-right align-middle text-xs font-medium text-gray-500 tabular-nums shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] dark:border-gray-600 dark:bg-gray-900 dark:text-gray-400"
                      >
                        {formatVnNumber(refRemaining)}
                      </td>

                      {showMetaCols && (
                        <>
                          <td className="border-r border-gray-200 px-2 py-2 text-center align-middle text-xs text-gray-400 tabular-nums dark:border-gray-800">
                            {refDeadline ? formatShortDate(refDeadline).slice(0, 5) : "—"}
                          </td>
                          <td
                            title={refPlan.note ?? undefined}
                            className="truncate border-r border-gray-200 px-2.5 py-2 align-middle text-xs text-gray-400 dark:border-gray-800"
                          >
                            {refPlan.note || "—"}
                          </td>
                        </>
                      )}

                      {dateColumns.map((col) => {
                        const d = refDayMap.get(col.iso);
                        const qty = d?.plannedQuantity ?? 0;
                        const act = d?.actualQuantity ?? 0;
                        return (
                          <td
                            key={`ref-${refPlan.id}-${col.iso}`}
                            title={
                              qty > 0 || act > 0
                                ? `${refPlan.productCode} (${col.iso}): KH ${formatVnNumber(qty)}${act > 0 ? ` · TT ${formatVnNumber(act)}` : ""}`
                                : undefined
                            }
                            className={`border-r border-gray-200 px-1 py-1.5 text-center align-middle text-xs tabular-nums dark:border-gray-800 ${
                              col.sunday
                                ? "bg-gray-100/70 dark:bg-gray-800/50"
                                : col.isToday
                                  ? "bg-brand-25/50 dark:bg-brand-500/5"
                                  : ""
                            }`}
                          >
                            {qty > 0 ? (
                              <div className="flex flex-col items-center leading-tight">
                                <span
                                  className={
                                    act > 0
                                      ? "text-[11px] text-gray-400 line-through"
                                      : "font-semibold text-gray-600 dark:text-gray-300"
                                  }
                                >
                                  {formatVnNumber(qty)}
                                </span>
                                {act > 0 && (
                                  <span className="text-[11px] font-bold text-gray-700 dark:text-gray-200">
                                    {formatVnNumber(act)}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-transparent">·</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </>
            )}
          </tbody>

          {/* Footer dính đáy: Tổng hợp SLKH / Phân bổ / Còn & Năng suất xưởng (NS) */}
          <tfoot className="sticky bottom-0 z-20">
            <tr className="border-t-2 border-gray-300 bg-brand-50 text-xs font-bold dark:border-gray-600 dark:bg-gray-800">
              <td
                style={{ left: 0 }}
                className="sticky z-30 border-r border-gray-200 bg-brand-50 px-3.5 py-2.5 text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
              >
                Tổng tải xưởng {primaryWorkshop.workshopCode}
              </td>
              <td
                style={{ left: `${LEFT_PLAN}px` }}
                className="sticky z-30 border-r border-gray-200 bg-brand-50 px-2.5 py-2.5 text-right text-sm font-extrabold text-gray-900 tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-white"
              >
                {formatVnNumber(totalPlanQty)}
              </td>
              <td
                style={{ left: `${LEFT_ALLOC}px` }}
                className="sticky z-30 border-r border-gray-200 bg-brand-50 px-2.5 py-2.5 text-right text-sm font-extrabold text-brand-700 tabular-nums dark:border-gray-700 dark:bg-gray-800 dark:text-brand-300"
              >
                {formatVnNumber(totalAllocatedQty)}
              </td>
              <td
                style={{ left: `${LEFT_REM}px` }}
                className={`sticky z-30 border-r-2 border-gray-300 bg-brand-50 px-2.5 py-2.5 text-right text-sm font-extrabold tabular-nums shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:border-gray-600 dark:bg-gray-800 ${
                  totalRemainingQty === 0
                    ? "text-success-600 dark:text-success-400"
                    : totalRemainingQty > 0
                      ? "text-warning-700 dark:text-warning-400"
                      : "text-brand-600 dark:text-brand-400"
                }`}
              >
                {formatVnNumber(totalRemainingQty)}
              </td>
              {showMetaCols && (
                <td
                  colSpan={2}
                  className="border-r border-gray-200 bg-brand-50 px-2 py-2.5 text-center text-xs font-extrabold text-error-600 dark:border-gray-700 dark:bg-gray-800 dark:text-error-400"
                >
                  NS ({formatVnNumber(wsCap)}/ng)
                </td>
              )}
              {dateColumns.map((col) => {
                const stat = dailyTotals[col.iso];
                const total = stat?.projectedWsTotal ?? 0;
                const over = Boolean(stat?.overCap);
                return (
                  <td
                    key={`ns-${col.iso}`}
                    title={
                      over
                        ? `Ngày ${col.iso}: Tổng tải ${formatVnNumber(total)} vượt công suất ${formatVnNumber(wsCap)}`
                        : `Ngày ${col.iso}: Tổng tải ${formatVnNumber(total)} / ${formatVnNumber(wsCap)}`
                    }
                    className={`border-r border-gray-200 py-2.5 text-center text-xs font-extrabold tabular-nums dark:border-gray-700 ${
                      over
                        ? "bg-orange-100 text-orange-800 dark:bg-orange-500/25 dark:text-orange-300"
                        : col.sunday
                          ? "bg-gray-100/90 text-gray-500 dark:bg-gray-800/90 dark:text-gray-400"
                          : total > 0
                            ? "bg-brand-50 text-gray-900 dark:bg-gray-800 dark:text-white"
                            : "bg-brand-50 text-gray-400 dark:bg-gray-800 dark:text-gray-600"
                    }`}
                  >
                    {total > 0 ? formatVnNumber(total) : "0"}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Popover phân bổ nhanh theo khoảng ngày riêng cho 1 dòng */}
      {rowPopover &&
        onDistributeRow &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setRowPopover(null)}
              aria-hidden="true"
            />
            <div
              style={{ top: rowPopover.top, left: rowPopover.left }}
              className="shadow-theme-lg fixed z-50 w-72 space-y-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900"
            >
              <div className="text-xs font-bold text-gray-900 dark:text-white">
                Phân bổ riêng · {drafts[rowPopover.rowIdx]?.productCode}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-gray-500">Từ ngày</label>
                  <input
                    type="date"
                    value={rowPopover.startDate}
                    onChange={(e) =>
                      setRowPopover((p) => (p ? { ...p, startDate: e.target.value } : null))
                    }
                    className="h-8 w-full rounded-lg border border-gray-200 px-2 text-xs outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-gray-500">Đến ngày</label>
                  <input
                    type="date"
                    value={rowPopover.endDate}
                    min={rowPopover.startDate}
                    onChange={(e) =>
                      setRowPopover((p) => (p ? { ...p, endDate: e.target.value } : null))
                    }
                    className="h-8 w-full rounded-lg border border-gray-200 px-2 text-xs outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-gray-500">
                  Mức SP/ngày (để trống = chia đều)
                </label>
                <input
                  type="number"
                  min={1}
                  placeholder="Tự chia đều..."
                  value={rowPopover.dailyTarget}
                  onChange={(e) =>
                    setRowPopover((p) => (p ? { ...p, dailyTarget: e.target.value } : null))
                  }
                  className="h-8 w-full rounded-lg border border-gray-200 px-2.5 text-xs font-semibold outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-1.5 pt-1">
                <Button variant="ghost" size="xs" onClick={() => setRowPopover(null)}>
                  Đóng
                </Button>
                <Button
                  size="xs"
                  onClick={() => {
                    const target = Number(rowPopover.dailyTarget);
                    onDistributeRow(rowPopover.rowIdx, {
                      startDate: rowPopover.startDate,
                      endDate: rowPopover.endDate,
                      dailyTarget:
                        Number.isFinite(target) && target > 0 ? Math.floor(target) : undefined,
                    });
                    setRowPopover(null);
                  }}
                >
                  Phân bổ &amp; nối ngày
                </Button>
              </div>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}
