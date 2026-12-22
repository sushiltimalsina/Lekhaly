"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
    Plus,
    ChevronRight,
    ChevronDown,
    RotateCcw,
    FileText,
    History
} from "lucide-react";
import PageHeader from "@/components/app/page-header";
import StatusBadge, { DocStatus } from "@/components/app/status-badge";
import { MoneyText } from "@/components/app/money";
import { deleteInvoiceDraft, listAllInvoices, listInvoices } from "@/lib/api/invoices";
import DraftBulkActions from "@/components/app/draft-bulk-actions";
import { getSettings, subscribeSettings } from "@/lib/store/settings";
import { getDateDisplay } from "@/lib/dates/display";
import { cn } from "@/lib/utils";
import { Button } from "@lekhaly/ui";
import AdvancedFilterBar from "@/components/app/advanced-filter-bar";
import { getDraftVoucherNumbers, useVoucherDraftPrefixes } from "@/lib/voucher-draft-numbering";
import VoucherListActions from "@/components/app/voucher-list-actions";
import RegisterSummaryCards from "@/components/app/register-summary-cards";

export default function SalesReturnListPage() {
    const router = useRouter();
    const [settings, setSettings] = React.useState(getSettings());

    React.useEffect(() => {
        const unsubscribe = subscribeSettings((next) => setSettings(next));
        return () => { unsubscribe(); };
    }, []);

    const calendarFmt = settings.calendarPreference.toLowerCase() as "ad" | "bs";

    const [loading, setLoading] = React.useState(true);
    const [data, setData] = React.useState<any[]>([]);
    const draftPrefixes = useVoucherDraftPrefixes();
    const draftNumbers = React.useMemo(
        () => getDraftVoucherNumbers(data.map((item) => ({ ...item, voucherType: "sales_return" })), draftPrefixes),
        [data, draftPrefixes]
    );
    const [filters, setFilters] = React.useState({
        q: "",
        status: "all",
        from: null as Date | null,
        to: null as Date | null,
    });
    const [error, setError] = React.useState<string | null>(null);
    const [expandedRow, setExpandedRow] = React.useState<string | null>(null);

    /* Pagination State */
    const [page, setPage] = React.useState(1);
    const [totalPages, setTotalPages] = React.useState(1);
    const [pageSize, setPageSize] = React.useState(50);
    const [totalRecords, setTotalRecords] = React.useState(0);

    /* Density State */
    const compactMode = false;

    /* Column Visibility State */
    const [visibleColumns, setVisibleColumns] = React.useState<string[]>([
        "sno", "date", "returnNo", "customer", "amount", "status", "postedAt"
    ]);

    const columnOptions = [
        { key: "sno", label: "S.No", defaultVisible: true },
        { key: "date", label: "Return Date", defaultVisible: true },
        { key: "returnNo", label: "Return No", defaultVisible: true },
        { key: "customer", label: "Customer Name", defaultVisible: true },
        { key: "amount", label: "Return Amount", defaultVisible: true },
        { key: "memo", label: "Memo", defaultVisible: false },
        { key: "status", label: "Status", defaultVisible: true },
        { key: "postedAt", label: "Posted Date/Time", defaultVisible: true },
    ];

    /* Summary Metrics */
    const metrics = React.useMemo(() => {
        const totalAmount = data.reduce((acc, q) => acc + (String(q.status).toLowerCase() === "posted" ? Number(q.total || 0) : 0), 0);
        const draftsCount = data.filter(q => q.status === "draft").length;
        return { totalAmount, draftsCount };
    }, [data]);

    async function load() {
        setLoading(true);
        try {
            if (pageSize === 0) {
                const all = await listAllInvoices({ type: "sales_return", q: filters.q || undefined, status: filters.status === "all" ? undefined : (filters.status as any), from: filters.from || undefined, to: filters.to || undefined });
                setData(all); setTotalRecords(all.length); setTotalPages(1); return;
            }
            const res = await listInvoices({
                type: "sales_return",
                q: filters.q || undefined,
                status: filters.status === "all" ? undefined : (filters.status as any),
                from: filters.from || undefined,
                to: filters.to || undefined,
                take: pageSize,
                skip: (page - 1) * pageSize,
            });

            if (res && res.data && res.meta) {
                setData(res.data);
                setTotalRecords(res.meta.total);
                setTotalPages(res.meta.lastPage);
            } else {
                const list = Array.isArray(res) ? res : res?.items ?? res?.data ?? [];
                setData(list);
                setTotalRecords(list.length);
                setTotalPages(1);
            }
        } catch (e: any) {
            setError(e?.message ?? "Failed to load sales returns");
        } finally {
            setLoading(false);
        }
    }

    React.useEffect(() => {
        setPage(1);
    }, [filters, pageSize]);

    React.useEffect(() => {
        const timer = setTimeout(() => {
            load();
        }, 300);
        return () => clearTimeout(timer);
    }, [filters, page, pageSize]);

    const filterOptions = [
        {
            key: "status",
            label: "Return Status",
            options: [
                { value: "draft", label: "Draft" },
                { value: "posted", label: "Posted" },
                { value: "void", label: "Void" },
            ]
        }
    ];

    const handleFilterChange = (newFilters: any) => {
        setFilters(prev => ({
            ...prev,
            status: newFilters.status?.[0] || prev.status,
            from: newFilters.dateRange?.from || null,
            to: newFilters.dateRange?.to || null,
        }));
    };

    return (
        <div className="space-y-6 pb-20">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <PageHeader
                    className="relative w-full !mb-0"
                    title="Sales Returns"
                    icon={RotateCcw}
                    iconContainerClassName="bg-rose-600 shadow-lg shadow-rose-500/20"
                    description="Manage customer returns and track credit note history."
                    actions={
                        <div className="flex flex-col items-end gap-2">
                            <VoucherListActions
                                title="Sales Returns"
                                draftPrefixes={draftPrefixes}
                                columns={columnOptions.filter(({ key }) => visibleColumns.includes(key)).map(({ key, label }) => ({ key, label }))}
                                loadRows={async () => (await listAllInvoices({
                                    type: "sales_return",
                                    q: filters.q || undefined,
                                    status: filters.status === "all" ? undefined : filters.status,
                                    from: filters.from || undefined,
                                    to: filters.to || undefined,
                                })).map((row) => ({ ...row, voucherType: "sales_return" }))}
                                formatRows={(rows, draftNumberMap) => rows.map((item, index) => {
                                    const values: Record<string, string | number> = {
                                        sno: index + 1,
                                        date: getDateDisplay({ ad: item.date, bs: item.dateBs, format: calendarFmt }).primary,
                                        returnNo: item.status === "draft" ? draftNumberMap.get(item.id) || "" : item.invoiceNo || "",
                                        customer: item.partyName || item.party?.name || "",
                                        amount: item.status === "draft" ? "—" : Number(item.total || 0),
                                        memo: item.memo || item.voucher?.memo || "",
                                        status: item.status || "",
                                        postedAt: item.voucher?.postedAt ? getDateDisplay({ ad: item.voucher.postedAt, format: calendarFmt }).primary : "",
                                    };
                                    return Object.fromEntries(columnOptions.filter(({ key }) => visibleColumns.includes(key)).map(({ key, label }) => [label, values[key] ?? ""]));
                                })}
                            />
                            <Button onClick={() => router.push("/sales-return/create")} className="rounded-2xl bg-rose-600 px-8 h-11 text-white shadow-lg shadow-rose-500/20 transition-all hover:bg-rose-700 active:scale-95 border-none">
                                <Plus className="mr-2 h-4 w-4" />New Return
                            </Button>
                            <span className="flex items-center gap-2 text-rose-600 dark:text-rose-300 text-xs font-bold"><span className="h-2 w-2 rounded-full bg-emerald-400" />Returns Synced</span>
                        </div>
                    }
                />
            </div>

            {/* Summary Cards */}
            <RegisterSummaryCards
                totalLabel="Total Posted Refunds" total={metrics.totalAmount} recordCount={totalRecords} draftCount={metrics.draftsCount}
                activeStatus={filters.status}
                onSelectAll={() => setFilters((prev) => ({ ...prev, status: "all" }))}
                onSelectDrafts={() => setFilters((prev) => ({ ...prev, status: prev.status === "draft" ? "all" : "draft" }))}
                accent="rose" totalIcon={RotateCcw}
            />

            <AdvancedFilterBar
                onSearch={(q) => setFilters(prev => ({ ...prev, q }))}
                onFilterChange={handleFilterChange}
                filterOptions={filterOptions}
                columnOptions={columnOptions}
                onVisibleColumnsChange={setVisibleColumns}
                className="border-rose-100 dark:border-rose-900/50"
            />
            {filters.status === "draft" && <DraftBulkActions rows={data} onDelete={async (ids) => { await Promise.all(ids.map((id) => deleteInvoiceDraft(id))); await load(); }} />}

            <div className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-xl shadow-slate-200/40 dark:border-zinc-800 dark:bg-zinc-950 dark:shadow-none">
                {loading && data.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 space-y-4">
                        <div className="relative h-12 w-12">
                            <div className="absolute inset-0 rounded-full border-4 border-slate-100 dark:border-slate-900/30"></div>
                            <div className="absolute inset-0 rounded-full border-4 border-rose-600 border-t-transparent animate-spin"></div>
                        </div>
                        <p className="text-sm font-medium text-slate-500 animate-pulse uppercase tracking-widest text-[10px] font-black">Syncing Returns...</p>
                    </div>
                ) : data.length > 0 ? (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                            <thead>
                                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/30">
                                    {visibleColumns.includes("sno") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>S.No</th>}
                                    {visibleColumns.includes("date") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Date ({calendarFmt.toUpperCase()})</th>}
                                    {visibleColumns.includes("returnNo") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Return No</th>}
                                    {visibleColumns.includes("customer") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Customer Name</th>}
                                    {visibleColumns.includes("amount") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right", compactMode ? "py-3" : "py-4")}>Amount</th>}
                                    {visibleColumns.includes("memo") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Memo</th>}
                                    {visibleColumns.includes("status") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px] text-center", compactMode ? "py-3" : "py-4")}>Status</th>}
                                    {visibleColumns.includes("postedAt") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Posted Date/Time</th>}
                                    <th className={cn("px-6 w-10", compactMode ? "py-3" : "py-4")}></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                                {data.map((item, index) => {
                                    const dateInfo = getDateDisplay({ ad: item.date, bs: item.dateBs, format: calendarFmt });
                                    const isDraft = String(item.status).toLowerCase() === "draft";
                                    const sNo = (page - 1) * pageSize + index + 1;
                                    const items = item.items || [];

                                    const py = compactMode ? "py-2.5" : "py-5";
                                    const isExpanded = expandedRow === item.id;

                                    return (
                                        <React.Fragment key={item.id}>
                                            <tr className="group hover:bg-rose-50/20 dark:hover:bg-rose-900/10 transition-colors">
                                                {visibleColumns.includes("sno") && (
                                                    <td className={`px-6 ${py} whitespace-nowrap font-bold text-slate-500`}>
                                                        {sNo}
                                                    </td>
                                                )}
                                                {visibleColumns.includes("date") && (
                                                    <td className={`px-6 ${py} whitespace-nowrap`}>
                                                        <div className="flex flex-col">
                                                            <span className="font-bold text-slate-700 dark:text-slate-200">
                                                                {dateInfo.primary}
                                                            </span>
                                                            <span className="text-[9px] text-slate-400 font-medium tracking-tight">
                                                                {dateInfo.secondary}
                                                            </span>
                                                        </div>
                                                    </td>
                                                )}
                                                {visibleColumns.includes("returnNo") && (
                                                    <td className={`px-6 ${py} whitespace-nowrap`}>
                                                        <span
                                                            onClick={() => router.push(`/sales-return/${item.id}`)}
                                                            className="font-black text-slate-900 dark:text-white hover:text-rose-600 transition-colors cursor-pointer"
                                                        >
                                                            {String(item.status).toLowerCase() === "draft"
                                                                ? draftNumbers.get(item.id) || "Draft-SR#1"
                                                                : item.invoiceNo || "—"}
                                                        </span>
                                                    </td>
                                                )}
                                                {visibleColumns.includes("customer") && (
                                                    <td
                                                        className={`px-6 ${py} cursor-pointer`}
                                                        onClick={() => setExpandedRow(isExpanded ? null : item.id)}
                                                    >
                                                        <div className="flex flex-col max-w-[250px]">
                                                            <span className="truncate font-bold text-slate-900 dark:text-white group-hover:text-rose-600 transition-colors">
                                                                {item.partyName || item.party?.name || "Unknown Customer"}
                                                            </span>
                                                            {items.length > 0 && (
                                                                <span className="text-[10px] font-medium text-slate-400 mt-0.5">
                                                                    {items.length} returned items breakdown
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                )}
                                                {visibleColumns.includes("amount") && (
                                                    <td className={`px-6 ${py} whitespace-nowrap text-right`}>
                                                        <span className="font-bold text-slate-900 dark:text-white tabular-nums text-sm">
                                                            {isDraft ? "—" : <MoneyText value={item.total} />}
                                                        </span>
                                                    </td>
                                                )}
                                                {visibleColumns.includes("memo") && (
                                                    <td className={`px-6 ${py}`}>
                                                        <p className="truncate text-slate-500 dark:text-slate-400 font-medium text-xs max-w-[150px]">
                                                            {item.memo || item.voucher?.memo || "—"}
                                                        </p>
                                                    </td>
                                                )}
                                                {visibleColumns.includes("status") && (
                                                    <td className={`px-6 ${py} whitespace-nowrap text-center`}>
                                                        <StatusBadge status={item.status as DocStatus} />
                                                    </td>
                                                )}
                                                {visibleColumns.includes("postedAt") && (
                                                    <td className={`px-6 ${py} whitespace-nowrap`}>
                                                        {item.voucher?.postedAt ? (() => {
                                                            const postedInfo = getDateDisplay({ ad: item.voucher.postedAt, format: calendarFmt });
                                                            return (
                                                                <div className="flex flex-col">
                                                                    <span className="font-bold text-slate-800 dark:text-slate-100 text-xs text-rose-600 dark:text-rose-400 uppercase tracking-tighter">
                                                                        {postedInfo.primary}
                                                                    </span>
                                                                    <span className="text-[10px] text-slate-400 font-black tracking-widest">
                                                                        {new Date(item.voucher.postedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                                    </span>
                                                                </div>
                                                            );
                                                        })() : (
                                                            <span className="text-slate-300 font-black">—</span>
                                                        )}
                                                    </td>
                                                )}
                                                <td className={`px-6 ${py} text-right`}>
                                                    <div className="text-slate-300 group-hover:text-rose-400 transition-all">
                                                        {isExpanded ? (
                                                            <ChevronDown className="h-4 w-4" />
                                                        ) : (
                                                            <ChevronRight className="h-4 w-4" />
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                            {isExpanded && items.length > 0 && (
                                                <tr className="bg-slate-50/50 dark:bg-slate-900/20">
                                                    <td colSpan={visibleColumns.length + 1} className="px-6 py-4">
                                                        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                                                            <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">Returned Line Items</h4>
                                                            <table className="w-full text-xs">
                                                                <thead>
                                                                    <tr className="border-b border-slate-100 dark:border-slate-800">
                                                                        <th className="text-left py-2 px-3 font-bold text-slate-500 uppercase tracking-wider text-[9px]">Item / Product</th>
                                                                        <th className="text-center py-2 px-3 font-bold text-slate-500 uppercase tracking-wider text-[9px]">Qty</th>
                                                                        <th className="text-right py-2 px-3 font-bold text-slate-500 uppercase tracking-wider text-[9px]">Unit Rate</th>
                                                                        <th className="text-right py-2 px-3 font-bold text-slate-500 uppercase tracking-wider text-[9px]">Taxable</th>
                                                                        <th className="text-right py-2 px-3 font-bold text-slate-500 uppercase tracking-wider text-[9px]">Line Total</th>
                                                                    </tr>
                                                                </thead>
                                                                <tbody className="divide-y divide-slate-50 dark:divide-slate-800">
                                                                    {items.map((it: any, idx: number) => (
                                                                        <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                                                                            <td className="py-2 px-3 font-medium text-slate-700 dark:text-slate-300">
                                                                                {it.item?.name || it.description}
                                                                            </td>
                                                                            <td className="py-2 px-3 text-center font-bold text-slate-600 dark:text-slate-400 tabular-nums">
                                                                                {it.qty}
                                                                            </td>
                                                                            <td className="py-2 px-3 text-right font-medium text-slate-600 dark:text-slate-400 tabular-nums">
                                                                                <MoneyText value={it.rate} />
                                                                            </td>
                                                                            <td className="py-2 px-3 text-right text-slate-500 font-medium tabular-nums">
                                                                                <MoneyText value={it.amount} />
                                                                            </td>
                                                                            <td className="py-2 px-3 text-right font-bold tabular-nums text-slate-900 dark:text-white">
                                                                                <MoneyText value={Number(it.amount || 0) + Number(it.taxAmount || 0)} />
                                                                            </td>
                                                                        </tr>
                                                                    ))}
                                                                </tbody>
                                                            </table>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </React.Fragment>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center py-32 px-6 text-center space-y-4">
                        <div className="h-24 w-24 rounded-full bg-slate-50 dark:bg-slate-900 flex items-center justify-center border-4 border-dotted border-slate-200 dark:border-slate-800">
                            <History className="h-10 w-10 text-slate-300" />
                        </div>
                        <div className="max-w-xs space-y-1">
                            <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-widest text-sm text-rose-600">No Sales Returns Found</h3>
                            <p className="text-sm text-slate-500 font-medium leading-relaxed">Recorded customer returns and credit notes will appear in this registry.</p>
                        </div>
                        <Button
                            onClick={() => setFilters({ q: "", status: "all", from: null, to: null })}
                            className="bg-rose-600 rounded-2xl h-11 px-8 font-black text-xs uppercase tracking-widest shadow-xl shadow-rose-500/20"
                        >
                            Reset Audit Filters
                        </Button>
                    </div>
                )}
            </div>

            {data.length > 0 && (
                <div className="border-t border-slate-100 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-900/30 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <span className="text-[10px] uppercase font-black tracking-widest text-slate-400">Rows:</span>
                        <select
                            value={pageSize}
                            onChange={(e) => setPageSize(Number(e.target.value))}
                            className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold px-2 py-1 outline-none"
                        >
                            <option value={10}>10</option>
                            <option value={20}>20</option>
                            <option value={50}>50</option>
                            <option value={100}>100</option>
                            <option value={0}>All</option>
                        </select>
                    </div>

                    <div className="flex items-center gap-4">
                        <span className="text-[10px] uppercase font-bold tracking-widest text-slate-500">
                            registry {page} / {totalPages}
                        </span>
                        <div className="flex gap-2">
                            <Button
                                onClick={() => setPage(p => Math.max(1, p - 1))}
                                disabled={page === 1}
                                className="h-8 w-8 p-0 rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 disabled:bg-slate-200 dark:disabled:bg-slate-800"
                            >
                                <ChevronRight className="h-4 w-4 rotate-180" />
                            </Button>
                            <Button
                                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                                disabled={page === totalPages}
                                className="h-8 w-8 p-0 rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 disabled:bg-slate-200 dark:disabled:bg-slate-800"
                            >
                                <ChevronRight className="h-4 w-4" />
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
