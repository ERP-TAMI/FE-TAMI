import { useEffect, useRef, useState } from "react";
import { ChevronDown, Eraser, Sparkles, Undo2 } from "lucide-react";
import { Button } from "@/components/shared";
import type { DistributionMode } from "@/types/productionPlan";

export type QuickRangePreset = "full_month" | "from_today" | "week" | "two_weeks";

type PlanQuickSpreadMenuProps = {
  capacityOverride: number;
  suggestedCapacity: number;
  includeSundays: boolean;
  lockPastDays: boolean;
  undoCount: number;
  hasMultipleDrafts: boolean;
  activeProductCode: string;
  onChangeCapacity: (cap: number) => void;
  onToggleIncludeSundays: () => void;
  onToggleLockPastDays: () => void;
  onApplySequential: () => void;
  onApplySpread: (mode: DistributionMode, applyToAll: boolean) => void;
  onApplyRangePreset: (preset: QuickRangePreset) => void;
  onUndo: () => void;
  onClearSchedule: () => void;
};

export function PlanQuickSpreadMenu({
  capacityOverride,
  suggestedCapacity,
  includeSundays,
  lockPastDays,
  undoCount,
  hasMultipleDrafts,
  activeProductCode,
  onChangeCapacity,
  onToggleIncludeSundays,
  onToggleLockPastDays,
  onApplySequential,
  onApplySpread,
  onApplyRangePreset,
  onUndo,
  onClearSchedule,
}: PlanQuickSpreadMenuProps) {
  const [open, setOpen] = useState(false);
  const [applyToAll, setApplyToAll] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <Sparkles className="h-3.5 w-3.5" />
        Rải nhanh
        <ChevronDown className="h-3.5 w-3.5" />
      </Button>

      {open && (
        <div className="shadow-theme-lg absolute top-full right-0 z-40 mt-1.5 w-72 rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-gray-700 dark:bg-gray-900">
          {/* Phạm vi áp dụng */}
          {hasMultipleDrafts && (
            <div className="mb-3 flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 text-[11px] font-semibold dark:border-gray-700 dark:bg-gray-800">
              <button
                type="button"
                onClick={() => setApplyToAll(false)}
                className={`flex-1 cursor-pointer truncate rounded-md px-2 py-1 transition ${
                  !applyToAll
                    ? "bg-white text-brand-700 shadow-2xs dark:bg-gray-900 dark:text-brand-400"
                    : "text-gray-500"
                }`}
              >
                SP {activeProductCode}
              </button>
              <button
                type="button"
                onClick={() => setApplyToAll(true)}
                className={`flex-1 cursor-pointer rounded-md px-2 py-1 transition ${
                  applyToAll
                    ? "bg-white text-brand-700 shadow-2xs dark:bg-gray-900 dark:text-brand-400"
                    : "text-gray-500"
                }`}
              >
                Tất cả SP
              </button>
            </div>
          )}

          {/* Nhóm 1: Cách rải */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-gray-400 uppercase">Cách rải số lượng</p>

            <button
              type="button"
              onClick={() => {
                onApplySequential();
                setOpen(false);
              }}
              className="flex w-full cursor-pointer flex-col rounded-lg border border-brand-200 bg-brand-50/70 px-2.5 py-2 text-left transition hover:bg-brand-100 dark:border-brand-500/30 dark:bg-brand-500/15"
            >
              <span className="text-xs font-bold text-brand-700 dark:text-brand-300">
                Rải nối tiếp theo thứ tự & công suất
              </span>
              <span className="text-[10px] text-brand-600/80 dark:text-brand-300/80">
                Tự trừ tải DB xưởng, không chồng tải giữa các SP
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onApplySpread("EVEN", applyToAll);
                setOpen(false);
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <span>Chia đều các ngày làm việc</span>
            </button>

            <div className="space-y-1 rounded-lg px-2.5 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-800">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onApplySpread("MAX_CAPACITY", applyToAll);
                    setOpen(false);
                  }}
                  className="flex-1 cursor-pointer text-left text-xs font-medium text-gray-700 dark:text-gray-200"
                >
                  Theo công suất / ngày
                </button>
                <input
                  type="number"
                  min={1}
                  aria-label="Công suất rải mỗi ngày"
                  value={capacityOverride}
                  onChange={(e) =>
                    onChangeCapacity(Math.max(1, Math.floor(Number(e.target.value) || 1)))
                  }
                  className="h-7 w-16 rounded-md border border-gray-200 bg-white px-1.5 text-center text-xs font-bold text-gray-800 outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                />
              </div>
              {suggestedCapacity > 0 && suggestedCapacity !== capacityOverride && (
                <button
                  type="button"
                  onClick={() => onChangeCapacity(suggestedCapacity)}
                  className="cursor-pointer text-[10px] font-semibold text-brand-600 hover:underline dark:text-brand-400"
                >
                  Gợi ý tối thiểu trong tháng: {suggestedCapacity.toLocaleString("vi-VN")} sp/ngày
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                onApplySpread("RAMP_UP", applyToAll);
                setOpen(false);
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <span>Khởi động tăng dần (50% → 75% → 100%)</span>
            </button>
          </div>

          <div className="my-2.5 border-t border-gray-100 dark:border-gray-800" />

          {/* Nhóm 2: Khoảng ngày nhanh */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-gray-400 uppercase">Khoảng ngày chạy</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ["full_month", "Cả tháng"],
                  ["from_today", "Từ hôm nay"],
                  ["week", "7 ngày"],
                  ["two_weeks", "14 ngày"],
                ] as const
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    onApplyRangePreset(preset);
                    setOpen(false);
                  }}
                  className="cursor-pointer rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:border-brand-300 hover:bg-brand-50/50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="my-2.5 border-t border-gray-100 dark:border-gray-800" />

          {/* Nhóm 3: Tùy chọn & Dọn lịch */}
          <div className="space-y-1">
            <label className="flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800">
              <span>Chạy tăng ca Chủ nhật</span>
              <input
                type="checkbox"
                checked={includeSundays}
                onChange={onToggleIncludeSundays}
                className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800">
              <span>Khóa ngày quá khứ &amp; đã có TT</span>
              <input
                type="checkbox"
                checked={lockPastDays}
                onChange={onToggleLockPastDays}
                className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
              />
            </label>

            <button
              type="button"
              disabled={undoCount === 0}
              onClick={() => {
                onUndo();
                setOpen(false);
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <Undo2 className="h-3.5 w-3.5 text-gray-400" />
              Hoàn tác ({undoCount}) · Ctrl+Z
            </button>

            <button
              type="button"
              onClick={() => {
                onClearSchedule();
                setOpen(false);
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-error-600 hover:bg-error-50 dark:text-error-400 dark:hover:bg-error-500/15"
            >
              <Eraser className="h-3.5 w-3.5" />
              Xóa toàn bộ lịch SP này
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
