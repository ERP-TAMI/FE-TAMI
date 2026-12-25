import { useEffect, useRef, useState } from "react";
import {
  Calculator,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Monitor,
  Plus,
  Search,
  Table2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/shared";
import { getNextYearMonth } from "@/lib/productionPlanCalc";
import type { PlanDisplayMode } from "@/store/productionPlanUiStore";
import type {
  FeasibilityStatus,
  PlanViewMode,
  ProductionPlanCapabilities,
  ScopedWorkshopItem,
} from "@/types/productionPlan";

export type PlanHeaderActionsProps = {
  displayMode: PlanDisplayMode;
  capabilities: ProductionPlanCapabilities;
  hasWorkshops: boolean;
  hasPlans: boolean;
  onDisplayModeChange: (mode: PlanDisplayMode) => void;
  onOpenCreate: () => void;
  onOpenAssignments: () => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
  onOpenTv: () => void;
  onOpenCalculator: () => void;
};

export function PlanHeaderActions({
  displayMode,
  capabilities,
  hasWorkshops,
  hasPlans,
  onDisplayModeChange,
  onOpenCreate,
  onOpenAssignments,
  onOpenImport,
  onOpenExport,
  onOpenTv,
  onOpenCalculator,
}: PlanHeaderActionsProps) {
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!toolsOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) {
        setToolsOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [toolsOpen]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {hasPlans && (
        <Button
          variant="outline"
          size="sm"
          onClick={onOpenCalculator}
          title="Máy tính dự báo kịch bản (Ctrl+M)"
        >
          <Calculator className="h-3.5 w-3.5 text-gray-500 dark:text-gray-400" />
          <span>Máy tính</span>
        </Button>
      )}

      <div ref={toolsRef} className="relative">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setToolsOpen((v) => !v)}
          aria-expanded={toolsOpen}
        >
          <span>Công cụ</span>
          <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
        </Button>

        {toolsOpen && (
          <div className="shadow-theme-lg absolute top-full right-0 z-40 mt-1.5 w-56 rounded-xl border border-gray-200 bg-white py-1.5 dark:border-gray-800 dark:bg-gray-900">
            <div className="px-3 py-1.5">
              <div className="mb-1.5 text-[11px] font-medium text-gray-500 dark:text-gray-400">
                Kiểu hiển thị
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-800">
                <button
                  type="button"
                  onClick={() => {
                    onDisplayModeChange("sheet");
                    setToolsOpen(false);
                  }}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-md py-1 text-xs font-medium transition ${
                    displayMode === "sheet"
                      ? "bg-white text-gray-900 shadow-2xs dark:bg-gray-900 dark:text-white"
                      : "text-gray-600 hover:text-gray-900 dark:text-gray-400"
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  Bảng KH
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDisplayModeChange("calendar");
                    setToolsOpen(false);
                  }}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-md py-1 text-xs font-medium transition ${
                    displayMode === "calendar"
                      ? "bg-white text-gray-900 shadow-2xs dark:bg-gray-900 dark:text-white"
                      : "text-gray-600 hover:text-gray-900 dark:text-gray-400"
                  }`}
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Lịch tháng
                </button>
              </div>
            </div>

            {(capabilities.canManageAssignments ||
              capabilities.canImport ||
              capabilities.canExport) && (
              <div className="my-1 border-t border-gray-100 dark:border-gray-800" />
            )}

            {capabilities.canManageAssignments && (
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenAssignments();
                }}
                className="text-theme-xs flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <Users className="h-4 w-4 text-gray-400" />
                Phân công xưởng NVKH
              </button>
            )}
            {capabilities.canImport && (
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenImport();
                }}
                className="text-theme-xs flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <Upload className="h-4 w-4 text-gray-400" />
                Nhập từ Excel
              </button>
            )}
            {capabilities.canExport && (
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenExport();
                }}
                className="text-theme-xs flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <Download className="h-4 w-4 text-gray-400" />
                Xuất báo cáo Excel
              </button>
            )}

            {hasWorkshops && (
              <>
                <div className="my-1 border-t border-gray-100 dark:border-gray-800" />
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenTv();
                  }}
                  className="text-theme-xs flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <Monitor className="h-4 w-4 text-gray-400" />
                  Màn hình TV Xưởng
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {capabilities.canManagePlans && (
        <Button size="sm" onClick={onOpenCreate}>
          <Plus className="h-4 w-4" />
          Lập kế hoạch
        </Button>
      )}
    </div>
  );
}

type PlanFilterBarProps = {
  displayMode: PlanDisplayMode;
  viewMode: PlanViewMode;
  year: number;
  month: number;
  workshopId: string | null;
  category: string | null;
  availableCategories: string[];
  search: string;
  healthStatus: "all" | "green" | "yellow" | "red";
  feasibilityStatus: "all" | FeasibilityStatus;
  workshops: ScopedWorkshopItem[];
  onViewModeChange: (mode: PlanViewMode) => void;
  onSelectQuarter: (quarter: 1 | 2 | 3 | 4) => void;
  onStepPeriod: (delta: number) => void;
  onWorkshopChange: (workshopId: string | null) => void;
  onCategoryChange: (category: string | null) => void;
  onSearchChange: (search: string) => void;
  onHealthStatusChange: (status: "all" | "green" | "yellow" | "red") => void;
  onFeasibilityStatusChange: (status: "all" | FeasibilityStatus) => void;
  onReset: () => void;
};

const controlBase =
  "h-9 rounded-lg border border-gray-200 bg-white text-xs font-medium text-gray-800 transition outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100";

export function PlanFilterBar({
  displayMode,
  viewMode,
  year,
  month,
  workshopId,
  category,
  availableCategories,
  search,
  healthStatus,
  feasibilityStatus,
  workshops,
  onViewModeChange,
  onSelectQuarter,
  onStepPeriod,
  onWorkshopChange,
  onCategoryChange,
  onSearchChange,
  onHealthStatusChange,
  onFeasibilityStatusChange,
  onReset,
}: PlanFilterBarProps) {
  const hasActiveFilter =
    Boolean(workshopId) ||
    Boolean(category) ||
    Boolean(search.trim()) ||
    healthStatus !== "all" ||
    feasibilityStatus !== "all";

  const combinedStatusValue =
    healthStatus !== "all"
      ? `health:${healthStatus}`
      : feasibilityStatus !== "all"
        ? `feas:${feasibilityStatus}`
        : "all";

  const handleStatusSelect = (val: string) => {
    if (val === "all") {
      onHealthStatusChange("all");
      onFeasibilityStatusChange("all");
    } else if (val.startsWith("health:")) {
      onFeasibilityStatusChange("all");
      onHealthStatusChange(val.slice(7) as "green" | "yellow" | "red");
    } else if (val.startsWith("feas:")) {
      onHealthStatusChange("all");
      onFeasibilityStatusChange(val.slice(5) as FeasibilityStatus);
    }
  };

  const currentQuarter = (Math.floor((month - 1) / 3) + 1) as 1 | 2 | 3 | 4;
  const periodLabel = (() => {
    if (viewMode === "12m") return `Năm ${year}`;
    if (viewMode === "quarter") return `Quý ${currentQuarter}/${year}`;
    if (viewMode === "3m") {
      const prev = getNextYearMonth(year, month, -1);
      const next = getNextYearMonth(year, month, 1);
      const fmt = (y: number, m: number) => `T${String(m).padStart(2, "0")}/${String(y).slice(-2)}`;
      return `${fmt(prev.year, prev.month)} – ${fmt(next.year, next.month)}`;
    }
    return `Tháng ${String(month).padStart(2, "0")}/${year}`;
  })();

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-gray-200 bg-gray-50/70 px-4 py-2.5 dark:border-gray-800 dark:bg-white/[0.02]">
      {/* Nhóm bộ lọc bên trái */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-48 sm:w-52">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm PO, mã SP..."
            className={`w-full pr-2.5 pl-8 placeholder:text-gray-400 ${controlBase}`}
          />
        </div>

        <select
          aria-label="Lọc theo xưởng"
          value={workshopId ?? ""}
          onChange={(e) => onWorkshopChange(e.target.value || null)}
          className={`max-w-[168px] cursor-pointer px-2.5 ${controlBase}`}
        >
          <option value="">Tất cả xưởng ({workshops.length})</option>
          {workshops.map((ws) => (
            <option key={ws.id} value={ws.id}>
              {ws.workshopCode} — {ws.name}
            </option>
          ))}
        </select>

        {availableCategories.length > 0 && (
          <select
            aria-label="Lọc theo nhóm sản phẩm"
            value={category ?? ""}
            onChange={(e) => onCategoryChange(e.target.value || null)}
            className={`max-w-[144px] cursor-pointer px-2.5 ${controlBase}`}
          >
            <option value="">Tất cả nhóm SP</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Lọc trạng thái tiến độ và mục tiêu"
          value={combinedStatusValue}
          onChange={(e) => handleStatusSelect(e.target.value)}
          className={`max-w-[156px] cursor-pointer px-2.5 ${controlBase}`}
        >
          <option value="all">Tất cả trạng thái</option>
          <optgroup label="Theo tiến độ đến nay">
            <option value="health:green">Đạt / Vượt plan</option>
            <option value="health:red">Chưa đạt plan</option>
          </optgroup>
          <optgroup label="Theo dự báo mục tiêu">
            <option value="feas:off_track">Không kịp mục tiêu</option>
            <option value="feas:at_risk">Xấp xỉ mục tiêu</option>
            <option value="feas:on_track">Kịp mục tiêu</option>
            <option value="feas:completed">Đã hoàn thành</option>
          </optgroup>
        </select>

        {hasActiveFilter && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-gray-500 transition hover:bg-gray-200/70 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
            Xóa lọc
          </button>
        )}
      </div>

      {/* Nhóm điều hướng thời gian & chế độ kỳ bên phải */}
      {displayMode === "sheet" && (
        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented control: Tháng | 3 Tháng | Quý | Năm */}
          <div
            role="group"
            aria-label="Chế độ xem kỳ"
            className="inline-flex h-9 items-center rounded-lg border border-gray-200 bg-gray-100/80 p-0.5 dark:border-gray-700 dark:bg-gray-800"
          >
            {(
              [
                ["1m", "Tháng"],
                ["3m", "3 Tháng"],
                ["quarter", "Quý"],
                ["12m", "Năm"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onViewModeChange(mode)}
                className={`h-full cursor-pointer rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition ${
                  viewMode === mode
                    ? "bg-white font-semibold text-gray-900 shadow-2xs dark:bg-gray-900 dark:text-white"
                    : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* 4 nút nhảy nhanh Q1..Q4 khi đang xem theo Quý */}
          {viewMode === "quarter" && (
            <div
              role="group"
              aria-label="Chọn nhanh Quý"
              className="inline-flex h-9 items-center overflow-hidden rounded-lg border border-gray-200 bg-white divide-x divide-gray-200 dark:divide-gray-700 dark:border-gray-700 dark:bg-gray-900"
            >
              {([1, 2, 3, 4] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSelectQuarter(q)}
                  className={`h-full cursor-pointer px-2.5 text-xs font-semibold transition ${
                    currentQuarter === q
                      ? "bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300"
                      : "text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800"
                  }`}
                >
                  Q{q}
                </button>
              ))}
            </div>
          )}

          {/* Bộ chuyển kỳ ‹ Tháng 12/2026 › */}
          <div className="inline-flex h-9 items-center rounded-lg border border-gray-200 bg-white px-1 dark:border-gray-700 dark:bg-gray-900">
            <button
              type="button"
              aria-label="Kỳ trước"
              onClick={() => onStepPeriod(-1)}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[100px] px-1 text-center text-xs font-semibold whitespace-nowrap text-gray-900 tabular-nums dark:text-white">
              {periodLabel}
            </span>
            <button
              type="button"
              aria-label="Kỳ sau"
              onClick={() => onStepPeriod(1)}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
