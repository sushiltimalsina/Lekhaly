"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, ChevronRight, FileText, Plus } from "lucide-react";
import { Button } from "@lekhaly/ui";
import PageHeader from "@/components/app/page-header";
import VoucherListActions from "@/components/app/voucher-list-actions";
import StatusBadge, { DocStatus } from "@/components/app/status-badge";
import DraftBulkActions from "@/components/app/draft-bulk-actions";
import { MoneyText } from "@/components/app/money";
import { deleteVoucherDraft, listAllVouchers, listVouchers } from "@/lib/api/vouchers";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";
import { getDraftVoucherNumbers, useVoucherDraftPrefixes } from "@/lib/voucher-draft-numbering";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;

export default function ContraListPage() {
  const router = useRouter();
  const { dateFormat } = useDateFormat();
  const [vouchers, setVouchers] = React.useState<any[]>([]);
  const draftPrefixes = useVoucherDraftPrefixes();
  const draftNumbers = React.useMemo(() => getDraftVoucherNumbers(vouchers, draftPrefixes), [vouchers, draftPrefixes]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [page, setPage] = React.useState(1);
  const [statusFilter, setStatusFilter] = React.useState<"all" | "draft">("all");
  const [totalPages, setTotalPages] = React.useState(1);
  const [totalRecords, setTotalRecords] = React.useState(0);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listVouchers({
        type: "contra",
        status: statusFilter === "draft" ? "draft" : undefined,
        take: PAGE_SIZE,
        skip: (page - 1) * PAGE_SIZE,
      });

      if (result?.data && result?.meta) {
        const lastPage = Math.max(1, result.meta.lastPage || 1);
        setVouchers(result.data);
        setTotalRecords(result.meta.total);
        setTotalPages(lastPage);
        if (page > lastPage) setPage(lastPage);
      } else {
        const rows = Array.isArray(result) ? result : result?.items ?? result?.data ?? [];
        setVouchers(rows);
        setTotalRecords(rows.length);
        setTotalPages(1);
      }
    } catch (e: any) {
      setError(e?.message ?? "Failed to load contra vouchers");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const totalVolume = vouchers.reduce(
    (sum, voucher) => sum + (voucher.lines?.reduce((lineSum: number, line: any) => lineSum + Number(line.debit || 0), 0) || 0),
    0
  );
  const draftCount = vouchers.filter((voucher) => voucher.status === "draft").length;

  return (
    <div className="space-y-6 pb-20">
      <PageHeader
        className="!mb-0"
        title="Contra Vouchers"
        description="Track cash transfers between company accounts."
        icon={ArrowRightLeft}
        iconContainerClassName="bg-cyan-600 shadow-lg shadow-cyan-500/20"
        showBack
        backHref="/vouchers"
        backClassName="border-cyan-500/70 bg-cyan-950/20 text-cyan-300 hover:border-cyan-400 hover:bg-cyan-950/40 hover:text-cyan-200"
        actions={
          <div className="flex flex-col items-end gap-2">
            <VoucherListActions
              title="Contra Vouchers"
              draftPrefixes={draftPrefixes}
              columns={[
                { key: "date", label: "Date" },
                { key: "voucherNo", label: "Voucher Reference" },
                { key: "debitAccount", label: "Debit Account" },
                { key: "creditAccount", label: "Credit Account" },
                { key: "amount", label: "Amount" },
                { key: "status", label: "Status" },
              ]}
              loadRows={() => listAllVouchers({
                type: "contra",
                status: statusFilter === "draft" ? "draft" : undefined,
              })}
            />
            <Button
              onClick={() => router.push("/contras/create")}
              className="rounded-2xl bg-cyan-600 px-8 text-white shadow-lg shadow-cyan-500/20 transition-all hover:bg-cyan-700 active:scale-95"
            >
              <Plus className="mr-2 h-4 w-4" />
              New Contra
            </Button>
            <span className="flex items-center gap-2 text-cyan-300 text-xs font-bold"><span className="h-2 w-2 rounded-full bg-emerald-400" />Ledger Synced</span>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <button
          type="button"
          onClick={() => { setStatusFilter("all"); setPage(1); }}
          aria-pressed={statusFilter === "all"}
          className={cn(
            "flex items-center justify-between rounded-2xl border bg-white p-5 text-left shadow-sm transition-colors dark:bg-slate-900/50",
            statusFilter === "all" ? "border-cyan-500 ring-1 ring-cyan-500/30" : "border-slate-100 hover:border-cyan-400 dark:border-slate-800"
          )}
        >
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Page Contra Volume</span>
            <div className="mt-1 text-xl font-black text-slate-900 dark:text-white"><MoneyText value={totalVolume} /></div>
            <span className="mt-2 block text-[10px] font-bold uppercase tracking-widest text-slate-400">Total Records: {totalRecords}</span>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600 dark:bg-cyan-900/20">
            <ArrowRightLeft className="h-5 w-5" />
          </div>
        </button>
        <button
          type="button"
          onClick={() => { setStatusFilter((current) => current === "draft" ? "all" : "draft"); setPage(1); }}
          aria-pressed={statusFilter === "draft"}
          className={cn(
            "flex items-center justify-between rounded-2xl border bg-white p-5 text-left shadow-sm transition-colors dark:bg-slate-900/50",
            statusFilter === "draft" ? "border-cyan-500 ring-1 ring-cyan-500/30" : "border-slate-100 hover:border-cyan-400 dark:border-slate-800"
          )}
        >
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Drafts on This Page</span>
            <div className="mt-1 text-xl font-black text-slate-900 dark:text-white">{draftCount}</div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600 dark:bg-cyan-900/20">
            <FileText className="h-5 w-5" />
          </div>
        </button>
      </div>

      {statusFilter === "draft" && (
        <DraftBulkActions
          rows={vouchers}
          onDelete={async (ids) => {
            await Promise.all(ids.map((id) => deleteVoucherDraft(id)));
            await load();
          }}
        />
      )}

      {error && (
        <div role="alert" className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>
        </div>
      )}

      <div className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-xl shadow-slate-200/40 dark:border-slate-800 dark:bg-slate-950 dark:shadow-none">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/30 dark:border-slate-800 dark:bg-slate-900/30">
                {["Date", "Voucher Reference", "Debit Account", "Credit Account", "Amount", "Status", ""].map((heading) => (
                  <th key={heading} className={cn("px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400", heading === "Amount" && "text-right", heading === "Status" && "text-center")}>{heading}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
              {loading && vouchers.length === 0 ? (
                <tr><td colSpan={7} className="px-6 py-20 text-center font-medium text-slate-500">Loading contra vouchers...</td></tr>
              ) : vouchers.length ? vouchers.map((voucher) => {
                const dateInfo = getDateDisplay({ ad: voucher.voucherDate, bs: voucher.voucherDateBs, format: dateFormat });
                const isDraft = String(voucher.status).toLowerCase() === "draft";
                const debitLine = voucher.lines?.find((line: any) => Number(line.debit || 0) > 0);
                const creditLine = voucher.lines?.find((line: any) => Number(line.credit || 0) > 0);
                const totalDebit = voucher.lines?.reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0) || 0;
                const totalCredit = voucher.lines?.reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0) || 0;

                return (
                  <tr
                    key={voucher.id}
                    onClick={() => router.push(`/vouchers/${voucher.id}?from=${encodeURIComponent("/contras")}`)}
                    className="group cursor-pointer transition-colors hover:bg-cyan-50/30 dark:hover:bg-cyan-900/10"
                  >
                    <td className="whitespace-nowrap px-6 py-5">
                      <div className="font-bold text-slate-700 dark:text-slate-200">{dateInfo.primary}</div>
                      <div className="text-[10px] font-black uppercase tracking-tighter text-slate-400">{dateInfo.secondary}</div>
                    </td>
                    <td className="whitespace-nowrap px-6 py-5">
                      <div className="font-black text-slate-900 group-hover:text-cyan-700 dark:text-white">
                        {draftNumbers.get(voucher.id) || voucher.voucherNumber || voucher.voucherNo || `CNTR-${voucher.id.slice(0, 4)}`}
                      </div>
                      {voucher.referenceNo && <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Ref: {voucher.referenceNo}</div>}
                    </td>
                    <td className="px-6 py-5 font-medium text-slate-700 dark:text-slate-300">{debitLine?.account?.name || debitLine?.accountName || "—"}</td>
                    <td className="px-6 py-5 font-medium text-slate-700 dark:text-slate-300">{creditLine?.account?.name || creditLine?.accountName || "—"}</td>
                    <td className="whitespace-nowrap px-6 py-5 text-right">
                      <div className="font-black tabular-nums text-slate-900 dark:text-white">{isDraft ? "—" : <MoneyText value={totalDebit} />}</div>
                      {totalDebit !== totalCredit && <div className="mt-1 text-[9px] font-bold text-red-500">Unbalanced</div>}
                    </td>
                    <td className="whitespace-nowrap px-6 py-5 text-center"><StatusBadge status={voucher.status as DocStatus} /></td>
                    <td className="whitespace-nowrap px-6 py-5 text-right">
                      <ChevronRight className="inline-block h-4 w-4 text-slate-300 transition-all group-hover:translate-x-1 group-hover:text-cyan-500" />
                    </td>
                  </tr>
                );
              }) : (
                <tr><td colSpan={7} className="px-6 py-20 text-center">
                  <ArrowRightLeft className="mx-auto mb-4 h-10 w-10 text-slate-300" />
                  <div className="font-black uppercase tracking-widest text-slate-600 dark:text-slate-300">{error ? "Unable to Load Contra Vouchers" : "No Contra Vouchers Found"}</div>
                  <p className="mt-2 text-sm text-slate-500">{error ? "Retry the request to load contra vouchers." : "Create a contra voucher to record a transfer between company accounts."}</p>
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        {vouchers.length > 0 && (
          <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/30">
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1} className="h-8 w-8 rounded-lg p-0" aria-label="Previous page">
                <ChevronRight className="h-4 w-4 rotate-180" />
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page === totalPages} className="h-8 w-8 rounded-lg p-0" aria-label="Next page">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
