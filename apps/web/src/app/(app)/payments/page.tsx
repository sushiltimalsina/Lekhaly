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
  CreditCard,
  Wallet,
  FileText,
} from "lucide-react";
import PageHeader from "@/components/app/page-header";
import VoucherListActions from "@/components/app/voucher-list-actions";
import StatusBadge, { DocStatus } from "@/components/app/status-badge";
import { MoneyText } from "@/components/app/money";
import { listAllVouchers, listVouchers, deleteVoucherDraft } from "@/lib/api/vouchers";
import { getSettings, subscribeSettings } from "@/lib/store/settings";
import { getDateDisplay } from "@/lib/dates/display";
import { getDraftVoucherNumbers, useVoucherDraftPrefixes } from "@/lib/voucher-draft-numbering";
import { cn } from "@/lib/utils";
import { Button } from "@lekhaly/ui";
import AdvancedFilterBar from "@/components/app/advanced-filter-bar";

export default function PaymentsListPage() {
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
  const [selectionMode, setSelectionMode] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);

  /* Pagination State */
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(50);
  const [totalRecords, setTotalRecords] = React.useState(0);

  /* Density State */
  const [compactMode, setCompactMode] = React.useState(false);

  /* Column Visibility State */
  const [visibleColumns, setVisibleColumns] = React.useState<string[]>([
    "sno", "date", "voucherNo", "particulars", "amount", "memo", "postedAt", "status"
  ]);

  const columnOptions = [
    { key: "sno", label: "S.No", defaultVisible: true },
    { key: "date", label: "Date", defaultVisible: true },
    { key: "voucherNo", label: "Payment No", defaultVisible: true },
    { key: "particulars", label: "Payee / Particulars", defaultVisible: true },
    { key: "amount", label: "Amount Paid", defaultVisible: true },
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
    const totalAmount = filteredVouchers.reduce((acc, v) => {
      if (String(v.status).toLowerCase() !== "posted") return acc;
      const amount = v.amount || v.lines?.reduce((s: number, l: any) => s + Number(l.debit || 0), 0) || 0;
      return acc + Number(amount);
    }, 0);
    const draftCount = filteredVouchers.filter(v => v.status === "draft").length;
    return { totalAmount, draftCount };
  }, [filteredVouchers]);

  async function load() {
    setLoading(true);
    try {
      if (pageSize === 0) {
        const all = await listAllVouchers({ type: "payment", q: filters.q || undefined, status: filters.status === "all" ? undefined : (filters.status as any), from: filters.from || undefined, to: filters.to || undefined });
        setVouchers(all); setTotalRecords(all.length); setTotalPages(1); return;
      }
      const res = await listVouchers({
        type: "payment",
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
      setError(e?.message ?? "Failed to load payments");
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
      label: "Payment Status",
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

  const canDeleteSelected = selectedIds.length > 0 && selectedIds.every((id) => vouchers.find((v) => v.id === id)?.status === "draft");
  const deleteSelectedDrafts = async () => {
    if (!canDeleteSelected || !window.confirm(`Delete ${selectedIds.length} selected draft(s)?`)) return;
    await Promise.all(selectedIds.map((id) => deleteVoucherDraft(id)));
    setSelectedIds([]);
    setSelectionMode(false);
    await load();
  };

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <PageHeader
          className="relative w-full !mb-0"
          title="Outgoing Payments"
          description="Track all vendor payments, expense settlements, and business disbursements."
          icon={Wallet}
          iconContainerClassName="bg-orange-600 shadow-lg shadow-orange-500/20"
          showBack
          backHref="/vouchers"
          actions={
            <div className="flex flex-col items-end gap-2">
              <VoucherListActions
                title="Outgoing Payments"
                draftPrefixes={draftPrefixes}
                columns={columnOptions.filter(({ key }) => visibleColumns.includes(key)).map(({ key, label }) => ({ key, label }))}
                loadRows={() => listAllVouchers({
                  type: "payment",
                  q: filters.q || undefined,
                  status: filters.status === "all" ? undefined : filters.status as "draft" | "posted" | "void",
                  from: filters.from || undefined,
                  to: filters.to || undefined,
                })}
              />
              <Button onClick={() => router.push("/payments/create")} className="rounded-2xl bg-orange-600 px-8 h-11 text-white shadow-lg shadow-orange-500/20 transition-all hover:bg-orange-700 active:scale-95 border-none"><Plus className="mr-2 h-4 w-4" />New Payment</Button>
              <span className="flex items-center gap-2 text-orange-300 text-xs font-bold"><span className="h-2 w-2 rounded-full bg-emerald-400" />Payments Synced</span>
            </div>
          }
        />
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button type="button" onClick={() => setFilters((prev) => ({ ...prev, status: "all" }))} aria-pressed={filters.status === "all"} className={cn("text-left bg-white dark:bg-slate-900/50 p-5 rounded-2xl border shadow-sm flex items-center justify-between transition-colors", filters.status === "all" ? "border-orange-500 ring-1 ring-orange-500/30" : "border-slate-100 dark:border-slate-800 hover:border-orange-300 dark:hover:border-orange-700")}>
          <div className="flex flex-col">
            <span className="text-[10px] uppercase font-black tracking-widest text-slate-400">Total Posted Outflows</span>
            <span className="text-xl font-black text-slate-900 dark:text-white mt-1"><MoneyText value={metrics.totalAmount} /></span>
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-2">Total Records: {totalRecords}</span>
          </div>
          <div className="h-10 w-10 rounded-xl bg-orange-50 dark:bg-orange-900/20 flex items-center justify-center text-orange-600">
            <CreditCard className="h-5 w-5" />
          </div>
        </button>
        <button type="button" onClick={() => setFilters((prev) => ({ ...prev, status: prev.status === "draft" ? "all" : "draft" }))} aria-pressed={filters.status === "draft"} className={cn("text-left bg-white dark:bg-slate-900/50 p-5 rounded-2xl border shadow-sm flex items-center justify-between transition-colors", filters.status === "draft" ? "border-orange-500 ring-1 ring-orange-500/30" : "border-slate-100 dark:border-slate-800 hover:border-orange-300 dark:hover:border-orange-700")}>
          <div className="flex flex-col">
            <span className="text-[10px] uppercase font-black tracking-widest text-slate-400">Pending Drafts</span>
            <span className="text-xl font-black text-slate-900 dark:text-white mt-1">{metrics.draftCount}</span>
          </div>
          <div className="h-10 w-10 rounded-xl bg-orange-50 dark:bg-orange-900/20 flex items-center justify-center text-orange-600">
            <FileText className="h-5 w-5" />
          </div>
        </button>
        <div className="hidden bg-orange-600/10 dark:bg-orange-500/10 border border-orange-300/40 dark:border-orange-700/40 text-orange-700 dark:text-orange-300 px-4 py-3 rounded-xl flex flex-col items-center justify-center gap-2 self-center min-h-0">
          <div className="flex items-center gap-2">
            <div className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-bold text-xs">Payments Synced</span>
          </div>
          <Button variant={compactMode ? "secondary" : "outline"} size="sm" onClick={() => setCompactMode(!compactMode)} className="rounded-lg h-7 px-2.5 text-[9px] font-black uppercase tracking-wider">{compactMode ? "Comfortable" : "Compact"}</Button>
        </div>
      </div>

      <AdvancedFilterBar
        onSearch={(q) => setFilters(prev => ({ ...prev, q }))}
        onFilterChange={handleFilterChange}
        filterOptions={filterOptions}
        columnOptions={columnOptions}
        onVisibleColumnsChange={setVisibleColumns}
        className="border-orange-100 dark:border-orange-800/50"
      />

      {filters.status === "draft" && (
        <div className="flex items-center justify-between rounded-xl border border-orange-200 dark:border-orange-900/50 bg-orange-50/50 dark:bg-orange-950/20 px-4 py-3 text-sm">
          <span className="text-xs font-bold text-orange-700 dark:text-orange-300">Drafts filtered: {filteredVouchers.length}</span>
          {selectionMode ? (
            <Button variant="outline" disabled={!canDeleteSelected} onClick={() => void deleteSelectedDrafts()} className="text-red-600 border-red-200">Delete Selected Drafts</Button>
          ) : (
            <Button variant="outline" onClick={() => setSelectionMode(true)} className="text-red-600 border-red-200">Delete Drafts</Button>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-xl shadow-slate-200/40 dark:border-slate-800 dark:bg-slate-950 dark:shadow-none">
        {loading && filteredVouchers.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 space-y-4">
            <div className="relative h-12 w-12">
              <div className="absolute inset-0 rounded-full border-4 border-slate-100 dark:border-slate-900/30"></div>
              <div className="absolute inset-0 rounded-full border-4 border-orange-600 border-t-transparent animate-spin"></div>
            </div>
            <p className="text-sm font-medium text-slate-500 animate-pulse uppercase tracking-widest text-[10px] font-black">Syncing Payments...</p>
          </div>
        ) : filteredVouchers.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/30">
                  {visibleColumns.includes("sno") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>S.No</th>}
                  {visibleColumns.includes("date") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Date ({calendarFmt.toUpperCase()})</th>}
                  {visibleColumns.includes("voucherNo") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Payment No</th>}
                  {visibleColumns.includes("particulars") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px]", compactMode ? "py-3" : "py-4")}>Payee / Particulars</th>}
                  {visibleColumns.includes("amount") && <th className={cn("px-6 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right", compactMode ? "py-3" : "py-4")}>Amount</th>}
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
                  const totalAmount = v.amount || v.lines?.reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0) || 0;

                  // Extract payee name or ledger accounts
                  const lineParty = v.lines?.find((line: any) => line.party?.name || line.partyName);
                  const partyName = lineParty?.party?.name || lineParty?.partyName || v.party?.name || v.partyName;
                  const accountNames = [...new Set((v.lines || []).filter((line: any) => Number(line.debit || 0) > 0 || Number(line.credit || 0) > 0).map((line: any) => line.account?.name || line.accountName).filter(Boolean))];
                  const firstAccount = partyName || (accountNames.length > 1 ? "Multiple Accounts" : accountNames[0] || draftNumbers.get(v.id) || v.voucherNumber || v.voucherNo || `PAY-${v.id.slice(0, 6)}`);
                  const totalEntries = v.lines?.length || 0;

                  const py = compactMode ? "py-2.5" : "py-5";
                  const isExpanded = expandedRow === v.id;

                  return (
                    <React.Fragment key={v.id}>
                      <tr onClick={() => router.push(`/vouchers/${v.id}?from=${encodeURIComponent("/payments")}`)} className="group cursor-pointer hover:bg-orange-50/20 dark:hover:bg-orange-900/10 transition-colors">
                        {selectionMode && <td className={`px-6 ${py}`} onClick={(event) => event.stopPropagation()}><input type="checkbox" checked={selectedIds.includes(v.id)} disabled={v.status !== "draft"} onChange={() => setSelectedIds((ids) => ids.includes(v.id) ? ids.filter((id) => id !== v.id) : [...ids, v.id])} /></td>}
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
                            <span className="font-black text-slate-900 dark:text-white group-hover:text-orange-600 transition-colors">
                              {draftNumbers.get(v.id) || v.voucherNumber || v.voucherNo || `PAY-${v.id.slice(0, 4)}`}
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
                              <span className="truncate font-bold text-slate-900 dark:text-white group-hover:text-orange-600 transition-colors" title={firstAccount}>
                                {firstAccount}
                              </span>
                              {totalEntries > 0 && (
                                <span className="text-[10px] font-medium text-slate-400 mt-0.5">
                                  {totalEntries > 1 ? `+${totalEntries - 1} line items` : 'Total 1 line item'}
                                </span>
                              )}
                            </div>
                          </td>
                        )}
                        {visibleColumns.includes("amount") && (
                          <td className={`px-6 ${py} whitespace-nowrap text-right`}>
                            <span className="font-bold text-orange-600 dark:text-orange-400 tabular-nums text-sm">
                              {isDraft ? "—" : <MoneyText value={totalAmount} />}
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
                          <div className="text-slate-300 group-hover:text-rose-400 transition-all">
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
                              <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">Payment Breakdown</h4>
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="border-b border-slate-100 dark:border-slate-800">
                                    <th className="text-left py-2 px-3 font-bold text-slate-500 uppercase tracking-wider text-[9px]">Account</th>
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
                                        <td className="py-2 px-3 font-medium text-slate-700 dark:text-slate-300">
                                          {line.party?.name || line.partyName || line.account?.name || line.accountName || "-"}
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
              <CreditCard className="h-10 w-10 text-slate-300" />
            </div>
            <div className="max-w-xs space-y-1">
              <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-widest text-sm text-rose-600">No Payments Found</h3>
              <p className="text-sm text-slate-500 font-medium leading-relaxed">Adjust your filters or record your first payment to start tracking business disbursements.</p>
            </div>
            <Button
              onClick={() => setFilters({ q: "", status: "all", from: null, to: null })}
              className="bg-rose-600 rounded-2xl h-11 px-8 font-black text-xs uppercase tracking-widest shadow-xl shadow-rose-500/20"
            >
              Reset Payment Filters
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
              className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold px-2 py-1 outline-none focus:ring-2 ring-rose-500/50"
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
