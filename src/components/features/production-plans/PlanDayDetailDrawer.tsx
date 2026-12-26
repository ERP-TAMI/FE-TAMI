import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Edit3, Plus, X } from "lucide-react";
import { Button } from "@/components/shared";
import {
  formatShortDate,
  formatVnNumber,
  getHealthBadgeClass,
  getHealthLabel,
  getWeekdayShortLabel,
} from "@/lib/productionPlanCalc";
import type {
  PlanDayView,
  ProductionPlanCapabilities,
  ProductionPlanView,
} from "@/types/productionPlan";

type PlanDayDetailDrawerProps = {
  isoDate: string | null;
  todayVN: string;
  yesterdayVN: string;
  plans: ProductionPlanView[];
  capabilities: ProductionPlanCapabilities;
  onClose: () => void;
  onSavePlannedDay: (plan: ProductionPlanView, planDate: string, value: number) => Promise<void>;
  onSaveActualDay: (plan: ProductionPlanView, planDate: string, value: number) => Promise<void>;
  onEditPlan: (plan: ProductionPlanView) => void;
  onQuickCreateOnDay: (isoDate: string) => void;
};

type DayRowItem = {
  plan: ProductionPlanView;
  day: PlanDayView;
};

export function PlanDayDetailDrawer({
  isoDate,
  todayVN,
  yesterdayVN,
  plans,
  capabilities,
  onClose,
  onSavePlannedDay,
  onSaveActualDay,
  onEditPlan,
  onQuickCreateOnDay,
}: PlanDayDetailDrawerProps) {
  const [draftPlanned, setDraftPlanned] = useState<Record<string, string>>({});
  const [draftActual, setDraftActual] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    setDraftPlanned({});
    setDraftActual({});
    setSavingId(null);
  }, [isoDate]);

  useEffect(() => {
    if (!isoDate) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isoDate, onClose]);

  if (!isoDate) return null;

  const isFuture = Boolean(todayVN && isoDate > todayVN);
  const isOlderThanYesterday = Boolean(yesterdayVN && isoDate < yesterdayVN);
  const canEditActualForPlan = (plan: ProductionPlanView) =>
    capabilities.canUpdateActuals &&
    (capabilities.canEditFutureActuals ||
      (!isFuture && (!isOlderThanYesterday || plan.isPastActualUnlockedForStaff)));

  const entries: DayRowItem[] = [];
  for (const plan of plans) {
    const found = plan.days.find((d) => d.planDate === isoDate);
    if (found && (found.plannedQuantity > 0 || found.actualQuantity > 0)) {
      entries.push({ plan, day: found });
    }
  }

  const totalPlanned = entries.reduce((s, e) => s + e.day.plannedQuantity, 0);
  const totalActual = entries.reduce((s, e) => s + e.day.actualQuantity, 0);

  const handleSaveRow = async (entry: DayRowItem) => {
    const planId = entry.plan.id;
    const rawPlanned = draftPlanned[planId];
    const rawActual = draftActual[planId];

    const nextPlanned =
      rawPlanned !== undefined
        ? Math.max(0, Math.floor(Number(rawPlanned) || 0))
        : entry.day.plannedQuantity;
    const nextActual =
      rawActual !== undefined
        ? Math.max(0, Math.floor(Number(rawActual) || 0))
        : entry.day.actualQuantity;

    setSavingId(planId);
    try {
      if (capabilities.canManagePlans && nextPlanned !== entry.day.plannedQuantity) {
        await onSavePlannedDay(entry.plan, isoDate, nextPlanned);
      }
      if (canEditActualForPlan(entry.plan) && nextActual !== entry.day.actualQuantity) {
        await onSaveActualDay(entry.plan, isoDate, nextActual);
      }
      setDraftPlanned((prev) => {
        const next = { ...prev };
        delete next[planId];
        return next;
      });
      setDraftActual((prev) => {
        const next = { ...prev };
        delete next[planId];
        return next;
      });
    } finally {
      setSavingId(null);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[85] flex justify-end" role="dialog" aria-modal="true">
      <div
        className="fixed inset-0 bg-gray-950/40 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4 dark:border-gray-800">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-theme-lg font-bold text-gray-900 dark:text-white">
                {getWeekdayShortLabel(isoDate)} · {formatShortDate(isoDate)}
              </h2>
              {isoDate === todayVN && (
                <span className="rounded-md bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                  Hôm nay
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              {entries.length} sản phẩm · Tổng KH {formatVnNumber(totalPlanned)} · Thực tế{" "}
              {formatVnNumber(totalActual)}
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng chi tiết ngày"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {entries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-200 p-8 text-center dark:border-gray-800">
              <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                Chưa có sản phẩm nào lên lịch trong ngày này
              </p>
              {capabilities.canManagePlans && (
                <div className="mt-4">
                  <Button size="sm" onClick={() => onQuickCreateOnDay(isoDate)}>
                    <Plus className="h-4 w-4" />
                    Lập kế hoạch từ ngày này
                  </Button>
                </div>
              )}
            </div>
          ) : (
            entries.map((entry) => {
              const planId = entry.plan.id;
              const plannedVal = draftPlanned[planId] ?? String(entry.day.plannedQuantity);
              const actualVal = draftActual[planId] ?? String(entry.day.actualQuantity);
              const dirty =
                Number(plannedVal) !== entry.day.plannedQuantity ||
                Number(actualVal) !== entry.day.actualQuantity;

              return (
                <div
                  key={planId}
                  className="rounded-xl border border-gray-200 bg-gray-50/40 p-3.5 dark:border-gray-800 dark:bg-gray-800/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="rounded bg-brand-50 px-1.5 py-0.5 font-mono font-bold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                          {entry.plan.poCode}
                        </span>
                        <span className="font-bold text-gray-900 dark:text-white">
                          {entry.plan.productCode}
                        </span>
                        <span className="text-gray-400">·</span>
                        <span className="font-mono font-semibold text-gray-600 dark:text-gray-300">
                          {entry.plan.workshopCode}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-gray-500 dark:text-gray-400">
                        {entry.plan.productName}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getHealthBadgeClass(entry.day.health)}`}
                    >
                      {entry.day.rate !== null
                        ? `${entry.day.rate}%`
                        : getHealthLabel(entry.day.health, entry.day.rate)}
                    </span>
                  </div>

                  {/* 2 ô nhập rộng rãi: Kế hoạch & Thực tế */}
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-gray-600 dark:text-gray-300">
                        Kế hoạch ngày (KH)
                      </label>
                      <input
                        type="number"
                        min={0}
                        disabled={!capabilities.canManagePlans}
                        value={plannedVal}
                        onChange={(e) =>
                          setDraftPlanned((prev) => ({ ...prev, [planId]: e.target.value }))
                        }
                        className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm font-bold text-gray-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:bg-gray-100 disabled:text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:disabled:bg-gray-800"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-gray-600 dark:text-gray-300">
                        Thực tế sản xuất (TT)
                      </label>
                      <input
                        type="number"
                        min={0}
                        disabled={!canEditActualForPlan(entry.plan)}
                        value={actualVal}
                        onChange={(e) =>
                          setDraftActual((prev) => ({ ...prev, [planId]: e.target.value }))
                        }
                        className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm font-bold text-gray-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:bg-gray-100 disabled:text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:disabled:bg-gray-800"
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    {capabilities.canManagePlans ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onEditPlan(entry.plan);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-gray-500 hover:text-brand-600 dark:text-gray-400"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Mở lịch đầy đủ
                      </button>
                    ) : (
                      <span />
                    )}

                    {dirty && (
                      <Button
                        size="xs"
                        loading={savingId === planId}
                        onClick={() => void handleSaveRow(entry)}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Lưu thay đổi
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        {capabilities.canManagePlans && entries.length > 0 && (
          <div className="border-t border-gray-100 px-5 py-3.5 dark:border-gray-800">
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => onQuickCreateOnDay(isoDate)}
            >
              <Plus className="h-4 w-4" />
              Lập thêm kế hoạch từ ngày {formatShortDate(isoDate)}
            </Button>
          </div>
        )}
      </aside>
    </div>,
    document.body,
  );
}
