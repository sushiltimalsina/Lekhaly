"use client";

import * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import PageHeader from "@/components/app/page-header";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import DataTable, { Column } from "@/components/app/data-table";
import { MoneyText } from "@/components/app/money";
import { getInventorySettings, getItemStockLedger, getStockReport, StockReportRow, type InventorySettings, type StockLedgerEntry } from "@/lib/api/inventory";
import { inventoryFeatures } from "@/lib/inventory-features";
import { Button, Card, CardContent, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, ReportsBackButton } from "@lekhaly/ui";
import { RefreshCw, BookCheck, Package, ArrowUp, ArrowDown, FileDown, ExternalLink, FileSpreadsheet, FileText, Printer, Download, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { getDateRange } from "@/lib/dates/ranges";
import { adToBs } from "@/lib/dates/convert";
import { useDateFormat } from "@/lib/date-format";

function PolicyBadge({ enabled, label, offLabel = "Not required" }: { enabled: boolean; label: string; offLabel?: string }) {
    return (
        <span className={cn(
            "inline-flex items-center rounded-md px-2 py-1 text-xs font-semibold ring-1 ring-inset",
            enabled
                ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-900/20 dark:text-emerald-300 dark:ring-emerald-500/20"
                : "bg-slate-50 text-slate-500 ring-slate-200 dark:bg-slate-900/40 dark:text-slate-400 dark:ring-slate-800"
        )}>
            {enabled ? label : offLabel}
        </span>
    );
}

function formatSourceType(source?: string | null) {
    if (!source) return "Voucher";
    return source
        .split("_")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
        .join(" ");
}

function getSourceHref(row: StockLedgerEntry) {
    if (row.sourceDocumentType === "invoice" && row.sourceDocumentId) {
        if (row.voucherType === "sales_return") return `/sales-return/view/${row.sourceDocumentId}`;
        if (row.voucherType === "purchase") return `/purchase/create?id=${row.sourceDocumentId}`;
        if (row.voucherType === "purchase_return") return `/purchase-return/view/${row.sourceDocumentId}`;
        return `/sales/view/${row.sourceDocumentId}`;
    }
    if (row.sourceDocumentType === "stock_count" && row.sourceDocumentId) return `/inventory/stock-counts/view/${row.sourceDocumentId}`;
    if (row.sourceDocumentType === "voucher" && row.sourceDocumentId) {
        if (row.voucherType === "purchase") return `/purchase/create?id=${row.sourceDocumentId}`;
        if (row.voucherType === "purchase_return") return `/purchase-return/view/${row.sourceDocumentId}`;
    }
    if (row.voucherId) return `/vouchers/view/${row.voucherId}`;
    return null;
}

function safeFileName(value: string) {
    return value.trim().replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "").toLowerCase() || "stock_ledger";
}

function csvEscape(value: unknown) {
    const text = String(value ?? "");
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function formatStockDate(date: Date, dateFormat: string) {
    return dateFormat === "bs"
        ? adToBs(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`).replace(/-/g, "/")
        : date.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
}

async function saveBlob(blob: Blob, fileName: string) {
    const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
    if (isTauri) {
        try {
            const { invoke } = await import("@tauri-apps/api/core");
            const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
            const savedPath = await invoke<string | null>("save_export_file", { fileName, bytes });
            if (savedPath) return;
        } catch (error) {
            console.error("Desktop export failed, falling back to browser download.", error);
        }
    }

    const picker = (window as any).showSaveFilePicker as
        | ((opts: {
            suggestedName?: string;
            types?: Array<{ description?: string; accept: Record<string, string[]> }>;
        }) => Promise<any>)
        | undefined;

    if (picker) {
        try {
            const ext = fileName.split(".").pop()?.toLowerCase() || "";
            const mime =
                ext === "csv"
                    ? "text/csv"
                    : ext === "xlsx"
                        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                        : "application/pdf";
            const handle = await picker({
                suggestedName: fileName,
                types: [{ description: "Export file", accept: { [mime]: [`.${ext}`] } }],
            });
            const writable = await handle.createWritable();
            await writable.write(blob);
            await writable.close();
            return;
        } catch {
            // Use regular download fallback if save picker is cancelled or unavailable.
        }
    }

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
}

export default function StockLedgerPage() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { dateFormat } = useDateFormat();
    const selectedItemId = searchParams.get("itemId");
    const initialRange = getDateRange("this_year");
    const [from, setFrom] = React.useState<Date | null>(initialRange.from);
    const [to, setTo] = React.useState<Date | null>(initialRange.to);
    const [loading, setLoading] = React.useState(false);
    const [rows, setRows] = React.useState<StockReportRow[]>([]);
    const [error, setError] = React.useState<string | null>(null);
    const [searchQuery, setSearchQuery] = React.useState("");
    const [movementFilter, setMovementFilter] = React.useState<"all" | "inward" | "outward">("all");
    const [sourceFilter, setSourceFilter] = React.useState("all");
    const [locationFilter, setLocationFilter] = React.useState("all");
    const [inventorySettings, setInventorySettings] = React.useState<InventorySettings | null>(null);
    const [itemLedger, setItemLedger] = React.useState<{
        itemId: string;
        item?: { id: string; name: string; sku?: string | null; unit?: string | null; group?: string | null; isSerialized?: boolean; tracksBatch?: boolean; tracksLot?: boolean; tracksExpiry?: boolean };
        openingQty?: number;
        openingAmt?: number;
        debitQty?: number;
        debitAmt?: number;
        creditQty?: number;
        creditAmt?: number;
        closingQty?: number;
        closingAmt?: number;
        entries: StockLedgerEntry[];
    } | null>(null);

    async function run() {
        setLoading(true);
        setError(null);
        try {
            if (selectedItemId) {
                const [ledger, settings] = await Promise.all([
                    getItemStockLedger(selectedItemId, {
                        from: from?.toISOString(),
                        to: to?.toISOString()
                    }),
                    getInventorySettings()
                ]);
                setInventorySettings(settings);
                setItemLedger(settings.inventoryTrackingEnabled ? ledger : null);
                setRows([]);
                return;
            }
            const [res, settings] = await Promise.all([
                getStockReport({
                    from: from?.toISOString(),
                    to: to?.toISOString()
                }),
                getInventorySettings()
            ]);
            setInventorySettings(settings);
            setItemLedger(null);

            let data = settings.inventoryTrackingEnabled && Array.isArray(res) ? res : [];
            if (searchQuery) {
                const q = searchQuery.toLowerCase();
                data = data.filter(r => r.name.toLowerCase().includes(q) || (r.sku && r.sku.toLowerCase().includes(q)));
            }
            setRows(data);
        } catch (e: any) {
            setError(e?.message ?? "Failed to load stock ledger");
            setRows([]);
        } finally {
            setLoading(false);
        }
    }

    React.useEffect(() => {
        run();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [from, to, searchQuery, selectedItemId]);

    const totalValue = rows.reduce((acc, r) => acc + (r.closingAmt ?? 0), 0);
    const features = inventoryFeatures(inventorySettings);
    const selectedItem = itemLedger?.item;
    const showItemTrackingColumn = Boolean(
        (features.batch && selectedItem?.tracksBatch) ||
        (features.lot && selectedItem?.tracksLot) ||
        (features.expiry && selectedItem?.tracksExpiry)
    );
    const sourceOptions = React.useMemo(() => {
        const values = new Map<string, string>();
        for (const entry of itemLedger?.entries ?? []) {
            if (entry.voucherType) {
                values.set(entry.voucherType, formatSourceType(entry.voucherType));
            }
        }
        return [{ value: "all", label: "All Sources" }, ...Array.from(values, ([value, label]) => ({ value, label }))];
    }, [itemLedger]);
    const locationOptions = React.useMemo(() => {
        const values = new Map<string, string>();
        for (const entry of itemLedger?.entries ?? []) {
            const key = features.bins ? (entry.binId || entry.warehouseId) : entry.warehouseId;
            const label = features.bins
                ? [entry.warehouseName, entry.binName].filter(Boolean).join(" / ")
                : entry.warehouseName;
            if (key && label) values.set(key, label);
        }
        return [{ value: "all", label: "All Locations" }, ...Array.from(values, ([value, label]) => ({ value, label }))];
    }, [features.bins, itemLedger]);
    const stockLedgerFilterFields = selectedItemId ? [
        {
            key: "movement",
            label: "Movement",
            options: [
                { value: "all", label: "All Movements" },
                { value: "inward", label: "Debit / Inward" },
                { value: "outward", label: "Credit / Outward" }
            ]
        },
        {
            key: "source",
            label: "Source",
            options: sourceOptions
        },
        {
            key: "location",
            label: features.bins ? "Warehouse / Bin" : "Warehouse",
            hidden: !features.warehouses,
            options: locationOptions
        }
    ] : [];
    const filteredItemLedgerEntries = React.useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return (itemLedger?.entries ?? []).filter((entry) => {
            if (movementFilter === "inward" && !(entry.qtyIn > 0)) return false;
            if (movementFilter === "outward" && !(entry.qtyOut > 0)) return false;
            if (sourceFilter !== "all" && entry.voucherType !== sourceFilter) return false;
            if (locationFilter !== "all") {
                const key = features.bins ? (entry.binId || entry.warehouseId) : entry.warehouseId;
                if (key !== locationFilter) return false;
            }
            if (!q) return true;
            return [
                entry.voucherNumber,
                entry.voucherType,
                entry.warehouseName,
                entry.binName,
                entry.batchNo,
                entry.lotNo
            ].some((value) => value?.toLowerCase().includes(q));
        });
    }, [features.bins, itemLedger, locationFilter, movementFilter, searchQuery, sourceFilter]);
    const buildExportRows = () => {
        const period = from && to ? `${formatStockDate(from, dateFormat)} to ${formatStockDate(to, dateFormat)}` : from ? `${formatStockDate(from, dateFormat)} onward` : to ? `up to ${formatStockDate(to, dateFormat)}` : "All dates";
        if (selectedItemId && itemLedger) {
            const title = `${itemLedger.item?.name || "Selected Stock"} Stock Ledger · ${period}`;
            const summaryRows = [
                ["Period", period],
                ["Item", itemLedger.item?.name || ""],
                ["SKU", itemLedger.item?.sku || ""],
                ["Unit", itemLedger.item?.unit || ""],
                ["Opening Qty", itemLedger.openingQty ?? 0],
                ["Debit / Inward", itemLedger.debitQty ?? 0],
                ["Credit / Outward", itemLedger.creditQty ?? 0],
                ["Closing Qty", itemLedger.closingQty ?? 0],
                ["Closing Amount", itemLedger.closingAmt ?? 0],
            ];
            const header = ["Date", "Source", "Location", "Debit Qty", "Debit Amount", "Credit Qty", "Credit Amount", "Closing Qty", "Closing Amount", "Tracking"];
            const rows = filteredItemLedgerEntries.map((entry) => [
                formatStockDate(new Date(entry.date), dateFormat),
                entry.voucherNumber || formatSourceType(entry.voucherType) || "Opening / manual",
                [entry.warehouseName, features.bins ? entry.binName : null].filter(Boolean).join(" / "),
                entry.qtyIn || "",
                entry.debitAmt ?? 0,
                entry.qtyOut || "",
                entry.creditAmt ?? 0,
                entry.runningQty ?? 0,
                entry.runningAmt ?? 0,
                [entry.batchNo && `Batch ${entry.batchNo}`, entry.lotNo && `Lot ${entry.lotNo}`, entry.expiryDate && `Exp ${formatStockDate(new Date(entry.expiryDate), dateFormat)}`].filter(Boolean).join(" / "),
            ]);
            return { title, fileBase: safeFileName(itemLedger.item?.name || "stock_ledger"), summaryRows, header, rows };
        }

        const title = `Stock Ledger · ${period}`;
        const summaryRows = [["Period", period], ["Total Inventory Value", totalValue]];
        const header = ["Item", "SKU", "Unit", "Opening", "Inward", "Outward", "Closing Qty", "Value"];
        const exportRows = rows.map((row) => [
            row.name,
            row.sku || "",
            row.unit || "",
            row.openingQty,
            row.purchaseQty,
            row.saleQty,
            row.closingQty,
            row.closingAmt,
        ]);
        return { title, fileBase: "stock_ledger", summaryRows, header, rows: exportRows };
    };

    const exportCsv = async () => {
        const report = buildExportRows();
        const lines = [[report.title], [], ["Summary"], ...report.summaryRows, [], report.header, ...report.rows];
        await saveBlob(new Blob([lines.map((row) => row.map(csvEscape).join(",")).join("\n")], { type: "text/csv;charset=utf-8;" }), `${report.fileBase}.csv`);
    };

    const exportExcel = async () => {
        const report = buildExportRows();
        const XLSX = await import("xlsx");
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[report.title], [], ...report.summaryRows]), "Summary");
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([report.header, ...report.rows]), "Stock Ledger");
        const output = XLSX.write(wb, { bookType: "xlsx", type: "array" });
        await saveBlob(new Blob([output], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${report.fileBase}.xlsx`);
    };

    const exportPdf = async () => {
        const report = buildExportRows();
        const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
        const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
        doc.setFontSize(14);
        doc.text(report.title, 40, 36);
        autoTable(doc, { body: report.summaryRows.map((row) => row.map(String)), startY: 54, theme: "grid", styles: { fontSize: 9 } });
        autoTable(doc, { head: [report.header], body: report.rows.map((row) => row.map((value) => String(value ?? ""))), startY: (doc as any).lastAutoTable.finalY + 18, styles: { fontSize: 8 }, headStyles: { fillColor: [31, 41, 55] } });
        await saveBlob(doc.output("blob"), `${report.fileBase}.pdf`);
    };

    const runExport = async (format: "pdf" | "xlsx" | "csv") => {
        try {
            if (format === "pdf") await exportPdf();
            if (format === "xlsx") await exportExcel();
            if (format === "csv") await exportCsv();
        } catch (error: any) {
            console.error("Stock ledger export failed", error);
            window.alert(error?.message ? `Export failed: ${error.message}` : "Export failed. Please try again.");
        }
    };
    const selectedPeriod = from && to
        ? `${formatStockDate(from, dateFormat)} to ${formatStockDate(to, dateFormat)}`
        : from ? `${formatStockDate(from, dateFormat)} onward` : to ? `up to ${formatStockDate(to, dateFormat)}` : "All dates";
    const filterSelection = (state: FilterValueState, key: string) => {
        const value = state.filters[key];
        return Array.isArray(value) ? value[0] ?? "" : value ?? "";
    };
    const itemLedgerColumns: Column<StockLedgerEntry>[] = [
        { key: "date", header: "Date", width: 130, cell: (r) => <div className="text-xs font-medium">{formatStockDate(new Date(r.date), dateFormat)}</div> },
        {
            key: "voucher",
            header: "Source",
            width: 170,
            cell: (r) => getSourceHref(r) ? (
                <Link to={getSourceHref(r)!} className="inline-flex flex-col font-semibold text-primary hover:underline">
                    <span className="inline-flex items-center gap-1">
                        {r.voucherNumber || formatSourceType(r.voucherType)}
                        <ExternalLink className="h-3 w-3" />
                    </span>
                    <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{formatSourceType(r.voucherType)}</span>
                </Link>
            ) : <span className="text-muted-foreground">Opening / manual</span>
        },
        {
            key: "sourceType",
            header: "Source Type",
            width: 130,
            cell: (r) => r.voucherId ? (
                <span className="rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold text-muted-foreground">
                    {formatSourceType(r.voucherType)}
                </span>
            ) : (
                <span className="rounded-md border border-dashed border-border px-2 py-1 text-[11px] text-muted-foreground">
                    Opening
                </span>
            )
        },
        ...(features.warehouses ? [{
            key: "location",
            header: features.bins ? "Warehouse / Bin" : "Warehouse",
            width: 180,
            cell: (r: StockLedgerEntry) => <span className="text-xs">{[r.warehouseName, features.bins ? r.binName : null].filter(Boolean).join(" / ") || "-"}</span>
        } as Column<StockLedgerEntry>] : []),
        { key: "debitQty", header: <span className="block text-right text-emerald-600">Debit Qty</span>, align: "right", width: 110, cell: (r) => <span className="tabular-nums text-emerald-600">{r.qtyIn || "-"}</span> },
        { key: "debitAmt", header: <span className="block text-right text-emerald-600">Debit Amount</span>, align: "right", width: 150, cell: (r) => <MoneyText value={r.debitAmt ?? 0} className="text-emerald-600 font-semibold" /> },
        { key: "creditQty", header: <span className="block text-right text-red-600">Credit Qty</span>, align: "right", width: 110, cell: (r) => <span className="tabular-nums text-red-600">{r.qtyOut || "-"}</span> },
        { key: "creditAmt", header: <span className="block text-right text-red-600">Credit Amount</span>, align: "right", width: 150, cell: (r) => <MoneyText value={r.creditAmt ?? 0} className="text-red-600 font-semibold" /> },
        { key: "closingQty", header: <span className="block text-right">Closing Qty</span>, align: "right", width: 120, cell: (r) => <span className="font-black tabular-nums">{r.runningQty ?? 0}</span> },
        { key: "closingAmt", header: <span className="block text-right">Closing Amount</span>, align: "right", width: 150, cell: (r) => <MoneyText value={r.runningAmt ?? 0} className="font-bold" /> },
        ...(showItemTrackingColumn ? [{
            key: "tracking",
            header: "Tracking",
            width: 220,
            cell: (r: StockLedgerEntry) => <span className="text-xs text-muted-foreground">{[
                features.batch && selectedItem?.tracksBatch && r.batchNo && `Batch ${r.batchNo}`,
                features.lot && selectedItem?.tracksLot && r.lotNo && `Lot ${r.lotNo}`,
                features.expiry && selectedItem?.tracksExpiry && r.expiryDate && `Exp ${formatStockDate(new Date(r.expiryDate), dateFormat)}`
            ].filter(Boolean).join(" / ") || "-"}</span>
        } as Column<StockLedgerEntry>] : []),
    ];

    const columns: Column<StockReportRow>[] = [
        {
            key: "name", header: "Item / SKU", width: 260, cell: (r) => (
                <div className="flex flex-col">
                    <Link to={`/items/view/${r.id}?tab=ledger&from=stock-ledger`} className="font-bold text-foreground hover:text-primary hover:underline">{r.name}</Link>
                    {r.sku && <span className="text-[10px] text-muted-foreground uppercase">{r.sku}</span>}
                </div>
            )
        },
        { key: "unit", header: "Unit", width: 100, cell: (r) => <span className="text-xs uppercase font-medium">{r.unit ?? "-"}</span> },
        {
            key: "trackingPolicy",
            header: "Stock Tracking",
            width: 140,
            cell: (r) => <PolicyBadge enabled={r.type === "goods" && r.trackInventory !== false} label="Tracked" offLabel="Not tracked" />
        },
        ...(features.serial ? [{
            key: "serialPolicy",
            header: "Serial Numbers",
            width: 140,
            cell: (r) => <PolicyBadge enabled={Boolean(r.isSerialized)} label="Required" />
        } as Column<StockReportRow>] : []),
        ...(features.batch ? [{
            key: "batchPolicy",
            header: "Batch Number",
            width: 140,
            cell: (r) => <PolicyBadge enabled={Boolean(r.tracksBatch)} label="Required" />
        } as Column<StockReportRow>] : []),
        ...(features.lot ? [{
            key: "lotPolicy",
            header: "Lot Number",
            width: 130,
            cell: (r) => <PolicyBadge enabled={Boolean(r.tracksLot)} label="Required" />
        } as Column<StockReportRow>] : []),
        ...(features.expiry ? [{
            key: "expiryPolicy",
            header: "Expiry Date",
            width: 130,
            cell: (r) => <PolicyBadge enabled={Boolean(r.tracksExpiry)} label="Required" />
        } as Column<StockReportRow>] : []),
        {
            key: "opening",
            header: <span className="w-full block text-right">Opening</span>,
            align: "right", width: 120,
            cell: (r) => <div className="text-right tabular-nums">{r.openingQty}</div>
        },
        {
            key: "in",
            header: <span className="w-full block text-right text-emerald-600">Inward</span>,
            align: "right", width: 120,
            cell: (r) => (
                <div className="flex items-center justify-end gap-1 text-emerald-600 font-medium tabular-nums">
                    <ArrowDown className="h-3 w-3" /> {r.purchaseQty}
                </div>
            )
        },
        {
            key: "out",
            header: <span className="w-full block text-right text-red-600">Outward</span>,
            align: "right", width: 120,
            cell: (r) => (
                <div className="flex items-center justify-end gap-1 text-red-600 font-medium tabular-nums">
                    <ArrowUp className="h-3 w-3" /> {r.saleQty}
                </div>
            )
        },
        {
            key: "closing",
            header: <span className="w-full block text-right font-black">Closing Qty</span>,
            align: "right", width: 140,
            cell: (r) => <div className="text-right font-black tabular-nums">{r.closingQty}</div>
        },
        {
            key: "value",
            header: <span className="w-full block text-right">Value</span>,
            align: "right", width: 160,
            cell: (r) => (
                <div className="bg-slate-50 dark:bg-slate-900 px-3 py-1 rounded-lg border border-slate-100 dark:border-slate-800">
                    <MoneyText value={r.closingAmt} className="font-bold" />
                </div>
            )
        },
    ];

    return (
        <div className="space-y-6 pb-20 text-foreground">
            <ReportsBackButton onBack={() => navigate(-1)} onDestination={() => navigate("/dashboard")} destinationLabel="Go to Dashboard" reportCategory="Inventory" />
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between print:hidden">
                <PageHeader
                    title="Stock Ledger"
                    description="Real-time movement and valuation of inventory items."
                    icon={BookCheck}
                    iconContainerClassName="bg-blue-600 shadow-lg shadow-blue-500/20"
                />
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => window.print()} className="rounded-xl h-10"><Printer className="mr-2 h-4 w-4" /> Print</Button>
                    <Button variant="outline" size="sm" onClick={run} disabled={loading} className="rounded-xl h-10"><RefreshCw className={cn("mr-2 h-4 w-4", loading && "animate-spin")} /> Refresh</Button>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button size="sm" className="rounded-xl h-10"><Download className="mr-2 h-4 w-4" /> Export <ChevronDown className="ml-2 h-4 w-4" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-[180px] rounded-2xl p-2">
                            <DropdownMenuItem onClick={() => void runExport("pdf")} className="rounded-xl cursor-pointer"><FileText className="mr-2 h-4 w-4" /> PDF</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => void runExport("xlsx")} className="rounded-xl cursor-pointer"><FileSpreadsheet className="mr-2 h-4 w-4" /> Excel (.xlsx)</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => void runExport("csv")} className="rounded-xl cursor-pointer"><FileDown className="mr-2 h-4 w-4" /> CSV</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>

            {inventorySettings && !features.inventory ? (
                <Card className="border-dashed border-border/70">
                    <CardContent className="py-12 text-center text-sm text-muted-foreground">
                        Enable Inventory Tracking in Configuration to use the Stock Ledger.
                    </CardContent>
                </Card>
            ) : (
                <>
            <AdvancedFilterBar
                config={{
                    search: { enabled: true, placeholder: selectedItemId ? "Search source, warehouse, batch..." : "Search item or SKU..." },
                    dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } },
                    filters: stockLedgerFilterFields.filter((field) => !field.hidden).map((field) => ({ key: field.key, label: field.label, type: "select" as const, priority: "secondary" as const, options: field.options })),
                    columns: [],
                    theme: { accentColor: "blue", density: "comfortable", variant: "flat" },
                }}
                className="print:hidden"
                onChange={(state: FilterValueState) => {
                    setSearchQuery(state.search ?? "");
                    setFrom(state.dateRange?.from ?? null);
                    setTo(state.dateRange?.to ?? null);
                    if (selectedItemId) {
                        setMovementFilter((filterSelection(state, "movement") || "all") as "all" | "inward" | "outward");
                        setSourceFilter(filterSelection(state, "source") || "all");
                        setLocationFilter(filterSelection(state, "location") || "all");
                    }
                }}
            />
            <div className="rounded-2xl border border-border/60 bg-card px-5 py-5 text-center">
                <h2 className="text-xl font-semibold">Stock Ledger</h2>
                <p className="mt-1 text-sm text-muted-foreground">For the period of {selectedPeriod}</p>
                <p className="mt-1 text-xs text-muted-foreground">{dateFormat === "bs" ? "Dates shown in Bikram Sambat" : "Dates shown in Gregorian calendar"}</p>
            </div>

            {selectedItemId && itemLedger ? (
                <>
                    <div className="rounded-2xl border border-border/60 bg-card/70 p-5">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Selected Item</p>
                            <h2 className="mt-1 text-2xl font-black">{itemLedger.item?.name || "Selected Stock"}</h2>
                            <div className="mt-3 flex flex-wrap gap-2 text-xs">
                                <span className="rounded-lg border border-border bg-background px-2.5 py-1 font-semibold">SKU: {itemLedger.item?.sku || "-"}</span>
                                <span className="rounded-lg border border-border bg-background px-2.5 py-1 font-semibold">Unit: {itemLedger.item?.unit || "-"}</span>
                                <span className="rounded-lg border border-border bg-background px-2.5 py-1 font-semibold">Group: {itemLedger.item?.group || "-"}</span>
                            </div>
                        </div>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
                        <Card className="border-border/50 shadow-none"><CardContent className="pt-5"><div className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground">Opening Quantity</div><div className="mt-2 text-2xl font-black tabular-nums">{itemLedger.openingQty ?? 0}</div><MoneyText value={itemLedger.openingAmt ?? 0} className="text-xs text-muted-foreground" /></CardContent></Card>
                        <Card className="border-border/50 shadow-none"><CardContent className="pt-5"><div className="text-[10px] uppercase font-bold tracking-widest text-emerald-600">Debit / Inward</div><div className="mt-2 text-2xl font-black tabular-nums">{itemLedger.debitQty ?? 0}</div><MoneyText value={itemLedger.debitAmt ?? 0} className="text-xs text-emerald-600" /></CardContent></Card>
                        <Card className="border-border/50 shadow-none"><CardContent className="pt-5"><div className="text-[10px] uppercase font-bold tracking-widest text-red-600">Credit / Outward</div><div className="mt-2 text-2xl font-black tabular-nums">{itemLedger.creditQty ?? 0}</div><MoneyText value={itemLedger.creditAmt ?? 0} className="text-xs text-red-600" /></CardContent></Card>
                        <Card className="border-border/50 bg-emerald-600/5 shadow-none"><CardContent className="pt-5"><div className="text-[10px] uppercase font-bold tracking-widest text-emerald-600">Closing Quantity</div><div className="mt-2 text-2xl font-black tabular-nums">{itemLedger.closingQty ?? 0}</div><MoneyText value={itemLedger.closingAmt ?? 0} className="text-xs font-semibold" /></CardContent></Card>
                    </div>
                    <Card className="border-border/50 glass-card overflow-hidden shadow-xl min-h-[400px]">
                        <DataTable
                            rows={filteredItemLedgerEntries}
                            columns={itemLedgerColumns}
                            loading={loading}
                            emptyText="No stock movements found"
                            className="border-none"
                            onRowClick={(row) => {
                                const href = getSourceHref(row);
                                if (href) navigate(href);
                            }}
                        />
                    </Card>
                </>
            ) : (
                <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 print:hidden">
                <Card className="border-border/50 bg-emerald-600/5 shadow-none overflow-hidden text-foreground">
                    <CardContent className="pt-6">
                        <div className="text-[10px] uppercase font-bold tracking-widest text-emerald-600 flex items-center gap-2">
                            <Package className="h-3 w-3" /> Total Inventory Value
                        </div>
                        <div className="mt-2 text-2xl font-black"><MoneyText value={totalValue} /></div>
                    </CardContent>
                </Card>
            </div>

            <Card className="border-border/50 glass-card overflow-hidden shadow-xl min-h-[400px]">
                <DataTable
                    rows={rows}
                    columns={columns}
                    loading={loading}
                    emptyText="No stock data found"
                    className="border-none"
                    onRowClick={(row) => navigate(`/items/view/${row.id}?tab=ledger&from=stock-ledger`)}
                />
            </Card>
                </>
            )}
                </>
            )}
        </div>
    );
}
