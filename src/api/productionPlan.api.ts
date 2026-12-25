import apiClient from "@/lib/apiClient";
import type {
  BatchProductionPlansInput,
  CreateProductionPlanInput,
  EligiblePoProductsResponse,
  ExportFormat,
  ForecastScenarioInput,
  ForecastScenarioResult,
  ImportPlansResponse,
  MyScopeResponse,
  ProductionPlanView,
  ProductionPlansListResponse,
  ProductionPlansQuery,
  RecalculatePlanResponse,
  RedistributePlanInput,
  RedistributePlanResponse,
  ScopedWorkshopItem,
  StaffWorkshopAssignmentView,
  TransferWorkshopInput,
  TransferWorkshopResponse,
  UpdatePlanActualsInput,
  UpdatePlanDaysInput,
  UpdateProductionPlanInput,
  WorkshopAssignmentsListResponse,
} from "@/types/productionPlan";

const BASE = "/production-plans";

function cleanQuery(query: ProductionPlansQuery) {
  return {
    ...(query.viewMode ? { viewMode: query.viewMode } : {}),
    ...(query.year ? { year: query.year } : {}),
    ...(query.month ? { month: query.month } : {}),
    ...(query.workshopId ? { workshopId: query.workshopId } : {}),
    ...(query.search?.trim() ? { search: query.search.trim() } : {}),
    ...(query.category?.trim() ? { category: query.category.trim() } : {}),
    ...(query.healthStatus && query.healthStatus !== "all"
      ? { healthStatus: query.healthStatus }
      : {}),
    ...(query.feasibilityStatus && query.feasibilityStatus !== "all"
      ? { feasibilityStatus: query.feasibilityStatus }
      : {}),
  };
}

function triggerBlobDownload(blob: Blob, fallbackFileName: string, disposition?: string) {
  let fileName = fallbackFileName;
  const match = disposition?.match(/filename="?([^"]+)"?/i);
  if (match?.[1]) {
    fileName = decodeURIComponent(match[1]);
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const productionPlanApi = {
  async getMyScope(): Promise<MyScopeResponse> {
    const res = await apiClient.get<MyScopeResponse>(`${BASE}/my-scope`);
    return res.data;
  },

  async listWorkshops(params?: {
    year?: number;
    month?: number;
    includeInactive?: boolean;
  }): Promise<{ items: ScopedWorkshopItem[] }> {
    const res = await apiClient.get<{ items: ScopedWorkshopItem[] }>(`${BASE}/workshops`, {
      params,
    });
    return res.data;
  },

  async searchPoProducts(params?: {
    search?: string;
    onlyUnallocated?: boolean;
    page?: number;
    limit?: number;
  }): Promise<EligiblePoProductsResponse> {
    const res = await apiClient.get<EligiblePoProductsResponse>(`${BASE}/po-products`, {
      params,
    });
    return res.data;
  },

  async list(query: ProductionPlansQuery): Promise<ProductionPlansListResponse> {
    const res = await apiClient.get<ProductionPlansListResponse>(BASE, {
      params: cleanQuery(query),
    });
    return res.data;
  },

  async getById(id: string): Promise<ProductionPlanView> {
    const res = await apiClient.get<ProductionPlanView>(`${BASE}/${id}`);
    return res.data;
  },

  async create(input: CreateProductionPlanInput): Promise<ProductionPlanView> {
    const res = await apiClient.post<ProductionPlanView>(BASE, input);
    return res.data;
  },

  async batchUpsert(input: BatchProductionPlansInput): Promise<{ items: ProductionPlanView[] }> {
    const res = await apiClient.post<{ items: ProductionPlanView[] }>(`${BASE}/batch`, input);
    return res.data;
  },

  async update(id: string, input: UpdateProductionPlanInput): Promise<ProductionPlanView> {
    const res = await apiClient.patch<ProductionPlanView>(`${BASE}/${id}`, input);
    return res.data;
  },

  async updateDays(id: string, input: UpdatePlanDaysInput): Promise<ProductionPlanView> {
    const res = await apiClient.patch<ProductionPlanView>(`${BASE}/${id}/days`, input);
    return res.data;
  },

  async updateActuals(id: string, input: UpdatePlanActualsInput): Promise<ProductionPlanView> {
    const res = await apiClient.patch<ProductionPlanView>(`${BASE}/${id}/actuals`, input);
    return res.data;
  },

  async toggleActualUnlock(
    id: string,
    input: { unlocked: boolean; hours?: number; reason?: string },
  ): Promise<ProductionPlanView> {
    const res = await apiClient.patch<ProductionPlanView>(`${BASE}/${id}/actual-unlock`, input);
    return res.data;
  },

  async remove(
    id: string,
    force = false,
  ): Promise<{ deletedId: string; hadActualProduction: boolean; deletedActualTotal: number }> {
    const res = await apiClient.delete<{
      deletedId: string;
      hadActualProduction: boolean;
      deletedActualTotal: number;
    }>(`${BASE}/${id}`, {
      params: force ? { force: "true" } : undefined,
    });
    return res.data;
  },

  async recalculate(
    id: string,
    input: { rowVersion?: number; overrideLockedDays?: boolean } = {},
  ): Promise<RecalculatePlanResponse> {
    const res = await apiClient.post<RecalculatePlanResponse>(`${BASE}/${id}/recalculate`, input);
    return res.data;
  },

  async forecast(
    id: string,
    scenarios: ForecastScenarioInput[],
  ): Promise<{ results: ForecastScenarioResult[] }> {
    const res = await apiClient.post<{ results: ForecastScenarioResult[] }>(
      `${BASE}/${id}/forecast`,
      { scenarios },
    );
    return res.data;
  },

  async redistribute(id: string, input: RedistributePlanInput): Promise<RedistributePlanResponse> {
    const res = await apiClient.post<RedistributePlanResponse>(`${BASE}/${id}/redistribute`, input);
    return res.data;
  },

  async transferWorkshop(
    id: string,
    input: TransferWorkshopInput,
  ): Promise<TransferWorkshopResponse> {
    const res = await apiClient.post<TransferWorkshopResponse>(
      `${BASE}/${id}/transfer-workshop`,
      input,
    );
    return res.data;
  },

  async listAssignments(params?: {
    search?: string;
    workshopId?: string;
  }): Promise<WorkshopAssignmentsListResponse> {
    const res = await apiClient.get<WorkshopAssignmentsListResponse>(
      `${BASE}/workshop-assignments`,
      { params },
    );
    return res.data;
  },

  async updateAssignments(
    userId: string,
    input: { workshopIds: string[]; reason?: string },
  ): Promise<StaffWorkshopAssignmentView> {
    const res = await apiClient.put<StaffWorkshopAssignmentView>(
      `${BASE}/workshop-assignments/${userId}`,
      input,
    );
    return res.data;
  },

  async exportExcel(query: ProductionPlansQuery & { format: ExportFormat }): Promise<void> {
    const res = await apiClient.get<Blob>(`${BASE}/export`, {
      params: { ...cleanQuery(query), format: query.format },
      responseType: "blob",
    });
    const disposition = res.headers["content-disposition"] as string | undefined;
    triggerBlobDownload(res.data, "ke-hoach-san-xuat.xlsx", disposition);
  },

  async downloadImportTemplate(): Promise<void> {
    const res = await apiClient.get<Blob>(`${BASE}/import/template`, {
      responseType: "blob",
    });
    const disposition = res.headers["content-disposition"] as string | undefined;
    triggerBlobDownload(res.data, "mau-nhap-ke-hoach-san-xuat.xlsx", disposition);
  },

  async importExcel(
    file: File,
    opts: { mode: "PATCH" | "REPLACE_MONTH"; dryRun: boolean; confirmOverwriteActuals?: boolean },
  ): Promise<ImportPlansResponse> {
    const form = new FormData();
    form.append("file", file);
    form.append("mode", opts.mode);
    form.append("dryRun", String(opts.dryRun));
    if (opts.confirmOverwriteActuals) {
      form.append("confirmOverwriteActuals", "true");
    }
    const res = await apiClient.post<ImportPlansResponse>(`${BASE}/import`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data;
  },
};
