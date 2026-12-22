"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    Plus,
    ChevronRight,
    ChevronDown,
    ArrowRightLeft,
    ArrowRight,
    Wallet,
    FileText,
    BookOpen,
} from "lucide-react";
import PageHeader from "@/components/app/page-header";
import VoucherListActions from "@/components/app/voucher-list-actions";
import StatusBadge, { DocStatus } from "@/components/app/status-badge";
import { MoneyText } from "@/components/app/money";
import { listAllVouchers, listVouchers } from "@/lib/api/vouchers";
import { getSettings, subscribeSettings } from "@/lib/store/settings";
import { getDateDisplay } from "@/lib/dates/display";
import { getDraftVoucherNumbers, useVoucherDraftPrefixes } from "@/lib/voucher-draft-numbering";
import { cn } from "@/lib/utils";
import { Button } from "@lekhaly/ui";
import AdvancedFilterBar from "@/components/app/advanced-filter-bar";
import DraftBulkActions from "@/components/app/draft-bulk-actions";
import { deleteVoucherDraft } from "@/lib/api/vouchers";

export default function JournalsListPage() {
    const router = useRouter();
    const [settings, setSettings] = React.useState(getSettings());

    React.useEffect(() => {
        const unsubscribe = subscribeSettings((next) => setSettings(next));
        return () => { unsubscribe(); };
    }, []);

    const calendarFmt = settings.calendarPreference.toLowerCase() as "ad" | "bs";

    const [loading, setLoading] = React.useState(true);
    const [vouchers, setVouchers] = React.useState<any[]>([]);
    const draftPrefixes = useVoucherDraftPrefixes();
    const draftNumbers = React.useMemo(() => getDraftVoucherNumbers(vouchers, draftPrefixes), [vouchers, draftPrefixes]);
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
    const [compactMode, setCompactMode] = React.useState(false);

    /* Column Visibility State */
    const [visibleColumns, setVisibleColumns] = React.useState<string[]>([
        "sno", "date", "voucherNo", "particulars", "debit", "credit", "memo", "postedAt", "status"
    ]);

    const columnOptions = [
        { key: "sno", label: "S.No", defaultVisible: true },
        { key: "date", label: "Date", defaultVisible: true },
        { key: "voucherNo", label: "Voucher No", defaultVisible: true },
        { key: "particulars", label: "Particulars", defaultVisible: true },
        { key: "debit", label: "Debit Amount", defaultVisible: true },
        { key: "credit", label: "Credit Amount", defaultVisible: true },
        { key: "memo", label: "Short Notes", defaultVisible: false },
        { key: "additionalNote", label: "Additional Notes", defaultVisible: false },
        { key: "postedAt", label: "Posted Date/Time", defaultVisible: false },
        { key: "status", label: "Status", defaultVisible: true },
    ];

    /* Client-side filtering for search and status */
    const filteredVouchers = React.useMemo(() => {
        return vouchers;
    }, [vouchers]);

    /* Summary Metrics */
    const metrics = React.useMemo(() => {
        const totalAmount = filteredVouchers.reduce((acc, v) => String(v.status).toLowerCase() === "posted"
            ? acc + (v.lines?.reduce((s: number, l: any) => s + Number(l.debit || 0), 0) || 0)
            : acc, 0);
        const draftCount = filteredVouchers.filter(v => v.status === "draft").length;
        return { totalAmount, draftCount };
    }, [filteredVouchers]);

    async function load() {
        setLoading(true);
        try {
            if (pageSize === 0) {
                const all = await listAllVouchers({ type: "journal", q: filters.q || undefined, status: filters.status === "all" ? undefined : (filters.status as any), from: filters.from || undefined, to: filters.to || undefined });
                setVouchers(all); setTotalRecords(all.length); setTotalPages(1); return;
            }
            const res = await listVouchers({
                type: "journal",
                q: filters.q || undefined,
                status: filters.status === "all" ? undefined : (filters.status as any),
                from: filters.from || undefined,
                to: filters.to || undefined,
                take: pageSize,
                skip: (page - 1) * pageSize,
            });

            if (res && res.data && res.meta) {
                setVouchers(res.data);
                setTotalRecords(res.meta.total);
                setTotalPages(res.meta.lastPage);
            } else {
                const list = Array.isArray(res) ? res : res?.items ?? res?.data ?? [];
                setVouchers(list);
                setTotalRecords(list.length);
                setTotalPages(1);
            }
        } catch (e: any) {
            setError(e?.message ?? "Failed to load journals");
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
            label: "Journal Status",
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
                    title="Journal Vouchers"
                    description="General ledger adjustments, depreciation, and internal transfers."
                    icon={BookOpen}
                    iconContainerClassName="bg-indigo-600 shadow-lg shadow-indigo-500/20"
                    showBack
                    backHref="/vouchers"
                    backClassName="border-indigo-500/70 bg-indigo-950/20 text-indigo-300 hover:border-indigo-400 hover:bg-indigo-950/40 hover:text-indigo-200"
                    actions={
                        <div className="flex flex-col items-end gap-2">
                            <VoucherListActions
                                title="Journal Vouchers"
                                draftPrefixes={draftPrefixes}
                                columns={columnOptions.filter(({ key }) => visibleColumns.includes(key)).map(({ key, label }) => ({ key, label }))}
                                loadRows={() => listAllVouchers({
                                    type: "journal",
                                    q: filters.q || undefined,
                                    status: filters.status === "all" ? undefined : filters.status as "draft" | "posted" | "void",
                                    from: filters.from || undefined,
                                    to: filters.to || undefined,
                                })}
                            />
                            <Button onClick={() => router.push("/journals/create")} className="rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-500/20 px-8 h-11 transition-all active:scale-95 border-none"><Plus className="mr-2 h-4 w-4" />New Journal</Button>
                            <span className="flex items-center gap-2 text-indigo-300 text-xs font-bold"><span className="h-2 w-2 rounded-full bg-emerald-400" />Ledger Synced</span>
                        </div>
                    }
                />
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button type="button" onClick={() => setFilters(prev => ({ ...prev, status: "all" }))} aria-pressed={filters.status === "all"} className={cn("text-left bg-white dark:bg-slate-900/50 p-5 rounded-2xl border shadow-sm flex items-center justify-between transition-colors", filters.status === "all" ? "border-indigo-500 ring-1 ring-indigo-500/30" : "border-slate-100 dark:border-slate-800 hover:border-indigo-400")}>
                    <div className="flex flex-col">
                        <span className="text-[10px] uppercase font-black tracking-widest text-slate-400">Total Posted Debit Amount</span>
                        <span className="text-xl font-black text-slate-900 dark:text-white mt-1"><MoneyText value={metrics.totalAmount} /></span>
                    </div>
                    <div className="h-10 w-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 flex items-center justify-center text-indigo-600">
                        <Wallet className="h-5 w-5" />
                    </div>
                </button>
                <button type="button" onClick={() => setFilters(prev => ({ ...prev, status: prev.status === "draft" ? "all" : "draft" }))} aria-pressed={filters.status === "draft"} className={cn("text-left bg-white dark:bg-slate-900/50 p-5 rounded-2xl border shadow-sm flex items-center justify-between transition-colors", filters.status === "draft" ? "border-indigo-500 ring-1 ring-indigo-500/30" : "border-slate-100 dark:border-slate-800 hover:border-indigo-400")}>
                    <div className="flex flex-col">
                        <span className="text-[10px] uppercase font-black tracking-widest text-slate-400">Pending Drafts</span>
                        <span className="text-xl font-black text-slate-900 dark:text-white mt-1">{metrics.draftCount}</span>
                    </div>
                    <div className="h-10 w-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 flex items-center justify-center text-indigo-600">
                        <FileText className="h-5 w-5" />
                    </div>
                </button>
                <div className="hidden bg-indigo-600/10 border border-indigo-300/40 text-indigo-700 dark:text-indigo-300 px-4 py-3 rounded-xl flex items-center justify-between gap-3 self-center">
                    <div className="flex items-center gap-2">
                        <div className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                        <span className="font-bold text-xs">Ledger Synced</span>
                    </div>
                </div>
            </div>

            <AdvancedFilterBar
                onSearch={(q) => setFilters(prev => ({ ...prev, q }))}
                onFilterChange={handleFilterChange}
                filterOptions={filterOptions}
                columnOptions={columnOptions}
                onVisibleColumnsChange={setVisibleColumns}
                className="border-indigo-100 dark:border-indigo-800/50"
            />
            {filters.status === "draft" && <DraftBulkActions rows={filteredVouchers} onDelete={async (ids) => { await Promise.all(ids.map((id) => deleteVoucherDraft(id))); await load(); }} />}

            <div className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-xl shadow-slate-200/40 dark:border-slate-800 dark:bg-slate-950 dark:shadow-none">
                {loading && filteredVouchers.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 space-y-4">
                        <div className="relative h-12 w-12">
                            <div className="absolute inset-0 rounded-full border-4 border-slate-100 dark:border-slate-900/30"></div>
                            <div className="absolute inset-0 rounded-full border-4 border-indigo-600 border-t-transparent animate-spin"></div>
                        </div>
                        <p className="text-sm font-medium text-slate-500 animate-pulse uppercase tracking-widest text-[10px] font-black">Syncing Ledger...</p>
                    </div>
                ) : filteredVouchers.length > 0 ? (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                            <thead>
                                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/30">
                                    {visibleColumns.includes("sno") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>S.No</th>}
                                    {visibleColumns.includes("date") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Date ({calendarFmt.toUpperCase()})</th>}
                                    {visibleColumns.includes("voucherNo") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Voucher No</th>}
                                    {visibleColumns.includes("particulars") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Account Detail</th>}
                                    {visibleColumns.includes("debit") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right", compactMode ? "py-3" : "py-4")}>Debit</th>}
                                    {visibleColumns.includes("credit") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right", compactMode ? "py-3" : "py-4")}>Credit</th>}
                                    {visibleColumns.includes("memo") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Short Notes</th>}
                                    {visibleColumns.includes("additionalNote") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Add. Notes</th>}
                                    {visibleColumns.includes("postedAt") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Posted Date/Time</th>}
                                    {visibleColumns.includes("status") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px] text-center", compactMode ? "py-3" : "py-4")}>Status</th>}
                                    <th className={cn("px-6 w-10", compactMode ? "py-3" : "py-4")}></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                                {filteredVouchers.map((v, index) => {
                                    const dateInfo = getDateDisplay({ ad: v.voucherDate, bs: v.voucherDateBs, format: calendarFmt });
                                    const isDraft = String(v.status).toLowerCase() === "draft";
                                    const sNo = (page - 1) * pageSize + index + 1;
                                    const totalDebit = v.lines?.reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0) || 0;
                                    const totalCredit = v.lines?.reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0) || 0;

                                    // Extract ledger account names from journal lines
                                    const ledgerAccounts = Array.from(new Set(
                                        v.lines?.map((l: any) => {
                                            // Prioritize account name, fallback to party name
                                            return l.account?.name || l.party?.name || null;
                                        }).filter(Boolean)
                                    ));

                                    // Journal vouchers are posted against ledger accounts. Party names
                                    // are not valid journal-line particulars, so keep the list aligned
                                    // with the posted journal entries and show the resolved account.
                                    const firstAccount = ledgerAccounts[0] || draftNumbers.get(v.id) || v.voucherNumber || v.voucherNo || `JV-${v.id.slice(0, 6)}`;
                                    const totalEntries = v.lines?.length || 0;

                                    const py = compactMode ? "py-2.5" : "py-5";
                                    const isExpanded = expandedRow === v.id;

                                    return (
                                        <React.Fragment key={v.id}>
                                            <tr onClick={() => router.push(`/vouchers/${v.id}?from=${encodeURIComponent("/journals")}`)} className="group cursor-pointer hover:bg-indigo-50/20 dark:hover:bg-indigo-900/10 transition-colors">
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
                                                {visibleColumns.includes("voucherNo") && (
                                                    <td className={`px-6 ${py} whitespace-nowrap`}>
                                                        <span className="font-black text-slate-900 dark:text-white group-hover:text-indigo-600 transition-colors">
                                                            {draftNumbers.get(v.id) || v.voucherNumber || v.voucherNo || `JV-${v.id.slice(0, 4)}`}
                                                        </span>
                                                    </td>
                                                )}
                                                {visibleColumns.includes("particulars") && (
                                                    <td
                                                        className={`px-6 ${py} cursor-pointer`}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setExpandedRow(isExpanded ? null : v.id);
                                                        }}
                                                    >
                                                        <div className="flex flex-col max-w-[250px]">
                                                            <span className="truncate font-bold text-slate-900 dark:text-white group-hover:text-indigo-600 transition-colors" title={firstAccount}>
                                                                {firstAccount}
                                                            </span>
                                                            {totalEntries > 0 && (
                                                                <span className="text-[10px] font-medium text-slate-400 mt-0.5">
                                                                    {totalEntries > 1 ? `+${totalEntries - 1} entries` : 'Total 1 entry'}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                )}
                                                {visibleColumns.includes("debit") && (
                                                    <td className={`px-6 ${py} whitespace-nowrap text-right`}>
                                                        <span className="font-bold text-slate-900 dark:text-white tabular-nums text-sm">
                                                            {isDraft ? "—" : <MoneyText value={totalDebit} />}
                                                        </span>
                                                    </td>
                                                )}
                                                {visibleColumns.includes("credit") && (
                                                    <td className={`px-6 ${py} whitespace-nowrap text-right`}>
                                                        <span className="font-bold text-slate-900 dark:text-white tabular-nums text-sm">
                                                            {isDraft ? "—" : <MoneyText value={totalCredit} />}
                                                        </span>
                                                    </td>
                                                )}
                                                {visibleColumns.includes("memo") && (
                                                    <td className={`px-6 ${py}`}>
                                                        <p className="truncate text-slate-500 dark:text-slate-400 font-medium text-xs max-w-[150px]">
                                                            {v.lines?.[0]?.description || v.memo || "-"}
                                                        </p>
                                                    </td>
                                                )}
                                                {visibleColumns.includes("additionalNote") && (
                                                    <td className={`px-6 ${py}`}>
                                                        <p className="truncate text-slate-500 dark:text-slate-400 font-medium text-xs max-w-[150px]">
                                                            {v.additionalNote || "-"}
                                                        </p>
                                                    </td>
                                                )}
                                                {visibleColumns.includes("postedAt") && (
                                                    <td className={`px-6 ${py} whitespace-nowrap`}>
                                                        {v.postedAt ? (() => {
                                                            const postedInfo = getDateDisplay({ ad: v.postedAt, format: calendarFmt });
                                                            return (
                                                                <div className="flex flex-col">
                                                                    <span className="font-bold text-slate-700 dark:text-slate-200">
                                                                        {postedInfo.primary}
                                                                    </span>
                                                                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-tighter">
                                                                        {new Date(v.postedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                                    </span>
                                                                </div>
                                                            );
                                                        })() : (
                                                            <span className="text-slate-300 font-black">—</span>
                                                        )}
                                                    </td>
                                                )}
                                                {visibleColumns.includes("status") && (
                                                    <td className={`px-6 ${py} whitespace-nowrap text-center`}>
                                                        <StatusBadge status={v.status as DocStatus} />
                                                    </td>
                                                )}
                                                <td className={`px-6 ${py} text-right`}>
                                                    <div className="text-slate-300 group-hover:text-indigo-400 transition-all">
                                                        {isExpanded ? (
                                                            <ChevronDown className="h-4 w-4" />
                                                        ) : (
                                                            <ChevronRight className="h-4 w-4" />
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                            {isExpanded && v.lines && v.lines.length > 0 && (
                                                <tr className="bg-slate-50/50 dark:bg-slate-900/20">
                                                    <td colSpan={visibleColumns.length + 1} className="px-6 py-4">
                                                        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                                                            <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">Journal Entries</h4>
                                                            <table className="w-full text-xs">
                                                                <thead>
                                                                    <tr className="border-b border-slate-100 dark:border-slate-800">
                                                                        <th className="text-left py-2 px-3 font-bold text-slate-500 uppercase tracking-wider text-[9px]">Type</th>
                                                                        <th className="text-left py-2 px-3 font-bold text-slate-500 uppercase tracking-wider text-[9px]">Account/Party</th>
                                                                        <th className="text-left py-2 px-3 font-bold text-slate-500 uppercase tracking-wider text-[9px]">Description</th>
                                                                        <th className="text-right py-2 px-3 font-bold text-slate-500 uppercase tracking-wider text-[9px]">Debit</th>
                                                                        <th className="text-right py-2 px-3 font-bold text-slate-500 uppercase tracking-wider text-[9px]">Credit</th>
                                                                    </tr>
                                                                </thead>
                                                                <tbody className="divide-y divide-slate-50 dark:divide-slate-800">
                                                                    {v.lines.map((line: any, idx: number) => {
                                                                        const debitAmount = Number(line.debit || 0);
                                                                        const creditAmount = Number(line.credit || 0);

                                                                        return (
                                                                            <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                                                                                <td className="py-2 px-3">
                                                                                    <span className={cn(
                                                                                        "px-2 py-0.5 rounded text-[9px] font-bold uppercase",
                                                                                        debitAmount > 0
                                                                                            ? "bg-blue-50 text-blue-600 dark:bg-blue-900/20"
                                                                                            : "bg-rose-50 text-rose-600 dark:bg-rose-900/20"
                                                                                    )}>
                                                                                        {debitAmount > 0 ? "DR" : "CR"}
                                                                                    </span>
                                                                                </td>
                                                                                <td className="py-2 px-3 font-medium text-slate-700 dark:text-slate-300">
                                                                                    {line.account?.name || line.party?.name || "-"}
                                                                                </td>
                                                                                <td className="py-2 px-3 text-slate-500 dark:text-slate-400">
                                                                                    {line.description || "-"}
                                                                                </td>
                                                                                <td className="py-2 px-3 text-right font-bold tabular-nums">
                                                                                    {debitAmount > 0 ? <MoneyText value={debitAmount} /> : "-"}
                                                                                </td>
                                                                                <td className="py-2 px-3 text-right font-bold tabular-nums">
                                                                                    {creditAmount > 0 ? <MoneyText value={creditAmount} /> : "-"}
                                                                                </td>
                                                                            </tr>
                                                                        );
                                                                    })}
                                                                </tbody>
                                                            </table>

                                                            {(v.memo || v.additionalNote) && (
                                                                <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-6">
                                                                    {v.memo && (
                                                                        <div className="space-y-1.5">
                                                                            <h5 className="text-[9px] font-black uppercase tracking-widest text-slate-400">Short Note</h5>
                                                                            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed font-medium bg-slate-50/50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-100 dark:border-slate-700/50">
                                                                                {v.memo}
                                                                            </p>
                                                                        </div>
                                                                    )}
                                                                    {v.additionalNote && (
                                                                        <div className="space-y-1.5">
                                                                            <h5 className="text-[9px] font-black uppercase tracking-widest text-slate-400">Additional Note</h5>
                                                                            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed font-medium bg-slate-50/50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-100 dark:border-slate-700/50">
                                                                                {v.additionalNote}
                                                                            </p>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            )}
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
                            <ArrowRightLeft className="h-10 w-10 text-slate-300" />
                        </div>
                        <div className="max-w-xs space-y-1">
                            <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-widest text-sm text-indigo-600">No Journals Found</h3>
                            <p className="text-sm text-slate-500 font-medium leading-relaxed">Adjust your filters or create your first journal entry to start tracking transactions.</p>
                        </div>
                        <Button
                            onClick={() => setFilters({ q: "", status: "all", from: null, to: null })}
                            className="bg-indigo-600 rounded-2xl h-11 px-8 font-black text-xs uppercase tracking-widest shadow-xl shadow-indigo-500/20"
                        >
                            Reset Audit Filters
                        </Button>
                    </div>
                )}
            </div>

            {filteredVouchers.length > 0 && (
                <div className="border-t border-slate-100 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-900/30 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <span className="text-[10px] uppercase font-black tracking-widest text-slate-400">Rows per page:</span>
                        <select
                            value={pageSize}
                            onChange={(e) => setPageSize(Number(e.target.value))}
                            className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold px-2 py-1 outline-none focus:ring-2 ring-indigo-500/50"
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
                            Page {page} of {totalPages}
                        </span>
                        <div className="flex gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setPage(p => Math.max(1, p - 1))}
                                disabled={page === 1}
                                className="h-8 w-8 p-0 rounded-lg"
                            >
                                <ChevronRight className="h-4 w-4 rotate-180" />
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                                disabled={page === totalPages}
                                className="h-8 w-8 p-0 rounded-lg"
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
