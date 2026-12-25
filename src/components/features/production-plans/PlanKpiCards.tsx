import { formatVnNumber } from "@/lib/productionPlanCalc";
import type {
  FeasibilityStatus,
  HealthStatus,
  PlanViewMode,
  ProductionPlansSummaryView,
} from "@/types/productionPlan";

type PlanKpiCardsProps = {
  summary: ProductionPlansSummaryView;
  viewMode?: PlanViewMode;
  month?: number;
  activeHealth: "all" | "green" | "yellow" | "red";
  activeFeasibility: "all" | FeasibilityStatus;
  onSelectHealth: (status: "all" | "green" | "yellow" | "red") => void;
  onSelectFeasibility: (status: "all" | FeasibilityStatus) => void;
};

const paceToneText: Record<HealthStatus, string> = {
  green: "text-success-600 dark:text-success-400",
  yellow: "text-error-600 dark:text-error-400",
  red: "text-error-600 dark:text-error-400",
  in_progress: "text-brand-600 dark:text-brand-400",
  neutral: "text-gray-400 dark:text-gray-500",
};

const paceBarBg: Record<HealthStatus, string> = {
  green: "bg-success-500",
  yellow: "bg-error-500",
  red: "bg-error-500",
  in_progress: "bg-brand-500",
  neutral: "bg-gray-300 dark:bg-gray-700",
};

export function PlanKpiCards({
  summary,
  viewMode = "1m",
  month = 1,
  activeHealth,
  activeFeasibility,
  onSelectHealth,
  onSelectFeasibility,
}: PlanKpiCardsProps) {
  const quarterNum = Math.floor((month - 1) / 3) + 1;
  const periodTitle =
    viewMode === "12m"
      ? "Kế hoạch năm"
      : viewMode === "quarter"
        ? `Kế hoạch Quý ${quarterNum}`
        : viewMode === "3m"
          ? "Kế hoạch 3 tháng"
          : "Kế hoạch tháng";

  const completionPct =
    summary.overallPaceRate !== null
      ? Math.max(0, Math.min(100, Math.round(summary.overallPaceRate)))
      : summary.totalPlannedQuantity > 0
        ? Math.min(
            100,
            Math.round((summary.totalActualQuantity / summary.totalPlannedQuantity) * 100),
          )
        : 0;

  return (
    <div className="shadow-theme-xs grid grid-cols-1 divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200 bg-white sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0 dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900">
      {/* Ô 1: Kế hoạch kỳ */}
      <div className="flex flex-col justify-between px-4 py-3">
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
          {periodTitle}
        </span>
        <div className="mt-1.5 flex items-baseline justify-between gap-2">
          <span className="text-2xl leading-none font-bold tracking-tight text-gray-900 tabular-nums dark:text-white">
            {formatVnNumber(summary.totalPlannedQuantity)}
          </span>
          <span className="text-xs text-gray-500 tabular-nums dark:text-gray-400">
            {summary.uniqueProductCount} SP · {summary.planCount} bản ghi
          </span>
        </div>
      </div>

      {/* Ô 2: Sản lượng thực tế + thanh tiến độ siêu mảnh */}
      <div className="flex flex-col justify-between px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
            Sản lượng thực tế
          </span>
          <span
            className={`text-xs font-semibold tabular-nums ${paceToneText[summary.overallPaceHealth]}`}
          >
            {summary.overallPaceRate !== null ? `${Math.round(summary.overallPaceRate)}%` : "—"}
          </span>
        </div>
        <div className="mt-1.5">
          <span className="text-2xl leading-none font-bold tracking-tight text-gray-900 tabular-nums dark:text-white">
            {formatVnNumber(summary.totalActualQuantity)}
          </span>
          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
            <div
              className={`h-full rounded-full transition-all duration-200 ${paceBarBg[summary.overallPaceHealth]}`}
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Ô 3: Tiến độ theo kế hoạch (Đạt ≥ 100% | Chưa đạt < 100%) */}
      <div className="flex flex-col justify-between px-4 py-3">
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
          Tiến độ theo kế hoạch
        </span>
        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onSelectHealth(activeHealth === "green" ? "all" : "green")}
            title="Lọc dòng đạt / vượt plan (≥ 100%)"
            className={`flex cursor-pointer items-baseline gap-1.5 rounded-md px-2 py-0.5 text-left transition ${
              activeHealth === "green"
                ? "bg-success-50 ring-1 ring-success-300 dark:bg-success-500/15 dark:ring-success-500/40"
                : "hover:bg-gray-100 dark:hover:bg-gray-800"
            }`}
          >
            <span className="h-1.5 w-1.5 shrink-0 self-center rounded-full bg-success-500" />
            <span className="text-lg leading-none font-bold text-gray-900 tabular-nums dark:text-white">
              {summary.healthCounts.green}
            </span>
            <span className="text-[11px] text-gray-500 dark:text-gray-400">Đạt</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectHealth(activeHealth === "red" ? "all" : "red")}
            title="Lọc dòng dưới kế hoạch (< 100%)"
            className={`flex cursor-pointer items-baseline gap-1.5 rounded-md px-2 py-0.5 text-left transition ${
              activeHealth === "red"
                ? "bg-error-50 ring-1 ring-error-300 dark:bg-error-500/15 dark:ring-error-500/40"
                : "hover:bg-gray-100 dark:hover:bg-gray-800"
            }`}
          >
            <span className="h-1.5 w-1.5 shrink-0 self-center rounded-full bg-error-500" />
            <span
              className={`text-lg leading-none font-bold tabular-nums ${
                summary.healthCounts.red + summary.healthCounts.yellow > 0
                  ? "text-error-600 dark:text-error-400"
                  : "text-gray-900 dark:text-white"
              }`}
            >
              {summary.healthCounts.red + summary.healthCounts.yellow}
            </span>
            <span className="text-[11px] text-gray-500 dark:text-gray-400">Chưa đạt</span>
          </button>
        </div>
      </div>

      {/* Ô 4: Không kịp mục tiêu (trung tính, chỉ nhấn đỏ khi > 0) */}
      <button
        type="button"
        onClick={() =>
          onSelectFeasibility(activeFeasibility === "off_track" ? "all" : "off_track")
        }
        className={`flex cursor-pointer flex-col justify-between px-4 py-3 text-left transition ${
          activeFeasibility === "off_track"
            ? "bg-error-50/50 ring-1 ring-error-300 ring-inset dark:bg-error-500/10 dark:ring-error-500/40"
            : "hover:bg-gray-50/80 dark:hover:bg-gray-800/40"
        }`}
      >
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
          Không kịp mục tiêu
        </span>
        <div className="mt-1.5 flex items-baseline justify-between gap-2">
          <span
            className={`text-2xl leading-none font-bold tracking-tight tabular-nums ${
              summary.feasibilityCounts.off_track > 0
                ? "text-error-600 dark:text-error-400"
                : "text-gray-900 dark:text-white"
            }`}
          >
            {summary.feasibilityCounts.off_track}
          </span>
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {summary.feasibilityCounts.at_risk > 0
              ? `+${summary.feasibilityCounts.at_risk} xấp xỉ`
              : "dòng kế hoạch"}
          </span>
        </div>
      </button>
    </div>
  );
}
