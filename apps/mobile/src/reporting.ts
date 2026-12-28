import NepaliDateImport from "nepali-date-converter";

type NepaliDateInstance = { format: (format: string, locale: "en" | "np") => string };
type NepaliDateConstructor = {
  new (): NepaliDateInstance;
  new (value: Date): NepaliDateInstance;
  new (year: number, month: number, day: number): NepaliDateInstance;
};
const NepaliDateImportValue = NepaliDateImport as unknown;
const NepaliDateExport = (NepaliDateImportValue as { default?: unknown }).default;
const NepaliDate = (typeof NepaliDateExport === "function"
  ? NepaliDateExport
  : NepaliDateImportValue) as NepaliDateConstructor;

export type ReportKind =
  | "trading-account" | "profit-loss" | "balance-sheet" | "trial-balance" | "cash-flow"
  | "general-ledger" | "cash-book" | "bank-book" | "day-book"
  | "receipt-register" | "payment-register" | "contra-register" | "journal-register" | "reversal-register" | "voided-vouchers" | "unposted-vouchers"
  | "sales-register" | "purchase-register" | "sales-return-register" | "purchase-return-register"
  | "sales-order-register" | "purchase-order-register"
  | "customer-outstanding" | "supplier-outstanding" | "party-aging"
  | "stock-summary" | "stock-ledger" | "stock-valuation" | "vat-summary" | "tds-register" | "tds-reconciliation"
  | "ledger" | "vat";

export type ReportCategory = "Financial statements" | "Accounting books" | "Sales reports" | "Purchase reports" | "Voucher registers" | "Transaction registers" |
  "Party reports" | "Inventory reports" | "Tax reports" | "Additional reports";
export type ReportFormat = "pdf" | "csv" | "xlsx";
export type ReportCalendar = "AD" | "BS";

export type ReportFilters = {
  from?: string;
  to?: string;
  partyId?: string;
  status?: string;
  accountId?: string;
  itemId?: string;
  warehouseId?: string;
  page?: number;
  pageSize?: number;
  q?: string;
  minAmount?: string;
  maxAmount?: string;
  fiscalPeriod?: "current" | "previous";
  fiscalSessionId?: string;
  voucherType?: string;
  sortBy?: "narration" | "entry" | "voucher";
  sortDirection?: "asc" | "desc";
};

export type ReportDefinition = {
  key: ReportKind;
  title: string;
  detail: string;
  category: ReportCategory;
};

export const reportDefinitions: ReportDefinition[] = [
  { key: "trading-account", title: "Trading account", detail: "Gross sales, adjustments, cost of sales and gross profit", category: "Financial statements" },
  { key: "profit-loss", title: "Profit & loss", detail: "Income, expenses and net profit", category: "Financial statements" },
  { key: "balance-sheet", title: "Balance sheet", detail: "Assets, liabilities and equity as of a date", category: "Financial statements" },
  { key: "trial-balance", title: "Trial balance", detail: "Opening, movement and closing debits and credits", category: "Financial statements" },
  { key: "cash-flow", title: "Cash flow statement", detail: "Direct cash movements and reconciliation", category: "Financial statements" },
  { key: "general-ledger", title: "General Ledger", detail: "Posted account entries and running balances", category: "Accounting books" },
  { key: "cash-book", title: "Cash Book", detail: "Cash-account postings and running balances", category: "Accounting books" },
  { key: "bank-book", title: "Bank Book", detail: "Bank-account postings and running balances", category: "Accounting books" },
  { key: "day-book", title: "Day Book", detail: "Posted vouchers by accounting date", category: "Accounting books" },
  { key: "sales-register", title: "Sales Register", detail: "Posted sales and effective reversals", category: "Sales reports" },
  { key: "sales-return-register", title: "Sales Return Register", detail: "Posted sales returns and reversals", category: "Sales reports" },
  { key: "purchase-register", title: "Purchase Register", detail: "Posted purchases, VAT and supplier details", category: "Purchase reports" },
  { key: "purchase-return-register", title: "Purchase Return Register", detail: "Posted purchase returns, stock mode and VAT", category: "Purchase reports" },
  { key: "sales-order-register", title: "Sales Order Register", detail: "Sales orders, fulfillment status and order value", category: "Sales reports" },
  { key: "purchase-order-register", title: "Purchase Order Register", detail: "Purchase orders, receipt status and order value", category: "Purchase reports" },
  { key: "receipt-register", title: "Receipt Register", detail: "Posted receipt vouchers", category: "Voucher registers" },
  { key: "payment-register", title: "Payment Register", detail: "Posted payment vouchers", category: "Voucher registers" },
  { key: "contra-register", title: "Contra Register", detail: "Posted cash and bank transfers", category: "Voucher registers" },
  { key: "journal-register", title: "Journal Register", detail: "Posted journal vouchers", category: "Voucher registers" },
  { key: "reversal-register", title: "Reversal Register", detail: "Posted reversals and source references", category: "Voucher registers" },
  { key: "voided-vouchers", title: "Voided Vouchers", detail: "Voided voucher history", category: "Voucher registers" },
  { key: "unposted-vouchers", title: "Unposted Vouchers", detail: "Draft and pending-post vouchers excluded from financial totals", category: "Voucher registers" },
  { key: "customer-outstanding", title: "Customer Outstanding", detail: "Gross receivables, overdue, credits and advances", category: "Party reports" },
  { key: "supplier-outstanding", title: "Supplier Outstanding", detail: "Gross payables, overdue, credits and advances", category: "Party reports" },
  { key: "party-aging", title: "Party Aging", detail: "Separate receivable and payable aging by party", category: "Party reports" },
  { key: "stock-summary", title: "Stock Summary", detail: "Server quantities, movements and availability", category: "Inventory reports" },
  { key: "stock-ledger", title: "Stock Ledger", detail: "Item movement history from the stock ledger", category: "Inventory reports" },
  { key: "stock-valuation", title: "Stock Valuation", detail: "Current server-valued on-hand quantities and costs", category: "Inventory reports" },
  { key: "vat-summary", title: "VAT Summary", detail: "Recorded sales VAT, purchase VAT and net VAT", category: "Tax reports" },
  { key: "tds-register", title: "TDS Register", detail: "Posted withholding entries, parties, bases and mapped ledgers", category: "Tax reports" },
  { key: "tds-reconciliation", title: "TDS Reconciliation", detail: "Withholding and remittance registers compared with mapped GL accounts", category: "Tax reports" },
  { key: "ledger", title: "Party or Account Ledger", detail: "Transactions for one party or account", category: "Additional reports" },
  { key: "vat", title: "VAT Register", detail: "Posted taxable activity and recorded VAT", category: "Additional reports" }
];

export type MobileReportRequest = {
  path: string;
  query: Record<string, string>;
};

function voucherRegisterPath(report: ReportKind): string | null {
  const paths: Partial<Record<ReportKind, string>> = {
    "receipt-register": "receipt", "payment-register": "payment", "contra-register": "contra",
    "journal-register": "journal", "reversal-register": "reversal", "voided-vouchers": "voided",
    "unposted-vouchers": "unposted"
  };
  return paths[report] ?? null;
}

function periodQuery(calendar: ReportCalendar, filters: ReportFilters) {
  const query: Record<string, string> = {};
  const fromKey = calendar === "BS" ? "fromBs" : "from";
  const toKey = calendar === "BS" ? "toBs" : "to";
  const toBs = (value: string) => new NepaliDate(new Date(`${value}T12:00:00.000Z`)).format("YYYY-MM-DD", "en");
  if (filters.from) query[fromKey] = calendar === "BS" ? toBs(filters.from) : filters.from;
  if (filters.to) query[toKey] = calendar === "BS" ? toBs(filters.to) : filters.to;
  return query;
}

export function buildReportRequest(report: ReportKind, calendar: ReportCalendar, filters: ReportFilters = {}): MobileReportRequest {
  const query = periodQuery(calendar, filters);
  if (filters.page) query.page = String(filters.page);
  if (filters.pageSize) query.pageSize = String(filters.pageSize);
  if (filters.q?.trim()) query.q = filters.q.trim();
  if (filters.minAmount?.trim()) query.minAmount = filters.minAmount.trim();
  if (filters.maxAmount?.trim()) query.maxAmount = filters.maxAmount.trim();
  if (filters.fiscalSessionId) query.fiscalSessionId = filters.fiscalSessionId;
  if (filters.status) query.status = filters.status;
  if (filters.voucherType) query.voucherType = filters.voucherType;
  if (filters.sortBy) query.sortBy = filters.sortBy;
  if (filters.sortDirection) query.sortDirection = filters.sortDirection;

  if (report === "balance-sheet" || report === "party-aging" ||
      report === "customer-outstanding" || report === "supplier-outstanding") {
    delete query.from;
    delete query.fromBs;
    delete query.to;
    delete query.toBs;
    if (filters.to) query[calendar === "BS" ? "asOfBs" : "asOf"] = calendar === "BS"
      ? new NepaliDate(new Date(`${filters.to}T12:00:00.000Z`)).format("YYYY-MM-DD", "en")
      : filters.to;
  }
  if ((report === "trading-account" || report === "profit-loss") && filters.fiscalPeriod &&
      !query.from && !query.fromBs && !query.to && !query.toBs) {
    query.fiscalPeriod = filters.fiscalPeriod;
  }
  if (report === "trading-account") query.compare = "true";

  if (report === "customer-outstanding" || report === "supplier-outstanding") {
    return { path: "/reports/party-aging", query };
  }

  if (report === "day-book") return { path: "/reports/voucher-registers/day-book", query };
  const register = voucherRegisterPath(report);
  if (register) {
    if (filters.partyId) query.partyId = filters.partyId;
    return { path: `/reports/voucher-registers/${register}`, query };
  }
  if (report === "general-ledger" || report === "cash-book" || report === "bank-book") {
    if (filters.accountId) query.accountId = filters.accountId;
    if (filters.partyId) query.partyId = filters.partyId;
    const book = report === "general-ledger" ? "general" : report === "cash-book" ? "cash" : "bank";
    return { path: `/reports/ledger-books/${book}`, query };
  }
  if (report === "sales-register" || report === "sales-return-register") {
    if (filters.partyId) query.partyId = filters.partyId;
    return { path: `/reports/sales/${report === "sales-register" ? "register" : "returns"}`, query };
  }
  if (report === "purchase-register" || report === "purchase-return-register") {
    if (filters.partyId) query.partyId = filters.partyId;
    return { path: `/reports/purchases/${report === "purchase-register" ? "register" : "returns"}`, query };
  }
  if (report === "sales-order-register" || report === "purchase-order-register") {
    if (filters.partyId) query.partyId = filters.partyId;
    if (filters.status) query.status = filters.status;
    return { path: `/reports/orders/${report === "sales-order-register" ? "sales" : "purchase"}`, query };
  }
  if (report === "stock-ledger") {
    if (filters.itemId) query.itemId = filters.itemId;
    if (filters.warehouseId) query.warehouseId = filters.warehouseId;
    return { path: "/reports/stock/ledger", query };
  }
  if (report === "stock-summary") {
    if (filters.itemId) query.itemId = filters.itemId;
    if (filters.warehouseId) query.warehouseId = filters.warehouseId;
    return { path: "/reports/stock/summary", query };
  }
  if (report === "stock-valuation") {
    const valuationQuery: Record<string, string> = {};
    const asOf = calendar === "BS" ? query.toBs : query.to;
    if (asOf) valuationQuery[calendar === "BS" ? "asOfBs" : "asOf"] = asOf;
    if (filters.itemId) valuationQuery.itemId = filters.itemId;
    if (filters.warehouseId) valuationQuery.warehouseId = filters.warehouseId;
    if (filters.q?.trim()) valuationQuery.q = filters.q.trim();
    return { path: "/inventory/valuation", query: valuationQuery };
  }
  if (report === "vat") return { path: "/taxes/reports/vat", query };
  if (report === "vat-summary") return { path: "/taxes/reports/vat/summary", query };
  if (report === "tds-register") return { path: "/taxes/reports/withholding/register", query };
  if (report === "tds-reconciliation") return { path: "/taxes/reports/withholding/reconciliation", query };
  if (report === "ledger") {
    if (filters.partyId) query.partyId = filters.partyId;
    if (filters.accountId) query.accountId = filters.accountId;
    return { path: "/reports/ledger", query };
  }
  return { path: `/reports/${report}`, query };
}

export type MobileReportExportRequest = {
  path: string;
  body: Record<string, string | boolean>;
  query?: Record<string, string>;
  format: ReportFormat;
};

const financialExportReports = new Set<ReportKind>([
  "profit-loss", "balance-sheet", "trial-balance", "party-aging", "ledger",
  "customer-outstanding", "supplier-outstanding"
]);

export function supportedReportFormats(report: ReportKind, calendar: ReportCalendar = "AD"): ReportFormat[] {
  if (report === "stock-summary") return ["pdf", "csv", "xlsx"];
  if (["trading-account", "cash-flow", "day-book", "general-ledger", "cash-book", "bank-book", "receipt-register", "payment-register", "contra-register", "journal-register", "reversal-register", "voided-vouchers", "unposted-vouchers"].includes(report)) {
    return ["pdf", "csv", "xlsx"];
  }
  if ([
    "sales-register", "purchase-register", "sales-return-register",
    "purchase-return-register", "stock-ledger", "stock-valuation"
    , "sales-order-register", "purchase-order-register"
  ].includes(report)) {
    return ["pdf", "csv", "xlsx"];
  }
  if (financialExportReports.has(report)) return ["pdf", "csv", "xlsx"];
  return [];
}

export function buildReportExportRequest(
  report: ReportKind,
  calendar: ReportCalendar,
  filters: ReportFilters,
  format: ReportFormat
): MobileReportExportRequest | null {
  if (!supportedReportFormats(report, calendar).includes(format)) return null;
  const { query } = buildReportRequest(report, calendar, filters);
  if (report === "stock-valuation") {
    const body: Record<string, string | boolean> = { format };
    const asOf = calendar === "BS" ? query.asOfBs : query.asOf;
    if (asOf) body[calendar === "BS" ? "asOfBs" : "asOf"] = asOf;
    if (filters.warehouseId) body.warehouseId = filters.warehouseId;
    if (filters.itemId) body.itemId = filters.itemId;
    if (filters.q?.trim()) body.q = filters.q.trim();
    return { path: "/inventory/valuation/export", body, format };
  }
  const body: Record<string, string | boolean> = { format };
  if (report === "cash-flow" || report === "trading-account" || report === "day-book" || voucherRegisterPath(report) ||
      report === "general-ledger" || report === "cash-book" || report === "bank-book" ||
      report === "sales-register" || report === "purchase-register" ||
      report === "sales-return-register" || report === "purchase-return-register" ||
      report === "sales-order-register" || report === "purchase-order-register" ||
      report === "stock-ledger" || report === "stock-summary") {
    Object.assign(body, query);
  } else {
    body.report = report === "customer-outstanding" || report === "supplier-outstanding"
      ? "party-aging"
      : report;
    Object.assign(body, query);
  }
  if (report === "trial-balance") body.allColumns = true;
  if (report === "balance-sheet") {
    body.showZero = true;
    body.includeInactive = true;
  }

  const path = report === "cash-flow" ? "/reports/cash-flow/export"
    : report === "trading-account" ? "/reports/trading-account/export"
      : report === "day-book" ? "/reports/voucher-registers/day-book/export"
        : voucherRegisterPath(report) ? `/reports/voucher-registers/${voucherRegisterPath(report)}/export`
        : report === "general-ledger" || report === "cash-book" || report === "bank-book"
          ? `/reports/ledger-books/${report === "general-ledger" ? "general" : report === "cash-book" ? "cash" : "bank"}/export`
          : report === "sales-register" || report === "sales-return-register"
            ? `/reports/sales/${report === "sales-register" ? "register" : "returns"}/export`
            : report === "purchase-register" || report === "purchase-return-register"
              ? `/reports/purchases/${report === "purchase-register" ? "register" : "returns"}/export`
              : report === "sales-order-register" || report === "purchase-order-register"
                ? `/reports/orders/${report === "sales-order-register" ? "sales" : "purchase"}/export`
              : report === "stock-ledger" ? "/reports/stock/ledger/export"
                : report === "stock-summary" ? "/reports/stock/summary/export"
          : "/reports/export";
  return { path, body, format };
}

export function selectOutstandingRows(rows: Record<string, any>[], report: ReportKind) {
  if (report === "customer-outstanding") return rows.filter((row) =>
    Number(row.receivable?.grossOutstanding ?? row.receivable?.controlBalance ?? 0) !== 0 ||
    Number(row.customerAdvanceBalance ?? 0) !== 0
  );
  if (report === "supplier-outstanding") return rows.filter((row) =>
    Number(row.payable?.grossOutstanding ?? row.payable?.controlBalance ?? 0) !== 0 ||
    Number(row.supplierAdvanceBalance ?? 0) !== 0
  );
  return rows;
}

export function reportSearchMatches(title: string, detail: string, search: string) {
  const term = search.trim().toLocaleLowerCase();
  return !term || `${title} ${detail}`.toLocaleLowerCase().includes(term);
}

const knownReportKinds = new Set(reportDefinitions.map(({ key }) => key));

export function parseReportShortcuts(value: string | null): { favorites: ReportKind[]; recent: ReportKind[] } {
  if (!value) return { favorites: [], recent: [] };
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return { favorites: [], recent: [] };
    const data = parsed as { favorites?: unknown; recent?: unknown };
    const valid = (items: unknown) => Array.isArray(items)
      ? [...new Set(items.filter((item): item is ReportKind => typeof item === "string" && knownReportKinds.has(item as ReportKind)))]
      : [];
    return { favorites: valid(data.favorites), recent: valid(data.recent).slice(0, 8) };
  } catch {
    return { favorites: [], recent: [] };
  }
}

