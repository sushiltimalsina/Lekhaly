"use client";

import * as React from "react";
import PageHeader from "@/components/app/page-header";
import { Button } from "@lekhaly/ui";
import { MoneyText } from "@/components/app/money";
import { deleteQuotationDraft, listAllQuotations } from "@/lib/api/quotations";
import StatusBadge, { DocStatus } from "@/components/app/status-badge";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";
import { Plus, ChevronRight, ClipboardPenLine, ShoppingCart } from "lucide-react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import AdvancedFilterBar from "@/components/app/advanced-filter-bar";
import { useSettings } from "@/lib/store/settings";
import { getDraftVoucherNumbers, useVoucherDraftPrefixes } from "@/lib/voucher-draft-numbering";
import DraftBulkActions from "@/components/app/draft-bulk-actions";
import VoucherListActions from "@/components/app/voucher-list-actions";
import RegisterSummaryCards from "@/components/app/register-summary-cards";

export default function QuotationsListPage() {
    const router = useRouter();
    const { dateFormat } = useDateFormat();
    const settings = useSettings();
    const [loading, setLoading] = React.useState(true);
    const [data, setData] = React.useState<any[]>([]);
    const draftPrefixes = useVoucherDraftPrefixes();
    const draftNumbers = React.useMemo(
        () => getDraftVoucherNumbers(data.map((item) => ({ ...item, voucherType: "quotation" })), draftPrefixes),
        [data, draftPrefixes]
    );
    const [error, setError] = React.useState<string | null>(null);

    const [filters, setFilters] = React.useState({
        q: "",
        status: "all",
        from: null as Date | null,
        to: null as Date | null,
    });
    // The filter bar emits its configured default range on mount.  Quotations
    // must not disappear simply because that default was calculated before the
    // page loaded (or uses a different calendar); only an explicit user change
    // should constrain the quotation list.
    const filterBarInitialized = React.useRef(false);

    const calendarFmt = settings.calendarPreference.toLowerCase() as "ad" | "bs";

    const load = async () => {
        setLoading(true);
        setError(null);
        try {
            const list = await listAllQuotations({
                q: filters.q || undefined,
                status: filters.status === "all" ? undefined : filters.status as any,
                from: filters.from || undefined,
                to: filters.to || undefined,
            });
            setData(list);
        } catch (e: any) {
            setError(e?.message ?? "Failed to load sales quotations");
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
            label: "Quotation Status",
            options: [
                { value: "draft", label: "Draft" },
                { value: "sent", label: "Sent" },
                { value: "accepted", label: "Accepted" },
                { value: "declined", label: "Declined" },
                { value: "expired", label: "Expired" },
            ]
        }
    ];

    const columnOptions = [
        { key: "date", label: "Invoice Date", defaultVisible: true },
        { key: "quotationNo", label: "Invoice No", defaultVisible: true },
        { key: "refNo", label: "Reference No", defaultVisible: false },
        { key: "party", label: "Customer Name", defaultVisible: true },
        { key: "panVat", label: "PAN/VAT Number", defaultVisible: false },
        { key: "items", label: "Item Details", defaultVisible: true },
        { key: "qty", label: "Quantity", defaultVisible: true },
        { key: "rate", label: "Rate", defaultVisible: true },
        { key: "taxable", label: "Taxable Amount", defaultVisible: false },
        { key: "nonTaxable", label: "Non Taxable Amount", defaultVisible: false },
        { key: "amount", label: "Amount", defaultVisible: true },
        { key: "notes", label: "Memo", defaultVisible: false },
        { key: "additionalNote", label: "Additional Note", defaultVisible: false },
        { key: "status", label: "Status", defaultVisible: true },
        { key: "postedAt", label: "Sent Date/Time", defaultVisible: true },
    ];

    const [visibleColumns, setVisibleColumns] = React.useState<string[]>(
        columnOptions.filter(c => c.defaultVisible).map(c => c.key)
    );

    const [expandedItems, setExpandedItems] = React.useState<Record<string, boolean>>({});

    const handleFilterChange = (newFilters: any) => {
        if (!filterBarInitialized.current) {
            filterBarInitialized.current = true;
            return;
        }
        setFilters(prev => ({
            ...prev,
            status: newFilters.status?.[0] || prev.status,
            from: newFilters.dateRange?.from || null,
            to: newFilters.dateRange?.to || null,
        }));
    };

    const isVisible = (key: string) => visibleColumns.includes(key);
    const metrics = React.useMemo(() => ({
        totalAmount: data.reduce((sum, item) => sum + (String(item.status).toLowerCase() === "draft" ? 0 : Number(item.total || 0)), 0),
        draftCount: data.filter((item) => item.status === "draft").length,
    }), [data]);

    return (
        <div className="space-y-6">
            <PageHeader
                className="relative w-full !mb-0"
                title="Sales Quotations"
                icon={ClipboardPenLine}
                iconContainerClassName="bg-green-700 shadow-lg shadow-green-700/20"
                description="Prepare and track customer quotations."
                actions={
                    <div className="flex flex-col items-end gap-2">
                        <VoucherListActions
                            title="Sales Quotations"
                            draftPrefixes={draftPrefixes}
                            columns={columnOptions.filter(({ key }) => visibleColumns.includes(key)).map(({ key, label }) => ({ key, label }))}
                            loadRows={async () => (await listAllQuotations({
                                q: filters.q || undefined,
                                status: filters.status === "all" ? undefined : filters.status as any,
                                from: filters.from || undefined,
                                to: filters.to || undefined,
                            })).map((row) => ({ ...row, voucherType: "quotation" }))}
                            formatRows={(rows, draftNumberMap) => rows.map((item, index) => {
                                const items = item.items || [];
                                const values: Record<string, string | number> = {
                                    date: getDateDisplay({ ad: item.quotationDate || item.date, bs: item.quotationDateBs || item.dateBs, format: calendarFmt }).primary,
                                    quotationNo: item.status === "draft" ? draftNumberMap.get(item.id) || "" : item.quotationNo || "",
                                    refNo: item.referenceNo || "",
                                    party: item.partyName || item.party?.name || "",
                                    panVat: item.party?.panNumber || item.party?.vatNumber || "",
                                    items: items.map((line: any) => line.item?.name || line.description || "").join(", "),
                                    qty: items.reduce((sum: number, line: any) => sum + Number(line.qty || 0), 0),
                                    rate: items.length === 1 ? Number(items[0].rate || 0) : "",
                                    taxable: item.status === "draft" ? "—" : "",
                                    nonTaxable: item.status === "draft" ? "—" : "",
                                    amount: item.status === "draft" ? "—" : Number(item.total || 0),
                                    notes: item.memo || "",
                                    additionalNote: item.additionalNote || item.notes || "",
                                    status: item.status || "",
                                    postedAt: item.sentAt || item.postedAt || "",
                                    sno: index + 1,
                                };
                                return Object.fromEntries(columnOptions.filter(({ key }) => visibleColumns.includes(key)).map(({ key, label }) => [label, values[key] ?? ""]));
                            })}
                        />
                        <Button
                            onClick={() => router.push("/quotations/create")}
                            className="rounded-2xl bg-green-700 px-8 h-11 text-white shadow-lg shadow-green-700/20 transition-all hover:bg-green-800 active:scale-95 border-none"
                        >
                            <Plus className="mr-2 h-4 w-4" />
                            New Quotation
                        </Button>
                        <span className="flex items-center gap-2 text-green-700 dark:text-green-300 text-xs font-bold"><span className="h-2 w-2 rounded-full bg-emerald-400" />Quotations Synced</span>
                    </div>
                }
            />

            <RegisterSummaryCards
                totalLabel="Total Issued Quotations" total={metrics.totalAmount} recordCount={data.length} draftCount={metrics.draftCount}
                activeStatus={filters.status}
                onSelectAll={() => setFilters((prev) => ({ ...prev, status: "all" }))}
                onSelectDrafts={() => setFilters((prev) => ({ ...prev, status: prev.status === "draft" ? "all" : "draft" }))}
                accent="green" totalIcon={ClipboardPenLine}
            />
            <AdvancedFilterBar
                onSearch={(q) => setFilters(prev => ({ ...prev, q }))}
                onFilterChange={handleFilterChange}
                filterOptions={filterOptions}
                defaultRange={settings.defaultDateRange}
                columnOptions={columnOptions}
                onVisibleColumnsChange={setVisibleColumns}
                className="border-green-100 dark:border-green-900/50"
            />
            {filters.status === "draft" && <DraftBulkActions rows={data} onDelete={async (ids) => { await Promise.all(ids.map((id) => deleteQuotationDraft(id))); await load(); }} />}

            {error ? (
                <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                    {error}
                </div>
            ) : null}

            <div className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-xl shadow-slate-200/40 dark:border-zinc-800 dark:bg-zinc-950 dark:shadow-none">
                {loading && data.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 space-y-4">
                        <div className="relative h-12 w-12">
                            <div className="absolute inset-0 rounded-full border-4 border-slate-100 dark:border-slate-800"></div>
                            <div className="absolute inset-0 rounded-full border-4 border-green-700 border-t-transparent animate-spin"></div>
                        </div>
                        <p className="text-sm font-black text-slate-400 animate-pulse uppercase tracking-widest text-[10px]">Registry Audit...</p>
                    </div>
                ) : data.length > 0 ? (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                            <thead>
                                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/30">
                                    {isVisible("date") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Invoice Date</th>}
                                    {isVisible("quotationNo") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Invoice No</th>}
                                    {isVisible("refNo") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Reference No</th>}
                                    {isVisible("party") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Customer Name</th>}
                                    {isVisible("panVat") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Pan/Vat Number</th>}
                                    {isVisible("items") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Item Details</th>}
                                    {isVisible("qty") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right">Quantity</th>}
                                    {isVisible("rate") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right">Rate</th>}
                                    {isVisible("taxable") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right">Taxable Amount</th>}
                                    {isVisible("nonTaxable") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right">Non Taxable Amount</th>}
                                    {isVisible("amount") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right">Amount</th>}
                                    {isVisible("notes") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Memo</th>}
                                    {isVisible("additionalNote") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Additional Note</th>}
                                    {isVisible("status") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-center">Status</th>}
                                    {isVisible("postedAt") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Sent Date/Time</th>}
                                    <th className="px-6 py-4 w-10"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                                {data.map((item) => {
                                    const dateInfo = getDateDisplay({ ad: item.date, bs: item.dateBs, format: calendarFmt });
                                    const items = item.items || [];
                                    const firstItem = items[0];
                                    const itemSummary = items.length > 1
                                        ? `${firstItem?.item?.name || firstItem?.description || "Mixed"} (+${items.length - 1})`
                                        : (firstItem?.item?.name || firstItem?.description || "—");

                                    const totalQty = items.reduce((sum: number, i: any) => sum + Number(i.qty || 0), 0);
                                    const avgRate = items.length === 1 ? Number(firstItem?.rate || 0) : null;

                                    let taxableAmount = 0;
                                    let nonTaxableAmount = 0;

                                    items.forEach((i: any) => {
                                        const lineVal = Number(i.amount || 0);
                                        const hasTax = Number(i.taxAmount || 0) > 0 || !!i.taxCodeId;
                                        if (hasTax) taxableAmount += lineVal;
                                        else nonTaxableAmount += lineVal;
                                    });

                                    return (
                                        <tr
                                            key={item.id}
                                            onClick={() => router.push(`/quotations/${item.id}`)}
                                            className="group cursor-pointer hover:bg-green-50/20 dark:hover:bg-green-900/10 transition-colors"
                                        >
                                            {isVisible("date") && (
                                                <td className="px-6 py-5 whitespace-nowrap">
                                                    <div className="flex flex-col">
                                                        <span className="font-bold text-slate-800 dark:text-slate-100">{dateInfo.primary}</span>
                                                        <span className="text-[9px] text-slate-400 font-medium">{dateInfo.secondary}</span>
                                                    </div>
                                                </td>
                                            )}
                                            {isVisible("quotationNo") && (
                                                <td className="px-6 py-5 whitespace-nowrap font-black text-slate-900 dark:text-white uppercase tracking-widest text-[11px]">
                                                    {String(item.status).toLowerCase() === "draft"
                                                        ? draftNumbers.get(item.id) || "Draft-QT#1"
                                                        : item.quotationNo || "—"}
                                                </td>
                                            )}
                                            {isVisible("refNo") && <td className="px-6 py-5 whitespace-nowrap text-slate-400 text-xs">{item.referenceNo || "—"}</td>}
                                            {isVisible("party") && (
                                                <td className="px-6 py-5">
                                                    <span className="font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">{item.partyName || item.party?.name || "Unknown Customer"}</span>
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
                                                            {items.map((i: any, idx: number) => (
                                                                <span key={idx} className="text-xs font-medium text-slate-700 dark:text-slate-300 break-words whitespace-normal">
                                                                    • {i.item?.name || i.description} {Number(i.qty || 0) > 0 && <span className="text-slate-400">x{Number(i.qty)}</span>}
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
                                            {isVisible("rate") && (
                                                <td className="px-6 py-5 text-right text-slate-500 whitespace-nowrap">
                                                    {avgRate !== null ? <MoneyText value={avgRate} /> : <span className="text-[10px] italic">Mixed</span>}
                                                </td>
                                            )}
                                            {isVisible("taxable") && (
                                                <td className="px-6 py-5 text-right font-medium text-slate-900 dark:text-white">
                                                    <MoneyText value={taxableAmount} />
                                                </td>
                                            )}
                                            {isVisible("nonTaxable") && (
                                                <td className="px-6 py-5 text-right text-slate-400">
                                                    <MoneyText value={nonTaxableAmount} />
                                                </td>
                                            )}
                                            {isVisible("amount") && (
                                                <td className="px-6 py-5 text-right whitespace-nowrap">
                                                    <span className="font-black text-green-700 dark:text-green-400 text-base tabular-nums">
                                                        <MoneyText value={Number(item.total || 0)} />
                                                    </span>
                                                </td>
                                            )}
                                            {isVisible("notes") && (
                                                <td className="px-6 py-5">
                                                    <span className="text-xs text-slate-400 font-medium truncate max-w-[150px] block" title={item.memo || item.voucher?.memo}>
                                                        {item.memo || item.voucher?.memo || "—"}
                                                    </span>
                                                </td>
                                            )}
                                            {isVisible("additionalNote") && (
                                                <td className="px-6 py-5">
                                                    <span className="text-xs text-slate-400 font-medium truncate max-w-[150px] block" title={item.additionalNote || item.voucher?.additionalNote}>
                                                        {item.additionalNote || item.voucher?.additionalNote || "—"}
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
                                                    {item.voucher?.postedAt ? (() => {
                                                        const postedInfo = getDateDisplay({ ad: item.voucher.postedAt, format: calendarFmt });
                                                        return (
                                                            <div className="flex flex-col">
                                                                <span className="font-bold text-slate-800 dark:text-slate-100 text-xs">
                                                                    {postedInfo.primary}
                                                                </span>
                                                                <span className="text-[9px] text-slate-400 font-medium">
                                                                    {new Date(item.voucher.postedAt).toLocaleTimeString()}
                                                                </span>
                                                            </div>
                                                        );
                                                    })() : (
                                                        <span className="text-slate-300 text-xs">—</span>
                                                    )}
                                                </td>
                                            )}
                                            <td className="px-6 py-5 text-right">
                                                <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-green-400 group-hover:translate-x-1 transition-all" />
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
                            <ClipboardPenLine className="h-10 w-10 text-slate-200" />
                        </div>
                        <div className="max-w-xs space-y-1">
                            <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-widest text-sm text-green-700">No Invoices Found</h3>
                            <p className="text-sm text-slate-500 font-medium leading-relaxed">No sales records match your current audit filters. Try searching by customer name or adjusting the date range.</p>
                        </div>
                        <Button
                            onClick={() => setFilters({ q: "", status: "all", from: null, to: null })}
                            className="bg-green-700 rounded-2xl h-11 px-8 font-black text-xs uppercase tracking-widest shadow-xl shadow-green-700/20"
                        >
                            Reset Audit Filters
                        </Button>
                    </div>
                )}
            </div>

            {data.length > 0 && (
                <div className="flex items-center justify-between text-[10px] font-black text-slate-400 uppercase tracking-widest px-2">
                    <p>Audit Trail: {data.length} records in view</p>
                    <div className="flex items-center gap-1.5 font-bold text-green-700">
                        <span className="h-1.5 w-1.5 rounded-full bg-green-700 animate-pulse"></span>
                        <span>Verified with Customer Ledger</span>
                    </div>
                </div>
            )}
        </div>
    );
}
