import { memo, useState } from "react";
import { createPortal } from "react-dom";
import {
  formatShortDate,
  formatVnNumber,
  getHealthLabel,
  isSunday,
} from "@/lib/productionPlanCalc";
import type { HealthStatus, PlanDayView } from "@/types/productionPlan";

type PlanDayCellProps = {
  planDate: string;
  day?: PlanDayView;
  todayVN: string;
  yesterdayVN: string;
  isPastActualUnlockedForStaff?: boolean;
  isGrouped?: boolean;
  isPercentMode?: boolean;
  tvMode?: boolean;
  canEditPlanned: boolean;
  canEditActual: boolean;
  canEditFutureActual: boolean;
  onSavePlanned: (planDate: string, value: number) => void;
  onUnlockDay: (planDate: string) => void;
  onSaveActual: (planDate: string, value: number) => void;
};

// Ô thực tế dạng phẳng tinh gọn (không viền cứng gây rối "hộp trong hộp", chỉ nổi ring khi hover)
const actualSurfaceClass: Record<HealthStatus, string> = {
  green:
    "bg-success-50 text-success-700 hover:bg-success-100/80 hover:ring-1 hover:ring-success-300 dark:bg-success-500/15 dark:text-success-400 dark:hover:ring-success-500/40",
  yellow:
    "bg-error-50 text-error-700 hover:bg-error-100/80 hover:ring-1 hover:ring-error-300 dark:bg-error-500/15 dark:text-error-400 dark:hover:ring-error-500/40",
  red: "bg-error-50 text-error-700 hover:bg-error-100/80 hover:ring-1 hover:ring-error-300 dark:bg-error-500/15 dark:text-error-400 dark:hover:ring-error-500/40",
  in_progress:
    "bg-brand-50 text-brand-700 hover:bg-brand-100/80 hover:ring-1 hover:ring-brand-300 dark:bg-brand-500/15 dark:text-brand-300",
  neutral:
    "bg-gray-100 text-gray-700 hover:bg-brand-50 hover:text-brand-700 hover:ring-1 hover:ring-brand-300 dark:bg-gray-800 dark:text-gray-300",
};

const statusDotClass: Record<HealthStatus, string> = {
  green: "bg-success-500",
  yellow: "bg-error-500",
  red: "bg-error-500",
  in_progress: "bg-brand-500",
  neutral: "bg-gray-400",
};

const statusTextClass: Record<HealthStatus, string> = {
  green: "text-success-700 dark:text-success-400",
  yellow: "text-error-700 dark:text-error-400",
  red: "text-error-700 dark:text-error-400",
  in_progress: "text-brand-700 dark:text-brand-300",
  neutral: "text-gray-500 dark:text-gray-400",
};

export const PlanDayCell = memo(function PlanDayCell({
  planDate,
  day,
  todayVN,
  yesterdayVN,
  isPastActualUnlockedForStaff = false,
  isGrouped = false,
  isPercentMode = false,
  tvMode = false,
  canEditPlanned,
  canEditActual,
  canEditFutureActual,
  onSavePlanned,
  onUnlockDay,
  onSaveActual,
}: PlanDayCellProps) {
  const [editingLayer, setEditingLayer] = useState<"planned" | "actual" | null>(null);
  const [draft, setDraft] = useState("");
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number } | null>(null);

  const sunday = isSunday(planDate);
  const isToday = planDate === todayVN;
  const isFuture = Boolean(todayVN && planDate > todayVN);
  const isOlderThanYesterday = Boolean(yesterdayVN && planDate < yesterdayVN);

  // Quy tắc quyền chấm thực tế:
  // - SA / TPKH (canEditFutureActual=true): sửa mọi ngày bất kỳ
  // - NVKH: mặc định chỉ hôm nay & hôm qua; các ngày cũ hơn chỉ mở khi TPKH đã mở khóa chấm bù
  const actualAllowedHere =
    !isGrouped &&
    canEditActual &&
    (canEditFutureActual || (!isFuture && (!isOlderThanYesterday || isPastActualUnlockedForStaff)));

  const plannedAllowedHere = !isGrouped && canEditPlanned;

  const planned = day?.plannedQuantity ?? 0;
  const actual = day?.actualQuantity ?? 0;
  const isLocked = Boolean(day?.isManualOverride);
  const health = day?.health ?? "neutral";
  const rate = day?.rate ?? null;

  const startEdit = (layer: "planned" | "actual") => {
    if (layer === "planned" && !plannedAllowedHere) return;
    if (layer === "actual" && !actualAllowedHere) return;
    setPopoverPos(null);
    setEditingLayer(layer);
    const cur = layer === "planned" ? planned : actual;
    setDraft(cur > 0 ? String(cur) : "");
  };

  const commitEdit = () => {
    if (!editingLayer) return;
    const digits = draft.replace(/[^\d]/g, "");
    const safeVal = digits ? Math.max(0, parseInt(digits, 10)) : 0;
    const layer = editingLayer;
    setEditingLayer(null);
    if (layer === "planned" && safeVal !== planned) {
      onSavePlanned(planDate, safeVal);
    } else if (layer === "actual" && safeVal !== actual) {
      onSaveActual(planDate, safeVal);
    }
  };

  const showActualButton =
    actual > 0 || (!isFuture && planned > 0 && actualAllowedHere);

  const actualLabel =
    actual > 0
      ? isPercentMode && planned > 0 && rate !== null
        ? `${Math.round(rate)}%`
        : formatVnNumber(actual)
      : "Nhập";

  const diff = actual - planned;
  const cellWidthCls = tvMode ? "w-[78px] min-w-[78px]" : "w-[64px] min-w-[64px]";

  return (
    <td
      onMouseEnter={(e) => {
        if (editingLayer || (planned <= 0 && actual <= 0)) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const popH = 112;
        const openUp = rect.bottom + popH > window.innerHeight - 12;
        setPopoverPos({
          top: openUp
            ? Math.max(12, rect.top - popH - 6)
            : Math.min(window.innerHeight - popH - 12, rect.bottom + 6),
          left: Math.max(12, Math.min(window.innerWidth - 260, rect.left - 80)),
        });
      }}
      onMouseLeave={() => setPopoverPos(null)}
      className={`group/cell relative border-r border-b border-gray-100 px-1 py-1 text-center align-middle dark:border-gray-800 ${cellWidthCls} ${
        sunday
          ? "bg-gray-100/70 dark:bg-gray-800/50"
          : isToday
            ? "bg-brand-25/80 dark:bg-brand-500/10"
            : "bg-white dark:bg-gray-900"
      }`}
    >
      <div className={`flex flex-col ${tvMode ? "gap-1 py-1" : "gap-0.5 py-0.5"}`}>
        {/* Tầng 1: Kế hoạch ngày (KH) */}
        <div className={`relative flex items-center justify-center ${tvMode ? "h-6" : "h-5"}`}>
          {editingLayer === "planned" ? (
            <input
              autoFocus
              type="text"
              inputMode="numeric"
              aria-label={`Sửa kế hoạch ngày ${planDate}`}
              value={draft}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, ""))}
              onBlur={commitEdit}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitEdit();
                }
                if (e.key === "Escape") setEditingLayer(null);
              }}
              className="h-full w-full rounded-md bg-brand-50 px-0.5 text-center text-[13px] font-bold text-brand-800 ring-1 ring-brand-500 outline-none dark:bg-brand-500/20 dark:text-brand-200"
            />
          ) : (
            <button
              type="button"
              disabled={!plannedAllowedHere}
              onClick={() => startEdit("planned")}
              title={
                plannedAllowedHere
                  ? isLocked
                    ? `Kế hoạch ngày ${planDate}: ${planned} (đã khóa tay · bấm để sửa)`
                    : `Kế hoạch ngày ${planDate}: ${planned} (bấm để sửa)`
                  : planned > 0
                    ? `Kế hoạch ngày ${planDate}: ${planned}`
                    : undefined
              }
              className={`h-full w-full truncate leading-none tabular-nums ${
                tvMode ? "text-base" : "text-[13px]"
              } ${
                planned > 0 && actual > 0
                  ? "text-xs text-gray-400 line-through dark:text-gray-500"
                  : planned > 0
                    ? "font-medium text-gray-800 dark:text-gray-200"
                    : "text-transparent"
              } ${plannedAllowedHere ? "cursor-pointer hover:text-brand-600" : "cursor-default"}`}
            >
              {planned > 0 ? planned : "·"}
            </button>
          )}
          {isLocked && planned > 0 && editingLayer !== "planned" && (
            <button
              type="button"
              disabled={!plannedAllowedHere}
              onClick={(e) => {
                e.stopPropagation();
                if (plannedAllowedHere) onUnlockDay(planDate);
              }}
              title={
                plannedAllowedHere
                  ? "Ngày đã khóa tay (bấm để mở khóa)"
                  : "Ngày đã khóa tay"
              }
              aria-label={`Mở khóa ngày ${planDate}`}
              className={`absolute top-0 right-0 flex h-3 w-3 items-center justify-center rounded-full text-[8px] leading-none text-amber-600 dark:text-amber-400 ${
                plannedAllowedHere ? "cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-500/20" : "cursor-default"
              }`}
            >
              🔒
            </button>
          )}
        </div>

        {/* Tầng 2: Thực tế sản xuất (TT) hoặc nút "Nhập" tinh giản */}
        <div className={`flex items-center justify-center ${tvMode ? "h-9" : "h-7"}`}>
          {editingLayer === "actual" ? (
            <input
              autoFocus
              type="text"
              inputMode="numeric"
              aria-label={`Nhập thực tế ngày ${planDate}`}
              value={draft}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, ""))}
              onBlur={commitEdit}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitEdit();
                }
                if (e.key === "Escape") setEditingLayer(null);
              }}
              className={`h-full w-full rounded-md bg-white px-0.5 text-center font-bold text-gray-900 ring-2 ring-brand-500 outline-none dark:bg-gray-900 dark:text-white ${
                tvMode ? "text-base" : "text-[13px]"
              }`}
            />
          ) : showActualButton ? (
            <button
              type="button"
              disabled={!actualAllowedHere}
              onClick={() => startEdit("actual")}
              title={
                !actualAllowedHere && isOlderThanYesterday && !canEditFutureActual
                  ? "NVKH chỉ được nhập thực tế hôm nay & hôm qua (cần TPKH mở khóa chấm bù)"
                  : undefined
              }
              className={`flex h-full w-full items-center justify-center rounded-md font-bold tabular-nums transition ${
                tvMode ? "text-sm" : "text-[13px]"
              } ${
                actual > 0
                  ? actualSurfaceClass[health]
                  : "text-[11px] font-medium text-gray-300 hover:bg-brand-50 hover:text-brand-600 dark:text-gray-600 dark:hover:bg-brand-500/15 dark:hover:text-brand-300"
              } ${actualAllowedHere ? "cursor-pointer" : "cursor-default"}`}
            >
              {actual > 0 ? (
                actualLabel
              ) : (
                <>
                  <span className="group-hover/cell:hidden">—</span>
                  <span className="hidden group-hover/cell:inline">Nhập</span>
                </>
              )}
            </button>
          ) : (
            <span className="text-[11px] text-transparent">·</span>
          )}
        </div>
      </div>

      {/* Portal Hover Popover chuẩn ERP: nền trung tính, chấm trạng thái, 3 cột thẳng hàng */}
      {popoverPos &&
        (actual > 0 || planned > 0) &&
        createPortal(
          <div
            style={{ top: popoverPos.top, left: popoverPos.left }}
            className="shadow-theme-lg pointer-events-none fixed z-[120] w-60 overflow-hidden rounded-lg border border-gray-200 bg-white text-left dark:border-gray-700 dark:bg-gray-900"
          >
            <div className="flex items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-3 py-2 text-xs dark:border-gray-800 dark:bg-gray-800/80">
              <span className="font-semibold text-gray-900 tabular-nums dark:text-white">
                {formatShortDate(planDate)}
              </span>
              <span className={`inline-flex items-center gap-1.5 truncate font-semibold ${statusTextClass[health]}`}>
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDotClass[health]}`} />
                {actual > 0
                  ? `${rate !== null ? `${Math.round(rate)}% · ` : ""}${getHealthLabel(health, rate)}`
                  : "Chưa chấm TT"}
              </span>
            </div>

            <div className="grid grid-cols-3 divide-x divide-gray-100 px-1 py-2.5 text-center tabular-nums dark:divide-gray-800">
              <div className="px-1.5">
                <div className="text-[11px] text-gray-500 dark:text-gray-400">Kế hoạch</div>
                <div className="mt-0.5 text-xs font-bold text-gray-900 dark:text-white">
                  {formatVnNumber(planned)}
                </div>
              </div>
              <div className="px-1.5">
                <div className="text-[11px] text-gray-500 dark:text-gray-400">Thực tế</div>
                <div className="mt-0.5 text-xs font-bold text-brand-600 dark:text-brand-400">
                  {formatVnNumber(actual)}
                </div>
              </div>
              <div className="px-1.5">
                <div className="text-[11px] text-gray-500 dark:text-gray-400">Chênh lệch</div>
                <div
                  className={`mt-0.5 text-xs font-bold ${
                    actual <= 0
                      ? "text-gray-400"
                      : diff > 0
                        ? "text-success-600 dark:text-success-400"
                        : diff < 0
                          ? "text-error-600 dark:text-error-400"
                          : "text-gray-700 dark:text-gray-200"
                  }`}
                >
                  {actual <= 0 ? "—" : diff > 0 ? `+${formatVnNumber(diff)}` : formatVnNumber(diff)}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </td>
  );
});
