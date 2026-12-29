"use client";

import * as React from "react";
import PageHeader from "@/components/app/page-header";
import { Input } from "@lekhaly/ui";
import { createParty, findPartyCreateDuplicates, PartyDuplicateWarning } from "@/lib/api/parties";
import { AccountRecord, listAccounts } from "@/lib/api/accounts";
import { listWithholdingTaxRules, type WithholdingTaxRule } from "@/lib/api/taxes";
import SearchableSelect from "@/components/app/searchable-select";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Save, UserPlus, Mail, Phone, MapPin, Hash } from "lucide-react";
import Link from "next/link";

export default function NewPartyPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const requestedType = searchParams.get("type");
    const initialType: "customer" | "supplier" | "both" = requestedType === "supplier" || requestedType === "both" ? requestedType : "customer";
    const [saving, setSaving] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    const [success, setSuccess] = React.useState<string | null>(null);
    const [duplicateWarnings, setDuplicateWarnings] = React.useState<PartyDuplicateWarning[]>([]);
    const [authoritativeDuplicateWarnings, setAuthoritativeDuplicateWarnings] = React.useState<PartyDuplicateWarning[] | null>(null);
    const [created, setCreated] = React.useState(false);
    const [counterpartAccounts, setCounterpartAccounts] = React.useState<AccountRecord[]>([]);
    const [counterpartAccountId, setCounterpartAccountId] = React.useState("");
    const [openingAccountsError, setOpeningAccountsError] = React.useState("");
    const [openingAccountsLoading, setOpeningAccountsLoading] = React.useState(true);
    const [openingAmounts, setOpeningAmounts] = React.useState({
        receivableAmount: "0",
        payableAmount: "0",
        customerAdvanceAmount: "0",
        supplierAdvanceAmount: "0",
    });

    const [form, setForm] = React.useState({
        name: "",
        type: initialType,
        receivableAccountId: "",
        payableAccountId: "",
        email: "",
        phone: "",
        address: "",
        panNo: "",
        vatNo: "",
        taxRegistrationStatus: "unknown" as "unknown" | "vat_registered" | "pan_registered" | "unregistered_business" | "unregistered_individual" | "foreign",
        tdsEligible: false,
        tdsPayableRuleId: "",
        tdsReceivableRuleId: "",
        creditDays: "",
        creditLimit: "",

    });
    const [controlAccounts, setControlAccounts] = React.useState<AccountRecord[]>([]);
    const [tdsRules, setTdsRules] = React.useState<WithholdingTaxRule[]>([]);
    React.useEffect(() => {
        Promise.all([listAccounts({ type: "asset", isActive: true, take: 100 }), listAccounts({ type: "liability", isActive: true, take: 100 })])
            .then(([assets, liabilities]) => setControlAccounts([...assets, ...liabilities].filter((a) => a.isPostable && !a.isGroup && (a.controlPurpose === "trade_receivable" || a.controlPurpose === "trade_payable"))))
            .catch(() => setControlAccounts([]));
        listAccounts({ isActive: true, take: 1000 })
            .then((accounts) => {
                const eligible = accounts.filter((account) =>
                    account.isPostable && !account.isGroup && account.controlPurpose === "general" &&
                    ["asset", "liability", "equity"].includes(account.type)
                );
                setCounterpartAccounts(eligible);
                if (eligible.length === 0) setOpeningAccountsError("No eligible balance-sheet counterpart account is available.");
            })
            .catch((err: unknown) => setOpeningAccountsError(err instanceof Error ? err.message : "Could not load opening-balance accounts."))
            .finally(() => setOpeningAccountsLoading(false));
        listWithholdingTaxRules({ isActive: true }).then(setTdsRules).catch(() => setTdsRules([]));
    }, []);
    React.useEffect(() => {
        let active = true;
        const timer = window.setTimeout(() => {
            void findPartyCreateDuplicates({ name: form.name, panNumber: form.panNo, vatNumber: form.vatNo })
                .then((warnings) => { if (active) setDuplicateWarnings(warnings); })
                .catch(() => { if (active) setDuplicateWarnings([]); });
        }, 400);
        return () => { active = false; window.clearTimeout(timer); };
    }, [form.name, form.panNo, form.vatNo]);

    const update = (key: keyof typeof form, value: any) => {
        setForm((prev) => ({ ...prev, [key]: value }));
    };
    const partyTypeLabel = form.type === "supplier" ? "Vendor" : form.type === "both" ? "Customer & Vendor" : "Customer";
    const partyTypeDescription = form.type === "supplier" ? "vendor" : form.type === "both" ? "customer and vendor" : "customer";
    const partyListPath = form.type === "supplier" ? "/vendors" : form.type === "both" ? "/parties" : "/customers";
    const hasOpeningBalance = Object.values(openingAmounts).some((amount) => Number(amount) > 0);

    const onSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.name.trim()) {
            setError("Party name is required.");
            return;
        }
        if (form.tdsEligible && form.type !== "customer" && !form.tdsPayableRuleId) { setError("Choose the TDS rule for vendor payments."); return; }
        if (form.tdsEligible && form.type !== "supplier" && !form.tdsReceivableRuleId) { setError("Choose the TDS rule for customer receipts."); return; }
        if (hasOpeningBalance && openingAccountsLoading) { setError("Opening-balance accounts are still loading. Try again."); return; }
        if (hasOpeningBalance && openingAccountsError) { setError(openingAccountsError); return; }
        if (hasOpeningBalance && !counterpartAccountId) { setError("Select the opening trial-balance counterpart account."); return; }

        setSaving(true);
        setError(null);
        try {
            const result = await createParty({
                name: form.name.trim(),
                type: form.type,
                receivableAccountId: form.receivableAccountId || undefined,
                payableAccountId: form.payableAccountId || undefined,
                email: form.email.trim() || undefined,
                phone: form.phone.trim() || undefined,
                address: form.address.trim() || undefined,
                panNumber: form.panNo.trim() || undefined,
                vatNumber: form.vatNo.trim() || undefined,
                taxRegistrationStatus: form.taxRegistrationStatus,
                tdsEligible: form.tdsEligible,
                tdsPayableRuleId: form.tdsPayableRuleId || null,
                tdsReceivableRuleId: form.tdsReceivableRuleId || null,
                creditDays: form.creditDays ? Number(form.creditDays) : undefined,
                creditLimit: form.creditLimit ? Number(form.creditLimit) : undefined,
                openingBalance: hasOpeningBalance ? {
                    counterpartAccountId,
                    receivableAmount: Number(openingAmounts.receivableAmount) || 0,
                    payableAmount: Number(openingAmounts.payableAmount) || 0,
                    customerAdvanceAmount: Number(openingAmounts.customerAdvanceAmount) || 0,
                    supplierAdvanceAmount: Number(openingAmounts.supplierAdvanceAmount) || 0,
                } : undefined,
            });
            const serverWarnings = Array.isArray(result.duplicateWarnings) ? result.duplicateWarnings : [];
            setAuthoritativeDuplicateWarnings(serverWarnings);
            setSuccess(`${partyTypeLabel} created successfully.`);
            if (serverWarnings.length > 0) {
                setCreated(true);
                return;
            }
            setTimeout(() => router.push(partyListPath), 1000);
        } catch (err: any) {
            setError(err?.message ?? `Failed to create ${partyTypeDescription}.`);
        } finally {
            setSaving(false);
        }
    };
    const visibleDuplicateWarnings = authoritativeDuplicateWarnings ?? duplicateWarnings;

    return (
        <div className="space-y-10">
            <PageHeader
                title={`Add New ${partyTypeLabel}`}
                description={`Register a ${partyTypeDescription} with their contact and billing information.`}
                actions={
                    <Link
                        href="/parties"
                        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        Back to Parties
                    </Link>
                }
            />

            <form onSubmit={onSubmit} className="max-w-4xl mx-auto">
                <div className="rounded-[2.5rem] border bg-card p-10 shadow-sm space-y-8 dark:border-slate-800">
                    <div className="flex items-center gap-4">
                        <div className="h-14 w-14 rounded-2xl bg-indigo-600 flex items-center justify-center text-white shadow-xl shadow-indigo-200 dark:shadow-none">
                            <UserPlus className="h-7 w-7" />
                        </div>
                        <div>
                            <div className="text-lg font-bold">{partyTypeLabel} Profile</div>
                            <div className="text-sm text-muted-foreground">Basic information and contact details.</div>
                        </div>
                    </div>

                    <div className="grid gap-8">
                        {visibleDuplicateWarnings.length > 0 && (
                            <div role="status" className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
                                <div className="font-bold text-amber-700">Possible duplicate party</div>
                                <ul className="mt-1 list-inside list-disc text-muted-foreground">
                                    {visibleDuplicateWarnings.map((warning) => <li key={warning.id}>{warning.name} ({warning.type === "supplier" ? "Vendor" : warning.type === "both" ? "Customer & Vendor" : "Customer"}) — matches {warning.reasons.join(", ")}</li>)}
                                </ul>
                                <div className="mt-1 text-xs">You can continue, but review the existing records to avoid duplicate registration.</div>
                            </div>
                        )}
                        {created && <div role="status" className="rounded-2xl border border-green-600/30 bg-green-600/5 p-4 text-sm">The party has been created. Duplicate matches are advisory only; no records were blocked or merged. <button type="button" className="ml-2 underline" onClick={() => router.push(partyListPath)}>Continue</button></div>}
                        <label className="space-y-2 text-sm"><span className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Party role</span><select value={form.type} onChange={(e) => { const type = e.target.value as typeof form.type; setForm((current) => ({ ...current, type, ...(type === "customer" ? { payableAccountId: "", tdsPayableRuleId: "" } : type === "supplier" ? { receivableAccountId: "", tdsReceivableRuleId: "" } : {}) })); setOpeningAmounts((current) => ({ ...current, ...(type === "customer" ? { payableAmount: "0", supplierAdvanceAmount: "0" } : type === "supplier" ? { receivableAmount: "0", customerAdvanceAmount: "0" } : {}) })); }} className="h-14 w-full rounded-2xl border bg-slate-50 px-3 dark:bg-slate-900"><option value="customer">Customer</option><option value="supplier">Vendor</option><option value="both">Customer and vendor</option></select></label>
                        {(form.type === "customer" || form.type === "both") && <label className="space-y-2 text-sm"><span className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Trade receivable account</span><select value={form.receivableAccountId} onChange={(e) => update("receivableAccountId", e.target.value)} className="h-14 w-full rounded-2xl border bg-slate-50 px-3 dark:bg-slate-900"><option value="">Use company default</option>{controlAccounts.filter((a) => a.controlPurpose === "trade_receivable").map((a) => <option key={a.id} value={a.id}>{a.code} â€” {a.name}</option>)}</select></label>}
                        {(form.type === "supplier" || form.type === "both") && <label className="space-y-2 text-sm"><span className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Trade payable account</span><select value={form.payableAccountId} onChange={(e) => update("payableAccountId", e.target.value)} className="h-14 w-full rounded-2xl border bg-slate-50 px-3 dark:bg-slate-900"><option value="">Use company default</option>{controlAccounts.filter((a) => a.controlPurpose === "trade_payable").map((a) => <option key={a.id} value={a.id}>{a.code} â€” {a.name}</option>)}</select></label>}
                        <label className="space-y-2 text-sm">
                            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Full Name *</span>
                            <Input
                                autoFocus
                                value={form.name}
                                onChange={(e) => update("name", e.target.value)}
                                placeholder="e.g. ABC Traders Pvt. Ltd."
                                className="h-14 rounded-2xl bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-base"
                                required
                            />
                        </label>

                        <div className="grid gap-8 sm:grid-cols-2">
                            <label className="space-y-2 text-sm">
                                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Phone Number</span>
                                <div className="relative">
                                    <Phone className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                                    <Input
                                        value={form.phone}
                                        onChange={(e) => update("phone", e.target.value)}
                                        placeholder="98XXXXXXXX"
                                        className="h-14 rounded-2xl pl-12 bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                                    />
                                </div>
                            </label>
                            <label className="space-y-2 text-sm">
                                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Email Address</span>
                                <div className="relative">
                                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                                    <Input
                                        type="email"
                                        value={form.email}
                                        onChange={(e) => update("email", e.target.value)}
                                        placeholder="contact@company.com"
                                        className="h-14 rounded-2xl pl-12 bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                                    />
                                </div>
                            </label>
                        </div>

                        <div className="grid gap-8 sm:grid-cols-2">
                            <label className="space-y-2 text-sm">
                                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">PAN Number</span>
                                <div className="relative">
                                    <Hash className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                                    <Input
                                        value={form.panNo}
                                        onChange={(e) => update("panNo", e.target.value)}
                                        placeholder="9-digit number"
                                        className="h-14 rounded-2xl pl-12 bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                                    />
                                </div>
                            </label>
                            <label className="space-y-2 text-sm">
                                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Billing Address</span>
                                <div className="relative">
                                    <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
                                    <Input
                                        value={form.address}
                                        onChange={(e) => update("address", e.target.value)}
                                        placeholder="City, Street, Building"
                                        className="h-14 rounded-2xl pl-12 bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                                    />
                                </div>
                            </label>
                        </div>
                        <div className="grid gap-8 sm:grid-cols-2">
                            <label className="space-y-2 text-sm"><span className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">VAT Number</span><Input value={form.vatNo} onChange={(e) => update("vatNo", e.target.value)} placeholder="VAT number if registered" className="h-14 rounded-2xl bg-slate-50 dark:bg-slate-900" /></label>
                            <label className="space-y-2 text-sm"><span className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Tax Registration Status</span><select value={form.taxRegistrationStatus} onChange={(e) => update("taxRegistrationStatus", e.target.value)} className="h-14 w-full rounded-2xl border bg-slate-50 px-3 dark:bg-slate-900"><option value="unknown">Not classified</option><option value="vat_registered">VAT registered</option><option value="pan_registered">PAN only</option><option value="unregistered_business">Unregistered business</option><option value="unregistered_individual">Unregistered individual</option><option value="foreign">Foreign party</option></select></label>
                            <div className="space-y-3 rounded-xl border p-3"><label className="flex cursor-pointer items-start gap-3 text-sm"><input type="checkbox" checked={form.tdsEligible} onChange={(e) => setForm((current) => ({ ...current, tdsEligible: e.target.checked, ...(e.target.checked ? {} : { tdsPayableRuleId: "", tdsReceivableRuleId: "" }) }))} className="mt-0.5 h-4 w-4 accent-primary" /><span><span className="block font-semibold">Apply TDS to this party</span><span className="text-xs text-muted-foreground">Choose the rule to use when paying this vendor or receiving from this customer.</span></span></label>{form.tdsEligible && (form.type === "supplier" || form.type === "both") && <label className="block space-y-1 text-sm font-medium">Vendor payments<SearchableSelect<WithholdingTaxRule> valueId={form.tdsPayableRuleId} options={tdsRules.filter((rule) => rule.direction === "withheld_by_company" && (rule.appliesTo === "payment" || rule.appliesTo === "both"))} onChange={(id) => update("tdsPayableRuleId", id)} getLabel={(rule) => `${rule.name} (${rule.rate}%)`} getDetail={(rule) => rule.code} placeholder="Search vendor TDS rules…" emptyText="No active vendor payment rules" className="mt-1" /></label>}{form.tdsEligible && (form.type === "customer" || form.type === "both") && <label className="block space-y-1 text-sm font-medium">Customer receipts<SearchableSelect<WithholdingTaxRule> valueId={form.tdsReceivableRuleId} options={tdsRules.filter((rule) => rule.direction === "withheld_from_company" && (rule.appliesTo === "receipt" || rule.appliesTo === "both"))} onChange={(id) => update("tdsReceivableRuleId", id)} getLabel={(rule) => `${rule.name} (${rule.rate}%)`} getDetail={(rule) => rule.code} placeholder="Search customer TDS rules…" emptyText="No active customer receipt rules" className="mt-1" /></label>}</div>
                            <label className="space-y-2 text-sm"><span className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Credit Days</span><Input type="number" min="0" value={form.creditDays} onChange={(e) => update("creditDays", e.target.value)} placeholder="Optional" className="h-14 rounded-2xl bg-slate-50 dark:bg-slate-900" /></label>
                            <label className="space-y-2 text-sm"><span className="text-xs font-bold text-slate-500 uppercase tracking-wider ml-1">Credit Limit</span><Input type="number" min="0" step="0.01" value={form.creditLimit} onChange={(e) => update("creditLimit", e.target.value)} placeholder="Optional" className="h-14 rounded-2xl bg-slate-50 dark:bg-slate-900" /></label>
                        </div>
                        <section className="space-y-4 rounded-2xl border p-5">
                            <div>
                                <h2 className="font-semibold">Opening Balance (optional)</h2>
                                <p className="mt-1 text-xs text-muted-foreground">The opening date uses the party's creation date, or the fiscal-year start when needed; the reference is generated automatically. Amounts are in company base currency. Leave them at 0 to skip an opening balance.</p>
                            </div>
                            {hasOpeningBalance && openingAccountsError && <p role="alert" className="text-sm text-destructive">{openingAccountsError}</p>}
                            {hasOpeningBalance && <label className="block space-y-2 text-sm">
                                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Opening trial-balance counterpart</span>
                                <select value={counterpartAccountId} onChange={(event) => setCounterpartAccountId(event.target.value)} className="h-14 w-full rounded-2xl border bg-slate-50 px-3 dark:bg-slate-900">
                                    <option value="">Select balance-sheet account</option>
                                    {counterpartAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}
                                </select>
                            </label>}
                            <div className="grid gap-4 sm:grid-cols-2">
                                {(form.type === "customer" || form.type === "both") && <>
                                    <label className="space-y-2 text-sm">Trade receivable amount<Input type="number" min="0" step="0.01" value={openingAmounts.receivableAmount} onChange={(event) => setOpeningAmounts((current) => ({ ...current, receivableAmount: event.target.value }))} /></label>
                                    <label className="space-y-2 text-sm">Customer advance amount<Input type="number" min="0" step="0.01" value={openingAmounts.customerAdvanceAmount} onChange={(event) => setOpeningAmounts((current) => ({ ...current, customerAdvanceAmount: event.target.value }))} /></label>
                                </>}
                                {(form.type === "supplier" || form.type === "both") && <>
                                    <label className="space-y-2 text-sm">Trade payable amount<Input type="number" min="0" step="0.01" value={openingAmounts.payableAmount} onChange={(event) => setOpeningAmounts((current) => ({ ...current, payableAmount: event.target.value }))} /></label>
                                    <label className="space-y-2 text-sm">Vendor advance amount<Input type="number" min="0" step="0.01" value={openingAmounts.supplierAdvanceAmount} onChange={(event) => setOpeningAmounts((current) => ({ ...current, supplierAdvanceAmount: event.target.value }))} /></label>
                                </>}
                            </div>
                        </section>
                    </div>

                    <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 border-t dark:border-slate-800">
                        <div className="text-sm">
                            {error ? (
                                <div className="text-red-600 font-medium animate-in fade-in slide-in-from-left-2">
                                    âš ï¸ {error}
                                </div>
                            ) : success ? (
                                <div className="text-emerald-600 font-medium animate-in fade-in slide-in-from-left-2">
                                    âœ… {success}
                                </div>
                            ) : null}
                        </div>

                        <div className="flex items-center gap-3 w-full sm:w-auto">
                            <Link
                                href="/parties"
                                className="flex-1 sm:flex-initial h-14 px-8 rounded-2xl border-2 border-slate-200 dark:border-slate-800 flex items-center justify-center font-bold text-sm hover:bg-slate-50 dark:hover:bg-slate-900 transition-all font-mono"
                            >
                                CANCEL
                            </Link>
                            <button
                                type="submit"
                                disabled={saving || created}
                                className="flex-1 sm:flex-initial h-14 px-10 rounded-2xl bg-indigo-600 text-white shadow-xl shadow-indigo-200 dark:shadow-none flex items-center justify-center gap-2 font-bold text-sm hover:bg-indigo-700 transition-all active:scale-95 disabled:opacity-70 font-mono"
                            >
                                {saving ? (
                                    <>
                                        <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        SAVING...
                                    </>
                                ) : (
                                    <>
                                        <Save className="h-5 w-5" />
                                        CREATE CUSTOMER
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            </form>
        </div>
    );
}
