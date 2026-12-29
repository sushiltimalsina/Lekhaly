"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search,
  Filter,
  Plus,
  List,
  ChevronRight,
  FileText,
  ArrowRightLeft,
  Wallet,
  ShoppingCart,
  History,
  Info,
  RotateCw,
  BookOpen
} from "lucide-react";
import PageHeader from "@/components/app/page-header";
import VoucherListActions from "@/components/app/voucher-list-actions";
import StatusBadge, { DocStatus } from "@/components/app/status-badge";
import { MoneyText } from "@/components/app/money";
import { listAllVouchers, listVouchers, deleteVoucherDraft, VoucherType } from "@/lib/api/vouchers";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";
import { getDraftVoucherNumbers, useVoucherDraftPrefixes } from "@/lib/voucher-draft-numbering";
import { cn } from "@/lib/utils";
import { Button, ReceiptVoucherIcon, Skeleton } from "@lekhaly/ui";
import AdvancedFilterBar from "@/components/app/advanced-filter-bar";

const VOUCHER_TYPE_METADATA: Record<string, { label: string; icon: any; color: string }> = {
  sales_invoice: { label: "Sales Invoice", icon: FileText, color: "text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20" },
  sales_return: { label: "Sales Return", icon: History, color: "text-red-600 bg-red-50 dark:bg-red-900/20" },
  purchase: { label: "Purchase Invoice", icon: ShoppingCart, color: "text-orange-600 bg-orange-50 dark:bg-orange-900/20" },
  purchase_return: { label: "Purchase Return", icon: RotateCw, color: "text-blue-600 bg-blue-50 dark:bg-blue-900/20" },
  receipt: { label: "Receipt", icon: ReceiptVoucherIcon, color: "text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20" },
  payment: { label: "Payment", icon: Wallet, color: "text-orange-600 bg-orange-50 dark:bg-orange-900/20" },
  journal: { label: "Journal", icon: BookOpen, color: "text-indigo-600 bg-indigo-50 dark:bg-indigo-900/20" },
  opening: { label: "Opening", icon: Info, color: "text-violet-600 bg-violet-50 dark:bg-violet-900/20" },
  reversal: { label: "Reversal", icon: History, color: "text-red-600 bg-red-50 dark:bg-red-900/20" },
  contra: { label: "Contra", icon: ArrowRightLeft, color: "text-blue-600 bg-blue-50 dark:bg-blue-900/20" },
};

export default function VouchersListPage() {
  return (
    <React.Suspense fallback={null}>
      <VouchersListContent />
    </React.Suspense>
  );
}

function VouchersListContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { dateFormat } = useDateFormat();

  const [loading, setLoading] = React.useState(true);
  const [vouchers, setVouchers] = React.useState<any[]>([]);
  const draftPrefixes = useVoucherDraftPrefixes();
  const draftNumbers = React.useMemo(() => getDraftVoucherNumbers(vouchers, draftPrefixes), [vouchers, draftPrefixes]);
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [visibleColumns, setVisibleColumns] = React.useState<string[]>(["date", "voucherNo", "type", "particulars", "amount", "status"]);
  const detailPathForVoucher = (voucher: any) => `/vouchers/${encodeURIComponent(voucher.id)}`;
  const [selectionMode, setSelectionMode] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [filters, setFilters] = React.useState({
    q: searchParams.get("q") || "",
    type: searchParams.get("type") || "all",
    status: searchParams.get("status") || "all",
    from: null as Date | null,
    to: Number.isFinite(Date.parse(searchParams.get("to") ?? "")) ? new Date(searchParams.get("to")!) : null,
  });

  /* Pagination State */
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(50);
  const [totalRecords, setTotalRecords] = React.useState(0);

  const isContraList = filters.type === "contra";
  const columnOptions = [
    { key: "date", label: "Date", defaultVisible: true },
    { key: "voucherNo", label: "Voucher Reference", defaultVisible: true },
    ...(!isContraList ? [{ key: "type", label: "Category", defaultVisible: true }] : []),
    { key: "particulars", label: isContraList ? "Debit / Credit Accounts" : "Party Context", defaultVisible: true },
    { key: "debitAccount", label: "Debit Account", defaultVisible: false },
    { key: "creditAccount", label: "Credit Account", defaultVisible: false },
    { key: "amount", label: "Amount", defaultVisible: true },
    { key: "debit", label: "Debit", defaultVisible: false },
    { key: "credit", label: "Credit", defaultVisible: false },
    { key: "memo", label: "Narration", defaultVisible: false },
    { key: "additionalNote", label: "Additional Note", defaultVisible: false },
    { key: "postedAt", label: "Posted Date/Time", defaultVisible: false },
    { key: "status", label: "Status", defaultVisible: true },
  ];
  const [addMenuOpen, setAddMenuOpen] = React.useState(false);
  React.useEffect(() => { const close = () => setAddMenuOpen(false); document.addEventListener("click", close); return () => document.removeEventListener("click", close); }, []);

  const resetVoucherFilters = () => setFilters({ q: "", type: isContraList ? "contra" : "all", status: "all", from: null, to: null });
  const toggleDraftFilter = () => setFilters((current) => ({ ...current, status: current.status === "draft" ? "all" : "draft" }));

  /* Summary Metrics */
  const metrics = React.useMemo(() => {
    const totalDebit = vouchers.reduce((acc, v) => String(v.status).toLowerCase() === "posted"
      ? acc + (v.lines?.reduce((s: number, l: any) => s + Number(l.debit || 0), 0) || 0)
      : acc, 0);
    const draftCount = vouchers.filter(v => v.status === "draft").length;
    return { totalDebit, draftCount };
  }, [vouchers]);

  async function load() {
    setLoading(true);
    try {
      if (pageSize === 0) {
        const all = await listAllVouchers({ q: filters.q || undefined, type: filters.type === "all" ? undefined : (filters.type as VoucherType), status: filters.status === "all" ? undefined : (filters.status as any), from: filters.from || undefined, to: filters.to || undefined });
        setVouchers(all); setTotalRecords(all.length); setTotalPages(1); return;
      }
      const res = await listVouchers({
        q: filters.q || undefined,
        type: filters.type === "all" ? undefined : (filters.type as VoucherType),
        status: filters.status === "all" ? undefined : (filters.status as any),
        from: filters.from || undefined,
        to: filters.to || undefined,
        take: pageSize,
        skip: (page - 1) * pageSize,
      });
      // Handle new API format { data, meta }
      if (res && res.data && res.meta) {
        setVouchers(res.data);
        setTotalRecords(res.meta.total);
        setTotalPages(res.meta.lastPage);
      } else {
        // Fallback for old API format or direct array
        const list = Array.isArray(res) ? res : res?.items ?? res?.data ?? [];
        setVouchers(list);
        setTotalRecords(list.length); // Approximate if no meta
        setTotalPages(1);
      }
    } catch (e: any) {
      setError(e?.message ?? "Failed to load vouchers");
    } finally {
      setLoading(false);
    }
  }

  async function removeDraft(id: string) {
    if (!window.confirm("Delete this draft? Posted transactions cannot be deleted.")) return;
    try { await deleteVoucherDraft(id); await load(); } catch (e: any) { setError(e?.message ?? "Failed to delete draft"); }
  }
  const selectedRows = vouchers.filter((row) => selectedIds.includes(row.id));
  const canDeleteSelected = selectedRows.length > 0 && selectedRows.every((row) => row.status === "draft");
  async function removeSelectedDrafts() {
    if (!canDeleteSelected || !window.confirm(`Delete ${selectedRows.length} selected draft(s)?`)) return;
    try { await Promise.all(selectedRows.map((row) => deleteVoucherDraft(row.id))); setSelectedIds([]); setSelectionMode(false); await load(); }
    catch (e: any) { setError(e?.message ?? "Failed to delete selected drafts"); }
  }

  React.useEffect(() => {
    // Reset to page 1 on filter change
    setPage(1);
  }, [filters, pageSize]);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      load();
    }, 300);
    return () => clearTimeout(timer);
  }, [filters, page, pageSize]); // Add page to dependency

  // ... (Keep existing filterOptions) ...
  const filterOptions = [
    ...(!isContraList ? [{
      key: "type",
      label: "Category",
      multiple: false,
      options: [
        { value: "all", label: "All Types" },
        ...Object.entries(VOUCHER_TYPE_METADATA).map(([val, meta]) => ({ value: val, label: meta.label }))
      ]
    }] : []),
    {
      key: "status",
      label: "Status",
      multiple: false,
      options: [
        { value: "draft", label: "Draft" },
        { value: "unposted", label: "Unposted" },
        { value: "posted", label: "Posted" },
        { value: "void", label: "Void" },
      ]
    }
  ];

  const handleFilterChange = (newFilters: any) => {
    setFilters(prev => ({
      ...prev,
      type: newFilters.type && newFilters.type.length > 0 ? newFilters.type[0] : "all",
      status: newFilters.status && newFilters.status.length > 0 ? newFilters.status[0] : "all",
      from: newFilters.dateRange?.from || null,
      to: newFilters.dateRange?.to || null,
    }));
  };

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <PageHeader
          className="relative z-[100] w-full !mb-0"
          title={isContraList ? "Contra Vouchers" : "Vouchers"}
          description={isContraList ? "Track cash transfers between company accounts." : "View and manage all financial transactions and vouchers."}
          icon={isContraList ? ArrowRightLeft : List}
          iconContainerClassName={isContraList ? "bg-cyan-600 shadow-lg shadow-cyan-500/20" : "bg-[#172554] shadow-lg shadow-blue-900/20"}
          showBack
          backHref={isContraList ? "/vouchers" : "/dashboard"}
          backClassName={isContraList ? "border-cyan-500/70 bg-cyan-950/20 text-cyan-300 hover:border-cyan-400 hover:bg-cyan-950/40 hover:text-cyan-200" : "border-blue-500/70 bg-blue-950/20 text-blue-300 hover:border-blue-400 hover:bg-blue-950/40 hover:text-blue-200"}
          actions={
            <div className="flex flex-col items-end gap-2">
              <VoucherListActions
                title={isContraList ? "Contra Vouchers" : "Vouchers"}
                draftPrefixes={draftPrefixes}
                columns={columnOptions.filter(({ key }) => visibleColumns.includes(key) && (!isContraList || key !== "type")).map(({ key, label }) => ({ key, label }))}
                loadRows={() => listAllVouchers({
                  q: filters.q || undefined,
                  type: isContraList ? "contra" : filters.type === "all" ? undefined : filters.type as VoucherType,
                  status: filters.status === "all" ? undefined : filters.status as "draft" | "pending_post" | "posted" | "void" | "unposted",
                  from: filters.from || undefined,
                  to: filters.to || undefined,
                })}
              />
              <div className="relative" onClick={(event) => event.stopPropagation()}>
                <Button
                  onClick={isContraList ? () => router.push("/contras/create") : () => setAddMenuOpen((open) => !open)}
                  className={cn(
                    "h-11 rounded-2xl px-8 text-white",
                    isContraList ? "bg-cyan-600 hover:bg-cyan-700" : "bg-[#172554] hover:bg-[#1e3a8a]"
                  )}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  {isContraList ? "New Contra" : "Add Voucher"}
                </Button>
                {!isContraList && addMenuOpen && (
                  <div className="absolute right-0 top-full z-50 mt-2 max-h-72 w-56 overflow-y-auto rounded-2xl border border-blue-900/60 bg-slate-950 p-2 shadow-2xl">
                    {[["/sales/create", "Sales Invoice"], ["/purchase/create", "Purchase Invoice"], ["/sales-return/create", "Sales Return"], ["/purchase-return/create", "Purchase Return"], ["/receipts/create", "Receipt"], ["/payments/create", "Payment"], ["/journals/create", "Journal"], ["/contras/create", "Contra"]].map(([href, label]) => (
                      <Link
                        key={href}
                        href={href}
                        className={cn(
                          "block rounded-xl px-3 py-2 text-sm hover:bg-blue-900/50",
                          label === "Sales Invoice" || label === "Receipt" ? "text-emerald-400" : label === "Purchase Invoice" || label === "Payment" ? "text-orange-400" : label === "Sales Return" ? "text-red-400" : label === "Purchase Return" ? "text-blue-400" : label === "Journal" ? "text-indigo-400" : "text-blue-300"
                        )}
                      >
                        {label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
              <span className={cn("flex items-center gap-2 text-xs font-bold", isContraList ? "text-cyan-300" : "text-blue-300")}>
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Ledger Synced
              </span>
            </div>
          }
        />
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button type="button" onClick={resetVoucherFilters} className="text-left bg-white dark:bg-slate-900/50 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center justify-between hover:border-indigo-400 transition-colors">
          <div className="flex flex-col">
            <span className="text-[10px] uppercase font-black tracking-widest text-slate-400">{isContraList ? "Total Posted Contra Volume" : "Total Posted Voucher Volume"}</span>
            <span className="text-xl font-black text-slate-900 dark:text-white mt-1"><MoneyText value={metrics.totalDebit} /></span><span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-2">Total Records: {totalRecords}</span>
          </div>
          <div className="h-10 w-10 rounded-xl bg-blue-950/60 flex items-center justify-center text-blue-300">
            <Wallet className="h-5 w-5" />
          </div>
        </button>
        <button type="button" onClick={toggleDraftFilter} className={cn("text-left bg-white dark:bg-slate-900/50 p-5 rounded-2xl border shadow-sm flex items-center justify-between transition-colors", filters.status === "draft" ? "border-blue-500 ring-1 ring-blue-500/30" : "border-slate-100 dark:border-slate-800 hover:border-blue-400")}>
          <div className="flex flex-col">
            <span className="text-[10px] uppercase font-black tracking-widest text-slate-400">Pending Drafts</span>
            <span className="text-xl font-black text-slate-900 dark:text-white mt-1">{metrics.draftCount}</span>
          </div>
          <div className="h-10 w-10 rounded-xl bg-blue-950/60 flex items-center justify-center text-blue-300">
            <FileText className="h-5 w-5" />
          </div>
        </button>
      </div>

      <AdvancedFilterBar
        onSearch={(q) => setFilters(prev => ({ ...prev, q }))}
        searchValue={filters.q}
        onFilterChange={handleFilterChange}
        filterOptions={filterOptions}
        columnOptions={columnOptions}
        onVisibleColumnsChange={setVisibleColumns}
      />
      {filters.status === "draft" && <div className="flex items-center justify-between rounded-xl border bg-card px-4 py-3 text-sm"><span>{selectionMode ? `${selectedIds.length} selected` : "Draft actions"}</span>{selectionMode ? <Button variant="outline" disabled={!canDeleteSelected} onClick={() => void removeSelectedDrafts()} className="text-red-600">Delete Selected Drafts</Button> : <Button variant="outline" onClick={() => setSelectionMode(true)} className="text-red-600">Delete Drafts</Button>}</div>}

      {/* Content */}
      <div className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-xl shadow-slate-200/40 dark:border-slate-800 dark:bg-slate-950 dark:shadow-none flex flex-col">
        {loading && vouchers.length === 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/30">
                  <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Date Identity</th>
                  <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Voucher Reference</th>
                  {!isContraList && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Category</th>}
                  <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">{isContraList ? "Debit / Credit Accounts" : "Party Context"}</th>
                  <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right">Amount</th>
                  <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-center">Status</th>
                  <th className="px-6 w-10 py-4"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                {Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}>
                    <td className="px-6 py-5"><Skeleton className="h-8 w-24" /></td>
                    <td className="px-6 py-5"><Skeleton className="h-8 w-32" /></td>
                    {!isContraList && <td className="px-6 py-5"><Skeleton className="h-6 w-20 rounded-full" /></td>}
                    <td className="px-6 py-5"><Skeleton className="h-8 w-40" /></td>
                    <td className="px-6 py-5"><Skeleton className="h-8 w-20 ml-auto" /></td>
                    <td className="px-6 py-5"><Skeleton className="h-6 w-16 mx-auto rounded-full" /></td>
                    <td className="px-6 py-5"><Skeleton className="h-4 w-4" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : vouchers.length > 0 ? (
          <>
            <div className="overflow-x-auto min-h-[400px]">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/30">
                    {selectionMode && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]"><input type="checkbox" aria-label="Select all visible vouchers" checked={vouchers.length > 0 && vouchers.every((row) => selectedIds.includes(row.id))} onChange={(event) => setSelectedIds(event.target.checked ? vouchers.map((row) => row.id) : [])} /></th>}
                    {visibleColumns.includes("date") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Date</th>}
                    {visibleColumns.includes("voucherNo") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Voucher Reference</th>}
                    {!isContraList && visibleColumns.includes("type") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Category</th>}
                    {visibleColumns.includes("particulars") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">{isContraList ? "Debit / Credit Accounts" : "Party Context"}</th>}
                    {visibleColumns.includes("debitAccount") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Debit Account</th>}
                    {visibleColumns.includes("creditAccount") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Credit Account</th>}
                    {visibleColumns.includes("amount") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-right">Amount</th>}
                    {visibleColumns.includes("debit") && <th className="px-6 py-4 font-black text-emerald-600 uppercase tracking-widest text-[10px] text-right">Debit</th>}
                    {visibleColumns.includes("credit") && <th className="px-6 py-4 font-black text-red-500 uppercase tracking-widest text-[10px] text-right">Credit</th>}
                    {visibleColumns.includes("memo") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Narration</th>}
                    {visibleColumns.includes("additionalNote") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Additional Note</th>}
                    {visibleColumns.includes("postedAt") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px]">Posted At</th>}
                    {visibleColumns.includes("status") && <th className="px-6 py-4 font-black text-slate-400 uppercase tracking-widest text-[10px] text-center">Status</th>}
                    <th className="px-6 w-10 py-4"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                  {vouchers.map((v) => {
                    const meta = VOUCHER_TYPE_METADATA[v.voucherType] || { label: v.voucherType, icon: FileText, color: "text-slate-600 bg-slate-50" };
                    const dateInfo = getDateDisplay({ ad: v.voucherDate, bs: v.voucherDateBs, format: dateFormat });
                    const isDraft = String(v.status).toLowerCase() === "draft";
                    const Icon = meta.icon;

                    const totalDebit = v.lines?.reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0) || 0;
                    const totalCredit = v.lines?.reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0) || 0;
                    const debitAccount = v.lines?.find((line: any) => Number(line.debit || 0) > 0)?.account?.name || v.lines?.find((line: any) => Number(line.debit || 0) > 0)?.accountName;
                    const creditAccount = v.lines?.find((line: any) => Number(line.credit || 0) > 0)?.account?.name || v.lines?.find((line: any) => Number(line.credit || 0) > 0)?.accountName;
                    const lineParty = v.lines?.find((line: any) => line.party?.name || line.partyName);
                    const partyName = lineParty?.party?.name || lineParty?.partyName || v.party?.name || v.partyName;
                    const accountNames = [...new Set((v.lines || []).filter((line: any) => Number(line.debit || 0) > 0 || Number(line.credit || 0) > 0).map((line: any) => line.account?.name || line.accountName).filter(Boolean))];
                    const partyContext = isContraList
                      ? [debitAccount, creditAccount].filter(Boolean).join(" → ") || "Contra Entry"
                      : partyName || (accountNames.length > 1 ? "Multiple Accounts" : accountNames[0] || "General Entry");
                    const partyContextNote = (() => {
                      if (v.voucherType === "sales_invoice") {
                        const invoiceNumber = v.invoice?.invoiceNo || draftNumbers.get(v.id) || v.voucherNumber || v.voucherNo;
                        return invoiceNumber ? `Invoice No. ${invoiceNumber}` : "Invoice number unavailable";
                      }
                      if (v.voucherType === "purchase") {
                        const invoiceNumber = v.vendorInvoiceNo || v.voucherNumber || v.voucherNo;
                        return invoiceNumber ? `Invoice No. ${invoiceNumber}` : v.memo || "No memo linked";
                      }
                      if (v.voucherType === "sales_return") {
                        const invoiceNumber = v.invoice?.invoiceNo || v.invoice?.originalInvoice?.invoiceNo;
                        return invoiceNumber ? `Return Invoice No. ${invoiceNumber}` : v.memo || "No memo linked";
                      }
                      if (v.voucherType === "purchase_return") {
                        const invoiceNumber = v.originalPurchase?.vendorInvoiceNo || v.originalPurchase?.voucherNumber;
                        return invoiceNumber ? `Return of Invoice ${invoiceNumber}` : v.memo || "No memo linked";
                      }
                      return v.memo || "No memo linked";
                    })();

                    const py = "py-5";

                    return (
                      <tr
                        key={v.id}
                        onClick={() => router.push(detailPathForVoucher(v))}
                        className="group cursor-pointer hover:bg-indigo-50/20 dark:hover:bg-indigo-900/10 transition-colors"
                      >
                        {selectionMode && <td className={`px-6 ${py} whitespace-nowrap`} onClick={(event) => event.stopPropagation()}><input type="checkbox" aria-label={`Select ${v.voucherNumber || v.id}`} checked={selectedIds.includes(v.id)} onChange={(event) => setSelectedIds((current) => event.target.checked ? [...current, v.id] : current.filter((id) => id !== v.id))} /></td>}
                        {visibleColumns.includes("date") && <td className={`px-6 ${py} whitespace-nowrap`}>
                          <div className="flex flex-col">
                            <span className="font-bold text-slate-700 dark:text-slate-200">{dateInfo.primary}</span>
                            <span className="text-[10px] text-slate-400 font-black uppercase tracking-tighter">{dateInfo.secondary}</span>
                          </div>
                        </td>}
                        {visibleColumns.includes("voucherNo") && <td className={`px-6 ${py} whitespace-nowrap`}>
                          <div className="flex flex-col">
                            <span className="font-black text-slate-900 dark:text-white group-hover:text-indigo-600 transition-colors">
                              {draftNumbers.get(v.id) || v.voucherNumber || v.voucherNo || "VOUCHER-" + v.id.slice(0, 4)}
                            </span>
                            {v.referenceNo && (
                              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Ref: {v.referenceNo}</span>
                            )}
                          </div>
                        </td>}
                        {!isContraList && visibleColumns.includes("type") && <td className={`px-6 ${py} whitespace-nowrap`}>
                          <div className={cn("inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider shadow-sm", meta.color)}>
                            <Icon className="h-3 w-3" />
                            {meta.label}
                          </div>
                        </td>}
                        {visibleColumns.includes("particulars") && <td className={`px-6 ${py}`}>
                          <div className="flex flex-col max-w-[200px]">
                            <span className="truncate font-bold text-slate-700 dark:text-slate-200">
                              {partyContext}
                            </span>
                            <span className="truncate text-[11px] text-slate-400 italic font-medium">
                              {partyContextNote}
                            </span>
                          </div>
                        </td>}
                        {visibleColumns.includes("debitAccount") && <td className={`px-6 ${py}`}>{debitAccount || "—"}</td>}
                        {visibleColumns.includes("creditAccount") && <td className={`px-6 ${py}`}>{creditAccount || "—"}</td>}
                        {visibleColumns.includes("amount") && <td className={`px-6 ${py} whitespace-nowrap text-right`}>
                          <div className="flex flex-col items-end">
                            <span className="font-black text-slate-900 dark:text-white tabular-nums text-sm">
                              {isDraft ? "—" : <MoneyText value={totalDebit} />}
                            </span>
                            {totalDebit !== totalCredit && (
                              <span className="text-[9px] font-bold text-red-500 bg-red-50 dark:bg-red-900/20 px-1.5 py-0.5 rounded flex items-center gap-1 mt-0.5">
                                Unbalanced
                              </span>
                            )}
                          </div>
                        </td>}
                        {visibleColumns.includes("debit") && <td className={`px-6 ${py} whitespace-nowrap text-right font-semibold text-emerald-600 tabular-nums`}>{isDraft ? "—" : <MoneyText value={totalDebit} />}</td>}
                        {visibleColumns.includes("credit") && <td className={`px-6 ${py} whitespace-nowrap text-right font-semibold text-red-500 tabular-nums`}>{isDraft ? "—" : <MoneyText value={totalCredit} />}</td>}
                        {visibleColumns.includes("memo") && <td className={`px-6 ${py} max-w-[240px] truncate`}>{v.memo || "—"}</td>}
                        {visibleColumns.includes("additionalNote") && <td className={`px-6 ${py} max-w-[240px] truncate`}>{v.additionalNote || "—"}</td>}
                        {visibleColumns.includes("postedAt") && <td className={`px-6 ${py} whitespace-nowrap`}>{v.postedAt ? getDateDisplay({ ad: v.postedAt, format: dateFormat }).primary : "—"}</td>}
                        {visibleColumns.includes("status") && <td className={`px-6 ${py} whitespace-nowrap text-center`}>
                          <StatusBadge status={v.status as DocStatus} />
                        </td>}
                        <td className={`px-6 ${py} text-right`}>
                          {v.status === "draft" ? <button type="button" title="Delete draft" onClick={(event) => { event.stopPropagation(); void removeDraft(v.id); }} className="mr-2 rounded-md px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30">Delete</button> : null}
                          <Link href={detailPathForVoucher(v)} onClick={(event) => event.stopPropagation()} className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-500">View <ChevronRight className="h-4 w-4" /></Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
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
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-24 px-6 text-center space-y-4">
            {/* ... Empty State ... */}
            <div className="h-20 w-20 rounded-full bg-slate-50 dark:bg-slate-900 flex items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-800">
              <FileText className="h-8 w-8 text-slate-300" />
            </div>
            <div className="max-w-[280px] space-y-1">
              <h3 className="font-black text-slate-900 dark:text-white uppercase tracking-widest text-sm text-indigo-600">No Vouchers Found</h3>
              <p className="text-xs text-slate-500 font-medium leading-relaxed">No transactions match your current filter parameters. Try expanding your date range or clearing category filters.</p>
            </div>
            <Button
              onClick={resetVoucherFilters}
              variant="outline"
              className="rounded-2xl h-10 px-6 font-black text-[10px] uppercase tracking-widest border-2"
            >
              Reset Audit Filters
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
