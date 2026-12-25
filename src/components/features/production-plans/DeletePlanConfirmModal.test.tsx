import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ProductionPlanView } from "@/types/productionPlan";
import { DeletePlanConfirmModal } from "./DeletePlanConfirmModal";

function makePlan(totalActualQuantity: number): ProductionPlanView {
  return {
    id: "plan-1",
    rowVersion: 1,
    productId: "prod-1",
    purchaseOrderId: "po-1",
    poCode: "PO-2026-001",
    customerPoCode: null,
    customerName: "Khách A",
    poStatus: "in_progress",
    poDeadline: null,
    productCode: "A01",
    productName: "Áo thun",
    category: null,
    productStatus: "draft",
    productDeadline: null,
    workshopId: "ws-1",
    workshopCode: "AS1",
    workshopName: "Xưởng AS1",
    workshopDailyCapacity: 100,
    workshopStatus: "active",
    planYear: 2026,
    planMonth: 4,
    orderQuantity: 900,
    totalAllocatedAcrossPlans: 400,
    unallocatedOrderQuantity: 500,
    plannedQuantity: 400,
    scheduledQuantity: 400,
    scheduleVariance: 0,
    totalActualQuantity,
    daysWithActualCount: totalActualQuantity > 0 ? 5 : 0,
    startDate: "2026-04-01",
    endDate: "2026-04-20",
    actualUnlockUntil: null,
    isPastActualUnlockedForStaff: false,
    note: null,
    warnings: [],
    days: [],
    metrics: {
      completionRateVsInitialPlan: 50,
      completionHealth: "red",
      cumulativePlannedToDate: 200,
      cumulativeActualToDate: totalActualQuantity,
      paceRateToDate: 100,
      paceHealth: "green",
      feasibility: {
        status: "on_track",
        remainingToInitialPlan: 400 - totalActualQuantity,
        remainingWorkingDays: 10,
        activeProductionDays: 5,
        avgDailyActual: 40,
        requiredDailyRate: 20,
        projectedTotal: 400,
        projectedCompletionRate: 100,
        projectedFinishDate: "2026-04-18",
        targetEndDate: "2026-04-20",
        delayWorkingDays: 0,
        exceedsWorkshopCapacity: false,
        exceedsProductDeadline: false,
        exceedsPoDeadline: false,
        summaryText: "OK",
      },
      productOverall: {
        orderQuantity: 900,
        totalPlannedAllPlans: 400,
        totalActualAllPlans: totalActualQuantity,
        orderCompletionRate: 22,
        planCount: 1,
      },
    },
  };
}

describe("DeletePlanConfirmModal", () => {
  it("requires explicit loss acknowledgment checkbox when plan has actual production", () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <DeletePlanConfirmModal
        plan={makePlan(320)}
        isDeleting={false}
        onClose={vi.fn()}
        onConfirmDelete={onConfirm}
      />,
    );

    expect(screen.getAllByText(/toàn bộ dữ liệu lịch sử sản xuất xưởng/i).length).toBeGreaterThan(
      0,
    );
    const deleteBtn = screen.getByRole("button", { name: /Đồng ý xóa vĩnh viễn/i });
    expect((deleteBtn as HTMLButtonElement).disabled).toBe(true);

    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);
    expect((deleteBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(deleteBtn);
    expect(onConfirm).toHaveBeenCalledWith("plan-1", true);
  });

  it("allows direct confirmation when plan has 0 actual production", () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <DeletePlanConfirmModal
        plan={makePlan(0)}
        isDeleting={false}
        onClose={vi.fn()}
        onConfirmDelete={onConfirm}
      />,
    );

    const deleteBtn = screen.getByRole("button", { name: /Xóa kế hoạch/i });
    expect((deleteBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(deleteBtn);
    expect(onConfirm).toHaveBeenCalledWith("plan-1", false);
  });
});
