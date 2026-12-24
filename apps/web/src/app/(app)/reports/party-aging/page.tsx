"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import PageHeader from "@/components/app/page-header";
import AdvancedFilterBar from "@/components/app/advanced-filter-bar";
import DataTable, { Column } from "@/components/app/data-table";
import { MoneyText } from "@/components/app/money";
import { getPartyAging } from "@/lib/api/reports";
import { exportReport } from "@/lib/api/reports";
import { useDateFormat } from "@/lib/date-format";
import { adToBs } from "@/lib/dates/convert";
import { Card, CardContent, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, ReportsBackButton } from "@lekhaly/ui";
import { Button } from "@lekhaly/ui";
import { Printer, FileDown, AlertCircle, Clock, Timer, History, CalendarClock, ChevronDown, Download, UsersRound, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Row = {
  partyId?: string;
  partyName?: string;
  receivable?: { totals: Record<string, number | string>; grossOutstanding?: number | string; unagedOpeningBalance: number | string; controlBalance: number | string; unappliedCreditTotal: number | string; documents?: AgingDocument[] };
  payable?: { totals: Record<string, number | string>; grossOutstanding?: number | string; unagedOpeningBalance: number | string; controlBalance: number | string; unappliedCreditTotal: number | string; documents?: AgingDocument[] };
  current?: number;
  days1to30?: number;
  days31to60?: number;
  days61to90?: number;
  days90plus?: number;
  undated?: number;
  unagedOpening?: number;
  total?: number;
  receivableTotal?: number;
  payableTotal?: number;
  isTotals?: boolean;
};

type AgingDocument = { dueDate?: string | Date | null; outstanding?: number | string };
const DEFAULT_COLUMNS = ["party", "unaged-opening", "current", "1-30", "31-60", "61-90", "90+", "undated", "total"];
const COLUMN_OPTIONS = [
  ["party", "Party"], ["unaged-opening", "Unaged Opening"], ["current", "Current"], ["1-30", "1-30 Days"], ["31-60", "31-60 Days"],
  ["61-90", "61-90 Days"], ["90+", "Over 90 Days"], ["undated", "Undated"],
  ["total", "Total Due"],
] as const;
const BOTH_COLUMN_OPTIONS = [["party", "Party"], ["receivable", "Receivables"], ["payable", "Payables"], ["net", "Net Balance"]] as const;

export default function PartyAgingPage() {
  const router = useRouter();
  const { dateFormat } = useDateFormat();
  const [asOf, setAsOf] = React.useState<Date | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [rawRows, setRawRows] = React.useState<Row[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [side, setSide] = React.useState<"receivable" | "payable" | "both">("receivable");
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [visibleColumns, setVisibleColumns] = React.useState<string[]>([...DEFAULT_COLUMNS]);
  const [visibleBothColumns, setVisibleBothColumns] = React.useState<string[]>(["party", "receivable", "payable", "net"]);
  const [draftColumns, setDraftColumns] = React.useState<string[]>([...DEFAULT_COLUMNS]);
  const [ageRanges, setAgeRanges] = React.useState([30, 60, 90]);
  const [draftAgeRanges, setDraftAgeRanges] = React.useState([30, 60, 90]);

  async function run() {
    setLoading(true);
    setError(null);
    try {
      const res: any = await getPartyAging({
        asOf: asOf?.toISOString() || undefined,
        q: searchQuery || undefined,
      });

      const data = Array.isArray(res) ? res : res?.rows ?? res?.data ?? res?.items ?? [];
      setRawRows(data as Row[]);
    } catch (e: any) {
      setError(e?.message ?? "Failed to load party aging");
      setRawRows([]);
    } finally {
      setLoading(false);
    }
  }

  React.useEffect(() => {
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asOf, searchQuery]);

  const rows = React.useMemo(() => rawRows.map((row) => {
    const selected = side === "both" ? undefined : row[side];
    const totals = selected?.totals ?? {};
    const bucketAmounts = (value: Row["receivable"]) => {
      const docs = value?.documents;
      if (!docs) return value?.totals ?? {};
      const result: Record<string, number> = { current: 0, "1_30": 0, "31_60": 0, "61_90": 0, over_90: 0, undated: 0 };
      const reference = asOf ?? new Date();
      const referenceDay = Date.UTC(reference.getFullYear(), reference.getMonth(), reference.getDate());
      for (const doc of docs) {
        if (!doc.dueDate) { result.undated += Number(doc.outstanding ?? 0); continue; }
        const due = new Date(doc.dueDate);
        const days = Math.floor((referenceDay - Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate())) / 86400000);
        const key = days <= 0 ? "current" : days <= ageRanges[0] ? "1_30" : days <= ageRanges[1] ? "31_60" : days <= ageRanges[2] ? "61_90" : "over_90";
        result[key] += Number(doc.outstanding ?? 0);
      }
      return result;
    };
    const buckets = bucketAmounts(selected ?? row.receivable);
    const current = Number(buckets.current ?? 0);
    const days1to30 = Number(buckets["1_30"] ?? 0);
    const days31to60 = Number(buckets["31_60"] ?? 0);
    const days61to90 = Number(buckets["61_90"] ?? 0);
    const days90plus = Number(buckets.over_90 ?? 0);
    const undated = Number(buckets.undated ?? 0);
    const unagedOpening = Number(selected?.unagedOpeningBalance ?? 0);
    const total = Number(selected?.grossOutstanding ?? current + days1to30 + days31to60 + days61to90 + days90plus + undated + unagedOpening);
    const sideTotal = (value: Row["receivable"]) => Number(value?.grossOutstanding ?? Object.values(value?.totals ?? {}).reduce<number>((sum, amount) => sum + Number(amount ?? 0), 0) + Number(value?.unagedOpeningBalance ?? 0));
    return { ...row, current, days1to30, days31to60, days61to90, days90plus, undated, unagedOpening, total, receivableTotal: sideTotal(row.receivable), payableTotal: sideTotal(row.payable) };
  }).filter((row) => side === "both" ? Number(row.receivableTotal ?? 0) !== 0 || Number(row.payableTotal ?? 0) !== 0 : Number(row.total ?? 0) !== 0), [rawRows, side, ageRanges, asOf]);

  const totals = rows.reduce((acc, r) => ({
    current: acc.current + (r.current ?? 0),
    days1: acc.days1 + (r.days1to30 ?? 0),
    days31: acc.days31 + (r.days31to60 ?? 0),
    days61: acc.days61 + (r.days61to90 ?? 0),
    days90: acc.days90 + (r.days90plus ?? 0),
    undated: acc.undated + (r.undated ?? 0),
    unagedOpening: acc.unagedOpening + (r.unagedOpening ?? 0),
    total: acc.total + (r.total ?? 0),
    receivable: acc.receivable + (r.receivableTotal ?? 0),
    payable: acc.payable + (r.payableTotal ?? 0),
  }), { current: 0, days1: 0, days31: 0, days61: 0, days90: 0, undated: 0, unagedOpening: 0, total: 0, receivable: 0, payable: 0 } as Record<string, number>);

  const allColumns: Column<Row>[] = side === "both" ? [
    { key: "party", header: "Party", cell: (row) => <span className="font-semibold">{row.partyName ?? "—"}</span> },
    { key: "receivable", header: <span className="block text-right">Receivables</span>, align: "right", cell: (row) => <MoneyText value={row.receivableTotal ?? 0} className="text-emerald-600" /> },
    { key: "payable", header: <span className="block text-right">Payables</span>, align: "right", cell: (row) => <MoneyText value={row.payableTotal ?? 0} className="text-rose-600" /> },
    { key: "net", header: <span className="block text-right font-bold">Net Balance</span>, align: "right", cell: (row) => <MoneyText value={(row.receivableTotal ?? 0) - (row.payableTotal ?? 0)} className="font-bold" /> },
  ] : [
    {
      key: "party",
      header: side === "receivable" ? "Party / Customer" : "Party / Supplier",
      cell: (r) => (
        <div className="flex flex-col py-1">
          <span className="font-bold text-foreground">{r.partyName ?? "—"}</span>
        </div>
      ),
    },
    {
      key: "unaged-opening",
      header: <span className="w-full block text-right">Unaged Opening</span>,
      align: "right",
      width: 145,
      cell: (r) => <MoneyText value={Number(r.unagedOpening ?? 0)} />
    },
    {
      key: "current",
      header: <span className="w-full block text-right">Current</span>,
      align: "right",
      width: 140,
      cell: (r) => <MoneyText value={Number(r.current ?? 0)} className={cn(r.current && r.current > 0 ? "text-emerald-600 dark:text-emerald-400 font-medium" : "text-muted-foreground/30")} />
    },
    {
      key: "1-30",
      header: <span className="w-full block text-right">1-{ageRanges[0]} Days</span>,
      align: "right",
      width: 120,
      cell: (r) => <MoneyText value={Number(r.days1to30 ?? 0)} className={cn(r.days1to30 && r.days1to30 > 0 ? "text-blue-600 dark:text-blue-400 font-medium" : "text-muted-foreground/30")} />
    },
    {
      key: "31-60",
      header: <span className="w-full block text-right">{ageRanges[0] + 1}-{ageRanges[1]} Days</span>,
      align: "right",
      width: 120,
      cell: (r) => <MoneyText value={Number(r.days31to60 ?? 0)} className={cn(r.days31to60 && r.days31to60 > 0 ? "text-orange-600 dark:text-orange-400 font-medium" : "text-muted-foreground/30")} />
    },
    {
      key: "61-90",
      header: <span className="w-full block text-right">{ageRanges[1] + 1}-{ageRanges[2]} Days</span>,
      align: "right",
      width: 120,
      cell: (r) => <MoneyText value={Number(r.days61to90 ?? 0)} className={cn(r.days61to90 && r.days61to90 > 0 ? "text-rose-600 dark:text-rose-400 font-medium" : "text-muted-foreground/30")} />
    },
    {
      key: "90+",
      header: <span className="w-full block text-right font-black">Over {ageRanges[2]} Days</span>,
      align: "right",
      width: 120,
      cell: (r) => <MoneyText value={Number(r.days90plus ?? 0)} className={cn(r.days90plus && r.days90plus > 0 ? "text-red-700 font-black" : "text-muted-foreground/30")} />
    },
    {
      key: "undated",
      header: <span className="w-full block text-right">Undated</span>,
      align: "right",
      width: 120,
      cell: (r) => <MoneyText value={Number(r.undated ?? 0)} />
    },
    {
      key: "total",
      header: <span className="w-full block text-right font-black text-foreground underline decoration-primary/30 underline-offset-4">Total Due</span>,
      align: "right",
      width: 210,
      cell: (r) => (
        <div className="bg-slate-50 dark:bg-slate-900 px-3 py-1 rounded-lg border border-slate-100 dark:border-slate-800">
          <MoneyText value={Number(r.total ?? 0)} className="font-black text-foreground" />
        </div>
      )
    },
  ];
  const baseColumns = side === "both" ? allColumns.filter((column) => visibleBothColumns.includes(String(column.key))) : allColumns.filter((column) => visibleColumns.includes(String(column.key)));
  const totalValues: Record<string, number> = { current: totals.current, "1-30": totals.days1, "31-60": totals.days31, "61-90": totals.days61, "90+": totals.days90, undated: totals.undated, "unaged-opening": totals.unagedOpening, total: totals.total, receivable: totals.receivable, payable: totals.payable, net: totals.receivable - totals.payable };
  const columns = baseColumns.map((column) => ({ ...column, cell: (row: Row, index: number) => row.isTotals ? (column.key === "party" ? <span className="font-black">Total</span> : <MoneyText value={totalValues[column.key] ?? 0} className="whitespace-nowrap font-black text-foreground" />) : column.cell(row, index) }));
  const tableRows = rows.length ? [...rows, { partyId: "__totals__", isTotals: true } as Row] : rows;

  const handlePrint = () => {
    window.print();
  };

  const handleExport = async (format: "csv" | "xlsx" | "pdf") => {
    try {
      const result: any = await exportReport({
        report: "party-aging",
        format,
        asOf: asOf?.toISOString() || undefined,
        search: searchQuery || undefined,
      });
      const binary = atob(result.contentBase64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      const mime = format === "xlsx"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : format === "pdf" ? "application/pdf" : "text/csv;charset=utf-8";
      const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.fileName || `party-aging.${format}`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setError(e?.message ?? "Could not export party aging.");
    }
  };

  const handleFilterChange = (filters: any) => {
    if (filters.dateRange) {
      setAsOf(filters.dateRange.to || filters.dateRange.from || null);
    }
  };
  const asOfLabel = asOf
    ? dateFormat === "bs"
      ? adToBs(`${asOf.getFullYear()}-${String(asOf.getMonth() + 1).padStart(2, "0")}-${String(asOf.getDate()).padStart(2, "0")}`)
      : asOf.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    : "Today";

  return (
    <div className="space-y-6">
      <ReportsBackButton onBack={() => router.back()} onDestination={() => router.push("/dashboard")} destinationLabel="Go to Dashboard" reportCategory="Receivables and Payables" />
      <PageHeader title="Party Aging" description="Review receivables and payables by due-date age." icon={CalendarClock} iconContainerClassName="bg-blue-600 shadow-lg shadow-blue-500/20" actions={<div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
        <Button variant="outline" onClick={handlePrint}><Printer className="mr-2 h-4 w-4" />Print</Button>
        <DropdownMenu><DropdownMenuTrigger asChild><Button><Download className="mr-2 h-4 w-4" />Export<ChevronDown className="ml-2 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" width={180}>{(["pdf", "xlsx", "csv"] as const).map((format) => <DropdownMenuItem key={format} onClick={() => void handleExport(format)}><FileDown className="mr-2 h-4 w-4" />Export {format.toUpperCase()}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>
      </div>} />

      <AdvancedFilterBar
        config={{ search: { enabled: true, placeholder: "Search parties..." }, dateRange: { enabled: true, defaultRange: "today", allowCustom: true, allowComparison: false }, filters: [], columns: [], theme: { accentColor: "blue", density: "comfortable", variant: "flat" } }}
        className="print:hidden"
        onSearch={setSearchQuery}
        onFilterChange={handleFilterChange}
        inlineActions={<><div className="inline-flex shrink-0 rounded-xl border border-border bg-muted/30 p-1">{(["receivable", "payable", "both"] as const).map((value) => <Button key={value} size="sm" variant={side === value ? "default" : "ghost"} onClick={() => setSide(value)} className="h-8 px-3 text-xs font-bold">{value === "receivable" ? "Receivables" : value === "payable" ? "Payables" : "Both"}</Button>)}</div><Button type="button" variant="outline" onClick={() => { setDraftColumns(side === "both" ? visibleBothColumns : visibleColumns); setDraftAgeRanges([...ageRanges]); setSettingsOpen(true); }} className="h-10 shrink-0 gap-2 rounded-xl px-3 text-sm font-semibold"><SlidersHorizontal className="h-4 w-4 text-primary" />Filter Settings</Button></>}
      />

      {settingsOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6"><button type="button" aria-label="Close Filter Settings" onClick={() => setSettingsOpen(false)} className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]" /><div role="dialog" aria-modal="true" aria-label="Party Aging Filter Settings" className="relative z-[101] flex max-h-[min(88vh,820px)] min-h-0 w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"><header className="flex shrink-0 items-start justify-between border-b border-border px-5 py-4"><div><h3 className="font-semibold">Filter Settings</h3><p className="mt-1 text-sm text-muted-foreground">Set aging ranges and choose which columns appear.</p></div><button type="button" aria-label="Close Filter Settings" onClick={() => setSettingsOpen(false)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button></header><div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 sm:p-5"><section className="rounded-xl border border-border bg-muted/20 p-3"><h4 className="mb-3 font-semibold">Aging Ranges (Days Past Due)</h4><div className="grid gap-3 sm:grid-cols-3">{draftAgeRanges.map((value, index) => <label key={index} className="text-xs font-medium text-muted-foreground">{["First range ends at", "Second range ends at", "Third range ends at"][index]}<input type="number" min={index ? draftAgeRanges[index - 1] + 1 : 1} value={value} onChange={(event) => { const next = [...draftAgeRanges]; next[index] = Number(event.target.value); setDraftAgeRanges(next); }} className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground" /></label>)}</div><p className="mt-2 text-xs text-muted-foreground">Current includes items not yet due; the last range shows older balances.</p></section><section><div className="mb-2 flex items-center justify-between"><h4 className="font-semibold">Visible Columns</h4><span className="text-xs text-muted-foreground">{draftColumns.length} selected</span></div><div className="grid gap-1 sm:grid-cols-2">{(side === "both" ? BOTH_COLUMN_OPTIONS : COLUMN_OPTIONS).map(([key, label]) => <label key={key} className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm ${draftColumns.includes(key) ? "border-primary/30 bg-primary/5" : "border-transparent hover:bg-muted/50"}`}><input type="checkbox" checked={draftColumns.includes(key)} disabled={key === "party"} onChange={(event) => setDraftColumns((current) => event.target.checked ? [...current, key] : current.filter((column) => column !== key))} />{label}</label>)}</div></section></div><footer className="grid shrink-0 gap-2 border-t border-border bg-card p-3 sm:grid-cols-2 sm:px-5"><Button type="button" variant="outline" onClick={() => { setDraftColumns(side === "both" ? ["party", "receivable", "payable", "net"] : [...DEFAULT_COLUMNS]); setDraftAgeRanges([30, 60, 90]); }}>Reset To Default</Button><Button type="button" onClick={() => { const ranges = [...draftAgeRanges].map((value) => Math.max(1, value)).sort((a, b) => a - b); setAgeRanges(ranges); if (side === "both") setVisibleBothColumns(draftColumns.includes("party") ? draftColumns : ["party", ...draftColumns]); else setVisibleColumns(draftColumns.includes("party") ? draftColumns : ["party", ...draftColumns]); setSettingsOpen(false); }}>Apply Settings</Button></footer></div></div>}

      {error ? (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" />
          {error}
        </div>
      ) : null}

      {side === "both" ? <div className="grid gap-4 sm:grid-cols-3 print:hidden"><AgingCard title="Total Receivables" amount={totals.receivable} icon={UsersRound} color="text-emerald-500" /><AgingCard title="Total Payables" amount={totals.payable} icon={UsersRound} color="text-rose-500" /><AgingCard title="Net Position" amount={totals.receivable - totals.payable} icon={History} color="text-blue-500" /></div> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 print:hidden">
        <AgingCard title="Current" amount={totals.current} icon={Clock} color="text-emerald-500" />
        <AgingCard title={`1-${ageRanges[0]} Days`} amount={totals.days1} icon={Timer} color="text-blue-500" />
        <AgingCard title={`${ageRanges[0] + 1}-${ageRanges[1]} Days`} amount={totals.days31} icon={History} color="text-orange-500" />
        <AgingCard title={`${ageRanges[1] + 1}-${ageRanges[2]} Days`} amount={totals.days61} icon={CalendarClock} color="text-rose-500" />
        <AgingCard title={`Over ${ageRanges[2]} Days`} amount={totals.days90} icon={AlertCircle} color="text-red-500" highlight />
      </div>}

      <Card className="border-border/50 glass-card overflow-hidden shadow-xl shadow-foreground/5 min-h-[400px]">
        <div className="hidden print:flex flex-col items-center p-8 border-b border-border/50 text-foreground">
          <h1 className="text-2xl font-black">Lekhaly</h1>
          <h2 className="text-lg font-bold mt-1 uppercase tracking-widest text-primary">{side === "both" ? "Receivables And Payables" : side === "receivable" ? "Receivables" : "Payables"} Aging Report</h2>
          <div className="mt-2 text-sm text-muted-foreground">Snapshot As of: {asOfLabel}</div>
        </div>
        <DataTable
          rows={tableRows}
          columns={columns}
          loading={loading}
          emptyText="No outstanding balances found"
          className="border-none"
        />
      </Card>

      <div className="flex items-center gap-2 p-4 rounded-xl bg-orange-500/5 border border-orange-500/10 text-[11px] text-orange-600 dark:text-orange-400 font-medium">
        <AlertCircle className="h-4 w-4" />
        <span>Note: Buckets and undated balances are supplied by the server from actual invoice due dates.</span>
      </div>
    </div>
  );
}
function AgingCard({ title, amount, icon: Icon, color, highlight }: { title: string, amount: number, icon: any, color: string, highlight?: boolean }) {
  return (
    <Card className={cn(
      "border-border/50 shadow-none overflow-hidden relative",
      highlight ? "bg-red-500/5 ring-1 ring-red-500/20" : "bg-muted/10"
    )}>
      <CardContent className="pt-6">
        <div className="flex items-center justify-between mb-2">
          <div className={cn("text-[10px] uppercase font-bold tracking-widest", highlight ? "text-red-600" : "text-muted-foreground")}>{title}</div>
          <Icon className={cn("h-4 w-4", color)} />
        </div>
        <div className="text-xl font-black tracking-tight text-foreground">
          <MoneyText value={amount} />
        </div>
      </CardContent>
    </Card>
  );
}
