import { useState } from "react";
import { Download } from "lucide-react";
import { Button, Modal } from "@/components/shared";
import type { ExportFormat, ProductionPlansQuery } from "@/types/productionPlan";

type ExportPlansModalProps = {
  open: boolean;
  currentQuery: ProductionPlansQuery;
  isExporting: boolean;
  onClose: () => void;
  onExport: (format: ExportFormat) => Promise<void>;
};

export function ExportPlansModal({
  open,
  currentQuery,
  isExporting,
  onClose,
  onExport,
}: ExportPlansModalProps) {
  const [format, setFormat] = useState<ExportFormat>("single_month");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Xuất báo cáo Excel"
      size="sm"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={isExporting}>
            Hủy
          </Button>
          <Button
            size="sm"
            loading={isExporting}
            onClick={async () => {
              await onExport(format);
              onClose();
            }}
          >
            <Download className="h-4 w-4" />
            Tải Excel
          </Button>
        </>
      }
    >
      <div className="space-y-2.5">
        {(
          [
            [
              "single_month",
              "1 tháng hiện tại",
              `Tháng ${String(currentQuery.month ?? 1).padStart(2, "0")}/${currentQuery.year ?? 2026}`,
            ],
            ["merged_timeline", "Gộp liền mạch nhiều tháng", "Tất cả tháng trong kỳ trên 1 sheet"],
            ["multi_sheets", "Tách mỗi tháng 1 sheet", "Mỗi tháng nằm trên 1 tab riêng"],
          ] as const
        ).map(([val, title, desc]) => (
          <label
            key={val}
            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition ${
              format === val
                ? "border-brand-500 bg-brand-50/60 dark:border-brand-400 dark:bg-brand-500/15"
                : "border-gray-200 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-800"
            }`}
          >
            <input
              type="radio"
              name="exportFormat"
              checked={format === val}
              onChange={() => setFormat(val)}
              className="mt-0.5 text-brand-600"
            />
            <div>
              <p className="text-xs font-semibold text-gray-900 dark:text-white">{title}</p>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">{desc}</p>
            </div>
          </label>
        ))}
      </div>
    </Modal>
  );
}
