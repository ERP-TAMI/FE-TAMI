import { useEffect, useMemo, useState } from "react";
import { Check, CheckCircle2, RotateCcw, Search, Users } from "lucide-react";
import { Button, ConfirmDialog, Modal } from "@/components/shared";
import { EntityHistoryButton } from "@/components/features/audit/EntityHistoryButton";
import {
  useUpdateWorkshopAssignments,
  useWorkshopAssignments,
} from "@/hooks/useWorkshopAssignments";
import { getApiError } from "@/lib/apiError";
import { formatVnNumber } from "@/lib/productionPlanCalc";

type WorkshopAssignmentsModalProps = {
  open: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
};

export function WorkshopAssignmentsModal({
  open,
  onClose,
  onSaved,
}: WorkshopAssignmentsModalProps) {
  const [staffSearch, setStaffSearch] = useState("");
  const [workshopSearch, setWorkshopSearch] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [checkedWorkshopIds, setCheckedWorkshopIds] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [inlineSavedMsg, setInlineSavedMsg] = useState<string | null>(null);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    { type: "switch"; userId: string } | { type: "close" } | null
  >(null);

  const query = useWorkshopAssignments(undefined, open);
  const updateMutation = useUpdateWorkshopAssignments();

  const allStaff = useMemo(() => query.data?.staff ?? [], [query.data?.staff]);
  const allWorkshops = useMemo(() => query.data?.workshops ?? [], [query.data?.workshops]);

  const staffList = useMemo(() => {
    const term = staffSearch.trim().toLowerCase();
    if (!term) return allStaff;
    return allStaff.filter(
      (s) => s.fullName.toLowerCase().includes(term) || s.email.toLowerCase().includes(term),
    );
  }, [allStaff, staffSearch]);

  const selectedStaff = useMemo(
    () => allStaff.find((s) => s.userId === selectedUserId) ?? null,
    [allStaff, selectedUserId],
  );

  useEffect(() => {
    if (!open) {
      setConfirmSaveOpen(false);
      setPendingAction(null);
      setInlineSavedMsg(null);
      setErrorMsg(null);
      return;
    }
    if (
      allStaff.length > 0 &&
      (!selectedUserId || !allStaff.some((s) => s.userId === selectedUserId))
    ) {
      setSelectedUserId(allStaff[0].userId);
    }
  }, [open, allStaff, selectedUserId]);

  useEffect(() => {
    if (selectedStaff) {
      setCheckedWorkshopIds(new Set(selectedStaff.assignedWorkshopIds));
      setReason("");
      setErrorMsg(null);
    }
  }, [selectedStaff]);

  const filteredWorkshops = useMemo(() => {
    const term = workshopSearch.trim().toLowerCase();
    if (!term) return allWorkshops;
    return allWorkshops.filter(
      (w) => w.workshopCode.toLowerCase().includes(term) || w.name.toLowerCase().includes(term),
    );
  }, [allWorkshops, workshopSearch]);

  // Tính danh sách xưởng được thêm mới / gỡ bỏ so với trạng thái đã lưu
  const { addedWorkshops, removedWorkshops, isDirty } = useMemo(() => {
    if (!selectedStaff) {
      return { addedWorkshops: [], removedWorkshops: [], isDirty: false };
    }
    const originalSet = new Set(selectedStaff.assignedWorkshopIds);
    const added = allWorkshops.filter(
      (w) => checkedWorkshopIds.has(w.id) && !originalSet.has(w.id),
    );
    const removed = allWorkshops.filter(
      (w) => !checkedWorkshopIds.has(w.id) && originalSet.has(w.id),
    );
    return {
      addedWorkshops: added,
      removedWorkshops: removed,
      isDirty: added.length > 0 || removed.length > 0,
    };
  }, [selectedStaff, allWorkshops, checkedWorkshopIds]);

  const toggleWorkshop = (id: string) => {
    setInlineSavedMsg(null);
    setCheckedWorkshopIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleResetChanges = () => {
    if (!selectedStaff) return;
    setCheckedWorkshopIds(new Set(selectedStaff.assignedWorkshopIds));
    setReason("");
    setErrorMsg(null);
  };

  const handleRequestSelectStaff = (userId: string) => {
    if (userId === selectedUserId) return;
    setInlineSavedMsg(null);
    if (isDirty) {
      setPendingAction({ type: "switch", userId });
      return;
    }
    setSelectedUserId(userId);
  };

  const handleRequestClose = () => {
    if (isDirty) {
      setPendingAction({ type: "close" });
      return;
    }
    onClose();
  };

  const handleConfirmDiscard = () => {
    const action = pendingAction;
    setPendingAction(null);
    if (!action) return;
    if (action.type === "switch") {
      setSelectedUserId(action.userId);
    } else {
      onClose();
    }
  };

  const handleConfirmSave = async () => {
    if (!selectedStaff) return;
    setErrorMsg(null);
    try {
      const ids = [...checkedWorkshopIds];
      await updateMutation.mutateAsync({
        userId: selectedStaff.userId,
        workshopIds: ids,
        reason: reason.trim() || undefined,
      });
      const msg = `Đã lưu phân công ${ids.length}/${query.data?.totalActiveWorkshops ?? allWorkshops.length} xưởng cho ${selectedStaff.fullName}.`;
      setConfirmSaveOpen(false);
      onSaved(msg);
      if (allStaff.length <= 1) {
        onClose();
      } else {
        setInlineSavedMsg(msg);
      }
    } catch (err) {
      setConfirmSaveOpen(false);
      setErrorMsg(getApiError(err, "Không thể cập nhật phân công xưởng.").message);
    }
  };

  const willHaveZeroWorkshops = checkedWorkshopIds.size === 0;

  return (
    <>
      <Modal
        open={open}
        onClose={handleRequestClose}
        title="Phân công xưởng cho NVKH"
        subtitle="Chọn nhân viên kế hoạch và tick các xưởng được phép theo dõi, chấm sản lượng"
        size="xl"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {isDirty ? (
                <span className="inline-flex items-center gap-2">
                  {addedWorkshops.length > 0 && (
                    <span className="font-semibold text-success-600 dark:text-success-400">
                      +{addedWorkshops.length} thêm
                    </span>
                  )}
                  {removedWorkshops.length > 0 && (
                    <span className="font-semibold text-error-600 dark:text-error-400">
                      −{removedWorkshops.length} gỡ
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleResetChanges}
                    className="inline-flex cursor-pointer items-center gap-1 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Hoàn tác
                  </button>
                </span>
              ) : (
                <span>Chưa có thay đổi mới</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleRequestClose}>
                Đóng
              </Button>
              <Button
                size="sm"
                disabled={!selectedStaff || !isDirty}
                loading={updateMutation.isPending}
                onClick={() => setConfirmSaveOpen(true)}
              >
                Lưu phân công
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-3.5">
          {errorMsg && (
            <div className="rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-xs text-error-700 dark:border-error-500/30 dark:bg-error-500/15 dark:text-error-300">
              {errorMsg}
            </div>
          )}

          {inlineSavedMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-success-200 bg-success-50 px-3 py-2 text-xs font-medium text-success-700 dark:border-success-500/30 dark:bg-success-500/15 dark:text-success-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{inlineSavedMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            {/* Cột trái: Danh sách NVKH */}
            <div className="flex flex-col rounded-xl border border-gray-200 bg-gray-50/60 p-3 md:col-span-4 dark:border-gray-800 dark:bg-gray-900">
              <div className="relative mb-2.5">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Tìm nhân viên NVKH..."
                  className="h-9 w-full rounded-lg border border-gray-200 bg-white pr-3 pl-8 text-xs text-gray-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>

              <div className="custom-scrollbar max-h-[340px] flex-1 space-y-1.5 overflow-y-auto pr-0.5">
                {query.isLoading && <p className="p-3 text-xs text-gray-500">Đang tải...</p>}
                {query.isError && (
                  <div className="p-4 text-center text-xs text-error-600 dark:text-error-400">
                    Không thể tải danh sách NVKH.{" "}
                    <button
                      type="button"
                      onClick={() => void query.refetch()}
                      className="cursor-pointer font-semibold underline"
                    >
                      Thử lại
                    </button>
                  </div>
                )}
                {!query.isLoading && !query.isError && staffList.length === 0 && (
                  <div className="p-6 text-center text-xs text-gray-500">
                    <Users className="mx-auto mb-1.5 h-5 w-5 opacity-40" />
                    Chưa có tài khoản NVKH.
                  </div>
                )}
                {staffList.map((staff) => {
                  const active = staff.userId === selectedUserId;
                  return (
                    <button
                      key={staff.userId}
                      type="button"
                      onClick={() => handleRequestSelectStaff(staff.userId)}
                      className={`w-full cursor-pointer rounded-lg border p-2.5 text-left transition ${
                        active
                          ? "border-brand-500 bg-brand-25 ring-1 ring-brand-500/20 dark:border-brand-400 dark:bg-brand-500/15"
                          : "border-transparent bg-white hover:border-gray-200 hover:bg-gray-50 dark:bg-gray-800/60 dark:hover:bg-gray-800"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-gray-900 dark:text-white">
                          {staff.fullName}
                        </span>
                        <span className="shrink-0 rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] font-semibold text-gray-600 tabular-nums dark:bg-gray-800 dark:text-gray-300">
                          {staff.assignedCount}/{query.data?.totalActiveWorkshops ?? 0}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-gray-500 dark:text-gray-400">
                        {staff.email}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cột phải: Xưởng phụ trách */}
            <div className="flex flex-col rounded-xl border border-gray-200 bg-white p-3.5 md:col-span-8 dark:border-gray-800 dark:bg-gray-900">
              {selectedStaff ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2.5 dark:border-gray-800">
                    <div>
                      <p className="text-sm font-semibold text-gray-900 dark:text-white">
                        {selectedStaff.fullName}
                      </p>
                      <p className="text-xs text-gray-500 tabular-nums dark:text-gray-400">
                        Đang chọn{" "}
                        <strong className="text-gray-900 dark:text-white">
                          {checkedWorkshopIds.size}/{query.data?.totalActiveWorkshops ?? 0}
                        </strong>{" "}
                        xưởng
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <EntityHistoryButton
                        aggregateType="UserWorkshopAssignment"
                        aggregateId={selectedStaff.userId}
                        title={`Lịch sử phân công · ${selectedStaff.fullName}`}
                        label="Lịch sử"
                        size="xs"
                      />
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => {
                          setInlineSavedMsg(null);
                          setCheckedWorkshopIds(new Set(allWorkshops.map((w) => w.id)));
                        }}
                      >
                        Chọn hết
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => {
                          setInlineSavedMsg(null);
                          setCheckedWorkshopIds(new Set());
                        }}
                      >
                        Bỏ hết
                      </Button>
                    </div>
                  </div>

                  <div className="relative my-2.5">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      value={workshopSearch}
                      onChange={(e) => setWorkshopSearch(e.target.value)}
                      placeholder="Tìm mã hoặc tên xưởng..."
                      className="h-9 w-full rounded-lg border border-gray-200 bg-white pr-3 pl-8 text-xs text-gray-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                    />
                  </div>

                  <div className="custom-scrollbar grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
                    {filteredWorkshops.map((ws) => {
                      const checked = checkedWorkshopIds.has(ws.id);
                      return (
                        <button
                          key={ws.id}
                          type="button"
                          onClick={() => toggleWorkshop(ws.id)}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-left transition ${
                            checked
                              ? "border-brand-500 bg-brand-25 dark:border-brand-400 dark:bg-brand-500/15"
                              : "border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/70 dark:border-gray-800 dark:bg-gray-900 dark:hover:bg-gray-800"
                          }`}
                        >
                          <span
                            className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                              checked
                                ? "border-brand-500 bg-brand-500 text-white"
                                : "border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-900"
                            }`}
                          >
                            {checked && <Check className="h-3 w-3" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="rounded border border-gray-200 bg-gray-50 px-1 py-0.5 font-mono text-[10px] font-semibold text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200">
                                {ws.workshopCode}
                              </span>
                              <span className="truncate text-xs font-semibold text-gray-900 dark:text-white">
                                {ws.name}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-gray-500 tabular-nums dark:text-gray-400">
                              CS {formatVnNumber(ws.dailyCapacity)}/ngày
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Ghi chú lý do thay đổi (tùy chọn)"
                    className="mt-3 h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  />
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center text-xs text-gray-400">
                  Chọn một nhân viên để phân công xưởng.
                </div>
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal xác nhận phân công xưởng cho NVKH */}
      <ConfirmDialog
        open={confirmSaveOpen && Boolean(selectedStaff)}
        title="Xác nhận phân công xưởng"
        variant={willHaveZeroWorkshops ? "danger" : "primary"}
        confirmLabel="Xác nhận phân công"
        cancelLabel="Quay lại"
        isSubmitting={updateMutation.isPending}
        onClose={() => setConfirmSaveOpen(false)}
        onConfirm={() => void handleConfirmSave()}
        description={
          selectedStaff && (
            <div className="space-y-3 text-xs">
              <p className="text-gray-700 dark:text-gray-200">
                Cập nhật quyền quản lý xưởng cho{" "}
                <strong className="text-gray-900 dark:text-white">{selectedStaff.fullName}</strong>{" "}
                ({selectedStaff.email}) — tổng cộng{" "}
                <strong className="text-brand-600 dark:text-brand-400">
                  {checkedWorkshopIds.size}/{query.data?.totalActiveWorkshops ?? allWorkshops.length} xưởng
                </strong>
                .
              </p>

              {addedWorkshops.length > 0 && (
                <div className="rounded-lg border border-success-200 bg-success-50/70 p-2.5 dark:border-success-500/30 dark:bg-success-500/10">
                  <div className="mb-1 font-semibold text-success-700 dark:text-success-400">
                    + Thêm quyền quản lý ({addedWorkshops.length} xưởng)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {addedWorkshops.map((w) => (
                      <span
                        key={w.id}
                        className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-gray-800 shadow-2xs dark:bg-gray-900 dark:text-gray-200"
                      >
                        <strong className="font-mono">{w.workshopCode}</strong> — {w.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {removedWorkshops.length > 0 && (
                <div className="rounded-lg border border-error-200 bg-error-50/70 p-2.5 dark:border-error-500/30 dark:bg-error-500/10">
                  <div className="mb-1 font-semibold text-error-700 dark:text-error-400">
                    − Gỡ quyền quản lý ({removedWorkshops.length} xưởng)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {removedWorkshops.map((w) => (
                      <span
                        key={w.id}
                        className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-gray-800 shadow-2xs dark:bg-gray-900 dark:text-gray-200"
                      >
                        <strong className="font-mono">{w.workshopCode}</strong> — {w.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {willHaveZeroWorkshops && (
                <p className="rounded-lg border border-warning-200 bg-warning-50 px-2.5 py-2 font-medium text-warning-800 dark:border-warning-500/30 dark:bg-warning-500/15 dark:text-warning-300">
                  Lưu ý: Nhân viên này sẽ không còn phụ trách xưởng nào và không thấy dữ liệu trên
                  màn Kế hoạch sản xuất.
                </p>
              )}

              {reason.trim() && (
                <div className="text-gray-500 dark:text-gray-400">
                  Lý do: <strong className="text-gray-800 dark:text-gray-200">{reason.trim()}</strong>
                </div>
              )}
            </div>
          )
        }
      />

      {/* Cảnh báo nếu chuyển NVKH hoặc đóng khi chưa lưu thay đổi */}
      <ConfirmDialog
        open={Boolean(pendingAction)}
        title="Bỏ các thay đổi chưa lưu?"
        variant="danger"
        confirmLabel="Bỏ thay đổi"
        cancelLabel="Tiếp tục chỉnh sửa"
        onClose={() => setPendingAction(null)}
        onConfirm={handleConfirmDiscard}
        description={
          <span>
            Bạn đang có <strong>{addedWorkshops.length + removedWorkshops.length} thay đổi</strong>{" "}
            phân công xưởng cho <strong>{selectedStaff?.fullName}</strong> chưa được lưu. Bạn có
            chắc muốn bỏ qua?
          </span>
        }
      />
    </>
  );
}
