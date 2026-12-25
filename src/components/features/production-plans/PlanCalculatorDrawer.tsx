import { useEffect, useRef, useState } from "react";
import { ArrowRightLeft, Columns2, Sliders } from "lucide-react";
import { Button, Modal } from "@/components/shared";
import {
  formatShortDate,
  formatVnNumber,
  getFeasibilityBadgeConfig,
} from "@/lib/productionPlanCalc";
import type {
  ForecastMode,
  ForecastScenarioInput,
  ForecastScenarioResult,
  ProductionPlanView,
} from "@/types/productionPlan";

type PlanCalculatorDrawerProps = {
  plan: ProductionPlanView | null;
  allPlans?: ProductionPlanView[];
  canManage: boolean;
  isLoading: boolean;
  onSelectPlan?: (plan: ProductionPlanView) => void;
  onClose: () => void;
  onRunForecast: (
    planId: string,
    scenarios: ForecastScenarioInput[],
  ) => Promise<{ results: ForecastScenarioResult[] }>;
  onApplyToDynamicAdjust: (plan: ProductionPlanView, dailyTarget: number) => void;
  onApplyDirectRedistribute?: (
    plan: ProductionPlanView,
    dailyTarget: number,
    includeSundays: boolean,
  ) => Promise<void>;
  onOpenTransferWorkshop?: (plan: ProductionPlanView) => void;
};

type ScenarioFormState = {
  label: string;
  mode: ForecastMode;
  dailyRate: number;
  targetEndDate: string;
  workerCount: number;
  outputPerWorkerPerDay: number;
  baseDailyRate: number;
  overtimeHoursPerDay: number;
  hourlyOutput: number;
  includeSundays: boolean;
};

const MODE_OPTIONS: Array<{ value: ForecastMode; label: string }> = [
  { value: "BY_DAILY_RATE", label: "Năng suất/ngày" },
  { value: "BY_AVERAGE_ACTUAL", label: "Nhịp thực tế" },
  { value: "BY_END_DATE", label: "Theo ngày xong" },
  { value: "BY_WORKERS", label: "Theo công nhân" },
  { value: "BY_OVERTIME", label: "Tăng ca (OT)" },
];

const inputCls =
  "h-9 w-full rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-900 tabular-nums outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white";

function makeInitialScenario(plan: ProductionPlanView, label: string, boost = 0): ScenarioFormState {
  const base = Math.max(
    1,
    Math.round(
      plan.metrics.feasibility.avgDailyActual ??
        (plan.workshopDailyCapacity > 0 ? plan.workshopDailyCapacity : 50),
    ) + boost,
  );
  return {
    label,
    mode: "BY_DAILY_RATE",
    dailyRate: base,
    targetEndDate: plan.endDate ?? plan.productDeadline ?? "",
    workerCount: 10,
    outputPerWorkerPerDay: Math.max(1, Math.round(base / 10)),
    baseDailyRate: base,
    overtimeHoursPerDay: 2,
    hourlyOutput: Math.max(1, Math.round(base / 8)),
    includeSundays: false,
  };
}

function toDto(form: ScenarioFormState): ForecastScenarioInput {
  return {
    label: form.label,
    mode: form.mode,
    dailyRate: form.dailyRate,
    targetEndDate: form.targetEndDate || undefined,
    workerCount: form.workerCount,
    outputPerWorkerPerDay: form.outputPerWorkerPerDay,
    baseDailyRate: form.baseDailyRate,
    overtimeHoursPerDay: form.overtimeHoursPerDay,
    hourlyOutput: form.hourlyOutput,
    includeSundays: form.includeSundays,
  };
}

function ScenarioEditor({
  plan,
  form,
  title,
  onChange,
}: {
  plan: ProductionPlanView;
  form: ScenarioFormState;
  title?: string;
  onChange: (next: ScenarioFormState) => void;
}) {
  const wsCap = plan.workshopDailyCapacity;
  const avgActual =
    plan.metrics.feasibility.avgDailyActual !== null && plan.metrics.feasibility.avgDailyActual > 0
      ? Math.round(plan.metrics.feasibility.avgDailyActual)
      : null;
  const deadline = plan.productDeadline ?? plan.poDeadline;

  const quickRates: Array<{ label: string; value: number }> = [];
  if (avgActual !== null) quickRates.push({ label: `TB ${formatVnNumber(avgActual)}`, value: avgActual });
  if (wsCap > 0) {
    const half = Math.max(1, Math.round(wsCap * 0.5));
    if (!quickRates.some((r) => r.value === half)) {
      quickRates.push({ label: `50% CS (${formatVnNumber(half)})`, value: half });
    }
    if (!quickRates.some((r) => r.value === wsCap)) {
      quickRates.push({ label: `100% CS (${formatVnNumber(wsCap)})`, value: wsCap });
    }
  }

  return (
    <div className="space-y-3.5">
      {title && (
        <div className="text-xs font-semibold text-gray-900 dark:text-white">{title}</div>
      )}

      {/* 5 chế độ tính hiển thị trực tiếp, bấm 1 chạm */}
      <div>
        <div className="mb-1.5 text-[11px] font-medium text-gray-500 dark:text-gray-400">
          Cách tính dự báo
        </div>
        <div className="flex flex-wrap gap-1.5">
          {MODE_OPTIONS.map((opt) => {
            const active = form.mode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChange({ ...form, mode: opt.value })}
                className={`h-8 cursor-pointer rounded-lg border px-2.5 text-xs font-medium transition ${
                  active
                    ? "border-brand-500 bg-brand-50 font-semibold text-brand-700 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-300"
                    : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Khu vực nhập thông số tương ứng từng chế độ */}
      <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-3 dark:border-gray-800 dark:bg-gray-800/40">
        {form.mode === "BY_AVERAGE_ACTUAL" && (
          <p className="text-xs text-gray-600 dark:text-gray-300">
            Tự động lấy tốc độ trung bình từ các ngày đã chấm thực tế
            {avgActual !== null ? (
              <>
                {" "}
                (<strong className="text-brand-600 dark:text-brand-400">{formatVnNumber(avgActual)} sp/ngày</strong>).
              </>
            ) : (
              " (chưa có dữ liệu thực tế)."
            )}
          </p>
        )}

        {form.mode === "BY_DAILY_RATE" && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center overflow-hidden rounded-lg border border-gray-200 bg-white focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900">
                <input
                  type="number"
                  min={1}
                  aria-label="Sản lượng mỗi ngày"
                  value={form.dailyRate}
                  onChange={(e) =>
                    onChange({ ...form, dailyRate: Math.max(1, Number(e.target.value) || 1) })
                  }
                  className="h-9 w-28 bg-transparent px-2.5 text-sm font-bold text-gray-900 tabular-nums outline-none dark:text-white"
                />
                <span className="border-l border-gray-200 bg-gray-50 px-2.5 py-2 text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
                  sp/ngày
                </span>
              </div>

              {quickRates.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {quickRates.map((qr) => (
                    <button
                      key={qr.label}
                      type="button"
                      onClick={() => onChange({ ...form, dailyRate: qr.value })}
                      className={`h-8 cursor-pointer rounded-md border px-2 text-[11px] font-medium tabular-nums transition ${
                        form.dailyRate === qr.value
                          ? "border-brand-400 bg-brand-50 text-brand-700 dark:border-brand-500/50 dark:bg-brand-500/15 dark:text-brand-300"
                          : "border-gray-200 bg-white text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                      }`}
                    >
                      {qr.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {form.mode === "BY_END_DATE" && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-44">
              <label className="mb-1 block text-[11px] text-gray-500 dark:text-gray-400">
                Ngày muốn hoàn thành
              </label>
              <input
                type="date"
                value={form.targetEndDate}
                onChange={(e) => onChange({ ...form, targetEndDate: e.target.value })}
                className={inputCls}
              />
            </div>
            {deadline && (
              <button
                type="button"
                onClick={() => onChange({ ...form, targetEndDate: deadline })}
                className="mt-4 h-9 cursor-pointer rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
              >
                Theo hạn giao ({formatShortDate(deadline)})
              </button>
            )}
          </div>
        )}

        {form.mode === "BY_WORKERS" && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] text-gray-500 dark:text-gray-400">
                  Số công nhân
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.workerCount}
                  onChange={(e) =>
                    onChange({ ...form, workerCount: Math.max(1, Number(e.target.value) || 1) })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-gray-500 dark:text-gray-400">
                  SP / người / ngày
                </label>
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={form.outputPerWorkerPerDay}
                  onChange={(e) =>
                    onChange({
                      ...form,
                      outputPerWorkerPerDay: Math.max(0.5, Number(e.target.value) || 0.5),
                    })
                  }
                  className={inputCls}
                />
              </div>
            </div>
            <div className="text-[11px] text-gray-500 tabular-nums dark:text-gray-400">
              Tổng ước tính:{" "}
              <strong className="text-gray-900 dark:text-white">
                {formatVnNumber(Math.round(form.workerCount * form.outputPerWorkerPerDay))} sp/ngày
              </strong>
            </div>
          </div>
        )}

        {form.mode === "BY_OVERTIME" && (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] text-gray-500 dark:text-gray-400">
                  Nền/ngày
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.baseDailyRate}
                  onChange={(e) =>
                    onChange({ ...form, baseDailyRate: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-gray-500 dark:text-gray-400">
                  Giờ tăng ca
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={form.overtimeHoursPerDay}
                  onChange={(e) =>
                    onChange({
                      ...form,
                      overtimeHoursPerDay: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-gray-500 dark:text-gray-400">
                  SP / giờ OT
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.hourlyOutput}
                  onChange={(e) =>
                    onChange({ ...form, hourlyOutput: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className={inputCls}
                />
              </div>
            </div>
            <div className="text-[11px] text-gray-500 tabular-nums dark:text-gray-400">
              Tổng ước tính:{" "}
              <strong className="text-gray-900 dark:text-white">
                {formatVnNumber(
                  Math.round(form.baseDailyRate + form.overtimeHoursPerDay * form.hourlyOutput),
                )}{" "}
                sp/ngày
              </strong>
            </div>
          </div>
        )}

        <label className="mt-2.5 inline-flex cursor-pointer items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
          <input
            type="checkbox"
            checked={form.includeSundays}
            onChange={(e) => onChange({ ...form, includeSundays: e.target.checked })}
            className="h-3.5 w-3.5 rounded border-gray-300 text-brand-600"
          />
          Tính cả Chủ nhật
        </label>
      </div>
    </div>
  );
}

function ScenarioResultCard({
  plan,
  res,
  includeSundays,
  canManage,
  isApplying,
  onApplyDirect,
  onCustomize,
  onTransfer,
}: {
  plan: ProductionPlanView;
  res: ForecastScenarioResult;
  includeSundays: boolean;
  canManage: boolean;
  isApplying: boolean;
  onApplyDirect?: (dailyRate: number, incSun: boolean) => Promise<void>;
  onCustomize: (dailyRate: number) => void;
  onTransfer?: () => void;
}) {
  const badge = getFeasibilityBadgeConfig(res.feasibilityStatus);
  const hasWarnings =
    res.spillsIntoNextMonth ||
    res.exceedsPlanEndDate ||
    res.exceedsProductDeadline ||
    res.exceedsPoDeadline;
  const isOverCap =
    res.capacityUtilizationPercent !== null && res.capacityUtilizationPercent > 100;

  return (
    <div className="flex h-full flex-col justify-between gap-3.5 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
      <div className="space-y-3">
        {/* Kết quả chính: Dự kiến xong + Trạng thái */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
              Dự kiến hoàn thành
            </div>
            <div className="mt-0.5 text-xl font-bold tracking-tight text-brand-600 tabular-nums dark:text-brand-400">
              {formatShortDate(res.projectedFinishDate)}
            </div>
          </div>
          <span
            className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
          >
            {badge.label}
          </span>
        </div>

        {/* 3 chỉ số cốt lõi thẳng hàng */}
        <div className="grid grid-cols-3 divide-x divide-gray-200 rounded-lg border border-gray-200/80 bg-gray-50/70 py-2 text-center tabular-nums dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-800/50">
          <div className="px-1.5">
            <div className="text-[11px] text-gray-500 dark:text-gray-400">Năng suất</div>
            <div className="mt-0.5 text-xs font-bold text-gray-900 dark:text-white">
              {formatVnNumber(res.effectiveDailyRate)}/ng
            </div>
          </div>
          <div className="px-1.5">
            <div className="text-[11px] text-gray-500 dark:text-gray-400">Cần chạy</div>
            <div className="mt-0.5 text-xs font-bold text-gray-900 dark:text-white">
              {res.workingDaysNeeded} ngày
            </div>
          </div>
          <div className="px-1.5">
            <div className="text-[11px] text-gray-500 dark:text-gray-400">Tải xưởng</div>
            <div
              className={`mt-0.5 text-xs font-bold ${
                isOverCap
                  ? "text-orange-600 dark:text-orange-400"
                  : "text-gray-900 dark:text-white"
              }`}
            >
              {res.capacityUtilizationPercent !== null ? `${res.capacityUtilizationPercent}%` : "—"}
            </div>
          </div>
        </div>

        {/* Cảnh báo ngắn gọn */}
        {hasWarnings && (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {res.spillsIntoNextMonth && (
              <span className="rounded-md bg-warning-50 px-2 py-0.5 font-medium text-warning-700 dark:bg-warning-500/15 dark:text-warning-300">
                Tràn +{res.spilloverMonthCount} tháng
              </span>
            )}
            {res.exceedsPlanEndDate && (
              <span className="rounded-md bg-error-50 px-2 py-0.5 font-medium text-error-700 dark:bg-error-500/15 dark:text-error-300">
                Trễ hạn KH
              </span>
            )}
            {res.exceedsProductDeadline && (
              <span className="rounded-md bg-error-50 px-2 py-0.5 font-medium text-error-700 dark:bg-error-500/15 dark:text-error-300">
                Trễ hạn SP
              </span>
            )}
            {res.exceedsPoDeadline && (
              <span className="rounded-md bg-error-50 px-2 py-0.5 font-medium text-error-700 dark:bg-error-500/15 dark:text-error-300">
                Trễ hạn PO
              </span>
            )}
          </div>
        )}

        {res.mode === "BY_AVERAGE_ACTUAL" && res.effectiveDailyRate <= 0 && (
          <p className="rounded-lg bg-gray-50 px-2.5 py-2 text-[11px] text-gray-500 dark:bg-gray-800 dark:text-gray-400">
            Chưa có dữ liệu thực tế cho mã {plan.productCode} để tính tốc độ trung bình.
          </p>
        )}

        {res.recommendation === "split_workshop" && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-l-[3px] border-gray-200 border-l-orange-500 bg-gray-50 px-2.5 py-2 text-[11px] text-gray-700 dark:border-gray-700 dark:bg-gray-800/70 dark:text-gray-200">
            <span>Nên chia bớt sang xưởng khác để kịp hạn.</span>
            {canManage && onTransfer && (
              <button
                type="button"
                onClick={onTransfer}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 font-semibold text-orange-600 hover:underline dark:text-orange-400"
              >
                <ArrowRightLeft className="h-3 w-3" />
                Chuyển xưởng
              </button>
            )}
          </div>
        )}
      </div>

      {/* Hành động gọn ở đáy cột kết quả */}
      {canManage && res.effectiveDailyRate > 0 && (
        <div className="flex items-center gap-2 border-t border-gray-100 pt-3 dark:border-gray-800">
          {onApplyDirect && (
            <Button
              size="sm"
              className="flex-1"
              loading={isApplying}
              onClick={() => void onApplyDirect(res.effectiveDailyRate, includeSundays)}
            >
              Áp dụng ({formatVnNumber(res.effectiveDailyRate)}/ng)
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className={onApplyDirect ? "shrink-0" : "w-full"}
            onClick={() => onCustomize(res.effectiveDailyRate)}
          >
            <Sliders className="h-3.5 w-3.5" />
            Tùy chỉnh
          </Button>
        </div>
      )}
    </div>
  );
}

export function PlanCalculatorDrawer({
  plan,
  allPlans = [],
  canManage,
  isLoading,
  onSelectPlan,
  onClose,
  onRunForecast,
  onApplyToDynamicAdjust,
  onApplyDirectRedistribute,
  onOpenTransferWorkshop,
}: PlanCalculatorDrawerProps) {
  const [compareMode, setCompareMode] = useState(false);
  const [scenarioA, setScenarioA] = useState<ScenarioFormState | null>(null);
  const [scenarioB, setScenarioB] = useState<ScenarioFormState | null>(null);
  const [results, setResults] = useState<ForecastScenarioResult[]>([]);
  const [computing, setComputing] = useState(false);
  const [forecastError, setForecastError] = useState<string | null>(null);
  const [applyingLabel, setApplyingLabel] = useState<string | null>(null);
  const onRunForecastRef = useRef(onRunForecast);
  onRunForecastRef.current = onRunForecast;

  useEffect(() => {
    if (!plan) return;
    setCompareMode(false);
    setScenarioA(makeInitialScenario(plan, "Kịch bản A", 0));
    setScenarioB(makeInitialScenario(plan, "Kịch bản B", 15));
    setResults([]);
    setForecastError(null);
  }, [plan]);

  useEffect(() => {
    if (!plan || !scenarioA) return;
    let cancelled = false;
    setComputing(true);
    setForecastError(null);
    const timer = window.setTimeout(() => {
      const payload =
        compareMode && scenarioB ? [toDto(scenarioA), toDto(scenarioB)] : [toDto(scenarioA)];
      void onRunForecastRef
        .current(plan.id, payload)
        .then((res) => {
          if (!cancelled) {
            setResults(res.results);
            setComputing(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setForecastError("Không thể tính dự báo kịch bản. Vui lòng thử lại.");
            setComputing(false);
          }
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [plan, scenarioA, scenarioB, compareMode]);

  if (!plan || !scenarioA || !scenarioB) return null;

  const resA = results[0] ?? null;
  const resB = results[1] ?? null;

  const handleApplyDirect = async (label: string, dailyRate: number, incSun: boolean) => {
    if (!onApplyDirectRedistribute) return;
    setApplyingLabel(label);
    try {
      await onApplyDirectRedistribute(plan, dailyRate, incSun);
    } finally {
      setApplyingLabel(null);
    }
  };

  return (
    <Modal
      open={Boolean(plan)}
      onClose={onClose}
      size="xl"
      title={`Máy tính dự báo · ${plan.productCode}`}
      subtitle={`${plan.poCode} · ${plan.workshopCode} — ${plan.workshopName}`}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-xs text-gray-400">
            Mở nhanh bằng phím tắt <kbd className="rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 font-mono text-[11px] text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">Ctrl + M</kbd>
          </span>
          <Button variant="outline" size="sm" onClick={onClose}>
            Đóng
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Thanh đầu: Đổi mã hàng + nút So sánh A/B */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {allPlans.length > 1 && onSelectPlan ? (
            <div className="flex items-center gap-2">
              <label className="shrink-0 text-xs font-medium text-gray-500 dark:text-gray-400">
                Mã hàng:
              </label>
              <select
                value={plan.id}
                onChange={(e) => {
                  const found = allPlans.find((p) => p.id === e.target.value);
                  if (found) onSelectPlan(found);
                }}
                className={`${inputCls} w-auto max-w-xs font-semibold`}
              >
                {allPlans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.productCode} ({p.poCode}) — {p.workshopCode} · T
                    {String(p.planMonth).padStart(2, "0")}/{p.planYear}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={() => setCompareMode((v) => !v)}
            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
              compareMode
                ? "border-brand-500 bg-brand-50 font-semibold text-brand-700 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-300"
                : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            {compareMode ? "Đang so sánh A / B" : "So sánh A / B"}
          </button>
        </div>

        {/* Dải 4 thông số gốc của mã hàng */}
        <div className="grid grid-cols-2 divide-y divide-gray-200 rounded-lg border border-gray-200 bg-gray-50/70 text-xs tabular-nums sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-800/50">
          <div className="px-3 py-2">
            <span className="text-[11px] text-gray-500 dark:text-gray-400">Còn lại</span>
            <p className="mt-0.5 text-sm font-bold text-gray-900 dark:text-white">
              {formatVnNumber(plan.metrics.feasibility.remainingToInitialPlan)} sp
            </p>
          </div>
          <div className="px-3 py-2">
            <span className="text-[11px] text-gray-500 dark:text-gray-400">TB thực tế</span>
            <p className="mt-0.5 text-sm font-bold text-brand-600 dark:text-brand-400">
              {plan.metrics.feasibility.avgDailyActual !== null
                ? `${formatVnNumber(Math.round(plan.metrics.feasibility.avgDailyActual))}/ngày`
                : "—"}
            </p>
          </div>
          <div className="px-3 py-2">
            <span className="text-[11px] text-gray-500 dark:text-gray-400">Hạn giao</span>
            <p className="mt-0.5 text-sm font-bold text-gray-900 dark:text-white">
              {formatShortDate(plan.productDeadline ?? plan.poDeadline)}
            </p>
          </div>
          <div className="px-3 py-2">
            <span className="text-[11px] text-gray-500 dark:text-gray-400">Công suất xưởng</span>
            <p className="mt-0.5 text-sm font-bold text-gray-900 dark:text-white">
              {formatVnNumber(plan.workshopDailyCapacity)}/ngày
            </p>
          </div>
        </div>

        {forecastError && (
          <div className="rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-xs text-error-700 dark:border-error-500/30 dark:bg-error-500/15 dark:text-error-300">
            {forecastError}
          </div>
        )}

        {/* Chế độ 1 kịch bản: 2 cột ngang (Trái: Nhập giả định | Phải: Kết quả tức thì) */}
        {!compareMode ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <ScenarioEditor plan={plan} form={scenarioA} onChange={setScenarioA} />
            </div>
            <div className="lg:col-span-5">
              {resA ? (
                <ScenarioResultCard
                  plan={plan}
                  res={resA}
                  includeSundays={scenarioA.includeSundays}
                  canManage={canManage}
                  isApplying={applyingLabel === resA.label}
                  onApplyDirect={
                    onApplyDirectRedistribute
                      ? (rate, inc) => handleApplyDirect(resA.label, rate, inc)
                      : undefined
                  }
                  onCustomize={(rate) => onApplyToDynamicAdjust(plan, rate)}
                  onTransfer={
                    onOpenTransferWorkshop
                      ? () => {
                          onClose();
                          onOpenTransferWorkshop(plan);
                        }
                      : undefined
                  }
                />
              ) : (
                <div className="flex h-full min-h-[180px] items-center justify-center rounded-xl border border-dashed border-gray-200 bg-gray-50/50 p-6 text-center text-xs text-gray-500 dark:border-gray-800 dark:bg-gray-800/30">
                  {computing || isLoading
                    ? "Đang tính toán dự báo..."
                    : "Nhập thông số bên trái để xem kết quả dự kiến."}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Chế độ So sánh A / B: 2 cột song song (mỗi cột gồm Nhập + Kết quả ngay dưới) */
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50/30 p-3.5 dark:border-gray-800 dark:bg-gray-800/20">
              <ScenarioEditor
                plan={plan}
                form={scenarioA}
                title="Kịch bản A"
                onChange={setScenarioA}
              />
              {resA && (
                <ScenarioResultCard
                  plan={plan}
                  res={resA}
                  includeSundays={scenarioA.includeSundays}
                  canManage={canManage}
                  isApplying={applyingLabel === resA.label}
                  onApplyDirect={
                    onApplyDirectRedistribute
                      ? (rate, inc) => handleApplyDirect(resA.label, rate, inc)
                      : undefined
                  }
                  onCustomize={(rate) => onApplyToDynamicAdjust(plan, rate)}
                  onTransfer={
                    onOpenTransferWorkshop
                      ? () => {
                          onClose();
                          onOpenTransferWorkshop(plan);
                        }
                      : undefined
                  }
                />
              )}
            </div>

            <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50/30 p-3.5 dark:border-gray-800 dark:bg-gray-800/20">
              <ScenarioEditor
                plan={plan}
                form={scenarioB}
                title="Kịch bản B"
                onChange={setScenarioB}
              />
              {resB && (
                <ScenarioResultCard
                  plan={plan}
                  res={resB}
                  includeSundays={scenarioB.includeSundays}
                  canManage={canManage}
                  isApplying={applyingLabel === resB.label}
                  onApplyDirect={
                    onApplyDirectRedistribute
                      ? (rate, inc) => handleApplyDirect(resB.label, rate, inc)
                      : undefined
                  }
                  onCustomize={(rate) => onApplyToDynamicAdjust(plan, rate)}
                  onTransfer={
                    onOpenTransferWorkshop
                      ? () => {
                          onClose();
                          onOpenTransferWorkshop(plan);
                        }
                      : undefined
                  }
                />
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
