"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { BookPlus, Building2, CalendarClock, Check, ChevronDown, ContactRound, Globe, Handshake, Link as LinkIcon, Mail, MapPin, Phone, Plus, Search, Save, ShieldCheck, Smartphone, Truck, UserRound, X } from "lucide-react";
import { Button, Input } from "@lekhaly/ui";
import AddAccountGroupDialog from "@/components/app/add-account-group-dialog";
import PageHeader from "@/components/app/page-header";
import SearchableSelect from "@/components/app/searchable-select";
import DualDateInput from "@/components/app/dual-date-input";
import { listAccounts, type AccountRecord } from "@/lib/api/accounts";
import { getCompany } from "@/lib/api/auth";
import { createParty, findPartyCreateDuplicates, type PartyDuplicateWarning, type PartyRecord } from "@/lib/api/parties";
import { createWithholdingTaxRule, listWithholdingTaxRules, type WithholdingTaxRule, type WithholdingTaxRuleInput } from "@/lib/api/taxes";
import { normalizePartyMobileNumber } from "@/lib/party-mobile-number";
import { PhoneInput } from "react-international-phone";

type PartyType = "customer" | "supplier" | "both";
type RegistrationStatus = "unknown" | "vat_registered" | "pan_registered" | "unregistered_business" | "unregistered_individual" | "foreign";
type RelatedPartyType = Exclude<NonNullable<PartyRecord["relatedPartyType"]>, "none">;
type RelatedPartyStatus = "unclassified" | "unrelated" | "related";
type FormState = {
  name: string;
  type: PartyType;
  receivableAccountId: string;
  payableAccountId: string;
  phone: string;
  mobileNumber: string;
  email: string;
  website: string;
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
  relatedPartyStatus: RelatedPartyStatus;
  relatedPartyType: RelatedPartyType | "";
  relatedPartyFrom: string;
  relatedPartyTo: string;
  relatedPartyOngoing: boolean;
  relatedPartyDetails: string;
};

const relatedPartyTypes: { id: RelatedPartyType; name: string }[] = [
  { id: "parent_company", name: "Parent company" },
  { id: "subsidiary", name: "Subsidiary" },
  { id: "fellow_subsidiary", name: "Fellow subsidiary" },
  { id: "associate", name: "Associate" },
  { id: "joint_venture", name: "Joint venture" },
  { id: "key_management", name: "Director / Key management" },
  { id: "controlling_shareholder", name: "Controlling or influential shareholder" },
  { id: "close_family", name: "Close family member" },
  { id: "director_controlled", name: "Entity controlled by a director" },
  { id: "other", name: "Other related party" },
];

const statuses: { value: RegistrationStatus; label: string }[] = [
  { value: "unknown", label: "Not classified" },
  { value: "vat_registered", label: "VAT registered" },
  { value: "pan_registered", label: "PAN only" },
  { value: "unregistered_business", label: "Unregistered business" },
  { value: "unregistered_individual", label: "Unregistered individual" },
  { value: "foreign", label: "Foreign party" },
];

const registrationStatusOptions = statuses.map((status) => ({
  id: status.value,
  name: status.label,
}));

const isValidEmail = (value: string) => value.length <= 254 && !/\s/.test(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const isValidPartyAddress = (value: string) =>
  value.length <= 500 && /^[\p{Script=Devanagari}\p{Script=Latin}\p{N}\s.,;:!?'’"()\-/#&+]*$/u.test(value);

const normalizeWebsite = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048 || /\s/.test(trimmed)) return null;
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(normalized);
    return normalized.length <= 2048 && (url.protocol === "http:" || url.protocol === "https:") && url.hostname.includes(".")
      ? normalized
      : null;
  } catch {
    return null;
  }
};

const accountOptions = (accounts: AccountRecord[], purpose: "trade_receivable" | "trade_payable") =>
  accounts.filter((account) => account.isActive !== false && account.isPostable && !account.isGroup && account.controlPurpose === purpose);

const roleStyles: Record<PartyType, { selected: string; icon: string; sectionIcon: string; fieldIcon: string; back: string; backBorder: string; button: string }> = {
  customer: {
    selected: "border-emerald-500 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200",
    icon: "bg-emerald-600",
    sectionIcon: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    fieldIcon: "text-emerald-600 dark:text-emerald-400",
    back: "text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400",
    backBorder: "border-emerald-500",
    button: "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20",
  },
  supplier: {
    selected: "border-orange-500 bg-orange-500/10 text-orange-800 dark:text-orange-200",
    icon: "bg-orange-600",
    sectionIcon: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
    fieldIcon: "text-orange-600 dark:text-orange-400",
    back: "text-orange-600 hover:bg-orange-500/10 dark:text-orange-400",
    backBorder: "border-orange-500",
    button: "bg-orange-600 hover:bg-orange-700 shadow-orange-500/20",
  },
  both: {
    selected: "border-indigo-500 bg-indigo-500/10 text-indigo-800 dark:text-indigo-200",
    icon: "bg-indigo-600",
    sectionIcon: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    fieldIcon: "text-indigo-600 dark:text-indigo-400",
    back: "text-indigo-600 hover:bg-indigo-500/10 dark:text-indigo-400",
    backBorder: "border-indigo-500",
    button: "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-500/20",
  },
};

export default function PartyCreateForm() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedType = searchParams.get("type");
  const initialType: PartyType = requestedType === "supplier" || requestedType === "both" ? requestedType : "customer";
  const [form, setForm] = React.useState<FormState>({
    name: "", type: initialType, receivableAccountId: "", payableAccountId: "",
    phone: "", mobileNumber: "", email: "", website: "", address: "", taxRegistrationStatus: "unknown",
    panNumber: "", vatNumber: "", registrationReference: "", foreignRegistrationNumber: "",
    tdsEligible: false, tdsPayableRuleId: "", tdsReceivableRuleId: "", creditDays: "", creditLimit: "",
    relatedPartyStatus: "unclassified", relatedPartyType: "", relatedPartyFrom: "", relatedPartyTo: "", relatedPartyOngoing: true, relatedPartyDetails: "",
  });
  const [accounts, setAccounts] = React.useState<AccountRecord[]>([]);
  const [openingAmounts, setOpeningAmounts] = React.useState({
    receivableAmount: "0", payableAmount: "0", customerAdvanceAmount: "0", supplierAdvanceAmount: "0",
  });
  const [openingLedgerIds, setOpeningLedgerIds] = React.useState({ customerAdvanceAccountId: "", supplierAdvanceAccountId: "" });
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
  const [ledgerContext, setLedgerContext] = React.useState<"party" | "tds" | "customer_advance" | "supplier_advance">("party");
  const [accountsLoading, setAccountsLoading] = React.useState(true);
  const [companyLoading, setCompanyLoading] = React.useState(true);
  const hasOpeningBalance = Object.values(openingAmounts).some((amount) => Number(amount) > 0);
  const customerRole = form.type !== "supplier";
  const vendorRole = form.type !== "customer";
  const partyLabel = form.type === "supplier" ? "Vendor" : form.type === "both" ? "Customer & Vendor" : "Customer";
  const roleStyle = roleStyles[form.type];
  const partyListPath = form.type === "supplier" ? "/vendors" : form.type === "both" ? "/parties" : "/customers";
  const receivableAccounts = accountOptions(accounts, "trade_receivable");
  const payableAccounts = accountOptions(accounts, "trade_payable");
  const customerAdvanceAccounts = accounts.filter((account) => account.isActive !== false && account.isPostable && !account.isGroup && account.type === "liability" && account.controlPurpose === "customer_advance");
  const supplierAdvanceAccounts = accounts.filter((account) => account.isActive !== false && account.isPostable && !account.isGroup && account.type === "asset" && account.controlPurpose === "supplier_advance");
  const defaultCustomerAdvanceAccountId = openingLedgerIds.customerAdvanceAccountId || customerAdvanceAccounts[0]?.id || "";
  const defaultSupplierAdvanceAccountId = openingLedgerIds.supplierAdvanceAccountId || supplierAdvanceAccounts[0]?.id || "";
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

  const setRelatedPartyStatus = (status: RelatedPartyStatus) => {
    setForm((current) => ({
      ...current,
      relatedPartyStatus: status,
      relatedPartyType: status === "related"
        ? current.relatedPartyStatus === "related" ? current.relatedPartyType : ""
        : "",
      relatedPartyFrom: status === "related" ? current.relatedPartyFrom : "",
      relatedPartyTo: status === "related" ? current.relatedPartyTo : "",
      relatedPartyOngoing: status === "related" ? current.relatedPartyOngoing : true,
      relatedPartyDetails: status === "related" ? current.relatedPartyDetails : "",
    }));
  };

  const resetForm = () => {
    setForm({
      name: "", type: initialType, receivableAccountId: "", payableAccountId: "",
      phone: "", mobileNumber: "", email: "", website: "", address: "", taxRegistrationStatus: "unknown",
      panNumber: "", vatNumber: "", registrationReference: "", foreignRegistrationNumber: "",
      tdsEligible: false, tdsPayableRuleId: "", tdsReceivableRuleId: "", creditDays: "", creditLimit: "",
      relatedPartyStatus: "unclassified", relatedPartyType: "", relatedPartyFrom: "", relatedPartyTo: "", relatedPartyOngoing: true, relatedPartyDetails: "",
    });
    setOpeningAmounts({ receivableAmount: "0", payableAmount: "0", customerAdvanceAmount: "0", supplierAdvanceAmount: "0" });
    setOpeningLedgerIds({ customerAdvanceAccountId: "", supplierAdvanceAccountId: "" });
    setDuplicates([]);
    setError("");
    setMessage("");
    setCreated(false);
  };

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
    } else if (selectId && ledgerContext === "customer_advance" && selectedAccount?.controlPurpose === "customer_advance") {
      setOpeningLedgerIds((current) => ({ ...current, customerAdvanceAccountId: selectId }));
    } else if (selectId && ledgerContext === "supplier_advance" && selectedAccount?.controlPurpose === "supplier_advance") {
      setOpeningLedgerIds((current) => ({ ...current, supplierAdvanceAccountId: selectId }));
    } else if (selectId && type === "asset" && selectedAccount?.controlPurpose === "trade_receivable") {
      update("receivableAccountId", selectId);
    } else if (selectId && type === "liability" && selectedAccount?.controlPurpose === "trade_payable") {
      update("payableAccountId", selectId);
    }
  };

  const openLedgerDialog = (type: "asset" | "liability", context: "party" | "tds" | "customer_advance" | "supplier_advance" = "party") => {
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
        receivableAccountId: ruleDirection === "withheld_from_company" ? ruleAccountId : null, isActive: true,
      };
      const generatedCode = ruleName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "TDS-RULE";
      const createdRule = await createWithholdingTaxRule({ ...body, code: `TDS-${generatedCode}` });
      if (!createdRule.isActive) throw new Error("The TDS rule was created but is not active. Check Tax Configuration before assigning it.");
      setRules((current) => [...current.filter((rule) => rule.isActive && rule.id !== createdRule.id), createdRule]);
      setForm((current) => ({
        ...current,
        ...(ruleDirection === "withheld_by_company" ? { tdsPayableRuleId: createdRule.id } : { tdsReceivableRuleId: createdRule.id }),
      }));
      setMessage("TDS rule activated and selected for this party.");
      setRuleDialogOpen(false);
      setRuleStep(1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not create and activate the TDS rule.");
    } finally {
      setSaving(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!form.name.trim()) { setError("Enter a customer or company name."); return; }
    const phoneNumber = normalizePartyMobileNumber(form.phone);
    if (form.phone.trim() && !phoneNumber) { setError("Enter a valid phone number with a country calling code."); return; }
    const mobileNumber = normalizePartyMobileNumber(form.mobileNumber);
    if (form.mobileNumber.trim() && !mobileNumber) {
      setError("Enter a valid mobile number with its country calling code (for example, +1 202 555 0123)."); return;
    }
    if (form.email && !isValidEmail(form.email)) {
      setError("Enter a valid email address with no spaces (maximum 254 characters)."); return;
    }
    const normalizedWebsite = normalizeWebsite(form.website);
    if (form.website.trim() && !normalizedWebsite) {
      setError("Enter a valid domain or HTTP/HTTPS website URL (maximum 2,048 characters)."); return;
    }
    if (!isValidPartyAddress(form.address)) {
      setError("Address can contain Nepali or English letters, numbers, spaces, and normal punctuation (maximum 500 characters)."); return;
    }
    if (customerRole && !receivableAccounts.some((account) => account.id === form.receivableAccountId)) {
      setError("Choose a valid trade receivable ledger account."); return;
    }
    if (vendorRole && !payableAccounts.some((account) => account.id === form.payableAccountId)) {
      setError("Choose a valid trade payable ledger account."); return;
    }
    if (form.taxRegistrationStatus === "vat_registered" && (!/^\d{9}$/.test(form.panNumber.trim()) || !/^\d{9}$/.test(form.vatNumber.trim()))) {
      setError("Enter a valid 9-digit PAN/VAT number for this VAT-registered party."); return;
    }
    if (form.taxRegistrationStatus === "pan_registered" && !/^\d{9}$/.test(form.panNumber.trim())) {
      setError("Enter a valid 9-digit PAN number for this PAN-registered party."); return;
    }
    if (form.tdsEligible && vendorRole && !form.tdsPayableRuleId) { setError("Choose an active TDS rule for vendor payments."); return; }
    if (form.tdsEligible && customerRole && !form.tdsReceivableRuleId) { setError("Choose an active TDS rule for customer receipts."); return; }
    if (form.relatedPartyStatus === "related" && !form.relatedPartyType) { setError("Choose a relationship type."); return; }
    if (form.relatedPartyStatus === "related" && !form.relatedPartyOngoing && !form.relatedPartyTo) { setError("Choose a relationship end date."); return; }
    if (form.relatedPartyStatus === "related" && form.relatedPartyFrom && form.relatedPartyTo && form.relatedPartyTo < form.relatedPartyFrom) {
      setError("Relationship end date must be on or after the start date."); return;
    }

    setSaving(true);
    try {
      const result = await createParty({
        name: form.name.trim(), type: form.type, receivableAccountId: customerRole ? form.receivableAccountId : undefined,
        payableAccountId: vendorRole ? form.payableAccountId : undefined, email: form.email.trim() || undefined,
        phone: phoneNumber || undefined,
        mobileNumber: mobileNumber || undefined,
        website: normalizedWebsite || undefined,
        address: form.address.trim() || undefined, panNumber: form.panNumber.trim() || undefined,
        vatNumber: form.vatNumber.trim() || undefined, taxRegistrationStatus: form.taxRegistrationStatus,
        registrationReference: form.registrationReference.trim() || undefined,
        foreignRegistrationNumber: form.foreignRegistrationNumber.trim() || undefined,
        tdsEligible: form.tdsEligible, tdsPayableRuleId: form.tdsEligible && vendorRole ? form.tdsPayableRuleId : null,
        tdsReceivableRuleId: form.tdsEligible && customerRole ? form.tdsReceivableRuleId : null,
        creditDays: form.creditDays ? Number(form.creditDays) : undefined,
        creditLimit: form.creditLimit ? Number(form.creditLimit) : undefined,
        relatedPartyType: form.relatedPartyStatus === "unclassified" ? null : form.relatedPartyStatus === "unrelated" ? "none" : form.relatedPartyType || undefined,
        relatedPartyFrom: form.relatedPartyStatus === "related" ? form.relatedPartyFrom || undefined : undefined,
        relatedPartyTo: form.relatedPartyStatus === "related" && !form.relatedPartyOngoing ? form.relatedPartyTo : undefined,
        relatedPartyDetails: form.relatedPartyStatus === "related" ? form.relatedPartyDetails.trim() || undefined : undefined,
        openingBalance: hasOpeningBalance ? {
          receivableAccountId: customerRole ? form.receivableAccountId : undefined,
          payableAccountId: vendorRole ? form.payableAccountId : undefined,
          customerAdvanceAccountId: customerRole ? defaultCustomerAdvanceAccountId : undefined,
          supplierAdvanceAccountId: vendorRole ? defaultSupplierAdvanceAccountId : undefined,
          receivableAmount: customerRole ? Number(openingAmounts.receivableAmount) || 0 : 0,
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
    if (form.taxRegistrationStatus === "vat_registered") return <Field label="PAN/VAT Number" icon={<ShieldCheck />} required><Input className="h-12 rounded-xl" inputMode="numeric" pattern="[0-9]{9}" minLength={9} maxLength={9} placeholder="9-digit PAN/VAT number" value={form.panNumber} onChange={(event) => { const value = event.target.value.replace(/\D/g, "").slice(0, 9); setForm((current) => ({ ...current, panNumber: value, vatNumber: value })); }} required /></Field>;
    if (form.taxRegistrationStatus === "pan_registered") return <Field label="PAN Number" required><Input className="h-12 rounded-xl" inputMode="numeric" pattern="[0-9]{9}" minLength={9} maxLength={9} placeholder="9-digit PAN number" value={form.panNumber} onChange={(event) => update("panNumber", event.target.value.replace(/\D/g, "").slice(0, 9))} required /></Field>;
    if (form.taxRegistrationStatus === "unregistered_business" || form.taxRegistrationStatus === "unregistered_individual") {
      return <Field label="Reference Number (Optional)"><Input className="h-12 rounded-xl" value={form.registrationReference} onChange={(event) => update("registrationReference", event.target.value)} /></Field>;
    }
    if (form.taxRegistrationStatus === "foreign") return <Field label="Foreign Reference Number (Optional)"><Input className="h-12 rounded-xl" value={form.foreignRegistrationNumber} onChange={(event) => update("foreignRegistrationNumber", event.target.value)} /></Field>;
    return null;
  };

  const ruleOptions = (direction: "withheld_by_company" | "withheld_from_company") =>
    rules.filter((rule) => rule.isActive && rule.direction === direction &&
      (direction === "withheld_by_company" ? rule.appliesTo === "payment" || rule.appliesTo === "both" : rule.appliesTo === "receipt" || rule.appliesTo === "both"));

  return <div className="mx-auto max-w-6xl space-y-6 pb-8">
    <PageHeader
      title={`Add New ${partyLabel}`}
      description="Choose a party role, assign its control ledgers, and enter the party details."
      icon={form.type === "supplier" ? Truck : form.type === "both" ? Handshake : UserRound}
      iconContainerClassName={`${roleStyle.icon} shadow-lg`}
      backClassName={roleStyle.back}
      backContainerClassName={roleStyle.backBorder}
      headerClassName="mt-0"
      showBack
      backHref="/parties"
    />
    <form onSubmit={submit} className="space-y-6">
      <section className="space-y-4 rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
        <div><h2 className="font-semibold">Party role</h2><p className="mt-1 text-sm text-muted-foreground">Choose how this party trades with your company.</p></div>
        <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Party role">
          {([
            ["customer", "Customer", "Sales and Receivables", UserRound],
            ["supplier", "Vendor", "Purchases and Payables", Truck],
            ["both", "Customer & Vendor", "Both Trading Roles", Handshake],
          ] as const).map(([type, label, description, Icon]) => <button key={type} type="button" role="radio" aria-checked={form.type === type} onClick={() => handleRoleChange(type)} className={`flex min-h-24 items-center gap-3 rounded-2xl border p-4 text-left transition ${form.type === type ? roleStyles[type].selected : "border-border bg-background hover:border-muted-foreground/40 hover:bg-muted/40"}`}><span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white ${roleStyles[type].icon}`}><Icon className="h-5 w-5" /></span><span className="min-w-0 flex-1"><strong className="block">{label}</strong><span className="mt-1 block text-xs opacity-80">{description}</span></span>{form.type === type && <Check className="h-4 w-4 shrink-0" />}</button>)}
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="space-y-5 rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
          <SectionTitle icon={<ContactRound className="h-5 w-5" />} iconClassName={roleStyle.sectionIcon} title="Party details" description="Contact information used on invoices, receipts, and account records." />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={form.type === "customer" ? "Customer or Company name" : form.type === "supplier" ? "Vendor or Company Name" : "Party or Company Name"} icon={<Building2 />} iconClassName={roleStyle.fieldIcon} required className="sm:col-span-2"><Input autoFocus className="h-12 rounded-xl" value={form.name} onChange={(event) => update("name", event.target.value)} placeholder="Enter the Customer, Vendor, or Business Name" required /></Field>
            <Field label="Phone number"><PhoneInput defaultCountry="np" value={form.phone} onChange={(value) => update("phone", value)} inputProps={{ autoComplete: "tel", "aria-label": "Phone number" }} className="lekhaly-phone-input" /></Field>
            <Field label="Mobile number"><PhoneInput defaultCountry="np" value={form.mobileNumber} onChange={(value) => update("mobileNumber", value)} inputProps={{ autoComplete: "tel-national", "aria-label": "Mobile number" }} className="lekhaly-phone-input" /></Field>
            <Field label="Email address"><ContactInput icon={<Mail />} iconClassName={roleStyle.fieldIcon}><Input type="email" maxLength={254} autoCapitalize="none" autoComplete="email" className="h-full w-0 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 shadow-none focus:border-transparent focus-visible:ring-0 focus-visible:ring-offset-0" value={form.email} onChange={(event) => update("email", event.target.value)} placeholder="info@company.com" /></ContactInput></Field>
            <Field label="Website"><ContactInput icon={<Globe />} iconClassName={roleStyle.fieldIcon}><Input type="text" inputMode="url" autoCapitalize="none" maxLength={2048} className="h-full w-0 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 shadow-none focus:border-transparent focus-visible:ring-0 focus-visible:ring-offset-0" value={form.website} onChange={(event) => update("website", event.target.value)} onBlur={(event) => { const normalized = normalizeWebsite(event.target.value); if (normalized) update("website", normalized); }} placeholder="www.company.com.np" /></ContactInput></Field>
            <div className="space-y-2 sm:col-span-2"><Field label="Business address"><ContactInput icon={<MapPin />} iconClassName={roleStyle.fieldIcon}><Input maxLength={500} className="h-full w-0 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 shadow-none focus:border-transparent focus-visible:ring-0 focus-visible:ring-offset-0" value={form.address} onChange={(event) => update("address", event.target.value)} placeholder="Tole, ward, municipality, district" /></ContactInput></Field><p className="text-xs text-muted-foreground">Optional here; an address may be required on applicable invoices or registration documents.</p></div>
          </div>
        </section>

        <div className="space-y-6">
          {(customerRole || vendorRole) && <section className="space-y-5 rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
            <SectionTitle icon={<BookPlus className="h-5 w-5" />} iconClassName={roleStyle.sectionIcon} title="Required ledger accounts" description="Select the control ledgers for this party's trading roles." />
            {loadingError && <p role="alert" className="text-sm text-destructive">{loadingError}</p>}
            <div className={`grid gap-4 ${customerRole && vendorRole ? "sm:grid-cols-2" : ""}`}>
              {customerRole && <Field label="Trade receivable account" required><div className="flex items-center gap-2 rounded-2xl border border-input bg-muted/20 p-1.5"><SearchableSelect<AccountRecord> className="min-w-0 flex-1" buttonClassName="h-10 w-full rounded-lg border-0 bg-transparent px-3 shadow-none hover:bg-muted/40" leftIcon={<Search className="h-4 w-4 text-muted-foreground" />} value={form.receivableAccountId} options={receivableAccounts} onChange={(id) => update("receivableAccountId", id)} getLabel={(account) => `${account.code} · ${account.name}`} placeholder="Select receivable ledger" emptyText="No trade receivable accounts available" /><Button type="button" className={`h-10 shrink-0 rounded-full px-4 text-xs font-bold uppercase tracking-wide text-white shadow-sm ${roleStyle.button}`} aria-label="Add ledger" onClick={() => openLedgerDialog("asset")}><Plus className="mr-1.5 h-4 w-4" />Add ledger</Button></div>{!receivableAccounts.length && !accountsLoading && <span className="text-xs text-muted-foreground">Add a ledger under the trade receivables group.</span>}</Field>}
              {vendorRole && <Field label="Trade payable account" required><div className="flex items-center gap-2 rounded-2xl border border-input bg-muted/20 p-1.5"><SearchableSelect<AccountRecord> className="min-w-0 flex-1" buttonClassName="h-10 w-full rounded-lg border-0 bg-transparent px-3 shadow-none hover:bg-muted/40" leftIcon={<Search className="h-4 w-4 text-muted-foreground" />} value={form.payableAccountId} options={payableAccounts} onChange={(id) => update("payableAccountId", id)} getLabel={(account) => `${account.code} · ${account.name}`} placeholder="Select payable ledger" emptyText="No trade payable accounts available" /><Button type="button" className={`h-10 shrink-0 rounded-full px-4 text-xs font-bold uppercase tracking-wide text-white shadow-sm ${roleStyle.button}`} aria-label="Add ledger" onClick={() => openLedgerDialog("liability")}><Plus className="mr-1.5 h-4 w-4" />Add ledger</Button></div>{!payableAccounts.length && !accountsLoading && <span className="text-xs text-muted-foreground">Add a ledger under the trade payables group.</span>}</Field>}
            </div>
          </section>}

          <section className="space-y-5 rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
            <SectionTitle icon={<ShieldCheck className="h-5 w-5" />} iconClassName={roleStyle.sectionIcon} title="Tax registration" description="Tax identifier fields change to match the selected registration status." />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Registration Status" required><SearchableSelect<{ id: RegistrationStatus; name: string }> className="w-full min-w-0" valueId={form.taxRegistrationStatus} options={registrationStatusOptions} onChange={(_id, option) => { if (!option) return; setForm((current) => ({ ...current, taxRegistrationStatus: option.id, panNumber: "", vatNumber: "", registrationReference: "", foreignRegistrationNumber: "" })); }} getLabel={(option) => option.name} leftIcon={<ShieldCheck className={`h-4 w-4 ${roleStyle.fieldIcon}`} />} placeholder="Choose registration status" emptyText="No registration statuses found" buttonClassName="h-12 w-full min-w-0 rounded-xl border-input bg-background px-3 text-sm shadow-sm" /></Field>
              {taxIdentifierFields()}
            </div>
          </section>

          {tdsEnabled && <section className="space-y-5 rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <SectionTitle icon={<ShieldCheck className="h-5 w-5" />} iconClassName={roleStyle.sectionIcon} title="Withholding tax (TDS)" description="Choose active TDS rules for this party's trading roles." />
              <span className="shrink-0 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Enabled</span>
            </div>
            {loadingError && <p role="alert" className="text-sm text-destructive">{loadingError}</p>}
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-sm"><input type="checkbox" checked={form.tdsEligible} onChange={(event) => setForm((current) => ({ ...current, tdsEligible: event.target.checked, ...(event.target.checked ? {} : { tdsPayableRuleId: "", tdsReceivableRuleId: "" }) }))} className="mt-1 h-4 w-4 accent-primary" /><span><strong className="block">Apply TDS to this party</strong><span className="text-muted-foreground">Select an active rule for each applicable party role.</span></span></label>
            {form.tdsEligible && <div className={`grid gap-4 ${customerRole && vendorRole ? "sm:grid-cols-2" : ""}`}>
              {vendorRole && <Field label="Vendor payment rule" required><div className="flex items-center gap-2 rounded-2xl border border-input bg-muted/20 p-1.5"><SearchableSelect<WithholdingTaxRule> className="min-w-0 flex-1" buttonClassName="h-10 w-full rounded-lg border-0 bg-transparent px-3 shadow-none hover:bg-muted/40" leftIcon={<Search className="h-4 w-4 text-muted-foreground" />} valueId={form.tdsPayableRuleId} options={ruleOptions("withheld_by_company")} onChange={(id) => update("tdsPayableRuleId", id)} getLabel={(rule) => `${rule.name} (${rule.rate}%)`} getDetail={(rule) => rule.code} placeholder="Select active TDS rule" emptyText="No active vendor payment rules" /><Button type="button" className={`h-10 shrink-0 rounded-full px-4 text-xs font-bold uppercase tracking-wide text-white shadow-sm ${roleStyle.button}`} onClick={() => { setRuleName(""); setRuleRate("0"); setRuleThreshold("0"); setRuleCalculationBase("net_before_vat"); setRuleEffectiveFrom(new Date().toISOString().slice(0, 10)); setRuleEffectiveTo(""); setRuleLegalReference(""); setRuleCategories(""); setRuleAccountId(""); setRuleDirection("withheld_by_company"); setRuleStep(1); setRuleDialogOpen(true); }}><Plus className="mr-2 h-4 w-4" />Add a new TDS rule</Button></div></Field>}
              {customerRole && <Field label="Customer receipt rule" required><div className="flex items-center gap-2 rounded-2xl border border-input bg-muted/20 p-1.5"><SearchableSelect<WithholdingTaxRule> className="min-w-0 flex-1" buttonClassName="h-10 w-full rounded-lg border-0 bg-transparent px-3 shadow-none hover:bg-muted/40" leftIcon={<Search className="h-4 w-4 text-muted-foreground" />} valueId={form.tdsReceivableRuleId} options={ruleOptions("withheld_from_company")} onChange={(id) => update("tdsReceivableRuleId", id)} getLabel={(rule) => `${rule.name} (${rule.rate}%)`} getDetail={(rule) => rule.code} placeholder="Select active TDS rule" emptyText="No active customer receipt rules" /><Button type="button" className={`h-10 shrink-0 rounded-full px-4 text-xs font-bold uppercase tracking-wide text-white shadow-sm ${roleStyle.button}`} onClick={() => { setRuleName(""); setRuleRate("0"); setRuleThreshold("0"); setRuleCalculationBase("net_before_vat"); setRuleEffectiveFrom(new Date().toISOString().slice(0, 10)); setRuleEffectiveTo(""); setRuleLegalReference(""); setRuleCategories(""); setRuleAccountId(""); setRuleDirection("withheld_from_company"); setRuleStep(1); setRuleDialogOpen(true); }}><Plus className="mr-2 h-4 w-4" />Add a new TDS rule</Button></div></Field>}
              <div className="sm:col-span-2"><p className="mt-2 text-xs text-muted-foreground">New rules are saved as drafts and must be activated in Tax Configuration before assignment.</p></div>
            </div>}
          </section>}
        </div>
      </div>

      <section className="space-y-5 rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
        <SectionTitle icon={<CalendarClock className="h-5 w-5" />} iconClassName={roleStyle.sectionIcon} title="Credit Terms" description="Set optional limits and opening balances for this party." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Credit Period (Days)"><Input type="number" min="0" className="h-12 rounded-xl" value={form.creditDays} onChange={(event) => update("creditDays", event.target.value)} /></Field>
          <Field label="Credit Limit"><Input type="number" min="0" step="0.01" className="h-12 rounded-xl" value={form.creditLimit} onChange={(event) => update("creditLimit", event.target.value)} /></Field>
        </div>
        <details className="group rounded-2xl border border-dashed bg-background/50 p-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
            <span><strong className="block font-semibold">Opening Balance <span className="font-normal text-muted-foreground">(Optional)</span></strong><span className="mt-1 block text-xs text-muted-foreground">Amounts use company base currency; reference and date are generated automatically.</span></span>
            <ChevronDown className={`h-5 w-5 shrink-0 ${roleStyle.fieldIcon} transition-transform group-open:rotate-180`} />
          </summary>
          <div className="mt-5 space-y-4 border-t pt-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {customerRole && <><Field label="Trade Receivable Amount"><Input type="number" min="0" step="0.01" className="h-12 rounded-xl" value={openingAmounts.receivableAmount} onChange={(event) => setOpeningAmounts((current) => ({ ...current, receivableAmount: event.target.value }))} /></Field><Field label="Receivable ledger"><div className="flex items-center gap-2 rounded-2xl border border-input bg-muted/20 p-1.5"><SearchableSelect<AccountRecord> className="min-w-0 flex-1" buttonClassName="h-10 w-full rounded-lg border-0 bg-transparent px-3 shadow-none hover:bg-muted/40" leftIcon={<Search className="h-4 w-4 text-muted-foreground" />} value={form.receivableAccountId} options={receivableAccounts} onChange={(id) => update("receivableAccountId", id)} getLabel={(account) => `${account.code} · ${account.name}`} placeholder="Select receivable ledger" emptyText="No trade receivable ledgers" /><Button type="button" className={`h-11 shrink-0 rounded-full px-5 text-sm font-bold uppercase tracking-wide text-white shadow-lg transition-all active:scale-95 ${roleStyle.button}`} onClick={() => openLedgerDialog("asset")}><Plus className="mr-2 h-4 w-4" />Add ledger</Button></div></Field><Field label="Customer Advance Amount"><Input type="number" min="0" step="0.01" className="h-12 rounded-xl" value={openingAmounts.customerAdvanceAmount} onChange={(event) => setOpeningAmounts((current) => ({ ...current, customerAdvanceAmount: event.target.value }))} /></Field><Field label="Customer advance ledger"><div className="flex items-center gap-2 rounded-2xl border border-input bg-muted/20 p-1.5"><SearchableSelect<AccountRecord> className="min-w-0 flex-1" buttonClassName="h-10 w-full rounded-lg border-0 bg-transparent px-3 shadow-none hover:bg-muted/40" leftIcon={<Search className="h-4 w-4 text-muted-foreground" />} value={defaultCustomerAdvanceAccountId} options={customerAdvanceAccounts} onChange={(id) => setOpeningLedgerIds((current) => ({ ...current, customerAdvanceAccountId: id }))} getLabel={(account) => `${account.code} · ${account.name}`} placeholder="Select customer advance ledger" emptyText="No customer advance ledgers" /><Button type="button" className={`h-11 shrink-0 rounded-full px-5 text-sm font-bold uppercase tracking-wide text-white shadow-lg transition-all active:scale-95 ${roleStyle.button}`} onClick={() => openLedgerDialog("liability", "customer_advance")}><Plus className="mr-2 h-4 w-4" />Add ledger</Button></div></Field></>}
              {vendorRole && <><Field label="Trade Payable Amount"><Input type="number" min="0" step="0.01" className="h-12 rounded-xl" value={openingAmounts.payableAmount} onChange={(event) => setOpeningAmounts((current) => ({ ...current, payableAmount: event.target.value }))} /></Field><Field label="Payable ledger"><div className="flex items-center gap-2 rounded-2xl border border-input bg-muted/20 p-1.5"><SearchableSelect<AccountRecord> className="min-w-0 flex-1" buttonClassName="h-10 w-full rounded-lg border-0 bg-transparent px-3 shadow-none hover:bg-muted/40" leftIcon={<Search className="h-4 w-4 text-muted-foreground" />} value={form.payableAccountId} options={payableAccounts} onChange={(id) => update("payableAccountId", id)} getLabel={(account) => `${account.code} · ${account.name}`} placeholder="Select payable ledger" emptyText="No trade payable ledgers" /><Button type="button" className={`h-11 shrink-0 rounded-full px-5 text-sm font-bold uppercase tracking-wide text-white shadow-lg transition-all active:scale-95 ${roleStyle.button}`} onClick={() => openLedgerDialog("liability")}><Plus className="mr-2 h-4 w-4" />Add ledger</Button></div></Field><Field label="Vendor Advance Amount"><Input type="number" min="0" step="0.01" className="h-12 rounded-xl" value={openingAmounts.supplierAdvanceAmount} onChange={(event) => setOpeningAmounts((current) => ({ ...current, supplierAdvanceAmount: event.target.value }))} /></Field><Field label="Supplier advance ledger"><div className="flex items-center gap-2 rounded-2xl border border-input bg-muted/20 p-1.5"><SearchableSelect<AccountRecord> className="min-w-0 flex-1" buttonClassName="h-10 w-full rounded-lg border-0 bg-transparent px-3 shadow-none hover:bg-muted/40" leftIcon={<Search className="h-4 w-4 text-muted-foreground" />} value={defaultSupplierAdvanceAccountId} options={supplierAdvanceAccounts} onChange={(id) => setOpeningLedgerIds((current) => ({ ...current, supplierAdvanceAccountId: id }))} getLabel={(account) => `${account.code} · ${account.name}`} placeholder="Select supplier advance ledger" emptyText="No supplier advance ledgers" /><Button type="button" className={`h-11 shrink-0 rounded-full px-5 text-sm font-bold uppercase tracking-wide text-white shadow-lg transition-all active:scale-95 ${roleStyle.button}`} onClick={() => openLedgerDialog("asset", "supplier_advance")}><Plus className="mr-2 h-4 w-4" />Add ledger</Button></div></Field></>}
            </div>
          </div>
        </details>
      </section>

      <section className="space-y-5 rounded-3xl border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3"><span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${roleStyle.sectionIcon}`}><LinkIcon className="h-5 w-5" /></span><div><h2 className="font-semibold">Related party</h2><p className="mt-1 text-sm text-muted-foreground">Relationship with your company</p></div></div>
          <span className="shrink-0 rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">Disclosure</span>
        </div>
        <div className="space-y-3">
          <p className="text-sm font-medium">Relationship status</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Relationship status">
            {([
              ["unclassified", "Not classified"],
              ["unrelated", "Unrelated"],
              ["related", "Related party"],
            ] as const).map(([status, label]) => <button key={status} type="button" role="radio" aria-checked={form.relatedPartyStatus === status} onClick={() => setRelatedPartyStatus(status)} className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${form.relatedPartyStatus === status ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"}`}>{label}</button>)}
          </div>
        </div>
        {form.relatedPartyStatus === "related" && <>
          <div className="border-t" />
          <Field label="Relationship type" required><SearchableSelect<{ id: RelatedPartyType; name: string }> className="w-full min-w-0" valueId={form.relatedPartyType} options={relatedPartyTypes} onChange={(_id, option) => { if (option) update("relatedPartyType", option.id); }} getLabel={(option) => option.name} placeholder="Select relationship type" emptyText="No relationship types found" buttonClassName="h-12 w-full min-w-0 rounded-xl border-input bg-background px-3 text-sm shadow-sm" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Relationship start date"><DualDateInput id="party-related-from" value={{ ad: form.relatedPartyFrom, bs: "" }} onChange={(value) => update("relatedPartyFrom", value.ad)} accentColor={roleStyle.button.split(" ")[0]} /></Field>
            <div className="space-y-2"><span className="block text-sm font-medium">Relationship status</span><div className="flex gap-2" role="radiogroup" aria-label="Relationship status"><button type="button" role="radio" aria-checked={form.relatedPartyOngoing} onClick={() => setForm((current) => ({ ...current, relatedPartyOngoing: true, relatedPartyTo: "" }))} className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${form.relatedPartyOngoing ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"}`}>Ongoing</button><button type="button" role="radio" aria-checked={!form.relatedPartyOngoing} onClick={() => setForm((current) => ({ ...current, relatedPartyOngoing: false }))} className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${!form.relatedPartyOngoing ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"}`}>Ended</button></div></div>
          </div>
          {!form.relatedPartyOngoing && <Field label="Relationship end date" required><DualDateInput id="party-related-to" value={{ ad: form.relatedPartyTo, bs: "" }} onChange={(value) => update("relatedPartyTo", value.ad)} accentColor={roleStyle.button.split(" ")[0]} /></Field>}
          <Field label="Relationship details"><textarea value={form.relatedPartyDetails} onChange={(event) => update("relatedPartyDetails", event.target.value)} maxLength={1000} rows={3} placeholder="e.g. Supplier owned by our managing director" className="w-full resize-y rounded-xl border border-input bg-background px-4 py-3 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" /></Field>
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-muted-foreground">Eligible transactions will be included in the related-party disclosure report.</div>
        </>}
      </section>

      {duplicates.length > 0 && <div role="status" className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4 text-sm"><strong className="text-amber-700">Possible duplicate party</strong><ul className="mt-2 list-inside list-disc text-muted-foreground">{duplicates.map((warning) => <li key={warning.id}>{warning.name} — matches {warning.reasons.join(", ")}</li>)}</ul><p className="mt-2 text-xs">You can continue, but review existing records to avoid duplicates.</p></div>}
      {loadingError && <p role="alert" className="text-sm text-destructive">{loadingError}</p>}
      {(error || message) && <p role={error ? "alert" : "status"} className={`rounded-xl p-3 text-sm ${error ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"}`}>{error || message}</p>}
      <div className="sticky bottom-0 z-20 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:rounded-t-2xl sm:border-x sm:px-6">
        <Button type="button" variant="outline" className="h-11 rounded-2xl px-5 text-xs font-bold uppercase tracking-widest" onClick={resetForm} disabled={saving}>Reset</Button>
        <Button type="submit" className={`h-12 rounded-2xl px-6 text-xs font-bold uppercase tracking-widest text-white shadow-lg transition-all active:scale-95 ${roleStyle.button}`} disabled={saving || created || accountsLoading || (form.tdsEligible && companyLoading)}><Save className="mr-2 h-4 w-4" />{saving ? "Saving…" : `Create ${partyLabel}`}</Button>
      </div>
    </form>

    <AddAccountGroupDialog open={ledgerOpen} mode="account" onClose={() => setLedgerOpen(false)} initialType={ledgerType} initialParentId={accounts.find((account) => account.isGroup && account.controlPurpose === (ledgerContext === "party" ? ledgerType === "asset" ? "trade_receivable" : "trade_payable" : ledgerContext === "customer_advance" ? "customer_advance" : ledgerContext === "supplier_advance" ? "supplier_advance" : undefined))?.id ?? accounts.find((account) => ledgerContext === "tds" && account.isGroup && !account.parentId && account.type === ledgerType)?.id} parentOptions={parentOptions} requireParent showPostCreateActions={false} onSuccess={async (createdAccount) => { await refreshAccounts(createdAccount.id, ledgerType); setLedgerOpen(false); }} />

    {ruleDialogOpen && createPortal(<div className="fixed inset-0 z-[10000] grid place-items-center bg-black/50 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRuleDialogOpen(false); }}>
      <form role="dialog" aria-modal="true" aria-labelledby="party-tds-rule-title" onSubmit={(event) => { event.preventDefault(); if (ruleStep < 3) { setRuleStep((step) => (step + 1) as 2 | 3); return; } void createRule(); }} className="w-full max-w-xl rounded-2xl border bg-background text-foreground shadow-2xl">
        <div className="flex items-start justify-between border-b p-5"><div><h2 id="party-tds-rule-title" className="font-bold">Create TDS rule</h2><p className="mt-1 text-sm text-muted-foreground">Step {ruleStep} of 3 · {ruleStep === 1 ? "Applicability" : ruleStep === 2 ? "Rate" : "Effective date and account"}</p></div><Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={() => setRuleDialogOpen(false)}><X className="h-4 w-4" /></Button></div>
        <div className="space-y-4 p-5">
          {ruleStep === 1 && <><Field label="Rule name" required><Input value={ruleName} onChange={(event) => setRuleName(event.target.value)} placeholder="Rent, service fee, or commission" required /></Field><Field label="Rule type" required><select value={ruleDirection} onChange={(event) => { setRuleDirection(event.target.value as typeof ruleDirection); setRuleAccountId(""); }} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="withheld_by_company">We deduct TDS from vendor payments</option><option value="withheld_from_company">Customer deducts TDS from our receipts</option></select></Field></>}
          {ruleStep === 2 && <div className="grid gap-4 sm:grid-cols-2"><Field label="TDS rate (%)" required><Input type="number" min="0" max="100" step="0.0001" value={ruleRate} onChange={(event) => setRuleRate(event.target.value)} required /></Field><Field label="Apply above this amount"><Input type="number" min="0" step="0.01" value={ruleThreshold} onChange={(event) => setRuleThreshold(event.target.value)} /></Field><Field label="Calculate from" className="sm:col-span-2"><select value={ruleCalculationBase} onChange={(event) => setRuleCalculationBase(event.target.value as typeof ruleCalculationBase)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="net_before_vat">Amount before VAT</option><option value="gross">Total including VAT</option></select></Field></div>}
          {ruleStep === 3 && <div className="grid gap-4 sm:grid-cols-2"><Field label="Effective from" required><Input type="date" value={ruleEffectiveFrom} onChange={(event) => setRuleEffectiveFrom(event.target.value)} required /></Field><Field label="Effective to (optional)"><Input type="date" value={ruleEffectiveTo} onChange={(event) => setRuleEffectiveTo(event.target.value)} /></Field><Field label="Legal reference (optional)" className="sm:col-span-2"><Input value={ruleLegalReference} onChange={(event) => setRuleLegalReference(event.target.value)} /></Field><Field label="Payment types (comma-separated, optional)" className="sm:col-span-2"><Input value={ruleCategories} onChange={(event) => setRuleCategories(event.target.value)} placeholder="Rent, service fee, commission" /></Field><Field label={ruleDirection === "withheld_by_company" ? "TDS payable account" : "TDS receivable account"} required className="sm:col-span-2"><select value={ruleAccountId} onChange={(event) => setRuleAccountId(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Select account</option>{accounts.filter((account) => account.isActive !== false && account.isPostable && !account.isGroup && account.type === (ruleDirection === "withheld_by_company" ? "liability" : "asset")).map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select><Button type="button" variant="outline" className="mt-2" onClick={() => openLedgerDialog(ruleDirection === "withheld_by_company" ? "liability" : "asset", "tds")}><Plus className="mr-2 h-4 w-4" />Add ledger account</Button></Field><p className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm text-muted-foreground sm:col-span-2">The rule will be activated immediately and added to this party&apos;s active TDS options.</p></div>}
        </div>
        <div className="flex justify-between border-t p-4"><Button type="button" variant="outline" onClick={() => ruleStep === 1 ? setRuleDialogOpen(false) : setRuleStep((step) => (step - 1) as 1 | 2)}>Back</Button>{ruleStep < 3 ? <Button type="button" disabled={ruleStep === 1 && !ruleName.trim()} onClick={() => setRuleStep((step) => (step + 1) as 2 | 3)}>Continue</Button> : <Button type="submit" disabled={saving || !ruleAccountId}>{saving ? "Saving…" : "Save & activate"}</Button>}</div>
      </form>
    </div>, document.body)}
  </div>;
}

function Field({ label, required, icon, iconClassName, className = "", children }: { label: string; required?: boolean; icon?: React.ReactNode; iconClassName?: string; className?: string; children: React.ReactNode }) {
  return <label className={`block space-y-2 text-sm font-medium ${className}`}><span className="flex items-center gap-2">{icon && <span className={`${iconClassName ?? "text-muted-foreground"} [&>svg]:h-4 [&>svg]:w-4`}>{icon}</span>}{label}{required ? " *" : ""}</span>{children}</label>;
}

function ContactInput({ icon, iconClassName, prefix, children }: { icon: React.ReactNode; iconClassName?: string; prefix?: React.ReactNode; children: React.ReactNode }) {
  return <div className="flex h-12 min-w-0 items-center gap-3 rounded-xl border border-input bg-background px-3 transition-colors focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-ring/20">
    <span className={`flex shrink-0 items-center [&>svg]:h-4 [&>svg]:w-4 ${iconClassName ?? "text-muted-foreground"}`}>{icon}</span>
    {prefix}
    {children}
  </div>;
}

function SectionTitle({ icon, iconClassName, title, description }: { icon: React.ReactNode; iconClassName?: string; title: string; description: string }) {
  return <div className="flex items-start gap-3"><span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${iconClassName ?? "bg-primary/10 text-primary"}`}>{icon}</span><div><h2 className="font-semibold">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{description}</p></div></div>;
}
