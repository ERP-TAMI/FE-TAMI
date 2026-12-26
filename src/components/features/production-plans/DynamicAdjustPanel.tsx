import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import { Button, Modal } from "@/components/shared";
import {
  addDaysIso,
  cascadeWorkshopPlansSequential,
  formatShortDate,
  formatVnNumber,
  type WorkshopCascadePlanUpdate,
} from "@/lib/productionPlanCalc";
import type {
  ForecastScenarioInput,
  ForecastScenarioResult,
  ProductionPlanView,
  RedistributePlanInput,
  RedistributePlanResponse,
} from "@/types/productionPlan";

export type DynamicAdjustTriggerContext = {
  planDate: string;
  plannedQty: number;
  actualQty: number;
};

type DynamicAdjustPanelProps = {
  plan: ProductionPlanView | null;
  workshopPlans?: ProductionPlanView[];
  todayVN?: string;
  prefilledDailyTarget?: number | null;
  triggerContext?: DynamicAdjustTriggerContext | null;
  isBusy: boolean;
  onClose: () => void;
  onRunForecast?: (
    planId: string,
    scenarios: ForecastScenarioInput[],
  ) => Promise<{ results: ForecastScenarioResult[] }>;
  onRecalculate: (
    planId: string,
    opts: { rowVersion?: number; overrideLockedDays: boolean },
  ) => Promise<void>;
  onRedistribute: (
    planId: string,
    input: RedistributePlanInput,
  ) => Promise<RedistributePlanResponse>;
  onCascadeWorkshop?: (updates: WorkshopCascadePlanUpdate[]) => Promise<void>;
};

export function DynamicAdjustPanel(props: DynamicAdjustPanelProps) {
  if (!props.plan) return null;
  return (
    <DynamicAdjustForm
      key={`${props.plan.id}::${props.prefilledDailyTarget ?? ""}`}
      {...props}
      plan={props.plan}
    />
  );
}

type DynamicAdjustFormProps = Omit<DynamicAdjustPanelProps, "plan"> & {
  plan: ProductionPlanView;
};

function computeSuggestedDailyTarget(
  plan: ProductionPlanView,
  prefilledDailyTarget?: number | null,
): number {
  const { feasibility } = plan.metrics;
  const avg =
    feasibility.avgDailyActual !== null && feasibility.avgDailyActual > 0
      ? Math.round(feasibility.avgDailyActual)
      : null;
  const req =
    feasibility.requiredDailyRate !== null && feasibility.requiredDailyRate > 0
      ? feasibility.requiredDailyRate
      : null;
  const wsCap = plan.workshopDailyCapacity > 0 ? plan.workshopDailyCapacity : 50;
  const suggested =
    prefilledDailyTarget ??
    (avg !== null && (req === null || avg >= req) ? avg : (req ?? wsCap));
  return Math.max(1, Math.round(suggested));
}

function DynamicAdjustForm({
  plan,
  workshopPlans = [],
  todayVN = "",
  prefilledDailyTarget,
  triggerContext,
  isBusy,
  onClose,
  onRunForecast,
  onRecalculate,
  onRedistribute,
  onCascadeWorkshop,
}: DynamicAdjustFormProps) {
  void triggerContext;
  void onRecalculate;

  // Các mã khác đang chạy nối tiếp trong cùng xưởng & cùng tháng
  const orderedWorkshopChain = useMemo(() => {
    const others = workshopPlans
      .filter(
        (p) =>
          p.id !== plan.id &&
          p.workshopId === plan.workshopId &&
          p.planYear === plan.planYear &&
          p.planMonth === plan.planMonth &&
          p.plannedQuantity - p.totalActualQuantity > 0,
      )
      .sort((a, b) => {
        const aFirst = a.days.find((d) => d.plannedQuantity > 0)?.planDate ?? a.startDate ?? "9999";
        const bFirst = b.days.find((d) => d.plannedQuantity > 0)?.planDate ?? b.startDate ?? "9999";
        return aFirst.localeCompare(bFirst);
      });
    return [plan, ...others];
  }, [plan, workshopPlans]);

  const siblingPlans = orderedWorkshopChain.slice(1);
  const hasSiblings = siblingPlans.length > 0 && Boolean(onCascadeWorkshop);

  const [dailyTarget, setDailyTarget] = useState(() =>
    computeSuggestedDailyTarget(plan, prefilledDailyTarget),
  );
  const [includeSundays, setIncludeSundays] = useState(false);
  const [overrideLockedDays, setOverrideLockedDays] = useState(false);
  const [cascadeSiblings, setCascadeSiblings] = useState(() => siblingPlans.length > 0);
  const [monthlyWarning, setMonthlyWarning] = useState<string | null>(null);
  const [livePreview, setLivePreview] = useState<ForecastScenarioResult | null>(null);

  const lockedFutureCount = useMemo(
    () =>
      plan.days.filter(
        (d) => d.isManualOverride && (!todayVN || d.planDate >= todayVN),
      ).length,
    [plan.days, todayVN],
  );

  const onRunForecastRef = useRef(onRunForecast);
  onRunForecastRef.current = onRunForecast;

  // Dự báo trực tiếp khi chỉ điều chỉnh riêng 1 mã
  useEffect(() => {
    if (!plan || !onRunForecastRef.current || dailyTarget <= 0 || (hasSiblings && cascadeSiblings)) {
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      void onRunForecastRef
        .current?.(plan.id, [
          {
            label: "Dự báo",
            mode: "BY_DAILY_RATE",
            dailyRate: dailyTarget,
            includeSundays,
          },
        ])
        .then((res) => {
          if (alive) setLivePreview(res.results[0] ?? null);
        })
        .catch(() => {
          if (alive) setLivePreview(null);
        });
    }, 220);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [plan, dailyTarget, includeSundays, hasSiblings, cascadeSiblings]);

  // Tính preview đẩy nối tiếp cả xưởng theo thời gian thực (0ms, thuần client)
  const cascadeCutoffDate = useMemo(() => {
    if (!plan || !todayVN) return todayVN;
    const todayEntry = plan.days.find((d) => d.planDate === todayVN);
    return (todayEntry?.actualQuantity ?? 0) > 0 ? todayVN : addDaysIso(todayVN, -1);
  }, [plan, todayVN]);

  const cascadePreview = useMemo(() => {
    if (!plan || !hasSiblings || !cascadeSiblings || !cascadeCutoffDate || dailyTarget <= 0) {
      return null;
    }
    return cascadeWorkshopPlansSequential({
      plans: orderedWorkshopChain,
      dailyTarget,
      cutoffDate: cascadeCutoffDate,
      includeSundays,
    });
  }, [plan, hasSiblings, cascadeSiblings, cascadeCutoffDate, dailyTarget, includeSundays, orderedWorkshopChain]);

  // Tóm tắt ngày kế tiếp khi đẩy nối tiếp cả xưởng
  const nextCascadeDay = cascadeCutoffDate ? addDaysIso(cascadeCutoffDate, 1) : null;
  const nextDaySummary = useMemo(() => {
    if (!cascadePreview || !nextCascadeDay) return null;
    const parts: string[] = [];
    let sum = 0;
    for (const u of cascadePreview) {
      const found = u.days.find((d) => d.planDate === nextCascadeDay && d.plannedQuantity > 0);
      if (found) {
        parts.push(`${u.plan.productCode} (${formatVnNumber(found.plannedQuantity)})`);
        sum += found.plannedQuantity;
      }
    }
    const lastFinish = cascadePreview
      .map((u) => u.projectedFinishDate)
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop();
    return { parts, sum, lastFinish };
  }, [cascadePreview, nextCascadeDay]);

  if (!plan) return null;

  const { feasibility } = plan.metrics;
  const remaining = feasibility.remainingToInitialPlan;
  const remDays = feasibility.remainingWorkingDays;
  const avgActual =
    feasibility.avgDailyActual !== null && feasibility.avgDailyActual > 0
      ? Math.round(feasibility.avgDailyActual)
      : null;
  const reqRate =
    feasibility.requiredDailyRate !== null && feasibility.requiredDailyRate > 0
      ? feasibility.requiredDailyRate
      : null;
  const wsCap = plan.workshopDailyCapacity;
  const boostBase = avgActual ?? (wsCap > 0 ? wsCap : dailyTarget);
  const boostTarget = boostBase + 10;

  const isUrgent = feasibility.status === "off_track";
  const isWarn = feasibility.status === "at_risk";

  const statusTone = isUrgent
    ? {
        bar: "border-l-[3px] border-l-error-500 border-gray-200 bg-gray-50 text-error-700 dark:border-gray-700 dark:border-l-error-400 dark:bg-gray-800/70 dark:text-error-300",
        label: "Nên điều chỉnh — nhịp hiện tại không kịp hạn",
        Icon: ShieldAlert,
      }
    : isWarn
      ? {
          bar: "border-l-[3px] border-l-warning-500 border-gray-200 bg-gray-50 text-warning-800 dark:border-gray-700 dark:border-l-warning-400 dark:bg-gray-800/70 dark:text-warning-300",
          label: "Nên cân đối nhẹ — tiến độ sát kế hoạch",
          Icon: AlertTriangle,
        }
      : {
          bar: "border-l-[3px] border-l-success-500 border-gray-200 bg-gray-50 text-success-700 dark:border-gray-700 dark:border-l-success-400 dark:bg-gray-800/70 dark:text-success-300",
          label: "Đang kịp tiến độ — có thể đẩy nối tiếp để xong sớm hơn",
          Icon: CheckCircle2,
        };

  const StatusIcon = statusTone.Icon;

  const handleApply = async () => {
    setMonthlyWarning(null);
    if (hasSiblings && cascadeSiblings && cascadePreview && onCascadeWorkshop) {
      await onCascadeWorkshop(cascadePreview);
      onClose();
      return;
    }

    const res = await onRedistribute(plan.id, {
      rowVersion: plan.rowVersion,
      dailyTarget,
      includeSundays,
      allowSpillover: true,
      overrideLockedDays,
      cleanupEmptySpilloverMonths: true,
    });
    if (res.monthlyWarning) {
      setMonthlyWarning(res.monthlyWarning.message);
    } else {
      onClose();
    }
  };

  return (
    <Modal
      open={Boolean(plan)}
      onClose={onClose}
      title={`Điều chỉnh · ${plan.productCode}`}
      subtitle={`${plan.workshopCode} — ${plan.workshopName} · T${String(plan.planMonth).padStart(2, "0")}/${plan.planYear}`}
      size="md"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={isBusy}>
            Giữ nguyên
          </Button>
          <Button size="sm" loading={isBusy} onClick={() => void handleApply()}>
            Áp dụng ({formatVnNumber(dailyTarget)} sp/ngày)
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* 1. Thanh kết luận 1 dòng tinh gọn */}
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${statusTone.bar}`}
        >
          <StatusIcon className="h-4 w-4 shrink-0" />
          <span>{statusTone.label}</span>
        </div>

        {/* 2. 3 chỉ số cốt lõi phẳng, sạch */}
        <div className="grid grid-cols-3 divide-x divide-gray-200 rounded-lg border border-gray-200 py-2.5 text-center tabular-nums dark:divide-gray-800 dark:border-gray-800">
          <div className="px-2">
            <div className="text-[11px] text-gray-500">Còn lại</div>
            <div className="mt-0.5 text-base font-bold text-gray-900 dark:text-white">
              {formatVnNumber(remaining)}
            </div>
            <div className="text-[11px] text-gray-400">{remDays} ngày</div>
          </div>
          <div className="px-2">
            <div className="text-[11px] text-gray-500">Thực tế TB</div>
            <div className="mt-0.5 text-base font-bold text-brand-600 dark:text-brand-400">
              {avgActual !== null ? formatVnNumber(avgActual) : "—"}
            </div>
            <div className="text-[11px] text-gray-400">sp/ngày</div>
          </div>
          <div className="px-2">
            <div className="text-[11px] text-gray-500">Công suất xưởng</div>
            <div className="mt-0.5 text-base font-bold text-gray-900 dark:text-white">
              {formatVnNumber(wsCap)}
            </div>
            <div className="text-[11px] text-gray-400">sp/ngày</div>
          </div>
        </div>

        {/* 3. Chọn nhanh tổng mục tiêu ngày + đẩy nối tiếp cả xưởng */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-gray-800 dark:text-gray-200">
              {hasSiblings && cascadeSiblings
                ? `Tổng mục tiêu xưởng ${plan.workshopCode} / ngày`
                : "Mức chạy mới cho các ngày còn lại"}
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-gray-600 dark:text-gray-300">
              <input
                type="checkbox"
                checked={includeSundays}
                onChange={(e) => setIncludeSundays(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-gray-300 text-brand-600"
              />
              Tính cả Chủ nhật
            </label>
          </div>

          {/* Các nút chọn nhanh 1 chạm */}
          <div className="grid grid-cols-2 gap-2">
            {avgActual !== null && (
              <button
                type="button"
                onClick={() => setDailyTarget(avgActual)}
                className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
                  dailyTarget === avgActual
                    ? "border-brand-500 bg-brand-50/70 font-semibold text-brand-700 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-200"
                    : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200"
                }`}
              >
                <span>Theo nhịp thực tế</span>
                <span className="font-bold tabular-nums">{formatVnNumber(avgActual)}/ng</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDailyTarget(boostTarget)}
              className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
                dailyTarget === boostTarget
                  ? "border-brand-500 bg-brand-50/70 font-semibold text-brand-700 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-200"
                  : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200"
              }`}
            >
              <span>Đẩy tăng +10 sp</span>
              <span className="font-bold tabular-nums">{formatVnNumber(boostTarget)}/ng</span>
            </button>
            {avgActual === null && reqRate !== null && (
              <button
                type="button"
                onClick={() => setDailyTarget(reqRate)}
                className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
                  dailyTarget === reqRate
                    ? "border-brand-500 bg-brand-50/70 font-semibold text-brand-700 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-200"
                    : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200"
                }`}
              >
                <span>Đủ kịp hạn</span>
                <span className="font-bold tabular-nums">{formatVnNumber(reqRate)}/ng</span>
              </button>
            )}
          </div>

          {/* Tùy chọn ghi đè ngày khóa tay khi có ngày khóa */}
          {lockedFutureCount > 0 && !(hasSiblings && cascadeSiblings) && (
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <input
                type="checkbox"
                checked={overrideLockedDays}
                onChange={(e) => setOverrideLockedDays(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-amber-300 text-brand-600"
              />
              <span>
                Ghi đè cả <strong>{lockedFutureCount} ngày đã khóa tay</strong> (mặc định giữ
                nguyên)
              </span>
            </label>
          )}

          {/* Tùy chọn đẩy nối tiếp mã sau trong xưởng */}
          {hasSiblings && (
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-medium text-gray-800 dark:border-gray-700 dark:bg-gray-800/60 dark:text-gray-200">
              <input
                type="checkbox"
                checked={cascadeSiblings}
                onChange={(e) => setCascadeSiblings(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-gray-300 text-brand-600"
              />
              <span>
                Đẩy nối tiếp {siblingPlans.length} mã sau trong xưởng (
                <strong>{siblingPlans.map((s) => s.productCode).join(", ")}</strong>)
              </span>
            </label>
          )}

          {/* Ô nhập số + kết quả dự kiến */}
          <div className="space-y-2 rounded-lg border border-gray-200/80 bg-gray-50 px-3 py-2.5 dark:border-gray-800 dark:bg-gray-800/60">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="inline-flex items-center overflow-hidden rounded-lg border border-gray-200 bg-white focus-within:border-brand-500 dark:border-gray-700 dark:bg-gray-900">
                <input
                  type="number"
                  min={1}
                  aria-label="Mức chạy mới mỗi ngày"
                  value={dailyTarget}
                  onChange={(e) =>
                    setDailyTarget(Math.max(1, Math.floor(Number(e.target.value) || 1)))
                  }
                  className="h-9 w-24 bg-transparent px-2.5 text-sm font-bold text-gray-900 outline-none dark:text-white"
                />
                <span className="border-l border-gray-200 bg-gray-50 px-2.5 py-2 text-xs font-medium text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
                  sp/ngày
                </span>
              </div>

              {hasSiblings && cascadeSiblings && nextDaySummary?.lastFinish ? (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-gray-600 dark:text-gray-300">
                    Xong cả chuỗi{" "}
                    <strong className="text-gray-900 tabular-nums dark:text-white">
                      {formatShortDate(nextDaySummary.lastFinish)}
                    </strong>
                  </span>
                </div>
              ) : (
                livePreview && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-gray-600 dark:text-gray-300">
                      Xong{" "}
                      <strong className="text-gray-900 tabular-nums dark:text-white">
                        {formatShortDate(livePreview.projectedFinishDate)}
                      </strong>
                    </span>
                    {livePreview.exceedsPoDeadline ? (
                      <span className="rounded-md bg-error-50 px-2 py-0.5 text-[11px] font-semibold text-error-700 dark:bg-error-500/20 dark:text-error-300">
                        Trễ ETD
                      </span>
                    ) : livePreview.exceedsPlanEndDate ? (
                      <span className="rounded-md bg-warning-50 px-2 py-0.5 text-[11px] font-semibold text-warning-700 dark:bg-warning-500/20 dark:text-warning-300">
                        Tràn tháng sau
                      </span>
                    ) : (
                      <span className="rounded-md bg-success-50 px-2 py-0.5 text-[11px] font-semibold text-success-700 dark:bg-success-500/20 dark:text-success-300">
                        Đúng hạn
                      </span>
                    )}
                  </div>
                )
              )}
            </div>

            {/* Hiện rõ phân bổ ngày kế tiếp khi đẩy nối tiếp cả xưởng */}
            {hasSiblings && cascadeSiblings && nextDaySummary && nextDaySummary.parts.length > 0 && nextCascadeDay && (
              <div className="border-t border-gray-200/70 pt-2 text-[11px] text-gray-600 dark:border-gray-700 dark:text-gray-300">
                Ngày <strong>{formatShortDate(nextCascadeDay)}</strong>:{" "}
                {nextDaySummary.parts.join(" + ")} ={" "}
                <strong className="text-brand-700 dark:text-brand-300">
                  {formatVnNumber(nextDaySummary.sum)} sp
                </strong>
              </div>
            )}
          </div>
        </div>

        {monthlyWarning && (
          <div className="rounded-xl border border-warning-200 bg-warning-50 px-3 py-2 text-xs text-warning-900 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-200">
            {monthlyWarning}
          </div>
        )}
      </div>
    </Modal>
  );
}
