"use client";

import * as React from "react";
import { Link } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import PageHeader from "@/components/app/page-header";
import AdvancedFilterBar from "@/components/app/advanced-filter-bar";
import DataTable, { Column } from "@/components/app/data-table";
import { MoneyText } from "@/components/app/money";
import { getPartyAging } from "@/lib/api/reports";
import { ReportsBackButton, Card, CardContent, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@lekhaly/ui";
import { CalendarClock, ChevronDown, Download, FileDown, HandCoins, Printer } from "lucide-react";

type Aging = { totals: Record<string, number | string>; grossOutstanding: number | string; overdue: number | string; unagedOpeningBalance: number | string };
type Party = { partyId: string; partyName: string; receivable: Aging; customerAdvanceBalance?: number | string };
type Report = { rows: Party[]; receivable: Aging; advances?: { customer?: number | string } };
type DisplayRow = Party & { isTotal?: boolean };
const n = (v: unknown) => Number(v ?? 0);
const buckets = [{ key: "current", label: "Current", color: "bg-emerald-500" }, { key: "1_30", label: "1-30 Days", color: "bg-blue-500" }, { key: "31_60", label: "31-60 Days", color: "bg-amber-500" }, { key: "61_90", label: "61-90 Days", color: "bg-orange-500" }, { key: "over_90", label: "90+ Days", color: "bg-rose-500" }] as const;

export default function ReceivableSummaryPage() {
  const router = useNavigate();
  const [report, setReport] = React.useState<Report | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [asOf, setAsOf] = React.useState<Date | null>(null);
  const [partyId, setPartyId] = React.useState("");
  const [bucketKey, setBucketKey] = React.useState("");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [visible, setVisible] = React.useState(["current", "overdue", "total"]);

  React.useEffect(() => {
    let active = true; setLoading(true); setError(null);
    void getPartyAging({ asOf: asOf?.toISOString() }).then((value) => { if (active) setReport(value as Report); })
      .catch((cause: any) => { if (active) { setError(cause?.message ?? "Failed to load receivable summary."); setReport(null); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [asOf]);

  const allRows = (report?.rows ?? []).filter((row) => n(row.receivable?.grossOutstanding) !== 0);
  const filtered = allRows.filter((row) => (!partyId || row.partyId === partyId) && (!searchQuery.trim() || row.partyName.toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase())) && (!bucketKey || n(row.receivable.totals[bucketKey]) > 0));
  const totals = filtered.reduce((sum, row) => ({ current: sum.current + n(row.receivable.totals.current), overdue: sum.overdue + n(row.receivable.overdue), total: sum.total + n(row.receivable.grossOutstanding), advances: sum.advances + n(row.customerAdvanceBalance), ...Object.fromEntries(buckets.map(({ key }) => [key, sum[key] + n(row.receivable.totals[key])])) }), { current: 0, overdue: 0, total: 0, advances: 0, "1_30": 0, "31_60": 0, "61_90": 0, over_90: 0 } as Record<string, number>);
  const denominator = buckets.reduce((sum, bucket) => sum + totals[bucket.key], 0) || 1;
  const displayRows: DisplayRow[] = [...filtered, ...(filtered.length ? [{ partyId: "__total__", partyName: "Total", receivable: { totals: {}, grossOutstanding: totals.total, overdue: totals.overdue, unagedOpeningBalance: 0 }, isTotal: true } as DisplayRow] : [])];
  const columns: Column<DisplayRow>[] = [
    { key: "party", header: "Customer", width: 250, cell: (row) => row.isTotal ? <span className="font-black">Total</span> : <Link to={`/customers/${row.partyId}`} className="font-semibold text-primary hover:underline">{row.partyName}</Link> },
    ...(visible.includes("current") ? [{ key: "current", header: "Current", align: "right" as const, cell: (row: DisplayRow) => <MoneyText value={row.isTotal ? totals.current : n(row.receivable.totals.current)} /> }] : []),
    ...(visible.includes("overdue") ? [{ key: "overdue", header: "Overdue", align: "right" as const, cell: (row: DisplayRow) => <MoneyText value={row.isTotal ? totals.overdue : n(row.receivable.overdue)} className="text-rose-600 dark:text-rose-400" /> }] : []),
    ...(visible.includes("total") ? [{ key: "total", header: <span className="font-bold">Total Receivable</span>, align: "right" as const, width: 190, cell: (row: DisplayRow) => <MoneyText value={row.isTotal ? totals.total : n(row.receivable.grossOutstanding)} className="whitespace-nowrap font-black" /> }] : []),
    { key: "details", header: "Details", align: "right", width: 100, cell: (row) => row.isTotal ? null : <Link to={`/customers/${row.partyId}`} aria-label={`View ${row.partyName}`} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">View <span aria-hidden>→</span></Link> },
  ];

  const handleFilters = (state: any) => {
    setAsOf(state.dateRange?.to ?? state.dateRange?.from ?? null);
    const selectedParty = state.filters?.partyId;
    const selectedBucket = state.filters?.agingBucket;
    setPartyId(Array.isArray(selectedParty) ? selectedParty[0] ?? "" : selectedParty ?? "");
    setBucketKey(Array.isArray(selectedBucket) ? selectedBucket[0] ?? "" : selectedBucket ?? "");
  };
  const exportFile = async (format: "csv" | "xlsx" | "pdf") => {
    const headings = ["Customer", "Current", "Overdue", "Total Receivable"];
    const data = [...filtered.map((row) => [row.partyName, n(row.receivable.totals.current), n(row.receivable.overdue), n(row.receivable.grossOutstanding)]), ["Total", totals.current, totals.overdue, totals.total]];
    if (format === "csv") { const csv = [headings, ...data].map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n"); const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = "receivable-summary.csv"; link.click(); URL.revokeObjectURL(url); return; }
    if (format === "xlsx") { const XLSX = await import("xlsx"); const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headings, ...data]), "Receivables"); XLSX.writeFile(book, "receivable-summary.xlsx"); return; }
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]); const doc = new jsPDF({ orientation: "landscape" }); doc.text("Customer Receivable Summary", 14, 16); autoTable(doc, { head: [headings], body: data, startY: 22 }); doc.save("receivable-summary.pdf");
  };
  const print = () => window.print();

  return <div className="space-y-6 pb-10 text-foreground">
    <ReportsBackButton onBack={() => router(-1)} onDestination={() => router("/dashboard")} destinationLabel="Go to Dashboard" reportCategory="Receivables and Payables" />
    <PageHeader title="Customer Receivable Summary" description="Monitor customer outstanding balances and collection exposure." icon={HandCoins} iconContainerClassName="bg-blue-600 shadow-lg shadow-blue-500/20" actions={<div className="flex gap-2 print:hidden"><Button variant="outline" onClick={print}><Printer className="mr-2 h-4 w-4" />Print</Button><DropdownMenu><DropdownMenuTrigger asChild><Button><Download className="mr-2 h-4 w-4" />Export <ChevronDown className="ml-2 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">{(["pdf", "xlsx", "csv"] as const).map((format) => <DropdownMenuItem key={format} onClick={() => void exportFile(format)}><FileDown className="mr-2 h-4 w-4" />Export {format.toUpperCase()}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu></div>} />
    <AdvancedFilterBar config={{ search: { enabled: true, placeholder: "Search customers..." }, dateRange: { enabled: true, defaultRange: "today", allowCustom: true, allowComparison: false }, filters: [{ key: "partyId", label: "Customer", type: "select", priority: "primary", searchable: true, placeholder: "All Customers", options: [{ value: "", label: "All Customers" }, ...allRows.map((row) => ({ value: row.partyId, label: row.partyName }))] }, { key: "agingBucket", label: "Aging Bucket", type: "select", priority: "primary", options: [{ value: "", label: "All Aging Buckets" }, ...buckets.map((bucket) => ({ value: bucket.key, label: bucket.label }))] }], columns: [{ key: "current", label: "Current", defaultVisible: true }, { key: "overdue", label: "Overdue", defaultVisible: true }, { key: "total", label: "Total Receivable", defaultVisible: true }], theme: { accentColor: "blue", density: "comfortable", variant: "flat" } }} columnsInFilterPanel filterPanelLabel="Filter Settings" className="print:hidden" onChange={(state) => { handleFilters(state); setSearchQuery(state.search ?? ""); }} onVisibleColumnsChange={setVisible} />
    {error && <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive">{error}</p>}
    <div className="grid gap-4 sm:grid-cols-3 print:hidden"><Metric title="Total Receivable" value={totals.total} tone="blue" /><Metric title="Overdue" value={totals.overdue} tone="red" /><Metric title="Customer Advance" value={totals.advances} tone="violet" /></div>
    <Card className="border-border/50 shadow-sm"><CardContent className="p-5"><div className="mb-5 flex items-center justify-between"><div><h2 className="font-semibold">Receivable Aging</h2><p className="mt-1 text-sm text-muted-foreground">Open balances distributed by invoice due date.</p></div><CalendarClock className="h-5 w-5 text-primary" /></div><div className="space-y-4">{buckets.map((bucket) => { const value = totals[bucket.key]; const width = Math.max(value > 0 ? 2 : 0, value / denominator * 100); return <div key={bucket.key} className="grid grid-cols-[88px_minmax(0,1fr)_120px] items-center gap-3 text-sm"><span className="text-muted-foreground">{bucket.label}</span><div className="h-2 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${bucket.color}`} style={{ width: `${width}%` }} /></div><MoneyText value={value} className="text-right font-semibold" /></div>; })}</div></CardContent></Card>
    <Card className="overflow-hidden border-border/50 shadow-xl shadow-foreground/5"><div className="border-b border-border/60 px-5 py-4"><h2 className="font-semibold">Customer Outstanding</h2><p className="mt-1 text-sm text-muted-foreground">Balances reflect the selected date and filters.</p></div><DataTable rows={displayRows} columns={columns} loading={loading} emptyText="No outstanding receivables found" className="rounded-none border-none shadow-none" /></Card>
  </div>;
}

function Metric({ title, value, tone }: { title: string; value: number; tone: "blue" | "red" | "violet" }) { const toneClass = { blue: "border-blue-500/25 bg-blue-500/5 text-blue-600 dark:text-blue-400", red: "border-rose-500/25 bg-rose-500/5 text-rose-600 dark:text-rose-400", violet: "border-violet-500/25 bg-violet-500/5 text-violet-600 dark:text-violet-400" }[tone]; return <Card className={`shadow-none ${toneClass}`}><CardContent className="p-5"><div className="text-xs font-bold uppercase tracking-wide">{title}</div><div className="mt-3 text-xl font-black text-foreground"><MoneyText value={value} /></div></CardContent></Card>; }

