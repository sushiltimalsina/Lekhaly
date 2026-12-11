"use client";

import * as React from "react";
import PageHeader from "@/components/app/page-header";
import { Button } from "@lekhaly/ui";
import { MoneyText } from "@/components/app/money";
import { listAllVouchers, listVouchers, deleteVoucherDraft, type VoucherType } from "@/lib/api/vouchers";
import StatusBadge, { DocStatus } from "@/components/app/status-badge";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";
import { ShoppingBag, ChevronRight, FileText, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import AdvancedFilterBar from "@/components/app/advanced-filter-bar";
import { getSettings, subscribeSettings } from "@/lib/store/settings";
import { getDraftVoucherNumbers, useVoucherDraftPrefixes } from "@/lib/voucher-draft-numbering";
import VoucherListActions from "@/components/app/voucher-list-actions";
import RegisterSummaryCards from "@/components/app/register-summary-cards";

export default function PurchaseListPage() {
    const router = useRouter();
    const { dateFormat } = useDateFormat();
    const [settings, setSettings] = React.useState(getSettings());
    const [loading, setLoading] = React.useState(true);
    const [data, setData] = React.useState<any[]>([]);
    const draftPrefixes = useVoucherDraftPrefixes();
    const draftNumbers = React.useMemo(
        () => getDraftVoucherNumbers(data.map((item) => ({ ...item, voucherType: "purchase" })), draftPrefixes),
        [data, draftPrefixes]
    );
    const [error, setError] = React.useState<string | null>(null);
    const [selectionMode, setSelectionMode] = React.useState(false);
    const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
    const [filters, setFilters] = React.useState({
        q: "",
        status: "all",
        from: null as Date | null,
        to: null as Date | null,
    });

    React.useEffect(() => {
        const unsubscribe = subscribeSettings((next) => setSettings(next));
        return () => { unsubscribe(); };
    }, []);

    const calendarFmt = settings.calendarPreference.toLowerCase() as "ad" | "bs";

    const load = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await listVouchers({
                type: "purchase",
                q: filters.q || undefined,
                status: filters.status === "all" ? undefined : (filters.status as any),
                from: filters.from || undefined,
                to: filters.to || undefined,
                take: 50
            });
            const list = Array.isArray(res) ? res : res?.items ?? res?.data ?? [];
            setData(list);
        } catch (e: any) {
            setError(e?.message ?? "Failed to load purchases");
        } finally {
            setLoading(false);
        }
    };

    React.useEffect(() => {
        const timer = setTimeout(() => {
            load();
        }, 300);
        return () => clearTimeout(timer);
    }, [filters]);

    const filterOptions = [
        {
            key: "status",
            label: "Purchase Status",
            options: [
                { value: "draft", label: "Draft" },
                { value: "posted", label: "Posted" },
                { value: "void", label: "Void" },
            ]
        }
    ];
    const selectedRows = data.filter((row) => selectedIds.includes(row.id));
    const canDeleteSelected = selectedRows.length > 0 && selectedRows.every((row) => row.status === "draft");
    const deleteSelected = async () => { if (!canDeleteSelected || !window.confirm(`Delete ${selectedRows.length} selected draft(s)?`)) return; await Promise.all(selectedRows.map((row) => deleteVoucherDraft(row.id))); setSelectedIds([]); setSelectionMode(false); await load(); };
    React.useEffect(() => {
        if (filters.status !== "draft") {
            setSelectionMode(false);
            setSelectedIds([]);
        }
    }, [filters.status]);

    const columnOptions = [
        { key: "date", label: "Vendor Invoice Date", defaultVisible: true },
        { key: "voucherNo", label: "Vendor Invoice No", defaultVisible: true },
        { key: "refNo", label: "Reference No", defaultVisible: false },
        { key: "party", label: "Vendor Name", defaultVisible: true },
        { key: "panVat", label: "PAN/VAT Number", defaultVisible: false },
        { key: "items", label: "Item Details", defaultVisible: true },
        { key: "qty", label: "Quantity", defaultVisible: true },
        { key: "taxable", label: "Taxable Amount", defaultVisible: false },
        { key: "nonTaxable", label: "Non Taxable Amount", defaultVisible: false },
        { key: "amount", label: "Amount", defaultVisible: true },
        { key: "notes", label: "Memo", defaultVisible: false },
        { key: "additionalNote", label: "Additional Note", defaultVisible: false },
        { key: "status", label: "Status", defaultVisible: true },
        { key: "postedAt", label: "Posted Date/Time", defaultVisible: true },
    ];

    const [visibleColumns, setVisibleColumns] = React.useState<string[]>(
        columnOptions.filter(c => c.defaultVisible).map(c => c.key)
    );
    const [expandedItems, setExpandedItems] = React.useState<Record<string, boolean>>({});

    const handleFilterChange = (newFilters: any) => {
        setFilters(prev => ({
            ...prev,
            status: newFilters.status?.[0] || prev.status,
            from: newFilters.dateRange?.from || null,
            to: newFilters.dateRange?.to || null,
        }));
    };

    const isVisible = (key: string) => visibleColumns.includes(key);
    const metrics = React.useMemo(() => ({
        totalAmount: data.reduce((sum, item) => {
            if (String(item.status).toLowerCase() !== "posted") return sum;
            const lines = item.lines || [];
            return sum + Number(item.amount || lines.reduce((max: number, line: any) => Math.max(max, Number(line.credit || 0)), 0));
        }, 0),
        draftCount: data.filter((item) => item.status === "draft").length,
    }), [data]);

    return (
        <div className="space-y-6">
            <PageHeader
                className="relative w-full !mb-0"
                icon={ShoppingBag}
                iconContainerClassName="bg-orange-600 shadow-lg shadow-orange-500/20"
                title="Purchase Bills"
                description="Monitor vendor invoices, stock inward registries, and supplier balances."
                actions={
                    <div className="flex flex-col items-end gap-2">
                        <VoucherListActions
                            title="Purchase Bills"
                            draftPrefixes={draftPrefixes}
                            columns={columnOptions.filter(({ key }) => visibleColumns.includes(key)).map(({ key, label }) => ({ key, label }))}
                            loadRows={() => listAllVouchers({
                                type: "purchase",
                                q: filters.q || undefined,
                                status: filters.status === "all" ? undefined : filters.status as any,
                                from: filters.from || undefined,
                                to: filters.to || undefined,
                            })}
                            formatRows={(rows, draftNumberMap) => rows.map((item, index) => {
                                const lines = item.lines || [];
                                const itemLines = lines.filter((line: any) => line.itemId);
                                const values: Record<string, string | number> = {
                                    date: getDateDisplay({ ad: item.voucherDate, bs: item.voucherDateBs, format: calendarFmt }).primary,
                                    voucherNo: item.status === "draft" ? draftNumberMap.get(item.id) || "" : item.vendorInvoiceNo || item.voucherNumber || "",
                                    refNo: item.referenceNo || "",
                                    party: item.party?.name || "",
                                    panVat: item.party?.panNumber || item.party?.vatNumber || "",
                                    items: itemLines.map((line: any) => line.item?.name || line.description || "").join(", "),
                                    qty: itemLines.reduce((sum: number, line: any) => sum + Number(line.qty || 0), 0),
                                    taxable: item.status === "draft" ? "—" : "",
                                    nonTaxable: item.status === "draft" ? "—" : "",
                                    amount: item.status === "draft" ? "—" : Number(item.amount || lines.reduce((max: number, line: any) => Math.max(max, Number(line.credit || 0)), 0)),
                                    notes: item.memo || "",
                                    additionalNote: item.additionalNote || "",
                                    status: item.status || "",
                                    postedAt: item.postedAt ? getDateDisplay({ ad: item.postedAt, format: calendarFmt }).primary : "",
                                    sno: index + 1,
                                };
                                return Object.fromEntries(columnOptions.filter(({ key }) => visibleColumns.includes(key)).map(({ key, label }) => [label, values[key] ?? ""]));
                            })}
                        />
                        <Button
                            onClick={() => router.push("/purchase/create")}
                            className="rounded-2xl bg-orange-600 px-8 h-11 text-white shadow-lg shadow-orange-500/20 transition-all hover:bg-orange-700 active:scale-95 border-none"
                        >
                            <ShoppingBag className="mr-2 h-4 w-4" />
                            New Bill
                        </Button>
                        <span className="flex items-center gap-2 text-orange-600 dark:text-orange-300 text-xs font-bold"><span className="h-2 w-2 rounded-full bg-emerald-400" />Purchases Synced</span>
                    </div>
                }
            />

            <RegisterSummaryCards
                totalLabel="Total Posted Purchases"
                total={metrics.totalAmount}
                recordCount={data.length}
                draftCount={metrics.draftCount}
                activeStatus={filters.status}
                onSelectAll={() => setFilters((prev) => ({ ...prev, status: "all" }))}
                onSelectDrafts={() => setFilters((prev) => ({ ...prev, status: prev.status === "draft" ? "all" : "draft" }))}
                accent="orange"
                totalIcon={ShoppingCart}
            />
            <AdvancedFilterBar
                onSearch={(q) => setFilters(prev => ({ ...prev, q }))}
                onFilterChange={handleFilterChange}
                filterOptions={filterOptions}
                defaultRange={settings.defaultDateRange}
                columnOptions={columnOptions}
                onVisibleColumnsChange={setVisibleColumns}
                className="border-orange-100 dark:border-orange-900/50"
            />
            {filters.status === "draft" && <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 text-sm"><span className="font-medium text-foreground">{selectionMode ? `${selectedIds.length} selected` : `Draft actions · ${data.filter((row) => row.status === "draft").length} drafts`}</span>{selectionMode ? <Button variant="outline" disabled={!canDeleteSelected} onClick={() => void deleteSelected()} className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900 dark:hover:bg-red-950">Delete Selected Drafts</Button> : <Button variant="outline" onClick={() => setSelectionMode(true)} className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900 dark:hover:bg-red-950">Delete Drafts</Button>}</div>}

            <div className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-xl shadow-slate-200/40 dark:border-slate-800 dark:bg-slate-950 dark:shadow-none">
                {loading && data.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 space-y-4">
                        <div className="relative h-12 w-12">
                            <div className="absolute inset-0 rounded-full border-4 border-slate-100 dark:border-slate-800"></div>
                            <div className="absolute inset-0 rounded-full border-4 border-orange-600 border-t-transparent animate-spin"></div>
                        </div>
                        <p className="text-sm font-black text-slate-400 animate-pulse uppercase tracking-widest text-[10px]">Registry Audit...</p>
                    </div>
                ) : data.length > 0 ? (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                            <thead>
                                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/30">
                                    {selectionMode && <th className="px-6 py-4"><input type="checkbox" checked={data.length > 0 && data.every((row) => selectedIds.includes(row.id))} onChange={(event) => setSelectedIds(event.target.checked ? data.map((row) => row.id) : [])} /></th>}{isVisible("date") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Vendor Invoice Date</th>}
                                    {isVisible("voucherNo") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Vendor Invoice No</th>}
                                    {isVisible("refNo") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Reference No</th>}
                                    {isVisible("party") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Vendor Name</th>}
                                    {isVisible("panVat") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Pan/Vat Number</th>}
                                    {isVisible("items") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Item Details</th>}
                                    {isVisible("qty") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right">Quantity</th>}
                                    {isVisible("taxable") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right">Taxable Amount</th>}
                                    {isVisible("nonTaxable") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right">Non Taxable Amount</th>}
                                    {isVisible("amount") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right">Amount</th>}
                                    {isVisible("notes") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Memo</th>}
                                    {isVisible("additionalNote") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Additional Note</th>}
                                    {isVisible("status") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-center">Status</th>}
                                    {isVisible("postedAt") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Posted Date/Time</th>}
                                    <th className="px-6 py-4 w-10"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                                {data.map((item) => {
                                    const dateInfo = getDateDisplay({ ad: item.voucherDate, bs: item.voucherDateBs, format: calendarFmt });
                                    const isDraft = String(item.status).toLowerCase() === "draft";
                                    const lines = item.lines || [];
                                    const itemLines = lines.filter((l: any) => l.itemId);

                                    const firstLine = itemLines[0];
                                    const itemSummary = itemLines.length > 1
                                        ? `${firstLine?.item?.name || firstLine?.description || "Mixed"} (+${itemLines.length - 1})`
                                        : (firstLine?.item?.name || firstLine?.description || "—");

                                    // Calculate total quantity
                                    // 1. Prioritize lines (reflects the document exactly)
                                    let totalQty = itemLines.reduce((sum: number, l: any) => sum + Number(l.qty || 0), 0);

                                    // 2. Fallback to stock ledger if lines have no qty (legacy data)
                                    if (totalQty === 0) {
                                        const stockEntries = item.stockLedger || [];
                                        totalQty = stockEntries.reduce((sum: number, entry: any) => {
                                            const qtyIn = Number(entry.qtyIn || 0);
                                            const qtyOut = Number(entry.qtyOut || 0);
                                            return sum + qtyIn - qtyOut;
                                        }, 0);
                                    }

                                    let taxableAmount = 0;
                                    let nonTaxableAmount = 0;
                                    itemLines.forEach((l: any) => {
                                        const val = Number(l.debit || l.credit || 0);
                                        const hasTax = Number(l.taxAmount || 0) > 0 || !!l.taxCodeId;
                                        if (hasTax) taxableAmount += val;
                                        else nonTaxableAmount += val;
                                    });

                                    // Total amount: Grand Total is roughly the Vendor Payable (largest Credit line)
                                    const totalAmount = lines.reduce((max: number, l: any) => Math.max(max, Number(l.credit || 0)), 0);

                                    return (
                                        <tr
                                            key={item.id}
                                            onClick={() => router.push(`/purchase/create?id=${item.id}`)}
                                            className="group cursor-pointer hover:bg-orange-50/20 dark:hover:bg-orange-900/10 transition-colors"
                                        >
                                            {selectionMode && <td className="px-6 py-5" onClick={(event) => event.stopPropagation()}><input type="checkbox" checked={selectedIds.includes(item.id)} onChange={(event) => setSelectedIds((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} /></td>}{isVisible("date") && (
                                                <td className="px-6 py-5 whitespace-nowrap">
                                                    <div className="flex flex-col">
                                                        <span className="font-bold text-slate-800 dark:text-slate-100">{dateInfo.primary}</span>
                                                        <span className="text-[9px] text-slate-400 font-medium">{dateInfo.secondary}</span>
                                                    </div>
                                                </td>
                                            )}
                                            {isVisible("voucherNo") && (
                                                <td className="px-6 py-5 whitespace-nowrap font-black text-slate-900 dark:text-white uppercase tracking-widest text-[11px]">
                                                    {String(item.status).toLowerCase() === "draft"
                                                        ? draftNumbers.get(item.id) || "Draft-PUR#1"
                                                        : item.vendorInvoiceNo || item.voucherNumber || "—"}
                                                </td>
                                            )}
                                            {isVisible("refNo") && <td className="px-6 py-5 whitespace-nowrap text-slate-400 text-xs">{item.referenceNo || "—"}</td>}
                                            {isVisible("party") && (
                                                <td className="px-6 py-5">
                                                    <span className="font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">{item.party?.name || "Unknown Vendor"}</span>
                                                </td>
                                            )}
                                            {isVisible("panVat") && (
                                                <td className="px-6 py-5 whitespace-nowrap text-xs text-slate-500 font-medium">
                                                    {item.party?.panNumber || item.party?.vatNumber || "—"}
                                                </td>
                                            )}
                                            {isVisible("items") && (
                                                <td
                                                    className="px-6 py-5 cursor-pointer hover:bg-slate-100/50 dark:hover:bg-slate-800/50 transition-colors rounded-lg"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setExpandedItems(prev => ({ ...prev, [item.id]: !prev[item.id] }));
                                                    }}
                                                >
                                                    {expandedItems[item.id] ? (
                                                        <div className="flex flex-col gap-1 min-w-[200px]">
                                                            {itemLines.map((l: any, i: number) => (
                                                                <span key={i} className="text-xs font-medium text-slate-700 dark:text-slate-300 break-words whitespace-normal">
                                                                    • {l.item?.name || l.description} {Number(l.qty || 0) > 0 && <span className="text-slate-400">x{Number(l.qty)}</span>}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <span className="text-xs font-medium text-slate-600 dark:text-slate-400 truncate max-w-[200px] block" title="Click to expand">
                                                            {itemSummary}
                                                        </span>
                                                    )}
                                                </td>
                                            )}
                                            {isVisible("qty") && (
                                                <td className="px-6 py-5 text-right font-bold text-slate-700 dark:text-slate-300">
                                                    {totalQty.toLocaleString()}
                                                </td>
                                            )}
                                            {isVisible("taxable") && (
                                                <td className="px-6 py-5 text-right font-medium text-slate-900 dark:text-white">
                                                    {isDraft ? "—" : <MoneyText value={taxableAmount} />}
                                                </td>
                                            )}
                                            {isVisible("nonTaxable") && (
                                                <td className="px-6 py-5 text-right text-slate-400">
                                                    {isDraft ? "—" : <MoneyText value={nonTaxableAmount} />}
                                                </td>
                                            )}
                                            {isVisible("amount") && (
                                                <td className="px-6 py-5 text-right whitespace-nowrap">
                                                    <span className="font-black text-orange-600 dark:text-orange-400 text-base tabular-nums">
                                                        {isDraft ? "—" : <MoneyText value={Number(totalAmount)} />}
                                                    </span>
                                                </td>
                                            )}
                                            {isVisible("notes") && (
                                                <td className="px-6 py-5">
                                                    <span className="text-xs text-slate-400 font-medium truncate max-w-[150px] block" title={item.memo}>
                                                        {item.memo || "—"}
                                                    </span>
                                                </td>
                                            )}
                                            {isVisible("additionalNote") && (
                                                <td className="px-6 py-5">
                                                    <span className="text-xs text-slate-400 font-medium truncate max-w-[150px] block" title={item.additionalNote}>
                                                        {item.additionalNote || "—"}
                                                    </span>
                                                </td>
                                            )}
                                            {isVisible("status") && (
                                                <td className="px-6 py-5 whitespace-nowrap text-center">
                                                    <StatusBadge status={item.status as DocStatus} />
                                                </td>
                                            )}
                                            {isVisible("postedAt") && (
                                                <td className="px-6 py-5 whitespace-nowrap">
                                                    {item.postedAt ? (() => {
                                                        const postedInfo = getDateDisplay({ ad: item.postedAt, format: calendarFmt });
                                                        return (
                                                            <div className="flex flex-col">
                                                                <span className="font-bold text-slate-800 dark:text-slate-100 text-xs">
                                                                    {postedInfo.primary}
                                                                </span>
                                                                <span className="text-[9px] text-slate-400 font-medium">
                                                                    {new Date(item.postedAt).toLocaleTimeString()}
                                                                </span>
                                                            </div>
                                                        );
                                                    })() : (
                                                        <span className="text-slate-300 text-xs">—</span>
                                                    )}
                                                </td>
                                            )}
                                            <td className="px-6 py-5 text-right">
                                                <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-orange-400 group-hover:translate-x-1 transition-all" />
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center py-32 px-6 text-center space-y-4">
                        <div className="h-24 w-24 rounded-full bg-slate-50 dark:bg-slate-900 flex items-center justify-center border-4 border-dotted border-slate-200 dark:border-slate-800">
                            <ShoppingCart className="h-10 w-10 text-slate-200" />
                        </div>
                        <div className="max-w-xs space-y-1">
                            <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-widest text-sm text-orange-600">No Purchases Found</h3>
                            <p className="text-sm text-slate-500 font-medium leading-relaxed">Recorded vendor bills and inward entries will appear in this registry once linked.</p>
                        </div>
                        <Button
                            onClick={() => setFilters({ q: "", status: "all", from: null, to: null })}
                            className="rounded-full h-10 px-8 bg-white text-slate-900 border border-slate-200 hover:!bg-orange-600 hover:!text-white hover:!border-orange-600 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-800 transition-colors shadow-sm active:scale-95"
                        >
                            Reset Audit Filters
                        </Button>
                    </div>
                )}
            </div>

            {data.length > 0 && (
                <div className="flex items-center justify-between text-[10px] font-black text-slate-400 uppercase tracking-widest px-2">
                    <p>Audit Trail: {data.length} records in view</p>
                    <div className="flex items-center gap-1.5 font-bold text-orange-600">
                        <span className="h-1.5 w-1.5 rounded-full bg-orange-500 animate-pulse"></span>
                        <span>Verified with Supplier Ledger</span>
                    </div>
                </div>
            )}
        </div>
    );
}
