"use client";

import * as React from "react";
import { useNextVoucherNumber } from "@/hooks/use-next-voucher-number";
import PageHeader from "@/components/app/page-header";
import DualDateInput from "@/components/app/dual-date-input";
import { Input } from "@lekhaly/ui";
import { Button } from "@lekhaly/ui";
import { FormattedAmountInput, LedgerBalanceText, MoneyText } from "@/components/app/money";
import { cn } from "@/lib/utils";
import { navigateWithUnsavedChangesGuard, useRegisterSaveDraftBeforeLeave } from "@/components/app/unsaved-changes";
import { createVoucherDraft, updateVoucherDraft, postVoucher, listVouchers, getVoucher, type VoucherRecord } from "@/lib/api/vouchers";
import { isOfflineQueuedResponse } from "@/lib/api/client";
import { listAccounts, type AccountRecord } from "@/lib/api/accounts";
import { listParties, type PartyRecord } from "@/lib/api/parties";
import {
    Plus,
    Trash2,
    Save,
    Check,
    AlertCircle,
    History,
    BookOpen,
    FileText,
    ArrowLeft,
    ArrowRightCircle,
    X,
    Clock,
    Info,
    User,
    Book,
    Printer
} from "lucide-react";
import SearchableSelect from "@/components/app/searchable-select";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Send } from "lucide-react";

type JournalLine = {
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
    code?: string;
    sortName?: string;
    type: "account" | "party";
    category?: string;
    balance?: number;
};


function JournalsBackButton({ navigate }: { navigate: ReturnType<typeof useNavigate> }) {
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
      else navigate("/journals");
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
        className="inline-flex h-9 items-center gap-2 rounded-full border border-slate-200 bg-white pl-3.5 pr-4 text-xs font-bold text-slate-800 shadow-sm transition-all hover:border-indigo-500 hover:bg-indigo-50 hover:text-indigo-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-slate-200 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-400"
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
            onClick={() => { setOpen(false); navigateWithUnsavedChangesGuard(() => navigate("/journals")); }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-xs font-bold text-slate-700 transition-colors hover:bg-indigo-50 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-400"
          >
            <FileText className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span>Back to Journals</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default function JournalCreatePage() {
    const { preview: nextJournalPreview } = useNextVoucherNumber("journal");
  
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const id = searchParams.get("id");

    const [loading, setLoading] = React.useState(false);
    const [sending, setSending] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    const [success, setSuccess] = React.useState<string | null>(null);

    const [accounts, setAccounts] = React.useState<AccountRecord[]>([]);
    const [parties, setParties] = React.useState<PartyRecord[]>([]);
    const [recentVouchers, setRecentVouchers] = React.useState<VoucherRecord[]>([]);
    const [showHistory, setShowHistory] = React.useState(false);

    const [form, setForm] = React.useState({
        date: { bs: "", ad: "" },
        memo: "",
        additionalNote: "",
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

    const [lines, setLines] = React.useState<JournalLine[]>([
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
        listVouchers({ type: "journal", take: 5 }).then((res: any) => {
            const list = Array.isArray(res) ? res : res?.items ?? res?.data ?? [];
            setRecentVouchers(list);
        }).catch(console.error);
    }, []);

    React.useEffect(() => {
        if (!id) return;
        setLoading(true);
        getVoucher(id).then((v) => {
            setForm({
                date: { ad: v.voucherDate, bs: v.voucherDateBs },
                memo: v.memo || "",
                additionalNote: v.additionalNote || "",
                referenceNo: v.referenceNo || "",
                voucherNo: v.voucherNumber || v.voucherNo || "DRAFT",
            });
            if (v.lines && v.lines.length > 0) {
                setLines(v.lines.map((l: any) => ({
                    id: Math.random().toString(),
                    type: l.debit > 0 ? "dr" : "cr",
                    accountId: l.accountId || "",
                    partyId: l.partyId || "",
                    description: l.description || "",
                    amount: String(l.debit > 0 ? l.debit : l.credit || 0),
                })));
            }
        }).catch((e) => {
            setError("Failed to load voucher");
            console.error(e);
        }).finally(() => {
            setLoading(false);
        });
    }, [id]);

    const ledgerOptions = React.useMemo<LedgerOption[]>(() => {
        const accs = accounts.filter(a => a.isActive !== false && a.isPostable !== false && a.isGroup !== true).map(a => ({
            id: a.id,
            name: `${a.code} · ${a.name}`,
            code: a.code,
            sortName: a.name,
            type: "account" as const,
            category: a.type,
            balance: Number(a.closingBalance ?? 0),
        }));
        const partyOptions = parties.filter(p => p.isActive !== false).map(p => ({
            id: p.id,
            name: `${p.name}${p.panNumber || p.pan || p.vatNumber ? ` (${p.panNumber || p.pan || p.vatNumber})` : ""}`,
            sortName: p.name,
            type: "party" as const,
            balance: Number(p.netFinancialExposure ?? p.tradeReceivableBalance ?? p.tradePayableBalance ?? 0),
        }));
        return [...accs, ...partyOptions].sort((a, b) => (a.sortName ?? a.name).localeCompare(b.sortName ?? b.name, undefined, { sensitivity: "base" }));
    }, [accounts, parties]);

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

    const updateLine = (id: string, updates: Partial<JournalLine>) => {
        window.lekhalyUnsavedChanges?.markDirty();
        setLines(lines.map(l => l.id === id ? { ...l, ...updates } : l));
    };

    const assignLedger = (line: JournalLine, id: string, opt?: LedgerOption) => {
        const oppositeTotal = lines.filter(candidate => candidate.id !== line.id && candidate.type !== line.type).reduce((sum, candidate) => sum + (Number(candidate.amount) || 0), 0);
        const sameSideTotal = lines.filter(candidate => candidate.id !== line.id && candidate.type === line.type).reduce((sum, candidate) => sum + (Number(candidate.amount) || 0), 0);
        const amount = line.amount.trim() ? line.amount : oppositeTotal > sameSideTotal ? (oppositeTotal - sameSideTotal).toFixed(2) : line.amount;
        if (opt?.type === "account") updateLine(line.id, { accountId: id, partyId: "", amount });
        else updateLine(line.id, { partyId: id, accountId: resolveAccountIdForParty(id), amount });
    };

    const buildPayload = (allowIncompleteDraft = false) => ({
        voucherType: "journal" as const,
        voucherDate: form.date.ad,
        voucherDateBs: form.date.bs,
        memo: lines[0]?.description || "",
        additionalNote: form.additionalNote,
        referenceNo: form.referenceNo,
        lines: lines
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
            })
    });

    const onSave = async (): Promise<boolean> => {
        setLoading(true);
        setError(null);
        setSuccess(null);
        try {
            let res: any;
            if (id) {
                res = await updateVoucherDraft(id, buildPayload(true) as any);
            } else {
                res = await createVoucherDraft(buildPayload(true) as any);
            }

            if (isOfflineQueuedResponse(res)) {
                setError(res.message);
                return false;
            }
            const savedId = id ?? res?.id ?? res?.voucherId ?? res?.data?.id;
            setSuccess("Draft saved.");
            if (!id && savedId) navigate(`/journals/create?id=${savedId}`, { replace: true });
            window.lekhalyUnsavedChanges?.clear();
            return true;
        } catch (e: any) {
            setError(e?.message ?? "Failed to save journal");
            return false;
        } finally {
            setLoading(false);
        }
    };
    useRegisterSaveDraftBeforeLeave(onSave);

    const onPost = async () => {
        if (!totals.balanced) { setError("Journal must be balanced before posting."); return; }
        setSending(true); setError(null); setSuccess(null);
        try {
            let res: any;
            if (id) {
                res = await updateVoucherDraft(id, buildPayload());
            } else {
                res = await createVoucherDraft(buildPayload());
            }
            if (isOfflineQueuedResponse(res)) {
                setError("Offline: draft saved locally. Go online to post.");
                return;
            }
            const savedId = res?.id ?? res?.voucherId ?? res?.data?.id ?? id;
            if (!savedId) throw new Error("Failed to save draft before posting.");
            await postVoucher(savedId);
            setSuccess("Journal posted successfully!");
            setTimeout(() => navigate("/journals"), 1500);
        } catch (e: any) {
            setError(e?.message ?? "Failed to post journal");
        } finally {
            setSending(false);
        }
    };

    const onPrint = () => {
        window.print();
    };

    const resolveAccountIdForParty = (partyId: string): string => {
        const party = parties.find(p => p.id === partyId);
        if (!party) return "";
        const configuredAccountId = party.type === "supplier" ? party.payableAccountId : party.receivableAccountId;
        if (configuredAccountId) return configuredAccountId;

        // Heuristic: Find specific control accounts
        // This should ideally be configuration-driven, but we fallback to name matching for now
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

    return (
        <div className="flex flex-col gap-6 p-4 md:p-8 font-sans transition-colors duration-300 relative min-h-full pb-12">
            <div className="flex flex-col gap-6">
                <JournalsBackButton navigate={navigate} />
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-xl shadow-indigo-500/20">
                            <BookOpen className="h-6 w-6" />
                        </div>
                        <div>
                            <h1 className="text-2xl font-bold italic tracking-tight text-slate-900 dark:text-slate-100 italic">Journal Voucher</h1>
                            <p className="text-xs text-muted-foreground mt-0.5 font-medium">Record a general ledger entry</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <Button variant="outline" size="sm" onClick={onPrint} className="rounded-xl border-indigo-300 text-indigo-600 hover:bg-indigo-50 dark:border-indigo-800 dark:text-indigo-400 h-9 px-4 gap-2"><Printer className="h-4 w-4" /> Print</Button>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setShowHistory(!showHistory)}
                            className={cn(
                                "rounded-xl border-slate-200 h-9 px-4 gap-2 transition-all",
                                showHistory && "bg-indigo-50 border-indigo-200 text-indigo-600"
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
                        {/* Header Info Panel */}
                        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/50 backdrop-blur-sm">
                            <div className="flex flex-wrap gap-12">
                                <div className="order-3 ml-auto w-[280px]">
                                    <DualDateInput
                                        ref={dateRef}
                                        label="Voucher Date"
                                        value={form.date}
                                        accentColor="bg-indigo-600"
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
                                        value={form.voucherNo === "NEW" ? nextJournalPreview : form.voucherNo}
                                        readOnly
                                        className="h-10 rounded-xl bg-slate-50 border-slate-200 font-mono font-bold text-indigo-600 dark:bg-slate-950 dark:border-slate-800 dark:text-indigo-400 text-center"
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
                                        className="h-10 rounded-xl border-slate-200 hover:border-indigo-400 focus:ring-indigo-500 dark:border-slate-800 dark:bg-slate-950 transition-all font-medium"
                                    />
                                    <div className="text-[9px] text-slate-400 italic px-1 pt-1">
                                        Press <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[8px] not-italic font-sans">Enter</kbd> to jump to items
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Entry Table Panel */}
                        <div className="rounded-3xl border border-slate-100 bg-white/50 dark:border-slate-800/50 dark:bg-slate-900/20 overflow-hidden backdrop-blur-sm">
                            <div className="overflow-x-auto scrollbar-none">
                                <table className="w-full text-left border-collapse min-w-[1000px]">
                                    <thead>
                                        <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
                                            <th className="px-6 py-4 text-[10px] font-black uppercase tracking-wider text-slate-400 w-[60px]">#</th>
                                            <th className="px-2 py-4 text-[10px] font-black uppercase tracking-wider text-slate-400 w-[80px]">D/C</th>
                                            <th className="px-2 py-4 text-[10px] font-black uppercase tracking-wider text-slate-400 w-[400px]">Account Detail</th>
                                            <th className="px-2 py-4 text-[10px] font-black uppercase tracking-wider text-slate-400 w-[180px]">Debit (To)</th>
                                            <th className="px-2 py-4 text-[10px] font-black uppercase tracking-wider text-slate-400 w-[180px]">Credit (From)</th>
                                            <th className="px-2 py-4 text-[10px] font-black uppercase tracking-wider text-slate-400">Short Note</th>
                                            <th className="px-6 py-4 w-[60px]"></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                                        <tr className="bg-white/30 dark:bg-transparent">
                                            <td colSpan={7} className="px-6 py-1.5">
                                                <div className="flex gap-4 text-[9px] text-slate-400 italic">
                                                    <span>Press <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[8px] not-italic font-sans">Space</kbd> to toggle D/C</span>
                                                    <span>Press <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[8px] not-italic font-sans">Shift + Enter</kbd> in Short Note to jump to Add. Notes</span>
                                                </div>
                                            </td>
                                        </tr>
                                        {lines.map((line, idx) => (
                                            <tr key={line.id} className="group hover:bg-slate-50/50 dark:hover:bg-indigo-900/5 transition-colors duration-200">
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
                                                        getTrailingDetail={(opt) => <LedgerBalanceText value={opt.balance ?? 0} />}
                                                        placeholder="Search Ledger..."
                                                        className="w-full"
                                                        placement="below"
                                                        buttonClassName="h-9 rounded-xl border-slate-200 bg-transparent hover:bg-white dark:border-slate-800 dark:hover:bg-slate-900 dark:text-slate-300"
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
                                                        placeholder="Short note..."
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
                                    </tbody>
                                    <tfoot className="bg-slate-50/30 dark:bg-slate-800/20">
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

                        {/* Narration Panel */}
                        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/50 mb-12">
                            <div className="space-y-4">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.15em] text-slate-400 dark:text-slate-500">
                                        <ArrowRightCircle className="h-3.5 w-3.5" />
                                        Additional Notes / Audit Trails
                                    </div>
                                </div>
                                <textarea
                                    ref={memoRef}
                                    value={form.additionalNote}
                                    onChange={(e) => setForm(f => ({ ...f, additionalNote: e.target.value }))}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" && (e.shiftKey || e.ctrlKey || e.metaKey)) {
                                            e.preventDefault();
                                            safeFocus(saveButtonRef.current);
                                        }
                                    }}
                                    placeholder="Internal notes, references, or audit details..."
                                    className="min-h-[120px] w-full rounded-2xl border-2 border-slate-100 bg-slate-50/30 p-5 text-sm outline-none ring-indigo-500/10 focus:border-indigo-500 focus:bg-white focus:ring-4 dark:border-slate-800 dark:bg-slate-950 dark:focus:bg-slate-950 dark:text-slate-300 transition-all font-medium leading-relaxed resize-none"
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
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Total Debit</span>
                            <div className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                                <MoneyText value={totals.dr} />
                            </div>
                        </div>
                        <div className="hidden md:block w-px h-10 bg-slate-100 dark:bg-slate-800" />
                        <div className="flex flex-col">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Total Credit</span>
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
                                    ? "bg-indigo-600 text-white hover:bg-indigo-700 hover:scale-105 active:scale-95 shadow-indigo-500/25"
                                    : "bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed opacity-50 shadow-none"
                            )}
                        >
                            <Send className="mr-2 h-4 w-4" />
                            {sending ? "Posting..." : "Post Journal"}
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
                            <div className="h-8 w-8 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center">
                                <History className="h-4 w-4 text-indigo-600" />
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
                                <div key={v.id} onClick={() => navigateWithUnsavedChangesGuard(() => navigate(`/vouchers/view/${v.id}`))} className="p-5 rounded-3xl border border-white bg-white shadow-sm hover:border-indigo-200 hover:shadow-xl hover:-translate-y-1 cursor-pointer transition-all duration-300 dark:bg-slate-800/50 dark:border-slate-700/50 dark:hover:border-indigo-500/50 dark:hover:bg-slate-800 group">
                                    <div className="flex justify-between items-start mb-3">
                                        <div className="flex flex-col">
                                            <span className="text-[10px] font-black text-indigo-600 bg-indigo-50 dark:bg-indigo-900/40 px-2.5 py-1 rounded-lg w-max mb-2 uppercase tracking-tight">#{v.voucherNumber || v.voucherNo || "DRAFT"}</span>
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


