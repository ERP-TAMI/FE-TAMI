import { AlertTriangle, ArrowLeft, CheckCircle2, Edit3, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/shared";
import {
  formatShortDate,
  formatVnNumber,
  getScheduledSummary,
  splitCrossMonthDays,
} from "@/lib/productionPlanCalc";
import type { WorkshopDailyLoadMap } from "@/types/productionPlan";
import type { PlanDraftItem } from "./planWizard.types";

export type BatchSaveRowStatus = {
  state: "pending" | "saving" | "saved" | "error";
  errorMessage?: string;
};

type PlanStepReviewBatchProps = {
  drafts: PlanDraftItem[];
  defaultYear: number;
  defaultMonth: number;
  workshopDailyLoad?: WorkshopDailyLoadMap;
  rowStatuses: Record<string, BatchSaveRowStatus>;
  isSaving: boolean;
  onEditDraft: (idx: number) => void;
  onRemoveDraft: (draftKey: string) => void;
  onBackToCalendar: () => void;
  onSaveAll: (onlyFailed: boolean) => void;
  onFinishToList: () => void;
};

export function PlanStepReviewBatch({
  drafts,
  defaultYear,
  defaultMonth,
  workshopDailyLoad,
  rowStatuses,
  isSaving,
  onEditDraft,
  onRemoveDraft,
  onBackToCalendar,
  onSaveAll,
  onFinishToList,
}: PlanStepReviewBatchProps) {
  const savedCount = drafts.filter((d) => rowStatuses[d.draftKey]?.state === "saved").length;
  const failedCount = drafts.filter((d) => rowStatuses[d.draftKey]?.state === "error").length;
  const allSaved = drafts.length > 0 && savedCount === drafts.length;
  const uniqueWorkshops = new Set(drafts.map((d) => d.workshopId)).size;
  const showWorkshopCol = uniqueWorkshops > 1;
  const pendingSplitPlansCount = drafts.reduce((sum, draft) => {
    if (rowStatuses[draft.draftKey]?.state === "saved") return sum;
    const splits = splitCrossMonthDays({
      plannedQuantity: draft.plannedQuantity,
      startDate: draft.startDate,
      endDate: draft.endDate,
      note: draft.note,
      days: draft.days,
      lockedDates: draft.lockedDates,
      fallbackYear: defaultYear,
      fallbackMonth: defaultMonth,
      existingPlanId: draft.existingPlanId,
      existingRowVersion: draft.existingRowVersion,
      existingPlanYear: draft.existingPlanYear,
      existingPlanMonth: draft.existingPlanMonth,
    });
    return sum + Math.max(1, splits.length);
  }, 0);

  return (
    <div className="space-y-4">
      <div className="shadow-theme-xs rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
              Xem lại danh sách kế hoạch ({drafts.length} sản phẩm · {pendingSplitPlansCount} kế hoạch tháng)
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Kiểm tra số lượng, khoảng ngày và cảnh báo trước khi lưu vào hệ thống.
            </p>
          </div>
          {isSaving && (
            <span className="rounded-md bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
              Đang lưu {savedCount}/{drafts.length}...
            </span>
          )}
        </div>

        <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead className="bg-gray-50 text-xs font-semibold text-gray-600 dark:bg-gray-800/70 dark:text-gray-300">
              <tr className="border-b border-gray-200 dark:border-gray-800">
                <th className="px-3.5 py-2.5">Sản phẩm &amp; PO</th>
                {showWorkshopCol && <th className="px-3 py-2.5">Xưởng</th>}
                <th className="px-3 py-2.5">Tháng tách</th>
                <th className="px-3 py-2.5">Khoảng ngày</th>
                <th className="px-3 py-2.5 text-right">SL kế hoạch</th>
                <th className="px-3 py-2.5 text-right">Phân bổ</th>
                <th className="px-3 py-2.5">Cảnh báo / Trạng thái</th>
                <th className="w-24 px-3 py-2.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {drafts.map((draft, idx) => {
                const summary = getScheduledSummary(draft.days);
                const splitMonths = splitCrossMonthDays({
                  plannedQuantity: draft.plannedQuantity,
                  startDate: draft.startDate,
                  endDate: draft.endDate,
                  note: draft.note,
                  days: draft.days,
                  lockedDates: draft.lockedDates,
                  fallbackYear: defaultYear,
                  fallbackMonth: defaultMonth,
                  existingPlanId: draft.existingPlanId,
                  existingRowVersion: draft.existingRowVersion,
                  existingPlanYear: draft.existingPlanYear,
                  existingPlanMonth: draft.existingPlanMonth,
                });

                const warnings: string[] = [];
                if (summary.total !== draft.plannedQuantity) {
                  const diff = summary.total - draft.plannedQuantity;
                  warnings.push(
                    diff > 0
                      ? `Rải vượt +${formatVnNumber(diff)} sp`
                      : `Rải thiếu ${formatVnNumber(Math.abs(diff))} sp`,
                  );
                }
                const deadline = draft.productDeadline ?? draft.poDeadline;
                if (deadline && summary.lastDate && summary.lastDate > deadline) {
                  warnings.push(`Xong sau hạn PO (${formatShortDate(deadline)})`);
                }

                // Kiểm tra số ngày vượt công suất xưởng
                const wsLoadByDate = workshopDailyLoad?.[draft.workshopId]?.byDate;
                let overCapDays = 0;
                if (draft.workshopDailyCapacity > 0) {
                  for (const [iso, val] of Object.entries(draft.days)) {
                    if (val <= 0) continue;
                    const existing = wsLoadByDate?.[iso]?.totalPlanned ?? 0;
                    const selfOld = draft.originalSelfByDate[iso] ?? 0;
                    if (Math.max(0, existing - selfOld) + val > draft.workshopDailyCapacity) {
                      overCapDays += 1;
                    }
                  }
                }
                if (overCapDays > 0) {
                  warnings.push(`Vượt CS xưởng ${overCapDays} ngày`);
                }

                const status = rowStatuses[draft.draftKey];

                return (
                  <tr
                    key={draft.draftKey}
                    className={
                      status?.state === "saved"
                        ? "bg-success-50/40 dark:bg-success-500/5"
                        : status?.state === "error"
                          ? "bg-error-50/40 dark:bg-error-500/5"
                          : ""
                    }
                  >
                    <td className="px-3.5 py-3 align-middle">
                      <div className="font-semibold text-gray-900 dark:text-white">
                        {draft.productCode}
                      </div>
                      <div className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                        <span className="font-mono text-brand-600 dark:text-brand-400">
                          {draft.poCode}
                        </span>{" "}
                        · {draft.productName}
                      </div>
                    </td>
                    {showWorkshopCol && (
                      <td className="px-3 py-3 align-middle">
                        <span className="font-mono font-semibold text-gray-700 dark:text-gray-200">
                          {draft.workshopCode}
                        </span>
                        <div className="text-[11px] text-gray-400">{draft.workshopName}</div>
                      </td>
                    )}
                    <td className="px-3 py-3 align-middle">
                      <div className="flex flex-wrap gap-1">
                        {splitMonths.map((m) => (
                          <span
                            key={`${m.planYear}-${m.planMonth}`}
                            className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-gray-700 dark:bg-gray-800 dark:text-gray-300"
                          >
                            T{String(m.planMonth).padStart(2, "0")}/{m.planYear}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-3 align-middle text-gray-600 dark:text-gray-300">
                      {summary.firstDate && summary.lastDate
                        ? `${formatShortDate(summary.firstDate)} → ${formatShortDate(summary.lastDate)}`
                        : `${formatShortDate(draft.startDate)} → ${formatShortDate(draft.endDate)}`}
                      <div className="text-[11px] text-gray-400">{summary.activeDays} ngày chạy</div>
                    </td>
                    <td className="px-3 py-3 text-right align-middle font-bold text-gray-900 tabular-nums dark:text-white">
                      {formatVnNumber(draft.plannedQuantity)}
                    </td>
                    <td className="px-3 py-3 text-right align-middle font-semibold text-brand-700 tabular-nums dark:text-brand-300">
                      {formatVnNumber(summary.total)}
                    </td>
                    <td className="px-3 py-3 align-middle">
                      {status?.state === "saved" ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-success-600 dark:text-success-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Đã lưu
                        </span>
                      ) : status?.state === "saving" ? (
                        <span className="font-semibold text-brand-600">Đang lưu...</span>
                      ) : status?.state === "error" ? (
                        <span className="font-semibold text-error-600 dark:text-error-400">
                          Lỗi: {status.errorMessage ?? "Không thể lưu"}
                        </span>
                      ) : warnings.length > 0 ? (
                        <div className="space-y-0.5">
                          {warnings.map((w) => (
                            <div
                              key={w}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-warning-700 dark:text-warning-400"
                            >
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              {w}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] font-medium text-success-600 dark:text-success-400">
                          Sẵn sàng lưu
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right align-middle">
                      {status?.state !== "saved" && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => onEditDraft(idx)}
                            title="Sửa trên lịch"
                            className="cursor-pointer rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-brand-600 disabled:opacity-40 dark:hover:bg-gray-800"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {drafts.length > 1 && (
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => onRemoveDraft(draft.draftKey)}
                              title="Bỏ khỏi danh sách"
                              className="cursor-pointer rounded-lg p-1.5 text-gray-500 hover:bg-error-50 hover:text-error-600 disabled:opacity-40 dark:hover:bg-error-500/15"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Thanh hành động đáy */}
      <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white/95 px-5 py-3.5 shadow-theme-md backdrop-blur dark:border-gray-700 dark:bg-gray-900/95">
        <Button variant="outline" size="md" disabled={isSaving} onClick={onBackToCalendar}>
          <ArrowLeft className="h-4 w-4" />
          Quay lại chỉnh lịch
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          {allSaved ? (
            <Button size="md" onClick={onFinishToList}>
              Hoàn tất & Về danh sách kế hoạch
            </Button>
          ) : (
            <>
              {failedCount > 0 && (
                <Button
                  variant="outline"
                  size="md"
                  loading={isSaving}
                  onClick={() => onSaveAll(true)}
                >
                  <RefreshCw className="h-4 w-4" />
                  Thử lưu lại {failedCount} dòng lỗi
                </Button>
              )}
              <Button size="md" loading={isSaving} onClick={() => onSaveAll(false)}>
                Lưu toàn bộ ({pendingSplitPlansCount} kế hoạch)
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
