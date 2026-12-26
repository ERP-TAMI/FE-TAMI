import type { AuthUser } from "@/store/authStore";

export const PRODUCTION_PLAN_PERMISSIONS = {
  VIEW: "production_plans.view",
  MANAGE: "production_plans.manage",
  ACTUALS_UPDATE: "production_plans.actuals.update",
  EXPORT: "production_plans.export",
  ASSIGNMENTS_MANAGE: "production_plans.assignments.manage",
} as const;

function hasPermission(user: AuthUser | null, permission: string): boolean {
  if (!user) return false;
  if (user.roleCode === "IT") return false;
  if (user.roleCode === "SA") return true;
  return user.permissions.includes(permission);
}

export function canViewProductionPlans(user: AuthUser | null): boolean {
  return hasPermission(user, PRODUCTION_PLAN_PERMISSIONS.VIEW);
}

export function canManageProductionPlans(user: AuthUser | null): boolean {
  return hasPermission(user, PRODUCTION_PLAN_PERMISSIONS.MANAGE);
}

export function canUpdateProductionActuals(user: AuthUser | null): boolean {
  return hasPermission(user, PRODUCTION_PLAN_PERMISSIONS.ACTUALS_UPDATE);
}

export function canManageWorkshopAssignments(user: AuthUser | null): boolean {
  return hasPermission(user, PRODUCTION_PLAN_PERMISSIONS.ASSIGNMENTS_MANAGE);
}

export function canExportProductionPlans(user: AuthUser | null): boolean {
  return hasPermission(user, PRODUCTION_PLAN_PERMISSIONS.EXPORT);
}

export function isFullPlanRole(user: AuthUser | null): boolean {
  return user?.roleCode === "SA" || user?.roleCode === "TPKH";
}
