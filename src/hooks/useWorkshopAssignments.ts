import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { productionPlanApi } from "@/api/productionPlan.api";
import { productionPlanKeys } from "@/api/productionPlan.keys";

export function useWorkshopAssignments(
  params?: { search?: string; workshopId?: string },
  enabled = true,
) {
  return useQuery({
    queryKey: productionPlanKeys.assignments(params),
    queryFn: () => productionPlanApi.listAssignments(params),
    enabled,
  });
}

export function useUpdateWorkshopAssignments() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      workshopIds,
      reason,
    }: {
      userId: string;
      workshopIds: string[];
      reason?: string;
    }) => productionPlanApi.updateAssignments(userId, { workshopIds, reason }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [...productionPlanKeys.all, "assignments"] });
    },
  });
}
