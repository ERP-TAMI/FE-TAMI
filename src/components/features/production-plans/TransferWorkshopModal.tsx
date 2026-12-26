import { useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { Button, Modal } from "@/components/shared";
import { formatIsoDate, formatVnNumber, getDaysInMonth } from "@/lib/productionPlanCalc";
import type {
  DistributionMode,
  ProductionPlanView,
  ScopedWorkshopItem,
  TransferWorkshopInput,
} from "@/types/productionPlan";

type TransferWorkshopModalProps = {
  plan: ProductionPlanView | null;
  workshops: ScopedWorkshopItem[];
  todayVN: string;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (planId: string, input: TransferWorkshopInput) => Promise<void>;
};

const fieldClass =
  "text-theme-sm h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-gray-900 outline-none transition focus:border-brand-500 focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white";

export function TransferWorkshopModal(props: TransferWorkshopModalProps) {
  if (!props.plan) return null;
  return <TransferWorkshopForm key={props.plan.id} {...props} plan={props.plan} />;
}

type TransferWorkshopFormProps = Omit<TransferWorkshopModalProps, "plan"> & {
  plan: ProductionPlanView;
};

function clampStartForMonth(year: number, month: number, todayVN: string): string {
  const dim = getDaysInMonth(year, month);
  const monthStart = formatIsoDate(year, month, 1);
  const monthEnd = formatIsoDate(year, month, dim);
  if (todayVN > monthStart && todayVN <= monthEnd) return todayVN;
  return monthStart;
}

function TransferWorkshopForm({
  plan,
  workshops,
  todayVN,
  isSubmitting,
  onClose,
  onSubmit,
}: TransferWorkshopFormProps) {
  const [targetWorkshopId, setTargetWorkshopId] = useState(
    () => workshops.find((w) => w.id !== plan.workshopId && w.status === "active")?.id ?? "",
  );
  const [transferQuantity, setTransferQuantity] = useState(() =>
    Math.max(0, plan.plannedQuantity - plan.totalActualQuantity),
  );
  const [targetYear, setTargetYear] = useState(() => plan.planYear);
  const [targetMonth, setTargetMonth] = useState(() => plan.planMonth);
  const [targetStartDate, setTargetStartDate] = useState(() =>
    clampStartForMonth(plan.planYear, plan.planMonth, todayVN),
  );
  const [targetEndDate, setTargetEndDate] = useState(() =>
    formatIsoDate(plan.planYear, plan.planMonth, getDaysInMonth(plan.planYear, plan.planMonth)),
  );
  const [distributionMode, setDistributionMode] = useState<DistributionMode>("EVEN");
  const [note, setNote] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const eligibleTargets = workshops.filter(
    (w) => w.id !== plan.workshopId && w.status === "active",
  );
  const maxTransferable = Math.max(0, plan.plannedQuantity - plan.totalActualQuantity);

  const handleConfirm = async () => {
    setErrorMsg(null);
    if (!targetWorkshopId) {
      setErrorMsg("Vui lòng chọn xưởng đích.");
      return;
    }
    if (transferQuantity <= 0 || transferQuantity > maxTransferable) {
      setErrorMsg(`Số lượng chuyển phải từ 1 đến ${formatVnNumber(maxTransferable)} sp.`);
      return;
    }
    await onSubmit(plan.id, {
      rowVersion: plan.rowVersion,
      targetWorkshopId,
      transferQuantity,
      targetYear,
      targetMonth,
      targetStartDate,
      targetEndDate,
      distributionMode,
      note: note.trim() || undefined,
    });
  };

  return (
    <Modal
      open={Boolean(plan)}
      onClose={onClose}
      title={`Chuyển xưởng · ${plan.productCode}`}
      subtitle={`${plan.workshopName} · T${String(plan.planMonth).padStart(2, "0")}/${plan.planYear}`}
      size="lg"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </Button>
          <Button
            size="sm"
            loading={isSubmitting}
            disabled={maxTransferable === 0}
            onClick={() => void handleConfirm()}
          >
            <ArrowRightLeft className="h-4 w-4" />
            Chuyển {formatVnNumber(transferQuantity)} sp
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {errorMsg && (
          <div className="text-theme-xs rounded-xl border border-error-200 bg-error-50 px-3.5 py-2.5 text-error-700 dark:border-error-500/30 dark:bg-error-500/15 dark:text-error-300">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-3 gap-3 rounded-xl bg-gray-50 p-3.5 text-xs dark:bg-gray-800/60">
          <div>
            <span className="text-gray-500">Kế hoạch nguồn</span>
            <p className="mt-0.5 text-sm font-semibold text-gray-900 dark:text-white">
              {formatVnNumber(plan.plannedQuantity)}
            </p>
          </div>
          <div>
            <span className="text-gray-500">Đã thực hiện</span>
            <p className="mt-0.5 text-sm font-semibold text-success-600 dark:text-success-400">
              {formatVnNumber(plan.totalActualQuantity)}
            </p>
          </div>
          <div>
            <span className="text-gray-500">Tối đa có thể chuyển</span>
            <p className="mt-0.5 text-sm font-semibold text-brand-600 dark:text-brand-400">
              {formatVnNumber(maxTransferable)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="text-theme-xs mb-1 block font-medium text-gray-700 dark:text-gray-300">
              Xưởng đích *
            </label>
            <select
              value={targetWorkshopId}
              onChange={(e) => setTargetWorkshopId(e.target.value)}
              className={fieldClass}
            >
              <option value="">Chọn xưởng đích...</option>
              {eligibleTargets.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.workshopCode} — {ws.name} (CS {formatVnNumber(ws.dailyCapacity)}/ngày)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-theme-xs mb-1 block font-medium text-gray-700 dark:text-gray-300">
              Số lượng chuyển *
            </label>
            <input
              type="number"
              min={1}
              max={maxTransferable}
              value={transferQuantity}
              onChange={(e) =>
                setTransferQuantity(Math.max(0, Math.floor(Number(e.target.value) || 0)))
              }
              className={`${fieldClass} font-semibold`}
            />
          </div>

          <div>
            <label className="text-theme-xs mb-1 block font-medium text-gray-700 dark:text-gray-300">
              Tháng nhận
            </label>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Tháng nhận"
                value={targetMonth}
                onChange={(e) => {
                  const m = Number(e.target.value);
                  setTargetMonth(m);
                  const dim = getDaysInMonth(targetYear, m);
                  setTargetStartDate(clampStartForMonth(targetYear, m, todayVN));
                  setTargetEndDate(formatIsoDate(targetYear, m, dim));
                }}
                className={fieldClass}
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    Tháng {String(m).padStart(2, "0")}
                  </option>
                ))}
              </select>
              <select
                aria-label="Năm nhận"
                value={targetYear}
                onChange={(e) => {
                  const y = Number(e.target.value);
                  setTargetYear(y);
                  const dim = getDaysInMonth(y, targetMonth);
                  setTargetStartDate(clampStartForMonth(y, targetMonth, todayVN));
                  setTargetEndDate(formatIsoDate(y, targetMonth, dim));
                }}
                className={fieldClass}
              >
                {[plan.planYear - 1, plan.planYear, plan.planYear + 1, plan.planYear + 2].map(
                  (y) => (
                    <option key={y} value={y}>
                      Năm {y}
                    </option>
                  ),
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="text-theme-xs mb-1 block font-medium text-gray-700 dark:text-gray-300">
              Cách rải ngày xưởng đích
            </label>
            <select
              value={distributionMode}
              onChange={(e) => setDistributionMode(e.target.value as DistributionMode)}
              className={fieldClass}
            >
              <option value="EVEN">Chia đều</option>
              <option value="MAX_CAPACITY">Theo công suất xưởng đích</option>
              <option value="RAMP_UP">Khởi động tăng dần</option>
            </select>
          </div>

          <div>
            <label className="text-theme-xs mb-1 block font-medium text-gray-700 dark:text-gray-300">
              Từ ngày
            </label>
            <input
              type="date"
              value={targetStartDate}
              onChange={(e) => setTargetStartDate(e.target.value)}
              className={fieldClass}
            />
          </div>

          <div>
            <label className="text-theme-xs mb-1 block font-medium text-gray-700 dark:text-gray-300">
              Đến ngày
            </label>
            <input
              type="date"
              value={targetEndDate}
              onChange={(e) => setTargetEndDate(e.target.value)}
              className={fieldClass}
            />
          </div>
        </div>

        <div>
          <label className="text-theme-xs mb-1 block font-medium text-gray-700 dark:text-gray-300">
            Lý do chuyển
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Nhập lý do (tùy chọn)..."
            className={fieldClass}
          />
        </div>
      </div>
    </Modal>
  );
}
