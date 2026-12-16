"use client";

import * as React from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import PageHeader from "@/components/app/page-header";
import StatusBadge, { DocStatus } from "@/components/app/status-badge";
import { MoneyText } from "@/components/app/money";
import ConfirmDialog from "@/components/app/confirm-dialog";
import { getInvoice, postInvoice, voidInvoice, deleteInvoiceDraft } from "@/lib/api/invoices";
import { openTransactionPrint } from "@/lib/api/pdf";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";
import RegisterBackButton from "@/components/app/register-back-button";
import TransactionDetailTabs, { type TransactionDetailTab } from "@/components/app/transaction-detail-tabs";
import { ArrowLeft, Printer, MoreVertical, Trash2, CheckCircle2, Receipt, UserRound, Calendar, FileText, Download } from "lucide-react";
import { Button } from "@lekhaly/ui";
import { cn } from "@/lib/utils";
import { SettlementAllocationPanel } from "@/components/app/settlement-allocation-panel";

export default function SalesReturnDetailPage() {
    const params = useParams();
    const navigate = useNavigate();
    const id = params?.id;
    const { dateFormat } = useDateFormat();

    const [loading, setLoading] = React.useState(true);
    const [actionLoading, setActionLoading] = React.useState(false);
    const [backHovered, setBackHovered] = React.useState(false);
    const [invoice, setInvoice] = React.useState<any>(null);
    const [error, setError] = React.useState<string | null>(null);

    const [confirmPost, setConfirmPost] = React.useState(false);
    const [confirmVoid, setConfirmVoid] = React.useState(false);
    const [activeTab, setActiveTab] = React.useState<TransactionDetailTab>("details");

    async function load() {
        if (!id) return;
        setLoading(true);
        setError(null);
        try {
            const res = await getInvoice(id);
            setInvoice(res);
        } catch (e: any) {
            setError(e?.message ?? "Failed to load sales return");
            setInvoice(null);
        } finally {
            setLoading(false);
        }
    }

    React.useEffect(() => { load(); }, [id]);

    const status: DocStatus = (invoice?.status ?? "draft") as DocStatus;
    const invoiceNumber = invoice?.invoiceNumber || invoice?.invoiceNo || invoice?.voucher?.voucherNumber || "Sales Return Draft";
    const customerName = invoice?.partyName || invoice?.party?.name || invoice?.customer?.name || invoice?.customerName || invoice?.voucher?.party?.name || "—";
    const invoiceDate = getDateDisplay({ ad: invoice?.date, bs: invoice?.dateBs, format: dateFormat });
    const originalInvoiceDate = getDateDisplay({ ad: invoice?.originalInvoice?.date || invoice?.dueDate, bs: invoice?.originalInvoice?.dateBs || invoice?.dueDateBs, format: dateFormat });
    const paymentMethodName = invoice?.paymentMethod?.name || invoice?.paymentMethod || "—";
    const salesReturnTypeName = invoice?.saleType?.name || invoice?.salesType || "—";
    const originalInvoiceReference = invoice?.originalInvoice?.invoiceNo || invoice?.referenceNo || "—";
    const taxableTotal = (invoice?.items ?? []).reduce((total: number, item: any) => {
        const isTaxable = Boolean(item.taxCodeId || item.taxBreakdown?.length || item.taxes?.length);
        return total + (isTaxable ? Number(item.amount ?? 0) : 0);
    }, 0);
    const nonTaxableTotal = (invoice?.items ?? []).reduce((total: number, item: any) => {
        const isTaxable = Boolean(item.taxCodeId || item.taxBreakdown?.length || item.taxes?.length);
        return total + (isTaxable ? 0 : Number(item.amount ?? 0));
    }, 0);
    const sundries = invoice?.sundries ?? [];
    const netSundryTotal = sundries.reduce((total: number, sundry: any) => {
        const amount = Math.abs(Number(sundry.amount ?? 0));
        return total + (sundry.type === "less" ? -amount : amount);
    }, 0);

    async function onPost() {
        if (!id) return;
        setActionLoading(true);
        try {
            await postInvoice(id);
            setConfirmPost(false);
            await load();
        } catch (e: any) {
            setError(e?.message ?? "Failed to post sales return");
        } finally {
            setActionLoading(false);
        }
    }

    async function onVoid() {
        if (!id || status !== "draft") return;
        setActionLoading(true);
        try {
            await voidInvoice(id);
            setConfirmVoid(false);
            await load();
        } catch (e: any) {
            setError(e?.message ?? "Failed to void sales return");
        } finally {
            setActionLoading(false);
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
                <div className="h-10 w-10 animate-spin rounded-full border-4 border-rose-600 border-t-transparent"></div>
                <p className="text-sm font-medium text-muted-foreground animate-pulse">Loading sales return details...</p>
            </div>
        </div>
    );

    if (!invoice) return (
        <div className="min-h-[400px] flex flex-col items-center justify-center space-y-4">
            <div className="text-xl font-semibold opacity-40">Sales return not found</div>
            <Button variant="outline" onClick={() => navigate("/sales-return")} className="rounded-full">
                <ArrowLeft className="mr-2 h-4 w-4" /> Go back
            </Button>
        </div>
    );

    return (
        <div className="space-y-6">
            <div className="rounded-[28px] border bg-gradient-to-br from-slate-50 via-white to-slate-50 p-6 shadow-xl shadow-slate-200/40 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 dark:shadow-black/20">
                <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between mb-8">
                    <div className="flex flex-col items-start gap-3">
                        <RegisterBackButton registerPath="/sales-return" registerLabel="Back to Sales Returns" onHoverChange={setBackHovered} />
                        <div className={cn("flex items-center gap-4 transition-transform duration-200", backHovered && "translate-y-12")}>
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-600 text-white shadow-lg shadow-rose-500/20">
                                <UserRound className="h-5 w-5" />
                            </div>
                            <div>
                                <div className="flex items-center gap-3">
                                    <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{customerName}</h1>
                                    <StatusBadge status={status} />
                                </div>
                                <p className="text-sm text-muted-foreground mt-1">Sales Return • {invoiceNumber} • Created on {new Date(invoice.createdAt).toLocaleDateString()}</p>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <Button variant="outline" onClick={onPdf} disabled={actionLoading} className="rounded-full border-slate-200 dark:border-slate-800">
                            <Printer className="mr-2 h-4 w-4" /> Print
                        </Button>
                        {status === "draft" && (
                            <>
                            <Button variant="outline" onClick={() => navigate(`/sales-return/create?id=${id}&edit=1`)}>Edit Draft</Button>
                            <Button variant="outline" onClick={async () => { if (window.confirm("Delete this draft?")) { await deleteInvoiceDraft(id!); navigate("/sales-return"); } }} className="text-red-600">Delete Draft</Button>
                            <Button onClick={() => setConfirmPost(true)} disabled={actionLoading} className="rounded-full bg-slate-900 text-white hover:bg-slate-800 px-6 shadow-lg shadow-slate-200 dark:shadow-none">
                                <CheckCircle2 className="mr-2 h-4 w-4" /> Post Return
                            </Button>
                            </>
                        )}
                        {status === "posted" && invoice?.voucherType !== "reversal" && <Button variant="outline" onClick={() => setConfirmVoid(true)} disabled={actionLoading} className="rounded-full border-red-300 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300"><Trash2 className="mr-2 h-4 w-4" /> Void Return</Button>}
                        <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full border border-transparent hover:border-slate-200 dark:hover:border-slate-800">
                            <MoreVertical className="h-5 w-5" />
                        </Button>
                    </div>
                </div>

                <TransactionDetailTabs active={activeTab} onChange={setActiveTab} detailsLabel="Return Details" ledgerLines={invoice?.voucher?.lines ?? []} createdAt={invoice?.createdAt} status={status} />
                {error ? <div className="mb-6 rounded-xl border border-red-600/30 bg-red-600/10 px-4 py-3 text-sm text-red-700">{error}</div> : null}

                {status === "posted" && invoice?.voucherId && invoice?.partyId && <SettlementAllocationPanel
                    partyId={invoice.partyId} targetVoucherId={invoice.voucherId} targetType="sales_return"
                    currency={invoice.documentCurrency || "NPR"} />}

                <div className="grid gap-6 lg:grid-cols-3">
                    <div className="lg:col-span-2 space-y-6">
                        <div className="rounded-3xl border bg-white/90 p-8 shadow-sm dark:bg-slate-900/80">
                            <div className="flex items-center justify-between mb-8 pb-6 border-b border-slate-50 dark:border-slate-800/50">
                                <div className="flex items-center gap-2 text-slate-400 font-bold uppercase tracking-wider text-xs">
                                    <Receipt className="h-4 w-4" /> Line Items
                                </div>
                                <div className="text-sm font-medium text-muted-foreground">{invoice?.items?.length || 0} items</div>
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
                                        {(invoice?.items ?? []).map((it: any, idx: number) => {
                                            const qty = Number(it.qty ?? 0);
                                            const rate = Number(it.rate ?? 0);
                                            const amt = Number(it.amount ?? qty * rate);
                                            return (
                                                <tr key={idx} className="group transition-colors">
                                                    <td className="py-5">
                                                        {it.itemId ? (
                                                            <Link to={`/items/view/${it.itemId}?tab=ledger`} className="font-bold text-foreground hover:text-primary hover:underline">
                                                                {it.itemName || it.name || it.itemId || "—"}
                                                            </Link>
                                                        ) : (
                                                            <div className="font-bold text-foreground">{it.itemName || it.name || "—"}</div>
                                                        )}
                                                        <div className="text-xs text-muted-foreground mt-1">{it.description || "Sales return recorded"}</div>
                                                        {[it.itemSnapshot?.productType ?? it.item?.productType, it.itemSnapshot?.size ?? it.item?.size, it.itemSnapshot?.model ?? it.item?.model, it.itemSnapshot?.brand ?? it.item?.brand, it.itemSnapshot?.hsCode ?? it.item?.hsCode].filter(Boolean).length > 0 && <div className="text-[10px] text-muted-foreground mt-1">{[it.itemSnapshot?.productType ?? it.item?.productType, it.itemSnapshot?.size ?? it.item?.size, it.itemSnapshot?.model ?? it.item?.model, it.itemSnapshot?.brand ?? it.item?.brand, it.itemSnapshot?.hsCode ?? it.item?.hsCode].filter(Boolean).join(" · ")}</div>}
                                                    </td>
                                                    <td className="py-5 text-right font-medium text-foreground">{qty}</td>
                                                    <td className="py-5 text-right font-medium text-foreground"><MoneyText value={rate} /></td>
                                                    <td className="py-5 text-right font-bold text-foreground"><MoneyText value={amt} /></td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            <div className="mt-8 border-t border-slate-100 pt-6 dark:border-slate-800/50">
                                    <div className="mb-4 flex items-center justify-between">
                                        <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Bill Sundries</div>
                                        <div className="text-xs font-medium text-muted-foreground">{sundries.length} entries</div>
                                    </div>
                                    {sundries.length ? (
                                        <div className="divide-y divide-slate-100 dark:divide-slate-800/50">
                                            {sundries.map((sundry: any) => (
                                            <div key={sundry.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                                                <div className="min-w-0">
                                                    <div className="truncate font-semibold text-foreground">{sundry.name}</div>
                                                    <div className="mt-0.5 text-xs text-muted-foreground">
                                                        {sundry.type === "less" ? "Less" : "Add"}
                                                        {sundry.rate != null ? ` · ${Number(sundry.rate)}%` : ""}
                                                    </div>
                                                </div>
                                                <div className="shrink-0 font-semibold text-foreground"><MoneyText value={Math.abs(Number(sundry.amount ?? 0))} /></div>
                                            </div>
                                            ))}
                                        </div>
                                    ) : <div className="text-sm text-muted-foreground">No bill sundries on this return.</div>}
                            </div>

                            <div className="mt-12 pt-8 border-t border-slate-50 dark:border-slate-800/50 flex flex-col items-end">
                                <div className="w-full sm:w-80 space-y-4">
                                    <div className="flex justify-between text-sm text-muted-foreground">
                                        <span>Subtotal</span>
                                        <span className="font-semibold text-foreground"><MoneyText value={Number(invoice?.subtotal || invoice?.total || 0)} /></span>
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
                                        <span className="font-semibold text-foreground"><MoneyText value={Number(invoice?.vatAmount ?? 0)} /></span>
                                    </div>
                                    {sundries.length > 0 && (
                                        <div className="flex justify-between text-sm text-muted-foreground">
                                            <span>Net Bill Sundries</span>
                                            <span className="font-semibold text-foreground"><MoneyText value={netSundryTotal} /></span>
                                        </div>
                                    )}
                                    <div className="h-px bg-slate-50 dark:bg-slate-800/50 my-2" />
                                    <div className="flex justify-between items-center py-2">
                                        <span className="text-base font-bold text-foreground">Grand Total</span>
                                        <span className="text-2xl font-black text-rose-600 dark:text-rose-400 font-heading"><MoneyText value={Number(invoice?.total || 0)} /></span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="space-y-6">
                        <div className="rounded-3xl border bg-white/90 p-8 shadow-sm dark:bg-slate-900/80">
                            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-6">Return Details</div>
                            <div className="space-y-6">
                                {invoice?.returnReason && <div>
                                    <div className="text-xs font-medium text-muted-foreground">Return reason</div>
                                    <p className="mt-1 text-sm">{invoice.returnReason}</p>
                                </div>}

                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400 shrink-0"><Calendar className="h-5 w-5" /></div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Return Date</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5">{invoiceDate.primary}</div>
                                        <div className="text-[10px] text-muted-foreground mt-0.5">{invoiceDate.secondary}</div>
                                    </div>
                                </div>

                                {(invoice?.originalInvoice?.date || invoice?.dueDate || invoice?.dueDateBs) && (
                                    <div className="flex items-start gap-4">
                                        <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-900/20 dark:text-rose-400 shrink-0"><Calendar className="h-5 w-5" /></div>
                                        <div>
                                            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Original Invoice Date</div>
                                            <div className="text-sm font-bold text-foreground mt-0.5">{originalInvoiceDate.primary}</div>
                                            <div className="text-[10px] text-muted-foreground mt-0.5">{originalInvoiceDate.secondary}</div>
                                        </div>
                                    </div>
                                )}

                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400 shrink-0"><FileText className="h-5 w-5" /></div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Sales Return Number</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5 break-all">{invoiceNumber}</div>
                                    </div>
                                </div>
                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400 shrink-0"><FileText className="h-5 w-5" /></div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Original Invoice Reference Number</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5 break-all">{originalInvoiceReference}</div>
                                    </div>
                                </div>
                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-900/20 dark:text-violet-400 shrink-0"><Receipt className="h-5 w-5" /></div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Sales Return Type</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5">{salesReturnTypeName}</div>
                                    </div>
                                </div>
                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-400 shrink-0"><Receipt className="h-5 w-5" /></div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Payment Method</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5">{paymentMethodName}</div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="rounded-3xl border bg-slate-50/50 p-6 dark:bg-slate-800/20">
                            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-4 px-2">
                                <FileText className="h-3 w-3" /> Memo / Remarks
                            </div>
                            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 text-sm text-muted-foreground border border-slate-100 dark:border-slate-800 leading-relaxed shadow-sm italic">
                                {invoice?.memo || "No memo provided for this sales return."}
                            </div>
                        </div>

                        {invoice?.termsText?.trim() ? (
                            <div className="rounded-3xl border bg-slate-50/50 p-6 dark:bg-slate-800/20">
                                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-4 px-2">
                                    <FileText className="h-3 w-3" /> Terms &amp; Conditions
                                </div>
                                <div className="whitespace-pre-wrap rounded-2xl border border-slate-100 bg-white p-4 text-sm leading-relaxed text-muted-foreground shadow-sm dark:border-slate-800 dark:bg-slate-900">
                                    {invoice.termsText}
                                </div>
                            </div>
                        ) : null}

                        <div className="rounded-3xl border bg-slate-50/50 p-6 dark:bg-slate-800/20">
                            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-4 px-2">
                                <FileText className="h-3 w-3" /> Additional Notes
                            </div>
                            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 text-sm text-muted-foreground border border-slate-100 dark:border-slate-800 leading-relaxed shadow-sm italic">
                                {invoice?.additionalNote || "No additional notes provided."}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <ConfirmDialog open={confirmPost} title="Post Sales Return?" description="Posting will finalize the sales return and update the accounting records." confirmText="Post Return" onConfirm={onPost} onCancel={() => setConfirmPost(false)} loading={actionLoading} />
            <ConfirmDialog open={confirmVoid} title="Void Sales Return?" description="Voiding this sales return will reverse the accounting entries." confirmText="Void Return" variant="danger" onConfirm={onVoid} onCancel={() => setConfirmVoid(false)} loading={actionLoading} />
        </div>
    );
}
