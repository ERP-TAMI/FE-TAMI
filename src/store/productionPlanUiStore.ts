import { create } from "zustand";
import { getTodayVN } from "@/lib/productionPlanCalc";
import type { FeasibilityStatus, PlanViewMode } from "@/types/productionPlan";

const [defaultYear, defaultMonth] = getTodayVN().split("-").map(Number);

export type PlanDisplayMode = "sheet" | "calendar";

type ProductionPlanUiState = {
  displayMode: PlanDisplayMode;
  viewMode: PlanViewMode;
  year: number;
  month: number;
  workshopId: string | null;
  category: string | null;
  search: string;
  healthStatus: "all" | "green" | "yellow" | "red";
  feasibilityStatus: "all" | FeasibilityStatus;
  tvWorkshopId: string | null;
  setDisplayMode: (mode: PlanDisplayMode) => void;
  setViewMode: (mode: PlanViewMode) => void;
  setYearMonth: (year: number, month: number) => void;
  setQuarter: (year: number, quarter: 1 | 2 | 3 | 4) => void;
  stepPeriod: (delta: number) => void;
  setWorkshopId: (workshopId: string | null) => void;
  setCategory: (category: string | null) => void;
  setSearch: (search: string) => void;
  setHealthStatus: (status: "all" | "green" | "yellow" | "red") => void;
  setFeasibilityStatus: (status: "all" | FeasibilityStatus) => void;
  setTvWorkshopId: (workshopId: string | null) => void;
  resetFilters: () => void;
};

export const useProductionPlanUiStore = create<ProductionPlanUiState>((set) => ({
  displayMode: "sheet",
  viewMode: "1m",
  year: defaultYear || 2026,
  month: defaultMonth || 1,
  workshopId: null,
  category: null,
  search: "",
  healthStatus: "all",
  feasibilityStatus: "all",
  tvWorkshopId: null,

  setDisplayMode: (displayMode) =>
    set((state) => ({
      displayMode,
      // Chế độ Lịch tháng luôn dùng viewMode 1m để tải đúng tháng đang xem
      viewMode: displayMode === "calendar" ? "1m" : state.viewMode,
    })),
  setViewMode: (viewMode) =>
    set((state) => {
      if (viewMode === "3m") {
        // 3 Tháng quanh thời gian hiện tại (VD: T12 -> T11, T12, T01 năm sau)
        const [ty, tm] = getTodayVN().split("-").map(Number);
        return {
          viewMode,
          year: ty || state.year,
          month: tm || state.month,
        };
      }
      if (viewMode === "quarter") {
        const qStart = Math.floor((state.month - 1) / 3) * 3 + 1;
        return { viewMode, month: qStart };
      }
      return { viewMode };
    }),
  setYearMonth: (year, month) => set({ year, month }),
  setQuarter: (year, quarter) =>
    set({
      viewMode: "quarter",
      year,
      month: (quarter - 1) * 3 + 1,
    }),
  stepPeriod: (delta) =>
    set((state) => {
      if (state.viewMode === "12m") {
        return { year: state.year + delta };
      }
      const stepMonths = state.viewMode === "quarter" ? delta * 3 : delta;
      const total = state.year * 12 + (state.month - 1) + stepMonths;
      return {
        year: Math.floor(total / 12),
        month: (total % 12) + 1,
      };
    }),
  setWorkshopId: (workshopId) => set({ workshopId }),
  setCategory: (category) => set({ category }),
  setSearch: (search) => set({ search }),
  setHealthStatus: (healthStatus) => set({ healthStatus }),
  setFeasibilityStatus: (feasibilityStatus) => set({ feasibilityStatus }),
  setTvWorkshopId: (tvWorkshopId) => set({ tvWorkshopId }),
  resetFilters: () =>
    set({
      workshopId: null,
      category: null,
      search: "",
      healthStatus: "all",
      feasibilityStatus: "all",
    }),
}));
