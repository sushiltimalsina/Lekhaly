"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Calculator, ChevronDown, ChevronRight, Pencil, Plus, Save, ShieldCheck, Trash2, X, ToggleLeft, ToggleRight, Library, LockKeyhole, CheckCircle2 } from "lucide-react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@lekhaly/ui";
import { listAccounts, type AccountRecord } from "@/lib/api/accounts";
import { updateCompany } from "@/lib/api/auth";
import AddAccountGroupDialog from "@/components/app/add-account-group-dialog";
import SearchableSelect from "@/components/app/searchable-select";
import { archiveWithholdingTaxRule as archiveTdsRule, createTax, createWithholdingTaxRule, deleteTax, listTaxes, listWithholdingTaxRules, updateTax, updateWithholdingTaxRule, type TaxCodeInput, type WithholdingTaxRule, type WithholdingTaxRuleInput } from "@/lib/api/taxes";

type TaxCode = TaxCodeInput & { id: string; isActive?: boolean };
const empty: TaxCodeInput = { name: "", rate: 13, treatment: "standard", legalReference: "", isInclusive: false, isActive: false, inputTaxAccountId: "", outputTaxAccountId: "" };
const emptyRule: WithholdingTaxRuleInput = { code: "", name: "", appliesTo: "payment", direction: "withheld_by_company", calculationBase: "net_before_vat", triggerEvent: "payment", legalReference: "", applicableCategories: [], rate: 0, threshold: 0, effectiveFrom: new Date().toISOString().slice(0, 10), effectiveTo: null, payableAccountId: "", receivableAccountId: "", isActive: false };

export function TaxConfigurationPanel({ taxRegistrationStatus = "unknown", initialTdsEnabled = false, initialPayableAccountId = "", initialReceivableAccountId = "" }: { taxRegistrationStatus?: string | null; initialTdsEnabled?: boolean; initialPayableAccountId?: string | null; initialReceivableAccountId?: string | null }) {
  const [codes, setCodes] = React.useState<TaxCode[]>([]);
  const [rules, setRules] = React.useState<WithholdingTaxRule[]>([]);
  const [accounts, setAccounts] = React.useState<AccountRecord[]>([]);
  const [draft, setDraft] = React.useState<TaxCodeInput>(empty);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  const [ruleOpen, setRuleOpen] = React.useState(false);
  const [ruleDraft, setRuleDraft] = React.useState<WithholdingTaxRuleInput>(emptyRule);
  const [editingRule, setEditingRule] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [ruleLoadError, setRuleLoadError] = React.useState("");
  const [sectionExpanded, setSectionExpanded] = React.useState(false);
  const [tdsEnabled, setTdsEnabled] = React.useState(initialTdsEnabled);
  const [tdsSetupExpanded, setTdsSetupExpanded] = React.useState(false);
  const [tdsPayableAccountId, setTdsPayableAccountId] = React.useState(initialPayableAccountId ?? "");
  const [tdsReceivableAccountId, setTdsReceivableAccountId] = React.useState(initialReceivableAccountId ?? "");
  const [tdsSettingsBusy, setTdsSettingsBusy] = React.useState(false);
  const [accountCreateType, setAccountCreateType] = React.useState<"asset" | "liability">("liability");
  const [accountCreateOpen, setAccountCreateOpen] = React.useState(false);
  const syncedRegistrationStatus = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!open && !ruleOpen) return;
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); setRuleOpen(false); } };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener("keydown", onKeyDown); };
  }, [open, ruleOpen]);

  const refresh = React.useCallback(async () => {
    let [taxRows, accountRows] = await Promise.all([listTaxes({ take: 1000 }), listAccounts({ isActive: true, take: 1000 })]);
    const rows = Array.isArray(taxRows) ? taxRows : taxRows?.items ?? [];
    if (syncedRegistrationStatus.current !== taxRegistrationStatus) {
      const vatRegistered = taxRegistrationStatus === "vat_registered";
      const vatCode = rows.find((code: TaxCode) => code.name.trim().toLowerCase() === "vat 13%" && Number(code.rate) === 13);
      const accountList = Array.isArray(accountRows) ? accountRows : [];
      const inputAccount = accountList.find((account: AccountRecord) => account.isActive !== false && account.isPostable !== false && account.isGroup !== true && account.type === "asset" && /vat.*(receivable|input)|(?:receivable|input).*vat/i.test(account.name));
      const outputAccount = accountList.find((account: AccountRecord) => account.isActive !== false && account.isPostable !== false && account.isGroup !== true && account.type === "liability" && /vat.*(payable|output)|(?:payable|output).*vat/i.test(account.name));
      if (vatCode) {
        const inputTaxAccountId = vatCode.inputTaxAccountId || inputAccount?.id;
        const outputTaxAccountId = vatCode.outputTaxAccountId || outputAccount?.id;
        const canEnable = Boolean(inputTaxAccountId && outputTaxAccountId);
        await updateTax(vatCode.id, {
          ...(inputTaxAccountId ? { inputTaxAccountId } : {}),
          ...(outputTaxAccountId ? { outputTaxAccountId } : {}),
          isActive: vatRegistered && canEnable,
        });
        if (vatRegistered && !canEnable) setMessage("VAT 13% is configured but remains disabled until you map both VAT input and output ledger accounts.");
      } else if (vatRegistered) {
        if (inputAccount && outputAccount) {
          await createTax({ name: "VAT 13%", rate: 13, isInclusive: false, isActive: true, inputTaxAccountId: inputAccount.id, outputTaxAccountId: outputAccount.id });
        } else {
          await createTax({ name: "VAT 13%", rate: 13, isInclusive: false, isActive: false });
          setMessage("VAT 13% was added but remains disabled until you map both VAT input and output ledger accounts.");
        }
      }
      const inactiveDefaultNames = new Set(["digital service tax (dst) 2%", "excise duty", "customs duty (import/export duties)", "other indirect taxes/fees"]);
      for (const code of rows as TaxCode[]) {
        if (code.isActive && inactiveDefaultNames.has(code.name.trim().toLowerCase())) await updateTax(code.id, { isActive: false });
      }
      syncedRegistrationStatus.current = taxRegistrationStatus ?? "unknown";
      taxRows = await listTaxes({ take: 1000 });
    }
    setCodes(Array.isArray(taxRows) ? taxRows : taxRows?.items ?? []);
    setAccounts(Array.isArray(accountRows) ? accountRows : []);
    try {
      const ruleRows = await listWithholdingTaxRules();
      setRules(Array.isArray(ruleRows) ? ruleRows : []);
      setRuleLoadError("");
    } catch (error: any) {
      setRules([]);
      setRuleLoadError(error?.message === "Internal server error" ? "The local database is missing the TDS schema migration. VAT configuration remains available; TDS rules will work after that migration is applied." : error?.message ?? "TDS rules are unavailable. Apply the pending TDS database migration to enable them.");
    }
  }, [taxRegistrationStatus]);
  React.useEffect(() => { void refresh().catch((error) => setMessage(error?.message ?? "Could not load tax configuration.")); }, [refresh]);
  React.useEffect(() => {
    setTdsEnabled(initialTdsEnabled);
    setTdsPayableAccountId(initialPayableAccountId ?? "");
    setTdsReceivableAccountId(initialReceivableAccountId ?? "");
  }, [initialTdsEnabled, initialPayableAccountId, initialReceivableAccountId]);

  const startEdit = (code: TaxCode) => {
    setDraft({ name: code.name, rate: Number(code.rate), treatment: code.treatment ?? "standard", legalReference: code.legalReference ?? "", isInclusive: Boolean(code.isInclusive), isActive: code.isActive !== false, inputTaxAccountId: code.inputTaxAccountId ?? "", outputTaxAccountId: code.outputTaxAccountId ?? "" });
    setEditing(code.id); setOpen(true); setMessage("");
  };
  const reset = () => { setDraft(empty); setEditing(null); setMessage(""); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim() || !Number.isFinite(Number(draft.rate)) || Number(draft.rate) < 0 || Number(draft.rate) > 100) { setMessage("Enter a tax name and a valid rate from 0 to 100%."); return; }
    setBusy(true); setMessage("");
    try {
      const body = { ...draft, name: draft.name.trim(), rate: Number(draft.rate), isActive: Boolean(draft.isActive), inputTaxAccountId: draft.inputTaxAccountId || undefined, outputTaxAccountId: draft.outputTaxAccountId || undefined };
      if (editing) await updateTax(editing, body); else await createTax(body);
      await refresh(); reset(); setOpen(false);
    } catch (error: any) { setMessage(error?.message ?? "Could not save the tax code."); } finally { setBusy(false); }
  };
  const toggleTaxCode = async (code: TaxCode) => {
    if (code.name.trim().toLowerCase() === "vat 13%" && taxRegistrationStatus !== "vat_registered") return;
    const isActive = code.isActive === false;
    setBusy(true); setMessage("");
    try { await updateTax(code.id, { isActive }); await refresh(); }
    catch (error: any) { setMessage(error?.message ?? "Could not update the tax code status."); }
    finally { setBusy(false); }
  };
  const removeTaxCode = async (code: TaxCode) => {
    if (!window.confirm(`Delete tax code "${code.name}"? It will be disabled and retained for historical records.`)) return;
    setBusy(true); setMessage("");
    try { await deleteTax(code.id); await refresh(); }
    catch (error: any) { setMessage(error?.message ?? "Could not delete the tax code."); }
    finally { setBusy(false); }
  };
  const editRule = (rule: WithholdingTaxRule) => {
    setRuleDraft({ code: rule.code, name: rule.name, appliesTo: rule.appliesTo, direction: rule.direction, calculationBase: rule.calculationBase, triggerEvent: rule.triggerEvent ?? "payment", legalReference: rule.legalReference ?? "", applicableCategories: rule.applicableCategories ?? [], rate: Number(rule.rate), threshold: Number(rule.threshold), effectiveFrom: rule.effectiveFrom.slice(0, 10), effectiveTo: rule.effectiveTo?.slice(0, 10) ?? null, payableAccountId: rule.payableAccountId ?? "", receivableAccountId: rule.receivableAccountId ?? "", isActive: rule.isActive });
    setEditingRule(rule.id); setRuleOpen(true); setMessage("");
  };
  const saveRule = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const body = { ...ruleDraft, code: ruleDraft.code.trim().toUpperCase(), name: ruleDraft.name.trim(), payableAccountId: ruleDraft.payableAccountId || null, receivableAccountId: ruleDraft.receivableAccountId || null, effectiveFrom: `${ruleDraft.effectiveFrom}T00:00:00.000Z`, effectiveTo: ruleDraft.effectiveTo ? `${ruleDraft.effectiveTo}T23:59:59.999Z` : null };
      if (editingRule) await updateWithholdingTaxRule(editingRule, body); else await createWithholdingTaxRule(body);
      await refresh(); setRuleDraft(emptyRule); setEditingRule(null); setRuleOpen(false);
    } catch (error: any) { setMessage(error?.message ?? "Could not save the TDS rule."); } finally { setBusy(false); }
  };
  const saveTdsSettings = async (enable = tdsEnabled) => {
    if (enable && (!tdsPayableAccountId || !tdsReceivableAccountId)) {
      setMessage("Choose both a TDS payable liability account and a TDS receivable asset account before enabling TDS.");
      return;
    }
    setTdsSettingsBusy(true); setMessage("");
    try {
      const updated = await updateCompany({ tdsEnabled: enable, tdsPayableAccountId: tdsPayableAccountId || null, tdsReceivableAccountId: tdsReceivableAccountId || null });
      setTdsEnabled(Boolean(updated?.tdsEnabled));
      setTdsSetupExpanded(false);
      setTdsPayableAccountId(updated?.tdsPayableAccountId ?? tdsPayableAccountId);
      setTdsReceivableAccountId(updated?.tdsReceivableAccountId ?? tdsReceivableAccountId);
      setMessage(enable ? "TDS is enabled for this company." : "TDS is disabled. Posted withholding history remains available.");
      await refresh();
    } catch (error: any) { setMessage(error?.message ?? "Could not save company TDS settings."); }
    finally { setTdsSettingsBusy(false); }
  };
  const activateRule = async (rule: WithholdingTaxRule) => {
    setBusy(true); setMessage("");
    try {
      await updateWithholdingTaxRule(rule.id, {
        code: rule.code, name: rule.name, appliesTo: rule.appliesTo, direction: rule.direction,
        calculationBase: rule.calculationBase, triggerEvent: rule.triggerEvent ?? "payment",
        legalReference: rule.legalReference ?? "", applicableCategories: rule.applicableCategories ?? [],
        rate: Number(rule.rate), threshold: Number(rule.threshold),
        effectiveFrom: rule.effectiveFrom, effectiveTo: rule.effectiveTo ?? null,
        payableAccountId: rule.payableAccountId ?? null, receivableAccountId: rule.receivableAccountId ?? null,
        isActive: true,
      });
      await refresh();
      setMessage(`Rule ${rule.code} is active for its configured effective period.`);
    } catch (error: any) { setMessage(error?.message ?? "Could not activate this rule."); }
    finally { setBusy(false); }
  };
  const archiveRule = async (rule: WithholdingTaxRule) => {
    if (!window.confirm(`Archive TDS rule “${rule.code} · ${rule.name}”?`)) return;
    setBusy(true); setMessage("");
    try { await archiveTdsRule(rule.id); await refresh(); }
    catch (error: any) { setMessage(error?.message ?? "Could not archive the TDS rule."); }
    finally { setBusy(false); }
  };
  const taxAccounts = accounts.filter((account) => account.isPostable !== false && account.isGroup !== true);
  const accountName = (id?: string) => id ? accounts.find((account) => account.id === id)?.name ?? "Unmapped" : "Not mapped";
  const openLedgerAccount = (type: "asset" | "liability") => { setAccountCreateType(type); setAccountCreateOpen(true); };
  const handleLedgerAccountCreated = async (created: AccountRecord) => {
    setAccounts((current) => [...current.filter((account) => account.id !== created.id), created]);
    if (accountCreateType === "liability") setTdsPayableAccountId(created.id);
    else setTdsReceivableAccountId(created.id);
    setMessage(`${created.code} · ${created.name} added and selected. Save mappings to enable TDS.`);
  };

  return <Card className="glass-card overflow-hidden">
    <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
      <button type="button" aria-expanded={sectionExpanded} onClick={() => setSectionExpanded((value) => !value)} className="flex min-w-0 flex-1 items-start gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        {sectionExpanded ? <ChevronDown className="mt-3 h-5 w-5 shrink-0 text-muted-foreground" /> : <ChevronRight className="mt-3 h-5 w-5 shrink-0 text-muted-foreground" />}
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Calculator className="h-5 w-5" /></span>
        <span className="min-w-0"><CardTitle>Tax Configuration</CardTitle><CardDescription className="mt-1">Manage VAT codes and their input/output ledger accounts used by invoice calculations and VAT reporting.</CardDescription></span>
      </button>
      <div className="flex shrink-0 items-center gap-2"><Button type="button" onClick={() => { setSectionExpanded(true); reset(); setDraft(empty); setOpen(true); }}><Plus className="mr-2 h-4 w-4" />Add Tax Code</Button></div>
    </CardHeader>
    {sectionExpanded && <CardContent className="space-y-4">
      {message && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{message}</p>}
      {open && createPortal(<div className="fixed inset-0 z-[10000] grid place-items-center bg-black/40 p-4 backdrop-blur-md animate-in fade-in duration-200" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { reset(); setOpen(false); } }}>
        <form role="dialog" aria-modal="true" aria-labelledby="tax-code-dialog-title" onSubmit={(event) => void save(event)} className="max-h-[90vh] w-full max-w-2xl space-y-5 overflow-y-auto rounded-3xl border border-border bg-background p-6 text-foreground shadow-2xl animate-in zoom-in-95 duration-200">
          <div className="flex items-start justify-between gap-4"><div><h3 id="tax-code-dialog-title" className="text-xl font-semibold">{editing ? "Edit Tax Code" : "Add Tax Code"}</h3><p className="mt-1 text-sm text-muted-foreground">Set the tax rate, ledger mapping, and whether this code is enabled.</p></div><Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={() => { reset(); setOpen(false); }}><X className="h-4 w-4" /></Button></div>
          {message && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{message}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium">Tax code name<Input value={draft.name} onChange={(event) => setDraft((value) => ({ ...value, name: event.target.value }))} placeholder="VAT 13%" required /></label>
            <label className="space-y-1 text-sm font-medium">Rate (%)<Input type="number" min="0" max="100" step="0.01" value={draft.rate} onChange={(event) => setDraft((value) => ({ ...value, rate: Number(event.target.value) }))} required /></label>
            <label className="space-y-1 text-sm font-medium">VAT Treatment<select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={draft.treatment ?? "standard"} onChange={(event) => { const treatment = event.target.value as NonNullable<TaxCodeInput["treatment"]>; setDraft((value) => ({ ...value, treatment, rate: treatment === "standard" ? value.rate : 0 })); }}><option value="standard">Standard rated</option><option value="zero_rated">Zero rated</option><option value="exempt">Exempt</option></select></label>
            <label className="space-y-1 text-sm font-medium">Verified legal reference<Input value={draft.legalReference ?? ""} onChange={(event) => setDraft((value) => ({ ...value, legalReference: event.target.value }))} placeholder="Add the verified reference for this treatment" /></label>
            <label className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm"><input type="checkbox" checked={Boolean(draft.isInclusive)} onChange={(event) => setDraft((value) => ({ ...value, isInclusive: event.target.checked }))} className="h-4 w-4 accent-primary" />Tax included in entered price</label>
            <label className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm"><input type="checkbox" checked={Boolean(draft.isActive)} disabled={draft.name.trim().toLowerCase() === "vat 13%" && taxRegistrationStatus !== "vat_registered"} onChange={(event) => setDraft((value) => ({ ...value, isActive: event.target.checked }))} className="h-4 w-4 accent-primary" />Enable this tax code{draft.name.trim().toLowerCase() === "vat 13%" && taxRegistrationStatus !== "vat_registered" ? " · VAT registration required" : ""}</label>
            <label className="space-y-1 text-sm font-medium">Input Tax Account<select value={draft.inputTaxAccountId ?? ""} onChange={(event) => setDraft((value) => ({ ...value, inputTaxAccountId: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Not mapped</option>{taxAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} � {account.name}</option>)}</select></label>
            <label className="space-y-1 text-sm font-medium">Output Tax Account<select value={draft.outputTaxAccountId ?? ""} onChange={(event) => setDraft((value) => ({ ...value, outputTaxAccountId: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Not mapped</option>{taxAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} � {account.name}</option>)}</select></label>
          </div>
          <div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" onClick={() => { reset(); setOpen(false); }}>Cancel</Button><Button type="submit" disabled={busy || !ruleDraft.legalReference?.trim()}><Save className="mr-2 h-4 w-4" />{busy ? "Saving�" : editing ? "Save Changes" : "Create Tax Code"}</Button></div>
        </form>
      </div>, document.body)}
      {codes.length ? <div className="overflow-x-auto rounded-xl border"><table className="w-full min-w-[760px] text-sm"><thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">Tax Code</th><th className="px-4 py-3 text-right">Rate</th><th className="px-4 py-3">Input Tax Account</th><th className="px-4 py-3">Output Tax Account</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody>{codes.map((code) => { const requiresVatRegistration = code.name.trim().toLowerCase() === "vat 13%" && taxRegistrationStatus !== "vat_registered"; return <tr key={code.id} className="border-t"><td className="px-4 py-3 font-semibold">{code.name}{code.isInclusive ? <span className="ml-2 text-xs font-normal text-muted-foreground">Inclusive</span> : null}</td><td className="px-4 py-3 text-right tabular-nums">{Number(code.rate).toLocaleString()}%</td><td className="px-4 py-3">{accountName(code.inputTaxAccountId)}</td><td className="px-4 py-3">{accountName(code.outputTaxAccountId)}</td><td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${code.isActive === false ? "bg-muted text-muted-foreground" : "bg-emerald-500/10 text-emerald-700"}`}>{code.isActive === false ? "Disabled" : "Active"}</span></td><td className="px-4 py-3"><div className="flex justify-end gap-2"><Button type="button" size="sm" variant="outline" onClick={() => startEdit(code)}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit</Button><Button type="button" size="sm" variant="outline" onClick={() => void toggleTaxCode(code)} disabled={busy || requiresVatRegistration}>{requiresVatRegistration ? "VAT Registration Required" : code.isActive === false ? "Enable" : "Disable"}</Button><Button type="button" variant="ghost" size="icon" aria-label={`Delete tax code ${code.name}`} title="Delete tax code" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => void removeTaxCode(code)} disabled={busy}><Trash2 className="h-4 w-4" /></Button></div></td></tr>; })}</tbody></table></div> : <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No tax codes have been configured yet.</div>}
      <p className="text-xs text-muted-foreground">Tax rules are company-scoped. Editing a code changes future calculations; posted voucher values are retained in their original records.</p>
      <section className="space-y-4 border-t pt-5" aria-labelledby="tds-title">
        <div className="flex flex-wrap items-start justify-between gap-4"><div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5" /></span><div><h3 id="tds-title" className="font-semibold">Withholding Tax (TDS)</h3><p className="mt-1 text-sm text-muted-foreground">Company mappings, approved rules, and withholding controls.</p></div></div><Button type="button" variant={tdsEnabled ? "outline" : "default"} disabled={tdsSettingsBusy || Boolean(ruleLoadError)} onClick={() => tdsEnabled ? void saveTdsSettings(false) : setTdsSetupExpanded(true)}>{tdsEnabled ? <ToggleRight className="mr-2 h-4 w-4" /> : <ToggleLeft className="mr-2 h-4 w-4" />}{tdsSettingsBusy ? "Saving…" : tdsEnabled ? "Disable TDS" : tdsSetupExpanded ? "Setup in progress" : "Enable TDS"}</Button></div>
        {!tdsEnabled && !tdsSetupExpanded && <div className="flex items-start gap-3 rounded-xl border border-dashed bg-muted/20 p-4 text-sm"><LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><p><strong>TDS setup is hidden.</strong> Posted withholding history remains available. Enabling or disabling TDS does not alter historical postings.</p></div>}
        {(tdsEnabled || tdsSetupExpanded) && <div className="space-y-4 rounded-2xl border bg-card/40 p-4">
          <div><h4 className="font-semibold">Company control accounts</h4><p className="mt-1 text-sm text-muted-foreground">Set the default payable and receivable mappings before adding rules.</p></div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5"><label htmlFor="tds-payable-account" className="text-sm font-medium">TDS payable · liability</label><div className="flex flex-col gap-2 sm:flex-row"><SearchableSelect<AccountRecord> className="min-w-0 flex-1" value={tdsPayableAccountId} options={taxAccounts.filter((account) => account.type === "liability")} onChange={(id) => setTdsPayableAccountId(id)} getLabel={(account) => `${account.code} · ${account.name}`} placeholder="Search liability accounts..." emptyText="No eligible liability accounts found" buttonClassName="h-11 w-full rounded-lg border border-input bg-background px-3" menuZIndex={10020} placement="below" /><Button type="button" className="shrink-0 bg-emerald-600 text-white shadow-sm hover:bg-emerald-700" onClick={() => openLedgerAccount("liability")}><Plus className="mr-1.5 h-4 w-4" />Add ledger</Button></div></div>
            <div className="space-y-1.5"><label htmlFor="tds-receivable-account" className="text-sm font-medium">TDS receivable · asset</label><div className="flex flex-col gap-2 sm:flex-row"><SearchableSelect<AccountRecord> className="min-w-0 flex-1" value={tdsReceivableAccountId} options={taxAccounts.filter((account) => account.type === "asset")} onChange={(id) => setTdsReceivableAccountId(id)} getLabel={(account) => `${account.code} · ${account.name}`} placeholder="Search asset accounts..." emptyText="No eligible asset accounts found" buttonClassName="h-11 w-full rounded-lg border border-input bg-background px-3" menuZIndex={10020} placement="below" /><Button type="button" className="shrink-0 bg-emerald-600 text-white shadow-sm hover:bg-emerald-700" onClick={() => openLedgerAccount("asset")}><Plus className="mr-1.5 h-4 w-4" />Add ledger</Button></div></div>
            <div className="space-y-1.5"><label htmlFor="tds-receivable-account" className="text-sm font-medium">TDS receivable · asset</label><div className="flex gap-2"><select id="tds-receivable-account" value={tdsReceivableAccountId} onChange={(event) => setTdsReceivableAccountId(event.target.value)} className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3"><option value="">Select asset account</option>{taxAccounts.filter((account) => account.type === "asset").map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select><Button type="button" variant="outline" className="shrink-0" onClick={() => openLedgerAccount("asset")}><Plus className="mr-1.5 h-4 w-4" />Add ledger</Button></div></div>
          </div>
          <div className="flex justify-end"><Button type="button" disabled={tdsSettingsBusy || !tdsPayableAccountId || !tdsReceivableAccountId} onClick={() => void saveTdsSettings(true)}><Save className="mr-2 h-4 w-4" />Save mappings and enable</Button></div>
        </div>}
        {tdsEnabled && <div className="grid gap-3 md:grid-cols-2"><div className="rounded-xl border border-dashed p-4"><div className="flex items-center gap-2 font-medium"><Library className="h-4 w-4 text-primary" />Verified template library</div><p className="mt-2 text-sm text-muted-foreground">No verified templates are currently available. No rates or legal rules are prefilled.</p></div><div className="rounded-xl border bg-primary/5 p-4"><div className="flex items-center gap-2 font-medium"><ShieldCheck className="h-4 w-4 text-primary" />Custom rule review</div><p className="mt-2 text-sm text-muted-foreground">New rules require a legal reference and remain inactive until an administrator activates them.</p></div></div>}
        {tdsEnabled && <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4 text-primary" />Company TDS rules</h3><p className="mt-1 text-sm text-muted-foreground">Review applicability and effective dates before activating a rule.</p></div><Button type="button" variant="outline" disabled={Boolean(ruleLoadError) || !tdsPayableAccountId || !tdsReceivableAccountId} onClick={() => { setRuleDraft({ ...emptyRule, payableAccountId: tdsPayableAccountId, receivableAccountId: tdsReceivableAccountId }); setEditingRule(null); setRuleOpen(true); }}><Plus className="mr-2 h-4 w-4" />Add custom rule</Button></div>
        {ruleLoadError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">TDS setup unavailable: {ruleLoadError}</p>}
        {ruleOpen && createPortal(<div className="fixed inset-0 z-[10000] grid place-items-center bg-black/40 p-4 backdrop-blur-md animate-in fade-in duration-200" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRuleOpen(false); }}><form role="dialog" aria-modal="true" aria-labelledby="tds-rule-dialog-title" onSubmit={(event) => void saveRule(event)} className="grid max-h-[90vh] w-full max-w-3xl gap-4 overflow-y-auto rounded-2xl border border-border bg-background p-5 text-foreground shadow-2xl animate-in zoom-in-95 duration-200 sm:grid-cols-2"><div className="flex items-start justify-between gap-4 sm:col-span-2"><div><h3 id="tds-rule-dialog-title" className="text-lg font-bold">{editingRule ? "Edit TDS Rule" : "Add TDS Rule"}</h3><p className="mt-1 text-sm text-muted-foreground">Configure the withholding rule, rate, threshold, and ledger mapping.</p></div><Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={() => setRuleOpen(false)}><X className="h-4 w-4" /></Button></div>
          <label className="space-y-1 text-sm font-medium">Rule Code<Input value={ruleDraft.code} onChange={(event) => setRuleDraft((value) => ({ ...value, code: event.target.value }))} placeholder="TDS-SERVICE" required /></label>
          <label className="space-y-1 text-sm font-medium">Rule Name<Input value={ruleDraft.name} onChange={(event) => setRuleDraft((value) => ({ ...value, name: event.target.value }))} placeholder="Resident service payment" required /></label>
          <label className="space-y-1 text-sm font-medium">Applies To<select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={ruleDraft.appliesTo} onChange={(event) => setRuleDraft((value) => ({ ...value, appliesTo: event.target.value as WithholdingTaxRuleInput["appliesTo"] }))}><option value="payment">Payments made</option><option value="receipt">Receipts received</option><option value="both">Both</option></select></label>
          <label className="space-y-1 text-sm font-medium">Withholding Direction<select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={ruleDraft.direction} onChange={(event) => setRuleDraft((value) => ({ ...value, direction: event.target.value as WithholdingTaxRuleInput["direction"] }))}><option value="withheld_by_company">Company withholds · TDS payable</option><option value="withheld_from_company">Customer withholds · TDS receivable</option></select></label>
          <label className="space-y-1 text-sm font-medium">Rate (%)<Input type="number" min="0" max="100" step="0.0001" value={ruleDraft.rate} onChange={(event) => setRuleDraft((value) => ({ ...value, rate: Number(event.target.value) }))} required /></label>
          <label className="space-y-1 text-sm font-medium">Transaction Threshold<Input type="number" min="0" step="0.01" value={ruleDraft.threshold} onChange={(event) => setRuleDraft((value) => ({ ...value, threshold: Number(event.target.value) }))} /></label>
          <label className="space-y-1 text-sm font-medium">Calculation Base<select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={ruleDraft.calculationBase} onChange={(event) => setRuleDraft((value) => ({ ...value, calculationBase: event.target.value as WithholdingTaxRuleInput["calculationBase"] }))}><option value="net_before_vat">Net before VAT</option><option value="gross">Gross amount</option></select></label>
          <label className="space-y-1 text-sm font-medium">Verified legal reference<Input value={ruleDraft.legalReference ?? ""} onChange={(event) => setRuleDraft((value) => ({ ...value, legalReference: event.target.value }))} placeholder="Required before activation" required /></label>
          <label className="space-y-1 text-sm font-medium sm:col-span-2">Applicable categories (optional, comma separated)<Input value={(ruleDraft.applicableCategories ?? []).join(", ")} onChange={(event) => setRuleDraft((value) => ({ ...value, applicableCategories: event.target.value.split(",").map((part) => part.trim()).filter(Boolean) }))} placeholder="Only categories approved for this rule" /></label>
          <label className="space-y-1 text-sm font-medium">Effective From<Input type="date" value={ruleDraft.effectiveFrom} onChange={(event) => setRuleDraft((value) => ({ ...value, effectiveFrom: event.target.value }))} required /></label>
          <label className="space-y-1 text-sm font-medium">Effective To (optional)<Input type="date" value={ruleDraft.effectiveTo ?? ""} onChange={(event) => setRuleDraft((value) => ({ ...value, effectiveTo: event.target.value || null }))} /></label>
          {ruleDraft.direction === "withheld_by_company" ? <label className="space-y-1 text-sm font-medium sm:col-span-2">TDS Payable Account<select required className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={ruleDraft.payableAccountId ?? ""} onChange={(event) => setRuleDraft((value) => ({ ...value, payableAccountId: event.target.value }))}><option value="">Select liability account</option>{taxAccounts.filter((account) => account.type === "liability").map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></label> : <label className="space-y-1 text-sm font-medium sm:col-span-2">TDS Receivable Account<select required className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={ruleDraft.receivableAccountId ?? ""} onChange={(event) => setRuleDraft((value) => ({ ...value, receivableAccountId: event.target.value }))}><option value="">Select asset account</option>{taxAccounts.filter((account) => account.type === "asset").map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></label>}
          <div className="flex items-end justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => { setRuleOpen(false); setRuleDraft(emptyRule); setEditingRule(null); }}>Cancel</Button><Button type="submit" disabled={busy || !ruleDraft.legalReference?.trim()}><Save className="mr-2 h-4 w-4" />{busy ? "Saving…" : editingRule ? "Save TDS Rule" : "Create TDS Rule"}</Button></div>
        </form></div>, document.body)}
        {rules.length ? <div className="overflow-x-auto rounded-xl border"><table className="w-full min-w-[850px] text-sm"><thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">Rule</th><th className="px-4 py-3">Direction</th><th className="px-4 py-3 text-right">Rate / Threshold</th><th className="px-4 py-3">Effective Period</th><th className="px-4 py-3">Account</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody>{rules.map((rule) => <tr key={rule.id} className="border-t"><td className="px-4 py-3"><span className="font-semibold">{rule.code}</span><span className="ml-2 text-muted-foreground">{rule.name}</span></td><td className="px-4 py-3">{rule.direction === "withheld_by_company" ? "Payable" : "Receivable"} · {rule.appliesTo}</td><td className="px-4 py-3 text-right tabular-nums">{Number(rule.rate).toLocaleString()}% · {Number(rule.threshold).toLocaleString()}</td><td className="px-4 py-3">{rule.effectiveFrom.slice(0, 10)} – {rule.effectiveTo?.slice(0, 10) ?? "Open"}</td><td className="px-4 py-3">{rule.direction === "withheld_by_company" ? rule.payableAccount?.name ?? "Unmapped" : rule.receivableAccount?.name ?? "Unmapped"}</td><td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${rule.isActive ? "bg-emerald-500/10 text-emerald-700" : "bg-muted text-muted-foreground"}`}>{rule.isActive ? "Active" : "Inactive · review"}</span></td><td className="px-4 py-3"><div className="flex justify-end gap-2"><Button type="button" size="sm" variant="outline" onClick={() => editRule(rule)}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit</Button>{!rule.isActive ? <Button type="button" size="sm" onClick={() => void activateRule(rule)} disabled={busy || !rule.legalReference?.trim()}><CheckCircle2 className="mr-1 h-3.5 w-3.5" />Activate</Button> : <Button type="button" size="sm" variant="outline" onClick={() => void archiveRule(rule)} disabled={busy}>Deactivate</Button>}</div></td></tr>)}</tbody></table></div> : <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No TDS rules configured.</div>}
        <p className="text-xs text-muted-foreground">Rates and thresholds are configuration only until a voucher applies a rule at the applicable tax point. Confirm local legal treatment before activation.</p>
        </div>}
      </section>
    </CardContent>}
      <AddAccountGroupDialog open={accountCreateOpen} mode="account" onClose={() => setAccountCreateOpen(false)} onSuccess={handleLedgerAccountCreated} initialType={accountCreateType} showPostCreateActions={false} parentOptions={accounts.filter((account) => account.isGroup && account.type === accountCreateType).map(({ id, name, code, type, parentId, controlPurpose }) => ({ id, name, code, type, parentId, controlPurpose }))} />
  </Card>;
}
