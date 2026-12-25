import { describe, expect, it } from "vitest";
import type { AuthUser } from "@/store/authStore";
import {
  canExportProductionPlans,
  canManageProductionPlans,
  canManageWorkshopAssignments,
  canUpdateProductionActuals,
  canViewProductionPlans,
} from "./productionPlanAccess";

function makeUser(roleCode: string, permissions: string[]): AuthUser {
  return {
    id: "u-1",
    email: "user@tami.vn",
    fullName: "Test User",
    phone: null,
    roleCode,
    roleName: roleCode,
    permissions,
    purchaseOrderMode: "FULL_ACCESS",
  };
}

describe("productionPlanAccess", () => {
  it("grants full permissions to SA and TPKH", () => {
    const sa = makeUser("SA", []);
    const tpkh = makeUser("TPKH", [
      "production_plans.view",
      "production_plans.manage",
      "production_plans.actuals.update",
      "production_plans.export",
      "production_plans.assignments.manage",
    ]);

    for (const user of [sa, tpkh]) {
      expect(canViewProductionPlans(user)).toBe(true);
      expect(canManageProductionPlans(user)).toBe(true);
      expect(canUpdateProductionActuals(user)).toBe(true);
      expect(canManageWorkshopAssignments(user)).toBe(true);
      expect(canExportProductionPlans(user)).toBe(true);
    }
  });

  it("restricts NVKH to view, update actuals, and export only", () => {
    const nvkh = makeUser("NVKH", [
      "production_plans.view",
      "production_plans.actuals.update",
      "production_plans.export",
    ]);

    expect(canViewProductionPlans(nvkh)).toBe(true);
    expect(canUpdateProductionActuals(nvkh)).toBe(true);
    expect(canExportProductionPlans(nvkh)).toBe(true);
    expect(canManageProductionPlans(nvkh)).toBe(false);
    expect(canManageWorkshopAssignments(nvkh)).toBe(false);
  });

  it("blocks IT role completely from production plans", () => {
    const itUser = makeUser("IT", ["production_plans.view", "system.users.manage"]);
    expect(canViewProductionPlans(itUser)).toBe(false);
    expect(canManageProductionPlans(itUser)).toBe(false);
  });
});
