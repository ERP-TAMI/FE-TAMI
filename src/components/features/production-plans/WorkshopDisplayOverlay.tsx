import { useEffect, useMemo, useRef, useState } from "react";
import { Calculator, LayoutGrid, Pause, Play, Table2, X } from "lucide-react";
import {
  formatVnNumber,
  getFeasibilityBadgeConfig,
  getHealthBadgeClass,
} from "@/lib/productionPlanCalc";
import type {
  PlanPeriodDescriptor,
  PlanViewMode,
  ProductionPlanCapabilities,
  ProductionPlanView,
  ScopedWorkshopItem,
  WorkshopDailyLoadMap,
} from "@/types/productionPlan";
import type { SseConnectionState } from "@/hooks/useProductionPlanEvents";
import { PlanTimelineTable } from "./PlanTimelineTable";

type WorkshopDisplayOverlayProps = {
  open: boolean;
  selectedWorkshopId: string | null;
  workshops: ScopedWorkshopItem[];
  plans: ProductionPlanView[];
  periods: PlanPeriodDescriptor[];
  viewMode?: PlanViewMode;
  anchorYear: number;
  anchorMonth: number;
  todayVN: string;
  yesterdayVN: string;
  capabilities: ProductionPlanCapabilities;
  workshopDailyLoad: WorkshopDailyLoadMap;
  sseStatus: SseConnectionState;
  onChangeWorkshop: (workshopId: string) => void;
  onSavePlannedDay: (plan: ProductionPlanView, planDate: string, value: number) => void;
  onUnlockDay: (plan: ProductionPlanView, planDate: string) => void;
  onSaveActualDay: (plan: ProductionPlanView, planDate: string, value: number) => void;
  onOpenCalculator: (plan: ProductionPlanView) => void;
  onOpenDynamicAdjust: (plan: ProductionPlanView) => void;
  onOpenTransfer: (plan: ProductionPlanView) => void;
  onOpenHistory: (plan: ProductionPlanView) => void;
  onEditPlan: (plan: ProductionPlanView) => void;
  onDeletePlan: (plan: ProductionPlanView) => void;
  onClose: () => void;
};

export function WorkshopDisplayOverlay({
  open,
  selectedWorkshopId,
  workshops,
  plans,
  periods,
  viewMode = "1m",
  anchorYear,
  anchorMonth,
  todayVN,
  yesterdayVN,
  capabilities,
  workshopDailyLoad,
  sseStatus,
  onChangeWorkshop,
  onSavePlannedDay,
  onUnlockDay,
  onSaveActualDay,
  onOpenCalculator,
  onOpenDynamicAdjust,
  onOpenTransfer,
  onOpenHistory,
  onEditPlan,
  onDeletePlan,
  onClose,
}: WorkshopDisplayOverlayProps) {
  const [tvLayout, setTvLayout] = useState<"table" | "cards">("table");
  const [clockText, setClockText] = useState("");
  const [autoScroll, setAutoScroll] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Bật Browser Fullscreen API trên documentElement khi mở chế độ TV
  useEffect(() => {
    if (!open) return;
    const el = document.documentElement;
    if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {
        /* Bỏ qua nếu trình duyệt chặn fullscreen tự động */
      });
    }
    return () => {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const tick = () => {
      setClockText(
        new Intl.DateTimeFormat("vi-VN", {
          timeZone: "Asia/Ho_Chi_Minh",
          weekday: "long",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }).format(new Date()),
      );
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !autoScroll || tvLayout !== "cards") return;
    const id = window.setInterval(() => {
      const el = scrollRef.current;
      if (!el) return;
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 4) {
        el.scrollTop = 0;
      } else {
        el.scrollTop += 1;
      }
    }, 40);
    return () => window.clearInterval(id);
  }, [open, autoScroll, tvLayout]);

  const activeWorkshopId = selectedWorkshopId ?? workshops[0]?.id ?? "";
  const activeWorkshop = workshops.find((w) => w.id === activeWorkshopId);

  const workshopPlans = useMemo(
    () => plans.filter((p) => p.workshopId === activeWorkshopId),
    [plans, activeWorkshopId],
  );

  const todayStats = useMemo(() => {
    let planned = 0;
    let actual = 0;
    for (const p of workshopPlans) {
      const d = p.days.find((day) => day.planDate === todayVN);
      if (d) {
        planned += d.plannedQuantity;
        actual += d.actualQuantity;
      }
    }
    const rate = planned > 0 ? Math.round((actual / planned) * 1000) / 10 : null;
    const health =
      planned <= 0
        ? actual > 0
          ? "green"
          : "neutral"
        : rate !== null && rate >= 100
          ? "green"
          : "red";
    return { planned, actual, rate, health } as const;
  }, [workshopPlans, todayVN]);

  if (!open) return null;

  const isDarkWallboard = tvLayout === "cards";

  return (
    <div
      className={`fixed inset-0 z-[80] flex flex-col overflow-hidden ${
        isDarkWallboard ? "bg-gray-950 text-white" : "bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-white"
      }`}
    >
      {/* Header TV */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3 ${
          isDarkWallboard
            ? "border-gray-800 bg-gray-950"
            : "border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activeWorkshopId}
            onChange={(e) => onChangeWorkshop(e.target.value)}
            className={`rounded-xl border px-3.5 py-2 text-base font-bold ${
              isDarkWallboard
                ? "border-gray-700 bg-gray-900 text-white"
                : "border-gray-200 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            }`}
          >
            {workshops.map((w) => (
              <option key={w.id} value={w.id}>
                {w.workshopCode} — {w.name}
              </option>
            ))}
          </select>

          <div
            className={`inline-flex rounded-xl border p-0.5 text-xs font-semibold ${
              isDarkWallboard
                ? "border-gray-700 bg-gray-900"
                : "border-gray-200 bg-gray-100 dark:border-gray-700 dark:bg-gray-800"
            }`}
          >
            <button
              type="button"
              onClick={() => setTvLayout("table")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 transition ${
                tvLayout === "table"
                  ? "bg-brand-600 text-white"
                  : isDarkWallboard
                    ? "text-gray-300"
                    : "text-gray-600 dark:text-gray-300"
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Bảng xưởng (cỡ lớn)
            </button>
            <button
              type="button"
              onClick={() => setTvLayout("cards")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 transition ${
                tvLayout === "cards"
                  ? "bg-brand-600 text-white"
                  : isDarkWallboard
                    ? "text-gray-300"
                    : "text-gray-600 dark:text-gray-300"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Bảng thẻ TV
            </button>
          </div>

          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${
              isDarkWallboard
                ? "border-gray-800 bg-gray-900 text-gray-300"
                : "border-gray-200 bg-gray-50 text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                sseStatus === "connected" ? "bg-success-500" : "bg-warning-500 animate-pulse"
              }`}
            />
            {sseStatus === "connected" ? "Trực tiếp" : "Đang kết nối lại..."}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="hidden text-xs font-medium opacity-80 lg:inline">{clockText}</span>

          {workshopPlans.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenCalculator(workshopPlans[0])}
              title="Mở Máy tính kịch bản (Ctrl+M)"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100 dark:border-brand-500/30 dark:bg-brand-500/20 dark:text-brand-300"
            >
              <Calculator className="h-4 w-4" />
              Máy tính
            </button>
          )}

          {isDarkWallboard && (
            <button
              type="button"
              onClick={() => setAutoScroll((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800"
            >
              {autoScroll ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {autoScroll ? "Dừng cuộn" : "Tự cuộn"}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              isDarkWallboard
                ? "bg-gray-800 text-white hover:bg-gray-700"
                : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
            }`}
          >
            <X className="h-4 w-4" />
            Thoát (ESC)
          </button>
        </div>
      </div>

      {/* Nội dung TV */}
      {tvLayout === "table" ? (
        <div className="flex-1 overflow-auto p-4">
          <PlanTimelineTable
            items={workshopPlans}
            periods={periods}
            viewMode={viewMode}
            anchorYear={anchorYear}
            anchorMonth={anchorMonth}
            todayVN={todayVN}
            yesterdayVN={yesterdayVN}
            capabilities={capabilities}
            workshopDailyLoad={workshopDailyLoad}
            tvMode
            onSavePlannedDay={onSavePlannedDay}
            onUnlockDay={onUnlockDay}
            onSaveActualDay={onSaveActualDay}
            onEditPlan={onEditPlan}
            onDeletePlan={onDeletePlan}
            onOpenDynamicAdjust={onOpenDynamicAdjust}
            onOpenCalculator={onOpenCalculator}
            onOpenTransfer={onOpenTransfer}
            onOpenHistory={onOpenHistory}
            onOpenTvForWorkshop={onChangeWorkshop}
          />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 px-6 py-5 sm:grid-cols-3">
            <div className="rounded-2xl border border-gray-800 bg-gray-900 p-5">
              <p className="text-sm text-gray-400">Kế hoạch hôm nay ({todayVN})</p>
              <p className="mt-2 text-4xl font-bold text-white">
                {formatVnNumber(todayStats.planned)}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Công suất {formatVnNumber(activeWorkshop?.dailyCapacity ?? 0)} sp/ngày
              </p>
            </div>

            <div className="rounded-2xl border border-gray-800 bg-gray-900 p-5">
              <p className="text-sm text-gray-400">Thực tế hôm nay</p>
              <p className="mt-2 text-4xl font-bold text-success-400">
                {formatVnNumber(todayStats.actual)}
              </p>
            </div>

            <div className="rounded-2xl border border-gray-800 bg-gray-900 p-5">
              <p className="text-sm text-gray-400">Hoàn thành hôm nay</p>
              <div className="mt-2 flex items-center gap-3">
                <p className="text-4xl font-bold text-white">
                  {todayStats.rate !== null ? `${todayStats.rate}%` : "—"}
                </p>
                <span
                  className={`rounded-md border px-3 py-1 text-xs font-semibold ${getHealthBadgeClass(todayStats.health)}`}
                >
                  {todayStats.health === "green"
                    ? "Đạt / Vượt"
                    : todayStats.health === "red"
                      ? "Chưa đạt"
                      : "Chưa chạy"}
                </span>
              </div>
            </div>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-6 pb-8">
            {workshopPlans.length === 0 ? (
              <div className="rounded-2xl border border-gray-800 bg-gray-900 p-12 text-center text-gray-400">
                Xưởng chưa có kế hoạch trong kỳ này.
              </div>
            ) : (
              workshopPlans.map((plan) => {
                const todayDay = plan.days.find((d) => d.planDate === todayVN);
                const pct = Math.min(100, plan.metrics.completionRateVsInitialPlan ?? 0);
                const feas = getFeasibilityBadgeConfig(plan.metrics.feasibility.status);
                const barColor =
                  plan.metrics.paceHealth === "green"
                    ? "bg-success-500"
                    : plan.metrics.paceHealth === "red" || plan.metrics.paceHealth === "yellow"
                      ? "bg-error-500"
                      : "bg-brand-500";

                return (
                  <div key={plan.id} className="rounded-2xl border border-gray-800 bg-gray-900 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="font-mono text-sm text-brand-400">{plan.poCode}</span>
                        <h3 className="text-xl font-bold text-white">
                          {plan.productCode} — {plan.productName}
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="rounded-xl border border-gray-800 bg-gray-950 px-4 py-2 text-center">
                          <span className="block text-[11px] text-gray-400">Hôm nay</span>
                          <span className="text-lg font-bold text-white">
                            {formatVnNumber(todayDay?.actualQuantity ?? 0)} /{" "}
                            {formatVnNumber(todayDay?.plannedQuantity ?? 0)}
                          </span>
                        </div>
                        <span
                          className={`rounded-full border px-3 py-1 text-xs font-semibold ${getHealthBadgeClass(plan.metrics.paceHealth)}`}
                        >
                          {plan.metrics.paceRateToDate ?? 0}%
                        </span>
                        <span
                          className={`rounded-full border px-3 py-1 text-xs font-semibold ${feas.className}`}
                        >
                          {feas.label}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4">
                      <div className="mb-1 flex justify-between text-xs text-gray-400">
                        <span>
                          {formatVnNumber(plan.totalActualQuantity)} /{" "}
                          {formatVnNumber(plan.plannedQuantity)} sp
                        </span>
                        <span className="font-semibold text-white">
                          {plan.metrics.completionRateVsInitialPlan ?? 0}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-gray-800">
                        <div
                          className={`h-full rounded-full transition-all ${barColor}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}
