import { productionPlanApi } from "@/api/productionPlan.api";
import type { BatchMonthPlanInput } from "@/types/productionPlan";

function minDate(a: string | null | undefined, b: string | null | undefined): string | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return a < b ? a : b;
}

function maxDate(a: string | null | undefined, b: string | null | undefined): string | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return a > b ? a : b;
}

/**
 * Tra cứu các kế hoạch đã tồn tại ở các tháng tràn sang (chưa có planId)
 * để cộng dồn sản lượng và lịch ngày thay vì ghi đè hoặc bị BE chặn 409.
 */
export async function attachExistingTargets(
  months: BatchMonthPlanInput[],
  productId: string,
  workshopId: string,
): Promise<BatchMonthPlanInput[]> {
  return Promise.all(
    months.map(async (m) => {
      if (m.planId) return m;
      const res = await productionPlanApi.list({
        viewMode: "1m",
        year: m.planYear,
        month: m.planMonth,
        workshopId,
      });
      const existing = res.items.find(
        (p) => p.productId === productId && p.workshopId === workshopId,
      );
      if (!existing) return m;

      const merged = new Map<
        string,
        { planDate: string; plannedQuantity: number; isManualOverride?: boolean }
      >();
      for (const d of existing.days) {
        if (d.plannedQuantity > 0 || d.isManualOverride) {
          merged.set(d.planDate, {
            planDate: d.planDate,
            plannedQuantity: d.plannedQuantity,
            isManualOverride: d.isManualOverride,
          });
        }
      }
      for (const d of m.days ?? []) {
        const prev = merged.get(d.planDate);
        merged.set(d.planDate, {
          planDate: d.planDate,
          plannedQuantity: (prev?.plannedQuantity ?? 0) + d.plannedQuantity,
          isManualOverride: Boolean(prev?.isManualOverride || d.isManualOverride),
        });
      }

      return {
        ...m,
        planId: existing.id,
        rowVersion: existing.rowVersion,
        plannedQuantity: existing.plannedQuantity + m.plannedQuantity,
        note: existing.note ?? m.note ?? null,
        startDate: minDate(existing.startDate, m.startDate),
        endDate: maxDate(existing.endDate, m.endDate),
        days: [...merged.values()].sort((a, b) => a.planDate.localeCompare(b.planDate)),
      };
    }),
  );
}
