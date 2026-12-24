"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import PageHeader from "@/components/app/page-header";
import AdvancedFilterBar from "@/components/app/advanced-filter-bar";
import DataTable, { Column } from "@/components/app/data-table";
import { MoneyText } from "@/components/app/money";
import { getInventorySettings, getStockAgingReport, type InventorySettings, type StockAgingBucketKey, type StockAgingReport, type StockAgingRow } from "@/lib/api/inventory";
import { inventoryFeatures } from "@/lib/inventory-features";
import { ReportsBackButton, Card, CardContent, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@lekhaly/ui";
import { AlertCircle, CalendarClock, ChevronDown, Clock, Download, FileDown, History, Hourglass, Printer, SlidersHorizontal, Timer, TimerReset, X } from "lucide-react";

const bucketLabels: Array<{ key: StockAgingBucketKey; label: string; color: string }> = [
  { key: "0-30", label: "0-30 Days", color: "bg-emerald-500" }, { key: "31-60", label: "31-60 Days", color: "bg-blue-500" },
  { key: "61-90", label: "61-90 Days", color: "bg-amber-500" }, { key: "91-180", label: "91-180 Days", color: "bg-orange-500" },
  { key: "181-365", label: "181-365 Days", color: "bg-rose-500" }, { key: "365+", label: "365+ Days", color: "bg-red-600" },
];
type Tracking = "serialized" | "batch" | "lot" | "expiry" | "kit" | "standard";
type TableRow = StockAgingRow & { isTotal?: boolean };
const columnDefs = [
  { key: "unit", label: "Unit", defaultVisible: false }, { key: "averageCost", label: "Average Cost", defaultVisible: false },
  { key: "totalQty", label: "Closing Quantity", defaultVisible: true }, { key: "totalValue", label: "Closing Value", defaultVisible: true },
  { key: "avgAge", label: "Average Age", defaultVisible: false }, { key: "oldestAge", label: "Oldest Age", defaultVisible: false },
  ...bucketLabels.map((bucket) => ({ key: bucket.key, label: bucket.label, defaultVisible: true })),
];
const n = (value: unknown) => Number(value ?? 0);

function BucketCell({ row, bucket }: { row: TableRow; bucket: StockAgingBucketKey }) {
  if (row.isTotal) return <div className="text-right font-black tabular-nums"><div>{n(row.buckets[bucket]?.qty).toLocaleString()}</div><MoneyText value={n(row.buckets[bucket]?.value)} className="text-xs font-bold" /></div>;
  const value = row.buckets[bucket];
  return <div className="text-right leading-tight tabular-nums"><div className="font-semibold">{value.qty.toLocaleString()}</div><MoneyText value={value.value} className="text-[11px] text-muted-foreground" /></div>;
}

export default function StockAgingReportPage() {
  const router = useRouter();
  const [asOf, setAsOf] = React.useState<Date | null>(new Date());
  const [report, setReport] = React.useState<StockAgingReport | null>(null);
  const [settings, setSettings] = React.useState<InventorySettings | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [group, setGroup] = React.useState("");
  const [bucket, setBucket] = React.useState<StockAgingBucketKey | "">("");
  const [tracking, setTracking] = React.useState<Tracking | "">("");
  const [includeZero, setIncludeZero] = React.useState(false);
  const [visibleColumns, setVisibleColumns] = React.useState(columnDefs.filter((column) => column.defaultVisible).map((column) => column.key));
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [draftGroup, setDraftGroup] = React.useState("");
  const [draftBucket, setDraftBucket] = React.useState<StockAgingBucketKey | "">("");
  const [draftTracking, setDraftTracking] = React.useState<Tracking | "">("");
  const [draftIncludeZero, setDraftIncludeZero] = React.useState(false);
  const [draftVisibleColumns, setDraftVisibleColumns] = React.useState(columnDefs.filter((column) => column.defaultVisible).map((column) => column.key));

  React.useEffect(() => {
    if (!settingsOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setSettingsOpen(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [settingsOpen]);

  React.useEffect(() => { getInventorySettings().then(setSettings).catch(() => setSettings(null)); }, []);
  React.useEffect(() => {
    if (!asOf) return;
    let active = true;
    setLoading(true); setError(null);
    void getStockAgingReport({ asOf: asOf.toISOString(), includeZero: true }).then((result) => { if (active) setReport(result); })
      .catch((cause: any) => { if (active) { setError(cause?.message ?? "Failed to load stock aging report."); setReport(null); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [asOf]);

  const features = inventoryFeatures(settings);
  const rows = report?.rows ?? [];
  const groups = React.useMemo(() => [...new Set(rows.map((row) => row.group).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b)), [rows]);
  const trackingOptions = React.useMemo(() => [
    ...(features.serial ? [{ value: "serialized", label: "Serialized" }] : []), ...(features.batch ? [{ value: "batch", label: "Batch Tracked" }] : []),
    ...(features.lot ? [{ value: "lot", label: "Lot Tracked" }] : []), ...(features.expiry ? [{ value: "expiry", label: "Expiry Tracked" }] : []),
    ...(features.kits ? [{ value: "kit", label: "Assemblies / Kits" }] : []), { value: "standard", label: "Standard Items" },
  ], [features.batch, features.expiry, features.kits, features.lot, features.serial]);
  const filtered = React.useMemo(() => rows.filter((row) => {
    const query = search.trim().toLocaleLowerCase();
    if (query && !row.name.toLocaleLowerCase().includes(query) && !(row.sku ?? "").toLocaleLowerCase().includes(query)) return false;
    if (group && row.group !== group) return false;
    if (bucket && row.buckets[bucket].qty <= 0) return false;
    if (!includeZero && row.totalQty <= 0) return false;
    if (tracking === "serialized" && !row.isSerialized) return false;
    if (tracking === "batch" && !row.tracksBatch) return false;
    if (tracking === "lot" && !row.tracksLot) return false;
    if (tracking === "expiry" && !row.tracksExpiry) return false;
    if (tracking === "kit" && !row.isKit) return false;
    if (tracking === "standard" && (row.isSerialized || row.tracksBatch || row.tracksLot || row.tracksExpiry || row.isKit)) return false;
    return true;
  }), [bucket, group, includeZero, rows, search, tracking]);

  const totals = filtered.reduce((sum, row) => {
    sum.qty += row.totalQty; sum.value += row.totalValue; sum.weightedAge += row.avgAgeDays * row.totalQty; sum.oldest = Math.max(sum.oldest, row.oldestAgeDays);
    for (const item of bucketLabels) { sum.buckets[item.key].qty += row.buckets[item.key].qty; sum.buckets[item.key].value += row.buckets[item.key].value; }
    return sum;
  }, { qty: 0, value: 0, weightedAge: 0, oldest: 0, buckets: Object.fromEntries(bucketLabels.map(({ key }) => [key, { qty: 0, value: 0 }])) } as { qty: number; value: number; weightedAge: number; oldest: number; buckets: Record<StockAgingBucketKey, { qty: number; value: number }> });
  const totalRow: TableRow = { itemId: "__total__", name: "Total", sku: null, unit: "", group: "", totalQty: totals.qty, totalValue: totals.value, avgAgeDays: totals.qty ? totals.weightedAge / totals.qty : 0, oldestAgeDays: totals.oldest, buckets: totals.buckets, layers: [], isTotal: true };
  const displayRows: TableRow[] = [...filtered, ...(filtered.length ? [totalRow] : [])];

  const columns: Column<TableRow>[] = [
    { key: "item", header: "Item", width: 260, cell: (row) => row.isTotal ? <span className="font-black">Total</span> : <div className="flex flex-col"><span className="font-bold">{row.name}</span><span className="text-[10px] uppercase text-muted-foreground">{[row.sku, row.group].filter(Boolean).join(" / ") || "No SKU"}</span></div> },
    ...(visibleColumns.includes("unit") ? [{ key: "unit", header: "Unit", width: 90, cell: (row: TableRow) => <span className="text-xs uppercase">{row.isTotal ? "" : row.unit ?? "-"}</span> }] : []),
    ...(visibleColumns.includes("averageCost") ? [{ key: "averageCost", header: <span className="block text-right">Average Cost</span>, align: "right" as const, width: 140, cell: (row: TableRow) => <MoneyText value={row.totalQty ? row.totalValue / row.totalQty : 0} className="whitespace-nowrap" /> }] : []),
    ...(visibleColumns.includes("totalQty") ? [{ key: "totalQty", header: <span className="block text-right">Closing Qty</span>, align: "right" as const, width: 115, cell: (row: TableRow) => <span className="font-bold tabular-nums">{n(row.totalQty).toLocaleString(undefined, { maximumFractionDigits: 2 })}</span> }] : []),
    ...(visibleColumns.includes("totalValue") ? [{ key: "totalValue", header: <span className="block text-right">Closing Value</span>, align: "right" as const, width: 150, cell: (row: TableRow) => <MoneyText value={row.totalValue} className="whitespace-nowrap font-bold" /> }] : []),
    ...(visibleColumns.includes("avgAge") ? [{ key: "avgAge", header: <span className="block text-right">Avg Age</span>, align: "right" as const, width: 110, cell: (row: TableRow) => <span>{row.isTotal ? (totals.qty ? Math.round(totals.weightedAge / totals.qty) : 0) : row.avgAgeDays} days</span> }] : []),
    ...(visibleColumns.includes("oldestAge") ? [{ key: "oldestAge", header: <span className="block text-right">Oldest Age</span>, align: "right" as const, width: 120, cell: (row: TableRow) => <span>{row.oldestAgeDays} days</span> }] : []),
    ...bucketLabels.filter((item) => visibleColumns.includes(item.key)).map<Column<TableRow>>((item) => ({ key: item.key, header: <span className="block text-right">{item.label}</span>, align: "right", width: 135, cell: (row) => <BucketCell row={row} bucket={item.key} /> })),
  ];

  const openSettings = () => { setDraftGroup(group); setDraftBucket(bucket); setDraftTracking(tracking); setDraftIncludeZero(includeZero); setDraftVisibleColumns([...visibleColumns]); setSettingsOpen(true); };
  const resetSettings = () => { setDraftGroup(""); setDraftBucket(""); setDraftTracking(""); setDraftIncludeZero(false); setDraftVisibleColumns(columnDefs.filter((column) => column.defaultVisible).map((column) => column.key)); };
  const applySettings = () => { setGroup(draftGroup); setBucket(draftBucket); setTracking(draftTracking); setIncludeZero(draftIncludeZero); setVisibleColumns(draftVisibleColumns); setSettingsOpen(false); };
  const exportReport = async (format: "csv" | "xlsx" | "pdf") => {
    const head = ["Item", "SKU", "Group", "Unit", "Closing Quantity", "Closing Value", "Average Age Days", "Oldest Age Days", ...bucketLabels.flatMap(({ label }) => [`${label} Quantity`, `${label} Value`])];
    const data = [...filtered.map((row) => [row.name, row.sku ?? "", row.group ?? "", row.unit ?? "", row.totalQty, row.totalValue, row.avgAgeDays, row.oldestAgeDays, ...bucketLabels.flatMap(({ key }) => [row.buckets[key].qty, row.buckets[key].value])]), ["Total", "", "", "", totals.qty, totals.value, totals.qty ? totals.weightedAge / totals.qty : 0, totals.oldest, ...bucketLabels.flatMap(({ key }) => [totals.buckets[key].qty, totals.buckets[key].value])]];
    const filename = "stock-aging-report";
    if (format === "csv") { const csv = [head, ...data].map((line) => line.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\n"); const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = `${filename}.csv`; link.click(); URL.revokeObjectURL(url); return; }
    if (format === "xlsx") { const XLSX = await import("xlsx"); const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([head, ...data]), "Stock Aging"); XLSX.writeFile(book, `${filename}.xlsx`); return; }
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]); const doc = new jsPDF({ orientation: "landscape" }); doc.text(`Stock Aging Report - ${report?.meta.valuationMethod === "fifo" ? "FIFO" : "Weighted Average"}`, 14, 16); autoTable(doc, { head: [head], body: data, startY: 22, styles: { fontSize: 7 } }); doc.save(`${filename}.pdf`);
  };

  return <div className="space-y-6 pb-10 text-foreground">
    <ReportsBackButton onBack={() => router.back()} onDestination={() => router.push("/dashboard")} destinationLabel="Go to Dashboard" reportCategory="Inventory" />
    <PageHeader title="Stock Aging Report" description={`Review on-hand quantities and value by stock age. Valuation follows Inventory Configuration (${report?.meta.valuationMethod === "fifo" || (!report?.meta.valuationMethod && settings?.costingMethod === "fifo") ? "FIFO" : "Moving Average"}).`} icon={Hourglass} iconContainerClassName="bg-blue-600 shadow-lg shadow-blue-500/20" actions={<div className="flex gap-2 print:hidden"><Button variant="outline" onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Print</Button><DropdownMenu><DropdownMenuTrigger asChild><Button><Download className="mr-2 h-4 w-4" />Export<ChevronDown className="ml-2 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">{(["pdf", "xlsx", "csv"] as const).map((format) => <DropdownMenuItem key={format} onClick={() => void exportReport(format)}><FileDown className="mr-2 h-4 w-4" />Export {format.toUpperCase()}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu></div>} />
    <AdvancedFilterBar config={{ search: { enabled: true, placeholder: "Search items or SKU..." }, dateRange: { enabled: true, defaultRange: "today", allowCustom: true, allowComparison: false }, filters: [], columns: [], theme: { accentColor: "blue", density: "comfortable", variant: "flat" } }} className="print:hidden" onSearch={setSearch} onFilterChange={(state: any) => { const date = state.dateRange?.to ?? state.dateRange?.from; if (date) setAsOf(date); }} inlineActions={<Button type="button" variant="outline" onClick={openSettings} className="h-10 shrink-0 gap-2 rounded-xl px-3 text-sm font-semibold"><SlidersHorizontal className="h-4 w-4 text-primary" />Filter Settings</Button>} />
    {settingsOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6"><button type="button" aria-label="Close Filter Settings" onClick={() => setSettingsOpen(false)} className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]" /><div role="dialog" aria-modal="true" aria-label="Stock Aging Filter Settings" className="relative z-[101] flex max-h-[min(88vh,820px)] min-h-0 w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"><header className="flex shrink-0 items-start justify-between border-b border-border px-5 py-4"><div><h3 className="font-semibold">Filter Settings</h3><p className="mt-1 text-sm text-muted-foreground">Filter stock aging and choose which columns appear.</p></div><button type="button" aria-label="Close Filter Settings" onClick={() => setSettingsOpen(false)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button></header><div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 sm:p-5"><section className="rounded-xl border border-border bg-muted/20 p-3"><h4 className="mb-3 font-semibold">Stock Filters</h4><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-medium text-muted-foreground">Item Group<select value={draftGroup} onChange={(event) => setDraftGroup(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"><option value="">All Groups</option>{groups.map((value) => <option key={value} value={value}>{value}</option>)}</select></label><label className="text-xs font-medium text-muted-foreground">Aging Bucket<select value={draftBucket} onChange={(event) => setDraftBucket(event.target.value as StockAgingBucketKey | "")} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"><option value="">All Buckets</option>{bucketLabels.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}</select></label><label className="text-xs font-medium text-muted-foreground">Tracking Type<select value={draftTracking} onChange={(event) => setDraftTracking(event.target.value as Tracking | "")} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"><option value="">All Tracking Types</option>{trackingOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select></label></div><label className="mt-3 flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm"><input type="checkbox" checked={draftIncludeZero} onChange={(event) => setDraftIncludeZero(event.target.checked)} className="h-4 w-4 accent-primary" />Include zero-stock items</label></section><section><div className="mb-2 flex items-center justify-between"><h4 className="font-semibold">Visible Columns</h4><span className="text-xs text-muted-foreground">{draftVisibleColumns.length + 1} selected</span></div><div className="grid gap-1 sm:grid-cols-2"><label className="flex min-h-10 items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm"><input type="checkbox" checked disabled className="h-4 w-4 accent-primary" />Item</label>{columnDefs.map(({ key, label }) => <label key={key} className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm ${draftVisibleColumns.includes(key) ? "border-primary/30 bg-primary/5" : "border-transparent hover:bg-muted/50"}`}><input type="checkbox" checked={draftVisibleColumns.includes(key)} onChange={(event) => setDraftVisibleColumns((current) => event.target.checked ? [...current, key] : current.filter((column) => column !== key))} className="h-4 w-4 accent-primary" />{label}</label>)}</div></section></div><footer className="grid shrink-0 gap-2 border-t border-border bg-card p-3 sm:grid-cols-2 sm:px-5"><Button type="button" variant="outline" onClick={resetSettings}>Reset To Default</Button><Button type="button" onClick={applySettings}>Apply Settings</Button></footer></div></div>}
    {!features.inventory && settings && <Card className="border-dashed border-border/70"><CardContent className="py-12 text-center text-sm text-muted-foreground">Enable Inventory Tracking in Configuration to use the Stock Aging Report.</CardContent></Card>}
    {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive"><AlertCircle className="h-4 w-4" />{error}</div>}
    {features.inventory && <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 print:hidden">{bucketLabels.map((item, index) => <AgingBucketCard key={item.key} title={item.label} amount={totals.buckets[item.key].value} quantity={totals.buckets[item.key].qty} icon={[Clock, Timer, History, CalendarClock, TimerReset, AlertCircle][index]} tone={index} />)}</div>
      <Card className="overflow-hidden border-border/50 shadow-xl shadow-foreground/5"><div className="border-b border-border/60 px-5 py-4"><h2 className="font-semibold">Stock Aging by Item</h2><p className="mt-1 text-sm text-muted-foreground">As of the selected date; bucket cells show quantity and value.</p></div><DataTable rows={[...filtered, ...(filtered.length ? [totalRow] : [])]} columns={columns} loading={loading} emptyText="No stock aging records found" className="rounded-none border-none shadow-none" /></Card>
    </>}
  </div>;
}

function AgingBucketCard({ title, amount, quantity, icon: Icon, tone }: { title: string; amount: number; quantity: number; icon: React.ElementType; tone: number }) {
  const colors = ["text-emerald-500", "text-blue-500", "text-amber-500", "text-orange-500", "text-rose-500", "text-red-500"];
  return <Card className={`min-w-0 border-border/50 shadow-none ${tone === 5 ? "bg-red-500/5 ring-1 ring-red-500/20" : "bg-muted/10"}`}><CardContent className="min-w-0 p-3 sm:p-4"><div className="mb-2 flex items-center justify-between gap-1"><div className={`truncate text-[9px] font-bold uppercase tracking-wide ${tone === 5 ? "text-red-600" : "text-muted-foreground"}`}>{title}</div><Icon className={`h-4 w-4 shrink-0 ${colors[tone]}`} /></div><div className="whitespace-nowrap text-[14px] font-black tracking-tight text-foreground sm:text-[15px]"><MoneyText value={amount} /></div><div className="mt-1 text-[11px] text-muted-foreground">{quantity.toLocaleString(undefined, { maximumFractionDigits: 2 })} qty</div></CardContent></Card>;
}
