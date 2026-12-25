"use client";

import * as React from "react";
import { useNavigate } from "react-router-dom";
import PageHeader from "@/components/app/page-header";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { MoneyText } from "@/components/app/money";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";
import { getInventorySettings, getStockValuationReport, type InventorySettings, type StockValuationLayer, type StockValuationRow } from "@/lib/api/inventory";
import { getInventoryReconciliation } from "@/lib/api/reports";
import { inventoryFeatures } from "@/lib/inventory-features";
import { ReportsBackButton, Button, Card, CardContent, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, ReportLoadingSkeleton } from "@lekhaly/ui";
import { AlertCircle, Boxes, ChevronDown, Download, FileDown, Layers3, PackageCheck, Printer, SlidersHorizontal, Warehouse, X } from "lucide-react";

type ViewMode = "item" | "warehouse" | "layers";
type SortMode = "name" | "value" | "quantity" | "category";
type Row = { item: StockValuationRow; warehouse: string; qty: number; value: number; unitCost: number; layer?: StockValuationLayer; key: string };
const formatQty = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });
const localDate = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; };
const localDateString = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export default function StockValuationReportPage() {
  const navigate = useNavigate();
  const { dateFormat } = useDateFormat();
  const [rows, setRows] = React.useState<StockValuationRow[]>([]);
  const [settings, setSettings] = React.useState<InventorySettings | null>(null);
  const [reconciliation, setReconciliation] = React.useState<any>(null);
  const [asOf, setAsOf] = React.useState(localDate);
  const [search, setSearch] = React.useState("");
  const [group, setGroup] = React.useState("all");
  const [warehouse, setWarehouse] = React.useState("all");
  const [view, setView] = React.useState<ViewMode>("item");
  const [sortBy, setSortBy] = React.useState<SortMode>("name");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState<50 | 100 | "all">(50);
  const [includeZero, setIncludeZero] = React.useState(false);
  const [showTracking, setShowTracking] = React.useState(false);
  const [visible, setVisible] = React.useState<string[]>(["unit", "qty", "unitCost", "value"]);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    void Promise.all([
      getStockValuationReport({ asOf: new Date(`${asOf}T12:00:00`).toISOString(), includeZero }),
      getInventorySettings()
    ]).then(([report, inventorySettings]) => {
      if (!active) return;
      setRows(report.rows); setSettings(inventorySettings);
    }).catch((cause: any) => { if (active) { setRows([]); setError(cause?.message ?? "Could not load stock valuation."); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [asOf, includeZero]);

  React.useEffect(() => { void getInventoryReconciliation().then((raw) => {
    const source: any = (raw as any)?.data ?? (raw as any)?.result ?? raw;
    const ledgerValue = Number(source?.ledgerValue ?? 0);
    const layerValue = Number(source?.layerValue ?? 0);
    const difference = Number(source?.difference ?? ledgerValue - layerValue);
    setReconciliation({ ...source, ledgerValue, layerValue, difference, reconciled: source?.reconciled ?? Math.abs(difference) < 0.005 });
  }).catch(() => setReconciliation(null)); }, []);
  React.useEffect(() => {
    if (!settingsOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setSettingsOpen(false); };
    window.addEventListener("keydown", close); return () => window.removeEventListener("keydown", close);
  }, [settingsOpen]);

  const features = inventoryFeatures(settings);
  const groups = React.useMemo(() => [...new Set(rows.map((row) => row.group).filter(Boolean) as string[])].sort(), [rows]);
  const warehouses = React.useMemo(() => [...new Set(rows.flatMap((row) => row.layers.map((layer) => layer.warehouseName).filter(Boolean) as string[]))].sort(), [rows]);
  const filtered = React.useMemo(() => rows.filter((row) => {
    const q = search.trim().toLocaleLowerCase();
    return (!q || row.name.toLocaleLowerCase().includes(q) || (row.sku ?? "").toLocaleLowerCase().includes(q)) &&
      (group === "all" || row.group === group) && (warehouse === "all" || row.layers.some((layer) => layer.warehouseName === warehouse)) &&
      (includeZero || row.totalQty > 0) && (!showTracking || row.isSerialized || row.isKit || row.tracksBatch || row.tracksLot || row.tracksExpiry);
  }), [group, includeZero, rows, search, showTracking, warehouse]);
  const sortedFiltered = React.useMemo(() => [...filtered].sort((a, b) => {
    if (sortBy === "value") return b.totalValue - a.totalValue;
    if (sortBy === "quantity") return b.totalQty - a.totalQty;
    if (sortBy === "category") return (a.group ?? "").localeCompare(b.group ?? "") || a.name.localeCompare(b.name);
    return a.name.localeCompare(b.name);
  }), [filtered, sortBy]);

  const displayRows = React.useMemo<Row[]>(() => {
    if (view === "item") return sortedFiltered.map((item) => ({ item, warehouse: "All Warehouses", qty: item.totalQty, value: item.totalValue, unitCost: item.avgCost, key: item.itemId }));
    if (view === "layers") return sortedFiltered.flatMap((item) => item.layers.map((layer, index) => ({ item, warehouse: [layer.warehouseName, layer.binName].filter(Boolean).join(" / ") || "Unassigned", qty: layer.qty, value: layer.value, unitCost: layer.unitCost, layer, key: `${item.itemId}-${index}-${layer.receivedDate}` })));
    const grouped = new Map<string, Row>();
    for (const item of sortedFiltered) for (const [index, layer] of item.layers.entries()) {
      const name = [layer.warehouseName, layer.binName].filter(Boolean).join(" / ") || "Unassigned";
      const key = `${item.itemId}-${name}`;
      const current = grouped.get(key) ?? { item, warehouse: name, qty: 0, value: 0, unitCost: 0, key };
      current.qty += layer.qty; current.value += layer.value; current.unitCost = current.qty ? current.value / current.qty : 0;
      grouped.set(key, current);
    }
    return [...grouped.values()];
  }, [sortedFiltered, view]);
  const pageCount = pageSize === "all" ? 1 : Math.max(1, Math.ceil(displayRows.length / pageSize));
  const pageRows = pageSize === "all" ? displayRows : displayRows.slice((page - 1) * pageSize, page * pageSize);
  React.useEffect(() => { setPage((current) => Math.min(current, pageCount)); }, [pageCount]);
  const totalValue = filtered.reduce((sum, row) => sum + row.totalValue, 0);
  const totalQty = filtered.reduce((sum, row) => sum + row.totalQty, 0);
  const groupTotals = React.useMemo(() => {
    const values = new Map<string, number>();
    for (const row of filtered) values.set(row.group || "Uncategorized", (values.get(row.group || "Uncategorized") ?? 0) + row.totalValue);
    return [...values.entries()].sort((a, b) => b[1] - a[1]);
  }, [filtered]);
  const currentAsOf = asOf === localDate();
  const formattedAsOf = getDateDisplay({ ad: asOf, format: dateFormat }).primary;

  const exportReport = async (format: "csv" | "xlsx" | "pdf") => {
    const headers = ["Item", "SKU", "Category", "Warehouse", "Unit", "Quantity", "Unit Cost", "Total Value", "Received Date", "Batch", "Lot", "Expiry"];
    const data = displayRows.map((row) => [row.item.name, row.item.sku ?? "", row.item.group ?? "", row.warehouse, row.item.unit ?? "", row.qty, row.unitCost, row.value, row.layer?.receivedDate ? getDateDisplay({ ad: row.layer.receivedDate, format: dateFormat }).primary : "", row.layer?.batchNo ?? "", row.layer?.lotNo ?? "", row.layer?.expiryDate ? getDateDisplay({ ad: row.layer.expiryDate, format: dateFormat }).primary : ""]);
    if (format === "csv") {
      const csv = [headers, ...data, ["Total", "", "", "", "", totalQty, "", totalValue]].map((line) => line.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\n");
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = "stock-valuation.csv"; link.click(); URL.revokeObjectURL(url); return;
    }
    if (format === "xlsx") { const XLSX = await import("xlsx"); const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headers, ...data, ["Total", "", "", "", "", totalQty, "", totalValue]]), "Stock Valuation"); XLSX.writeFile(book, "stock-valuation.xlsx"); return; }
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]); const doc = new jsPDF({ orientation: "landscape" }); doc.text(`Stock Valuation Â· As of ${asOf}`, 14, 14); autoTable(doc, { head: [headers], body: [...data, ["Total", "", "", "", "", String(totalQty), "", String(totalValue), "", "", "", ""]], startY: 20, styles: { fontSize: 7 } }); doc.save("stock-valuation.pdf");
  };

  return <div className="space-y-6 pb-10 text-foreground">
    <ReportsBackButton onBack={() => navigate(-1)} onDestination={() => navigate("/dashboard")} destinationLabel="Go to Dashboard" reportCategory="Inventory" />
    <PageHeader title="Stock Valuation" description={`Inventory carrying values using the configured ${settings?.costingMethod === "fifo" ? "FIFO" : "moving average"} costing method.`} icon={Boxes} iconContainerClassName="bg-blue-600 shadow-lg shadow-blue-500/20" actions={<div className="flex gap-2 print:hidden"><Button variant="outline" onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Print</Button><DropdownMenu><DropdownMenuTrigger asChild><Button><Download className="mr-2 h-4 w-4" />Export<ChevronDown className="ml-2 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">{(["pdf", "xlsx", "csv"] as const).map((format) => <DropdownMenuItem key={format} onClick={() => void exportReport(format)}><FileDown className="mr-2 h-4 w-4" />Export {format.toUpperCase()}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu></div>} />

    <AdvancedFilterBar config={{ search: { enabled: true, placeholder: "Search item name or code..." }, dateRange: { enabled: true, defaultRange: "today", allowCustom: true, allowComparison: false, label: "As of Date" }, filters: [], columns: [], theme: { accentColor: "blue", density: "comfortable", variant: "flat" } }} className="print:hidden" onChange={(state: FilterValueState) => { setSearch(state.search ?? ""); const selectedDate = state.dateRange?.to; if (selectedDate) setAsOf(localDateString(selectedDate)); }} inlineActions={<Button type="button" variant="outline" onClick={() => setSettingsOpen(true)} className="h-9 shrink-0 gap-2 rounded-xl"><SlidersHorizontal className="h-4 w-4 text-primary" />Filter Settings</Button>} />

    {settingsOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6"><button aria-label="Close filters" onClick={() => setSettingsOpen(false)} className="absolute inset-0 bg-black/50 backdrop-blur-sm" /><div role="dialog" aria-modal="true" aria-label="Stock valuation filter settings" className="relative z-[101] flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"><header className="flex items-center justify-between border-b border-border px-5 py-4"><div><h2 className="text-lg font-semibold">Filter Settings</h2><p className="text-sm text-muted-foreground">Set warehouse, category, sorting, and visible columns. Choose the as-of date from the toolbar.</p></div><button onClick={() => setSettingsOpen(false)} aria-label="Close"><X className="h-5 w-5" /></button></header><div className="space-y-5 overflow-y-auto p-5"><section className="grid gap-4 rounded-xl border border-border bg-muted/20 p-4 sm:grid-cols-2"><label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">Warehouse<select value={warehouse} onChange={(event) => setWarehouse(event.target.value)} className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"><option value="all">All Warehouses</option>{warehouses.map((value) => <option key={value}>{value}</option>)}</select></label><label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">Category<select value={group} onChange={(event) => setGroup(event.target.value)} className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"><option value="all">All Categories</option>{groups.map((value) => <option key={value}>{value}</option>)}</select></label><label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground sm:col-span-2">Sort By<select value={sortBy} onChange={(event) => setSortBy(event.target.value as SortMode)} className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"><option value="name">Item Name</option><option value="value">Highest Value</option><option value="quantity">Highest Quantity</option><option value="category">Category</option></select></label></section><label className="flex items-center gap-3 rounded-xl border border-border px-3 py-3 text-sm"><input type="checkbox" checked={includeZero} onChange={(event) => setIncludeZero(event.target.checked)} className="accent-primary" />Include zero-stock items</label><label className="flex items-center gap-3 rounded-xl border border-border px-3 py-3 text-sm"><input type="checkbox" checked={showTracking} onChange={(event) => setShowTracking(event.target.checked)} className="accent-primary" />Only tracked items</label><div><h3 className="mb-2 font-semibold">Visible Columns</h3><div className="grid gap-2 sm:grid-cols-2">{[["unit", "Unit"], ["qty", "Quantity"], ["unitCost", "Unit Cost"], ["value", "Total Value"], ["tracking", "Tracking"], ["received", "Received Date"], ["batch", "Batch / Lot"], ["expiry", "Expiry"]].map(([key, label]) => <label key={key} className="flex items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-sm"><input type="checkbox" checked={visible.includes(key)} onChange={(event) => setVisible((current) => event.target.checked ? [...current, key] : current.filter((item) => item !== key))} className="accent-primary" />{label}</label>)}</div></div></div><footer className="border-t border-border p-4 text-right"><Button onClick={() => setSettingsOpen(false)}>Apply Filters</Button></footer></div></div>}

    {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive"><AlertCircle className="h-4 w-4" />{error}</div>}
    {!features.inventory && settings && <Card><CardContent className="py-10 text-center text-muted-foreground">Enable Inventory Tracking in Configuration to use Stock Valuation.</CardContent></Card>}
    {features.inventory && loading && !settings ? <ReportLoadingSkeleton label="stock valuation" columns={10} summaryCards={4} /> : features.inventory && <>
      <div className="grid gap-3 sm:grid-cols-3"><Metric title="Inventory Value" icon={PackageCheck}><MoneyText value={totalValue} /></Metric><Metric title="Valued Items" icon={Boxes}>{filtered.filter((row) => row.totalQty > 0).length.toLocaleString()}</Metric><Metric title="Stock Quantity" icon={Layers3}>{formatQty(totalQty)} <span className="text-sm font-medium text-muted-foreground">across items / units</span></Metric></div>
      <div className="grid gap-3 sm:grid-cols-2"><Metric title="GL Inventory" icon={Warehouse}>{currentAsOf ? reconciliation ? <MoneyText value={reconciliation.ledgerValue ?? 0} /> : "Loading live balance..." : <span className="text-muted-foreground">Today's balance only</span>}</Metric><Metric title="Reconciliation" icon={AlertCircle}>{currentAsOf ? reconciliation ? <div className={reconciliation.reconciled ? "text-emerald-600" : "text-amber-600"}><div>{reconciliation.reconciled ? "Matched" : Math.abs(reconciliation.difference) >= 0.005 ? <>Difference: <MoneyText value={reconciliation.difference} /></> : "Review setup"}</div>{!reconciliation.reconciled && reconciliation.reasons?.[0] && <div className="mt-1 text-xs font-medium text-muted-foreground">{reconciliation.reasons[0]}</div>}</div> : "Loading live check..." : <span className="text-muted-foreground">Historical GL comparison unavailable</span>}</Metric></div>
      <Card className="border-border/50 shadow-none"><CardContent className="p-5"><div className="mb-4"><h2 className="font-semibold">Valuation by Category</h2><p className="text-sm text-muted-foreground">Share of inventory carrying value at the selected date. Categories without valued stock are omitted.</p></div>{groupTotals.length ? <div className="space-y-3">{groupTotals.map(([name, value]) => <div key={name} className="grid grid-cols-[minmax(100px,180px)_1fr_auto] items-center gap-3 text-sm"><span className="truncate font-medium">{name}</span><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${totalValue ? Math.max(1, value / totalValue * 100) : 0}%` }} /></div><MoneyText value={value} className="whitespace-nowrap font-semibold" /></div>)}</div> : <p className="py-5 text-sm text-muted-foreground">No category valuation is available.</p>}</CardContent></Card>
      <Card className="overflow-hidden border-border/50 shadow-xl shadow-foreground/5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 px-5 py-4">
          <div><h2 className="font-semibold">Inventory Valuation Detail</h2><p className="mt-1 text-sm text-muted-foreground">Ledger-backed balances as of {formattedAsOf} · {filtered.length} items</p></div>
          <div className="flex rounded-xl border border-border bg-muted/40 p-1">{([["item", "By Item"], ["warehouse", "By Warehouse"], ["layers", "Cost Layers"]] as const).map(([key, label]) => <button key={key} onClick={() => setView(key)} className={`rounded-lg px-3 py-2 text-sm font-semibold ${view === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>)}</div>
        </div>
        <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-sm">
          <thead className="bg-muted/35 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3 text-left">Item</th>{visible.includes("unit") && <th className="px-4 py-3 text-left">Unit</th>}<th className="px-4 py-3 text-left">Warehouse</th>{visible.includes("qty") && <th className="px-4 py-3 text-right">Qty</th>}{visible.includes("unitCost") && <th className="px-4 py-3 text-right">Unit Cost</th>}{visible.includes("value") && <th className="px-4 py-3 text-right">Total Value</th>}{visible.includes("tracking") && <th className="px-4 py-3 text-left">Tracking</th>}{visible.includes("received") && <th className="px-4 py-3 text-left">Received</th>}{visible.includes("batch") && <th className="px-4 py-3 text-left">Batch / Lot</th>}{visible.includes("expiry") && <th className="px-4 py-3 text-left">Expiry</th>}</tr></thead>
          <tbody>
            {pageRows.map((row) => (
              <tr key={row.key} onClick={() => navigate(`/items/view/${row.item.itemId}?tab=ledger`)} className="cursor-pointer border-t border-border/60 hover:bg-muted/30">
                <td className="px-4 py-3"><span className="font-semibold">{row.item.name}</span><div className="text-xs text-muted-foreground">{row.item.sku ?? ""} · {row.item.group ?? "Uncategorized"}</div></td>
                {visible.includes("unit") && <td className="px-4 py-3">{row.item.unit ?? "—"}</td>}
                <td className="px-4 py-3">{row.warehouse}</td>
                {visible.includes("qty") && <td className="px-4 py-3 text-right tabular-nums">{formatQty(row.qty)}</td>}
                {visible.includes("unitCost") && <td className="px-4 py-3 text-right"><MoneyText value={row.unitCost} /></td>}
                {visible.includes("value") && <td className="px-4 py-3 text-right font-semibold"><MoneyText value={row.value} /></td>}
                {visible.includes("tracking") && <td className="px-4 py-3">{[row.item.isSerialized && "Serial", row.item.tracksBatch && "Batch", row.item.tracksLot && "Lot", row.item.tracksExpiry && "Expiry", row.item.isKit && "Kit"].filter(Boolean).join(" · ") || "Standard"}</td>}
                {visible.includes("received") && <td className="px-4 py-3">{row.layer?.receivedDate ? getDateDisplay({ ad: row.layer.receivedDate, format: dateFormat }).primary : "—"}</td>}
                {visible.includes("batch") && <td className="px-4 py-3">{[row.layer?.batchNo, row.layer?.lotNo].filter(Boolean).join(" / ") || "—"}</td>}
                {visible.includes("expiry") && <td className="px-4 py-3">{row.layer?.expiryDate ? getDateDisplay({ ad: row.layer.expiryDate, format: dateFormat }).primary : "—"}</td>}
              </tr>
            ))}
            {!displayRows.length && <tr><td colSpan={10} className="px-4 py-12 text-center text-muted-foreground">{loading ? "Loading stock valuation…" : "No inventory valuation rows match these filters."}</td></tr>}
          </tbody>
          <tfoot className="border-t-2 border-border bg-muted/30 font-bold"><tr><td colSpan={10} className="px-4 py-3">Total Inventory Value <span className="float-right"><MoneyText value={totalValue} /></span></td></tr></tfoot>
        </table></div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-sm text-muted-foreground"><div>{pageSize === "all" ? `All ${displayRows.length.toLocaleString()} rows` : `Page ${page} of ${pageCount} · ${displayRows.length.toLocaleString()} rows`} · Total quantity {formatQty(totalQty)} · {settings?.costingMethod === "fifo" ? "FIFO" : "Moving Average"}<label className="ml-3 inline-flex items-center gap-2">Rows per page<select value={pageSize} onChange={(event) => { setPageSize(event.target.value === "all" ? "all" : Number(event.target.value) as 50 | 100); setPage(1); }} className="h-9 rounded-lg border border-border bg-background px-2 text-foreground"><option value={50}>50</option><option value={100}>100</option><option value="all">All</option></select></label></div><div className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1 || pageSize === "all"} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button><Button variant="outline" size="sm" disabled={page >= pageCount || pageSize === "all"} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</Button></div></div>
      </Card>
    </>}
  </div>;
}

function Metric({ title, icon: Icon, children }: { title: string; icon: React.ElementType; children: React.ReactNode }) { return <Card className="min-w-0 border-border/50 bg-muted/10 shadow-none"><CardContent className="p-4 sm:p-5"><div className="mb-3 flex items-center justify-between gap-2"><span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{title}</span><Icon className="h-4 w-4 text-primary" /></div><div className="text-xl font-black tabular-nums sm:text-2xl">{children}</div></CardContent></Card>; }