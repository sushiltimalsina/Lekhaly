// apps/web/src/lib/api/reports.ts
import { apiRequest } from "./client";
import type {
  CashFlowQuery,
  CashFlowReportResult,
  AccountSummaryQuery,
  AccountSummaryResponse,
  PurchaseRegisterResponse,
  SalesRegisterResponse,
  VatReconciliationResponse,
} from "@lekhaly/ui";

type RegisterQuery = { from?: string; to?: string; page: number; pageSize: number };

export async function getSalesRegister(params: RegisterQuery) {
  return apiRequest<SalesRegisterResponse>({
    method: "GET",
    path: "/reports/sales/register",
    query: params,
  });
}

export async function getSalesReturnRegister(params: RegisterQuery) {
  return apiRequest<SalesRegisterResponse>({
    method: "GET",
    path: "/reports/sales/returns",
    query: params,
  });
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

export async function getCashFlow(params: CashFlowQuery) {
  return apiRequest<CashFlowReportResult>({
    method: "GET",
    path: "/reports/cash-flow",
    query: params,
  });
}

export async function getCashBankMovements(params: AccountSummaryQuery) {
  return apiRequest<AccountSummaryResponse>({
    method: "GET",
    path: "/reports/cash-bank-movements",
    query: params,
  });
}

export async function getOpeningBalances(params: AccountSummaryQuery) {
  return apiRequest<AccountSummaryResponse>({
    method: "GET",
    path: "/reports/opening-balances",
    query: params,
  });
}

export async function getVatReconciliation(params: { from?: string; to?: string }) {
  return apiRequest<VatReconciliationResponse>({
    method: "GET",
    path: "/reports/vat-reconciliation",
    query: params,
  });
}

export async function getTrialBalance(params?: Record<string, any>) {
  return apiRequest<any>({
    method: "GET",
    path: "/reports/trial-balance",
    query: params,
  });
}

export async function getProfitLoss(params?: Record<string, any>) {
  return apiRequest<any>({
    method: "GET",
    path: "/reports/profit-loss",
    query: params,
  });
}

export async function getBalanceSheet(params?: Record<string, any>) {
  return apiRequest<any>({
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

export async function getLedger(params?: Record<string, any>) {
  return apiRequest<any>({
    method: "GET",
    path: "/reports/ledger",
    query: params,
  });
}

export async function getStockSummary(params?: Record<string, any>) {
  return apiRequest<any>({
    method: "GET",
    path: "/reports/stock-summary",
    query: params,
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
