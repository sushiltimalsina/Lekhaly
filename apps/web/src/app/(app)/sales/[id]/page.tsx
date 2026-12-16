"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import PageHeader from "@/components/app/page-header";
import StatusBadge, { DocStatus } from "@/components/app/status-badge";
import { MoneyText } from "@/components/app/money";
import ConfirmDialog from "@/components/app/confirm-dialog";
import { deleteInvoiceDraft, getInvoice, listAllInvoices, postInvoice, voidInvoice } from "@/lib/api/invoices";
import { getDraftVoucherNumbers, useVoucherDraftPrefixes } from "@/lib/voucher-draft-numbering";
import { openTransactionPrint } from "@/lib/api/pdf";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay, getDateLabel } from "@/lib/dates/display";
import RegisterBackButton from "@/components/app/register-back-button";
import TransactionDetailTabs, { type TransactionDetailTab } from "@/components/app/transaction-detail-tabs";
import { ArrowLeft, Printer, MoreVertical, Trash2, CheckCircle2, Receipt, UserRound, Calendar, FileText, Download } from "lucide-react";
import { Button } from "@lekhaly/ui";
import { cn } from "@/lib/utils";
import { SettlementAllocationPanel } from "@/components/app/settlement-allocation-panel";

export default function SalesDetailPage() {
    const params = useParams<{ id: string }>();
    const router = useRouter();
    const id = params?.id;
    const { dateFormat } = useDateFormat();

    const [loading, setLoading] = React.useState(true);
    const [actionLoading, setActionLoading] = React.useState(false);
    const [backHovered, setBackHovered] = React.useState(false);
    const [invoice, setInvoice] = React.useState<any>(null);
    const [draftInvoices, setDraftInvoices] = React.useState<any[]>([]);
    const [error, setError] = React.useState<string | null>(null);
    const draftPrefixes = useVoucherDraftPrefixes();
    const draftNumbers = React.useMemo(
        () => getDraftVoucherNumbers(draftInvoices.map((draft) => ({ ...draft, voucherType: "sales_invoice" })), draftPrefixes),
        [draftInvoices, draftPrefixes]
    );

    const [confirmPost, setConfirmPost] = React.useState(false);
    const [confirmVoid, setConfirmVoid] = React.useState(false);
    const [activeTab, setActiveTab] = React.useState<TransactionDetailTab>("details");
    const [confirmDelete, setConfirmDelete] = React.useState(false);

    async function load() {
        if (!id) return;
        setLoading(true);
        setError(null);
        setDraftInvoices([]);
        try {
            const res = await getInvoice(id);
            setInvoice(res);
            if (String(res.status).trim().toLowerCase() === "draft") {
                try {
                    setDraftInvoices(await listAllInvoices({ type: "sales", status: "draft" }));
                } catch (draftError) {
                    setError(draftError instanceof Error ? `Unable to load draft numbering: ${draftError.message}` : "Unable to load draft numbering.");
                }
            }
        } catch (e: any) {
            setError(e?.message ?? "Failed to load invoice");
            setInvoice(null);
        } finally {
            setLoading(false);
        }
    }

    React.useEffect(() => {
        load();
    }, [id]);

    const status: DocStatus = (invoice?.status ?? "draft") as DocStatus;
    const invoiceNumber = String(invoice?.status).trim().toLowerCase() === "draft"
        ? draftNumbers.get(invoice?.id) || "Draft number unavailable"
        : invoice?.invoiceNumber || invoice?.invoiceNo || invoice?.voucher?.voucherNumber || "—";
    const customerName = invoice?.partyName || invoice?.party?.name || invoice?.customer?.name || invoice?.customerName || invoice?.voucher?.party?.name || "—";
    const invoiceDate = getDateDisplay({ ad: invoice?.date, bs: invoice?.dateBs, format: dateFormat });
    const dueDate = getDateDisplay({ ad: invoice?.dueDate, bs: invoice?.dueDateBs, format: dateFormat });
    const taxableTotal = (invoice?.items ?? []).reduce((total: number, item: any) => {
        const isTaxable = Boolean(item.taxCodeId || item.taxBreakdown?.length || item.taxes?.length);
        return total + (isTaxable ? Number(item.amount ?? 0) : 0);
    }, 0);
    const nonTaxableTotal = (invoice?.items ?? []).reduce((total: number, item: any) => {
        const isTaxable = Boolean(item.taxCodeId || item.taxBreakdown?.length || item.taxes?.length);
        return total + (isTaxable ? 0 : Number(item.amount ?? 0));
    }, 0);

    async function onPost() {
        if (!id) return;
        setActionLoading(true);
        try {
            await postInvoice(id);
            setConfirmPost(false);
            await load();
        } catch (e: any) {
            setError(e?.message ?? "Failed to post invoice");
        } finally {
            setActionLoading(false);
        }
    }

    async function onVoid() {
        if (!id || status !== "posted") return;
        setActionLoading(true);
        try {
            await voidInvoice(id);
            setConfirmVoid(false);
            await load();
        } catch (e: any) {
            setError(e?.message ?? "Failed to void invoice");
        } finally {
            setActionLoading(false);
        }
    }

    async function onDeleteDraft() {
        if (!id || status !== "draft") return;
        setActionLoading(true);
        try {
            await deleteInvoiceDraft(id);
            router.push("/sales");
        } catch (e: any) {
            setError(e?.message ?? "Failed to delete draft");
        } finally {
            setActionLoading(false);
            setConfirmDelete(false);
        }
    }

    async function onPdf() {
        if (!id) return;
        setActionLoading(true);
        setError(null);
        try {
            await openTransactionPrint("invoice", id);
        } catch (e: any) {
            setError(e?.message ?? "Failed to generate PDF");
        } finally {
            setActionLoading(false);
        }
    }

    if (loading) return (
        <div className="min-h-[400px] flex items-center justify-center">
            <div className="flex flex-col items-center gap-4">
                <div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-600 border-t-transparent"></div>
                <p className="text-sm font-medium text-muted-foreground animate-pulse">Loading invoice details...</p>
            </div>
        </div>
    );

    if (!invoice) return (
        <div className="min-h-[400px] flex flex-col items-center justify-center space-y-4">
            <div className="text-xl font-semibold opacity-40">Invoice not found</div>
            <Button variant="outline" onClick={() => router.push("/sales")} className="rounded-full">
                <ArrowLeft className="mr-2 h-4 w-4" /> Go back
            </Button>
        </div>
    );

    return (
        <div className="space-y-6">
            <div className="rounded-[28px] border bg-gradient-to-br from-slate-50 via-white to-slate-50 p-6 shadow-xl shadow-slate-200/40 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 dark:shadow-black/20">
                <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between mb-8">
                    <div className="flex flex-col items-start gap-3">
                        <RegisterBackButton registerPath="/sales" registerLabel="Back to Sales Register" onHoverChange={setBackHovered} />
                        <div className={cn("flex items-center gap-4 transition-transform duration-200", backHovered && "translate-y-12")}>
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-500/20">
                                <UserRound className="h-5 w-5" />
                            </div>
                            <div>
                            <div className="flex items-center gap-3">
                                <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                                    {customerName}
                                </h1>
                                <StatusBadge status={status} />
                            </div>
                            <p className="text-sm text-muted-foreground mt-1">
                                Sales Invoice • {invoiceNumber} • Created on {new Date(invoice.createdAt).toLocaleDateString()}
                            </p>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <Button variant="outline" onClick={onPdf} disabled={actionLoading} className="rounded-full border-slate-200 dark:border-slate-800">
                            <Printer className="mr-2 h-4 w-4" />
                            Print
                        </Button>
                        {status === "draft" && (
                            <Button
                                onClick={() => setConfirmPost(true)}
                                disabled={actionLoading}
                                className="rounded-full bg-slate-900 text-white hover:bg-slate-800 px-6 shadow-lg shadow-slate-200 dark:shadow-none"
                            >
                                <CheckCircle2 className="mr-2 h-4 w-4" />
                                Post Invoice
                            </Button>
                        )}
                        {status === "posted" && <Button variant="outline" onClick={() => setConfirmVoid(true)} disabled={actionLoading} className="rounded-full border-red-300 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300"><Trash2 className="mr-2 h-4 w-4" /> Void Invoice</Button>}
                        <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full border border-transparent hover:border-slate-200 dark:hover:border-slate-800">
                            <MoreVertical className="h-5 w-5" />
                        </Button>
                    </div>
                </div>

                <TransactionDetailTabs active={activeTab} onChange={setActiveTab} detailsLabel="Invoice Details" ledgerLines={invoice?.voucher?.lines ?? []} createdAt={invoice?.createdAt} status={status} />
                {error ? (
                    <div className="mb-6 rounded-xl border border-red-600/30 bg-red-600/10 px-4 py-3 text-sm text-red-700 animate-in fade-in slide-in-from-top-2">
                        {error}
                    </div>
                ) : null}

                {invoice?.status === "posted" && invoice?.voucherId && invoice?.partyId && <SettlementAllocationPanel
                    partyId={invoice.partyId} targetVoucherId={invoice.voucherId}
                    targetType={invoice.type === "sales_return" ? "sales_return" : "sales_invoice"}
                    currency={invoice.documentCurrency || "NPR"} />}

                <div className="grid gap-6 lg:grid-cols-3">
                    {/* Main Content */}
                    <div className="lg:col-span-2 space-y-6">
                        <div className="rounded-3xl border bg-white/90 p-8 shadow-sm dark:bg-slate-900/80">
                            <div className="flex items-center justify-between mb-8 pb-6 border-b border-slate-50 dark:border-slate-800/50">
                                <div className="flex items-center gap-2 text-slate-400 font-bold uppercase tracking-wider text-xs">
                                    <Receipt className="h-4 w-4" />
                                    Line Items
                                </div>
                                <div className="text-sm font-medium text-muted-foreground">
                                    {invoice?.items?.length || 0} items
                                </div>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="text-muted-foreground border-b border-slate-50 dark:border-slate-800/50">
                                            <th className="text-left pb-4 font-semibold uppercase text-[10px] tracking-wider">Item Details</th>
                                            <th className="text-right pb-4 font-semibold uppercase text-[10px] tracking-wider">Qty</th>
                                            <th className="text-right pb-4 font-semibold uppercase text-[10px] tracking-wider">Rate</th>
                                            <th className="text-right pb-4 font-semibold uppercase text-[10px] tracking-wider">Total</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                                        {invoice?.items?.map((it: any, idx: number) => {
                                            const qty = Number(it.qty ?? 0);
                                            const rate = Number(it.rate ?? 0);
                                            const amt = Number(it.amount ?? qty * rate);
                                            return (
                                                <tr key={idx} className="group transition-colors">
                                                    <td className="py-5">
                                                        {it.itemId ? (
                                                            <Link href={`/items/${it.itemId}?tab=ledger`} className="font-bold text-foreground hover:text-primary hover:underline">
                                                                {it.itemName || it.name || it.itemId || "—"}
                                                            </Link>
                                                        ) : (
                                                            <div className="font-bold text-foreground">{it.itemName || it.name || it.itemId || "—"}</div>
                                                        )}
                                                        <div className="text-xs text-muted-foreground mt-1">{it.description || "Product/Service"}</div>
                                                        {[it.itemSnapshot?.productType ?? it.item?.productType, it.itemSnapshot?.size ?? it.item?.size, it.itemSnapshot?.model ?? it.item?.model, it.itemSnapshot?.brand ?? it.item?.brand, it.itemSnapshot?.hsCode ?? it.item?.hsCode].filter(Boolean).length > 0 && <div className="text-[10px] text-muted-foreground mt-1">{[it.itemSnapshot?.productType ?? it.item?.productType, it.itemSnapshot?.size ?? it.item?.size, it.itemSnapshot?.model ?? it.item?.model, it.itemSnapshot?.brand ?? it.item?.brand, it.itemSnapshot?.hsCode ?? it.item?.hsCode].filter(Boolean).join(" · ")}</div>}
                                                    </td>
                                                    <td className="py-5 text-right font-medium text-foreground">{qty}</td>
                                                    <td className="py-5 text-right font-medium text-foreground">
                                                        <MoneyText value={rate} />
                                                    </td>
                                                    <td className="py-5 text-right font-bold text-foreground">
                                                        <MoneyText value={amt} />
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                        {/* Total Row */}
                                        {invoice?.items?.length > 0 && (
                                            <tr className="border-t-2 border-slate-100 dark:border-slate-800/80 font-bold bg-slate-50/30 dark:bg-slate-800/10">
                                                <td className="py-4 text-left uppercase text-[10px] tracking-wider text-muted-foreground">Total</td>
                                                <td className="py-4 text-right">
                                                    {invoice.items.reduce((s: number, i: any) => s + Number(i.qty || 0), 0)}
                                                </td>
                                                <td className="py-4 text-right" />
                                                <td className="py-4 text-right">
                                                    <MoneyText value={invoice.items.reduce((s: number, i: any) => s + Number(i.amount ?? (Number(i.qty || 0) * Number(i.rate || 0))), 0)} />
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            {invoice?.sundries?.length > 0 && (
                                <div className="mt-8 border-t border-slate-100 pt-6 dark:border-slate-800/50">
                                    <div className="mb-4 flex items-center justify-between">
                                        <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Bill Sundries</div>
                                        <div className="text-xs font-medium text-muted-foreground">{invoice.sundries.length} entries</div>
                                    </div>
                                    <div className="divide-y divide-slate-100 dark:divide-slate-800/50">
                                        {invoice.sundries.map((sundry: any) => (
                                            <div key={sundry.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                                                <div className="min-w-0">
                                                    <div className="truncate font-semibold text-foreground">{sundry.name}</div>
                                                    <div className="mt-0.5 text-xs text-muted-foreground">
                                                        {sundry.type === "less" ? "Less" : "Add"}
                                                        {sundry.rate != null ? ` · ${Number(sundry.rate)}%` : ""}
                                                    </div>
                                                </div>
                                                <div className="shrink-0 font-semibold text-foreground">
                                                    <MoneyText value={Math.abs(Number(sundry.amount ?? 0))} />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="mt-12 pt-8 border-t border-slate-50 dark:border-slate-800/50 flex flex-col items-end">
                                <div className="w-full sm:w-80 space-y-4">
                                    <div className="flex justify-between text-sm text-muted-foreground">
                                        <span>Subtotal</span>
                                        <span className="font-semibold text-foreground"><MoneyText value={Number(invoice.subtotal || 0)} /></span>
                                    </div>
                                    <div className="flex justify-between text-sm text-muted-foreground">
                                        <span>Taxable Total</span>
                                        <span className="font-semibold text-foreground"><MoneyText value={taxableTotal} /></span>
                                    </div>
                                    <div className="flex justify-between text-sm text-muted-foreground">
                                        <span>Non-taxable Total</span>
                                        <span className="font-semibold text-foreground"><MoneyText value={nonTaxableTotal} /></span>
                                    </div>
                                    <div className="flex justify-between text-sm text-muted-foreground">
                                        <span>VAT Amount</span>
                                        <span className="font-semibold text-foreground"><MoneyText value={Number(invoice.vatAmount || 0)} /></span>
                                    </div>
                                    <div className="h-px bg-slate-50 dark:bg-slate-800/50 my-2" />
                                    <div className="flex justify-between items-center py-2">
                                        <span className="text-base font-bold text-foreground">Grand Total</span>
                                        <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-heading">
                                            <MoneyText value={Number(invoice.total || 0)} />
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Sidebar */}
                    <div className="space-y-6">
                        <div className="rounded-3xl border bg-white/90 p-8 shadow-sm dark:bg-slate-900/80">
                            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-6">Customer & Schedule</div>
                            <div className="space-y-6">
                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400 shrink-0">
                                        <Calendar className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Invoice Date</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5">{invoiceDate.primary}</div>
                                        <div className="text-[10px] text-muted-foreground mt-0.5">{invoiceDate.secondary}</div>
                                    </div>
                                </div>

                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-900/20 dark:text-rose-400 shrink-0">
                                        <Calendar className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Due Date</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5">{dueDate.primary}</div>
                                        <div className="text-[10px] text-muted-foreground mt-0.5">{dueDate.secondary}</div>
                                    </div>
                                </div>

                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400 shrink-0">
                                        <FileText className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Invoice Number</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5 break-all">{invoiceNumber}</div>
                                    </div>
                                </div>

                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400 shrink-0">
                                        <FileText className="h-5 w-5" />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Reference Number</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5 break-all">{invoice?.referenceNo || "—"}</div>
                                    </div>
                                </div>

                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-900/20 dark:text-violet-400 shrink-0">
                                        <Receipt className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Sales Type</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5">{invoice?.saleType?.name || invoice?.saleTypeName || "—"}</div>
                                    </div>
                                </div>

                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-400 shrink-0">
                                        <Receipt className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Payment Method</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5">{invoice?.paymentMethod?.name || invoice?.paymentMethodName || "—"}</div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="rounded-3xl border bg-slate-50/50 p-6 dark:bg-slate-800/20">
                            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-4 px-2">
                                <FileText className="h-3 w-3" />
                                Notes
                            </div>
                            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 text-sm text-muted-foreground border border-slate-100 dark:border-slate-800 leading-relaxed shadow-sm italic text-center">
                                {invoice?.notes || "No additional notes provided."}
                            </div>
                        </div>

                        {status === "draft" && (
                            <Button
                                variant="outline"
                                onClick={() => setConfirmDelete(true)}
                                className="w-full rounded-2xl h-12 border-red-100/50 text-red-600 hover:bg-red-50 hover:border-red-200 transition-all font-semibold dark:border-red-900/20 dark:hover:bg-red-900/10"
                            >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete Draft
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            <ConfirmDialog
                open={confirmPost}
                title="Post Invoice?"
                description="Posting will finalize the invoice and update your customer ledger. This action is irreversible."
                confirmText="Post Invoice"
                onConfirm={onPost}
                onCancel={() => setConfirmPost(false)}
                loading={actionLoading}
            />

            {status === "draft" && (
                <ConfirmDialog
                    open={confirmDelete}
                    title="Delete Draft?"
                    description="This permanently deletes the draft invoice. Posted invoices cannot be deleted."
                    confirmText="Delete Draft"
                    variant="danger"
                    onConfirm={onDeleteDraft}
                    onCancel={() => setConfirmDelete(false)}
                    loading={actionLoading}
                />
            )}
            {status === "posted" && (
                <ConfirmDialog
                    open={confirmVoid}
                    title="Void Invoice?"
                    description="Voiding creates a numbered reversal for the invoice accounting and inventory impact, then marks the invoice void."
                    confirmText="Void Invoice"
                    variant="danger"
                    onConfirm={onVoid}
                    onCancel={() => setConfirmVoid(false)}
                    loading={actionLoading}
                />
            )}
        </div>
    );
}
