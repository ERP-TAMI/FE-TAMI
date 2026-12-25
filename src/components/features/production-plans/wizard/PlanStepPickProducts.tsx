import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Search, Sparkles } from "lucide-react";
import { Button } from "@/components/shared";
import { useEligiblePoProducts } from "@/hooks/useProductionPlans";
import { formatShortDate, formatVnNumber } from "@/lib/productionPlanCalc";
import type { EligiblePoProductItem, ScopedWorkshopItem } from "@/types/productionPlan";

type PlanStepPickProductsProps = {
  workshops: ScopedWorkshopItem[];
  selectedWorkshopId: string;
  lockedWorkshopId?: string;
  selectedProducts: EligiblePoProductItem[];
  todayVN: string;
  onSelectWorkshop: (workshopId: string) => void;
  onToggleProduct: (product: EligiblePoProductItem) => void;
  onClearSelectedProducts: () => void;
  onBackToSheet?: () => void;
  onContinueManual: () => void;
  onContinueAutoSpread: () => void;
};

export function PlanStepPickProducts({
  workshops,
  selectedWorkshopId,
  lockedWorkshopId,
  selectedProducts,
  todayVN,
  onSelectWorkshop,
  onToggleProduct,
  onClearSelectedProducts,
  onBackToSheet,
  onContinueManual,
  onContinueAutoSpread,
}: PlanStepPickProductsProps) {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [showFullyAllocated, setShowFullyAllocated] = useState(false);
  const [onlyUrgent, setOnlyUrgent] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = useEligiblePoProducts(
    {
      search: debouncedSearch || undefined,
      onlyUnallocated: !showFullyAllocated,
      page: 1,
      limit: 60,
    },
    true,
  );

  const selectedIds = useMemo(
    () => new Set(selectedProducts.map((p) => p.productId)),
    [selectedProducts],
  );

  const filteredItems = useMemo(() => {
    const raw = (query.data?.items ?? []).filter((item) => item.orderQuantity > 0);
    if (!onlyUrgent || !todayVN) return raw;
    // Lọc các đơn có deadline trong vòng 14 ngày tới hoặc đã quá hạn
    const [ty, tm, td] = todayVN.split("-").map(Number);
    const limitDate = new Date(Date.UTC(ty, tm - 1, td + 14)).toISOString().slice(0, 10);
    return raw.filter((item) => {
      const dl = item.productDeadline ?? item.poDeadline;
      return Boolean(dl && dl <= limitDate);
    });
  }, [query.data?.items, onlyUrgent, todayVN]);

  const canProceed = selectedProducts.length > 0 && Boolean(selectedWorkshopId);

  return (
    <div className="space-y-4">
      {/* Bố cục ngang 2 cột: Trái [Danh sách Xưởng] | Phải [Bảng Chọn sản phẩm PO] */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch">
        {/* Cột trái: Chọn xưởng sản xuất */}
        <section className="shadow-theme-xs flex flex-col rounded-xl border border-gray-200 bg-white p-4 lg:h-[calc(100vh-250px)] lg:min-h-[460px] lg:w-[300px] lg:shrink-0 xl:w-[320px] dark:border-gray-800 dark:bg-gray-900">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
                {lockedWorkshopId ? "Xưởng đang sửa" : "Chọn xưởng"}
              </h2>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                {lockedWorkshopId ? "Cố định theo kế hoạch tháng" : "Chọn xưởng còn trống tải"}
              </p>
            </div>
            <span className="text-xs font-medium text-gray-500 tabular-nums dark:text-gray-400">
              {lockedWorkshopId ? "1 xưởng" : `${workshops.length} xưởng`}
            </span>
          </div>

          <div className="custom-scrollbar flex-1 space-y-2 overflow-y-auto pr-1">
            {(lockedWorkshopId
              ? workshops.filter((w) => w.id === lockedWorkshopId)
              : workshops
            ).map((ws) => {
              const active = ws.id === selectedWorkshopId;
              const peakPct =
                ws.dailyCapacity > 0
                  ? Math.min(100, Math.round((ws.periodStats.peakDailyPlanned / ws.dailyCapacity) * 100))
                  : 0;
              const isOverloaded =
                ws.dailyCapacity > 0 && ws.periodStats.peakDailyPlanned > ws.dailyCapacity;

              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => onSelectWorkshop(ws.id)}
                  className={`flex w-full cursor-pointer flex-col gap-2 rounded-lg border p-2.5 text-left transition ${
                    active
                      ? "border-brand-500 bg-brand-25 ring-1 ring-brand-500/25 dark:border-brand-400 dark:bg-brand-500/10"
                      : "border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/70 dark:border-gray-800 dark:bg-gray-900 dark:hover:border-gray-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200">
                          {ws.workshopCode}
                        </span>
                        <span className="text-[11px] text-gray-500 tabular-nums dark:text-gray-400">
                          {ws.periodStats.planCount} mã
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs font-semibold text-gray-900 dark:text-white">
                        {ws.name}
                      </p>
                    </div>
                    {active && (
                      <Check className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" />
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-gray-500 tabular-nums dark:text-gray-400">
                      <span>Tải đỉnh</span>
                      <span
                        className={`font-semibold ${
                          isOverloaded
                            ? "text-orange-600 dark:text-orange-400"
                            : "text-gray-700 dark:text-gray-300"
                        }`}
                      >
                        {formatVnNumber(ws.periodStats.peakDailyPlanned)} /{" "}
                        {formatVnNumber(ws.dailyCapacity)}
                      </span>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                      <div
                        className={`h-full rounded-full ${
                          isOverloaded
                            ? "bg-orange-500"
                            : peakPct >= 80
                              ? "bg-brand-500"
                              : "bg-success-500"
                        }`}
                        style={{ width: `${peakPct}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Cột phải: Chọn 1 hoặc nhiều sản phẩm PO */}
        <section className="shadow-theme-xs flex min-w-0 flex-1 flex-col rounded-xl border border-gray-200 bg-white p-4 lg:h-[calc(100vh-250px)] lg:min-h-[460px] dark:border-gray-800 dark:bg-gray-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
                Chọn sản phẩm đơn hàng (PO)
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Tick chọn 1 hoặc nhiều sản phẩm để lập kế hoạch cùng lúc.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-56 sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm mã PO, mã SP, tên SP..."
                  className="h-9 w-full rounded-lg border border-gray-200 bg-white pr-3 pl-8 text-xs text-gray-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowFullyAllocated((v) => !v)}
                title="Mặc định ẩn các sản phẩm đã lập đủ số lượng"
                className={`h-9 cursor-pointer rounded-lg border px-2.5 text-xs font-medium transition ${
                  showFullyAllocated
                    ? "border-brand-500 bg-brand-50 font-semibold text-brand-700 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-300"
                    : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                }`}
              >
                Hiện mã đã lập đủ
              </button>

              <button
                type="button"
                onClick={() => setOnlyUrgent((v) => !v)}
                className={`h-9 cursor-pointer rounded-lg border px-2.5 text-xs font-medium transition ${
                  onlyUrgent
                    ? "border-warning-500 bg-warning-50 font-semibold text-warning-700 dark:border-warning-400 dark:bg-warning-500/15 dark:text-warning-300"
                    : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                }`}
              >
                Sắp đến hạn (14 ngày)
              </button>
            </div>
          </div>

          {/* Bảng danh sách PO hợp lệ */}
          <div className="custom-scrollbar flex-1 overflow-auto rounded-lg border border-gray-200 dark:border-gray-800">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-gray-50 text-xs font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
              <tr className="border-b border-gray-200 dark:border-gray-800">
                <th className="w-10 px-3 py-2.5 text-center">Chọn</th>
                <th className="px-3 py-2.5">Đơn hàng (PO)</th>
                <th className="px-3 py-2.5">Sản phẩm &amp; Màu / Size</th>
                <th className="px-3 py-2.5 text-right">Tổng đơn</th>
                <th className="px-3 py-2.5 text-right">Còn lại</th>
                <th className="px-3 py-2.5">Hạn giao</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {query.isLoading && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-gray-500">
                    Đang tải danh sách sản phẩm PO...
                  </td>
                </tr>
              )}
              {query.isError && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-error-600 dark:text-error-400">
                    Không thể tải danh sách sản phẩm PO.{" "}
                    <button
                      type="button"
                      onClick={() => void query.refetch()}
                      className="cursor-pointer font-semibold underline"
                    >
                      Thử lại
                    </button>
                  </td>
                </tr>
              )}
              {!query.isLoading && !query.isError && filteredItems.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-gray-500">
                    Không có sản phẩm PO phù hợp bộ lọc hiện tại.
                  </td>
                </tr>
              )}
              {filteredItems.map((item) => {
                const checked = selectedIds.has(item.productId);
                const deadline = item.productDeadline ?? item.poDeadline;
                const isPastDeadline = Boolean(deadline && todayVN && deadline < todayVN);

                return (
                  <tr
                    key={item.productId}
                    onClick={() => onToggleProduct(item)}
                    className={`cursor-pointer transition-colors ${
                      checked
                        ? "bg-brand-50/50 dark:bg-brand-500/10"
                        : "hover:bg-gray-50/80 dark:hover:bg-gray-800/40"
                    }`}
                  >
                    <td className="px-3 py-3 text-center align-middle">
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-md border transition ${
                          checked
                            ? "border-brand-600 bg-brand-600 text-white"
                            : "border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-900"
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </td>
                    <td className="px-3 py-3 align-middle">
                      <div className="font-mono text-xs font-bold text-brand-600 dark:text-brand-400">
                        {item.poCode}
                      </div>
                      <div className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                        {item.customerName}
                      </div>
                    </td>
                    <td className="px-3 py-3 align-middle">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-gray-900 dark:text-white">
                          {item.productCode}
                        </span>
                        <span className="text-gray-500 dark:text-gray-400">{item.productName}</span>
                        {item.existingPlans.length > 0 && (
                          <span
                            title={item.existingPlans
                              .map(
                                (ep) =>
                                  `${ep.workshopName || "Xưởng"} · T${String(ep.planMonth).padStart(2, "0")}/${ep.planYear}: ${formatVnNumber(ep.plannedQuantity)} sp`,
                              )
                              .join("\n")}
                            className="cursor-help rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300"
                          >
                            Đã lập {item.existingPlans.length} đợt
                          </span>
                        )}
                      </div>
                      {item.colorSummary.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {item.colorSummary.map((c) => (
                            <span
                              key={c.colorName}
                              className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-600 dark:bg-gray-800 dark:text-gray-300"
                            >
                              {c.colorName}:{" "}
                              {c.sizes.map((s) => `${s.sizeLabel} ${s.quantity}`).join(", ")}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right align-middle font-semibold text-gray-700 tabular-nums dark:text-gray-200">
                      {formatVnNumber(item.orderQuantity)}
                    </td>
                    <td className="px-3 py-3 text-right align-middle tabular-nums">
                      <span
                        className={`font-bold ${
                          item.unallocatedOrderQuantity > 0
                            ? "text-brand-600 dark:text-brand-400"
                            : "text-success-600 dark:text-success-400"
                        }`}
                      >
                        {formatVnNumber(item.unallocatedOrderQuantity)}
                      </span>
                    </td>
                    <td className="px-3 py-3 align-middle">
                      <span
                        className={`font-medium ${
                          isPastDeadline
                            ? "text-error-600 dark:text-error-400"
                            : "text-gray-600 dark:text-gray-300"
                        }`}
                      >
                        {formatShortDate(deadline)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </section>
      </div>

      {/* Thanh hành động dính đáy */}
      <div className="shadow-theme-md sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white/95 px-5 py-3 backdrop-blur dark:border-gray-700 dark:bg-gray-900/95">
        <div className="flex items-center gap-3 text-sm">
          <span className="font-semibold text-gray-900 dark:text-white">
            Đã chọn {selectedProducts.length} sản phẩm
          </span>
          {selectedProducts.length > 0 && (
            <button
              type="button"
              onClick={onClearSelectedProducts}
              className="cursor-pointer text-xs font-medium text-gray-500 hover:text-error-600"
            >
              Bỏ chọn tất cả
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onBackToSheet && (
            <Button variant="outline" size="md" onClick={onBackToSheet}>
              Quay lại bảng kế hoạch
            </Button>
          )}
          {!lockedWorkshopId && selectedProducts.length >= 2 && (
            <Button
              variant="outline"
              size="md"
              disabled={!canProceed}
              onClick={onContinueAutoSpread}
            >
              <Sparkles className="h-4 w-4" />
              Tự rải nhanh {selectedProducts.length} SP & Xem lại
            </Button>
          )}
          <Button size="md" disabled={!canProceed} onClick={onContinueManual}>
            {selectedProducts.length > 1
              ? `Lập lịch cho ${selectedProducts.length} sản phẩm`
              : "Tiếp tục rải lịch"}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
