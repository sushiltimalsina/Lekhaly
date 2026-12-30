"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, BookPlus, Building2, Check, CircleUserRound, Mail, MapPin, Phone, Plus, Save, ShieldCheck, UserRound, Users, X } from "lucide-react";
import { Button, Input } from "@lekhaly/ui";
import AddAccountGroupDialog from "@/components/app/add-account-group-dialog";
import SearchableSelect from "@/components/app/searchable-select";
import { listAccounts, type AccountRecord } from "@/lib/api/accounts";
import { getCompany } from "@/lib/api/auth";
import { createParty, findPartyCreateDuplicates, type PartyDuplicateWarning } from "@/lib/api/parties";
import { createWithholdingTaxRule, listWithholdingTaxRules, type WithholdingTaxRule, type WithholdingTaxRuleInput } from "@/lib/api/taxes";

type PartyType = "customer" | "supplier" | "both";
type RegistrationStatus = "unknown" | "vat_registered" | "pan_registered" | "unregistered_business" | "unregistered_individual" | "foreign";
type FormState = {
  name: string;
  type: PartyType;
  receivableAccountId: string;
  payableAccountId: string;
  phone: string;
  mobileNumber: string;
  email: string;
  address: string;
  taxRegistrationStatus: RegistrationStatus;
  panNumber: string;
  vatNumber: string;
  registrationReference: string;
  foreignRegistrationNumber: string;
  tdsEligible: boolean;
  tdsPayableRuleId: string;
  tdsReceivableRuleId: string;
  creditDays: string;
  creditLimit: string;
};

const statuses: { value: RegistrationStatus; label: string }[] = [
  { value: "unknown", label: "Not classified" },
  { value: "vat_registered", label: "VAT registered" },
  { value: "pan_registered", label: "PAN only" },
  { value: "unregistered_business", label: "Unregistered business" },
  { value: "unregistered_individual", label: "Unregistered individual" },
  { value: "foreign", label: "Foreign party" },
];

const accountOptions = (accounts: AccountRecord[], purpose: "trade_receivable" | "trade_payable") =>
  accounts.filter((account) => account.isActive !== false && account.isPostable && !account.isGroup && account.controlPurpose === purpose);

export default function PartyCreateForm() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedType = searchParams.get("type");
  const initialType: PartyType = requestedType === "supplier" || requestedType === "both" ? requestedType : "customer";
  const [form, setForm] = React.useState<FormState>({
    name: "", type: initialType, receivableAccountId: "", payableAccountId: "",
    phone: "", mobileNumber: "", email: "", address: "", taxRegistrationStatus: "unknown",
    panNumber: "", vatNumber: "", registrationReference: "", foreignRegistrationNumber: "",
    tdsEligible: false, tdsPayableRuleId: "", tdsReceivableRuleId: "", creditDays: "", creditLimit: "",
  });
  const [accounts, setAccounts] = React.useState<AccountRecord[]>([]);
  const [counterpartAccountId, setCounterpartAccountId] = React.useState("");
  const [openingAmounts, setOpeningAmounts] = React.useState({
    receivableAmount: "0", payableAmount: "0", customerAdvanceAmount: "0", supplierAdvanceAmount: "0",
  });
  const [rules, setRules] = React.useState<WithholdingTaxRule[]>([]);
  const [tdsEnabled, setTdsEnabled] = React.useState<boolean | null>(null);
  const [loadingError, setLoadingError] = React.useState("");
  const [error, setError] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [created, setCreated] = React.useState(false);
  const [duplicates, setDuplicates] = React.useState<PartyDuplicateWarning[]>([]);
  const [ruleDialogOpen, setRuleDialogOpen] = React.useState(false);
  const [ruleStep, setRuleStep] = React.useState<1 | 2 | 3>(1);
  const [ruleName, setRuleName] = React.useState("");
  const [ruleDirection, setRuleDirection] = React.useState<"withheld_by_company" | "withheld_from_company">("withheld_by_company");
  const [ruleRate, setRuleRate] = React.useState("0");
  const [ruleThreshold, setRuleThreshold] = React.useState("0");
  const [ruleCalculationBase, setRuleCalculationBase] = React.useState<"net_before_vat" | "gross">("net_before_vat");
  const [ruleEffectiveFrom, setRuleEffectiveFrom] = React.useState(new Date().toISOString().slice(0, 10));
  const [ruleEffectiveTo, setRuleEffectiveTo] = React.useState("");
  const [ruleLegalReference, setRuleLegalReference] = React.useState("");
  const [ruleCategories, setRuleCategories] = React.useState("");
  const [ruleAccountId, setRuleAccountId] = React.useState("");
  const [ledgerType, setLedgerType] = React.useState<"asset" | "liability">("asset");
  const [ledgerOpen, setLedgerOpen] = React.useState(false);
  const [ledgerContext, setLedgerContext] = React.useState<"party" | "tds">("party");
  const [accountsLoading, setAccountsLoading] = React.useState(true);
  const [companyLoading, setCompanyLoading] = React.useState(true);
  const hasOpeningBalance = Object.values(openingAmounts).some((amount) => Number(amount) > 0);
  const customerRole = form.type !== "supplier";
  const vendorRole = form.type !== "customer";
  const partyLabel = form.type === "supplier" ? "Vendor" : form.type === "both" ? "Customer & Vendor" : "Customer";
  const partyListPath = form.type === "supplier" ? "/vendors" : form.type === "both" ? "/parties" : "/customers";
  const receivableAccounts = accountOptions(accounts, "trade_receivable");
  const payableAccounts = accountOptions(accounts, "trade_payable");
  const counterpartAccounts = accounts.filter((account) =>
    account.isActive !== false && account.isPostable && !account.isGroup && account.controlPurpose === "general" &&
    ["asset", "liability", "equity"].includes(account.type)
  );
  const parentOptions = accounts.filter((account) => account.isGroup).map((account) => ({
    id: account.id, name: account.name, code: account.code, type: account.type, parentId: account.parentId,
  }));

  React.useEffect(() => {
    let active = true;
    void listAccounts({ isActive: true, take: 1000 }).then((rows) => {
      if (active) setAccounts(rows);
    }).catch((err: unknown) => {
      if (active) setLoadingError(err instanceof Error ? err.message : "Could not load ledger accounts.");
    }).finally(() => { if (active) setAccountsLoading(false); });
    void getCompany().then((company) => {
      if (active) setTdsEnabled(company?.tdsEnabled === true);
    }).catch((err: unknown) => {
      if (active) setLoadingError((current) => current || (err instanceof Error ? err.message : "Could not load company TDS settings."));
    }).finally(() => { if (active) setCompanyLoading(false); });
    void listWithholdingTaxRules({ isActive: true }).then((rows) => {
      if (active) setRules(rows);
    }).catch((err: unknown) => {
      if (active) setLoadingError((current) => current || (err instanceof Error ? err.message : "Could not load active TDS rules."));
    });
    return () => { active = false; };
  }, []);

  React.useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void findPartyCreateDuplicates({ name: form.name, panNumber: form.panNumber, vatNumber: form.vatNumber })
        .then((rows) => { if (active) setDuplicates(rows); })
        .catch(() => { if (active) setDuplicates([]); });
    }, 400);
    return () => { active = false; window.clearTimeout(timer); };
  }, [form.name, form.panNumber, form.vatNumber]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const handleRoleChange = (type: PartyType) => {
    setForm((current) => ({
      ...current, type,
      receivableAccountId: type === "supplier" ? "" : current.receivableAccountId,
      payableAccountId: type === "customer" ? "" : current.payableAccountId,
      tdsPayableRuleId: type === "customer" ? "" : current.tdsPayableRuleId,
      tdsReceivableRuleId: type === "supplier" ? "" : current.tdsReceivableRuleId,
    }));
    setOpeningAmounts((current) => ({
      ...current,
      ...(type === "customer" ? { payableAmount: "0", supplierAdvanceAmount: "0" } : {}),
      ...(type === "supplier" ? { receivableAmount: "0", customerAdvanceAmount: "0" } : {}),
    }));
  };

  const refreshAccounts = async (selectId?: string, type?: "asset" | "liability") => {
    const rows = await listAccounts({ isActive: true, take: 1000 });
    setAccounts(rows);
    const selectedAccount = rows.find((account) => account.id === selectId);
    if (selectId && ledgerContext === "tds" && selectedAccount?.type === (ruleDirection === "withheld_by_company" ? "liability" : "asset")) {
      setRuleAccountId(selectId);
    } else if (selectId && type === "asset" && selectedAccount?.controlPurpose === "trade_receivable") {
      update("receivableAccountId", selectId);
    } else if (selectId && type === "liability" && selectedAccount?.controlPurpose === "trade_payable") {
      update("payableAccountId", selectId);
    }
  };

  const openLedgerDialog = (type: "asset" | "liability", context: "party" | "tds" = "party") => {
    setLedgerType(type);
    setLedgerContext(context);
    setLedgerOpen(true);
  };

  const createRule = async () => {
    const rate = Number(ruleRate);
    const threshold = Number(ruleThreshold);
    if (!ruleName.trim() || !Number.isFinite(rate) || rate < 0 || rate > 100 || !Number.isFinite(threshold) || threshold < 0 || !ruleEffectiveFrom || !ruleAccountId) {
      setError("Complete the TDS rule name, a valid rate and threshold, effective date, and account.");
      return;
    }
    setSaving(true);
    try {
      const body: WithholdingTaxRuleInput = {
        code: "", name: ruleName.trim(), appliesTo: ruleDirection === "withheld_by_company" ? "payment" : "receipt",
        direction: ruleDirection, calculationBase: ruleCalculationBase, triggerEvent: "payment", legalReference: ruleLegalReference.trim(),
        applicableCategories: ruleCategories.split(",").map((value) => value.trim()).filter(Boolean), rate, threshold, effectiveFrom: `${ruleEffectiveFrom}T00:00:00.000Z`,
        effectiveTo: ruleEffectiveTo ? `${ruleEffectiveTo}T23:59:59.999Z` : null, payableAccountId: ruleDirection === "withheld_by_company" ? ruleAccountId : null,
        receivableAccountId: ruleDirection === "withheld_from_company" ? ruleAccountId : null, isActive: false,
      };
      const generatedCode = ruleName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "TDS-RULE";
      const createdRule = await createWithholdingTaxRule({ ...body, code: `TDS-${generatedCode}` });
      setRules((current) => [...current.filter((rule) => rule.id !== createdRule.id), createdRule]);
      setMessage("TDS rule saved as a draft. Activate it in Tax Configuration before assigning it to this party.");
      setRuleDialogOpen(false);
      setRuleStep(1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not save the TDS rule draft.");
    } finally {
      setSaving(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!form.name.trim()) { setError("Enter a customer or company name."); return; }
    if (customerRole && !receivableAccounts.some((account) => account.id === form.receivableAccountId)) {
      setError("Choose a valid trade receivable ledger account."); return;
    }
    if (vendorRole && !payableAccounts.some((account) => account.id === form.payableAccountId)) {
      setError("Choose a valid trade payable ledger account."); return;
    }
    if (form.taxRegistrationStatus === "vat_registered" && (!form.panNumber.trim() || !form.vatNumber.trim())) {
      setError("VAT-registered parties require both PAN and VAT numbers."); return;
    }
    if (form.taxRegistrationStatus === "pan_registered" && !form.panNumber.trim()) {
      setError("PAN-registered parties require a PAN number."); return;
    }
    if (["unregistered_business", "unregistered_individual"].includes(form.taxRegistrationStatus) && !form.registrationReference.trim()) {
      setError("Enter a reference number for this unregistered party."); return;
    }
    if (form.taxRegistrationStatus === "foreign" && !form.foreignRegistrationNumber.trim()) {
      setError("Enter the foreign registration number."); return;
    }
    if (form.tdsEligible && vendorRole && !form.tdsPayableRuleId) { setError("Choose an active TDS rule for vendor payments."); return; }
    if (form.tdsEligible && customerRole && !form.tdsReceivableRuleId) { setError("Choose an active TDS rule for customer receipts."); return; }
    if (hasOpeningBalance && (!counterpartAccountId || !counterpartAccounts.some((account) => account.id === counterpartAccountId))) {
      setError("Choose an opening trial-balance counterpart account."); return;
    }

    setSaving(true);
    try {
      const result = await createParty({
        name: form.name.trim(), type: form.type, receivableAccountId: customerRole ? form.receivableAccountId : undefined,
        payableAccountId: vendorRole ? form.payableAccountId : undefined, email: form.email.trim() || undefined,
        phone: form.phone.trim() || undefined, mobileNumber: form.mobileNumber.trim() || undefined,
        address: form.address.trim() || undefined, panNumber: form.panNumber.trim() || undefined,
        vatNumber: form.vatNumber.trim() || undefined, taxRegistrationStatus: form.taxRegistrationStatus,
        registrationReference: form.registrationReference.trim() || undefined,
        foreignRegistrationNumber: form.foreignRegistrationNumber.trim() || undefined,
        tdsEligible: form.tdsEligible, tdsPayableRuleId: form.tdsEligible && vendorRole ? form.tdsPayableRuleId : null,
        tdsReceivableRuleId: form.tdsEligible && customerRole ? form.tdsReceivableRuleId : null,
        creditDays: form.creditDays ? Number(form.creditDays) : undefined,
        creditLimit: form.creditLimit ? Number(form.creditLimit) : undefined,
        openingBalance: hasOpeningBalance ? {
          counterpartAccountId, receivableAmount: customerRole ? Number(openingAmounts.receivableAmount) || 0 : 0,
          payableAmount: vendorRole ? Number(openingAmounts.payableAmount) || 0 : 0,
          customerAdvanceAmount: customerRole ? Number(openingAmounts.customerAdvanceAmount) || 0 : 0,
          supplierAdvanceAmount: vendorRole ? Number(openingAmounts.supplierAdvanceAmount) || 0 : 0,
        } : undefined,
      });
      const warnings = Array.isArray(result.duplicateWarnings) ? result.duplicateWarnings : [];
      setDuplicates(warnings);
      setCreated(true);
      setMessage(warnings.length ? "Party created. Review the possible duplicate matches before continuing." : `${partyLabel} created successfully.`);
      if (!warnings.length) window.setTimeout(() => navigate(partyListPath), 1000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : `Could not create ${partyLabel.toLowerCase()}.`);
    } finally {
      setSaving(false);
    }
  };

  const taxIdentifierFields = () => {
    if (form.taxRegistrationStatus === "vat_registered") return <>
      <Field label="PAN number" required><Input value={form.panNumber} onChange={(event) => update("panNumber", event.target.value)} required /></Field>
      <Field label="VAT number" required><Input value={form.vatNumber} onChange={(event) => update("vatNumber", event.target.value)} required /></Field>
    </>;
    if (form.taxRegistrationStatus === "pan_registered") return <Field label="PAN number" required><Input value={form.panNumber} onChange={(event) => update("panNumber", event.target.value)} required /></Field>;
    if (form.taxRegistrationStatus === "unregistered_business" || form.taxRegistrationStatus === "unregistered_individual") {
      return <Field label="Reference number" required><Input value={form.registrationReference} onChange={(event) => update("registrationReference", event.target.value)} required /></Field>;
    }
    if (form.taxRegistrationStatus === "foreign") return <Field label="Foreign reference number" required><Input value={form.foreignRegistrationNumber} onChange={(event) => update("foreignRegistrationNumber", event.target.value)} required /></Field>;
    return null;
  };

  const ruleOptions = (direction: "withheld_by_company" | "withheld_from_company") =>
    rules.filter((rule) => rule.isActive && rule.direction === direction &&
      (direction === "withheld_by_company" ? rule.appliesTo === "payment" || rule.appliesTo === "both" : rule.appliesTo === "receipt" || rule.appliesTo === "both"));

  return <div className="mx-auto max-w-5xl space-y-6 pb-8">
    <div className="sticky top-3 z-20 flex items-center justify-between rounded-2xl border bg-background/95 p-3 shadow-sm backdrop-blur">
      <Button type="button" variant="ghost" onClick={() => navigate("/parties")}><ArrowLeft className="mr-2 h-4 w-4" />Back to Parties</Button>
      <span className="text-sm font-semibold text-muted-foreground">New party</span>
    </div>
    <form onSubmit={submit} className="space-y-6">
      <section className={`rounded-3xl border p-6 shadow-sm sm:p-8 ${form.type === "supplier" ? "border-emerald-500/30 bg-emerald-500/[0.035]" : form.type === "both" ? "border-violet-500/30 bg-violet-500/[0.035]" : "border-sky-500/30 bg-sky-500/[0.035]"}`}>
        <div className="mb-6 flex items-center gap-3">
          <span className={`grid h-12 w-12 place-items-center rounded-2xl text-white ${form.type === "supplier" ? "bg-emerald-600" : form.type === "both" ? "bg-violet-600" : "bg-sky-600"}`}><UserRound className="h-6 w-6" /></span>
          <div><h1 className="text-xl font-bold">Add New {partyLabel}</h1><p className="text-sm text-muted-foreground">Set the role, required ledgers, and party details.</p></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Party role">
          {([
            ["customer", "Customer", "Sales and receivables", CircleUserRound, "border-sky-500 bg-sky-500/10 text-sky-800 dark:text-sky-200"],
            ["supplier", "Vendor", "Purchases and payables", Building2, "border-emerald-500 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"],
            ["both", "Customer & Vendor", "Both trading roles", Users, "border-violet-500 bg-violet-500/10 text-violet-800 dark:text-violet-200"],
          ] as const).map(([type, label, description, Icon, selectedClass]) => <button key={type} type="button" role="radio" aria-checked={form.type === type} onClick={() => handleRoleChange(type)} className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition ${form.type === type ? selectedClass : "border-border bg-card hover:bg-muted/50"}`}><Icon className="h-5 w-5 shrink-0" /><span className="min-w-0 flex-1"><strong className="block">{label}</strong><span className="text-xs opacity-80">{description}</span></span>{form.type === type && <Check className="h-4 w-4" />}</button>)}
        </div>
      </section>

      {(customerRole || vendorRole) && <section className="space-y-4 rounded-3xl border bg-card p-6 shadow-sm sm:p-8">
        <SectionTitle icon={<BookPlus className="h-5 w-5" />} title="Required ledger accounts" description="Choose the party-specific control ledgers. Both are required when the party has both roles." />
        {loadingError && <p role="alert" className="text-sm text-destructive">{loadingError}</p>}
        <div className={`grid gap-5 ${customerRole && vendorRole ? "sm:grid-cols-2" : ""}`}>
          {customerRole && <Field label="Trade receivable account" required><div className="flex gap-2"><SearchableSelect<AccountRecord> className="min-w-0 flex-1" value={form.receivableAccountId} options={receivableAccounts} onChange={(id) => update("receivableAccountId", id)} getLabel={(account) => `${account.code} · ${account.name}`} placeholder="Select receivable ledger" emptyText="No trade receivable accounts available" /><Button type="button" variant="outline" aria-label="Add trade receivable ledger" onClick={() => openLedgerDialog("asset")}><Plus className="h-4 w-4" /></Button></div>{!receivableAccounts.length && !accountsLoading && <span className="text-xs text-muted-foreground">Add a ledger under the trade receivables group.</span>}</Field>}
          {vendorRole && <Field label="Trade payable account" required><div className="flex gap-2"><SearchableSelect<AccountRecord> className="min-w-0 flex-1" value={form.payableAccountId} options={payableAccounts} onChange={(id) => update("payableAccountId", id)} getLabel={(account) => `${account.code} · ${account.name}`} placeholder="Select payable ledger" emptyText="No trade payable accounts available" /><Button type="button" variant="outline" aria-label="Add trade payable ledger" onClick={() => openLedgerDialog("liability")}><Plus className="h-4 w-4" /></Button></div>{!payableAccounts.length && !accountsLoading && <span className="text-xs text-muted-foreground">Add a ledger under the trade payables group.</span>}</Field>}
        </div>
      </section>}

      <section className="space-y-4 rounded-3xl border bg-card p-6 shadow-sm sm:p-8">
        <SectionTitle icon={<Users className="h-5 w-5" />} title="Party details" description="Contact information used on invoices, receipts, and account records." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={form.type === "customer" ? "Customer or company name" : form.type === "supplier" ? "Vendor or company name" : "Party or company name"} required className="sm:col-span-2"><Input autoFocus value={form.name} onChange={(event) => update("name", event.target.value)} placeholder="Enter the customer, vendor, or business name" required /></Field>
          <Field label="Phone number"><div className="relative"><Phone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-10" value={form.phone} onChange={(event) => update("phone", event.target.value)} /></div></Field>
          <Field label="Mobile number"><Input type="tel" value={form.mobileNumber} onChange={(event) => update("mobileNumber", event.target.value)} /></Field>
          <Field label="Email address"><div className="relative"><Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input type="email" className="pl-10" value={form.email} onChange={(event) => update("email", event.target.value)} /></div></Field>
          <Field label="Address" className="sm:col-span-2"><div className="relative"><MapPin className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-10" value={form.address} onChange={(event) => update("address", event.target.value)} /></div></Field>
        </div>
      </section>

      <section className="space-y-4 rounded-3xl border bg-card p-6 shadow-sm sm:p-8">
        <SectionTitle icon={<ShieldCheck className="h-5 w-5" />} title="Tax registration" description="Tax identifier fields change to match the selected registration status." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Registration status" required><select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.taxRegistrationStatus} onChange={(event) => setForm((current) => ({ ...current, taxRegistrationStatus: event.target.value as RegistrationStatus, panNumber: "", vatNumber: "", registrationReference: "", foreignRegistrationNumber: "" }))}>{statuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select></Field>
          {taxIdentifierFields()}
        </div>
      </section>

      {tdsEnabled && <section className="space-y-4 rounded-3xl border bg-card p-6 shadow-sm sm:p-8">
        <SectionTitle icon={<ShieldCheck className="h-5 w-5" />} title="Withholding tax (TDS)" description="TDS is available because it is enabled in company configuration." />
        {companyLoading && <p className="text-sm text-muted-foreground">Loading company tax settings…</p>}
        {loadingError && <p role="alert" className="text-sm text-destructive">{loadingError}</p>}
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-sm"><input type="checkbox" checked={form.tdsEligible} onChange={(event) => setForm((current) => ({ ...current, tdsEligible: event.target.checked, ...(event.target.checked ? {} : { tdsPayableRuleId: "", tdsReceivableRuleId: "" }) }))} className="mt-1 h-4 w-4 accent-primary" /><span><strong className="block">Apply TDS to this party</strong><span className="text-muted-foreground">Select an active rule for each applicable party role.</span></span></label>
        {form.tdsEligible && <div className={`grid gap-4 ${customerRole && vendorRole ? "sm:grid-cols-2" : ""}`}>
          {vendorRole && <Field label="Vendor payment rule" required><SearchableSelect<WithholdingTaxRule> valueId={form.tdsPayableRuleId} options={ruleOptions("withheld_by_company")} onChange={(id) => update("tdsPayableRuleId", id)} getLabel={(rule) => `${rule.name} (${rule.rate}%)`} getDetail={(rule) => rule.code} placeholder="Select active TDS rule" emptyText="No active vendor payment rules" /></Field>}
          {customerRole && <Field label="Customer receipt rule" required><SearchableSelect<WithholdingTaxRule> valueId={form.tdsReceivableRuleId} options={ruleOptions("withheld_from_company")} onChange={(id) => update("tdsReceivableRuleId", id)} getLabel={(rule) => `${rule.name} (${rule.rate}%)`} getDetail={(rule) => rule.code} placeholder="Select active TDS rule" emptyText="No active customer receipt rules" /></Field>}
          <div className="sm:col-span-2"><Button type="button" variant="outline" onClick={() => { setRuleName(""); setRuleRate("0"); setRuleThreshold("0"); setRuleCalculationBase("net_before_vat"); setRuleEffectiveFrom(new Date().toISOString().slice(0, 10)); setRuleEffectiveTo(""); setRuleLegalReference(""); setRuleCategories(""); setRuleAccountId(""); setRuleDirection(vendorRole ? "withheld_by_company" : "withheld_from_company"); setRuleStep(1); setRuleDialogOpen(true); }}><Plus className="mr-2 h-4 w-4" />Add a new TDS rule</Button><p className="mt-2 text-xs text-muted-foreground">New rules are saved as drafts and must be activated in Tax Configuration before assignment.</p></div>
        </div>}
      </section>}

      <section className="space-y-4 rounded-3xl border bg-card p-6 shadow-sm sm:p-8">
        <SectionTitle icon={<Users className="h-5 w-5" />} title="Credit terms and opening balance" description="Opening balances are optional and preserve existing posting behavior." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Credit days"><Input type="number" min="0" value={form.creditDays} onChange={(event) => update("creditDays", event.target.value)} /></Field>
          <Field label="Credit limit"><Input type="number" min="0" step="0.01" value={form.creditLimit} onChange={(event) => update("creditLimit", event.target.value)} /></Field>
        </div>
        <div className="space-y-4 rounded-2xl border border-dashed p-4">
          <div><h3 className="font-semibold">Opening balance (optional)</h3><p className="text-xs text-muted-foreground">Amounts use company base currency. The reference and date are generated automatically.</p></div>
          {hasOpeningBalance && <Field label="Opening trial-balance counterpart" required><select value={counterpartAccountId} onChange={(event) => setCounterpartAccountId(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Select balance-sheet account</option>{counterpartAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></Field>}
          <div className="grid gap-4 sm:grid-cols-2">
            {customerRole && <><Field label="Trade receivable amount"><Input type="number" min="0" step="0.01" value={openingAmounts.receivableAmount} onChange={(event) => setOpeningAmounts((current) => ({ ...current, receivableAmount: event.target.value }))} /></Field><Field label="Customer advance amount"><Input type="number" min="0" step="0.01" value={openingAmounts.customerAdvanceAmount} onChange={(event) => setOpeningAmounts((current) => ({ ...current, customerAdvanceAmount: event.target.value }))} /></Field></>}
            {vendorRole && <><Field label="Trade payable amount"><Input type="number" min="0" step="0.01" value={openingAmounts.payableAmount} onChange={(event) => setOpeningAmounts((current) => ({ ...current, payableAmount: event.target.value }))} /></Field><Field label="Vendor advance amount"><Input type="number" min="0" step="0.01" value={openingAmounts.supplierAdvanceAmount} onChange={(event) => setOpeningAmounts((current) => ({ ...current, supplierAdvanceAmount: event.target.value }))} /></Field></>}
          </div>
        </div>
      </section>

      {duplicates.length > 0 && <div role="status" className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4 text-sm"><strong className="text-amber-700">Possible duplicate party</strong><ul className="mt-2 list-inside list-disc text-muted-foreground">{duplicates.map((warning) => <li key={warning.id}>{warning.name} — matches {warning.reasons.join(", ")}</li>)}</ul><p className="mt-2 text-xs">You can continue, but review existing records to avoid duplicates.</p></div>}
      {loadingError && <p role="alert" className="text-sm text-destructive">{loadingError}</p>}
      {(error || message) && <p role={error ? "alert" : "status"} className={`rounded-xl p-3 text-sm ${error ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"}`}>{error || message}</p>}
      <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-5"><Button type="submit" disabled={saving || created || accountsLoading || (form.tdsEligible && companyLoading)}><Save className="mr-2 h-4 w-4" />{saving ? "Saving…" : `Create ${partyLabel}`}</Button></div>
    </form>

    <AddAccountGroupDialog open={ledgerOpen} mode="account" onClose={() => setLedgerOpen(false)} initialType={ledgerType} initialParentId={ledgerContext === "party" ? accounts.find((account) => account.isGroup && account.controlPurpose === (ledgerType === "asset" ? "trade_receivable" : "trade_payable"))?.id : accounts.find((account) => account.isGroup && !account.parentId && account.type === ledgerType)?.id} parentOptions={parentOptions} requireParent showPostCreateActions={false} onSuccess={async (createdAccount) => { await refreshAccounts(createdAccount.id, ledgerType); setLedgerOpen(false); }} />

    {ruleDialogOpen && createPortal(<div className="fixed inset-0 z-[10000] grid place-items-center bg-black/50 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRuleDialogOpen(false); }}>
      <form role="dialog" aria-modal="true" aria-labelledby="party-tds-rule-title" onSubmit={(event) => { event.preventDefault(); if (ruleStep < 3) { setRuleStep((step) => (step + 1) as 2 | 3); return; } void createRule(); }} className="w-full max-w-xl rounded-2xl border bg-background text-foreground shadow-2xl">
        <div className="flex items-start justify-between border-b p-5"><div><h2 id="party-tds-rule-title" className="font-bold">Create TDS rule draft</h2><p className="mt-1 text-sm text-muted-foreground">Step {ruleStep} of 3 · {ruleStep === 1 ? "Applicability" : ruleStep === 2 ? "Rate" : "Effective date and account"}</p></div><Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={() => setRuleDialogOpen(false)}><X className="h-4 w-4" /></Button></div>
        <div className="space-y-4 p-5">
          {ruleStep === 1 && <><Field label="Rule name" required><Input value={ruleName} onChange={(event) => setRuleName(event.target.value)} placeholder="Rent, service fee, or commission" required /></Field><Field label="Rule type" required><select value={ruleDirection} onChange={(event) => { setRuleDirection(event.target.value as typeof ruleDirection); setRuleAccountId(""); }} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="withheld_by_company">We deduct TDS from vendor payments</option><option value="withheld_from_company">Customer deducts TDS from our receipts</option></select></Field></>}
          {ruleStep === 2 && <div className="grid gap-4 sm:grid-cols-2"><Field label="TDS rate (%)" required><Input type="number" min="0" max="100" step="0.0001" value={ruleRate} onChange={(event) => setRuleRate(event.target.value)} required /></Field><Field label="Apply above this amount"><Input type="number" min="0" step="0.01" value={ruleThreshold} onChange={(event) => setRuleThreshold(event.target.value)} /></Field><Field label="Calculate from" className="sm:col-span-2"><select value={ruleCalculationBase} onChange={(event) => setRuleCalculationBase(event.target.value as typeof ruleCalculationBase)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="net_before_vat">Amount before VAT</option><option value="gross">Total including VAT</option></select></Field></div>}
          {ruleStep === 3 && <div className="grid gap-4 sm:grid-cols-2"><Field label="Effective from" required><Input type="date" value={ruleEffectiveFrom} onChange={(event) => setRuleEffectiveFrom(event.target.value)} required /></Field><Field label="Effective to (optional)"><Input type="date" value={ruleEffectiveTo} onChange={(event) => setRuleEffectiveTo(event.target.value)} /></Field><Field label="Legal reference (optional)" className="sm:col-span-2"><Input value={ruleLegalReference} onChange={(event) => setRuleLegalReference(event.target.value)} /></Field><Field label="Payment types (comma-separated, optional)" className="sm:col-span-2"><Input value={ruleCategories} onChange={(event) => setRuleCategories(event.target.value)} placeholder="Rent, service fee, commission" /></Field><Field label={ruleDirection === "withheld_by_company" ? "TDS payable account" : "TDS receivable account"} required className="sm:col-span-2"><select value={ruleAccountId} onChange={(event) => setRuleAccountId(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Select account</option>{accounts.filter((account) => account.isActive !== false && account.isPostable && !account.isGroup && account.type === (ruleDirection === "withheld_by_company" ? "liability" : "asset")).map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select><Button type="button" variant="outline" className="mt-2" onClick={() => openLedgerDialog(ruleDirection === "withheld_by_company" ? "liability" : "asset", "tds")}><Plus className="mr-2 h-4 w-4" />Add ledger account</Button></Field><p className="rounded-xl bg-amber-500/10 p-3 text-sm text-muted-foreground sm:col-span-2">This rule will be saved inactive. Review and activate it in Tax Configuration before assigning it to a party.</p></div>}
        </div>
        <div className="flex justify-between border-t p-4"><Button type="button" variant="outline" onClick={() => ruleStep === 1 ? setRuleDialogOpen(false) : setRuleStep((step) => (step - 1) as 1 | 2)}>Back</Button>{ruleStep < 3 ? <Button type="button" disabled={ruleStep === 1 && !ruleName.trim()} onClick={() => setRuleStep((step) => (step + 1) as 2 | 3)}>Continue</Button> : <Button type="submit" disabled={saving || !ruleAccountId}>{saving ? "Saving…" : "Save draft"}</Button>}</div>
      </form>
    </div>, document.body)}
  </div>;
}

function Field({ label, required, className = "", children }: { label: string; required?: boolean; className?: string; children: React.ReactNode }) {
  return <label className={`block space-y-1.5 text-sm font-medium ${className}`}><span>{label}{required ? " *" : ""}</span>{children}</label>;
}

function SectionTitle({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">{icon}</span><div><h2 className="font-semibold">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{description}</p></div></div>;
}
