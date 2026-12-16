"use client";

import * as React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
    Printer,
    Trash2,
    CheckCircle2,
    ChevronLeft,
    FileText,
    Download,
    ExternalLink,
    Paperclip,
    Clock,
    User,
    AlertCircle,
    Plus,
    ArrowRight,
    Pencil
} from "lucide-react";
import PageHeader from "@/components/app/page-header";
import StatusBadge, { DocStatus } from "@/components/app/status-badge";
import { MoneyText, formatMoney } from "@/components/app/money";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import ConfirmDialog from "@/components/app/confirm-dialog";
import {
    getVoucher,
    listAllVouchers,
    previewVoucher,
    postVoucher,
    voidVoucher,
    deleteVoucherDraft,
    listVoucherAttachments,
    getVoucherAttachmentUrl,
    deleteVoucherAttachment,
} from "@/lib/api/vouchers";
import { generateVoucherPdf, getPdfJobUrl } from "@/lib/api/pdf";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay, getDateLabel } from "@/lib/dates/display";
import { cn } from "@/lib/utils";
import { Button } from "@lekhaly/ui";
import { getDraftVoucherNumbers, useVoucherDraftPrefixes } from "@/lib/voucher-draft-numbering";

function lineDebitValue(line: any) {
    if (Number(line?.debit) > 0) return Number(line.debit);
    if (Number(line?.debitAmount) > 0) return Number(line.debitAmount);
    return line?.debitCredit === "debit" ? Number(line?.amount || 0) : 0;
}
function lineCreditValue(line: any) {
    if (Number(line?.credit) > 0) return Number(line.credit);
    if (Number(line?.creditAmount) > 0) return Number(line.creditAmount);
    return line?.debitCredit === "credit" ? Number(line?.amount || 0) : 0;
}

export default function VoucherDetailPage() {
    const params = useParams<{ id: string }>();
    const router = useRouter();
    const searchParams = useSearchParams();
    const id = params?.id;
    const requestedListPath = searchParams.get("from");
    const returnPath = requestedListPath === "/payments"
        || requestedListPath === "/receipts"
        || requestedListPath === "/contras"
        || requestedListPath === "/journals"
        ? requestedListPath
        : "/vouchers";
    const returnLabel = returnPath === "/vouchers" ? "Vouchers" : returnPath.slice(1, 2).toUpperCase() + returnPath.slice(2);
    const { dateFormat } = useDateFormat();

    const [loading, setLoading] = React.useState(true);
    const [actionLoading, setActionLoading] = React.useState(false);
    const [voucher, setVoucher] = React.useState<any>(null);
    const [draftVouchers, setDraftVouchers] = React.useState<any[]>([]);
    const [preview, setPreview] = React.useState<any>(null);
    const [attachments, setAttachments] = React.useState<any[]>([]);
    const [error, setError] = React.useState<string | null>(null);
    const [backOpen, setBackOpen] = React.useState(false);
    const [currencySettings, setCurrencySettings] = React.useState({ currencySymbol: "रु.", numberFormat: "en-IN" });
    const draftPrefixes = useVoucherDraftPrefixes();
    const draftNumbers = React.useMemo(() => getDraftVoucherNumbers(draftVouchers, draftPrefixes), [draftVouchers, draftPrefixes]);

    React.useEffect(() => {
        const current = getCurrencySettings();
        setCurrencySettings({ currencySymbol: current.currencySymbol, numberFormat: current.numberFormat });
        return subscribeUi((next) => setCurrencySettings({ currencySymbol: next.currencySymbol, numberFormat: next.numberFormat }));
    }, []);

    const [confirmPost, setConfirmPost] = React.useState(false);
    const [confirmVoid, setConfirmVoid] = React.useState(false);

    async function load() {
        if (!id) return;
        setLoading(true);
        setError(null);
        setDraftVouchers([]);
        try {
            const v = await getVoucher(id);
            setVoucher(v);
            if (String(v.status).trim().toLowerCase() === "draft") {
                try {
                    setDraftVouchers(await listAllVouchers({ type: v.voucherType, status: "draft" }));
                } catch (draftError) {
                    setError(draftError instanceof Error ? `Unable to load draft numbering: ${draftError.message}` : "Unable to load draft numbering.");
                }
            }

            try {
                const p = await previewVoucher(id);
                setPreview(p);
            } catch {
                setPreview(null);
            }

            try {
                const a = await listVoucherAttachments(id);
                const list = Array.isArray(a) ? a : a?.items ?? a?.data ?? [];
                setAttachments(list);
            } catch {
                setAttachments([]);
            }
        } catch (e: any) {
            setError(e?.message ?? "Failed to load voucher");
            setVoucher(null);
        } finally {
            setLoading(false);
        }
    }

    React.useEffect(() => {
        load();
    }, [id]);

    const status: DocStatus = (voucher?.status ?? "draft") as DocStatus;
    const displayedVoucherNumber = String(voucher?.status).trim().toLowerCase() === "draft"
        ? draftNumbers.get(voucher?.id) || "Draft number unavailable"
        : voucher?.voucherNumber || "—";
    const voucherDate = getDateDisplay({ ad: voucher?.voucherDate, bs: voucher?.voucherDateBs, format: dateFormat });
    const createdDate = getDateDisplay({ ad: voucher?.createdAt, format: dateFormat });
    const typeTone = ({ sales_invoice: "emerald", purchase: "orange", sales_return: "red", purchase_return: "blue", receipt: "emerald", payment: "orange", journal: "indigo", contra: "blue" } as Record<string, string>)[voucher?.voucherType] || "indigo";
    const typeToneClasses: Record<string, string> = { emerald: "text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800/50", orange: "text-orange-600 bg-orange-50 dark:bg-orange-900/20 border-orange-200 dark:border-orange-800/50", red: "text-red-600 bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800/50", blue: "text-blue-600 bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800/50", indigo: "text-indigo-600 bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200 dark:border-indigo-800/50" };
    const postToneClasses: Record<string, string> = { emerald: "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20", orange: "bg-orange-600 hover:bg-orange-700 shadow-orange-500/20", red: "bg-red-600 hover:bg-red-700 shadow-red-500/20", blue: "bg-blue-600 hover:bg-blue-700 shadow-blue-500/20", indigo: "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-500/20" };

    const totals = React.useMemo(() => {
        const lines: any[] = voucher?.lines ?? preview?.lines ?? [];
        let dr = 0;
        let cr = 0;
        for (const l of lines) {
            dr += lineDebitValue(l);
            cr += lineCreditValue(l);
        }
        return { dr, cr, balanced: Math.abs(dr - cr) < 0.001 };
    }, [voucher, preview]);

    async function onPost() {
        if (!id) return;
        setActionLoading(true);
        try {
            await postVoucher(id);
            setConfirmPost(false);
            await load();
        } catch (e: any) {
            setError(e?.message ?? "Failed to post voucher");
        } finally {
            setActionLoading(false);
        }
    }

    async function onVoid() {
        if (!id) return;
        setActionLoading(true);
        try {
            await voidVoucher(id);
            setConfirmVoid(false);
            await load();
        } catch (e: any) {
            setError(e?.message ?? "Failed to void voucher");
        } finally {
            setActionLoading(false);
        }
    }

    async function onPdf() {
        if (!id) return;
        setActionLoading(true);
        setError(null);
        try {
            const job: any = await generateVoucherPdf(id);
            const jobId = job?.id ?? job?.jobId ?? job?.pdfJobId;
            if (!jobId) throw new Error("PDF job id not returned by server");

            const urlRes: any = await getPdfJobUrl(jobId);
            const url = urlRes?.url ?? urlRes?.signedUrl ?? urlRes;
            if (!url) throw new Error("PDF URL not returned by server");

            window.open(url, "_blank", "noopener,noreferrer");
        } catch (e: any) {
            setError(e?.message ?? "Failed to generate PDF");
        } finally {
            setActionLoading(false);
        }
    }

    function exportRows() {
        return (voucher?.lines ?? preview?.lines ?? []).map((l: any) => ({
            Account: l.account?.name || l.accountName || l.accountId || "",
            Party: l.party?.name || l.partyName || "",
            Description: l.description || "",
            Debit: Number(l.debit || 0),
            Credit: Number(l.credit || 0),
        }));
    }

    function downloadExport(kind: "excel" | "csv") {
        const rows = exportRows();
        const headers = Object.keys(rows[0] || { Account: "", Party: "", Description: "", Debit: 0, Credit: 0 });
        const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
        const csv = [headers.join(","), ...rows.map((row: any) => headers.map((header) => escape(row[header])).join(","))].join("\r\n");
        const blob = new Blob([csv], { type: kind === "csv" ? "text/csv;charset=utf-8" : "application/vnd.ms-excel;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${displayedVoucherNumber || "voucher"}.${kind === "csv" ? "csv" : "xls"}`;
        link.click();
        URL.revokeObjectURL(url);
    }

    async function openAttachment(attId: string) {
        if (!id) return;
        setActionLoading(true);
        setError(null);
        try {
            const res: any = await getVoucherAttachmentUrl(id, attId);
            const url = res?.url ?? res?.signedUrl ?? res;
            if (!url) throw new Error("Attachment URL not returned by server");
            window.open(url, "_blank", "noopener,noreferrer");
        } catch (e: any) {
            setError(e?.message ?? "Failed to open attachment");
        } finally {
            setActionLoading(false);
        }
    }

    async function removeAttachment(attId: string) {
        if (!id) return;
        setActionLoading(true);
        setError(null);
        try {
            await deleteVoucherAttachment(id, attId);
            await load();
        } catch (e: any) {
            setError(e?.message ?? "Failed to delete attachment");
        } finally {
            setActionLoading(false);
        }
    }

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center min-vh-70 py-24 space-y-4">
                <div className="relative h-12 w-12">
                    <div className="absolute inset-0 rounded-full border-4 border-slate-100 dark:border-slate-800"></div>
                    <div className="absolute inset-0 rounded-full border-4 border-indigo-600 border-t-transparent animate-spin"></div>
                </div>
                <p className="text-sm font-medium text-slate-500 animate-pulse">Fetching voucher details...</p>
            </div>
        );
    }

    if (!voucher) {
        return (
            <div className="flex flex-col items-center justify-center py-24 px-6 text-center space-y-4">
                <div className="h-20 w-20 rounded-full bg-rose-50 dark:bg-rose-900/20 flex items-center justify-center border-2 border-dashed border-rose-200 dark:border-rose-800">
                    <AlertCircle className="h-8 w-8 text-rose-300" />
                </div>
                <div className="max-w-xs space-y-1">
                    <h3 className="font-bold text-slate-900 dark:text-white">Voucher Not Found</h3>
                    <p className="text-sm text-slate-500">The voucher you are looking for doesn't exist or has been deleted.</p>
                </div>
                <Button onClick={() => router.push(returnPath)} variant="outline" className="rounded-2xl">
                    Back to list
                </Button>
            </div>
        );
    }

    return (
        <div className="space-y-6 pb-12">
            {/* Header Section */}
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div className="space-y-1">
                    <div className={cn("relative inline-flex mb-2 transition-[margin] duration-200 ease-out", backOpen && "mb-14")} onMouseLeave={() => setBackOpen(false)}>
                        <button type="button" onMouseEnter={() => setBackOpen(true)} onClick={() => router.push(returnPath)} className="inline-flex items-center gap-2 rounded-full border border-slate-700 px-4 py-2 text-xs font-bold text-slate-300 transition-colors uppercase tracking-widest hover:border-indigo-500 hover:bg-indigo-950/30 hover:text-indigo-300"><ChevronLeft className="h-3.5 w-3.5" />Back</button>
                        <div className={cn("absolute left-0 top-full z-50 pt-2 transition-opacity", backOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0")}><button type="button" onClick={() => router.push(returnPath)} className="whitespace-nowrap rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-xs font-bold uppercase tracking-widest text-slate-300 shadow-xl hover:border-indigo-500 hover:bg-indigo-950/30 hover:text-indigo-300">Back to {returnLabel}</button></div>
                    </div>
                    <div className="flex items-center gap-3">
                        <h1 className="text-2xl font-black text-slate-900 dark:text-white sm:text-3xl">
                            {displayedVoucherNumber}
                        </h1>
                        <StatusBadge status={status} className="h-6 px-3" />
                    </div>
                    <p className="text-sm text-slate-500 flex items-center gap-4">
                        <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Created {createdDate.primary} {new Date(voucher.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                        {voucher.postedByUser && <span className="flex items-center gap-1"><User className="h-3.5 w-3.5" /> Posted by {voucher.postedByUser.name}</span>}
                    </p>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 max-w-full">
                    <div className="contents">
                    {status === "draft" && (
                        <Button
                            variant="outline"
                            onClick={() => router.push(`/${voucher.voucherType}s/create?id=${id}&edit=1`)}
                            disabled={actionLoading}
                            className="rounded-2xl h-11 border-2 border-indigo-200 text-indigo-700 dark:border-indigo-800 dark:text-indigo-300 font-black text-xs uppercase tracking-widest px-6 hover:bg-indigo-50 dark:hover:bg-indigo-950/30"
                        >
                            <Pencil className="mr-2 h-4 w-4" /> Edit Draft
                        </Button>
                    )}

                    {status === "draft" && <Button variant="outline" onClick={async () => { if (window.confirm("Delete this draft?")) { await deleteVoucherDraft(id!); router.push("/vouchers"); } }} disabled={actionLoading} className="rounded-2xl h-11 border-2 border-rose-200 text-rose-600 font-black text-xs uppercase tracking-widest px-4"> <Trash2 className="mr-2 h-4 w-4" /> Delete Draft</Button>}
                    </div>

                    {status === "posted" && voucher?.voucherType !== "reversal" && <Button variant="outline" onClick={() => setConfirmVoid(true)} disabled={actionLoading} className="rounded-2xl h-11 border-2 border-rose-200 text-rose-600 font-black text-xs uppercase tracking-widest px-5"><Trash2 className="mr-2 h-4 w-4" /> Void Voucher</Button>}

                    <div className="relative group">
                        <Button variant="outline" disabled={actionLoading} className="rounded-2xl h-11 border-2 font-bold text-xs uppercase tracking-widest px-6"><Download className="mr-2 h-4 w-4" /> Export</Button>
                        <div className="pointer-events-none absolute right-0 top-full z-50 mt-2 w-40 rounded-xl border border-slate-700 bg-slate-950 p-1 opacity-0 shadow-2xl transition-opacity group-hover:pointer-events-auto group-hover:opacity-100">
                            <button type="button" onClick={onPdf} className="block w-full rounded-lg px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-slate-200 hover:bg-slate-800">PDF</button>
                            <button type="button" onClick={() => downloadExport("excel")} className="block w-full rounded-lg px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-slate-200 hover:bg-slate-800">Excel</button>
                            <button type="button" onClick={() => downloadExport("csv")} className="block w-full rounded-lg px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-slate-200 hover:bg-slate-800">CSV</button>
                        </div>
                    </div>
                    <Button variant="outline" onClick={() => window.print()} disabled={actionLoading} className="rounded-2xl h-11 border-2 font-bold text-xs uppercase tracking-widest px-6"><Printer className="mr-2 h-4 w-4" /> Print</Button>
                </div>
            </div>

            {error && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 flex items-start gap-3 text-rose-700">
                    <AlertCircle className="h-5 w-5 mt-0.5 shrink-0" />
                    <div className="text-sm font-medium">{error}</div>
                </div>
            )}

            <div className="grid gap-6 lg:grid-cols-3">
                {/* Main Content Area */}
                <div className="lg:col-span-2 space-y-6">
                    {/* Summary Card */}
                    <div className="rounded-[32px] border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                            <VoucherField label="Voucher Type" value={voucher.voucherType} isType toneClass={typeToneClasses[typeTone]} />
                            <VoucherField label="Voucher Date" value={voucherDate.primary} subLabel={voucherDate.secondary} />
                            <VoucherField label="Reference No." value={voucher.referenceNo || "—"} />
                            <VoucherField label="Party / Entity" value={voucher.lines?.find((line: any) => line.party?.name)?.party?.name || voucher.lines?.find((line: any) => line.partyName)?.partyName || voucher.party?.name || voucher.partyName || "General"} />
                        </div>

                        {voucher.memo && (
                            <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800">
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Memo / Remarks</span>
                                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-medium capitalize">
                                    {voucher.memo}
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Lines Table */}
                    <div className="rounded-[32px] border border-slate-200 bg-white overflow-hidden shadow-sm dark:border-slate-800 dark:bg-slate-950">
                        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/30 dark:bg-slate-900/30">
                            <h3 className="font-black text-slate-900 dark:text-white text-xs uppercase tracking-widest">Ledger Entries</h3>
                            <div className={cn(
                                "px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-tighter shadow-sm",
                                totals.balanced ? "bg-emerald-50 text-emerald-600 border border-emerald-100" : "bg-rose-50 text-rose-600 border border-rose-100"
                            )}>
                                {totals.balanced ? "Double Entry Balanced" : "Out of Balance"}
                            </div>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm text-left">
                                <thead>
                                    <tr className="border-b border-slate-100 dark:border-slate-800">
                                        <th className="w-[34%] px-6 py-4 font-bold text-slate-400 uppercase tracking-widest text-[10px]">Account / Party</th>
                                        <th className="w-[20%] px-6 py-4 font-bold text-slate-400 uppercase tracking-widest text-[10px] text-right">Debit ({currencySettings.currencySymbol})</th>
                                        <th className="w-[20%] px-6 py-4 font-bold text-slate-400 uppercase tracking-widest text-[10px] text-right">Credit ({currencySettings.currencySymbol})</th>
                                        <th className="w-[26%] px-6 py-4 text-right font-bold text-slate-400 uppercase tracking-widest text-[10px]">Note</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                                    {((voucher?.lines ?? preview?.lines) ?? []).map((l: any, idx: number) => {
                                        const usesPartyControl = l.account?.controlPurpose === "trade_receivable" || l.account?.controlPurpose === "trade_payable";
                                        const fallbackPartyName = usesPartyControl ? voucher?.party?.name || voucher?.partyName : undefined;
                                        const displayName = l.party?.name || l.partyName || fallbackPartyName || l.account?.name || l.accountName || l.accountId;
                                        const partyId = l.partyId || l.party?.id || (usesPartyControl ? voucher?.partyId || voucher?.party?.id : undefined);
                                        const accountId = l.accountId || l.account?.id;
                                        return (
                                        <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-900/20 transition-colors">
                                            <td className="px-6 py-5">
                                                <div className="flex flex-col">
                                                    <button type="button" onClick={() => { if (partyId) router.push(`/reports/ledger?partyId=${encodeURIComponent(partyId)}`); else if (accountId) router.push(`/reports/ledger?accountId=${encodeURIComponent(accountId)}`); }} className="text-left font-bold text-slate-800 dark:text-slate-100 hover:text-indigo-600 transition-colors">{displayName}</button>
                                                </div>
                                            </td>
                                            <td className="px-6 py-5 text-right tabular-nums">
                                                {lineDebitValue(l) > 0 && <span className="font-black text-emerald-500">{formatMoney(lineDebitValue(l), { currency: "", symbol: currencySettings.currencySymbol, format: currencySettings.numberFormat })}</span>}
                                            </td>
                                            <td className="px-6 py-5 text-right tabular-nums">
                                                {lineCreditValue(l) > 0 && <span className="font-black text-red-500">{formatMoney(lineCreditValue(l), { currency: "", symbol: currencySettings.currencySymbol, format: currencySettings.numberFormat })}</span>}
                                            </td>
                                            <td className="px-6 py-5 text-right"><p className="text-slate-600 dark:text-slate-400 max-w-[240px] truncate ml-auto">{l.note || l.shortNote || l.shortNarration || l.narration || l.description || voucher.memo || ""}</p></td>
                                        </tr>
                                        );
                                    })}
                                </tbody>
                                <tfoot className="bg-slate-50/50 dark:bg-slate-900/20 border-t border-slate-200 dark:border-slate-800">
                                    <tr>
                                        <td className="px-6 py-5 font-black text-xs uppercase tracking-widest text-slate-500">Totals</td>
                                        <td className="px-6 py-5 text-right font-black text-emerald-500 text-base underline underline-offset-4 decoration-emerald-200 tabular-nums whitespace-nowrap">
                                            <MoneyText value={totals.dr} />
                                        </td>
                                        <td className="px-6 py-5 text-right font-black text-red-500 text-base underline underline-offset-4 decoration-red-200 tabular-nums whitespace-nowrap">
                                            <MoneyText value={totals.cr} />
                                        </td>
                                        <td className="px-6 py-5" />
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>
                    {status === "draft" && <div className="flex justify-end"><Button onClick={() => setConfirmPost(true)} disabled={actionLoading} className={cn("rounded-2xl h-11 text-white font-black text-xs uppercase tracking-widest px-8 shadow-lg", postToneClasses[typeTone])}><CheckCircle2 className="mr-2 h-4 w-4" /> Post Voucher</Button></div>}
                </div>

                {/* Sidebar Space */}
                <div className="space-y-6">
                    {/* Attachments Card */}
                    <div className="rounded-[32px] border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="font-black text-slate-900 dark:text-white text-xs uppercase tracking-widest">Attachments</h3>
                            <span className="bg-slate-100 dark:bg-slate-800 text-[10px] font-black px-2 py-0.5 rounded-full text-slate-500">
                                {attachments.length}
                            </span>
                        </div>

                        <div className="space-y-3">
                            {attachments.length > 0 ? (
                                attachments.map((a) => {
                                    const attId = a.id ?? a.attachmentId;
                                    const name = a.name || a.filename || a.originalName || "Unnamed Attachment";
                                    return (
                                        <div key={attId} className="group p-3 rounded-2xl border border-slate-100 bg-slate-50/50 hover:bg-white hover:shadow-md transition-all dark:border-slate-800 dark:bg-slate-900/50">
                                            <div className="flex items-start gap-3">
                                                <div className="h-10 w-10 rounded-xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 flex items-center justify-center shrink-0">
                                                    <FileText className="h-5 w-5 text-indigo-500" />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">{name}</p>
                                                    <p className="text-[10px] text-slate-400 mt-0.5 uppercase tracking-tighter">ID: {attId.slice(0, 8)}...</p>
                                                </div>
                                            </div>
                                            <div className="mt-3 flex items-center gap-2">
                                                <Button
                                                    onClick={() => openAttachment(attId)}
                                                    variant="secondary"
                                                    className="h-8 flex-1 rounded-xl text-[10px] font-black uppercase tracking-widest gap-2 bg-white hover:bg-slate-50"
                                                >
                                                    <ExternalLink className="h-3 w-3" /> View
                                                </Button>
                                                <Button
                                                    onClick={() => removeAttachment(attId)}
                                                    variant="outline"
                                                    className="h-8 w-8 p-0 rounded-xl border-rose-100 hover:bg-rose-50 hover:border-rose-200 text-rose-500"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        </div>
                                    );
                                })
                            ) : (
                                <div className="py-8 flex flex-col items-center justify-center border-2 border-dashed border-slate-100 dark:border-slate-800 rounded-3xl">
                                    <Paperclip className="h-6 w-6 text-slate-200 mb-2" />
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-center px-4">No attachments linked to this voucher</p>
                                </div>
                            )}

                            <Button className="w-full mt-2 rounded-2xl h-10 border-2 border-dashed hover:border-indigo-500 hover:bg-indigo-50 hover:text-indigo-600 text-slate-400 text-[10px] font-black uppercase tracking-widest gap-2 bg-transparent transition-all">
                                <Plus className="h-4 w-4" /> Upload Document
                            </Button>
                        </div>
                    </div>

                    {/* Activity/Context Card */}
                    <div className="rounded-[32px] border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950">
                        <h3 className="font-black text-slate-900 dark:text-white text-xs uppercase tracking-widest mb-4">Internal Context</h3>
                        <div className="space-y-4">
                            <ContextItem
                                icon={Clock}
                                label="System Entry"
                                value={`${createdDate.primary} ${new Date(voucher.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}
                            />
                            <ContextItem
                                icon={User}
                                label="Author"
                                value={voucher.createdByUser?.name || "System Automated"}
                            />
                            <ContextItem
                                icon={ArrowRight}
                                label="Voucher ID"
                                value={id}
                                isMono
                            />
                        </div>
                    </div>
                </div>
            </div>

            <ConfirmDialog
                open={confirmPost}
                title="Post voucher?"
                description="Posting will finalize the voucher entries into your ledgers. This action cannot be undone without voiding."
                confirmText="Confirm & Post"
                onConfirm={onPost}
                onCancel={() => setConfirmPost(false)}
                loading={actionLoading}
            />

            <ConfirmDialog
                open={confirmVoid}
                title="Void this voucher?"
                description="Voiding will mark this transaction as invalid and reverse any ledger impact. Proceed with caution."
                confirmText="Void Transaction"
                variant="danger"
                onConfirm={onVoid}
                onCancel={() => setConfirmVoid(false)}
                loading={actionLoading}
            />
        </div>
    );
}

function VoucherField({ label, value, subLabel, isType = false, toneClass }: { label: string; value: string; subLabel?: string; isType?: boolean; toneClass?: string }) {
    return (
        <div className="space-y-1">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{label}</span>
            <div className="flex flex-col">
                {isType ? (
                    <span className={cn("font-black px-2 py-0.5 rounded-lg text-xs uppercase tracking-widest inline-block w-fit mt-1 border", toneClass || "text-indigo-600 bg-indigo-50 border-indigo-100")}>
                        {value.replace("_", " ")}
                    </span>
                ) : (
                    <span className="font-bold text-slate-800 dark:text-slate-100 text-sm leading-tight">{value}</span>
                )}
                {subLabel && <span className="text-[10px] text-slate-400 font-medium uppercase tracking-tighter mt-0.5">{subLabel}</span>}
            </div>
        </div>
    );
}

function ContextItem({ icon: Icon, label, value, isMono = false }: { icon: any, label: string, value: string, isMono?: boolean }) {
    return (
        <div className="flex items-start gap-3">
            <div className="h-8 w-8 rounded-lg bg-slate-50 dark:bg-slate-900 flex items-center justify-center shrink-0 border border-slate-100 dark:border-slate-800">
                <Icon className="h-4 w-4 text-slate-400" />
            </div>
            <div className="min-w-0">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{label}</p>
                <p className={cn(
                    "text-xs font-bold text-slate-700 dark:text-slate-300 truncate mt-0.5",
                    isMono && "font-mono"
                )}>{value}</p>
            </div>
        </div>
    );
}
