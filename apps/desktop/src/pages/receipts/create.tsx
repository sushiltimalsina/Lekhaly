"use client";

import { validateBalancedVoucherDraft } from "@lekhaly/core";
import * as React from "react";
import { getCompany } from "@/lib/api/auth";
import PageHeader from "@/components/app/page-header";
import DualDateInput from "@/components/app/dual-date-input";
import { Input, NEPALI_RUPEE_SYMBOL, ReceiptVoucherIcon } from "@lekhaly/ui";
import { Button } from "@lekhaly/ui";
import { FormattedAmountInput, LedgerBalanceText as SharedLedgerBalanceText, MoneyText as SharedMoneyText } from "@/components/app/money";
import { cn } from "@/lib/utils";
import { navigateWithUnsavedChangesGuard, useRegisterSaveDraftBeforeLeave } from "@/components/app/unsaved-changes";
import { createVoucherDraft, updateVoucherDraft, postVoucher, listVouchers, getVoucher, listOpenVoucherBalances, allocateVoucherBalance, type VoucherRecord, type VoucherType } from "@/lib/api/vouchers";
import { isOfflineQueuedResponse } from "@/lib/api/client";
import { listAccounts, type AccountRecord } from "@/lib/api/accounts";
import { listParties, type PartyRecord } from "@/lib/api/parties";
import { listWithholdingTaxRules, type WithholdingTaxRule } from "@/lib/api/taxes";
import {
    Plus,
    Trash2,
    Save,
    Check,
    AlertCircle,
    History,
    FileText,
    ArrowLeft,
    ArrowRightCircle,
    X,
    Clock,
    Info,
    User,
    Book,
    Wallet,
} from "lucide-react";
import SearchableSelect from "@/components/app/searchable-select";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Send } from "lucide-react";
import { useNextVoucherNumber } from "@/hooks/use-next-voucher-number";

type ReceiptLine = {
    id: string;
    type: "dr" | "cr";
    accountId: string;
    partyId: string;
    description: string;
    amount: string;
};

type LedgerOption = {
    id: string;
    name: string;
    type: "account" | "party";
    category?: string;
    balance?: number;
};

type OpenVoucherBalance = {
    id: string;
    voucherNumber: string | null;
    voucherType: VoucherType;
    voucherDate: string;
    accountId: string;
    balanceSide: "debit" | "credit";
    balanceAmount: string;
    remainingAmount: string;
    documentCurrency: string;
};


function ReceiptsBackButton({ navigate }: { navigate: ReturnType<typeof useNavigate> }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleBack = () => {
    navigateWithUnsavedChangesGuard(() => {
      if (typeof window !== "undefined" && window.history.length > 1) navigate(-1);
      else navigate("/receipts");
    });
  };

  return (
    <div
      ref={ref}
      className={cn("relative inline-flex self-start transition-[margin] duration-200 ease-out", open ? "mb-14" : "mb-0")}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={handleBack}
        className="inline-flex h-9 items-center gap-2 rounded-full border border-slate-200 bg-white pl-3.5 pr-4 text-xs font-bold text-slate-800 shadow-sm transition-all hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-slate-200 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-400"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back
      </button>

      <div
        className={cn(
          "absolute left-0 top-full z-50 pt-1.5 min-w-[210px] transition-all duration-150 ease-out",
          open ? "pointer-events-auto translate-y-0 opacity-100 scale-100" : "pointer-events-none -translate-y-1 opacity-0 scale-95"
        )}
      >
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-1 shadow-2xl shadow-slate-900/10 dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => { setOpen(false); navigateWithUnsavedChangesGuard(() => navigate("/receipts")); }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-xs font-bold text-slate-700 transition-colors hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-200 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-400"
          >
            <Wallet className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>Back to Receipts</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ReceiptCreatePage() {
    const { preview: nextReceiptPreview } = useNextVoucherNumber("receipt");
  
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const editId = searchParams.get("id");
    const prefillPartyId = searchParams.get("partyId");
    const MoneyText = (props: React.ComponentProps<typeof SharedMoneyText>) => (
        <SharedMoneyText {...props} symbol={prefillPartyId ? NEPALI_RUPEE_SYMBOL : props.symbol} />
    );
    const LedgerBalanceText = (props: React.ComponentProps<typeof SharedLedgerBalanceText>) => (
        <SharedLedgerBalanceText {...props} symbol={prefillPartyId ? NEPALI_RUPEE_SYMBOL : props.symbol} />
    );
    const prefillAmount = searchParams.get("amount") || "";
    const prefillInvoiceId = searchParams.get("invoiceId");
    const prefillAccountId = searchParams.get("accountId") || "";
    const prefillOpeningDetailId = searchParams.get("openingDetailId");
    const prefillApplied = React.useRef(false);
    const invoicePrefillApplied = React.useRef(false);
    const [loading, setLoading] = React.useState(false);
    const [sending, setSending] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    const [success, setSuccess] = React.useState<string | null>(null);

    const [accounts, setAccounts] = React.useState<AccountRecord[]>([]);
    const [parties, setParties] = React.useState<PartyRecord[]>([]);
    const [recentVouchers, setRecentVouchers] = React.useState<VoucherRecord[]>([]);
    const [withholdingRules, setWithholdingRules] = React.useState<WithholdingTaxRule[]>([]);
    const [tdsEnabled, setTdsEnabled] = React.useState(false);
    const [receiptTdsConfirmedSignature, setReceiptTdsConfirmedSignature] = React.useState("");
    const [receiptTdsCertificateReference, setReceiptTdsCertificateReference] = React.useState("");
    const [showHistory, setShowHistory] = React.useState(false);
    const [receiptMethod, setReceiptMethod] = React.useState<"manual" | "settlement">("manual");
    const [selectedPartyId, setSelectedPartyId] = React.useState("");
    const [receiveAccountId, setReceiveAccountId] = React.useState("");
    const [openDocuments, setOpenDocuments] = React.useState<OpenVoucherBalance[]>([]);
    const [openDocumentsLoading, setOpenDocumentsLoading] = React.useState(false);
    const [selectedInvoiceId, setSelectedInvoiceId] = React.useState("");
    const [selectedOpeningDetailId, setSelectedOpeningDetailId] = React.useState("");
    const [settlementAmount, setSettlementAmount] = React.useState("");

    const [form, setForm] = React.useState({
        date: { bs: "", ad: "" },
        memo: "",
        referenceNo: "",
        voucherNo: "NEW",
    });

    const dateRef = React.useRef<HTMLInputElement>(null);
    const referenceNoRef = React.useRef<HTMLInputElement>(null);
    const memoRef = React.useRef<HTMLTextAreaElement>(null);
    const addRowButtonRef = React.useRef<HTMLButtonElement>(null);
    const saveButtonRef = React.useRef<HTMLButtonElement>(null);

    const rowRefs = React.useRef<{
        typeToggle: (HTMLButtonElement | null)[];
        select: (HTMLButtonElement | null)[];
        amount: (HTMLInputElement | null)[];
        narration: (HTMLInputElement | null)[];
    }>({ typeToggle: [], select: [], amount: [], narration: [] });

    const safeFocus = (el: HTMLElement | null) => {
        if (!el) return;
        el.focus({ preventScroll: true });
    };

    const [lines, setLines] = React.useState<ReceiptLine[]>([
        { id: Math.random().toString(), type: "dr", accountId: "", partyId: "", description: "", amount: "" },
        { id: Math.random().toString(), type: "cr", accountId: "", partyId: "", description: "", amount: "" },
    ]);

    // Clean up refs when lines change
    React.useEffect(() => {
        rowRefs.current.typeToggle = rowRefs.current.typeToggle.slice(0, lines.length);
        rowRefs.current.select = rowRefs.current.select.slice(0, lines.length);
        rowRefs.current.amount = rowRefs.current.amount.slice(0, lines.length);
        rowRefs.current.narration = rowRefs.current.narration.slice(0, lines.length);
    }, [lines.length]);

    React.useEffect(() => {
        const timer = setTimeout(() => safeFocus(dateRef.current), 100);
        return () => clearTimeout(timer);
    }, []);

    React.useEffect(() => {
        listAccounts({ includeBalance: true }).then(setAccounts).catch(console.error);
        listParties({ includeBalance: true }).then(setParties).catch(console.error);
        getCompany().then((company) => {
            const enabled = company?.tdsEnabled === true;
            setTdsEnabled(enabled);
            if (enabled) listWithholdingTaxRules({ isActive: true }).then(setWithholdingRules).catch(console.error);
            else setWithholdingRules([]);
        }).catch((loadError) => {
            setTdsEnabled(false);
            setWithholdingRules([]);
            console.error(loadError);
        });
        listVouchers({ type: "receipt", take: 5 }).then((res: any) => {
            const list = Array.isArray(res) ? res : res?.items ?? res?.data ?? [];
            setRecentVouchers(list);
        }).catch(console.error);
    }, []);

    React.useEffect(() => {
        if (!selectedPartyId) { setOpenDocuments([]); setSelectedInvoiceId(""); return; }
        let active = true;
        setOpenDocumentsLoading(true);
        listOpenVoucherBalances(selectedPartyId).then((result) => {
            if (!active) return;
            setOpenDocuments((result?.data ?? []).filter((row) => row.voucherType === "sales_invoice" || row.voucherType === "purchase_return" || (row.voucherType === "opening" && row.balanceSide === "debit")).sort((a, b) => (a.voucherNumber ?? "").localeCompare(b.voucherNumber ?? "", undefined, { sensitivity: "base" })));
        }).catch((loadError) => { if (active) { setOpenDocuments([]); setError(loadError?.message ?? "Could not load outstanding invoices."); } })
          .finally(() => { if (active) setOpenDocumentsLoading(false); });
        return () => { active = false; };
    }, [selectedPartyId]);

    const selectedInvoice = openDocuments.find((document) => document.id === selectedInvoiceId);
    const tenderAccounts = accounts.filter((account) => !account.isGroup && account.isPostable === true && account.isActive !== false && (account.controlPurpose === "cash" || account.controlPurpose === "bank")).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

    React.useEffect(() => {
        if (invoicePrefillApplied.current || !prefillInvoiceId || !selectedPartyId || openDocumentsLoading) return;
        const invoice = openDocuments.find((document) => document.id === prefillInvoiceId && (!prefillAccountId || document.accountId === prefillAccountId));
        if (!invoice) return;
        invoicePrefillApplied.current = true;
        const amount = prefillAmount || invoice.remainingAmount;
        setSelectedInvoiceId(invoice.id);
        setSelectedOpeningDetailId(prefillOpeningDetailId || "");
        setSettlementAmount(amount);
        setLines((current) => current.map((line) => line.type === "dr"
            ? { ...line, accountId: receiveAccountId, partyId: "", description: "Cash or bank received", amount }
            : { ...line, accountId: invoice.accountId, partyId: selectedPartyId, description: `Invoice settlement · ${invoice.voucherNumber || "Invoice"}`, amount }));
    }, [openDocuments, openDocumentsLoading, prefillAccountId, prefillAmount, prefillInvoiceId, prefillOpeningDetailId, receiveAccountId, selectedPartyId]);

    React.useEffect(() => {
        if (prefillApplied.current || !prefillPartyId || !parties.length || editId) return;
        const party = parties.find((candidate) => candidate.id === prefillPartyId);
        if (!party) return;
        prefillApplied.current = true;
        setLines([
            { id: "settlement-tender", type: "dr", accountId: "", partyId: "", description: "Cash or bank received", amount: prefillAmount },
            { id: "settlement-party", type: "cr", accountId: party.receivableAccountId || "", partyId: party.id, description: "Invoice settlement", amount: prefillAmount },
        ]);
        setReceiptMethod("settlement");
        setSelectedPartyId(party.id);
        setSettlementAmount(prefillAmount);
        setForm((current) => ({ ...current, memo: `Settlement for ${party.name}` }));
    }, [parties, prefillPartyId, prefillAmount, editId]);

    // Load existing draft in edit mode
    React.useEffect(() => {
        if (!editId) return;
        getVoucher(editId).then((v: any) => {
            setForm(f => ({
                ...f,
                date: { bs: v.voucherDateBs || "", ad: v.voucherDate || "" },
                memo: v.memo || "",
                referenceNo: v.referenceNo || "",
                voucherNo: v.voucherNo || "NEW",
            }));
            if (v.partyId) setSelectedPartyId(v.partyId);
            if (Array.isArray(v.lines) && v.lines.length) {
                setLines(v.lines.filter((line: any) => !line.withholdingRuleId).map((l: any) => ({
                    id: Math.random().toString(),
                    type: (l.debit ?? 0) > 0 ? "dr" : "cr",
                    accountId: l.accountId || "",
                    partyId: l.partyId || "",
                    description: l.description || "",
                    amount: String((l.debit ?? 0) > 0 ? l.debit : l.credit),
                })));
            }
        }).catch(console.error);
    }, [editId]);

    const ledgerOptions = React.useMemo<LedgerOption[]>(() => {
        const accs = accounts.filter((account) => !account.isGroup && account.isPostable === true && account.isActive !== false).map(a => ({
            id: a.id,
            name: `${a.code} · ${a.name}`,
            type: "account" as const,
            category: a.type,
            balance: Number(a.closingBalance ?? 0)
            }));
        const pts = parties.map(p => ({
            id: p.id,
            name: `${p.name}${p.panNumber || p.pan || p.vatNumber ? ` (${p.panNumber || p.pan || p.vatNumber})` : ""}`,
            type: "party" as const,
            category: p.type,
            balance: Number(p.netFinancialExposure ?? p.tradeReceivableBalance ?? 0)
        }));
        return [...accs, ...pts].sort((a, b) => a.name.replace(/^\d+\s*[·-]\s*/, "").localeCompare(b.name.replace(/^\d+\s*[·-]\s*/, ""), undefined, { sensitivity: "base" }));
    }, [accounts, parties]);

    const assignedIncomeLines = lines.filter((line) => line.type === "cr" && line.accountId && accounts.find((account) => account.id === line.accountId)?.tdsApplicable && accounts.find((account) => account.id === line.accountId)?.tdsRuleId);
    const assignedPartyLine = lines.find((line) => line.partyId && parties.find((party) => party.id === line.partyId)?.tdsEligible && parties.find((party) => party.id === line.partyId)?.tdsReceivableRuleId);
    const assignmentRuleIds = [...new Set([...assignedIncomeLines.map((line) => accounts.find((account) => account.id === line.accountId)?.tdsRuleId), ...(assignedPartyLine ? [parties.find((party) => party.id === assignedPartyLine.partyId)?.tdsReceivableRuleId] : [])].filter((id): id is string => Boolean(id)))];
    const assignmentConflict = assignmentRuleIds.length > 1;
    const autoRuleId = assignmentRuleIds.length === 1 ? assignmentRuleIds[0] : undefined;
    const assignedRule = autoRuleId ? withholdingRules.find((rule) => rule.id === autoRuleId && rule.direction === "withheld_from_company" && (rule.appliesTo === "receipt" || rule.appliesTo === "both")) : undefined;
    const ruleDateInvalid = Boolean(assignedRule && (!form.date.ad || form.date.ad < assignedRule.effectiveFrom.slice(0, 10) || (assignedRule.effectiveTo && form.date.ad > assignedRule.effectiveTo.slice(0, 10))));
    const selectedWithholdingRule = ruleDateInvalid ? undefined : assignedRule;
    const withholdingBaseAmount = selectedWithholdingRule ? assignedIncomeLines.length ? assignedIncomeLines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0) : Number(assignedPartyLine?.amount) || 0 : 0;
    const withholdingAmount = selectedWithholdingRule && withholdingBaseAmount >= Number(selectedWithholdingRule.threshold) ? Math.round(withholdingBaseAmount * Number(selectedWithholdingRule.rate) * 100) / 10000 : 0;
    const withholdingSignature = selectedWithholdingRule ? `${selectedWithholdingRule.id}:${form.date.ad}:${withholdingBaseAmount}:${withholdingAmount}` : "";
    const automaticWithholding = Boolean(selectedWithholdingRule && withholdingAmount > 0 && receiptTdsConfirmedSignature === withholdingSignature);

    const totals = React.useMemo(() => {
        const dr = lines.filter(l => l.type === "dr").reduce((sum, l) => sum + (parseFloat(l.amount) || 0), 0);
        const cr = lines.filter(l => l.type === "cr").reduce((sum, l) => sum + (parseFloat(l.amount) || 0), 0);
        return {
            dr,
            cr,
            diff: Math.abs(dr - cr),
            balanced: Math.abs(dr - cr) < 0.01 && dr > 0
        };
    }, [lines]);

    const addLine = () => {
        window.lekhalyUnsavedChanges?.markDirty();
        const lastType = lines[lines.length - 1]?.type === "dr" ? "cr" : "dr";
        const newIdx = lines.length;
        setLines([...lines, { id: Math.random().toString(), type: lastType, accountId: "", partyId: "", description: "", amount: "" }]);
        setTimeout(() => safeFocus(rowRefs.current.typeToggle[newIdx]), 50);
    };

    const removeLine = (id: string) => {
        if (lines.length <= 2) return;
        window.lekhalyUnsavedChanges?.markDirty();
        setLines(lines.filter(l => l.id !== id));
    };

    const updateLine = (id: string, updates: Partial<ReceiptLine>) => {
        window.lekhalyUnsavedChanges?.markDirty();
        setLines(lines.map(l => l.id === id ? { ...l, ...updates } : l));
    };

    const assignLedger = (line: ReceiptLine, id: string, opt?: LedgerOption) => {
        const otherSide = lines.filter((candidate) => candidate.id !== line.id && candidate.type !== line.type).reduce((sum, candidate) => sum + (Number(candidate.amount) || 0), 0);
        const sameSide = lines.filter((candidate) => candidate.id !== line.id && candidate.type === line.type).reduce((sum, candidate) => sum + (Number(candidate.amount) || 0), 0);
        const amount = line.amount.trim() ? line.amount : otherSide > sameSide ? (otherSide - sameSide).toFixed(2) : line.amount;
        updateLine(line.id, { ...(opt?.type === "account" ? { accountId: id, partyId: "" } : { partyId: id, accountId: "" }), amount });
    };


    const resolveAccountIdForParty = (partyId: string): string => {
        const party = parties.find(p => p.id === partyId);
        if (!party) return "";
        if (party.type === "customer" || !party.type) {
            const acc = accounts.find(a =>
                a.name.toLowerCase().includes("accounts receivable") ||
                a.name.toLowerCase().includes("debtors") ||
                a.name.toLowerCase().includes("receivable")
            );
            return acc?.id || "";
        } else {
            const acc = accounts.find(a =>
                a.name.toLowerCase().includes("accounts payable") ||
                a.name.toLowerCase().includes("creditors") ||
                a.name.toLowerCase().includes("payable")
            );
            return acc?.id || "";
        }
    };

    const buildPayload = (allowIncompleteDraft = false) => {
        if (assignmentConflict) throw new Error("The selected TDS eligible ledgers or party use different rules. Use one rule or split this receipt.");
        if (ruleDateInvalid) throw new Error("The assigned TDS rule is not effective on this receipt date. Review its dates in Tax Configuration.");
        const voucherLines = [...lines
            .filter(l => allowIncompleteDraft
                ? Boolean(l.accountId || l.partyId || l.description || l.amount.trim())
                : Boolean((l.accountId || l.partyId) && parseFloat(l.amount)))
            .map(l => {
                const accountId = l.accountId || resolveAccountIdForParty(l.partyId || "");
                const amount = l.amount.trim() && Number.isFinite(Number(l.amount)) ? Number(l.amount) : undefined;
                return {
                    ...(accountId ? { accountId } : {}),
                    ...(l.partyId ? { partyId: l.partyId } : {}),
                    ...(l.description ? { description: l.description } : {}),
                    ...(amount != null ? { debit: l.type === "dr" ? amount : 0, credit: l.type === "cr" ? amount : 0 } : {}),
                };
            })];
        if (selectedWithholdingRule && withholdingAmount > 0 && automaticWithholding) {
            let remaining = withholdingAmount;
            for (const line of voucherLines) {
                const account = accounts.find((candidate) => candidate.id === line.accountId);
                if (remaining > 0 && Number(line.debit ?? 0) > 0 && (account?.controlPurpose === "cash" || account?.controlPurpose === "bank")) {
                    const applied = Math.min(Number(line.debit), remaining);
                    line.debit = Number(line.debit) - applied;
                    remaining -= applied;
                }
            }
            if (remaining > 0.009) throw new Error("Add the gross receipt to a cash or bank line so Lekhaly can calculate the net amount after TDS.");
            voucherLines.push({ accountId: selectedWithholdingRule.receivableAccountId || "", description: `TDS · ${selectedWithholdingRule.code}`, debit: withholdingAmount, credit: 0, withholdingRuleId: selectedWithholdingRule.id, withholdingBaseAmount, withholdingConfirmed: true, withholdingCertificateReference: receiptTdsCertificateReference.trim() || undefined } as any);
        }
        return { voucherType: "receipt" as const, voucherDate: form.date.ad, voucherDateBs: form.date.bs, memo: form.memo, referenceNo: form.referenceNo, partyId: selectedPartyId || voucherLines.find((line) => line.partyId)?.partyId, lines: voucherLines };
    };

    const onSave = async (): Promise<boolean> => {
        setLoading(true); setError(null); setSuccess(null);
        try {
            let res: any;
            if (editId) {
                res = await updateVoucherDraft(editId, buildPayload(true) as any);
            } else {
                res = await createVoucherDraft(buildPayload(true) as any);
            }
            if (isOfflineQueuedResponse(res)) { setError(res.message); return false; }
            const id = editId ?? res?.id ?? res?.voucherId ?? res?.data?.id;
            setSuccess("Draft saved.");
            if (!editId && id) navigate(`/receipts/create?id=${id}`, { replace: true });
            window.lekhalyUnsavedChanges?.clear();
            return true;
        } catch (e: any) {
            setError(e?.message ?? "Failed to save receipt");
            return false;
        } finally {
            setLoading(false);
        }
    };
    useRegisterSaveDraftBeforeLeave(onSave);

    const onPost = async () => {
        if (receiptMethod === "settlement" && (!selectedPartyId || !selectedInvoice || !receiveAccountId || !Number(settlementAmount) || Number(settlementAmount) > Number(selectedInvoice?.remainingAmount))) {
            setError("Select a customer, cash or bank account, and an invoice settlement amount within the outstanding balance.");
            return;
        }
        let validationError: string | null = null;
        try { const payload = buildPayload(); validationError = validateBalancedVoucherDraft(form.date, payload.lines.map((line, index) => ({ id: `line-${index}`, type: Number(line.debit || 0) > 0 ? "dr" as const : "cr" as const, accountId: line.accountId || "", partyId: line.partyId || "", description: line.description || "", amount: String(Number(line.debit || line.credit || 0)) })), "Receipt"); } catch (error: any) { validationError = error?.message ?? "Could not prepare TDS for this receipt."; }
        if (validationError) { setError(validationError); return; }
        setSending(true); setError(null); setSuccess(null);
        try {
            let res: any;
            if (editId) {
                res = await updateVoucherDraft(editId, buildPayload());
            } else {
                res = await createVoucherDraft(buildPayload());
            }
            if (isOfflineQueuedResponse(res)) {
                setError("Offline: draft saved locally. Go online to post.");
                return;
            }
            const id = res?.id ?? res?.voucherId ?? res?.data?.id ?? editId;
            if (!id) throw new Error("Failed to save draft before posting.");
            await postVoucher(id);
            if (receiptMethod === "settlement" && selectedInvoice && Number(settlementAmount) > 0) {
                const allocationKey = globalThis.crypto?.randomUUID?.() ?? `receipt-allocation-${id}-${selectedInvoice.id}-${Date.now()}`;
                const allocationOptions = selectedOpeningDetailId
                    ? { allocationMode: "explicit" as const, detailAllocations: [{ detailId: selectedOpeningDetailId, amount: Number(settlementAmount) }] }
                    : undefined;
                try { await allocateVoucherBalance(id, selectedInvoice.id, Number(settlementAmount), allocationKey, allocationOptions); }
                catch (allocationError: any) { setError(`Receipt posted, but invoice allocation failed: ${allocationError?.message ?? "open the voucher and retry the allocation"}`); setTimeout(() => navigate(`/vouchers/view/${id}`), 3500); return; }
            }
            setSuccess("Receipt posted successfully!");
            setTimeout(() => navigate("/receipts"), 1500);
        } catch (e: any) {
            setError(e?.message ?? "Failed to post receipt");
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="flex flex-col gap-6 p-4 md:p-8 font-sans transition-colors duration-300 relative min-h-full pb-12">
            <div className="flex flex-col gap-6">
                <ReceiptsBackButton navigate={navigate} />
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-xl shadow-emerald-500/20">
                            <ReceiptVoucherIcon className="h-6 w-6" />
                        </div>
                        <div>
                            <h1 className="text-2xl font-bold italic tracking-tight text-slate-900 dark:text-slate-100">Money Receipt</h1>
                            <p className="text-xs text-muted-foreground mt-0.5 font-medium">Record incoming funds</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setShowHistory(!showHistory)}
                            className={cn(
                                "rounded-xl border-slate-200 h-9 px-4 gap-2 transition-all",
                                showHistory && "bg-emerald-50 border-emerald-200 text-emerald-600"
                            )}
                        >
                            <History className="h-4 w-4" />
                            Recent
                        </Button>
                        <div className="w-px h-6 bg-slate-200 mx-1" />
                        <Button variant="outline" size="sm" onClick={() => navigateWithUnsavedChangesGuard(() => navigate(-1))} className="rounded-xl border-slate-200 h-9">
                            Cancel
                        </Button>
                    </div>
                </div>

                <div className="space-y-6">
                    {error && (
                        <div className="mb-6 flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:bg-red-950/20 dark:border-red-900/30 dark:text-red-400 trasition-all">
                            <AlertCircle className="h-5 w-5" />
                            {error}
                        </div>
                    )}
                    {success && (
                        <div className="mb-6 flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:bg-emerald-950/20 dark:border-emerald-900/30 dark:text-emerald-400">
                            <Check className="h-5 w-5" />
                            {success}
                        </div>
                    )}

                    <div className="space-y-6">
                        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/50 backdrop-blur-sm">
                            <div className="flex flex-wrap gap-12">
                                <div className="order-3 ml-auto w-[280px]">
                                    <DualDateInput
                                        ref={dateRef}
                                        label="Voucher Date"
                                        value={form.date}
                                        accentColor="bg-emerald-600"
                                        onChange={(date) => setForm(f => ({ ...f, date }))}
                                        onEnterNext={() => safeFocus(referenceNoRef.current)}
                                    />
                                    <div className="text-[9px] text-slate-400 italic px-1 pt-1">
                                        Press <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[8px] not-italic font-sans">Enter</kbd> for today
                                    </div>
                                </div>
                                <div className="order-1 w-[180px] space-y-2">
                                    <label className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400 dark:text-slate-500">Vch No.</label>
                                    <Input
                                        value={form.voucherNo === "NEW" ? nextReceiptPreview : form.voucherNo}
                                        readOnly
                                        className="h-10 rounded-xl bg-slate-50 border-slate-200 font-mono font-bold text-emerald-600 dark:bg-slate-950 dark:border-slate-800 text-center"
                                    />
                                </div>
                                <div className="order-2 w-[220px] space-y-2">
                                    <label className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400 dark:text-slate-500">Reference No.</label>
                                    <Input
                                        ref={referenceNoRef}
                                        value={form.referenceNo}
                                        onChange={(e) => setForm(f => ({ ...f, referenceNo: e.target.value }))}
                                        placeholder="Ref / Chq No."
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault();
                                                safeFocus(rowRefs.current.typeToggle[0]);
                                            }
                                        }}
                                        className="h-10 rounded-xl border-slate-200 hover:border-emerald-400 focus:ring-emerald-500 dark:border-slate-800 dark:bg-slate-950 transition-all font-medium"
                                    />
                                    <div className="text-[9px] text-slate-400 italic px-1 pt-1">
                                        Press <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[8px] not-italic font-sans">Enter</kbd> to jump to items
                                    </div>
                                </div>
                            </div>
                        </div>

                        <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white px-6 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/50">
                            <span className="w-36 text-[10px] font-black uppercase tracking-[0.15em] text-slate-400">Receipt Method</span>
                            <div className="inline-flex rounded-xl border border-slate-200 p-0.5 dark:border-slate-700" role="group" aria-label="Receipt method">
                                <button type="button" aria-pressed={receiptMethod === "manual"} onClick={() => { setReceiptMethod("manual"); setLines((current) => current.map((line) => ({ ...line, description: /Invoice settlement|Cash or bank/.test(line.description) ? "" : line.description }))); setForm((current) => ({ ...current, memo: current.memo.startsWith("Settlement for ") ? "" : current.memo })); }} className={cn("h-9 min-w-40 rounded-lg px-5 text-sm font-semibold transition-colors", receiptMethod === "manual" ? "bg-emerald-600 text-white shadow" : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800")}>Manual Entry</button>
                                <button type="button" aria-pressed={receiptMethod === "settlement"} onClick={() => setReceiptMethod("settlement")} className={cn("h-9 min-w-40 rounded-lg px-5 text-sm font-semibold transition-colors", receiptMethod === "settlement" ? "bg-emerald-600 text-white shadow" : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800")}>Settle Invoice</button>
                            </div>
                        </section>
                        {receiptMethod === "settlement" && <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white px-6 py-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/50 lg:grid-cols-[1.2fr_1fr]">
    <label className="min-w-0 space-y-1.5">
        <span className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400">Received From</span>
        <SearchableSelect<PartyRecord>
            valueId={selectedPartyId}
            options={parties.filter((party) => !party.type || party.type === "customer" || party.type === "both").sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))}
            onChange={(id, party) => {
                setSelectedPartyId(id); setSelectedInvoiceId(""); setSettlementAmount(""); setOpenDocuments([]);
                setLines((current) => current.map((line) => line.type === "cr"
                    ? { ...line, accountId: party?.receivableAccountId || "", partyId: id, description: "Invoice settlement", amount: "" }
                    : { ...line, accountId: receiveAccountId, partyId: "", description: "Cash or bank received", amount: "" }));
            }}
            getLabel={(party) => { const taxId = party.panNumber || party.pan || party.vatNumber; return taxId ? `${party.name} (${taxId})` : party.name; }}
            getTrailingDetail={(party) => <LedgerBalanceText value={Number(party.netFinancialExposure ?? party.tradeReceivableBalance ?? 0)} />}
            placeholder="Search Customers..."
            buttonClassName="h-10 rounded-xl border-slate-200 dark:border-slate-700 dark:bg-slate-950"
            leftIcon={<User className="h-4 w-4" />}
            emptyText="No customers found"
            placement="below"
        />
    </label>
    <label className="min-w-0 space-y-1.5">
        <span className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400">Select Account Where Received</span>
        <SearchableSelect<AccountRecord>
            valueId={receiveAccountId}
            options={tenderAccounts}
            onChange={(id) => { setReceiveAccountId(id); setLines((current) => current.map((line) => line.type === "dr" ? { ...line, accountId: id } : line)); }}
            getLabel={(account) => `${account.code} · ${account.name}`}
            getTrailingDetail={(account) => <LedgerBalanceText value={Number(account.closingBalance ?? 0)} />}
            placeholder="Select Account..."
            buttonClassName="h-10 rounded-xl border-slate-200 dark:border-slate-700 dark:bg-slate-950"
            leftIcon={<Wallet className="h-4 w-4" />}
            emptyText="No cash or bank accounts found"
            placement="below"
        />
    </label>
</section>}
                        {receiptMethod === "settlement" && <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/50">
    <div className="flex items-center gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-800"><FileText className="h-5 w-5 text-emerald-600"/><h2 className="font-bold">Invoice Settlement</h2></div>
    <div className="grid gap-5 p-5 lg:grid-cols-[1.5fr_0.8fr_0.8fr]">
        <label className="space-y-1.5"><span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Find An Invoice</span>
            <SearchableSelect<OpenVoucherBalance>
                valueId={selectedInvoiceId} options={openDocuments} disabled={!selectedPartyId || openDocumentsLoading}
                onChange={(id, document) => { setSelectedInvoiceId(id); setSelectedOpeningDetailId(""); if (!document) return; const amount = String(Number(document.remainingAmount)); setSettlementAmount(amount); setLines((current) => current.map((line) => line.type === "dr" ? { ...line, accountId: receiveAccountId, partyId: "", description: "Cash or bank received", amount } : { ...line, accountId: document.accountId, partyId: selectedPartyId, description: `Invoice settlement · ${document.voucherNumber || "Invoice"}`, amount })); }}
                getLabel={(document) => `${document.voucherNumber || "Sales Invoice"} · ${new Date(document.voucherDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`}
                getTrailingDetail={(document) => <MoneyText value={Number(document.balanceAmount)} />}
                placeholder={openDocumentsLoading ? "Loading Outstanding Invoices..." : "Search Invoice Number Or Date..."}
                buttonClassName="h-10 rounded-xl dark:bg-slate-950"
                leftIcon={<FileText className="h-4 w-4" />}
                emptyText={selectedPartyId ? "No outstanding sales invoices" : "Select a customer first"}
                placement="below"
            />
        </label>
        <div className="space-y-1.5"><span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Outstanding</span><div className="flex h-10 items-center rounded-xl border px-3 font-semibold">{selectedInvoice ? <MoneyText value={Number(selectedInvoice.remainingAmount)} /> : "—"}</div></div>
        <label className="space-y-1.5"><span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Settlement Amount</span><Input type="number" min="0.01" max={selectedInvoice?.remainingAmount} step="0.01" value={settlementAmount} disabled={!selectedInvoice} onChange={(event) => { const amount = event.target.value; setSettlementAmount(amount); if (selectedInvoice) setLines((current) => current.map((line) => line.description.includes("Invoice settlement") || line.description.startsWith("Cash or bank") ? { ...line, amount } : line)); }} className="h-10 rounded-xl border-emerald-500 font-semibold dark:bg-slate-950"/></label>
    </div>
</section>}

                        {tdsEnabled && assignmentConflict && <section role="alert" className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">The selected TDS eligible ledgers or party use different rules. Use one rule or split this receipt.</section>}
                        {tdsEnabled && ruleDateInvalid && <section role="alert" className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">The assigned TDS rule is outside its effective date range for this receipt.</section>}
                        {tdsEnabled && selectedWithholdingRule && !assignmentConflict && <section className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5"><h2 className="font-bold">Customer TDS reported</h2><p className="text-sm text-muted-foreground">Suggested rule: {selectedWithholdingRule.name} · {selectedWithholdingRule.rate}%. Confirm the customer actually withheld this amount before Lekhaly records TDS receivable.</p><div className="mt-3 grid gap-2 text-sm sm:grid-cols-3"><div>Amount for TDS <strong className="block"><MoneyText value={withholdingBaseAmount} /></strong></div><div>Calculated TDS <strong className="block"><MoneyText value={withholdingAmount} /></strong></div><div>Expected net receipt <strong className="block"><MoneyText value={Math.max(0, withholdingBaseAmount - withholdingAmount)} /></strong></div></div>{withholdingAmount > 0 && <><label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-emerald-500/25 bg-background/70 p-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-600" checked={automaticWithholding} onChange={(event) => setReceiptTdsConfirmedSignature(event.target.checked ? withholdingSignature : "")} /><span><strong>Confirm customer actually withheld this amount</strong><span className="block text-xs text-muted-foreground">When checked, cash/bank received is reduced and TDS receivable is recorded.</span></span></label>{automaticWithholding && <label className="mt-3 block text-sm">Certificate or reference (optional)<input value={receiptTdsCertificateReference} onChange={(event) => setReceiptTdsCertificateReference(event.target.value)} maxLength={120} placeholder="Enter certificate number or reference" className="mt-1 h-10 w-full rounded-xl border bg-background px-3" /></label>}</>}{withholdingBaseAmount < Number(selectedWithholdingRule.threshold) && <p className="mt-2 text-xs text-muted-foreground">Below configured minimum; no TDS is added.</p>}</section>}
                        <div className="rounded-3xl border border-slate-100 bg-white/50 dark:border-slate-800/50 dark:bg-slate-900/20 overflow-hidden backdrop-blur-sm">
                            <div className="overflow-x-auto scrollbar-none">
                                <table className="w-full text-left border-collapse min-w-[1000px]">
                                    <thead>
                                        <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
                                            <th className="px-6 py-4 text-[10px] font-black uppercase tracking-wider text-slate-400 w-[60px]">#</th>
                                            <th className="px-2 py-4 text-[10px] font-black uppercase tracking-wider text-slate-400 w-[80px]">D/C</th>
                                            <th className="px-2 py-4 text-[10px] font-black uppercase tracking-wider text-slate-400 w-[400px]">Account/Party Detail</th>
                                            <th className="px-2 py-4 text-[10px] font-black uppercase tracking-wider text-slate-400 w-[180px]">Debit (To)</th>
                                            <th className="px-2 py-4 text-[10px] font-black uppercase tracking-wider text-slate-400 w-[180px]">Credit (From)</th>
                                            <th className="px-2 py-4 text-[10px] font-black uppercase tracking-wider text-slate-400">Note</th>
                                            <th className="px-6 py-4 w-[60px]"></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                                        <tr className="bg-white/30 dark:bg-transparent">
                                            <td colSpan={7} className="px-6 py-1.5">
                                                <div className="flex gap-4 text-[9px] text-slate-400 italic">
                                                    <span>Press <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[8px] not-italic font-sans">Space</kbd> to toggle D/C</span>
                                                    <span>Press <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[8px] not-italic font-sans">Shift + Enter</kbd> in Note to jump to Memo</span>
                                                </div>
                                            </td>
                                        </tr>
                                        {lines.map((line, idx) => (
                                            <tr key={line.id} className="group hover:bg-slate-50/50 dark:hover:bg-emerald-900/5 transition-colors duration-200">
                                                <td className="px-6 py-3 text-xs font-bold text-slate-300 dark:text-slate-600">{idx + 1}</td>
                                                <td className="px-2 py-3">
                                                    <button
                                                        ref={(el) => { rowRefs.current.typeToggle[idx] = el; }}
                                                        onClick={(e) => {
                                                            e.preventDefault();
                                                            updateLine(line.id, { type: line.type === "dr" ? "cr" : "dr" });
                                                        }}
                                                        onKeyDown={(e) => {
                                                            if (e.key === "Enter") {
                                                                e.preventDefault();
                                                                safeFocus(rowRefs.current.select[idx]);
                                                            } else if (e.key === " ") {
                                                                e.preventDefault();
                                                                updateLine(line.id, { type: line.type === "dr" ? "cr" : "dr" });
                                                            }
                                                        }}
                                                        className={cn(
                                                            "w-full h-9 rounded-lg text-[10px] font-black transition-all transform active:scale-90 flex items-center justify-center border-2 outline-none focus:ring-2 focus:ring-offset-1",
                                                            line.type === "dr"
                                                                ? "bg-emerald-600 border-emerald-500 text-white shadow-sm focus:ring-emerald-500"
                                                                : "bg-rose-600 border-rose-500 text-white shadow-sm focus:ring-rose-500"
                                                        )}
                                                    >
                                                        {line.type.toUpperCase()}
                                                    </button>
                                                </td>
                                                <td className="px-2 py-3">
                                                    <SearchableSelect<LedgerOption>
                                                        buttonRef={(el) => { rowRefs.current.select[idx] = el; }}
                                                        valueId={line.partyId || line.accountId}
                                                        onChange={(id, opt) => assignLedger(line, id, opt)}
                                                        onEnterNext={() => safeFocus(rowRefs.current.amount[idx])}
                                                        options={ledgerOptions}
                                                        getLabel={(opt) => opt.name}
                                                        getTrailingDetail={(opt) => <LedgerBalanceText value={Number(opt.balance ?? 0)} />}
                                                        placeholder="Search Ledger..."
                                                        className="w-full"
                                                        placement="below"
                                                        buttonClassName="h-9 rounded-xl border-slate-200 bg-transparent hover:bg-white dark:border-slate-800 dark:hover:bg-slate-900 dark:text-slate-300 transition-all"
                                                        leftIcon={
                                                            lines.find(l => l.id === line.id)?.partyId ? (
                                                                <User className="h-3.5 w-3.5" />
                                                            ) : (
                                                                <Book className="h-3.5 w-3.5" />
                                                            )
                                                        }
                                                    />
                                                </td>
                                                <td className="px-2 py-3">
                                                    <FormattedAmountInput
                                                        ref={(el) => { if (line.type === "dr") rowRefs.current.amount[idx] = el; }}
                                                        value={line.type === "dr" ? line.amount : ""}
                                                        disabled={line.type !== "dr"}
                                                        onChange={(value) => updateLine(line.id, { amount: value })}
                                                        placeholder="0.00"
                                                        onKeyDown={(e) => {
                                                            if (e.key === "Enter") {
                                                                e.preventDefault();
                                                                if (line.amount) {
                                                                    safeFocus(rowRefs.current.narration[idx]);
                                                                }
                                                            }
                                                        }}
                                                        className={cn(
                                                            "h-9 rounded-xl text-right font-black transition-all border-2",
                                                            line.type === "dr"
                                                                ? "bg-white border-emerald-100 focus:border-emerald-500 dark:bg-slate-950 dark:border-emerald-900/30"
                                                                : "bg-slate-50/50 border-transparent text-transparent dark:bg-slate-900/50"
                                                        )}
                                                    />
                                                </td>
                                                <td className="px-2 py-3">
                                                    <FormattedAmountInput
                                                        ref={(el) => { if (line.type === "cr") rowRefs.current.amount[idx] = el; }}
                                                        value={line.type === "cr" ? line.amount : ""}
                                                        disabled={line.type !== "cr"}
                                                        onChange={(value) => updateLine(line.id, { amount: value })}
                                                        placeholder="0.00"
                                                        onKeyDown={(e) => {
                                                            if (e.key === "Enter") {
                                                                e.preventDefault();
                                                                if (line.amount) {
                                                                    safeFocus(rowRefs.current.narration[idx]);
                                                                }
                                                            }
                                                        }}
                                                        className={cn(
                                                            "h-9 rounded-xl text-right font-black transition-all border-2",
                                                            line.type === "cr"
                                                                ? "bg-white border-rose-100 focus:border-rose-500 dark:bg-slate-950 dark:border-rose-900/30"
                                                                : "bg-slate-50/50 border-transparent text-transparent dark:bg-slate-900/50"
                                                        )}
                                                    />
                                                </td>
                                                <td className="px-2 py-3">
                                                    <Input
                                                        ref={(el) => { rowRefs.current.narration[idx] = el; }}
                                                        value={line.description}
                                                        onChange={(e) => updateLine(line.id, { description: e.target.value })}
                                                        placeholder="Short description..."
                                                        onKeyDown={(e) => {
                                                            if (e.key === "Enter") {
                                                                if (e.shiftKey) {
                                                                    e.preventDefault();
                                                                    safeFocus(memoRef.current);
                                                                    return;
                                                                }
                                                                e.preventDefault();
                                                                if (rowRefs.current.typeToggle[idx + 1]) {
                                                                    safeFocus(rowRefs.current.typeToggle[idx + 1]);
                                                                } else {
                                                                    safeFocus(addRowButtonRef.current);
                                                                }
                                                            }
                                                        }}
                                                        className="h-9 rounded-xl border-slate-200 bg-transparent hover:bg-white focus:bg-white dark:border-slate-800 dark:hover:bg-slate-900 dark:focus:bg-slate-900 dark:text-slate-300 transition-all font-medium"
                                                    />
                                                </td>
                                                <td className="px-6 py-3 text-right">
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() => removeLine(line.id)}
                                                        disabled={lines.length <= 2}
                                                        className="h-8 w-8 text-slate-400 opacity-0 group-hover:opacity-100 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 transition-all rounded-lg"
                                                    >
                                                        <X className="h-4 w-4" />
                                                    </Button>
                                                </td>
                                            </tr>
                                        ))}
                                        {selectedWithholdingRule && withholdingAmount > 0 && automaticWithholding && <tr className="bg-emerald-500/5"><td className="px-4 py-3 text-xs font-bold text-emerald-700">TDS</td><td className="px-2 py-3 text-center font-black text-emerald-700">DR</td><td className="px-2 py-3"><div className="text-sm font-semibold">{selectedWithholdingRule.receivableAccount?.name ?? "TDS receivable"}</div><div className="text-xs text-muted-foreground">Confirmed customer withholding · {selectedWithholdingRule.name}</div></td><td className="px-2 py-3 text-right font-bold tabular-nums"><MoneyText value={withholdingAmount} /></td><td className="px-2 py-3 text-right text-muted-foreground">—</td><td className="px-2 py-3 text-xs text-muted-foreground">Confirmed</td><td /></tr>}
                                    </tbody>
                                    <tfoot className="bg-slate-50/30 dark:bg-slate-800/20 shadow-inner">
                                        <tr>
                                            <td colSpan={7} className="px-6 py-4">
                                                <Button
                                                    ref={addRowButtonRef}
                                                    variant="outline"
                                                    onClick={addLine}
                                                    onKeyDown={(e) => {
                                                        if (e.key === "Enter") {
                                                            e.preventDefault();
                                                            addLine();
                                                        } else if (e.key === "Tab" && !e.shiftKey) {
                                                            e.preventDefault();
                                                            safeFocus(memoRef.current);
                                                        }
                                                    }}
                                                    className="h-10 rounded-xl border-dashed border-amber-300 text-amber-600 hover:text-white hover:bg-amber-500 hover:border-amber-500 dark:border-amber-900/50 transition-all font-bold px-6"
                                                >
                                                    <Plus className="mr-2 h-4 w-4" />
                                                    Add New Row
                                                </Button>
                                            </td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        </div>

                        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/50 mb-12">
                            <div className="space-y-4">
                                <div className="flex items-center justify-between mb-4">
                                    <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.15em] text-slate-400 dark:text-slate-500">
                                        <ArrowRightCircle className="h-3.5 w-3.5" />
                                        General Memo / Long Narration
                                    </div>
                                    <div className="text-[9px] text-slate-400 italic">
                                        Press <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[8px] not-italic font-sans">Shift + Enter</kbd> to jump to Save
                                    </div>
                                </div>
                                <textarea
                                    ref={memoRef}
                                    value={form.memo}
                                    onChange={(e) => setForm(f => ({ ...f, memo: e.target.value }))}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" && (e.shiftKey || e.ctrlKey || e.metaKey)) {
                                            e.preventDefault();
                                            safeFocus(saveButtonRef.current);
                                        }
                                    }}
                                    placeholder="Add overall remarks for this receipt..."
                                    className="min-h-[120px] w-full rounded-2xl border-2 border-slate-100 bg-slate-50/30 p-5 text-sm outline-none ring-emerald-500/10 focus:border-emerald-500 focus:bg-white focus:ring-4 dark:border-slate-800 dark:bg-slate-950 dark:focus:bg-slate-950 dark:text-slate-300 transition-all font-medium leading-relaxed"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Static Action Footer */}
            <div className="mt-8 border-t border-slate-100 dark:border-slate-800 pt-8 pb-12">
                <div className="flex flex-col md:flex-row items-center justify-between gap-6 bg-white dark:bg-slate-900/50 p-6 md:p-8 rounded-[2rem] border border-slate-100 dark:border-slate-800 shadow-sm">
                    <div className="flex flex-wrap items-center gap-8">
                        <div className="flex flex-col">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Total In</span>
                            <div className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                                <MoneyText value={totals.dr} />
                            </div>
                        </div>
                        <div className="hidden md:block w-px h-10 bg-slate-100 dark:bg-slate-800" />
                        <div className="flex flex-col">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Total Out</span>
                            <div className="text-xl font-black text-rose-600 dark:text-rose-400">
                                <MoneyText value={totals.cr} />
                            </div>
                        </div>

                        {!totals.balanced && totals.dr > 0 && (
                            <div className="flex items-center gap-3 bg-red-50 dark:bg-red-500/10 border border-red-100 dark:border-red-500/20 px-4 py-2 rounded-2xl">
                                <div className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                                <div className="flex flex-col">
                                    <span className="text-[9px] font-black text-red-500 uppercase tracking-widest">Difference</span>
                                    <span className="text-sm font-black text-red-600 dark:text-red-400 leading-none"><MoneyText value={totals.diff} /></span>
                                </div>
                            </div>
                        )}
                        {totals.balanced && totals.dr > 0 && (
                            <div className="flex items-center gap-3 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20 px-4 py-2 rounded-2xl">
                                <div className="h-2 w-2 rounded-full bg-emerald-500" />
                                <div className="flex flex-col">
                                    <span className="text-[9px] font-black text-emerald-500 uppercase tracking-widest">Status</span>
                                    <span className="text-sm font-black text-emerald-600 dark:text-emerald-400 leading-none">BALANCED</span>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="flex items-center gap-3 w-full md:w-auto">
                        <Button
                            ref={saveButtonRef}
                            onClick={onSave}
                            disabled={loading || sending || !totals.balanced}
                            className={cn(
                                "flex-1 md:flex-none rounded-2xl h-12 px-8 font-black text-xs uppercase tracking-widest shadow-xl transition-all",
                                totals.balanced
                                    ? "bg-slate-700 text-white hover:bg-slate-800 hover:scale-105 active:scale-95 shadow-slate-500/25"
                                    : "bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-50 shadow-none"
                            )}
                        >
                            <Save className="mr-2 h-4 w-4" />
                            {loading ? "Saving..." : "Save Draft"}
                        </Button>
                        <Button
                            onClick={onPost}
                            disabled={loading || sending || !totals.balanced}
                            className={cn(
                                "flex-1 md:flex-none rounded-2xl h-12 px-10 font-black text-xs uppercase tracking-widest shadow-xl transition-all",
                                totals.balanced
                                    ? "bg-emerald-600 text-white hover:bg-emerald-700 hover:scale-105 active:scale-95 shadow-emerald-500/25"
                                    : "bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-50 shadow-none"
                            )}
                        >
                            <Send className="mr-2 h-4 w-4" />
                            {sending ? "Posting..." : "Post Receipt"}
                        </Button>
                    </div>
                </div>
            </div>

            {/* History Drawer */}
            <div
                className={cn(
                    "fixed top-0 right-0 h-full w-[360px] bg-white border-l border-slate-100 dark:bg-slate-900 dark:border-slate-800 shadow-2xl transition-transform duration-500 z-[60] transform",
                    showHistory ? "translate-x-0" : "translate-x-full"
                )}
            >
                <div className="flex flex-col h-full bg-slate-50/30 dark:bg-slate-900/50">
                    <div className="p-8 pb-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
                        <div className="flex items-center gap-3">
                            <div className="h-8 w-8 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 flex items-center justify-center">
                                <History className="h-4 w-4 text-emerald-600" />
                            </div>
                            <h3 className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">
                                History
                            </h3>
                        </div>
                        <Button variant="ghost" size="icon" onClick={() => setShowHistory(false)} className="h-9 w-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800">
                            <X className="h-5 w-5 text-slate-400" />
                        </Button>
                    </div>

                    <div className="flex-1 overflow-y-auto p-6 space-y-4 scrollbar-none">
                        {recentVouchers.length === 0 ? (
                            <div className="text-center py-20 opacity-20 dark:opacity-10">
                                <History className="h-16 w-16 mx-auto mb-4" />
                                <p className="text-[10px] font-black uppercase tracking-widest">No entries yet</p>
                            </div>
                        ) : (
                            recentVouchers.map((v: any) => (
                                <div key={v.id} onClick={() => navigateWithUnsavedChangesGuard(() => navigate(`/vouchers/view/${v.id}`))} className="p-5 rounded-3xl border border-white bg-white shadow-sm hover:border-emerald-200 hover:shadow-xl hover:-translate-y-1 cursor-pointer transition-all duration-300 dark:bg-slate-800/50 dark:border-slate-700/50 dark:hover:border-emerald-500/50 dark:hover:bg-slate-800 group">
                                    <div className="flex justify-between items-start mb-3">
                                        <div className="flex flex-col">
                                            <span className="text-[10px] font-black text-emerald-600 bg-emerald-50 dark:bg-emerald-900/40 px-2.5 py-1 rounded-lg w-max mb-2 uppercase tracking-tight">#{v.voucherNumber || v.voucherNo || "DRAFT"}</span>
                                            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-tighter">{v.voucherDateBs || v.voucherDate}</span>
                                            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-1">{v.lines?.find((line: any) => line.party?.name)?.party?.name || v.lines?.find((line: any) => line.partyName)?.partyName || v.party?.name || v.partyName || v.lines?.[0]?.account?.name || "No account selected"}</span>
                                        </div>
                                        <div className="text-sm font-black text-slate-900 dark:text-slate-100">
                                            <MoneyText value={v.amount || v.lines?.reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0) || 0} />
                                        </div>
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 italic border-t border-slate-50/50 dark:border-slate-700 pt-3">{v.memo || v.additionalNote || "No description provided"}</div>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}


