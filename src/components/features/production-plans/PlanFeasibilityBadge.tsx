import { useState } from "react";
import { ArrowRightLeft, Sliders } from "lucide-react";
import { formatShortDate, formatVnNumber } from "@/lib/productionPlanCalc";
import type { FeasibilityStatus, ProductionPlanView } from "@/types/productionPlan";

type PlanFeasibilityBadgeProps = {
  plan: ProductionPlanView;
  canManage: boolean;
  onOpenDynamicAdjust: (plan: ProductionPlanView) => void;
  onOpenTransfer: (plan: ProductionPlanView) => void;
};

const COMPACT_META: Record<
  FeasibilityStatus,
  { label: string; dot: string; text: string; pill: string }
> = {
  completed: {
    label: "Đã xong",
    dot: "bg-success-500",
    text: "text-success-700 dark:text-success-400",
    pill: "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400",
  },
  on_track: {
    label: "Kịp",
    dot: "bg-success-500",
    text: "text-success-700 dark:text-success-400",
    pill: "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400",
  },
  at_risk: {
    label: "Xấp xỉ",
    dot: "bg-warning-500",
    text: "text-warning-700 dark:text-warning-400",
    pill: "bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-400",
  },
  off_track: {
    label: "Không kịp",
    dot: "bg-error-500",
    text: "text-error-700 dark:text-error-400",
    pill: "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-400",
  },
  not_started: {
    label: "Chưa chạy",
    dot: "bg-gray-400",
    text: "text-gray-500 dark:text-gray-400",
    pill: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
  },
};

export function PlanFeasibilityBadge({
  plan,
  canManage,
  onOpenDynamicAdjust,
  onOpenTransfer,
}: PlanFeasibilityBadgeProps) {
  const [open, setOpen] = useState(false);
  const { feasibility } = plan.metrics;
  const meta = COMPACT_META[feasibility.status];

  const subText =
    feasibility.delayWorkingDays > 0
      ? `Trễ ${feasibility.delayWorkingDays} ngày`
      : feasibility.projectedCompletionRate !== null
        ? `${feasibility.projectedCompletionRate}%`
        : "—";

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex cursor-pointer flex-col items-start rounded-lg px-1.5 py-1 text-left transition hover:bg-gray-100 dark:hover:bg-gray-800"
        title={feasibility.summaryText}
      >
        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${meta.text}`}>
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`} />
          {meta.label}
        </span>
        <span className="pl-3 text-[11px] whitespace-nowrap text-gray-500 dark:text-gray-400">{subText}</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} aria-hidden="true" />
          <div className="shadow-theme-lg absolute top-full left-0 z-40 mt-1.5 w-80 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
            <div className="flex items-center justify-between gap-2">
              <span className="text-theme-xs font-semibold text-gray-900 dark:text-white">
                Dự báo hoàn thành
              </span>
              <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${meta.pill}`}>
                {meta.label}
              </span>
            </div>

            <p className="mt-2 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
              {feasibility.summaryText}
            </p>

            <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-lg bg-gray-50 p-3 text-xs tabular-nums dark:bg-gray-800/70">
              <div>
                <span className="text-[11px] text-gray-500 dark:text-gray-400">Còn lại</span>
                <p className="font-semibold text-gray-900 dark:text-white">
                  {formatVnNumber(feasibility.remainingToInitialPlan)} sp
                </p>
              </div>
              <div>
                <span className="text-[11px] text-gray-500 dark:text-gray-400">Ngày còn lại</span>
                <p className="font-semibold text-gray-900 dark:text-white">
                  {feasibility.remainingWorkingDays} ngày
                </p>
              </div>
              <div>
                <span className="text-[11px] text-gray-500 dark:text-gray-400">TB thực tế</span>
                <p className="font-semibold text-gray-900 dark:text-white">
                  {feasibility.avgDailyActual !== null
                    ? `${formatVnNumber(feasibility.avgDailyActual)}/ngày`
                    : "—"}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-gray-500 dark:text-gray-400">Cần chạy</span>
                <p
                  className={`font-semibold ${
                    feasibility.exceedsWorkshopCapacity
                      ? "text-error-600 dark:text-error-400"
                      : "text-gray-900 dark:text-white"
                  }`}
                >
                  {feasibility.requiredDailyRate !== null
                    ? `${formatVnNumber(feasibility.requiredDailyRate)}/ngày`
                    : "Quá hạn"}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-gray-500 dark:text-gray-400">Dự kiến đạt</span>
                <p className="font-semibold text-gray-900 dark:text-white">
                  {formatVnNumber(feasibility.projectedTotal)} / {formatVnNumber(plan.plannedQuantity)}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-gray-500 dark:text-gray-400">Dự kiến xong</span>
                <p className="font-semibold text-gray-900 dark:text-white">
                  {formatShortDate(feasibility.projectedFinishDate)}
                </p>
              </div>
            </div>

            {canManage && (
              <div className="mt-3 flex items-center gap-2 border-t border-gray-100 pt-3 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenDynamicAdjust(plan);
                  }}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand-50 px-2.5 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-100 dark:bg-brand-500/15 dark:text-brand-300"
                >
                  <Sliders className="h-3.5 w-3.5" />
                  Điều chỉnh
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenTransfer(plan);
                  }}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  Chuyển xưởng
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
