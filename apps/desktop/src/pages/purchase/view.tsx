"use client";

import { openTransactionPrint } from "@/lib/api/pdf";
import * as React from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import PageHeader from "@/components/app/page-header";
import StatusBadge, { DocStatus } from "@/components/app/status-badge";
import { MoneyText } from "@/components/app/money";
import ConfirmDialog from "@/components/app/confirm-dialog";
import {
    getVoucher,
    postVoucher,
    voidVoucher,
    deleteVoucherDraft,
    listVoucherAttachments,
} from "@/lib/api/vouchers";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay, getDateLabel } from "@/lib/dates/display";
import RegisterBackButton from "@/components/app/register-back-button";
import TransactionDetailTabs, { type TransactionDetailTab } from "@/components/app/transaction-detail-tabs";
import { ArrowLeft, Printer, MoreVertical, Trash2, CheckCircle2, Receipt, Store, Calendar, FileText, Building, Building2 } from "lucide-react";
import { Button } from "@lekhaly/ui";
import { cn } from "@/lib/utils";
import { SettlementAllocationPanel } from "@/components/app/settlement-allocation-panel";

export default function PurchaseDetailPage() {
    const params = useParams();
    const navigate = useNavigate();
    const id = params?.id;
    const { dateFormat } = useDateFormat();

    const [loading, setLoading] = React.useState(true);
    const [actionLoading, setActionLoading] = React.useState(false);
    const [backHovered, setBackHovered] = React.useState(false);
    const [voucher, setVoucher] = React.useState<any>(null);
    const [attachments, setAttachments] = React.useState<any[]>([]);
    const [error, setError] = React.useState<string | null>(null);

    const [confirmPost, setConfirmPost] = React.useState(false);
    const [confirmVoid, setConfirmVoid] = React.useState(false);
    const [activeTab, setActiveTab] = React.useState<TransactionDetailTab>("details");

    async function load() {
        if (!id) return;
        setLoading(true);
        setError(null);
        try {
            const v = await getVoucher(id);
            setVoucher(v);

            try {
                const a = await listVoucherAttachments(id);
                const list = Array.isArray(a) ? a : a?.items ?? a?.data ?? [];
                setAttachments(list);
            } catch {
                setAttachments([]);
            }
        } catch (e: any) {
            setError(e?.message ?? "Failed to load purchase");
            setVoucher(null);
        } finally {
            setLoading(false);
        }
    }

    React.useEffect(() => {
        load();
    }, [id]);

    const status: DocStatus = (voucher?.status ?? "draft") as DocStatus;
    const vendorName = voucher?.party?.name || "—";
    const voucherDate = getDateDisplay({ ad: voucher?.voucherDate, bs: voucher?.voucherDateBs, format: dateFormat });
    const vendorInvoiceDate = voucher?.vendorInvoiceDate
        ? getDateDisplay({ ad: voucher.vendorInvoiceDate, bs: voucher.vendorInvoiceDateBs, format: dateFormat })
        : null;
    const purchaseItemLines = (voucher?.lines ?? []).filter((line: any) => Number(line.debit) > 0 && line.itemId);
    const sundries = voucher?.sundries ?? [];
    const invoiceNumber = voucher?.voucherNumber || "Purchase Draft";

    const totals = React.useMemo(() => {
        const lines: any[] = voucher?.lines ?? [];
        let dr = 0;
        for (const l of lines) {
            dr += Number(l.debit ?? 0);
        }
        return dr;
    }, [voucher]);

    async function printDocument() {
        if (!id) return;
        setError(null);
        try {
            await openTransactionPrint("voucher", id);
        } catch (error) {
            setError(error instanceof Error ? error.message : "Failed to open print preview");
        }
    }

    async function onPost() {
        if (!id) return;
        setActionLoading(true);
        try {
            await postVoucher(id);
            setConfirmPost(false);
            await load();
        } catch (e: any) {
            setError(e?.message ?? "Failed to post purchase");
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
            setError(e?.message ?? "Failed to void purchase");
        } finally {
            setActionLoading(false);
        }
    }

    if (loading) return (
        <div className="min-h-[400px] flex items-center justify-center">
            <div className="flex flex-col items-center gap-4">
                <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent"></div>
                <p className="text-sm font-medium text-muted-foreground animate-pulse">Loading purchase details...</p>
            </div>
        </div>
    );

    if (!voucher) return (
        <div className="min-h-[400px] flex flex-col items-center justify-center space-y-4">
            <div className="text-xl font-semibold opacity-40">Purchase not found</div>
            <Button variant="outline" onClick={() => navigate("/purchase")} className="rounded-full">
                <ArrowLeft className="mr-2 h-4 w-4" /> Go back
            </Button>
        </div>
    );

    return (
        <div className="space-y-6">
            <div className="rounded-[28px] border bg-gradient-to-br from-slate-50 via-white to-slate-50 p-6 shadow-xl shadow-slate-200/40 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 dark:shadow-black/20">
                <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between mb-8">
                    <div className="flex flex-col items-start gap-3">
                        <RegisterBackButton
                            registerPath="/purchase"
                            registerLabel="Back to Purchase Register"
                            onHoverChange={setBackHovered}
                        />
                        <div className={cn("flex items-center gap-4 transition-transform duration-200", backHovered && "translate-y-14")}>
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-500/20">
                                <Building2 className="h-5 w-5" />
                            </div>
                            <div>
                                <div className="flex items-center gap-3">
                                    <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                                        {vendorName}
                                    </h1>
                                    <StatusBadge status={status} />
                                </div>
                                <p className="text-sm text-muted-foreground mt-1">
                                    Purchase Invoice • {voucher?.voucherNumber || "Purchase Draft"} • Created on {new Date(voucher.createdAt).toLocaleDateString()}
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <Button variant="outline" className="rounded-full border-slate-200 dark:border-slate-800" onClick={printDocument}>
                            <Printer className="mr-2 h-4 w-4" />
                            Print
                        </Button>
                        {status === "draft" && (
                            <>
                            <Button variant="outline" onClick={() => navigate(`/purchase/create?id=${id}&edit=1`)}>Edit Draft</Button>
                            <Button variant="outline" onClick={async () => { if (window.confirm("Delete this draft?")) { await deleteVoucherDraft(id!); navigate("/purchase"); } }} className="text-red-600">Delete Draft</Button>
                            <Button
                                onClick={() => setConfirmPost(true)}
                                className="rounded-full bg-slate-900 text-white hover:bg-slate-800 px-6 shadow-lg shadow-slate-200 dark:shadow-none"
                            >
                                <CheckCircle2 className="mr-2 h-4 w-4" />
                                Post Purchase
                            </Button>
                            </>
                        )}
                        {status === "posted" && voucher?.voucherType !== "reversal" && <Button variant="outline" onClick={() => setConfirmVoid(true)} disabled={actionLoading} className="rounded-full border-red-300 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300"><Trash2 className="mr-2 h-4 w-4" /> Void Invoice</Button>}
                        <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full border border-transparent hover:border-slate-200 dark:hover:border-slate-800">
                            <MoreVertical className="h-5 w-5" />
                        </Button>
                    </div>
                </div>

                <TransactionDetailTabs active={activeTab} onChange={setActiveTab} detailsLabel="Invoice Details" ledgerLines={voucher?.lines ?? []} createdAt={voucher?.createdAt} status={status} />
                {error ? (
                    <div className="mb-6 rounded-xl border border-red-600/30 bg-red-600/10 px-4 py-3 text-sm text-red-700 animate-in fade-in slide-in-from-top-2">
                        {error}
                    </div>
                ) : null}

                {status === "posted" && voucher?.voucherType === "purchase" && voucher?.partyId && <SettlementAllocationPanel
                    partyId={voucher.partyId} targetVoucherId={voucher.id} targetType="purchase"
                    currency={voucher.documentCurrency || "NPR"} />}

                <div className="grid gap-6 lg:grid-cols-3">
                    {/* Main Content */}
                    <div className="lg:col-span-2 space-y-6">
                        <div className="rounded-3xl border bg-white/90 p-8 shadow-sm dark:bg-slate-900/80">
                            <div className="flex items-center justify-between mb-8 pb-6 border-b border-slate-50 dark:border-slate-800/50">
                                <div className="flex items-center gap-2 text-slate-400 font-bold uppercase tracking-wider text-xs">
                                    <Receipt className="h-4 w-4" />
                                    Inventory Items
                                </div>
                                <div className="text-sm font-medium text-muted-foreground">
                                    {purchaseItemLines.length} items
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
                                        {purchaseItemLines.map((l: any, idx: number) => {
                                            const qty = Number(l.qty || 0);
                                            const debit = Number(l.debit || 0);
                                            const rate = qty > 0 ? debit / qty : debit;
                                            return (
                                                <tr key={idx} className="group transition-colors">
                                                    <td className="py-5">
                                                        {l.itemId ? (
                                                            <Link to={`/items/view/${l.itemId}?tab=ledger`} className="font-bold text-foreground hover:text-primary hover:underline">
                                                                {l.itemName || l.accountName || "Inventory Item"}
                                                            </Link>
                                                        ) : (
                                                            <div className="font-bold text-foreground">{l.accountName || "Inventory Item"}</div>
                                                        )}
                                                        <div className="text-xs text-muted-foreground mt-1">{l.description || "Purchase recorded"}</div>
                                                        {[l.itemSnapshot?.productType ?? l.item?.productType, l.itemSnapshot?.size ?? l.item?.size, l.itemSnapshot?.model ?? l.item?.model, l.itemSnapshot?.brand ?? l.item?.brand, l.itemSnapshot?.hsCode ?? l.item?.hsCode].filter(Boolean).length > 0 && <div className="text-[10px] text-muted-foreground mt-1">{[l.itemSnapshot?.productType ?? l.item?.productType, l.itemSnapshot?.size ?? l.item?.size, l.itemSnapshot?.model ?? l.item?.model, l.itemSnapshot?.brand ?? l.item?.brand, l.itemSnapshot?.hsCode ?? l.item?.hsCode].filter(Boolean).join(" · ")}</div>}
                                                    </td>
                                                    <td className="py-5 text-right font-medium text-foreground">{qty || 1}</td>
                                                    <td className="py-5 text-right font-medium text-foreground">
                                                        <MoneyText value={rate} />
                                                    </td>
                                                    <td className="py-5 text-right font-bold text-foreground">
                                                        <MoneyText value={debit} />
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                        {/* Total Row */}
                                        {purchaseItemLines.length > 0 && (
                                            <tr className="border-t-2 border-slate-100 dark:border-slate-800/80 font-bold bg-slate-50/30 dark:bg-slate-800/10">
                                                <td className="py-4 text-left uppercase text-[10px] tracking-wider text-muted-foreground">Total</td>
                                                <td className="py-4 text-right">
                                                    {purchaseItemLines.reduce((s: number, i: any) => s + Number(i.qty || 1), 0)}
                                                </td>
                                                <td className="py-4 text-right" />
                                                <td className="py-4 text-right">
                                                    <MoneyText value={purchaseItemLines.reduce((s: number, i: any) => s + Number(i.debit || 0), 0)} />
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            {sundries.length > 0 && (
                                <div className="mt-8 border-t border-slate-100 pt-6 dark:border-slate-800/50">
                                    <div className="mb-4 flex items-center justify-between">
                                        <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Bill Sundries</div>
                                        <div className="text-xs font-medium text-muted-foreground">{sundries.length} entries</div>
                                    </div>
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
                                        <span className="font-semibold text-foreground"><MoneyText value={totals} /></span>
                                    </div>
                                    <div className="flex justify-between text-sm text-muted-foreground">
                                        <span>Tax (0%)</span>
                                        <span className="font-semibold text-foreground"><MoneyText value={0} /></span>
                                    </div>
                                    <div className="h-px bg-slate-50 dark:bg-slate-800/50 my-2" />
                                    <div className="flex justify-between items-center py-2">
                                        <span className="text-base font-bold text-foreground">Grand Total</span>
                                        <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400 font-heading">
                                            <MoneyText value={totals} />
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Sidebar */}
                    <div className="space-y-6">
                        <div className="rounded-3xl border bg-white/90 p-8 shadow-sm dark:bg-slate-900/80">
                            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-6">Purchase Invoice Details</div>
                            <div className="space-y-6">
                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400 shrink-0">
                                        <Calendar className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Purchase Date</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5">{voucherDate.primary}</div>
                                        <div className="text-[10px] text-muted-foreground mt-0.5">{voucherDate.secondary}</div>
                                    </div>
                                </div>

                                {vendorInvoiceDate && (
                                    <div className="flex items-start gap-4">
                                        <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-900/20 dark:text-rose-400 shrink-0">
                                            <Calendar className="h-5 w-5" />
                                        </div>
                                        <div>
                                            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Vendor Invoice Date</div>
                                            <div className="text-sm font-bold text-foreground mt-0.5">{vendorInvoiceDate.primary}</div>
                                            <div className="text-[10px] text-muted-foreground mt-0.5">{vendorInvoiceDate.secondary}</div>
                                        </div>
                                    </div>
                                )}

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
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Vendor Invoice Number</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5 break-all">{voucher?.vendorInvoiceNo || "—"}</div>
                                    </div>
                                </div>

                                {(voucher?.customsDeclarationNo || voucher?.customsDeclarationDate) && <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400 shrink-0"><FileText className="h-5 w-5" /></div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Customs Declaration</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5 break-all">{voucher.customsDeclarationNo || "Reference not provided"}</div>
                                        {voucher.customsDeclarationDate && <div className="text-xs text-muted-foreground">{new Date(voucher.customsDeclarationDate).toLocaleDateString()}</div>}
                                    </div>
                                </div>}

                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-400 shrink-0">
                                        <Receipt className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Purchase Type</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5">{voucher?.purchaseType || "—"}</div>
                                    </div>
                                </div>

                                <div className="flex items-start gap-4">
                                    <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400 shrink-0">
                                        <Receipt className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-tight">Payment Method</div>
                                        <div className="text-sm font-bold text-foreground mt-0.5">{voucher?.paymentMethod || "—"}</div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="rounded-3xl border bg-slate-50/50 p-6 dark:bg-slate-800/20">
                            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-4 px-2">
                                <FileText className="h-3 w-3" />
                                Memo / Remarks
                            </div>
                            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 text-sm text-muted-foreground border border-slate-100 dark:border-slate-800 leading-relaxed shadow-sm italic">
                                {voucher?.memo || "No memo provided for this purchase."}
                            </div>
                        </div>
                        {voucher?.termsText && (
                            <div className="rounded-3xl border bg-slate-50/50 p-6 dark:bg-slate-800/20">
                                <h3 className="mb-3 text-sm font-semibold">Terms &amp; Conditions</h3>
                                <p className="whitespace-pre-wrap text-sm text-muted-foreground">{voucher.termsText}</p>
                            </div>
                        )}


                        <div className="rounded-3xl border bg-slate-50/50 p-6 dark:bg-slate-800/20">
                            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-4 px-2">
                                <FileText className="h-3 w-3" />
                                Additional Notes
                            </div>
                            <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 text-sm text-muted-foreground border border-slate-100 dark:border-slate-800 leading-relaxed shadow-sm italic">
                                {voucher?.additionalNote || "No additional notes provided."}
                            </div>
                        </div>

                    </div>
                </div>
            </div>

            <ConfirmDialog
                open={confirmPost}
                title="Post Purchase?"
                description="Posting will finalize the purchase, update your ledgers and stock levels. This action generates accounting entries."
                confirmText="Post Purchase"
                onConfirm={onPost}
                onCancel={() => setConfirmPost(false)}
                loading={actionLoading}
            />

            <ConfirmDialog
                open={confirmVoid}
                title="Void Purchase?"
                description="Voiding will revert the accounting entries. This action is irreversible."
                confirmText="Void Purchase"
                variant="danger"
                onConfirm={onVoid}
                onCancel={() => setConfirmVoid(false)}
                loading={actionLoading}
            />
        </div>
    );
}


