import { useState } from "react";
import { CheckCircle2, Download, Upload } from "lucide-react";
import { Button, Modal } from "@/components/shared";
import { productionPlanApi } from "@/api/productionPlan.api";
import { getApiError } from "@/lib/apiError";
import type { ImportPlansResponse } from "@/types/productionPlan";

type ImportPlansModalProps = {
  open: boolean;
  isBusy: boolean;
  onClose: () => void;
  onRunImport: (payload: {
    file: File;
    mode: "PATCH" | "REPLACE_MONTH";
    dryRun: boolean;
  }) => Promise<ImportPlansResponse>;
  onSuccess: (message: string) => void;
};

export function ImportPlansModal({
  open,
  isBusy,
  onClose,
  onRunImport,
  onSuccess,
}: ImportPlansModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"PATCH" | "REPLACE_MONTH">("PATCH");
  const [preview, setPreview] = useState<ImportPlansResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCheck = async () => {
    if (!file) return;
    setErrorMsg(null);
    try {
      const res = await onRunImport({ file, mode, dryRun: true });
      setPreview(res);
    } catch (err) {
      setErrorMsg(getApiError(err, "Không thể đọc tệp Excel.").message);
    }
  };

  const handleCommit = async () => {
    if (!file || !preview || preview.summary.errorRows > 0) return;
    setErrorMsg(null);
    try {
      const res = await onRunImport({ file, mode, dryRun: false });
      onSuccess(
        `Đã nhập ${res.summary.validRows} dòng kế hoạch (${res.summary.toCreate} mới, ${res.summary.toUpdate} cập nhật).`,
      );
      setFile(null);
      setPreview(null);
      onClose();
    } catch (err) {
      setErrorMsg(getApiError(err, "Không thể nhập tệp Excel.").message);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nhập kế hoạch từ Excel"
      size="lg"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void productionPlanApi.downloadImportTemplate()}
          >
            <Download className="h-4 w-4" />
            Tải file mẫu
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Đóng
            </Button>
            {!preview ? (
              <Button size="sm" disabled={!file} loading={isBusy} onClick={() => void handleCheck()}>
                <Upload className="h-4 w-4" />
                Kiểm tra tệp
              </Button>
            ) : (
              <Button
                size="sm"
                loading={isBusy}
                disabled={preview.summary.errorRows > 0 || preview.summary.validRows === 0}
                onClick={() => void handleCommit()}
              >
                Xác nhận nhập ({preview.summary.validRows})
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {errorMsg && (
          <div className="text-theme-xs rounded-xl border border-error-200 bg-error-50 px-3.5 py-2.5 text-error-700 dark:border-error-500/30 dark:bg-error-500/15 dark:text-error-300">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="text-theme-xs mb-1 block font-medium text-gray-700 dark:text-gray-300">
              Tệp Excel (.xlsx)
            </label>
            <label className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-gray-200 bg-white px-2.5 text-xs transition hover:border-brand-400 dark:border-gray-700 dark:bg-gray-900">
              <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-brand-50 px-2.5 py-1 font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                <Upload className="h-3.5 w-3.5" />
                Chọn tệp
              </span>
              <span className="truncate text-gray-600 dark:text-gray-300">
                {file ? file.name : "Chưa chọn tệp (.xlsx)"}
              </span>
              <input
                type="file"
                accept=".xlsx"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  setPreview(null);
                  setErrorMsg(null);
                }}
                className="sr-only"
              />
            </label>
          </div>

          <div>
            <label className="text-theme-xs mb-1 block font-medium text-gray-700 dark:text-gray-300">
              Chế độ nhập
            </label>
            <select
              value={mode}
              onChange={(e) => {
                setMode(e.target.value as "PATCH" | "REPLACE_MONTH");
                setPreview(null);
              }}
              className="text-theme-sm h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-gray-900 outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            >
              <option value="PATCH">Thêm mới / Cập nhật (giữ nguyên thực tế)</option>
              <option value="REPLACE_MONTH">Thay thế dòng chưa có thực tế</option>
            </select>
          </div>
        </div>

        {preview && (
          <div className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
            <div className="grid grid-cols-4 gap-2 text-xs">
              <div className="rounded-lg bg-gray-50 p-2.5 dark:bg-gray-800/70">
                <span className="text-gray-500">Tổng dòng</span>
                <p className="text-base font-bold text-gray-900 dark:text-white">
                  {preview.summary.totalRows}
                </p>
              </div>
              <div className="rounded-lg bg-success-50 p-2.5 dark:bg-success-500/15">
                <span className="text-success-700 dark:text-success-400">Tạo mới</span>
                <p className="text-base font-bold text-success-700 dark:text-success-300">
                  {preview.summary.toCreate}
                </p>
              </div>
              <div className="rounded-lg bg-brand-50 p-2.5 dark:bg-brand-500/15">
                <span className="text-brand-700 dark:text-brand-300">Cập nhật</span>
                <p className="text-base font-bold text-brand-700 dark:text-brand-300">
                  {preview.summary.toUpdate}
                </p>
              </div>
              <div className="rounded-lg bg-error-50 p-2.5 dark:bg-error-500/15">
                <span className="text-error-700 dark:text-error-400">Lỗi</span>
                <p className="text-base font-bold text-error-700 dark:text-error-300">
                  {preview.summary.errorRows}
                </p>
              </div>
            </div>

            {preview.errors.length > 0 ? (
              <div className="max-h-56 overflow-y-auto rounded-lg border border-error-200 dark:border-error-500/30">
                <table className="w-full text-left text-xs">
                  <thead className="bg-error-50 text-error-800 dark:bg-error-500/15 dark:text-error-300">
                    <tr>
                      <th className="px-3 py-2">Dòng</th>
                      <th className="px-3 py-2">Cột</th>
                      <th className="px-3 py-2">Lỗi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-error-100 dark:divide-error-500/20">
                    {preview.errors.map((err, i) => (
                      <tr key={`${err.rowNumber}-${err.column}-${i}`}>
                        <td className="px-3 py-1.5 font-semibold">#{err.rowNumber}</td>
                        <td className="px-3 py-1.5">{err.column}</td>
                        <td className="px-3 py-1.5 text-error-700 dark:text-error-300">
                          {err.message}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-lg bg-success-50 px-3 py-2 text-xs text-success-800 dark:bg-success-500/15 dark:text-success-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Tất cả {preview.summary.validRows} dòng hợp lệ, sẵn sàng nhập.
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
