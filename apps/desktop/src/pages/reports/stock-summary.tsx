"use client";

import * as React from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, Boxes, Download, FileDown, Printer, RefreshCw, PackageCheck, CircleAlert, PackageX, ChevronDown } from "lucide-react";
import PageHeader from "@/components/app/page-header";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import DataTable, { type Column } from "@/components/app/data-table";
import { getInventorySettings, getStockReport, type InventorySettings, type StockReportRow } from "@/lib/api/inventory";
import { listWarehouses, type Warehouse } from "@/lib/api/warehouses";
import { inventoryFeatures } from "@/lib/inventory-features";
import { adToBs } from "@/lib/dates/convert";
import { useDateFormat } from "@/lib/date-format";
import { Button, Card, CardContent, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, ReportsBackButton } from "@lekhaly/ui";

type StockRow = StockReportRow & { warehouseName: string; warehouseId: string | null };
type WarehouseRow = { id: string; name: string; items: number; onHand: number; reserved: number; available: number; low: number; out: number };
const number = (value: unknown) => Number(value ?? 0);
const dateValue = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const dateLabel = (date: Date | null, format: string) => !date ? "—" : format === "bs" ? adToBs(dateValue(date)) : date.toLocaleDateString("en-CA");
const qty = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });

function SummaryCard({ title, value, icon: Icon, tone }: { title: string; value: number; icon: React.ElementType; tone: "blue" | "green" | "amber" | "red" }) {
  const palette = { blue: "border-blue-500/20 bg-blue-500/5 text-blue-600", green: "border-emerald-500/20 bg-emerald-500/5 text-emerald-600", amber: "border-amber-500/20 bg-amber-500/5 text-amber-600", red: "border-rose-500/20 bg-rose-500/5 text-rose-600" }[tone];
  return <Card className={`min-w-0 ${palette.split(" ")[0]} ${palette.split(" ")[1]}`}><CardContent className="p-4 sm:p-5"><div className="flex items-center justify-between gap-3"><span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{title}</span><Icon className={`h-4 w-4 shrink-0 ${palette.split(" ")[2]}`} /></div><div className="mt-3 whitespace-nowrap text-2xl font-black tabular-nums text-foreground">{value.toLocaleString()}</div></CardContent></Card>;
}

export default function StockSummaryReportPage() {
  const navigate = useNavigate();
  const { dateFormat } = useDateFormat();
  const [asOf, setAsOf] = React.useState<Date>(new Date());
  const [search, setSearch] = React.useState("");
  const [selectedWarehouse, setSelectedWarehouse] = React.useState("all");
  const [selectedCategory, setSelectedCategory] = React.useState("all");
  const [view, setView] = React.useState<"item" | "warehouse">("item");
  const [visibleColumns, setVisibleColumns] = React.useState<string[]>(["item", "warehouse", "onHand", "reserved", "available", "status"]);
  const [rows, setRows] = React.useState<StockRow[]>([]);
  const [warehouseStock, setWarehouseStock] = React.useState<StockRow[]>([]);
  const [warehouses, setWarehouses] = React.useState<Warehouse[]>([]);
  const [settings, setSettings] = React.useState<InventorySettings | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(50);

  React.useEffect(() => { void getInventorySettings().then(setSettings).catch(() => setSettings(null)); void listWarehouses().then(setWarehouses).catch(() => setWarehouses([])); }, []);
  React.useEffect(() => {
    let active = true;
    setLoading(true); setError(null);
    const end = new Date(asOf); end.setHours(23, 59, 59, 999);
    const asOfQuery = { to: end.toISOString() };
    void Promise.all([
      getStockReport(asOfQuery).then((items) => items.map((item) => ({ ...item, warehouseId: null, warehouseName: "All Warehouses" }))),
      Promise.all(warehouses.map(async (warehouse) => ({ warehouse, items: await getStockReport({ ...asOfQuery, warehouseId: warehouse.id }) }))),
    ]).then(([allRows, perWarehouse]) => {
      if (!active) return;
      const byWarehouse: StockRow[] = perWarehouse.flatMap(({ warehouse, items }) => items.map((item) => ({ ...item, warehouseId: warehouse.id, warehouseName: warehouse.name })));
      const itemRows = allRows.filter((row) => row.type === "goods" && row.trackInventory !== false).map((row) => {
        const matching = byWarehouse.filter((entry) => entry.id === row.id && number(entry.closingQty) !== 0);
        const names = [...new Set(matching.map((entry) => entry.warehouseName))];
        return { ...row, warehouseId: names.length === 1 ? matching[0]?.warehouseId ?? row.defaultWarehouseId ?? null : null, warehouseName: names.length ? names.join(", ") : warehouses.find((w) => w.id === row.defaultWarehouseId)?.name ?? "Unassigned" };
      });
      setRows(itemRows); setWarehouseStock(byWarehouse); setError(null);
    }).catch((cause: any) => { if (active) { setRows([]); setWarehouseStock([]); setError(cause?.message ?? "Unable to load stock summary."); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [asOf, reloadKey, warehouses]);

  const categories = React.useMemo(() => [...new Set(rows.map((row) => row.parentGroup?.trim()).filter((value): value is string => Boolean(value && value !== "—")))].sort((a, b) => a.localeCompare(b)), [rows]);
  const scopeRows = React.useMemo(() => rows.filter((row) => (selectedCategory === "all" || row.parentGroup === selectedCategory) && (selectedWarehouse === "all" || row.defaultWarehouseId === selectedWarehouse || warehouseStock.some((entry) => entry.id === row.id && entry.warehouseId === selectedWarehouse && (number(entry.closingQty) !== 0 || number(entry.reservedQty) !== 0)))), [rows, selectedCategory, selectedWarehouse, warehouseStock]);
  const matchingRows = React.useMemo(() => { const q = search.trim().toLocaleLowerCase(); return scopeRows.filter((row) => !q || `${row.name} ${row.sku ?? ""} ${row.parentGroup} ${row.warehouseName}`.toLocaleLowerCase().includes(q)); }, [scopeRows, search]);
  const stockStatus = (row: StockReportRow) => number(row.availableQty) <= 0 ? "Out of Stock" : row.isLowStock ? "Low Stock" : "In Stock";
  const totals = React.useMemo(() => ({ items: scopeRows.length, inStock: scopeRows.filter((row) => stockStatus(row) === "In Stock").length, low: scopeRows.filter((row) => stockStatus(row) === "Low Stock").length, out: scopeRows.filter((row) => stockStatus(row) === "Out of Stock").length, onHand: scopeRows.reduce((sum, row) => sum + number(row.onHandQty ?? row.closingQty), 0), reserved: scopeRows.reduce((sum, row) => sum + number(row.reservedQty), 0), available: scopeRows.reduce((sum, row) => sum + number(row.availableQty), 0) }), [scopeRows]);
  const warehouseRows = React.useMemo<WarehouseRow[]>(() => {
    const names = selectedWarehouse === "all" ? warehouses.map((w) => ({ id: w.id, name: w.name })) : warehouses.filter((w) => w.id === selectedWarehouse).map((w) => ({ id: w.id, name: w.name }));
    const mapped = names.map((warehouse) => {
      const items = warehouseStock.filter((row) => row.warehouseId === warehouse.id && row.type === "goods" && row.trackInventory !== false && (selectedCategory === "all" || row.parentGroup === selectedCategory) && (number(row.closingQty) !== 0 || number(row.reservedQty) !== 0 || row.defaultWarehouseId === warehouse.id));
      return { id: warehouse.id, name: warehouse.name, items: items.length, onHand: items.reduce((sum, item) => sum + number(item.onHandQty ?? item.closingQty), 0), reserved: items.reduce((sum, item) => sum + number(item.reservedQty), 0), available: items.reduce((sum, item) => sum + number(item.availableQty), 0), low: items.filter((item) => stockStatus(item) === "Low Stock").length, out: items.filter((item) => stockStatus(item) === "Out of Stock").length };
    });
    if (selectedWarehouse === "all") { const unassigned = scopeRows.filter((row) => !row.defaultWarehouseId && !warehouseStock.some((entry) => entry.id === row.id && number(entry.closingQty) !== 0)); if (unassigned.length) mapped.push({ id: "unassigned", name: "Unassigned", items: unassigned.length, onHand: unassigned.reduce((sum, item) => sum + number(item.onHandQty ?? item.closingQty), 0), reserved: unassigned.reduce((sum, item) => sum + number(item.reservedQty), 0), available: unassigned.reduce((sum, item) => sum + number(item.availableQty), 0), low: unassigned.filter((item) => stockStatus(item) === "Low Stock").length, out: unassigned.filter((item) => stockStatus(item) === "Out of Stock").length }); }
    return mapped;
  }, [rows, warehouseStock, scopeRows, selectedCategory, selectedWarehouse, warehouses]);
  const maxWarehouseQty = Math.max(1, ...warehouseRows.map((row) => row.onHand));

  const columnDefs = [{ key: "item", label: "Item / SKU" }, { key: "warehouse", label: "Warehouse" }, { key: "category", label: "Category", defaultVisible: false }, { key: "onHand", label: "On Hand" }, { key: "reserved", label: "Reserved" }, { key: "available", label: "Available" }, { key: "status", label: "Status" }];
  const columns: Column<StockReportRow>[] = [
    ...(visibleColumns.includes("item") ? [{ key: "item", header: "Item / SKU", width: 240, cell: (row: StockReportRow) => <div><div className="font-semibold">{row.name}</div><div className="mt-0.5 text-xs text-muted-foreground">{row.sku || "No SKU"}</div></div> } as Column<StockReportRow>] : []),
    ...(visibleColumns.includes("warehouse") ? [{ key: "warehouse", header: "Warehouse", width: 170, cell: (row: StockReportRow) => <span>{(row as StockRow).warehouseName}</span> } as Column<StockReportRow>] : []),
    ...(visibleColumns.includes("category") ? [{ key: "category", header: "Category", width: 160, cell: (row: StockReportRow) => <span>{row.parentGroup || "Uncategorized"}</span> } as Column<StockReportRow>] : []),
    ...(visibleColumns.includes("onHand") ? [{ key: "onHand", header: <span className="block text-right">On Hand</span>, align: "right" as const, width: 120, cell: (row: StockReportRow) => <span className="tabular-nums">{qty(number(row.onHandQty ?? row.closingQty))} <span className="text-xs text-muted-foreground">{row.unit}</span></span> } as Column<StockReportRow>] : []),
    ...(visibleColumns.includes("reserved") ? [{ key: "reserved", header: <span className="block text-right">Reserved</span>, align: "right" as const, width: 120, cell: (row: StockReportRow) => <span className="tabular-nums">{qty(number(row.reservedQty))} <span className="text-xs text-muted-foreground">{row.unit}</span></span> } as Column<StockReportRow>] : []),
    ...(visibleColumns.includes("available") ? [{ key: "available", header: <span className="block text-right">Available</span>, align: "right" as const, width: 130, cell: (row: StockReportRow) => <span className="font-semibold tabular-nums">{qty(number(row.availableQty))} <span className="text-xs text-muted-foreground">{row.unit}</span></span> } as Column<StockReportRow>] : []),
    ...(visibleColumns.includes("status") ? [{ key: "status", header: "Status", width: 130, cell: (row: StockReportRow) => { const status = stockStatus(row); return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${status === "In Stock" ? "bg-emerald-500/10 text-emerald-600" : status === "Low Stock" ? "bg-amber-500/10 text-amber-600" : "bg-rose-500/10 text-rose-600"}`}>{status}</span>; } } as Column<StockReportRow>] : []),
  ];
  const warehouseColumns: Column<WarehouseRow>[] = [
    { key: "warehouse", header: "Warehouse", width: 220, cell: (row) => <span className="font-semibold">{row.name}</span> },
    { key: "items", header: <span className="block text-right">Items</span>, align: "right", width: 110, cell: (row) => <span className="tabular-nums">{row.items}</span> },
    { key: "onHand", header: <span className="block text-right">On Hand</span>, align: "right", width: 140, cell: (row) => <span className="tabular-nums">{qty(row.onHand)}</span> },
    { key: "reserved", header: <span className="block text-right">Reserved</span>, align: "right", width: 140, cell: (row) => <span className="tabular-nums">{qty(row.reserved)}</span> },
    { key: "available", header: <span className="block text-right">Available</span>, align: "right", width: 140, cell: (row) => <span className="font-semibold tabular-nums">{qty(row.available)}</span> },
    { key: "status", header: "Stock Status", width: 180, cell: (row) => <span className="text-sm text-muted-foreground">{row.low} low · {row.out} out</span> },
  ];

  const filterConfig = React.useMemo(() => ({ search: { enabled: true, placeholder: "Search item name or SKU..." }, dateRange: { enabled: true, defaultRange: "today" as const, allowCustom: true, allowComparison: false, label: "As of" }, filters: [{ key: "warehouse", label: "Warehouse", type: "select" as const, options: [{ value: "all", label: "All Warehouses" }, ...warehouses.map((w) => ({ value: w.id, label: w.name }))] }, { key: "category", label: "Category", type: "select" as const, priority: "secondary" as const, options: [{ value: "all", label: "All Categories" }, ...categories.map((category) => ({ value: category, label: category }))] }], columns: columnDefs.map((column) => ({ ...column, defaultVisible: visibleColumns.includes(column.key) })) , theme: { accentColor: "blue" as const, density: "comfortable" as const, variant: "flat" as const } }), [categories, visibleColumns, warehouses]);
  const onFilterChange = (state: FilterValueState) => { setSearch(state.search ?? ""); if (state.dateRange?.to) setAsOf(state.dateRange.to); setSelectedWarehouse(state.filters.warehouse?.[0] ?? "all"); setSelectedCategory(state.filters.category?.[0] ?? "all"); setVisibleColumns(state.visibleColumns ?? visibleColumns); setPage(1); };

  const exportMatrix = () => view === "item" ? [["Item", "SKU", "Warehouse", "Category", "On Hand", "Reserved", "Available", "Status"], ...matchingRows.map((row) => [row.name, row.sku ?? "", row.warehouseName, row.parentGroup, number(row.onHandQty ?? row.closingQty), number(row.reservedQty), number(row.availableQty), stockStatus(row)])] : [["Warehouse", "Items", "On Hand", "Reserved", "Available", "Low Stock", "Out Of Stock"], ...warehouseRows.map((row) => [row.name, row.items, row.onHand, row.reserved, row.available, row.low, row.out])];
  const exportReport = async (format: "csv" | "xlsx" | "pdf") => { const matrix = exportMatrix(); const label = `Stock Summary · ${dateLabel(asOf, dateFormat)}`; if (format === "csv") { const csv = [[label], [], ...matrix].map((line) => line.map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\n"); const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = "stock-summary.csv"; link.click(); URL.revokeObjectURL(url); return; } if (format === "xlsx") { const XLSX = await import("xlsx"); const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([[label], [], ...matrix]), "Stock Summary"); XLSX.writeFile(book, "stock-summary.xlsx"); return; } const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]); const doc = new jsPDF({ orientation: "landscape" }); doc.text(label, 14, 16); autoTable(doc, { head: [matrix[0].map(String)], body: matrix.slice(1).map((line) => line.map(String)), startY: 22, styles: { fontSize: 7 } }); doc.save("stock-summary.pdf"); };
  const shownRows = pageSize === -1 ? matchingRows : matchingRows.slice((page - 1) * pageSize, page * pageSize);
  const resultCount = view === "item" ? matchingRows.length : warehouseRows.length;
  const shownWarehouseRows = pageSize === -1 ? warehouseRows : warehouseRows.slice((page - 1) * pageSize, page * pageSize);
  const pageCount = pageSize === -1 ? 1 : Math.max(1, Math.ceil(resultCount / pageSize));
  const features = inventoryFeatures(settings);
  const table = view === "item"
    ? <DataTable rows={shownRows} columns={columns} loading={loading} emptyText="No tracked stock items match these filters" className="rounded-none border-none shadow-none" />
    : <DataTable rows={shownWarehouseRows} columns={warehouseColumns} loading={loading} emptyText="No warehouse stock matches these filters" className="rounded-none border-none shadow-none" />;

  return <div className="space-y-6 pb-10 text-foreground">
    <ReportsBackButton onBack={() => navigate(-1)} onDestination={() => navigate("/dashboard")} destinationLabel="Go to Dashboard" reportCategory="Inventory" />
    <PageHeader title="Stock Summary" description="Monitor stock levels and availability across warehouses." icon={Boxes} iconContainerClassName="bg-blue-600 shadow-lg shadow-blue-500/20" actions={<div className="flex flex-wrap gap-2 print:hidden"><Button variant="outline" onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Print</Button><Button variant="outline" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button><DropdownMenu><DropdownMenuTrigger asChild><Button><Download className="mr-2 h-4 w-4" />Export<ChevronDown className="ml-2 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">{(["pdf", "xlsx", "csv"] as const).map((format) => <DropdownMenuItem key={format} onClick={() => void exportReport(format)}><FileDown className="mr-2 h-4 w-4" />Export {format.toUpperCase()}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu></div>} />
    <AdvancedFilterBar config={filterConfig} columnsInFilterPanel filterPanelLabel="Filter Settings" className="print:hidden" onChange={onFilterChange} />
    {!features.inventory && settings && <Card className="border-dashed"><CardContent className="py-10 text-center text-sm text-muted-foreground">Enable Inventory Tracking in Configuration to use Stock Summary.</CardContent></Card>}
    {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive"><AlertCircle className="h-4 w-4" />{error}</div>}
    {(!settings || features.inventory) && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 print:hidden"><SummaryCard title="Total Items" value={totals.items} icon={Boxes} tone="blue" /><SummaryCard title="In Stock" value={totals.inStock} icon={PackageCheck} tone="green" /><SummaryCard title="Low Stock" value={totals.low} icon={CircleAlert} tone="amber" /><SummaryCard title="Out of Stock" value={totals.out} icon={PackageX} tone="red" /></div>
      <div className="rounded-2xl border border-border/60 bg-card px-5 py-5 text-center"><h2 className="text-xl font-semibold">Stock Summary</h2><p className="mt-1 text-sm text-muted-foreground">As of {dateLabel(asOf, dateFormat)}</p><p className="mt-1 text-xs text-muted-foreground">On hand {qty(totals.onHand)} · Reserved {qty(totals.reserved)} · Available {qty(totals.available)}</p></div>
      <Card className="overflow-hidden border-border/50"><CardContent className="p-5"><div className="mb-4"><h2 className="font-semibold">Stock by Warehouse</h2><p className="mt-1 text-sm text-muted-foreground">On hand quantities for tracked items assigned to each warehouse.</p></div>{warehouseRows.length ? <div className="space-y-4">{warehouseRows.map((row) => <div key={row.id} className="grid grid-cols-[minmax(110px,190px)_1fr_auto] items-center gap-3"><span className="truncate text-sm font-medium">{row.name}</span><div className="h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.max(row.onHand > 0 ? 2 : 0, (row.onHand / maxWarehouseQty) * 100)}%` }} /></div><span className="min-w-20 text-right text-sm font-semibold tabular-nums">{qty(row.onHand)}</span></div>)}</div> : <p className="py-5 text-sm text-muted-foreground">No active warehouses are available.</p>}</CardContent></Card>
      <Card className="overflow-hidden border-border/50 shadow-xl shadow-foreground/5"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 py-4"><div><h2 className="font-semibold">Stock Overview</h2><p className="mt-1 text-sm text-muted-foreground">{view === "item" ? `${matchingRows.length} tracked items` : `${warehouseRows.length} warehouses`} · as of {dateLabel(asOf, dateFormat)}</p></div><div className="flex items-center gap-1 rounded-xl border bg-muted/40 p-1 print:hidden"><button type="button" onClick={() => { setView("item"); setPage(1); }} className={`rounded-lg px-3 py-2 text-sm font-semibold ${view === "item" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>By Item</button><button type="button" onClick={() => { setView("warehouse"); setPage(1); }} className={`rounded-lg px-3 py-2 text-sm font-semibold ${view === "warehouse" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>By Warehouse</button></div></div>{table}<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-5 py-3 text-sm text-muted-foreground print:hidden"><div className="flex items-center gap-2"><span>Page {page} of {pageCount} · {resultCount} rows</span><label className="ml-2 flex items-center gap-2">Rows per page<select className="h-9 rounded-lg border bg-background px-2 text-foreground" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}><option value={50}>50</option><option value={100}>100</option><option value={-1}>All</option></select></label></div><div className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</Button><Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Next</Button></div></div></Card>
    </>}
  </div>;
}
