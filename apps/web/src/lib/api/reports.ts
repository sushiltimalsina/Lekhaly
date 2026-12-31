// apps/web/src/lib/api/reports.ts
import { apiRequest } from "./client";
import type {
  BalanceSheetComparisonMode,
  BalanceSheetReportResponse,
  CashFlowQuery,
  CashFlowReportResult,
  ProfitLossReportResponse,
  TrialBalanceReportResponse
} from "@lekhaly/ui";
import type { FixedAssetActivityInput, FixedAssetDetailsInput } from "@lekhaly/ui";

export type FixedAssetRegisterRow = {
  id: string; name: string; purchaseDate: string; purchaseDateBs?: string | null; voucherId: string; voucherNumber?: string | null;
  assetRecordId?: string | null; assetCode?: string | null; assetTag?: string | null; vin?: string | null; assetClass?: string | null; taxDepreciationClass?: string | null; taxAccelerated?: boolean;
  availableForUseAt?: string | null; usefulLifeMonths?: number | null; depreciationMethod?: string; residualValue?: number; impairment?: number; scheduledDepreciation?: number; currentYearDepreciation?: number; custodian?: string | null;
  depreciationSchedule?: Array<{ period: string; charge: number; accumulated: number; closingNetBookValue: number }>;
  activities?: Array<{ id: string; activityType: string; effectiveDate: string; amount: number; fromLocation?: string | null; toLocation?: string | null; custodian?: string | null; note?: string | null; voucherId?: string | null }>;
  partyName?: string | null; category: string; accountId: string; accountCode: string; accountName: string; location?: string | null;
  status: "active" | "disposed"; disposalDate?: string | null; quantity: number; serialNumbers: string[];
  cost: number; accumulatedDepreciation: number; netBookValue: number; depreciationAllocation: "matched" | "unallocated";
};
export type FixedAssetRegisterData = {
  asOf: string; rows: FixedAssetRegisterRow[];
  taxDepreciation?: { year: string; rows: Array<{ taxClass: string; asset: string; ledgers: Array<{ id: string; code: string; name: string }>; year: number; opening: number; additions: number; additionsUpToPoush: number; additionsMaghChaitra: number; additionsBaisakhAshadh: number; disposals: number; base: number; rate: number | null; depreciation: number; closing: number }>; history: Array<{ taxClass: string; asset: string; ledgers: Array<{ id: string; code: string; name: string }>; year: number; opening: number; additions: number; additionsUpToPoush: number; additionsMaghChaitra: number; additionsBaisakhAshadh: number; disposals: number; base: number; rate: number | null; depreciation: number; closing: number }>; unmappedCount: number };
  totals: { grossCost: number; accumulatedDepreciation: number; netBookValue: number; impairment?: number; unregisteredCount?: number; unallocatedDepreciation: number };
  categories: string[]; locations: string[]; accounts: Array<{ id: string; code: string; name: string }>;
};
export async function getFixedAssetRegister(query?: { asOf?: string; q?: string; category?: string; accountId?: string; location?: string; status?: "all" | "active" | "disposed" }) {
  return apiRequest<FixedAssetRegisterData>({ method: "GET", path: "/reports/fixed-asset-register", query });
}
export async function createFixedAsset(body: FixedAssetDetailsInput & { sourceLineId: string }) {
  return apiRequest<{ id: string }>({ method: "POST", path: "/reports/fixed-asset-register/assets", body });
}
export async function updateFixedAsset(id: string, body: FixedAssetDetailsInput) {
  return apiRequest<{ id: string }>({ method: "POST", path: `/reports/fixed-asset-register/assets/${encodeURIComponent(id)}/update`, body });
}
export async function createFixedAssetActivity(id: string, body: FixedAssetActivityInput) {
  return apiRequest<{ id: string }>({ method: "POST", path: `/reports/fixed-asset-register/assets/${encodeURIComponent(id)}/activities`, body });
}

export type TrialBalanceReportParams = {
  from?: string;
  fromBs?: string;
  to?: string;
  toBs?: string;
  fiscalPeriod?: "current" | "previous";
};

export type BalanceSheetReportParams = {
  asOf?: string;
  asOfBs?: string;
  compareAsOf?: string;
  compareAsOfBs?: string;
  comparison?: BalanceSheetComparisonMode;
  search?: string;
};

import type {
  AccountSummaryQuery,
  AccountSummaryResponse,
  AccountSummaryExportQuery,
  AccountSummaryExportFile,
  PurchaseRegisterResponse,
  SalesRegisterResponse,
  OrderRegisterResponse,
  OrderRegisterQuery,
  OrderRegisterExportFile,
  VatReconciliationResponse,
} from "@lekhaly/ui";

type RegisterQuery = { from?: string; to?: string; page: number; pageSize: number; q?: string; partyId?: string; status?: string; minAmount?: string; maxAmount?: string };

import type {
  LedgerBookReport, LedgerReportExportFile, LedgerReportExportQuery, LedgerReportKind, LedgerReportQuery, VoucherReport,
  TradingExportQuery, TradingQuery, TradingReport
} from "@lekhaly/ui";

export async function getLedgerBookReport(kind: LedgerReportKind, query: LedgerReportQuery) {
  if (!["general", "cash", "bank"].includes(kind)) {
    return apiRequest<VoucherReport>({ method: "GET", path: `/reports/voucher-registers/${kind}`, query });
  }
  return apiRequest<LedgerBookReport>({ method: "GET", path: `/reports/ledger-books/${kind}`, query });
}

export async function exportLedgerBookReport(
  kind: LedgerReportKind,
  body: LedgerReportExportQuery,
  stepUpToken?: string
) {
  const path = !["general", "cash", "bank"].includes(kind)
    ? `/reports/voucher-registers/${kind}/export`
    : `/reports/ledger-books/${kind}/export`;
  return apiRequest<LedgerReportExportFile>({
    method: "POST",
    path,
    body,
    ...(stepUpToken ? { auth: false, headers: { Authorization: `Bearer ${stepUpToken}` } } : {}),
  });
}

export async function getTradingAccount(query: TradingQuery) {
  return apiRequest<TradingReport>({ method: "GET", path: "/reports/trading-account", query });
}

export async function exportTradingAccount(body: TradingExportQuery, stepUpToken?: string) {
  return apiRequest<{ contentBase64: string; contentType: string; fileName: string }>({
    method: "POST",
    path: "/reports/trading-account/export",
    body,
    ...(stepUpToken ? { auth: false, headers: { Authorization: `Bearer ${stepUpToken}` } } : {}),
  });
}

export async function getSalesRegister(params: RegisterQuery) {
  return apiRequest<SalesRegisterResponse>({
    method: "GET",
    path: "/reports/sales/register",
    query: params,
  });
}

export async function getOrderRegister(kind: "sales" | "purchase", params: OrderRegisterQuery) {
  return apiRequest<OrderRegisterResponse>({ method: "GET", path: `/reports/orders/${kind}`, query: params });
}

export async function exportOrderRegister(kind: "sales" | "purchase", body: Omit<OrderRegisterQuery, "page" | "pageSize"> & { format: "csv" | "xlsx" | "pdf" }, stepUpToken?: string) {
  return apiRequest<OrderRegisterExportFile>({ method: "POST", path: `/reports/orders/${kind}/export`, body,
    ...(stepUpToken ? { auth: false, headers: { Authorization: `Bearer ${stepUpToken}` } } : {}) });
}

export async function getSalesReturnRegister(params: RegisterQuery) {
  return apiRequest<SalesRegisterResponse>({
    method: "GET",
    path: "/reports/sales/returns",
    query: params,
  });
}

export async function exportSalesRegister(register: "register" | "returns", body: Omit<RegisterQuery, "page" | "pageSize"> & { format: "csv" | "xlsx" | "pdf" }, stepUpToken?: string) {
  return apiRequest<{ contentBase64: string; contentType: string; fileName: string }>({ method: "POST", path: `/reports/sales/${register}/export`, body,
    ...(stepUpToken ? { auth: false, headers: { Authorization: `Bearer ${stepUpToken}` } } : {}) });
}

export async function getPurchaseRegister(params: RegisterQuery) {
  return apiRequest<PurchaseRegisterResponse>({
    method: "GET",
    path: "/reports/purchases/register",
    query: params,
  });
}

export async function getPurchaseReturnRegister(params: RegisterQuery) {
  return apiRequest<PurchaseRegisterResponse>({
    method: "GET",
    path: "/reports/purchases/returns",
    query: params,
  });
}

export async function exportPurchaseRegister(register: "register" | "returns", body: Omit<RegisterQuery, "page" | "pageSize"> & { format: "csv" | "xlsx" | "pdf" }, stepUpToken?: string) {
  return apiRequest<{ contentBase64: string; contentType: string; fileName: string }>({ method: "POST", path: `/reports/purchases/${register}/export`, body,
    ...(stepUpToken ? { auth: false, headers: { Authorization: `Bearer ${stepUpToken}` } } : {}) });
}

export async function getCashBankMovements(params: AccountSummaryQuery) {
  return apiRequest<AccountSummaryResponse>({
    method: "GET",
    path: "/reports/cash-bank-movements",
    query: params,
  });
}

export async function exportCashBankMovements(body: AccountSummaryExportQuery, stepUpToken?: string) {
  return apiRequest<AccountSummaryExportFile>({
    method: "POST",
    path: "/reports/cash-bank-movements/export",
    body,
    ...(stepUpToken ? { auth: false, headers: { Authorization: `Bearer ${stepUpToken}` } } : {}),
  });
}

export async function getOpeningBalances(params: AccountSummaryQuery) {
  return apiRequest<AccountSummaryResponse>({
    method: "GET",
    path: "/reports/opening-balances",
    query: params,
  });
}

export async function exportOpeningBalances(body: AccountSummaryExportQuery, stepUpToken?: string) {
  return apiRequest<AccountSummaryExportFile>({ method: "POST", path: "/reports/opening-balances/export", body,
    ...(stepUpToken ? { auth: false, headers: { Authorization: `Bearer ${stepUpToken}` } } : {}) });
}

export async function exportExpenseDetails(body: { from?: string; fromBs?: string; to?: string; toBs?: string; view?: "both" | "income" | "expense"; format: "csv" | "xlsx" | "pdf" }, stepUpToken?: string) {
  return apiRequest<AccountSummaryExportFile>({ method: "POST", path: "/reports/expenses-details/export", body,
    ...(stepUpToken ? { auth: false, headers: { Authorization: `Bearer ${stepUpToken}` } } : {}) });
}

export async function getVatReconciliation(params: { from?: string; to?: string }) {
  return apiRequest<VatReconciliationResponse>({
    method: "GET",
    path: "/reports/vat-reconciliation",
    query: params,
  });
}

export async function exportVatReconciliation(body: { from?: string; to?: string; accountId?: string; status?: string; format: "csv" | "xlsx" | "pdf" }, stepUpToken?: string) {
  return apiRequest<{ contentBase64: string; contentType: string; fileName: string }>({ method: "POST", path: "/reports/vat-reconciliation/export", body,
    ...(stepUpToken ? { auth: false, headers: { Authorization: `Bearer ${stepUpToken}` } } : {}) });
}

export async function getTrialBalance(params?: TrialBalanceReportParams) {
  return apiRequest<TrialBalanceReportResponse>({
    method: "GET",
    path: "/reports/trial-balance",
    query: params,
  });
}

export async function getProfitLoss(params?: Record<string, any>) {
  return apiRequest<ProfitLossReportResponse>({
    method: "GET",
    path: "/reports/profit-loss",
    query: params,
  });
}

export async function getBalanceSheet(params?: BalanceSheetReportParams) {
  return apiRequest<BalanceSheetReportResponse>({
    method: "GET",
    path: "/reports/balance-sheet",
    query: params,
  });
}

export async function getPartyAging(params?: Record<string, any>) {
  return apiRequest<any>({
    method: "GET",
    path: "/reports/party-aging",
    query: params,
  });
}

export async function getInventoryReconciliation() {
  return apiRequest<any>({ method: "GET", path: "/reports/inventory-reconciliation", query: { page: 1, pageSize: 1 } });
}

export async function getLedger(params?: Record<string, any>) {
  return apiRequest<any>({
    method: "GET",
    path: "/reports/ledger",
    query: params,
  });
}

export async function getCashFlow(params: CashFlowQuery) {
  return apiRequest<CashFlowReportResult>({
    method: "GET",
    path: "/reports/cash-flow",
    query: params,
  });
}

export async function getChangesInEquity(params?: Record<string, any>) {
  return apiRequest<any>({ method: "GET", path: "/reports/changes-in-equity", query: params });
}

export async function exportChangesInEquity(body: Record<string, any>, stepUpToken?: string) {
  return apiRequest<{ contentBase64: string; contentType: string; fileName: string }>({ method: "POST", path: "/reports/changes-in-equity/export", body,
    ...(stepUpToken ? { auth: false, headers: { Authorization: `Bearer ${stepUpToken}` } } : {}) });
}

export async function getSalesProfitability(params: Record<string, any>) {
  return apiRequest<any>({ method: "GET", path: "/reports/sales/profitability", query: params });
}

export async function exportSalesProfitability(body: Record<string, any>, stepUpToken?: string) {
  return apiRequest<{ contentBase64: string; contentType: string; fileName: string }>({ method: "POST", path: "/reports/sales/profitability/export", body,
    ...(stepUpToken ? { auth: false, headers: { Authorization: `Bearer ${stepUpToken}` } } : {}) });
}

export async function exportCashFlow(body: CashFlowQuery & { format: "csv" | "xlsx" | "pdf" }, stepUpToken?: string) {
  return apiRequest<{ contentBase64: string; contentType: string; fileName: string }>({
    method: "POST",
    path: "/reports/cash-flow/export",
    body,
    ...(stepUpToken ? { auth: false, headers: { Authorization: `Bearer ${stepUpToken}` } } : {}),
  });
}

export async function exportReport(body: Record<string, any>) {
  return apiRequest<any>({
    method: "POST",
    path: "/reports/export",
    body,
  });
}

export async function getDashboardStats(params?: { calendar?: string }) {
  return apiRequest<any>({
    method: "GET",
    path: "/reports/dashboard/stats",
    query: params,
  });
}

export async function getDashboardCharts() {
  return apiRequest<any>({
    method: "GET",
    path: "/reports/dashboard/charts",
  });
}
