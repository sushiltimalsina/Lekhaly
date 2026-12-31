"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Calculator, ChevronDown, ChevronRight, Pencil, Plus, Save, ShieldCheck, Trash2, X, ToggleLeft, ToggleRight, Library, LockKeyhole, CheckCircle2 } from "lucide-react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@lekhaly/ui";
import { listAccounts, type AccountRecord } from "@/lib/api/accounts";
import { updateCompany } from "@/lib/api/auth";
import AddAccountGroupDialog from "@/components/app/add-account-group-dialog";
import SearchableSelect from "@/components/app/searchable-select";
import DualDateInput from "@/components/app/dual-date-input";
import { MoneyText } from "@/components/app/money";
import { archiveWithholdingTaxRule as archiveTdsRule, createTax, createWithholdingTaxRule, deleteTax, listTaxes, listWithholdingTaxRules, updateTax, updateWithholdingTaxRule, type TaxCodeInput, type WithholdingTaxRule, type WithholdingTaxRuleInput } from "@/lib/api/taxes";

type TaxCode = TaxCodeInput & { id: string; isActive?: boolean };
type TaxMappingMode = "input" | "output" | "both";
type IncomeTaxMethod = "entity_general" | "entity_special_sector" | "resident_individual_2083_84" | "sole_proprietor_2083_84" | "custom_flat";
const empty: TaxCodeInput = { name: "", rate: 13, treatment: "standard", legalReference: "", isInclusive: false, isActive: false, inputTaxAccountId: "", outputTaxAccountId: "" };
const emptyRule: WithholdingTaxRuleInput = { code: "", name: "", appliesTo: "payment", direction: "withheld_by_company", calculationBase: "net_before_vat", triggerEvent: "payment", legalReference: "", applicableCategories: [], rate: 0, threshold: 0, effectiveFrom: new Date().toISOString().slice(0, 10), effectiveTo: null, payableAccountId: "", receivableAccountId: "", isActive: false };
const standardTdsTemplate: WithholdingTaxRuleInput = { ...emptyRule, code: "NP-SERVICE-88-1-4-2083-84", name: "Qualifying resident service fee · FY 2083/84", appliesTo: "payment", direction: "withheld_by_company", calculationBase: "net_before_vat", triggerEvent: "payment", legalReference: "Income Tax Act 2058, section 88(1)(4); IRD FAQ — service fee paid to a resident VAT-registered service provider or resident entity carrying on VAT-exempt transactions. Confirm FY 2083/84 schedule and tax base before activation.", applicableCategories: ["Service fee — qualifying resident provider (VAT-registered or VAT-exempt entity)"], rate: 1.5, threshold: 0, effectiveFrom: "2026-07-17", effectiveTo: "2027-07-16", isActive: false };

export function TaxConfigurationPanel({ taxRegistrationStatus = "unknown", initialTdsEnabled = false, initialPayableAccountId = "", initialReceivableAccountId = "", initialOpeningBalanceAdjustmentAccountId = "", initialIncomeTaxMethod = null, initialIncomeTaxCustomRate = null }: { taxRegistrationStatus?: string | null; initialTdsEnabled?: boolean; initialPayableAccountId?: string | null; initialReceivableAccountId?: string | null; initialOpeningBalanceAdjustmentAccountId?: string | null; initialIncomeTaxMethod?: IncomeTaxMethod | null; initialIncomeTaxCustomRate?: number | string | null }) {
  const [codes, setCodes] = React.useState<TaxCode[]>([]);
  const [rules, setRules] = React.useState<WithholdingTaxRule[]>([]);
  const [accounts, setAccounts] = React.useState<AccountRecord[]>([]);
  const [draft, setDraft] = React.useState<TaxCodeInput>(empty);
  const [mappingMode, setMappingMode] = React.useState<TaxMappingMode>("both");
  const [editing, setEditing] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  const [ruleOpen, setRuleOpen] = React.useState(false);
  const [ruleDraft, setRuleDraft] = React.useState<WithholdingTaxRuleInput>(emptyRule);
  const [editingRule, setEditingRule] = React.useState<string | null>(null);
  const [ruleStep, setRuleStep] = React.useState<1 | 2 | 3>(1);
  const [ruleTab, setRuleTab] = React.useState<"active" | "templates" | "inactive">("active");
  const [previewBase, setPreviewBase] = React.useState("100000");
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [ruleLoadError, setRuleLoadError] = React.useState("");
  const [sectionExpanded, setSectionExpanded] = React.useState(false);
  const [tdsEnabled, setTdsEnabled] = React.useState(initialTdsEnabled);
  const [tdsSetupExpanded, setTdsSetupExpanded] = React.useState(false);
  const [tdsPayableAccountId, setTdsPayableAccountId] = React.useState(initialPayableAccountId ?? "");
  const [tdsReceivableAccountId, setTdsReceivableAccountId] = React.useState(initialReceivableAccountId ?? "");
  const [openingBalanceAdjustmentAccountId, setOpeningBalanceAdjustmentAccountId] = React.useState(initialOpeningBalanceAdjustmentAccountId ?? "");
  const [tdsSettingsBusy, setTdsSettingsBusy] = React.useState(false);
  const [incomeTaxMethod, setIncomeTaxMethod] = React.useState<IncomeTaxMethod | "">(initialIncomeTaxMethod ?? "");
  const [incomeTaxCustomRate, setIncomeTaxCustomRate] = React.useState(initialIncomeTaxCustomRate == null ? "" : String(initialIncomeTaxCustomRate));
  const [incomeTaxSaving, setIncomeTaxSaving] = React.useState(false);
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
  React.useEffect(() => {
    setIncomeTaxMethod(initialIncomeTaxMethod ?? "");
    setIncomeTaxCustomRate(initialIncomeTaxCustomRate == null ? "" : String(initialIncomeTaxCustomRate));
  }, [initialIncomeTaxMethod, initialIncomeTaxCustomRate]);

  const startEdit = (code: TaxCode) => {
    setDraft({ name: code.name, rate: Number(code.rate), treatment: code.treatment ?? "standard", legalReference: code.legalReference ?? "", isInclusive: Boolean(code.isInclusive), isActive: code.isActive !== false, inputTaxAccountId: code.inputTaxAccountId ?? "", outputTaxAccountId: code.outputTaxAccountId ?? "" });
    setMappingMode(code.inputTaxAccountId && code.outputTaxAccountId ? "both" : code.inputTaxAccountId ? "input" : code.outputTaxAccountId ? "output" : "both");
    setEditing(code.id); setOpen(true); setMessage("");
  };
  const reset = () => { setDraft(empty); setMappingMode("both"); setEditing(null); setMessage(""); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim() || !Number.isFinite(Number(draft.rate)) || Number(draft.rate) < 0 || Number(draft.rate) > 100) { setMessage("Enter a tax name and a valid rate from 0 to 100%."); return; }
    if ((mappingMode === "input" && !draft.inputTaxAccountId) || (mappingMode === "output" && !draft.outputTaxAccountId) || (mappingMode === "both" && (!draft.inputTaxAccountId || !draft.outputTaxAccountId))) { setMessage("Choose the tax ledger mapping required by the selected Input, Output, or Both type."); return; }
    setBusy(true); setMessage("");
    try {
      const body = { ...draft, name: draft.name.trim(), rate: Number(draft.rate), isActive: Boolean(draft.isActive), inputTaxAccountId: mappingMode === "output" ? null : draft.inputTaxAccountId || null, outputTaxAccountId: mappingMode === "input" ? null : draft.outputTaxAccountId || null };
      if (editing) await updateTax(editing, body); else await createTax(body);
      await refresh(); reset(); setOpen(false);
    } catch (error: any) { setMessage(error?.message ?? "Could not save the tax code."); } finally { setBusy(false); }
  };
  const toggleTaxCode = async (code: TaxCode) => {
    if (taxRegistrationStatus !== "vat_registered" && code.isActive === false) return;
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
    setEditingRule(rule.id); setRuleStep(1); setRuleOpen(true); setMessage("");
  };
  const useStandardTdsTemplate = () => {
    setRuleDraft({ ...standardTdsTemplate, payableAccountId: tdsPayableAccountId, receivableAccountId: "" });
    setEditingRule(null);
    setRuleStep(1);
    setRuleOpen(true);
    setMessage("");
  };
  const saveRule = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const generatedCode = ruleDraft.name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "TDS-RULE";
      const body = { ...ruleDraft, code: (ruleDraft.code.trim() || `TDS-${generatedCode}`).toUpperCase(), name: ruleDraft.name.trim(), payableAccountId: ruleDraft.direction === "withheld_by_company" ? ruleDraft.payableAccountId || null : null, receivableAccountId: ruleDraft.direction === "withheld_from_company" ? ruleDraft.receivableAccountId || null : null, isActive: editingRule ? ruleDraft.isActive : false, effectiveFrom: `${ruleDraft.effectiveFrom}T00:00:00.000Z`, effectiveTo: ruleDraft.effectiveTo ? `${ruleDraft.effectiveTo}T23:59:59.999Z` : null };
      if (editingRule) await updateWithholdingTaxRule(editingRule, body); else await createWithholdingTaxRule(body);
      await refresh(); setRuleTab(editingRule && ruleDraft.isActive ? "active" : "inactive"); setMessage(editingRule ? "TDS rule saved for review." : "TDS rule saved as an inactive draft."); setRuleDraft(emptyRule); setEditingRule(null); setRuleOpen(false);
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
  const saveOpeningBalanceMapping = async () => {
    if (!openingBalanceAdjustmentAccountId) { setMessage("Choose an opening balance adjustment account."); return; }
    setTdsSettingsBusy(true); setMessage("");
    try {
      const updated = await updateCompany({ openingBalanceAdjustmentAccountId });
      setOpeningBalanceAdjustmentAccountId(updated?.openingBalanceAdjustmentAccountId ?? openingBalanceAdjustmentAccountId);
      setMessage("Opening balance adjustment account saved for this company.");
    } catch (error: any) { setMessage(error?.message ?? "Could not save the opening balance adjustment account."); }
    finally { setTdsSettingsBusy(false); }
  };
  const saveIncomeTaxSettings = async () => {
    if (!incomeTaxMethod) { setMessage("Choose the income tax treatment that matches the company’s tax registration and activity."); return; }
    const customRate = Number(incomeTaxCustomRate);
    if (incomeTaxMethod === "custom_flat" && (!incomeTaxCustomRate.trim() || !Number.isFinite(customRate) || customRate < 0 || customRate > 100)) { setMessage("Enter a custom income tax rate from 0% to 100%."); return; }
    setIncomeTaxSaving(true); setMessage("");
    try {
      await updateCompany({ incomeTaxMethod, incomeTaxCustomRate: incomeTaxMethod === "custom_flat" ? customRate : null });
      setMessage("Income tax estimate settings saved.");
    } catch (error: any) { setMessage(error?.message ?? "Could not save income tax settings."); }
    finally { setIncomeTaxSaving(false); }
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
      setRuleTab("active");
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
  const visibleTdsRules = rules.filter((rule) => rule.isActive === (ruleTab === "active"));
  const accountName = (id?: string | null) => id ? accounts.find((account) => account.id === id)?.name ?? "Unmapped" : "Not mapped";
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
        <span className="min-w-0"><CardTitle className="text-lg">Tax Configuration</CardTitle><CardDescription className="mt-1">Configure VAT treatment, TDS, and an estimated income tax method for this company.</CardDescription></span>
      </button>
      <div className="flex shrink-0 items-center gap-2"><Button type="button" onClick={() => { setSectionExpanded(true); reset(); setDraft(empty); setOpen(true); }}><Plus className="mr-2 h-4 w-4" />Add Tax Code</Button></div>
    </CardHeader>
    {sectionExpanded && <CardContent className="space-y-4">
      {message && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{message}</p>}
      <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 text-sm text-muted-foreground"><p><strong className="text-foreground">VAT registration and income tax are separate.</strong> PAN identifies a taxpayer; it does not itself set an income tax rate or make a business VAT registered. Select VAT registration from the company’s IRD status. Nepal’s standard VAT rate is 13%; zero-rated supplies remain distinct from exempt supplies. The FY 2083/84 5% rate is limited to specified supplies, including qualifying ride-sharing transport and electricity; it is not a general reduced rate.</p><p className="mt-2">Choose whether this tax code posts to an input tax ledger, an output tax ledger, or both. Input tax accounts must be asset ledgers; output tax accounts must be liability ledgers. Input VAT is only a potential credit when statutory invoice and eligibility requirements are met. Use the actual supply’s legal treatment and effective date when configuring a code.</p></div>
      <section className="space-y-3 rounded-2xl border bg-card/40 p-4" aria-labelledby="opening-balance-adjustment-title">
        <div><h3 id="opening-balance-adjustment-title" className="font-semibold">Opening balance adjustment</h3><p className="mt-1 text-sm text-muted-foreground">Choose the company ledger used automatically to balance party opening vouchers. Saving assigns it the dedicated opening balance adjustment purpose.</p></div>
        <div className="flex flex-wrap gap-2"><SearchableSelect<AccountRecord> className="min-w-[260px] flex-1" value={openingBalanceAdjustmentAccountId} options={taxAccounts.filter((account) => ["asset", "liability", "equity"].includes(account.type) && ["general", "general_asset", "general_liability", "opening_balance_adjustment"].includes(account.controlPurpose ?? "general"))} onChange={setOpeningBalanceAdjustmentAccountId} getLabel={(account) => `${account.code} · ${account.name}`} placeholder="Select balance sheet ledger" emptyText="No eligible general balance sheet account" buttonClassName="h-10 w-full rounded-lg border bg-transparent px-3" /><Button type="button" disabled={tdsSettingsBusy || !openingBalanceAdjustmentAccountId} onClick={() => void saveOpeningBalanceMapping()}><Save className="mr-2 h-4 w-4" />Save account</Button></div>
      </section>
      <section className="space-y-4 rounded-2xl border bg-card/40 p-4" aria-labelledby="income-tax-estimate-title">
        <div className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Calculator className="h-4 w-4" /></span><div><h3 id="income-tax-estimate-title" className="font-semibold">Income tax estimate</h3><p className="mt-1 text-sm text-muted-foreground">Choose the tax method that matches the legal entity and business activity. PAN-only status does not determine this method.</p></div></div>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(220px,0.7fr)]">
          <label className="space-y-1 text-sm font-medium">Taxpayer method<select className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm" value={incomeTaxMethod} onChange={(event) => setIncomeTaxMethod(event.target.value as IncomeTaxMethod | "")}><option value="">Choose a method…</option><option value="entity_general">Company / firm · general entity rate (25%)</option><option value="entity_special_sector">Specified entity sector rate (30%)</option><option value="resident_individual_2083_84">Resident natural person · FY 2083/84 progressive slabs</option><option value="sole_proprietor_2083_84">Sole proprietor business income · FY 2083/84 slabs</option><option value="custom_flat">Custom flat rate</option></select></label>
          {incomeTaxMethod === "custom_flat" && <label className="space-y-1 text-sm font-medium">Custom rate (%)<Input type="number" min="0" max="100" step="0.01" value={incomeTaxCustomRate} onChange={(event) => setIncomeTaxCustomRate(event.target.value)} placeholder="e.g. 25" /></label>}
        </div>
        <p className="text-xs text-muted-foreground">The report applies this method to accounting profit before tax for the selected period. It is an estimate, not a tax return: taxable income may differ because of allowable deductions, disallowances, advance tax, concessions, and presumptive or turnover-based regimes. Individual slabs shown here are for FY 2083/84 and should be reviewed when the income year changes.</p>
        <div className="flex flex-wrap items-center justify-between gap-3"><a className="text-xs font-medium text-primary underline-offset-4 hover:underline" href="https://ird.gov.np/category/taxrateincentives/" target="_blank" rel="noreferrer">Review current IRD income tax schedules</a><Button type="button" onClick={() => void saveIncomeTaxSettings()} disabled={incomeTaxSaving}>{incomeTaxSaving ? "Saving…" : "Save income tax method"}</Button></div>
      </section>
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
            <label className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm"><input type="checkbox" checked={Boolean(draft.isActive)} disabled={taxRegistrationStatus !== "vat_registered" && !draft.isActive} onChange={(event) => setDraft((value) => ({ ...value, isActive: event.target.checked }))} className="h-4 w-4 accent-primary" />Enable this tax code{taxRegistrationStatus !== "vat_registered" ? " · VAT registration required" : ""}</label>
            <label className="space-y-1 text-sm font-medium">Tax Mapping Type<select value={mappingMode} onChange={(event) => { const mode = event.target.value as TaxMappingMode; setMappingMode(mode); setDraft((value) => ({ ...value, inputTaxAccountId: mode === "output" ? "" : value.inputTaxAccountId, outputTaxAccountId: mode === "input" ? "" : value.outputTaxAccountId })); }} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="input">Input Only</option><option value="output">Output Only</option><option value="both">Input and Output</option></select></label>
{(mappingMode === "input" || mappingMode === "both") && <label className="space-y-1 text-sm font-medium">Input Tax Account<select value={draft.inputTaxAccountId ?? ""} onChange={(event) => setDraft((value) => ({ ...value, inputTaxAccountId: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Select input tax ledger</option>{taxAccounts.filter((account) => account.type === "asset").map((account) => <option key={account.id} value={account.id}>{account.code} - {account.name}</option>)}</select></label>}
{(mappingMode === "output" || mappingMode === "both") && <label className="space-y-1 text-sm font-medium">Output Tax Account<select value={draft.outputTaxAccountId ?? ""} onChange={(event) => setDraft((value) => ({ ...value, outputTaxAccountId: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Select output tax ledger</option>{taxAccounts.filter((account) => account.type === "liability").map((account) => <option key={account.id} value={account.id}>{account.code} - {account.name}</option>)}</select></label>}
          </div>
          <div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" onClick={() => { reset(); setOpen(false); }}>Cancel</Button><Button type="submit" disabled={busy || !draft.name.trim()}><Save className="mr-2 h-4 w-4" />{busy ? "Saving�" : editing ? "Save Changes" : "Create Tax Code"}</Button></div>
        </form>
      </div>, document.body)}
      {codes.length ? <div className="overflow-x-auto rounded-xl border"><table className="w-full min-w-[760px] text-sm"><thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">Tax Code</th><th className="px-4 py-3 text-right">Rate</th><th className="px-4 py-3">Input Tax Account</th><th className="px-4 py-3">Output Tax Account</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody>{codes.map((code) => { const requiresVatRegistration = taxRegistrationStatus !== "vat_registered" && code.isActive === false; return <tr key={code.id} className="border-t"><td className="px-4 py-3 font-semibold">{code.name}{code.isInclusive ? <span className="ml-2 text-xs font-normal text-muted-foreground">Inclusive</span> : null}</td><td className="px-4 py-3 text-right tabular-nums">{Number(code.rate).toLocaleString()}%</td><td className="px-4 py-3">{accountName(code.inputTaxAccountId)}</td><td className="px-4 py-3">{accountName(code.outputTaxAccountId)}</td><td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${code.isActive === false ? "bg-muted text-muted-foreground" : "bg-emerald-500/10 text-emerald-700"}`}>{code.isActive === false ? "Disabled" : "Active"}</span></td><td className="px-4 py-3"><div className="flex justify-end gap-2"><Button type="button" size="sm" variant="outline" onClick={() => startEdit(code)}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit</Button><Button type="button" size="sm" variant="outline" onClick={() => void toggleTaxCode(code)} disabled={busy || requiresVatRegistration}>{requiresVatRegistration ? "VAT Registration Required" : code.isActive === false ? "Enable" : "Disable"}</Button><Button type="button" variant="ghost" size="icon" aria-label={`Delete tax code ${code.name}`} title="Delete tax code" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => void removeTaxCode(code)} disabled={busy}><Trash2 className="h-4 w-4" /></Button></div></td></tr>; })}</tbody></table></div> : <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No tax codes have been configured yet.</div>}
      <p className="text-xs text-muted-foreground">Tax rules are company-scoped. Editing a code changes future calculations; posted voucher values are retained in their original records.</p>
      <section className="space-y-4 border-t pt-5" aria-labelledby="tds-title">
        <div className="flex flex-wrap items-start justify-between gap-4"><div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5" /></span><div><h3 id="tds-title" className="font-semibold">Withholding Tax (TDS)</h3><p className="mt-1 text-sm text-muted-foreground">Company mappings, approved rules, and withholding controls.</p></div></div><Button type="button" variant={tdsEnabled ? "outline" : "default"} disabled={tdsSettingsBusy || Boolean(ruleLoadError)} onClick={() => tdsEnabled ? void saveTdsSettings(false) : setTdsSetupExpanded(true)}>{tdsEnabled ? <ToggleRight className="mr-2 h-4 w-4" /> : <ToggleLeft className="mr-2 h-4 w-4" />}{tdsSettingsBusy ? "Saving…" : tdsEnabled ? "Disable TDS" : tdsSetupExpanded ? "Setup in progress" : "Enable TDS"}</Button></div>
        {!tdsEnabled && !tdsSetupExpanded && <div className="flex items-start gap-3 rounded-xl border border-dashed bg-muted/20 p-4 text-sm"><LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><p><strong>TDS setup is hidden.</strong> Posted withholding history remains available. Enabling or disabling TDS does not alter historical postings.</p></div>}
        {(tdsEnabled || tdsSetupExpanded) && <div className="space-y-4 rounded-2xl border bg-card/40 p-4">
          <div><h4 className="font-semibold">Company control accounts</h4><p className="mt-1 text-sm text-muted-foreground">Set the default payable and receivable mappings before adding rules.</p></div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5"><label className="text-sm font-medium">TDS payable · liability</label><div className="flex items-center gap-2 rounded-2xl border border-input bg-muted/20 p-1.5"><SearchableSelect<AccountRecord> className="min-w-0 flex-1" value={tdsPayableAccountId} options={taxAccounts.filter((account) => account.type === "liability")} onChange={(id) => setTdsPayableAccountId(id)} getLabel={(account) => `${account.code} · ${account.name}`} placeholder="Search liability accounts..." emptyText="No eligible liability accounts found" buttonClassName="h-10 w-full rounded-lg border-0 bg-transparent px-3 shadow-none hover:bg-muted/40" menuZIndex={10020} placement="below" /><Button type="button" className="h-10 shrink-0 rounded-full bg-emerald-600 px-5 font-semibold uppercase tracking-wide text-white shadow-sm hover:bg-emerald-700" onClick={() => openLedgerAccount("liability")}><Plus className="mr-2 h-4 w-4" />ADD LEDGER</Button></div></div>
            <div className="space-y-1.5"><label className="text-sm font-medium">TDS receivable · asset</label><div className="flex items-center gap-2 rounded-2xl border border-input bg-muted/20 p-1.5"><SearchableSelect<AccountRecord> className="min-w-0 flex-1" value={tdsReceivableAccountId} options={taxAccounts.filter((account) => account.type === "asset")} onChange={(id) => setTdsReceivableAccountId(id)} getLabel={(account) => `${account.code} · ${account.name}`} placeholder="Search asset accounts..." emptyText="No eligible asset accounts found" buttonClassName="h-10 w-full rounded-lg border-0 bg-transparent px-3 shadow-none hover:bg-muted/40" menuZIndex={10020} placement="below" /><Button type="button" className="h-10 shrink-0 rounded-full bg-emerald-600 px-5 font-semibold uppercase tracking-wide text-white shadow-sm hover:bg-emerald-700" onClick={() => openLedgerAccount("asset")}><Plus className="mr-2 h-4 w-4" />ADD LEDGER</Button></div></div>
          </div>
          <div className="flex justify-end"><Button type="button" disabled={tdsSettingsBusy || !tdsPayableAccountId || !tdsReceivableAccountId} onClick={() => void saveTdsSettings(true)}><Save className="mr-2 h-4 w-4" />Save mappings and enable</Button></div>
        </div>}
        {tdsEnabled && <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4 text-primary" />Company TDS rules</h3><p className="mt-1 text-sm text-muted-foreground">Review applicability and effective dates before activating a rule.</p></div><Button type="button" variant="outline" disabled={Boolean(ruleLoadError) || !tdsPayableAccountId || !tdsReceivableAccountId} onClick={() => { setRuleDraft({ ...emptyRule, payableAccountId: tdsPayableAccountId, receivableAccountId: tdsReceivableAccountId }); setEditingRule(null); setRuleStep(1); setRuleOpen(true); }}><Plus className="mr-2 h-4 w-4" />Create custom rule</Button></div>
        {ruleLoadError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">TDS setup unavailable: {ruleLoadError}</p>}
        <div className="flex flex-wrap gap-2 border-b pb-3" role="tablist" aria-label="TDS rule sections">
          {([{ id: "active", label: "Active Rules" }, { id: "templates", label: "Standard Templates" }, { id: "inactive", label: "Inactive Rules" }] as const).map((tab) => <Button key={tab.id} type="button" size="sm" variant={ruleTab === tab.id ? "default" : "outline"} role="tab" aria-selected={ruleTab === tab.id} onClick={() => setRuleTab(tab.id)}>{tab.label}</Button>)}
        </div>
        {ruleTab === "templates" ? <div className="rounded-xl border bg-card/40 p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div><div className="flex items-center gap-2 font-semibold"><Library className="h-4 w-4 text-primary" />Qualifying resident service fee · FY 2083/84</div><p className="mt-2 max-w-3xl text-sm text-muted-foreground">1.5% for a service fee paid to a resident VAT-registered service provider or to a resident entity carrying on VAT-exempt transactions. This is a specific category rule, not a default for all vendors or payments.</p></div><Button type="button" onClick={useStandardTdsTemplate} disabled={Boolean(ruleLoadError) || !tdsPayableAccountId}><Plus className="mr-2 h-4 w-4" />Use template</Button></div><dl className="mt-4 grid gap-3 rounded-xl border bg-muted/20 p-4 text-sm sm:grid-cols-3"><div><dt className="text-muted-foreground">Rate</dt><dd className="mt-1 font-semibold">1.5%</dd></div><div><dt className="text-muted-foreground">Timing</dt><dd className="mt-1 font-semibold">At payment</dd></div><div><dt className="text-muted-foreground">Period</dt><dd className="mt-1 font-semibold">2083/84 · 17 Jul 2026 – 16 Jul 2027</dd></div></dl><p className="mt-3 text-xs text-muted-foreground">The template opens as an inactive draft. Confirm the recipient’s qualifying status, the IRD fiscal-year schedule, and the tax base before activation. Lekhaly does not currently verify VAT or residency status automatically.</p><p className="mt-2 text-xs"><a className="text-primary underline underline-offset-2" href="https://ird.gov.np/faq/" target="_blank" rel="noreferrer">IRD withholding tax FAQ</a><span className="text-muted-foreground"> · </span><a className="text-primary underline underline-offset-2" href="https://ird.gov.np/content/13611/advance-tax-cut-rate-on-payment-tds/" target="_blank" rel="noreferrer">IRD FY 2083/84 withholding rate notice</a></p></div> : <>
        {ruleTab === "inactive" && <div className="rounded-xl border bg-muted/20 p-3 text-sm text-muted-foreground">Inactive rules are drafts or deactivated rules. Review the legal basis and period before activation.</div>}
        {ruleOpen && createPortal(<div className="fixed inset-0 z-[10000] grid place-items-center bg-black/40 p-4 backdrop-blur-md" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRuleOpen(false); }}><form role="dialog" aria-modal="true" aria-labelledby="tds-rule-dialog-title" onSubmit={(event) => { event.preventDefault(); if (ruleStep < 3) { setRuleStep((step) => (step + 1) as 2 | 3); return; } void saveRule(event); }} className="w-full max-w-3xl overflow-hidden rounded-2xl border border-border bg-background text-foreground shadow-2xl"><div className="max-h-[78vh] overflow-y-auto p-5"><div className="flex items-start justify-between gap-4"><div><h3 id="tds-rule-dialog-title" className="text-lg font-bold">{editingRule ? "Review TDS Rule" : "Create TDS Rule"}</h3><p className="mt-1 text-sm text-muted-foreground">Step {ruleStep} of 3 - {ruleStep === 1 ? "When does this rule apply?" : ruleStep === 2 ? "How is the tax calculated?" : "Validity and accounting"}</p></div><Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={() => setRuleOpen(false)}><X className="h-4 w-4" /></Button></div>
          <div className="mt-4 grid grid-cols-3 gap-2" aria-hidden="true">{[1, 2, 3].map((step) => <div key={step} className={"h-1.5 rounded-full " + (step <= ruleStep ? "bg-primary" : "bg-muted")} />)}</div>
          {ruleStep === 1 && <div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="space-y-1 text-sm font-medium sm:col-span-2">What payment is this rule for?<Input value={ruleDraft.name} onChange={(event) => setRuleDraft((value) => ({ ...value, name: event.target.value }))} placeholder="Rent, service fee, commission…" required /></label><label className="space-y-1 text-sm font-medium">When should TDS be recorded?<select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={ruleDraft.triggerEvent ?? "payment"} onChange={(event) => setRuleDraft((value) => ({ ...value, triggerEvent: event.target.value as WithholdingTaxRuleInput["triggerEvent"] }))}><option value="payment">When money is paid or received</option><option value="credit" disabled>When the bill is recorded (not available yet)</option></select></label><div className="space-y-2 sm:col-span-2"><p className="text-sm font-medium">Who takes the tax out?</p><div className="grid gap-3 sm:grid-cols-2"><button type="button" onClick={() => setRuleDraft((value) => ({ ...value, direction: "withheld_by_company", appliesTo: "payment", payableAccountId: tdsPayableAccountId, receivableAccountId: "" }))} className={"rounded-xl border p-4 text-left " + (ruleDraft.direction === "withheld_by_company" ? "border-primary bg-primary/5" : "hover:bg-muted/40")}><span className="block font-semibold">We take TDS from a vendor</span><span className="mt-1 block text-sm text-muted-foreground">Tracks the amount we need to pay to the tax office.</span></button><button type="button" onClick={() => setRuleDraft((value) => ({ ...value, direction: "withheld_from_company", appliesTo: "receipt", payableAccountId: "", receivableAccountId: tdsReceivableAccountId }))} className={"rounded-xl border p-4 text-left " + (ruleDraft.direction === "withheld_from_company" ? "border-primary bg-primary/5" : "hover:bg-muted/40")}><span className="block font-semibold">A customer takes TDS from us</span><span className="mt-1 block text-sm text-muted-foreground">Tracks tax the customer held back for our tax credit.</span></button></div></div></div>}
          {ruleStep === 2 && <div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="space-y-1 text-sm font-medium">Take this percent<Input type="number" min="0" max="100" step="0.0001" value={ruleDraft.rate} onChange={(event) => setRuleDraft((value) => ({ ...value, rate: Number(event.target.value) }))} required /><span className="block text-xs font-normal text-muted-foreground">Enter the rate from your approved tax rule.</span></label><label className="space-y-1 text-sm font-medium">Only apply above this amount<Input type="number" min="0" step="0.01" value={ruleDraft.threshold} onChange={(event) => setRuleDraft((value) => ({ ...value, threshold: Number(event.target.value) }))} /><span className="block text-xs font-normal text-muted-foreground">Leave 0 when there is no minimum.</span></label><label className="space-y-1 text-sm font-medium sm:col-span-2">Calculate from<select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={ruleDraft.calculationBase} onChange={(event) => setRuleDraft((value) => ({ ...value, calculationBase: event.target.value as WithholdingTaxRuleInput["calculationBase"] }))}><option value="net_before_vat">Amount before VAT</option><option value="gross">Total including VAT</option></select></label><div className="rounded-xl border bg-muted/20 p-4 sm:col-span-2"><div className="font-semibold">Example</div><div className="mt-3 grid gap-2 text-sm sm:grid-cols-3"><label className="space-y-1">Payment amount<Input type="number" min="0" value={previewBase} onChange={(event) => setPreviewBase(event.target.value)} /></label><div><span className="text-muted-foreground">TDS rate</span><div className="font-semibold">{Number(ruleDraft.rate || 0).toLocaleString()}%</div></div><div><span className="text-muted-foreground">Tax held back</span><div className="font-semibold tabular-nums"><MoneyText value={Number(previewBase || 0) * Number(ruleDraft.rate || 0) / 100} /></div></div></div><p className="mt-2 text-xs text-muted-foreground">Example only. Lekhaly does not decide whether the rule legally applies.</p></div></div>}
          {ruleStep === 3 && <div className="mt-5 grid gap-4 sm:grid-cols-2"><DualDateInput label="Start date" required value={{ ad: ruleDraft.effectiveFrom, bs: "" }} onChange={(value) => setRuleDraft((current) => ({ ...current, effectiveFrom: value.ad }))} popupZIndex={10020} /><DualDateInput label="End date (optional)" value={{ ad: ruleDraft.effectiveTo ?? "", bs: "" }} onChange={(value) => setRuleDraft((current) => ({ ...current, effectiveTo: value.ad || null }))} popupZIndex={10020} /><label className="space-y-1 text-sm font-medium sm:col-span-2">Legal reference (optional)<Input value={ruleDraft.legalReference ?? ""} onChange={(event) => setRuleDraft((value) => ({ ...value, legalReference: event.target.value }))} placeholder="Add a law, schedule, or note if you have it" /></label><label className="space-y-1 text-sm font-medium sm:col-span-2">Apply to these payment types (optional)<Input value={(ruleDraft.applicableCategories ?? []).join(", ")} onChange={(event) => setRuleDraft((value) => ({ ...value, applicableCategories: event.target.value.split(",").map((part) => part.trim()).filter(Boolean) }))} placeholder="Rent, service fee, commission…" /></label>{ruleDraft.direction === "withheld_by_company" ? <label className="space-y-1 text-sm font-medium sm:col-span-2">TDS payable account<select required className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={ruleDraft.payableAccountId ?? ""} onChange={(event) => setRuleDraft((value) => ({ ...value, payableAccountId: event.target.value }))}><option value="">Select liability account</option>{taxAccounts.filter((account) => account.type === "liability").map((account) => <option key={account.id} value={account.id}>{account.code} - {account.name}</option>)}</select></label> : <label className="space-y-1 text-sm font-medium sm:col-span-2">TDS receivable account<select required className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={ruleDraft.receivableAccountId ?? ""} onChange={(event) => setRuleDraft((value) => ({ ...value, receivableAccountId: event.target.value }))}><option value="">Select asset account</option>{taxAccounts.filter((account) => account.type === "asset").map((account) => <option key={account.id} value={account.id}>{account.code} - {account.name}</option>)}</select></label>}<div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-muted-foreground sm:col-span-2">New rules are saved as drafts. Check the rate and when it applies before turning a rule on.</div></div>}
          </div><div className="flex items-center justify-between border-t bg-muted/10 p-4"><Button type="button" variant="outline" onClick={() => ruleStep === 1 ? setRuleOpen(false) : setRuleStep((step) => (step - 1) as 1 | 2)}>Back</Button>{ruleStep < 3 ? <Button type="button" disabled={ruleStep === 1 && !ruleDraft.name.trim()} onClick={() => setRuleStep((step) => (step + 1) as 2 | 3)}>Continue<ChevronRight className="ml-1 h-4 w-4" /></Button> : <Button type="submit" disabled={busy || !ruleDraft.name.trim() || !ruleDraft.effectiveFrom}>{busy ? "Saving..." : "Save as draft"}</Button>}</div></form></div>, document.body)}
        {visibleTdsRules.length ? <div className="overflow-x-auto rounded-xl border"><table className="w-full min-w-[850px] text-sm"><thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">Rule</th><th className="px-4 py-3">Direction</th><th className="px-4 py-3 text-right">Rate / Minimum</th><th className="px-4 py-3">Effective Period</th><th className="px-4 py-3">Account</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead><tbody>{visibleTdsRules.map((rule) => <tr key={rule.id} className="border-t"><td className="px-4 py-3"><span className="font-semibold">{rule.code}</span><span className="ml-2 text-muted-foreground">{rule.name}</span></td><td className="px-4 py-3">{rule.direction === "withheld_by_company" ? "We deduct · payment" : "Customer deducts · receipt"}</td><td className="px-4 py-3 text-right tabular-nums">{Number(rule.rate).toLocaleString()}% · {Number(rule.threshold).toLocaleString()} minimum</td><td className="px-4 py-3">{rule.effectiveFrom.slice(0, 10)} – {rule.effectiveTo?.slice(0, 10) ?? "No end date"}</td><td className="px-4 py-3">{rule.direction === "withheld_by_company" ? rule.payableAccount?.name ?? "Unmapped" : rule.receivableAccount?.name ?? "Unmapped"}</td><td className="px-4 py-3"><span className={"rounded-full px-2 py-1 text-xs font-semibold " + (rule.isActive ? "bg-emerald-500/10 text-emerald-700" : "bg-muted text-muted-foreground")}>{rule.isActive ? "Active" : "Draft / inactive"}</span></td><td className="px-4 py-3"><div className="flex justify-end gap-2"><Button type="button" size="sm" variant="outline" onClick={() => editRule(rule)}>Review / edit</Button>{!rule.isActive ? <Button type="button" size="sm" onClick={() => void activateRule(rule)} disabled={busy}><CheckCircle2 className="mr-1 h-3.5 w-3.5" />Activate</Button> : <Button type="button" size="sm" variant="outline" onClick={() => void archiveRule(rule)} disabled={busy}>Deactivate</Button>}</div></td></tr>)}</tbody></table></div> : <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{ruleTab === "active" ? "No active TDS rules." : "No inactive TDS rules."}</div>}
        </>}
        <p className="text-xs text-muted-foreground">Rates and thresholds are configuration only until a voucher applies a rule at the applicable tax point. Confirm local legal treatment before activation.</p>
        </div>}
      </section>
    </CardContent>}
      <AddAccountGroupDialog open={accountCreateOpen} mode="account" onClose={() => setAccountCreateOpen(false)} onSuccess={handleLedgerAccountCreated} initialType={accountCreateType} showPostCreateActions={false} parentOptions={accounts.filter((account) => account.isGroup && account.type === accountCreateType).map(({ id, name, code, type, parentId }) => ({ id, name, code, type, parentId }))} />
  </Card>;
}
