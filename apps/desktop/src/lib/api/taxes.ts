// apps/web/src/lib/api/taxes.ts
import { apiRequest } from "./client";
import type { TaxCodeReportData, TaxCodeReportListItem, TdsRegisterRow, VatRegisterRow, VatRegisterSummary } from "@lekhaly/ui";

export type TaxCodeInput = {
  name: string;
  rate: number;
  treatment?: "standard" | "zero_rated" | "exempt";
  legalReference?: string | null;
  isInclusive?: boolean;
  isActive?: boolean;
  inputTaxAccountId?: string | null;
  outputTaxAccountId?: string | null;
};

export type WithholdingTaxRule = {
  id: string;
  code: string;
  name: string;
  appliesTo: "payment" | "receipt" | "both";
  direction: "withheld_by_company" | "withheld_from_company";
  calculationBase: "net_before_vat" | "gross";
  triggerEvent?: "payment" | "credit";
  legalReference?: string | null;
  applicableCategories?: string[];
  rate: number;
  threshold: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
  payableAccountId?: string | null;
  receivableAccountId?: string | null;
  payableAccount?: { id: string; code: string; name: string } | null;
  receivableAccount?: { id: string; code: string; name: string } | null;
  isActive: boolean;
};

export type WithholdingTaxRuleInput = Omit<WithholdingTaxRule, "id" | "payableAccount" | "receivableAccount">;

export async function listWithholdingTaxRules(params?: { isActive?: boolean; q?: string }) {
  return apiRequest<WithholdingTaxRule[]>({ method: "GET", path: "/taxes/withholding-rules", query: params });
}
export async function createWithholdingTaxRule(input: WithholdingTaxRuleInput) {
  return apiRequest<WithholdingTaxRule>({ method: "POST", path: "/taxes/withholding-rules", body: input });
}
export async function updateWithholdingTaxRule(id: string, input: WithholdingTaxRuleInput) {
  return apiRequest<WithholdingTaxRule>({ method: "PUT", path: `/taxes/withholding-rules/${id}`, body: input });
}
export async function archiveWithholdingTaxRule(id: string) {
  return apiRequest<WithholdingTaxRule>({ method: "DELETE", path: `/taxes/withholding-rules/${id}` });
}

export async function listTaxes(params?: { isActive?: boolean; q?: string; skip?: number; take?: number }) {
  return apiRequest<any>({
    method: "GET",
    path: "/taxes",
    query: params,
  });
}

export async function createTax(input: TaxCodeInput) {
  return apiRequest<any>({
    method: "POST",
    path: "/taxes",
    body: input,
  });
}

export async function getTax(id: string) {
  return apiRequest<any>({
    method: "GET",
    path: `/taxes/${id}`,
  });
}

export async function updateTax(id: string, input: Partial<TaxCodeInput>) {
  return apiRequest<any>({
    method: "PUT",
    path: `/taxes/${id}`,
    body: input,
  });
}

export async function deleteTax(id: string) {
  return apiRequest<any>({
    method: "DELETE",
    path: `/taxes/${id}`,
  });
}

export async function getVatReport(params?: Record<string, any>) {
  return apiRequest<{ rows: VatRegisterRow[] }>({
    method: "GET",
    path: "/taxes/reports/vat",
    query: params,
  });
}

export async function getVatTurnoverMonitoring(params?: Record<string, any>) {
  return apiRequest<any>({ method: "GET", path: "/taxes/reports/vat/turnover-monitoring", query: params });
}

export async function exportVatReport(body: Record<string, any>, stepUpToken?: string) {
  return apiRequest<{ contentBase64: string; contentType: string; fileName: string }>({
    method: "POST", path: "/taxes/reports/vat/export", body,
    ...(stepUpToken ? { auth: false, headers: { Authorization: `Bearer ${stepUpToken}` } } : {})
  });
}

export async function getTaxCodeReport(params?: Record<string, any>) {
  return apiRequest<TaxCodeReportData>({ method: "GET", path: "/taxes/reports/tax-codes", query: params });
}

export async function getReportableTaxCodes() {
  return apiRequest<TaxCodeReportListItem[]>({ method: "GET", path: "/taxes/reports/tax-codes/list" });
}

export async function getVatSummary(params?: Record<string, any>) {
  return apiRequest<VatRegisterSummary>({
    method: "GET",
    path: "/taxes/reports/vat/summary",
    query: params,
  });
}

export async function getWithholdingSummary(params?: Record<string, any>) {
  return apiRequest<{ payable: string; receivable: string; netPayable: string; entries: number }>({
    method: "GET", path: "/taxes/reports/withholding/summary", query: params,
  });
}

export async function getWithholdingRegister(params?: Record<string, any>) {
  return apiRequest<TdsRegisterRow[]>({ method: "GET", path: "/taxes/reports/withholding/register", query: params });
}
