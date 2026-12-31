// apps/web/src/lib/api/accounts.ts

import { apiRequest } from "./client";
import type { AccountClassifications, BalanceSheetClass } from "@lekhaly/ui";

export function getAccountClassifications() {
  return apiRequest<AccountClassifications>({ method: "GET", path: "/accounts/balance-sheet-classifications" });
}

export async function setBalanceSheetClass(accountId: string, balanceSheetClass: BalanceSheetClass | null) {
  return apiRequest({ method: "PUT", path: `/accounts/${encodeURIComponent(accountId)}`, body: { balanceSheetClass } });
}

export type AccountType = "asset" | "liability" | "equity" | "income" | "expense";
export type AccountTypeOption = { value: AccountType; label: string };

export const FALLBACK_ACCOUNT_TYPE_OPTIONS: AccountTypeOption[] = [
  { value: "asset", label: "Assets" },
  { value: "liability", label: "Liabilities" },
  { value: "equity", label: "Equity" },
  { value: "income", label: "Income" },
  { value: "expense", label: "Expenses" },
];

export type AccountRecord = {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  controlPurpose?: "general" | "general_asset" | "general_liability" | "general_income" | "general_expense" | "cash" | "bank" | "inventory" | "fixed_asset" | "trade_receivable" | "trade_payable" | "customer_advance" | "supplier_advance" | "opening_balance_adjustment";
  purposeOverride?: boolean;
  isActive?: boolean;
  isPostable?: boolean;
  isGroup?: boolean;
  isContra?: boolean;
  tdsApplicable?: boolean;
  tdsRuleId?: string | null;
  level?: number;
  parentId?: string | null;
  direct_balance?: number;
  total_balance?: number;
  closingBalance?: number | string;
};

export async function listAccounts(params?: { type?: string; isActive?: boolean; q?: string; skip?: number; take?: number; includeBalance?: boolean }) {
  return apiRequest<AccountRecord[]>({
    method: "GET",
    path: "/accounts",
    query: params,
  });
}

export async function getAccountSummary() {
  return apiRequest<AccountRecord[]>({
    method: "GET",
    path: "/accounts/tree/summary",
  });
}

export async function getAccountTypes() {
  return apiRequest<AccountTypeOption[]>({
    method: "GET",
    path: "/accounts/types",
  });
}

