import * as React from "react";
import { DocumentRegisterReport, formatReportAmount, type RegisterReportColumn, type ReportMetadata } from "./document-register-report";
import { useReportDownload } from "./report-download";

export type LedgerReportKind = "day-book" | "general" | "cash" | "bank";
export type LedgerReportQuery = { from?: string; to?: string; page: number; pageSize: number };
export type LedgerReportExportQuery = { from?: string; to?: string; format: "csv" | "xlsx" | "pdf" };
export type LedgerReportExportFile = { contentBase64: string; contentType: string; fileName: string };
type Source = {
  id: string;
  voucherNumber: string | null;
  voucherType: string;
  accountingDate: string;
  status: string;
  partyName: string | null;
  reversalOfVoucherId: string | null;
};
type Movements = { debit: string; credit: string };
type CommonReport = {
  metadata: ReportMetadata;
  pagination: { page: number; pageSize: number; total: number };
};
export type VoucherReport = CommonReport & {
  register: "day-book";
  rows: Array<Source & Movements>;
  totals: Movements;
};
export type LedgerBookReport = CommonReport & {
  book: "general" | "cash" | "bank";
  rows: Array<Movements & {
    id: string;
    account: { code: string; name: string };
    runningBalance: string;
    party: { name: string } | null;
    source: Source;
  }>;
  totals: Movements & { openingBalance: string; closingBalance: string };
};

const titles: Record<LedgerReportKind, string> = {
  "day-book": "Day Book", general: "General Ledger", cash: "Cash Book", bank: "Bank Book"
};
const initial: LedgerReportQuery = { page: 1, pageSize: 50 };

type ReportRow = Movements & {
  lineId?: string;
  voucherId: string;
  voucherNumber: string;
  accountingDate: string;
  voucherType: string;
  status: string;
  party: { name: string } | null;
  account?: string;
  runningBalance?: string;
  reversed: boolean;
};

function reportRow(source: Source, debit: string, credit: string): ReportRow {
  return {
    voucherId: source.id, voucherNumber: source.voucherNumber ?? "Voucher",
    accountingDate: source.accountingDate, voucherType: source.voucherType, status: source.status,
    party: source.partyName ? { name: source.partyName } : null,
    reversed: Boolean(source.reversalOfVoucherId), debit, credit
  };
}

export function LedgerBookReportPage({ kind, getReport, exportReport, authorizeExport }: {
  kind: LedgerReportKind;
  getReport: (kind: LedgerReportKind, query: LedgerReportQuery) => Promise<VoucherReport | LedgerBookReport>;
  exportReport: (kind: LedgerReportKind, query: LedgerReportExportQuery, stepUpToken?: string) => Promise<LedgerReportExportFile>;
  authorizeExport: (body: { code: string }) => Promise<{ stepUpToken: string }>;
}) {
  const [filters, setFilters] = React.useState(initial);
  const [search, setSearch] = React.useState("");
  const [loaded, setLoaded] = React.useState<{ data: VoucherReport | LedgerBookReport; query: LedgerReportQuery } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const exportAction = useReportDownload<LedgerReportExportQuery>(
    (query, token) => exportReport(kind, query, token),
    authorizeExport
  );
  const load = React.useCallback(async (query: LedgerReportQuery) => {
    setLoading(true);
    setError(null);
    try {
      setLoaded({ data: await getReport(kind, query), query });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load the report.");
    } finally {
      setLoading(false);
    }
  }, [getReport, kind]);
  React.useEffect(() => { void load(initial); }, [load]);

  const report = loaded?.data;
  const currency = report?.metadata.currency ?? "";
  const isBook = report && "book" in report;
  const rows = isBook ? report.rows.map((row) => ({
    ...reportRow(row.source, row.debit, row.credit), lineId: row.id,
    account: `${row.account.code} ${row.account.name}`, runningBalance: row.runningBalance, party: row.party
  })) : report?.rows.map((row) => reportRow(row, row.debit, row.credit)) ?? [];
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const visibleRows = normalizedSearch ? rows.filter((row) => [
    row.accountingDate, row.voucherNumber, row.voucherType, row.status, row.party?.name, row.account
  ].some((value) => value?.toLocaleLowerCase().includes(normalizedSearch))) : rows;
  const summary = report ? [
    ...(isBook ? [{ label: "Opening balance", value: report.totals.openingBalance, currency }] : []),
    { label: "Debit", value: report.totals.debit, currency },
    { label: "Credit", value: report.totals.credit, currency },
    ...(isBook ? [{ label: "Closing balance", value: report.totals.closingBalance, currency }] : [])
  ] : [];
  const columns: RegisterReportColumn<ReportRow>[] = [
    { key: "date", title: "Accounting date", render: (row) => row.accountingDate },
    { key: "voucher", title: "Voucher", render: (row) =>
      <a href={`/vouchers/${row.voucherId}`} className="font-medium text-primary hover:underline">{row.voucherNumber}</a> },
    { key: "type", title: "Voucher type", render: (row) => row.reversed ? "Reversal" : row.voucherType.replace(/_/g, " ") },
    { key: "status", title: "Status", render: (row) => row.status === "void" ? "Voided original" : row.status },
    { key: "party", title: "Party", render: (row) => row.party?.name ?? "—" },
    ...(isBook ? [{ key: "account", title: "Account", render: (row: ReportRow) => row.account }] : []),
    { key: "debit", title: "Debit", align: "right", render: (row) => formatReportAmount(row.debit, currency) },
    { key: "credit", title: "Credit", align: "right", render: (row) => formatReportAmount(row.credit, currency) },
    ...(isBook ? [{ key: "running", title: "Running balance", align: "right" as const,
      render: (row: ReportRow) => formatReportAmount(row.runningBalance ?? "0", currency) }] : [])
  ];

  return <>
    <DocumentRegisterReport title={titles[kind]}
    description={kind === "day-book" ? "Posted vouchers in accounting-date order." : "Posted ledger entries and account balances."}
    actions={<div className="flex flex-wrap gap-2 print:hidden">
      {(["csv", "xlsx", "pdf"] as const).map((format) => (
        <button key={format} type="button" disabled={!loaded || exportAction.busy}
          onClick={() => loaded && void exportAction.download({ from: loaded.query.from, to: loaded.query.to, format })}
          className="rounded-lg border border-border px-3 py-2 text-sm capitalize disabled:opacity-60">
          {exportAction.busy ? "Exporting…" : `Export ${format.toUpperCase()}`}
        </button>
      ))}
    </div>}
    metadata={report?.metadata ?? null} rows={visibleRows} columns={columns} summary={summary} incompleteDocuments={0}
    pagination={report?.pagination ?? null} from={filters.from ?? ""} to={filters.to ?? ""}
    loading={loading} error={error}
    search={search}
    searchLabel="Search this page"
    onSearchChange={setSearch}
    onFromChange={(from) => setFilters({ ...filters, from: from || undefined })}
    onToChange={(to) => setFilters({ ...filters, to: to || undefined })}
    onApply={() => void load({ ...filters, page: 1 })}
    onRetry={() => void load({ ...filters, page: 1 })}
    onPageChange={(page) => { if (loaded) void load({ ...loaded.query, page }); }} />
    {exportAction.feedback}
  </>;
}
