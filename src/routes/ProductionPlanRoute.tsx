import { Navigate, Outlet } from "react-router-dom";
import {
  canManageProductionPlans,
  canViewProductionPlans,
} from "@/lib/productionPlanAccess";
import { getLandingPath } from "@/lib/areaAccess";
import { useAuthStore } from "@/store/authStore";

export function ProductionPlanRoute() {
  const user = useAuthStore((state) => state.user);
  if (canViewProductionPlans(user)) return <Outlet />;
  const landingPath = user ? getLandingPath(user) : "/login";
  return <Navigate to={landingPath === "/plans" ? "/forbidden" : landingPath} replace />;
}

export function ProductionPlanManageRoute() {
  const user = useAuthStore((state) => state.user);
  if (canManageProductionPlans(user)) return <Outlet />;
  return <Navigate to={canViewProductionPlans(user) ? "/plans" : "/forbidden"} replace />;
}
