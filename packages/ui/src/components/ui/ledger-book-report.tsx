import * as React from "react";
import { BookOpen, CalendarDays, ChevronDown, Download, Landmark, Printer, Settings2, X, TrendingDown, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import { DocumentRegisterReport, fetchAllRegisterRows, formatReportAmount, type RegisterReportColumn, type ReportMetadata } from "./document-register-report";
import { transactionReportIcons, voucherRegisterIcons } from "../../lib/transaction-report-icons";
import { useReportDownload } from "./report-download";
import { Button } from "./button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";

export type LedgerReportKind = "day-book" | "general" | "cash" | "bank" | "receipt" | "payment" | "contra" | "journal" | "reversal" | "voided" | "unposted";
type LedgerReportFilters = { from?: string; to?: string; fiscalSessionId?: string; voucherType?: string; accountId?: string; partyId?: string; status?: string; minAmount?: string; maxAmount?: string; sortBy?: "narration" | "entry" | "voucher"; sortDirection?: "asc" | "desc"; q?: string };
export type LedgerReportQuery = LedgerReportFilters & { page: number; pageSize: number };
export type LedgerReportExportQuery = LedgerReportFilters & { format: "csv" | "xlsx" | "pdf" };
export type LedgerReportExportFile = { contentBase64: string; contentType: string; fileName: string };
export type BankBookDateFilters = { from?: string; to?: string; q?: string; partyId?: string; status?: string };
type Source = {
  id: string;
  voucherNumber: string | null;
  voucherType: string;
  accountingDate: string;
  status: string;
  partyName: string | null;
  reversalOfVoucherId: string | null;
  reversalVoucherId?: string | null;
  referenceNo?: string | null;
  memo?: string | null;
  invoiceNumber?: string | null;
  additionalNote?: string | null;
  postedAt?: string | null;
  voidedAt?: string | null;
  termsText?: string | null;
  paymentMethod?: string | null;
  vendorInvoiceNo?: string | null;
  dueDate?: string | null;
  returnReason?: string | null;
  supplierCreditNoteNo?: string | null;
  purchaseDocumentKind?: string | null;
  purchaseType?: string | null;
  customsDeclarationNo?: string | null;
  vendorInvoiceDate?: string | null;
  supplierCreditNoteDate?: string | null;
  customsDeclarationDate?: string | null;
  documentCurrency?: string | null;
  documentExchangeRate?: string | number | null;
  originalPurchaseId?: string | null;
  originalInvoiceId?: string | null;
  dueDateBs?: string | null;
};
type Movements = { debit: string; credit: string };
type CommonReport = {
  metadata: ReportMetadata;
  pagination: { page: number; pageSize: number; total: number };
};
export type VoucherReport = CommonReport & {
  register: string;
  rows: Array<Source & Movements>;
  totals: Movements | null;
};
export type LedgerBookReport = CommonReport & {
  book: "general" | "cash" | "bank";
  bankAccounts?: Array<{ id: string; code: string; name: string; bankName?: string | null; isActive: boolean }>;
  cashAccounts?: Array<{ id: string; code: string; name: string; isActive: boolean }>;
  fiscalSessions?: Array<{ id: string; name: string; startDate: string; endDate: string; isLocked: boolean }>;
  voucherTypes?: string[];
  accountSummaries?: Array<{
    id: string; code: string; name: string; bankName?: string | null; isActive: boolean;
    openingBalance: string; debit: string; credit: string; closingBalance: string;
  }>;
  rows: Array<Movements & {
    id: string;
    lineNo?: number;
    description?: string | null;
    account: { id: string; code: string; name: string };
    runningBalance: string;
    party: { name: string } | null;
    source: Source;
  }>;
  totals: Movements & { openingBalance: string; closingBalance: string };
  matchedTotals?: Movements;
};

const titles: Record<LedgerReportKind, string> = {
  "day-book": "Day Book", general: "General Ledger", cash: "Cash Book", bank: "Bank Book",
  receipt: "Receipt Register", payment: "Payment Register", contra: "Contra Register", journal: "Journal Register",
  reversal: "Reversal Register", voided: "Voided Vouchers", unposted: "Unposted Vouchers"
};
const isVoucherRegister = (kind: LedgerReportKind) => !["general", "cash", "bank"].includes(kind);

const voucherTypeLabels: Record<string, string> = {
  sales_invoice: "Sales Invoice", sales_return: "Sales Return", purchase: "Purchase Invoice",
  purchase_invoice: "Purchase Invoice", purchase_return: "Purchase Return", receipt: "Receipt",
  payment: "Payment", journal: "Journal", opening: "Opening", reversal: "Reversal", contra: "Contra"
};
const displayVoucherType = (type: string) => voucherTypeLabels[type.toLowerCase()] ?? type.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const voucherTypeTone = (type: string) => {
  const value = type.toLowerCase();
  if (value.includes("payment")) return "bg-orange-500/10 text-orange-600 dark:text-orange-400";
  if (value.includes("receipt")) return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";
  if (value.includes("sales_return")) return "bg-red-500/10 text-red-600 dark:text-red-400";
  if (value.includes("sales_invoice")) return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";
  if (value.includes("purchase_return") || value.includes("contra")) return "bg-blue-500/10 text-blue-600 dark:text-blue-400";
  if (value.includes("journal")) return "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400";
  if (value.includes("reversal")) return "bg-red-500/10 text-red-600 dark:text-red-400";
  if (value.includes("opening")) return "bg-violet-500/10 text-violet-600 dark:text-violet-400";
  return "bg-orange-500/10 text-orange-600 dark:text-orange-400";
};
const titleIcons = {
  "day-book": CalendarDays,
  general: BookOpen,
  cash: Wallet,
  bank: Landmark,
  receipt: voucherRegisterIcons.receipt,
  payment: transactionReportIcons.paymentRegister,
  contra: voucherRegisterIcons.contra,
  journal: voucherRegisterIcons.journal,
  reversal: voucherRegisterIcons.reversal,
  voided: voucherRegisterIcons.voided,
  unposted: voucherRegisterIcons.unposted,
} satisfies Record<LedgerReportKind, LucideIcon>;
const initial: LedgerReportQuery = { page: 1, pageSize: 50 };

type ReportRow = Movements & {
  lineId?: string;
  voucherId: string;
  voucherNumber: string;
  accountingDate: string;
  voucherType: string;
  status: string;
  party: { name: string } | null;
  referenceNo?: string | null;
  memo?: string | null;
  invoiceNumber?: string | null;
  additionalNote?: string | null;
  termsText?: string | null;
  paymentMethod?: string | null;
  vendorInvoiceNo?: string | null;
  dueDate?: string | null;
  returnReason?: string | null;
  supplierCreditNoteNo?: string | null;
  purchaseDocumentKind?: string | null;
  purchaseType?: string | null;
  customsDeclarationNo?: string | null;
  vendorInvoiceDate?: string | null;
  supplierCreditNoteDate?: string | null;
  customsDeclarationDate?: string | null;
  postedAt?: string | null;
  voidedAt?: string | null;
  documentCurrency?: string | null;
  documentExchangeRate?: string | number | null;
  originalPurchaseId?: string | null;
  originalInvoiceId?: string | null;
  dueDateBs?: string | null;
  description?: string | null;
  account?: string;
  lineNo?: number;
  runningBalance?: string;
  accountId?: string;
  reversalOfId: string | null;
  reversalId: string | null;
};

function reportRow(source: Source, debit: string, credit: string, description?: string | null): ReportRow {
  return {
    voucherId: source.id, voucherNumber: source.voucherNumber ?? "Voucher",
    accountingDate: source.accountingDate, voucherType: source.voucherType, status: source.status,
    party: source.partyName ? { name: source.partyName } : null,
    reversalOfId: source.reversalOfVoucherId, reversalId: source.reversalVoucherId ?? null, debit, credit,
    referenceNo: source.referenceNo, memo: source.memo, invoiceNumber: source.invoiceNumber,
    additionalNote: source.additionalNote, termsText: source.termsText, paymentMethod: source.paymentMethod,
    vendorInvoiceNo: source.vendorInvoiceNo, dueDate: source.dueDate, returnReason: source.returnReason,
    supplierCreditNoteNo: source.supplierCreditNoteNo, purchaseDocumentKind: source.purchaseDocumentKind,
    purchaseType: source.purchaseType, customsDeclarationNo: source.customsDeclarationNo,
    vendorInvoiceDate: source.vendorInvoiceDate, supplierCreditNoteDate: source.supplierCreditNoteDate,
    customsDeclarationDate: source.customsDeclarationDate, postedAt: source.postedAt, voidedAt: source.voidedAt,
    documentCurrency: source.documentCurrency, documentExchangeRate: source.documentExchangeRate,
    originalPurchaseId: source.originalPurchaseId, originalInvoiceId: source.originalInvoiceId,
    dueDateBs: source.dueDateBs, description
  };
}

export function LedgerBookReportPage({ kind, getReport, exportReport, authorizeExport, headerNavigation, formatDate, formatSecondaryDate, dateInput, currencySymbol, bankBookFilterBar, voucherPath, onVoucherNavigate }: {
  kind: LedgerReportKind;
  getReport: (kind: LedgerReportKind, query: LedgerReportQuery) => Promise<VoucherReport | LedgerBookReport>;
  exportReport: (kind: LedgerReportKind, query: LedgerReportExportQuery, stepUpToken?: string) => Promise<LedgerReportExportFile>;
  authorizeExport: (body: { code: string }) => Promise<{ stepUpToken: string }>;
  headerNavigation?: React.ReactNode;
  formatDate?: (value: string) => string;
  formatSecondaryDate?: (value: string) => string;
  dateInput?: React.ComponentType<{ label: string; value: string; onChange: (value: string) => void }>;
  currencySymbol?: string;
  bankBookFilterBar?: (onChange: (filters: BankBookDateFilters) => void, inlineActions?: React.ReactNode) => React.ReactNode;
  voucherPath?: (id: string) => string;
  onVoucherNavigate?: (id: string) => void;
}) {
  const [filters, setFilters] = React.useState(initial);
  const [bankColumns, setBankColumns] = React.useState(["date", "voucher", "type", "debit", "credit", "balance"]);
  const [dayBookColumns, setDayBookColumns] = React.useState(["date", "voucher", "type", "status", "party", "debit", "credit"]);
  const [generalColumns, setGeneralColumns] = React.useState(["date", "voucher", "type", "account", "debit", "credit", "running"]);
  const [generalDisplay, setGeneralDisplay] = React.useState({ brackets: false, currency: true, secondaryDate: false });
  const [bankOpening, setBankOpening] = React.useState(true);
  const [bankClosing, setBankClosing] = React.useState(true);
  const [bankBrackets, setBankBrackets] = React.useState(false);
  const [bankCurrency, setBankCurrency] = React.useState(true);
  const [bankNonZero, setBankNonZero] = React.useState(false);
  const bankSettings = { opening: bankOpening, closing: bankClosing, brackets: bankBrackets, currency: bankCurrency, nonZero: bankNonZero };
  const [datePreset, setDatePreset] = React.useState("current-fiscal-year");
  const [loaded, setLoaded] = React.useState<{ data: VoucherReport | LedgerBookReport; query: LedgerReportQuery } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const lastRequest = React.useRef(initial);
  const searchTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const exportAction = useReportDownload<LedgerReportExportQuery>(
    (query, token) => exportReport(kind, query, token),
    authorizeExport
  );
  const load = React.useCallback(async (query: LedgerReportQuery) => {
    setLoading(true);
    setError(null);
    lastRequest.current = query;
    try {
      const data = query.pageSize === 0
        ? await fetchAllRegisterRows((next) => getReport(kind, next), query)
        : await getReport(kind, query);
      setLoaded({ data, query });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load the report.");
    } finally {
      setLoading(false);
    }
  }, [getReport, kind]);
  React.useEffect(() => {
    if (kind !== "day-book") { void load(initial); return; }
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const query = { ...initial, from: today, to: today };
    setFilters(query);
    void load(query);
  }, [kind, load]);
  const updateFilter = <K extends keyof LedgerReportQuery>(key: K, value: LedgerReportQuery[K]) => {
    const next = { ...filters, [key]: value, page: 1 };
    setFilters(next);
    void load(next);
  };

  const report = loaded?.data;
  const currency = report?.metadata.currency ?? "";
  const displayCurrency = kind === "bank" || kind === "cash" || kind === "day-book" || kind === "general" ? currencySymbol || currency : currency;
  const isBook = report && "book" in report;
  const rows = isBook ? report.rows.map((row) => ({
    ...reportRow(row.source, row.debit, row.credit, row.description), lineId: row.id,
    account: `${row.account.code} ${row.account.name}`, lineNo: row.lineNo, runningBalance: row.runningBalance,
    accountId: row.account.id,
    party: row.party ?? (row.source.partyName ? { name: row.source.partyName } : null)
  })) : report?.rows.map((row) => reportRow(row, row.debit, row.credit)) ?? [];
  const matched = isBook ? report.matchedTotals : undefined;
  const summary = report ? [
    ...(isBook && (kind === "bank" || kind === "cash") && bankOpening ? [{ label: "Opening Balance", value: bankBalance(report.totals.openingBalance, displayCurrency, { ...bankSettings, currency: false }), currency: bankCurrency ? displayCurrency : "", icon: <Wallet className="h-4 w-4" />, tone: "blue" as const }] : []),
    ...(report.totals ? [
    { label: isBook ? "Period Debit" : "Debit", value: isBook && (kind === "bank" || kind === "cash") ? bankAmount(report.totals.debit, "") : report.totals.debit, currency: isVoucherRegister(kind) ? "" : isBook && (kind === "bank" || kind === "cash") ? bankCurrency ? displayCurrency : "" : kind === "general" ? generalDisplay.currency ? displayCurrency : "" : displayCurrency, icon: <TrendingUp className="h-4 w-4" />, tone: "green" as const },
    { label: isBook ? "Period Credit" : "Credit", value: isBook && (kind === "bank" || kind === "cash") ? bankAmount(report.totals.credit, "") : report.totals.credit, currency: isVoucherRegister(kind) ? "" : isBook && (kind === "bank" || kind === "cash") ? bankCurrency ? displayCurrency : "" : kind === "general" ? generalDisplay.currency ? displayCurrency : "" : displayCurrency, icon: <TrendingDown className="h-4 w-4" />, tone: "red" as const }
    ] : []),
    ...(isBook && (kind === "bank" || kind === "cash") && bankClosing ? [{ label: "Closing Balance", value: bankBalance(report.totals.closingBalance, displayCurrency, { ...bankSettings, currency: false }), currency: bankCurrency ? displayCurrency : "", icon: <Landmark className="h-4 w-4" />, tone: "violet" as const }] : []),
    ...(kind === "general" ? [{ label: "Account Entries", value: String(report?.pagination.total ?? 0), currency: "", icon: <BookOpen className="h-4 w-4" />, tone: "blue" as const, display: "count" as const }] : []),
    ...(isVoucherRegister(kind) ? [{ label: kind === "day-book" ? "Total Entries" : "Vouchers", value: String(report?.pagination.total ?? 0), currency: "", icon: <BookOpen className="h-4 w-4" />, tone: "blue" as const, display: "count" as const }] : []),
    ...(matched ? [
      { label: "Matched Debit", value: matched.debit, currency: displayCurrency },
      { label: "Matched Credit", value: matched.credit, currency: displayCurrency }
    ] : [])
  ] : [];
  const columns: RegisterReportColumn<ReportRow>[] = [
    { key: "date", title: "Accounting Date", render: (row) => <span className="font-semibold">{formatDate?.(row.accountingDate) ?? row.accountingDate}</span> },
    { key: "secondaryDate", title: "Secondary Date", render: (row) => <span className="text-muted-foreground">{formatSecondaryDate?.(row.accountingDate) ?? "—"}</span> },
    { key: "voucher", title: "Voucher", render: (row) => (
      <>
        <a href={voucherPath?.(row.voucherId) ?? `/vouchers/${encodeURIComponent(row.voucherId)}`} className="font-bold text-foreground hover:underline">{row.voucherNumber}</a>
        {row.reversalOfId && <a href={voucherPath?.(row.reversalOfId) ?? `/vouchers/${encodeURIComponent(row.reversalOfId)}`} className="block text-xs text-muted-foreground hover:underline">Original voucher</a>}
        {row.reversalId && <a href={voucherPath?.(row.reversalId) ?? `/vouchers/${encodeURIComponent(row.reversalId)}`} className="block text-xs text-muted-foreground hover:underline">Reversing voucher</a>}
      </>
    ) },
    { key: "type", title: "Voucher Type", render: (row) => { const type = row.reversalOfId ? "reversal" : row.voucherType; return <span className={`inline-flex items-center rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-wide ${voucherTypeTone(type)}`}>{displayVoucherType(type)}</span>; } },
    { key: "lineNo", title: "Voucher Line Number", render: (row) => row.lineNo ?? "—" },
    { key: "status", title: "Status", render: (row) => <span className="font-medium">{row.status === "void" ? "Voided original" : row.status}</span> },
    { key: "party", title: "Party", render: (row) => <span className="font-semibold">{row.party?.name ?? "—"}</span> },
    { key: "invoice", title: "Invoice Number", render: (row) => row.invoiceNumber ?? "—" },
    { key: "vendorInvoiceNo", title: "Supplier Invoice Number", render: (row) => row.vendorInvoiceNo ?? "—" },
    { key: "supplierCreditNoteNo", title: "Supplier Credit Note Number", render: (row) => row.supplierCreditNoteNo ?? "—" },
    { key: "reference", title: "Reference", render: (row) => row.referenceNo ?? "—" },
    { key: "narration", title: "Narration / Short Notes", render: (row) => row.memo ?? "—" },
    { key: "notes", title: "Additional Notes", render: (row) => row.additionalNote ?? "—" },
    { key: "terms", title: "Terms", render: (row) => row.termsText ?? "—" },
    { key: "paymentMethod", title: "Payment Method", render: (row) => row.paymentMethod ?? "—" },
    { key: "dueDate", title: "Due Date", render: (row) => row.dueDate ? (formatDate?.(row.dueDate) ?? row.dueDate) : "—" },
    { key: "dueDateBs", title: "Due Date (Secondary)", render: (row) => row.dueDateBs ?? "—" },
    { key: "returnReason", title: "Return Reason", render: (row) => row.returnReason ?? "—" },
    { key: "documentKind", title: "Purchase Document Kind", render: (row) => row.purchaseDocumentKind ?? "—" },
    { key: "purchaseType", title: "Purchase Type", render: (row) => row.purchaseType ?? "—" },
    { key: "customsReference", title: "Customs Declaration", render: (row) => row.customsDeclarationNo ?? "—" },
    { key: "vendorInvoiceDate", title: "Supplier Invoice Date", render: (row) => row.vendorInvoiceDate ? (formatDate?.(row.vendorInvoiceDate) ?? row.vendorInvoiceDate) : "—" },
    { key: "creditNoteDate", title: "Credit Note Date", render: (row) => row.supplierCreditNoteDate ? (formatDate?.(row.supplierCreditNoteDate) ?? row.supplierCreditNoteDate) : "—" },
    { key: "customsDate", title: "Customs Declaration Date", render: (row) => row.customsDeclarationDate ? (formatDate?.(row.customsDeclarationDate) ?? row.customsDeclarationDate) : "—" },
    { key: "postedAt", title: "Posted At", render: (row) => row.postedAt ? (formatDate?.(row.postedAt) ?? row.postedAt) : "—" },
    { key: "voidedAt", title: "Voided At", render: (row) => row.voidedAt ? (formatDate?.(row.voidedAt) ?? row.voidedAt) : "—" },
    { key: "documentCurrency", title: "Document Currency", render: (row) => row.documentCurrency ?? "—" },
    { key: "exchangeRate", title: "Exchange Rate", align: "right", render: (row) => row.documentExchangeRate ?? "—" },
    { key: "originalDocument", title: "Original Document", render: (row) => row.originalInvoiceId ?? row.originalPurchaseId ?? row.reversalOfId ?? "—" },
    { key: "lineDetails", title: "Line Details", render: (row) => row.description ?? "—" },
    ...(isBook ? [{ key: "account", title: "Account", render: (row: ReportRow) => row.accountId ? <a href={`/reports/ledger?accountId=${encodeURIComponent(row.accountId)}`} className="font-semibold text-primary hover:underline">{row.account}</a> : row.account }] : []),
    { key: "debit", title: "Debit", align: "right", render: (row) => <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">{formatReportAmount(row.debit, kind === "general" && !generalDisplay.currency ? "" : displayCurrency)}</span> },
    { key: "credit", title: "Credit", align: "right", render: (row) => <span className="font-mono font-semibold text-red-500 dark:text-red-400">{formatReportAmount(row.credit, kind === "general" && !generalDisplay.currency ? "" : displayCurrency)}</span> },
    ...(isBook ? [{ key: "running", title: "Running Balance", align: "right" as const,
      render: (row: ReportRow) => kind === "general" ? generalBalance(row.runningBalance ?? "0", displayCurrency, generalDisplay) : formatReportAmount(row.runningBalance ?? "0", currency) }] : [])
  ];
  const showRegisterStatus = kind === "day-book" || kind === "unposted";
  const visibleColumns = isVoucherRegister(kind) ? columns.filter((column) => dayBookColumns.includes(column.key) && (column.key !== "status" || showRegisterStatus)) : kind === "general" ? columns.filter((column) => generalColumns.includes(column.key)) : columns;

  const bankActions = <div className="flex flex-wrap gap-2 print:hidden">
    <Button variant="outline" disabled={!loaded || loading} onClick={() => window.print()}>
      <Printer className="mr-2 h-4 w-4" />Print
    </Button>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button disabled={!loaded || loading || exportAction.busy}>
          <Download className="mr-2 h-4 w-4" />{exportAction.busy ? "Exporting…" : "Export"}<ChevronDown className="ml-2 h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" width={190}>
        {([ ["pdf", "PDF"], ["xlsx", "Excel"], ["csv", "CSV"] ] as const).map(([format, label]) => (
          <DropdownMenuItem key={format} onClick={() => {
            if (!loaded) return;
            const { page: _page, pageSize: _pageSize, ...exportFilters } = loaded.query;
            void exportAction.download({ ...exportFilters, format });
          }}>{label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;

  return <>
    <DocumentRegisterReport title={titles[kind]} titleIcon={titleIcons[kind]} titleIconSize={kind === "bank" ? "card" : "page"} dateInput={dateInput}
    description={kind === "bank" ? "Posted Receipts, Payments, And Transfers By Bank Account." : kind === "cash" ? "Posted Receipts, Payments, And Transfers By Cash Account." : kind === "general" ? "Posted Entries Across All Chart Accounts. Running Balances Are Kept Separately For Each Account; Open An Account Ledger For Its Focused Transaction History." : loaded?.query.q
      ? `Search results for “${loaded.query.q}”`
      : kind === "day-book" ? "Posted vouchers in accounting-date order." : "Posted ledger entries and account balances."}
    headerNavigation={headerNavigation}
    formatDate={formatDate}
    actions={kind === "bank" || kind === "cash" || kind === "day-book" || kind === "general" || isVoucherRegister(kind) ? bankActions : <div className="flex flex-wrap gap-2 print:hidden">
      {(["csv", "xlsx", "pdf"] as const).map((format) => (
        <button key={format} type="button" disabled={!loaded || loading || exportAction.busy}
          onClick={() => loaded && void exportAction.download({ from: loaded.query.from, to: loaded.query.to, q: loaded.query.q, format })}
          className="rounded-lg border border-border px-3 py-2 text-sm capitalize disabled:opacity-60">
          {exportAction.busy ? "Exporting…" : `Export ${format.toUpperCase()}`}
        </button>
      ))}
    </div>}
    metadata={report?.metadata ?? null} rows={rows} columns={visibleColumns} visibleColumnKeys={kind === "general" ? visibleColumns.map((column) => column.key) : undefined} summary={summary} incompleteDocuments={0}
    reportHeading={report && (kind === "bank" || kind === "cash" || kind === "day-book" || kind === "general" || isVoucherRegister(kind)) ? <div className="border-b border-border px-5 py-5 text-center"><div className="text-lg font-semibold">{report.metadata.companyName}</div><div className="mt-1 text-xl font-semibold">{titles[kind]}</div><div className="mt-1 text-sm text-muted-foreground">For the period of {report.metadata.from ? (formatDate?.(report.metadata.from) ?? report.metadata.from) : "the beginning"} to {report.metadata.to ? (formatDate?.(report.metadata.to) ?? report.metadata.to) : "the current date"}</div><div className="mt-2 text-xs text-muted-foreground">{kind === "general" ? "Posted entries across chart accounts · Each account has its own running balance" : isVoucherRegister(kind) ? kind === "unposted" ? "Draft and pending-post vouchers · Excluded from posted financial totals" : `${titles[kind]} · Source records and posted amounts` : `Posted ${kind === "bank" ? "Bank" : "Cash"} Receipts, Payments, And Transfers · Amounts In ${displayCurrency}`}</div></div> : undefined}
    hideDateInputs={kind === "bank" || kind === "cash" || kind === "general" || isVoucherRegister(kind)} hideApplyButton={kind === "bank" || kind === "cash" || kind === "general" || isVoucherRegister(kind)} searchAlignRight={kind === "bank" || kind === "cash" || kind === "general" || isVoucherRegister(kind)} currencySymbol={kind === "bank" || kind === "cash" ? (bankCurrency ? displayCurrency : "") : isVoucherRegister(kind) ? displayCurrency : kind === "general" ? generalDisplay.currency ? displayCurrency : "" : undefined} metadataLabel={kind === "bank" || kind === "cash" ? `${kind === "bank" ? "Bank" : "Cash"} Book statement · ${displayCurrency}` : undefined}
    filterControls={(kind === "bank" || kind === "cash") && isBook ? <>{bankBookFilterBar?.((next) => { const query = { ...filters, from: next.from, to: next.to, q: next.q, fiscalSessionId: undefined, page: 1 }; setFilters(query); void load(query); })}<BankBookFilters report={report} filters={filters} onChange={(next) => { setFilters(next); void load(next); }} columns={bankColumns} onColumnsChange={setBankColumns} display={bankSettings} onDisplayChange={(key, value) => { if (key === "opening") setBankOpening(value); if (key === "closing") setBankClosing(value); if (key === "brackets") setBankBrackets(value); if (key === "currency") setBankCurrency(value); if (key === "nonZero") setBankNonZero(value); }} /></> : isVoucherRegister(kind) || kind === "general" ? <div className="w-full min-w-0"><div className="min-w-0">{bankBookFilterBar?.((next) => { const query = { ...filters, from: next.from, to: next.to, q: next.q, partyId: next.partyId, status: next.status, page: 1 }; setFilters(query); void load(query); }, isVoucherRegister(kind) ? <DayBookColumnSettings value={dayBookColumns} onChange={setDayBookColumns} amountMin={filters.minAmount ?? ""} amountMax={filters.maxAmount ?? ""} onAmountRangeChange={(min, max) => { const next = { ...filters, minAmount: min || undefined, maxAmount: max || undefined, page: 1 }; setFilters(next); void load(next); }} showStatus={showRegisterStatus} amountLabel={kind === "day-book" ? "Voucher amount" : "Total voucher amount"} /> : <GeneralLedgerColumnSettings value={generalColumns} onChange={setGeneralColumns} display={generalDisplay} onDisplayChange={setGeneralDisplay} />)}</div></div> : null}
    dataContent={(kind === "bank" || kind === "cash") && isBook ? <BankBookAccounts report={report} rows={rows} currency={displayCurrency} formatDate={formatDate} voucherPath={voucherPath} columns={bankColumns} display={bankSettings} bookKind={kind} /> : undefined}
    onRowClick={onVoucherNavigate ? (row) => onVoucherNavigate(row.voucherId) : undefined}
    pagination={report?.pagination ?? null} from={filters.from ?? ""} to={filters.to ?? ""}
    loading={loading} error={error}
    search={filters.q ?? ""}
    externalFilterSettings={isVoucherRegister(kind) || kind === "bank" || kind === "cash" || kind === "general"}
    searchLabel="Search report"
    printLabel={kind === "bank" || kind === "cash" || kind === "general" || isVoucherRegister(kind) ? null : "Print page"}
    onSearchChange={kind === "bank" || kind === "cash" || kind === "general" || isVoucherRegister(kind) ? undefined : (q) => {
      const next = { ...filters, q: q.trim() || undefined, page: 1 };
      setFilters(next);
      if (searchTimer.current) clearTimeout(searchTimer.current);
      searchTimer.current = setTimeout(() => void load(next), 300);
    }}
    onFromChange={(from) => updateFilter("from", from || undefined)}
    onToChange={(to) => updateFilter("to", to || undefined)}
    onApply={() => void load({ ...filters, q: filters.q?.trim() || undefined, page: 1 })}
    onRetry={() => void load(lastRequest.current)}
    pageSizeValue={filters.pageSize} onPageSizeChange={(pageSize) => { const next = { ...filters, page: 1, pageSize }; setFilters(next); void load(next); }}
    onPageChange={(page) => { if (loaded) void load({ ...loaded.query, page }); }} />
    {exportAction.feedback}
  </>;
}

function DayBookColumnSettings({ value, onChange, amountMin, amountMax, onAmountRangeChange, showStatus, amountLabel }: { value: string[]; onChange: (columns: string[]) => void; amountMin: string; amountMax: string; onAmountRangeChange: (min: string, max: string) => void; showStatus: boolean; amountLabel: string }) {
  const defaults = ["date", "voucher", "type", ...(showStatus ? ["status"] : []), "party", "debit", "credit"];
  const options = [
    ["date", "Accounting Date"], ["voucher", "Voucher Number"], ["type", "Voucher Type"],
    ...(showStatus ? [["status", "Status"]] : []), ["party", "Party"], ["invoice", "Invoice Number"], ["reference", "Reference"],
    ["narration", "Narration / Short Notes"], ["notes", "Additional Notes"], ["terms", "Terms"],
    ["paymentMethod", "Payment Method"], ["dueDate", "Due Date"], ["returnReason", "Return Reason"],
    ["documentKind", "Document Type"], ["customsReference", "Customs Declaration"],
    ["vendorInvoiceDate", "Supplier Invoice Date"], ["creditNoteDate", "Credit Note Date"], ["customsDate", "Customs Declaration Date"],
    ["debit", "Debit"], ["credit", "Credit"]
  ] as const;
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  React.useEffect(() => { if (!open) setDraft(value); }, [open, value]);
  return <div className="relative shrink-0">
    <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen((current) => !current)}><Settings2 className="mr-2 h-4 w-4 text-primary" />Filter Settings</Button>
    {open && <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6">
      <button type="button" aria-label="Close Filter Settings" onClick={() => setOpen(false)} className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]" />
      <div role="dialog" aria-modal="true" aria-label="Voucher Register Filter Settings" className="relative z-[101] flex max-h-[min(88vh,820px)] min-h-0 w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <header className="flex shrink-0 items-start justify-between border-b border-border px-5 py-4"><div><h3 className="font-semibold">Filter Settings</h3><p className="mt-1 text-sm text-muted-foreground">Filter by {amountLabel} and choose which columns appear.</p></div><button type="button" aria-label="Close Filter Settings" onClick={() => setOpen(false)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button></header>
        <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain p-4 sm:p-5">
          <section className="mb-4 grid gap-3 rounded-xl border border-border bg-muted/20 p-3 sm:grid-cols-2"><label className="text-xs font-medium text-muted-foreground">Minimum {amountLabel}<input aria-label={`Minimum ${amountLabel}`} type="number" min="0" step="0.01" value={amountMin} onChange={(event) => onAmountRangeChange(event.target.value, amountMax)} placeholder="Any" className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground" /></label><label className="text-xs font-medium text-muted-foreground">Maximum {amountLabel}<input aria-label={`Maximum ${amountLabel}`} type="number" min="0" step="0.01" value={amountMax} onChange={(event) => onAmountRangeChange(amountMin, event.target.value)} placeholder="Any" className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground" /></label></section>
          <section><div className="mb-2 flex items-center justify-between"><h4 className="font-semibold">Visible Columns</h4><span className="text-xs text-muted-foreground">{draft.length} selected</span></div><div className="grid gap-1 sm:grid-cols-2">{options.map(([key, label]) => <label key={key} className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm ${draft.includes(key) ? "border-primary/30 bg-primary/5" : "border-transparent hover:bg-muted/50"}`}><input type="checkbox" checked={draft.includes(key)} onChange={(event) => setDraft((current) => event.target.checked ? [...current, key] : current.filter((column) => column !== key))} />{label}</label>)}</div></section>
        </div>
        <footer className="grid shrink-0 gap-2 border-t border-border bg-card p-3 sm:grid-cols-2 sm:px-5"><Button type="button" variant="outline" onClick={() => setDraft(defaults)}>Reset To Default</Button><Button type="button" disabled={draft.length === 0} onClick={() => { onChange(draft); setOpen(false); }}>Apply Settings</Button></footer>
      </div>
    </div>}
  </div>;
}

function GeneralLedgerColumnSettings({ value, onChange, display, onDisplayChange }: { value: string[]; onChange: (columns: string[]) => void; display: { brackets: boolean; currency: boolean; secondaryDate: boolean }; onDisplayChange: (display: { brackets: boolean; currency: boolean; secondaryDate: boolean }) => void }) {
  const defaults = ["date", "voucher", "type", "account", "debit", "credit", "running"];
  const options = [["date", "Accounting Date"], ["secondaryDate", "Secondary Date"], ["voucher", "Voucher Number"], ["type", "Voucher Type"], ["lineNo", "Voucher Line Number"], ["account", "Account"], ["status", "Status"], ["party", "Party"], ["invoice", "Invoice Number"], ["vendorInvoiceNo", "Supplier Invoice Number"], ["supplierCreditNoteNo", "Supplier Credit Note Number"], ["reference", "Reference"], ["narration", "Narration / Short Notes"], ["notes", "Additional Notes"], ["terms", "Terms"], ["paymentMethod", "Payment Method"], ["dueDate", "Due Date"], ["dueDateBs", "Due Date (Secondary)"], ["returnReason", "Return Reason"], ["documentKind", "Purchase Document Kind"], ["purchaseType", "Purchase Type"], ["customsReference", "Customs Declaration Number"], ["vendorInvoiceDate", "Supplier Invoice Date"], ["creditNoteDate", "Supplier Credit Note Date"], ["customsDate", "Customs Declaration Date"], ["postedAt", "Posted At"], ["voidedAt", "Voided At"], ["documentCurrency", "Document Currency"], ["exchangeRate", "Exchange Rate"], ["originalDocument", "Original Document Reference"], ["lineDetails", "Voucher Line Details"], ["debit", "Debit"], ["credit", "Credit"], ["running", "Account Running Balance"]] as const;
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const [search, setSearch] = React.useState("");
  React.useEffect(() => { if (!open) setDraft(value); }, [open, value]);
  return <div className="relative shrink-0">
    <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen(true)}><Settings2 className="mr-2 h-4 w-4 text-primary" />Filter Settings <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs">{draft.length}</span></Button>
    {open && <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6">
      <button type="button" aria-label="Close Filter Settings" onClick={() => setOpen(false)} className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]" />
      <div role="dialog" aria-modal="true" aria-label="General Ledger Filter Settings" className="relative z-[101] flex h-[min(88vh,820px)] min-h-[400px] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <header className="flex shrink-0 items-start justify-between border-b border-border px-5 py-4"><div><h3 className="font-semibold">General Ledger Filter Settings</h3><p className="mt-1 text-sm text-muted-foreground">Choose visible voucher fields and number/date formats.</p></div><button type="button" aria-label="Close Filter Settings" onClick={() => setOpen(false)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button></header>
        <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain p-4 sm:grid sm:grid-cols-[220px_minmax(0,1fr)] sm:gap-4 sm:p-5">
          <section className="h-fit space-y-3 rounded-xl border border-border bg-muted/20 p-3"><h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Display Format</h4><div role="group" aria-label="Running balance format" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">{([[false, "Dr / Cr"], [true, "Brackets"]] as const).map(([brackets, label]) => <button key={label} type="button" aria-pressed={display.brackets === brackets} onClick={() => onDisplayChange({ ...display, brackets })} className={`h-9 rounded-md text-sm font-semibold ${display.brackets === brackets ? "bg-background text-primary shadow-sm" : "text-muted-foreground"}`}>{label}</button>)}</div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={display.currency} onChange={(event) => onDisplayChange({ ...display, currency: event.target.checked })} />Show Selected Currency Symbol</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={display.secondaryDate} onChange={(event) => { const secondaryDate = event.target.checked; const next = secondaryDate ? [...new Set([...draft, "secondaryDate"])] : draft.filter((column) => column !== "secondaryDate"); setDraft(next); onDisplayChange({ ...display, secondaryDate }); }} />Show Secondary Date</label></section>
          <section><div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="font-semibold">Visible Columns</h4><p className="text-xs text-muted-foreground">Core columns stay on; optional voucher details can be added.</p></div><span className="text-xs text-muted-foreground">{draft.length} selected</span></div><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a voucher field" aria-label="Find a voucher field" className="mt-3 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-primary" /><div className="mt-3 grid gap-1 sm:grid-cols-2">{options.filter(([, label]) => label.toLowerCase().includes(search.trim().toLowerCase())).map(([key, label]) => <label key={key} className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${draft.includes(key) ? "border-primary/30 bg-primary/5" : "border-transparent hover:bg-muted/50"}`}><input type="checkbox" checked={draft.includes(key)} disabled={defaults.includes(key)} onChange={(event) => setDraft((current) => event.target.checked ? [...new Set([...current, key])] : current.filter((column) => column !== key))} />{label}</label>)}</div></section>
        </div>
        <footer className="grid shrink-0 gap-2 border-t border-border bg-card p-3 sm:grid-cols-2 sm:px-5"><Button type="button" variant="outline" onClick={() => { setDraft(defaults); onDisplayChange({ brackets: false, currency: true, secondaryDate: false }); }}>Reset To Default</Button><Button type="button" onClick={() => { onChange(draft); setOpen(false); }}>Apply Settings</Button></footer>
      </div>
    </div>}
  </div>;
}

type BankBookDisplayKey = "opening" | "closing" | "brackets" | "currency" | "nonZero";
function BankBookFilters({ report, filters, onChange, columns, onColumnsChange, display, onDisplayChange }: {
  report: LedgerBookReport;
  filters: LedgerReportQuery;
  onChange: (filters: LedgerReportQuery) => void;
  columns: string[];
  onColumnsChange: (columns: string[]) => void;
  display: { opening: boolean; closing: boolean; brackets: boolean; currency: boolean; nonZero: boolean };
  onDisplayChange: (key: BankBookDisplayKey, value: boolean) => void;
}) {
  const update = (values: Partial<LedgerReportQuery>) => onChange({ ...filters, ...values, page: 1 });
  const options = [{ key: "date", label: "Date" }, { key: "voucher", label: "Voucher Number" }, { key: "type", label: "Voucher Type" }, { key: "particulars", label: "Particulars" }, { key: "reference", label: "Reference" }, { key: "debit", label: "Debit" }, { key: "credit", label: "Credit" }, { key: "balance", label: "Balance" }];
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [accountSearch, setAccountSearch] = React.useState("");
  const [draftColumns, setDraftColumns] = React.useState(columns);
  const [draftDisplay, setDraftDisplay] = React.useState(display);
  React.useEffect(() => { if (!settingsOpen) { setDraftColumns(columns); setDraftDisplay(display); } }, [columns, display, settingsOpen]);
  return <>
    <div className="relative">
      <button type="button" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-semibold"><Settings2 className="h-4 w-4 text-primary" />Filter Settings</button>
      {settingsOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6"><button type="button" aria-label="Close Filter Settings" onClick={() => setSettingsOpen(false)} className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]" /><div role="dialog" aria-modal="true" aria-label={`${report.book === "cash" ? "Cash" : "Bank"} Book Filter Settings`} className="relative z-[101] flex max-h-[min(88vh,820px)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3"><strong className="text-sm">Filter Settings</strong><button type="button" aria-label="Close Filter Settings" onClick={() => setSettingsOpen(false)} className="rounded p-1 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button></div>
        <div className="space-y-5 overflow-y-auto p-4">
          <section><h3 className="mb-2 text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">{report.book === "cash" ? "Cash Account" : "Bank Account"}</h3><input type="search" aria-label={`Search ${report.book} accounts`} placeholder={`Search ${report.book} accounts...`} value={accountSearch} onChange={(event) => setAccountSearch(event.target.value)} className="mb-2 h-9 w-full rounded-lg border border-border bg-background px-3 text-sm" /><div className="max-h-36 space-y-1 overflow-y-auto"><button type="button" onClick={() => update({ accountId: undefined })} className={`w-full rounded-lg px-3 py-2 text-left text-sm ${!filters.accountId ? "bg-primary/10 text-primary" : "hover:bg-muted"}`}>All {report.book === "cash" ? "Cash" : "Bank"} Accounts</button>{(report.book === "cash" ? report.cashAccounts : report.bankAccounts)?.filter((account) => `${account.code} ${account.name} ${"bankName" in account ? account.bankName ?? "" : ""}`.toLocaleLowerCase().includes(accountSearch.trim().toLocaleLowerCase())).map((account) => <button key={account.id} type="button" onClick={() => update({ accountId: account.id })} className={`w-full rounded-lg px-3 py-2 text-left text-sm ${filters.accountId === account.id ? "bg-primary/10 text-primary" : "hover:bg-muted"}`}>{account.code} · {"bankName" in account && account.bankName ? `${account.bankName} — ` : ""}{account.name}{account.isActive ? "" : " (Inactive)"}</button>)}</div></section>
          <section><h3 className="mb-2 text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">Posted Entry Type</h3><select aria-label="Posted Entry Type" value={filters.voucherType ?? ""} onChange={(event) => update({ voucherType: event.target.value || undefined })} className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"> <option value="">All Posted Types</option>{(report.voucherTypes?.length ? report.voucherTypes : ["receipt", "payment", "contra", "journal", "opening", "reversal"]).map((type) => <option key={type} value={type}>{type.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())}</option>)}</select></section>
          <section><h3 className="mb-2 text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">Amount Display</h3><div role="group" aria-label="Balance Format" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">{([ [false, "Dr / Cr"], [true, "Brackets"] ] as const).map(([value, label]) => <button key={label} type="button" aria-pressed={draftDisplay.brackets === value} onClick={() => setDraftDisplay((current) => ({ ...current, brackets: value }))} className={`h-9 rounded-md text-sm font-semibold ${draftDisplay.brackets === value ? "bg-background text-primary shadow-sm" : "text-muted-foreground"}`}>{label}</button>)}</div><label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={draftDisplay.currency} onChange={(event) => setDraftDisplay((current) => ({ ...current, currency: event.target.checked }))} />Show Currency Symbol</label></section>
          <section><h3 className="mb-2 text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">Ledger Options</h3><div className="space-y-2.5">{([ ["closing", "Include Closing Balance"], ["opening", "Include Opening Balance"], ["nonZero", "Show Only Non-Zero Entries"] ] as const).map(([key, label]) => <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draftDisplay[key]} onChange={(event) => setDraftDisplay((current) => ({ ...current, [key]: event.target.checked }))} />{label}</label>)}</div></section>
          <section><h3 className="mb-2 text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">Columns</h3><div className="space-y-1">{options.map(({ key, label }) => <label key={key} className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm hover:bg-muted"><span>{label}</span><input type="checkbox" checked={draftColumns.includes(key)} onChange={(event) => setDraftColumns((current) => event.target.checked ? [...current, key] : current.filter((column) => column !== key))} /></label>)}</div></section>
        </div>
        <div className="grid gap-2 border-t border-border p-3"><button type="button" onClick={() => { setDraftColumns(["date", "voucher", "type", "debit", "credit", "balance"]); setDraftDisplay({ opening: true, closing: true, brackets: false, currency: true, nonZero: false }); }} className="rounded-lg border border-border px-3 py-2 text-sm font-semibold text-primary">Reset To Default</button><button type="button" onClick={() => { onColumnsChange(draftColumns); (Object.keys(draftDisplay) as BankBookDisplayKey[]).forEach((key) => onDisplayChange(key, draftDisplay[key])); setSettingsOpen(false); }} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">Apply</button></div>
      </div></div>}
    </div>
  </>;
}

function bankAmount(value: string, currency: string, withCurrency = false) {
  const amount = Number(value || 0);
  const formatted = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(amount));
  return `${amount < 0 ? "(" : ""}${withCurrency ? `${currency} ` : ""}${formatted}${amount < 0 ? ")" : ""}`;
}

function bankBalance(value: string, currency: string, display: { brackets: boolean; currency: boolean }) {
  const amount = Number(value || 0);
  const absolute = bankAmount(String(Math.abs(amount)), display.currency ? currency : "");
  if (display.brackets) return amount < 0 ? `(${display.currency ? `${currency} ` : ""}${absolute})` : `${display.currency ? `${currency} ` : ""}${absolute}`;
  return `${display.currency ? `${currency} ` : ""}${absolute} ${amount < 0 ? "Cr" : "Dr"}`;
}

function generalBalance(value: string, currency: string, display: { brackets: boolean; currency: boolean }) {
  const amount = Number(value || 0);
  const number = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(amount));
  const formatted = `${display.currency && currency ? `${currency} ` : ""}${number}`;
  return display.brackets ? (amount < 0 ? `(${formatted})` : formatted) : `${formatted} ${amount < 0 ? "Cr" : "Dr"}`;
}

function BankBookAccounts({ report, rows, currency, formatDate, voucherPath, columns, display, bookKind }: { report: LedgerBookReport; rows: ReportRow[]; currency: string; formatDate?: (value: string) => string; voucherPath?: (id: string) => string; columns: string[]; display: { opening: boolean; closing: boolean; brackets: boolean; currency: boolean; nonZero: boolean }; bookKind: "bank" | "cash" }) {
  const [open, setOpen] = React.useState<Record<string, boolean>>({});
  const columnOptions = [{ key: "date", label: "Date" }, { key: "voucher", label: "Voucher Number" }, { key: "type", label: "Voucher Type" }, { key: "particulars", label: "Particulars" }, { key: "reference", label: "Reference" }, { key: "debit", label: "Debit" }, { key: "credit", label: "Credit" }, { key: "balance", label: "Balance" }];
  const has = (key: string) => columns.includes(key);
  return <section className="overflow-hidden rounded-xl border border-border bg-card">
    <div className="border-b border-border px-4 py-3"><h2 className="font-semibold">{bookKind === "cash" ? "Cash Account Activity" : "Bank Account Activity"}</h2><p className="text-sm text-muted-foreground">Posted Entries With An Independent Running Balance For Each Account.</p><p className="mt-2 text-sm font-semibold tabular-nums">Total Opening Balance: {bankBalance(report.totals.openingBalance, currency, display)}</p></div>
    {(report.accountSummaries ?? []).length ? report.accountSummaries!.map((account) => {
      const entries = rows.filter((row) => row.accountId === account.id && (!display.nonZero || Number(row.debit) !== 0 || Number(row.credit) !== 0));
      const expanded = open[account.id] ?? true;
      return <div key={account.id} className="border-b border-border last:border-0"><button type="button" aria-expanded={expanded} onClick={() => setOpen((value) => ({ ...value, [account.id]: !expanded }))} className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/30"><span className="font-semibold">{account.code} · {account.bankName ? `${account.bankName} — ` : ""}{account.name}{account.isActive ? "" : " (inactive)"}</span></button>
        {expanded && <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-sm"><thead className="bg-muted/30 text-left text-muted-foreground"><tr>{columnOptions.filter(({ key }) => has(key)).map(({ key, label }) => <th key={key} className={`px-3 py-2 ${["debit", "credit", "balance"].includes(key) ? "text-right" : ""}`}>{label}</th>)}</tr></thead><tbody>
          {display.opening && <tr className="border-t border-border font-medium"><td className="px-3 py-2" colSpan={Math.max(1, columns.length - 1)}>Opening Balance</td><td className="px-3 py-2 text-right">{bankBalance(account.openingBalance, currency, display)}</td></tr>}
          {entries.map((row) => <tr key={row.lineId} className="border-t border-border transition-colors hover:bg-muted/20">{has("date") && <td className="px-3 py-2 font-semibold">{formatDate?.(row.accountingDate) ?? row.accountingDate}</td>}{has("voucher") && <td className="px-3 py-2"><a href={voucherPath?.(row.voucherId) ?? `/vouchers/${encodeURIComponent(row.voucherId)}`} className="font-bold text-foreground hover:underline">{row.voucherNumber}</a></td>}{has("type") && <td className="px-3 py-2"><span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${voucherTypeTone(row.voucherType)}`}>{displayVoucherType(row.voucherType)}</span></td>}{has("particulars") && <td className="px-3 py-2 font-semibold">{row.party?.name ?? row.memo ?? row.description ?? "—"}</td>}{has("reference") && <td className="px-3 py-2">{row.referenceNo ?? "—"}</td>}{has("debit") && <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-600">{bankAmount(row.debit, "")}</td>}{has("credit") && <td className="px-3 py-2 text-right font-mono font-semibold text-red-500">{bankAmount(row.credit, "")}</td>}{has("balance") && <td className="px-3 py-2 text-right font-mono font-semibold">{bankBalance(row.runningBalance ?? "0", currency, display)}</td>}</tr>)}
          <tr className="border-t border-border font-medium"><td className="px-3 py-2" colSpan={Math.max(1, columns.filter((column) => !["debit", "credit", "balance"].includes(column)).length)}>{columns.includes("debit") || columns.includes("credit") ? "Period Totals" : ""}</td>{has("debit") && <td className="px-3 py-2 text-right text-emerald-600">{bankAmount(account.debit, display.currency ? currency : "", display.currency)}</td>}{has("credit") && <td className="px-3 py-2 text-right text-red-500">{bankAmount(account.credit, display.currency ? currency : "", display.currency)}</td>}{has("balance") && <td className="px-3 py-2"> </td>}</tr>
          {display.closing && <tr className="border-t border-border font-semibold"><td className="px-3 py-2" colSpan={Math.max(1, columns.length - 1)}>Closing Balance</td><td className="px-3 py-2 text-right">{bankBalance(account.closingBalance, currency, display)}</td></tr>}
        </tbody></table></div>}</div>;
    }) : <p className="p-4 text-sm text-muted-foreground">No {bookKind === "cash" ? "Cash" : "Bank"} Accounts Are Configured.</p>}
    <div className="border-t border-border px-4 py-3 text-right text-sm font-semibold tabular-nums">Total Closing Balance: {bankBalance(report.totals.closingBalance, currency, display)}</div>
  </section>;
}



