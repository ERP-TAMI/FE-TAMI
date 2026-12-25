import { useEffect, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { Button, Modal } from "@/components/shared";
import { formatVnNumber } from "@/lib/productionPlanCalc";
import type { DeletePlanConflictDetails, ProductionPlanView } from "@/types/productionPlan";

type DeletePlanConfirmModalProps = {
  plan: ProductionPlanView | null;
  serverConflictDetails?: DeletePlanConflictDetails | null;
  isDeleting: boolean;
  onClose: () => void;
  onConfirmDelete: (planId: string, force: boolean) => Promise<void>;
};

export function DeletePlanConfirmModal({
  plan,
  serverConflictDetails,
  isDeleting,
  onClose,
  onConfirmDelete,
}: DeletePlanConfirmModalProps) {
  const [acknowledgedLoss, setAcknowledgedLoss] = useState(false);

  useEffect(() => {
    setAcknowledgedLoss(false);
  }, [plan?.id, serverConflictDetails?.totalActualQuantity]);

  if (!plan) return null;

  const actualTotal = serverConflictDetails?.totalActualQuantity ?? plan.totalActualQuantity;
  const daysWithActual = serverConflictDetails?.daysWithActualCount ?? plan.daysWithActualCount;
  const hasActualData = actualTotal > 0;

  return (
    <Modal
      open={Boolean(plan)}
      onClose={onClose}
      title={hasActualData ? "Cảnh báo xóa kế hoạch sản xuất" : "Xóa kế hoạch sản xuất"}
      size="md"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={isDeleting}>
            Hủy
          </Button>
          <Button
            variant="danger"
            size="sm"
            loading={isDeleting}
            disabled={hasActualData && !acknowledgedLoss}
            onClick={() => void onConfirmDelete(plan.id, hasActualData)}
          >
            <Trash2 className="h-4 w-4" />
            {hasActualData ? "Đồng ý xóa vĩnh viễn" : "Xóa kế hoạch"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {hasActualData ? (
          <>
            <div className="flex items-start gap-3 rounded-xl border border-error-200 bg-error-50 p-4 dark:border-error-500/30 dark:bg-error-500/15">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-error-600 dark:text-error-400" />
              <div className="text-theme-xs space-y-1 text-error-800 dark:text-error-200">
                <p className="font-semibold">
                  Kế hoạch này đã ghi nhận {formatVnNumber(actualTotal)} sản phẩm thực tế ({daysWithActual} ngày) tại {plan.workshopName}.
                </p>
                <p>
                  Nếu xóa, <strong>toàn bộ dữ liệu lịch sử sản xuất xưởng</strong> của kế hoạch này
                  sẽ bị mất vĩnh viễn.
                </p>
              </div>
            </div>

            <label className="text-theme-xs flex cursor-pointer items-start gap-2.5 rounded-xl border border-gray-200 p-3 text-gray-700 dark:border-gray-800 dark:text-gray-200">
              <input
                type="checkbox"
                checked={acknowledgedLoss}
                onChange={(e) => setAcknowledgedLoss(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-error-600 focus:ring-error-500"
              />
              <span>
                Tôi hiểu sẽ mất toàn bộ dữ liệu lịch sử sản xuất xưởng và đồng ý xóa.
              </span>
            </label>
          </>
        ) : (
          <p className="text-theme-sm text-gray-600 dark:text-gray-300">
            Xác nhận xóa kế hoạch{" "}
            <strong className="text-gray-900 dark:text-white">
              {plan.productCode} ({plan.poCode})
            </strong>{" "}
            tại{" "}
            <strong className="text-gray-900 dark:text-white">
              {plan.workshopName} — T{String(plan.planMonth).padStart(2, "0")}/{plan.planYear}
            </strong>
            ?
          </p>
        )}
      </div>
    </Modal>
  );
}
