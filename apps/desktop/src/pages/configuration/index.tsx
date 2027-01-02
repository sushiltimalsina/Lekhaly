import { CompanyAccountingSettings } from "@lekhaly/ui";
import { TaxConfigurationPanel } from "./TaxConfigurationPanel";
import { InventoryConfigurationPanel } from "@/components/app/inventory-configuration-panel";
import * as React from "react";
import PageHeader from "@/components/app/page-header";
import { Button, Card, CardHeader, CardTitle, CardDescription, CardContent, Input, Switch, NEPAL_ADDRESS_DATA } from "@lekhaly/ui";
import { deleteUnit, listUnits, reorderUnits, type UnitRecord } from "@/lib/api/units";
import { deleteItemGroup, listItemGroups, reorderItemGroups, type ItemGroupRecord } from "@/lib/api/item-groups";
import { listBillSundries, deleteBillSundry, reorderBillSundries, type BillSundryRecord } from "@/lib/api/bill-sundries";
import { listPaymentMethods, deletePaymentMethod, reorderPaymentMethods } from "@/lib/api/payment-methods";
import { listSaleTypes, deleteSaleType, reorderSaleTypes } from "@/lib/api/sale-types";
import { listPurchaseTypes, deletePurchaseType, reorderPurchaseTypes } from "@/lib/api/purchase-types";
import { deleteTradeType, reorderTradeTypes, type TradeTypeRecord } from "@/lib/api/trade-types";
import { SortableList } from "@/components/app/sortable-list";
import { Trash2, Ruler, Layers, Calculator, Plus, AlertCircle, ArrowRight, ChevronDown, ChevronRight, Search, Pencil, Monitor, Hash, Shield, CreditCard, Calendar, Tag, ShoppingBag, PackageCheck, Save, Check, Loader2, Building2, Printer, ArrowUpRight, Settings2, ShieldCheck, FileBadge, MapPin, Contact, Globe2, Mail } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import AddUnitDialog from "@/components/app/add-unit-dialog";
import AddItemGroupDialog from "@/components/app/add-item-group-dialog";
import AddBillSundryDialog from "@/components/app/add-bill-sundry-dialog";
import AddPaymentMethodDialog from "@/components/app/add-payment-method-dialog";
import AddTradeTypeDialog from "@/components/app/add-trade-type-dialog";
import ConfirmDialog from "@/components/app/confirm-dialog";
import AddFiscalSessionDialog from "@/components/app/add-fiscal-session-dialog";
import { TradeTypesPanel } from "@/components/app/trade-types-panel";
import CreateNextFiscalYearDialog from "@/components/app/create-next-fiscal-year-dialog";
import FiscalSessionLockDialog from "@/components/app/fiscal-session-lock-dialog";
import FiscalSessionsPanel from "@/components/app/fiscal-sessions-panel";
import { useDateFormat } from "@/lib/date-format";
import { getSettings, setCalendarPreference, setDefaultDateRange, setLedgerDisplayPreferences, subscribeSettings, type LedgerBalanceStyle } from "@/lib/store/settings";
import { getCurrencySettings, setCurrencySymbol, setNumberFormat, subscribeUi } from "@/lib/store/ui";
import { MoneyText } from "@/components/app/money";
import DualDateInput from "@/components/app/dual-date-input";
import { adToBs } from "@/lib/dates/convert";
import { getFiscalYearEndDate } from "@/lib/dates/fiscal-year";
import {
  completeCompanyOnboarding,
  getCompany,
  setCompanyReportingFramework,
  updateCompany,
  listCompanyRegistrations,
  createCompanyRegistration,
  updateCompanyRegistration,
  deleteCompanyRegistration,
  type CompanyRegistration,
  type CompanyRegistrationInput,
} from "@/lib/api/auth";
import { createFiscalSession, createNextFiscalSession, formatVoucherNumber, getActiveFiscalSession, listFiscalSessions, lockFiscalSession, switchFiscalSession, updateFiscalSessionNumbering, type FiscalSessionRecord } from "@/lib/api/fiscal-sessions";
import { getInventorySettings, updateInventorySettings, type InventorySettings } from "@/lib/api/inventory";
import { listWarehouses, type Warehouse } from "@/lib/api/warehouses";
import { PhoneInput } from "react-international-phone";

function normalizeList<T>(input: unknown): T[] {
  if (Array.isArray(input)) return input as T[];
  const obj = input as { items?: T[]; data?: T[] } | null;
  return obj?.items ?? obj?.data ?? [];
}

function registrationTypeHasExpiry(type?: string | null) {
  return ["municipal_business", "industry_registration", "dftqc", "exim_code", "excise_license", "other_registration"].includes(type ?? "");
}

function apiDateTime(value?: string | null) {
  if (!value) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value;
}

async function readCompanyLogo(file: File): Promise<string> {
  let image: Blob = file;
  const { isHeic, heicTo } = await import("heic-to/csp");
  if (/\.(?:heic|heif)$/i.test(file.name) || await isHeic(file)) image = await heicTo({ blob: file, type: "image/jpeg", quality: 0.88 });
  else if (!image.type) {
    const extension = file.name.split(".").pop()?.toLowerCase();
    const types: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", bmp: "image/bmp", avif: "image/avif" };
    if (extension && types[extension]) image = new Blob([file], { type: types[extension] });
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Logo conversion returned no image data."));
    reader.onerror = () => reject(new Error("The selected logo could not be read."));
    reader.readAsDataURL(image);
  });
}

function RegistrationEditorDesktop({
  registration,
  onSaved,
  onDeleted,
  setError,
}: {
  registration: CompanyRegistration;
  onSaved: () => Promise<void>;
  onDeleted: () => Promise<void>;
  setError: (message: string) => void;
}) {
  const [draft, setDraft] = React.useState<CompanyRegistration>({ ...registration });
  const [busy, setBusy] = React.useState(false);
  const handleError = (error: any) => setError(error?.status === 409
    ? "A registration with this type and number already exists."
    : error?.status === 404
      ? "The registration is missing or inaccessible."
      : error?.status === 403
        ? "Changing registrations requires masters.write permission."
        : error?.status === 400
          ? error.message
          : error?.message ?? "Could not update company registration.");
  const save = async () => {
    if (!draft.number?.trim()) { setError("Registration number is required."); return; }
    setBusy(true);
    try {
      const updated = await updateCompanyRegistration(registration.id, {
        number: draft.number.trim(),
        name: draft.name?.trim() || null,
        issuingAuthority: draft.issuingAuthority?.trim() || null,
        issuedAt: apiDateTime(draft.issuedAt),
        expiresAt: apiDateTime(draft.expiresAt),
      });
      setDraft(updated);
      await onSaved();
      setError("");
    } catch (error: any) { handleError(error); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (typeof window !== "undefined" && !window.confirm(`Remove registration ${registration.number}?`)) return;
    setBusy(true);
    try {
      await deleteCompanyRegistration(registration.id);
      await onDeleted();
      setError("");
    } catch (error: any) { handleError(error); } finally { setBusy(false); }
  };
  return <div className="grid gap-3 border-t p-3 sm:grid-cols-2">
    {draft.type === "other_registration" && <label className="space-y-1 text-xs font-medium">Registration name<Input placeholder="e.g., Professional Council License" value={draft.name ?? ""} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} /></label>}
    <label className="space-y-1 text-xs font-medium">Registration Number<Input value={draft.number} onChange={(event) => setDraft((current) => ({ ...current, number: event.target.value }))} /></label>
    <label className="space-y-1 text-xs font-medium">Issuing Authority<Input value={draft.issuingAuthority ?? ""} onChange={(event) => setDraft((current) => ({ ...current, issuingAuthority: event.target.value }))} /></label>
    <DualDateInput label="Issue Date" value={{ ad: draft.issuedAt?.slice(0, 10) ?? "", bs: "" }} onChange={(value) => setDraft((current) => ({ ...current, issuedAt: value.ad || null }))} />
    {registrationTypeHasExpiry(draft.type) && <div className="space-y-1"><DualDateInput label="Expiry / Renewal Date (optional)" value={{ ad: draft.expiresAt?.slice(0, 10) ?? "", bs: "" }} onChange={(value) => setDraft((current) => ({ ...current, expiresAt: value.ad || null }))} /><p className="text-xs text-muted-foreground">Enter this only when the certificate or your issuing authority specifies a date.</p></div>}
    <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" size="sm" onClick={() => void remove()} disabled={busy}>Remove</Button><Button type="button" size="sm" onClick={() => void save()} disabled={busy}>{busy ? "Saving..." : "Save"}</Button></div>
  </div>;
}

function NumberingRow({
  label,
  prefix,
  seq,
  suffix,
  locked = false,
  onPrefixChange,
  onSeqChange,
  onSuffixChange,
  onSave
}: {
  label: string;
  prefix?: string;
  seq?: number;
  suffix?: string;
  locked?: boolean;
  onPrefixChange: (v: string) => void;
  onSeqChange: (v: number) => void;
  onSuffixChange: (v: string) => void;
  onSave: () => void;
}) {
  const p = prefix || "";
  const s = suffix || "";
  const formattedPrefix = p ? (p.endsWith("-") ? p : `${p}-`) : "";
  const formattedSuffix = s ? (s.startsWith("-") ? s : `-${s}`) : "";
  const preview = `${formattedPrefix}${seq || 1}${formattedSuffix}`;


  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-[10px] font-extrabold uppercase tracking-tight text-muted-foreground/80">{label}{locked ? " (locked)" : ""}</label>
        <span className="text-[10px] font-mono bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 px-1.5 py-0.5 rounded-md font-bold">
          {preview}
        </span>
      </div>
      <div className="grid grid-cols-7 gap-2">
        <div className="col-span-2">
          <Input
            value={prefix || ""}
            disabled={locked}
            placeholder="PRE"
            onChange={e => onPrefixChange(e.target.value)}
            onBlur={onSave}
            className="h-9 rounded-xl font-mono text-xs text-center border-dashed"
          />
        </div>
        <div className="col-span-3">
          <Input
            type="number"
            value={seq || 1}
            disabled={locked}
            onChange={e => onSeqChange(parseInt(e.target.value) || 1)}
            onBlur={onSave}
            className="h-9 rounded-xl font-mono text-xs text-center"
          />
        </div>
        <div className="col-span-2">
          <Input
            value={suffix || ""}
            disabled={locked}
            placeholder="SUF"
            onChange={e => onSuffixChange(e.target.value)}
            onBlur={onSave}
            className="h-9 rounded-xl font-mono text-xs text-center border-dashed"
          />
        </div>
      </div>
    </div>
  );
}

function InventoryToggleRow({
  label,
  description,
  checked,
  disabled,
  onChange
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-4 rounded-xl border bg-background/80 px-4 py-3">
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 disabled:opacity-50"
      />
    </label>
  );
}

export default function ConfigurationPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const focus = searchParams.get("focus");
  const onboarding = searchParams.get("onboarding") === "true";
  const unitsRef = React.useRef<HTMLDivElement | null>(null);
  const groupsRef = React.useRef<HTMLDivElement | null>(null);
  const sundriesRef = React.useRef<HTMLDivElement | null>(null);
  const numberingRef = React.useRef<HTMLDivElement | null>(null);

  const [units, setUnits] = React.useState<UnitRecord[]>([]);
  const [groups, setGroups] = React.useState<ItemGroupRecord[]>([]);
  const [sundries, setSundries] = React.useState<BillSundryRecord[]>([]);
  const [paymentMethods, setPaymentMethods] = React.useState<any[]>([]);
  const [saleTypes, setSaleTypes] = React.useState<any[]>([]);
  const [purchaseTypes, setPurchaseTypes] = React.useState<any[]>([]);
  const [warehouses, setWarehouses] = React.useState<Warehouse[]>([]);
  const [inventorySettings, setInventorySettings] = React.useState<InventorySettings | null>(null);

  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [addUnitOpen, setAddUnitOpen] = React.useState(false);
  const [addGroupOpen, setAddGroupOpen] = React.useState(false);
  const [addSundryOpen, setAddSundryOpen] = React.useState(false);
  const [addPaymentMethodOpen, setAddPaymentMethodOpen] = React.useState(false);
  const [addTradeTypeOpen, setAddTradeTypeOpen] = React.useState(false);

  const [editUnit, setEditUnit] = React.useState<UnitRecord | undefined>();
  const [editGroup, setEditGroup] = React.useState<ItemGroupRecord | undefined>();
  const [editSundry, setEditSundry] = React.useState<BillSundryRecord | undefined>();
  const [editPaymentMethod, setEditPaymentMethod] = React.useState<any | undefined>();
  const [editTradeType, setEditTradeType] = React.useState<TradeTypeRecord | undefined>();

  // Visibility state
  const [expandedSection, setExpandedSection] = React.useState<string | null>(null);

  // Search state
  const [qUnits, setQUnits] = React.useState("");
  const [qGroups, setQGroups] = React.useState("");
  const [qSundries, setQSundries] = React.useState("");
  const [qPaymentMethods, setQPaymentMethods] = React.useState("");
  const [qSaleTypes, setQSaleTypes] = React.useState("");
  const [qPurchaseTypes, setQPurchaseTypes] = React.useState("");

  // System Preferences State
  const { dateFormat, setDateFormat } = useDateFormat();
  const [currencySymbol, setCurrencySymbolState] = React.useState(getCurrencySettings().currencySymbol);
  const [numberFormat, setNumberFormatState] = React.useState(getCurrencySettings().numberFormat);
  const [calendarPreference, setCalendarPreferenceState] = React.useState<"BS" | "AD">("BS");
  const [defaultDateRange, setDefaultDateRangeState] = React.useState<string>("this_month");
  const [ledgerBalanceStyle, setLedgerBalanceStyleState] = React.useState<LedgerBalanceStyle>(getSettings().ledgerBalanceStyle);
  const [ledgerShowCurrencySymbol, setLedgerShowCurrencySymbolState] = React.useState(getSettings().ledgerShowCurrencySymbol);

  // Company Settings State
  const [company, setCompany] = React.useState<any>(null);
  const [companyForm, setCompanyForm] = React.useState<any>({});
  const [registrations, setRegistrations] = React.useState<CompanyRegistration[]>([]);
  const [registrationsError, setRegistrationsError] = React.useState("");
  const [registrationBusy, setRegistrationBusy] = React.useState(false);
  const [additionalTaxExpanded, setAdditionalTaxExpanded] = React.useState(false);
  const [additionalRegistrationsExpanded, setAdditionalRegistrationsExpanded] = React.useState(false);
  const [newRegistrationType, setNewRegistrationType] = React.useState("");
  const [newRegistration, setNewRegistration] = React.useState<Partial<CompanyRegistrationInput>>({});
  const [expandedRegistrationId, setExpandedRegistrationId] = React.useState<string | null>(null);
  const [fiscalSessions, setFiscalSessions] = React.useState<FiscalSessionRecord[]>([]);
  const [activeFiscalSessionId, setActiveFiscalSessionId] = React.useState<string | undefined>();
  const [fiscalSessionLockTarget, setFiscalSessionLockTarget] = React.useState<{ id: string; name: string; lock: boolean } | null>(null);
  const [fiscalYearStartDate, setFiscalYearStartDate] = React.useState({ ad: "", bs: "" });
  const [fiscalYearEndDate, setFiscalYearEndDate] = React.useState({ ad: "", bs: "" });
  const [addFiscalSessionOpen, setAddFiscalSessionOpen] = React.useState(false);
  const [nextFiscalYearTarget, setNextFiscalYearTarget] = React.useState<{
    sessionId: string;
    startDate: { ad: string; bs: string };
    endDate: { ad: string; bs: string };
  } | null>(null);
  const [companyExpanded, setCompanyExpanded] = React.useState(onboarding);
  const [companyTab, setCompanyTab] = React.useState<"company" | "taxation" | "registrations" | "address" | "contact" | "preferences">("company");
  const [savingNumbering, setSavingNumbering] = React.useState(false);
  const [savedSuccessNumbering, setSavedSuccessNumbering] = React.useState(false);

  // Custom Dialog States
  const [confirmState, setConfirmState] = React.useState<{
    id: string;
    name: string;
    type: "unit" | "group" | "sundry" | "payment-method" | "sale-type" | "purchase-type" | "trade-type";
    open: boolean;
  }>({ id: "", name: "", type: "unit", open: false });

  const [alertState, setAlertState] = React.useState<{
    title: string;
    message: string;
    open: boolean;
  }>({ title: "", message: "", open: false });

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [uRes, gRes, sRes, pmRes, stRes, ptRes, cRes, activeFiscalSession, fiscalSessionRes, invRes, whRes] = await Promise.all([
        listUnits({ take: 100 }),
        listItemGroups({ take: 100 }),
        listBillSundries({ take: 100 }),
        listPaymentMethods({ take: 100 }),
        listSaleTypes({ take: 100 }),
        listPurchaseTypes({ take: 100 }),
        getCompany(),
        getActiveFiscalSession(),
        listFiscalSessions(),
        getInventorySettings(),
        listWarehouses({ isActive: true })
      ]);
      setUnits(normalizeList<UnitRecord>(uRes));
      setGroups(normalizeList<ItemGroupRecord>(gRes));
      setSundries(normalizeList<BillSundryRecord>(sRes));
      setPaymentMethods(normalizeList<any>(pmRes));
      setSaleTypes(normalizeList<any>(stRes));
      setPurchaseTypes(normalizeList<any>(ptRes));
      setCompany(cRes);
      // Fiscal sessions also expose a `name` field. Preserve their other
      // numbering values, but keep the company name authoritative in this form.
      setCompanyForm({ ...cRes, ...(activeFiscalSession ?? {}), name: cRes.name });
      if (cRes?.onboardingCompleted) {
        try {
          setRegistrations(await listCompanyRegistrations());
          setRegistrationsError("");
        } catch (registrationError: any) {
          setRegistrations([]);
          setRegistrationsError(registrationError?.status === 403
            ? "Viewing registrations requires masters.read permission."
            : registrationError?.message ?? "Could not load company registrations.");
        }
      } else {
        setRegistrations(Array.isArray(cRes?.registrations) ? cRes.registrations : []);
      }
      setFiscalSessions(normalizeList<FiscalSessionRecord>(fiscalSessionRes));
      setActiveFiscalSessionId(activeFiscalSession?.id);
      const startAd = activeFiscalSession?.startDate.slice(0, 10) ?? "";
      const endAd = activeFiscalSession?.endDate.slice(0, 10) ?? "";
      setFiscalYearStartDate({ ad: startAd, bs: startAd ? adToBs(startAd) : "" });
      setFiscalYearEndDate({ ad: endAd, bs: endAd ? adToBs(endAd) : "" });
      setCompanyExpanded(onboarding || !cRes?.onboardingCompleted);
      setInventorySettings(invRes);
      setWarehouses(normalizeList<Warehouse>(whRes));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load configuration data.");
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    fetchData();
  }, []);

  React.useEffect(() => {
    const unsubscribe = subscribeUi((next) => {
      setCurrencySymbolState(next.currencySymbol);
      setNumberFormatState(next.numberFormat);
    });
    return () => { unsubscribe(); };
  }, []);

  React.useEffect(() => {
    const s = getSettings();
    setCalendarPreferenceState(s.calendarPreference);
    setDefaultDateRangeState(s.defaultDateRange);
    setLedgerBalanceStyleState(s.ledgerBalanceStyle);
    setLedgerShowCurrencySymbolState(s.ledgerShowCurrencySymbol);
    const unsubscribe = subscribeSettings((next) => {
      setCalendarPreferenceState(next.calendarPreference);
      setDefaultDateRangeState(next.defaultDateRange);
      setLedgerBalanceStyleState(next.ledgerBalanceStyle);
      setLedgerShowCurrencySymbolState(next.ledgerShowCurrencySymbol);
    });
    return () => { unsubscribe(); };
  }, []);

  React.useEffect(() => {
    if (!loading) {
      if (focus === "units") {
        setExpandedSection("units");
        unitsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      if (focus === "groups") {
        setExpandedSection("groups");
        groupsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      if (focus === "sundries") {
        setExpandedSection("sundries");
        sundriesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      if (focus === "numbering") {
        setExpandedSection("numbering");
        setTimeout(() => {
          numberingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 100);
      }
    }
  }, [focus, loading]);

  React.useEffect(() => {
    if (expandedSection === "numbering" && numberingRef.current) {
      setTimeout(() => {
        numberingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
    }
  }, [expandedSection]);

  const onRemoveUnit = (id: string) => {
    const item = units.find(u => u.id === id);
    if (!item) return;
    setConfirmState({ id, name: item.name, type: "unit", open: true });
  };

  const onRemoveGroup = (id: string) => {
    const item = groups.find(g => g.id === id);
    if (!item) return;
    setConfirmState({ id, name: item.name, type: "group", open: true });
  };

  const onRemoveSundry = (id: string) => {
    const item = sundries.find(s => s.id === id);
    if (!item) return;

    const systemNames = ["Discount", "Shipping & Handling", "Packaging Charges", "Insurance", "Round Off", "VAT"];
    if (systemNames.includes(item.name)) {
      setAlertState({
        title: "System Default",
        message: `The bill sundry '${item.name}' is a system default and cannot be deleted.`,
        open: true
      });
      return;
    }
    setConfirmState({ id, name: item.name, type: "sundry", open: true });
  };

  const onRemovePaymentMethod = (id: string) => {
    const item = paymentMethods.find(pm => pm.id === id);
    if (!item) return;
    setConfirmState({ id, name: item.name, type: "payment-method", open: true });
  };

  const onRemoveSaleType = (id: string) => {
    const item = saleTypes.find(st => st.id === id);
    if (!item) return;
    setConfirmState({ id, name: item.name, type: "sale-type", open: true });
  };

  const onRemovePurchaseType = (id: string) => {
    const item = purchaseTypes.find(pt => pt.id === id);
    if (!item) return;
    setConfirmState({ id, name: item.name, type: "purchase-type", open: true });
  };

  const saveCompanySettings = async (updates: any) => {
    setBusy(true);
    setError(null);
    try {
      const numberingFields = new Set(["invoicePrefix", "nextInvoiceNumber", "invoiceSuffix", "purchasePrefix", "nextPurchaseNumber", "purchaseSuffix", "salesReturnPrefix", "nextSalesReturnNumber", "salesReturnSuffix", "purchaseReturnPrefix", "nextPurchaseReturnNumber", "purchaseReturnSuffix", "receiptPrefix", "nextReceiptNumber", "receiptSuffix", "paymentPrefix", "nextPaymentNumber", "paymentSuffix", "journalPrefix", "nextJournalNumber", "journalSuffix", "contraPrefix", "nextContraNumber", "contraSuffix", "reversalPrefix", "nextReversalNumber", "reversalSuffix", "quotationPrefix", "nextQuotationNumber", "quotationSuffix", "orderPrefix", "nextOrderNumber", "orderSuffix", "purchaseOrderPrefix", "nextPurchaseOrderNumber", "purchaseOrderSuffix"]);
      if (activeFiscalSessionId && Object.keys(updates).length && Object.keys(updates).every((key) => numberingFields.has(key))) {
        const session = await updateFiscalSessionNumbering(activeFiscalSessionId, updates);
        setCompanyForm((current: any) => ({ ...current, ...session }));
        return true;
      }
      const res = await updateCompany(updates);
      setCompany((current: any) => ({ ...current, ...res }));
      setCompanyForm((current: any) => ({ ...current, ...res }));
      // Optional: Show success toast/message
      return true;
    } catch (e: any) {
      setError(e?.message ?? "Failed to update company settings.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const refreshRegistrations = async () => {
    try {
      setRegistrations(await listCompanyRegistrations());
      setRegistrationsError("");
    } catch (registrationError: any) {
      setRegistrationsError(registrationError?.status === 403
        ? "This operation requires masters.write permission."
        : registrationError?.message ?? "Could not update company registrations.");
    }
  };

  const addRegistration = async () => {
    if (!company?.onboardingCompleted) {
      setRegistrationsError("Complete company creation before creating normalized registrations.");
      return;
    }
    if (!newRegistrationType || !newRegistration.number?.trim()) {
      setRegistrationsError("Select a registration type and enter its registration number.");
      return;
    }
    setRegistrationBusy(true);
    setRegistrationsError("");
    try {
      await createCompanyRegistration({
        type: newRegistrationType,
        number: newRegistration.number.trim(),
        name: newRegistration.name?.trim() || null,
        issuingAuthority: newRegistration.issuingAuthority?.trim() || null,
        issuedAt: apiDateTime(newRegistration.issuedAt),
        expiresAt: apiDateTime(newRegistration.expiresAt),
      });
      setNewRegistrationType("");
      setNewRegistration({});
      await refreshRegistrations();
    } catch (registrationError: any) {
      setRegistrationsError(registrationError?.status === 409
        ? "A registration with this type and number already exists."
        : registrationError?.status === 403
          ? "Creating registrations requires masters.write permission."
          : registrationError?.status === 400
            ? registrationError.message
            : registrationError?.message ?? "Could not create company registration.");
    } finally {
      setRegistrationBusy(false);
    }
  };

  const completeOnboarding = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await completeCompanyOnboarding({
        name: companyForm.name,
        address: companyForm.address,
        phone: companyForm.phone,
        mobileNumber: companyForm.mobileNumber,
        email: companyForm.email,
        ownerName: companyForm.ownerName,
        panNumber: companyTaxNumber || null,
        panVatNumber: companyTaxNumber || null,
        vatNumber: companyForm.taxRegistrationStatus === "vat_registered" ? companyTaxNumber || null : null,
        taxRegistrationStatus: companyForm.taxRegistrationStatus,
        logoDataUrl: companyForm.logoDataUrl || null,
        tradeName: companyForm.tradeName,
        legalStructure: companyForm.legalStructure,
        businessActivity: companyForm.businessActivity,
        website: companyForm.website || null,
        companyRegistrationNumber: companyForm.companyRegistrationNumber || null,
        businessRegistrationDate: apiDateTime(companyForm.businessRegistrationDate),
        registrationAuthority: companyForm.registrationAuthority || null,
        foreignCountryOfIncorp: companyForm.foreignCountryOfIncorp || null,
        foreignRegistrationNumber: companyForm.foreignRegistrationNumber || null,
        foreignTaxIdentifier: companyForm.foreignTaxIdentifier || null,
        panRegistrationDate: apiDateTime(companyForm.panRegistrationDate),
        vatEffectiveDate: apiDateTime(companyForm.vatEffectiveDate),
        taxOfficeName: companyForm.taxOfficeName || null,
        taxOfficeCode: companyForm.taxOfficeCode || null,
        taxApplicationReference: companyForm.taxApplicationReference || null,
        tole: companyForm.tole,
        country: companyForm.country || null,
        province: companyForm.province,
        district: companyForm.district,
        localLevel: companyForm.localLevel,
        ward: companyForm.ward,
        fiscalYearStartMonth: Number(fiscalYearStartDate.bs.slice(5, 7)),
        fiscalYearStartDateBs: fiscalYearStartDate.bs,
      });
      setCompany({ ...company, ...result });
      setCompanyForm((current: any) => ({ ...current, ...result }));
      navigate("/dashboard", { replace: true });
    } catch (e: any) {
      setError(e?.message ?? "Failed to complete company setup.");
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchFiscalSession = async (sessionId: string) => {
    setBusy(true);
    setError(null);
    try {
      await switchFiscalSession(sessionId);
      await fetchData();
    } catch (e: any) {
      setError(e?.message ?? "Failed to switch financial year.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleFiscalSessionLock = async (sessionId: string, locked: boolean) => {
    const session = fiscalSessions.find((item) => item.id === sessionId);
    if (session) setFiscalSessionLockTarget({ id: sessionId, name: session.name, lock: locked });
  };

  const confirmFiscalSessionLock = async (credentials: { reason: string; password?: string; totpCode?: string }) => {
    if (!fiscalSessionLockTarget) return;
    setBusy(true);
    setError(null);
    try {
      await lockFiscalSession(fiscalSessionLockTarget.id, { lock: fiscalSessionLockTarget.lock, ...credentials });
      await fetchData();
      setFiscalSessionLockTarget(null);
    } catch (e: any) {
      setError(e?.message ?? "Failed to update fiscal-year lock.");
      throw e;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAllNumbering = async () => {
    try {
      setSavingNumbering(true);
      await saveCompanySettings({
        invoicePrefix: companyForm.invoicePrefix,
        nextInvoiceNumber: companyForm.nextInvoiceNumber,
        invoiceSuffix: companyForm.invoiceSuffix,
        purchasePrefix: companyForm.purchasePrefix,
        nextPurchaseNumber: companyForm.nextPurchaseNumber,
        purchaseSuffix: companyForm.purchaseSuffix,
        salesReturnPrefix: companyForm.salesReturnPrefix,
        nextSalesReturnNumber: companyForm.nextSalesReturnNumber,
        salesReturnSuffix: companyForm.salesReturnSuffix,
        purchaseReturnPrefix: companyForm.purchaseReturnPrefix,
        nextPurchaseReturnNumber: companyForm.nextPurchaseReturnNumber,
        purchaseReturnSuffix: companyForm.purchaseReturnSuffix,
        receiptPrefix: companyForm.receiptPrefix,
        nextReceiptNumber: companyForm.nextReceiptNumber,
        receiptSuffix: companyForm.receiptSuffix,
        paymentPrefix: companyForm.paymentPrefix,
        nextPaymentNumber: companyForm.nextPaymentNumber,
        paymentSuffix: companyForm.paymentSuffix,
        journalPrefix: companyForm.journalPrefix,
        nextJournalNumber: companyForm.nextJournalNumber,
        journalSuffix: companyForm.journalSuffix,
        reversalPrefix: companyForm.reversalPrefix,
        nextReversalNumber: companyForm.nextReversalNumber,
        reversalSuffix: companyForm.reversalSuffix,
        contraPrefix: companyForm.contraPrefix,
        nextContraNumber: companyForm.nextContraNumber,
        contraSuffix: companyForm.contraSuffix,
        quotationPrefix: companyForm.quotationPrefix,
        nextQuotationNumber: companyForm.nextQuotationNumber,
        quotationSuffix: companyForm.quotationSuffix,
        orderPrefix: companyForm.orderPrefix,
        nextOrderNumber: companyForm.nextOrderNumber,
        orderSuffix: companyForm.orderSuffix,
        purchaseOrderPrefix: companyForm.purchaseOrderPrefix,
        nextPurchaseOrderNumber: companyForm.nextPurchaseOrderNumber,
        purchaseOrderSuffix: companyForm.purchaseOrderSuffix,
      });
      setSavedSuccessNumbering(true);
      setTimeout(() => setSavedSuccessNumbering(false), 2500);
    } catch (err) {
      console.error("Failed to save numbering settings:", err);
    } finally {
      setSavingNumbering(false);
    }
  };

  const saveInventorySettings = async (updates: Partial<InventorySettings>) => {
    if (!inventorySettings) return;
    setBusy(true);
    setError(null);
    try {
      const res = await updateInventorySettings({ ...inventorySettings, ...updates });
      const whRes = await listWarehouses({ isActive: true });
      setInventorySettings(res);
      window.dispatchEvent(new CustomEvent("inventory-settings-updated", { detail: res }));
      setWarehouses(normalizeList<Warehouse>(whRes));
    } catch (e: any) {
      setError(e?.message ?? "Failed to update inventory settings.");
    } finally {
      setBusy(false);
    }
  };

  const refreshInventoryConfiguration = async () => {
    setBusy(true);
    setError(null);
    try {
      const [invRes, whRes] = await Promise.all([
        getInventorySettings(),
        listWarehouses({ isActive: true })
      ]);
      setInventorySettings(invRes);
      setWarehouses(normalizeList<Warehouse>(whRes));
    } catch (e: any) {
      setError(e?.message ?? "Failed to refresh inventory settings.");
    } finally {
      setBusy(false);
    }
  };
  const handleConfirmDelete = async () => {
    const { id, name, type } = confirmState;
    setBusy(true);
    setConfirmState(prev => ({ ...prev, open: false }));
    try {
      if (type === "unit") {
        await deleteUnit(id);
        setUnits(prev => prev.filter(u => u.id !== id));
      } else if (type === "group") {
        await deleteItemGroup(id);
        setGroups(prev => prev.filter(g => g.id !== id));
      } else if (type === "sundry") {
        await deleteBillSundry(id);
        setSundries(prev => prev.filter(s => s.id !== id));
      } else if (type === "payment-method") {
        await deletePaymentMethod(id);
        setPaymentMethods(prev => prev.filter(pm => pm.id !== id));
      } else if (type === "sale-type") {
        await deleteSaleType(id);
        setSaleTypes(prev => prev.filter(st => st.id !== id));
      } else if (type === "purchase-type") {
        await deletePurchaseType(id);
        setPurchaseTypes(prev => prev.filter(pt => pt.id !== id));
      } else if (type === "trade-type") {
        await deleteTradeType(id);
        setSaleTypes(prev => prev.filter(row => row.id !== id));
        setPurchaseTypes(prev => prev.filter(row => row.id !== id));
      }
    } catch (e: any) {
       const readableType = type.charAt(0).toUpperCase() + type.slice(1);
       setAlertState({
         title: "Delete Failed",
         message: `${readableType} '${name}' cannot be deleted because it is currently used by items or in the accounting part. If you want to delete this ${type}, make sure you remove all related items or accounting system first.`,
         open: true
       });
    } finally {
      setBusy(false);
    }
  };

  const companySetupFieldsComplete = [
    companyForm.name,
    companyForm.email,
    companyForm.ownerName,
    companyForm.legalStructure,
    companyForm.province,
    companyForm.district,
    companyForm.localLevel,
  ].every((value) => typeof value === "string" && value.trim().length > 0);
  const fiscalYearDatesComplete = Boolean(fiscalYearStartDate.bs && fiscalYearEndDate.bs && fiscalYearStartDate.ad <= fiscalYearEndDate.ad);
  const taxStatusClassified = ["vat_registered", "pan_registered", "pending", "unregistered_business"].includes(companyForm.taxRegistrationStatus);
  const companyTaxNumber = String(companyForm.panNumber || companyForm.panVatNumber || companyForm.vatNumber || "").trim();
  const companyTaxFieldsComplete = companyForm.taxRegistrationStatus === "vat_registered"
    ? Boolean(/^\d{9}$/.test(companyTaxNumber) && companyForm.panRegistrationDate && companyForm.vatEffectiveDate)
    : companyForm.taxRegistrationStatus === "pan_registered"
      ? Boolean(/^\d{9}$/.test(companyTaxNumber) && companyForm.panRegistrationDate)
      : true;
  const fiscalYearInvoiceSuffix = fiscalYearDatesComplete
    ? `${fiscalYearStartDate.bs.slice(2, 4)}/${fiscalYearEndDate.bs.slice(2, 4)}`
    : "--";
  const invoiceNumberExample = fiscalYearDatesComplete
    ? formatVoucherNumber(companyForm.invoicePrefix || "SI", companyForm.nextInvoiceNumber ?? 1, fiscalYearInvoiceSuffix)
    : "--";
  const companyAddressComplete = companySetupFieldsComplete && taxStatusClassified && companyTaxFieldsComplete && Number.isInteger(companyForm.ward) && companyForm.ward > 0 && fiscalYearDatesComplete;
  const companyIdentityComplete = [companyForm.name, companyForm.legalStructure, companyForm.ownerName].every((value) => typeof value === "string" && value.trim().length > 0);
  const companyLocationAndFiscalComplete = Boolean(companyForm.province && companyForm.district && companyForm.localLevel && Number.isInteger(companyForm.ward) && companyForm.ward > 0 && fiscalYearDatesComplete);
  const companyContactComplete = Boolean(companyForm.email);
  const selectedProvince = NEPAL_ADDRESS_DATA.find((province) => province.name === companyForm.province);
  const selectedDistrict = selectedProvince?.districts.find((district) => district.name === companyForm.district);
  const selectedLocalLevel = selectedDistrict?.localLevels.find((localLevel) => localLevel.name === companyForm.localLevel);
  const companyTabOrder = ["company", "taxation", "registrations", "address", "contact", "preferences"] as const;
  const saveCompanyConfiguration = () => saveCompanySettings({
    name: companyForm.name,
    address: companyForm.address,
    phone: companyForm.phone,
    mobileNumber: companyForm.mobileNumber,
    email: companyForm.email?.trim() || null,
    ownerName: companyForm.ownerName,
    panNumber: companyTaxNumber || null,
    panVatNumber: companyTaxNumber || null,
    vatNumber: companyForm.taxRegistrationStatus === "vat_registered" ? companyTaxNumber || null : null,
    taxRegistrationStatus: companyForm.taxRegistrationStatus,
    trackTaxableExemptSales: companyForm.taxRegistrationStatus === "vat_registered" || Boolean(companyForm.trackTaxableExemptSales),
    tdsEnabled: Boolean(companyForm.tdsEnabled),
    tradeName: companyForm.tradeName,
    legalStructure: companyForm.legalStructure,
    businessActivity: companyForm.businessActivity,
    website: companyForm.website || null,
    logoDataUrl: companyForm.logoDataUrl || null,
    country: companyForm.country || null,
    panRegistrationDate: apiDateTime(companyForm.panRegistrationDate),
    vatEffectiveDate: apiDateTime(companyForm.vatEffectiveDate),
    taxOfficeName: companyForm.taxOfficeName || null,
    taxOfficeCode: companyForm.taxOfficeCode || null,
    taxApplicationReference: companyForm.taxApplicationReference || null,
    companyRegistrationNumber: companyForm.companyRegistrationNumber || null,
    businessRegistrationDate: apiDateTime(companyForm.businessRegistrationDate),
    registrationAuthority: companyForm.registrationAuthority || null,
    foreignCountryOfIncorp: companyForm.foreignCountryOfIncorp || null,
    foreignRegistrationNumber: companyForm.foreignRegistrationNumber || null,
    foreignTaxIdentifier: companyForm.foreignTaxIdentifier || null,
    province: companyForm.province,
    district: companyForm.district,
    localLevel: companyForm.localLevel,
    ward: companyForm.ward,
    tole: companyForm.tole,
    fiscalYearStartMonth: companyForm.fiscalYearStartMonth,
  });
  const saveAndContinue = async () => {
    if (!await saveCompanyConfiguration()) return;
    const currentIndex = companyTabOrder.indexOf(companyTab);
    const nextTab = companyTabOrder[currentIndex + 1];
    if (nextTab) setCompanyTab(nextTab);
    else setCompanyExpanded(false);
  };

  const handleReorderUnits = async (newUnits: UnitRecord[]) => {
    setUnits(newUnits);
    try {
      await reorderUnits(newUnits.map((u, i) => ({ id: u.id, sortOrder: i })));
    } catch (e: any) {
      setError(e.message);
      fetchData(); // Rollback
    }
  };

  const handleReorderGroups = async (newGroups: ItemGroupRecord[]) => {
    setGroups(newGroups);
    try {
      await reorderItemGroups(newGroups.map((g, i) => ({ id: g.id, sortOrder: i })));
    } catch (e: any) {
      setError(e.message);
      fetchData(); // Rollback
    }
  };

  const handleReorderSundries = async (newSundries: BillSundryRecord[]) => {
    setSundries(newSundries);
    try {
      await reorderBillSundries(newSundries.map((s, i) => ({ id: s.id, sortOrder: i })));
    } catch (e: any) {
      setError(e.message);
      fetchData(); // Rollback
    }
  };

  const handleReorderPaymentMethods = async (newItems: any[]) => {
    setPaymentMethods(newItems);
    try {
      await reorderPaymentMethods(newItems.map((pm, i) => ({ id: pm.id, sortOrder: i })));
    } catch (e: any) {
      setError(e.message);
      fetchData(); // Rollback
    }
  };

  const handleReorderSaleTypes = async (newItems: any[]) => {
    setSaleTypes(newItems);
    try {
      await reorderSaleTypes(newItems.map((st, i) => ({ id: st.id, sortOrder: i })));
    } catch (e: any) {
      setError(e.message);
      fetchData(); // Rollback
    }
  };

  const handleReorderPurchaseTypes = async (newItems: any[]) => {
    setPurchaseTypes(newItems);
    try {
      await reorderPurchaseTypes(newItems.map((pt, i) => ({ id: pt.id, sortOrder: i })));
    } catch (e: any) {
      setError(e.message);
      fetchData(); // Rollback
    }
  };

  const filteredUnits = units.filter(u => u.name.toLowerCase().includes(qUnits.toLowerCase()));
  const filteredGroups = groups.filter(g => g.name.toLowerCase().includes(qGroups.toLowerCase()));
  const filteredSundries = sundries.filter(s => s.name.toLowerCase().includes(qSundries.toLowerCase()));
  const filteredPaymentMethods = paymentMethods.filter(pm => pm.name.toLowerCase().includes(qPaymentMethods.toLowerCase()));
  const filteredSaleTypes = saleTypes.filter(st => st.name.toLowerCase().includes(qSaleTypes.toLowerCase()));
  const filteredPurchaseTypes = purchaseTypes.filter(pt => pt.name.toLowerCase().includes(qPurchaseTypes.toLowerCase()));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="order-[-60]"
        title="Configuration"
        description={onboarding ? "Finish your company details before using your workspace." : "Manage company details and operating defaults."}
        showBack
        backHref="/dashboard"
        icon={Settings2}
        iconContainerClassName="bg-primary shadow-lg shadow-primary/20"
      />
      <div className="order-[-30]">{company && !onboarding && <CompanyAccountingSettings
        framework={company.reportingFramework ?? null}
        canConfigure={company.canConfigureReporting === true}
        onSave={async (framework) => {
          const result = await setCompanyReportingFramework(framework);
          setCompany((current: any) => ({ ...current, ...result }));
        }}
      />}</div>
      <div className="order-[-40]">{!onboarding && <TaxConfigurationPanel taxRegistrationStatus={companyForm.taxRegistrationStatus} initialTdsEnabled={company?.tdsEnabled === true} initialPayableAccountId={company?.tdsPayableAccountId} initialReceivableAccountId={company?.tdsReceivableAccountId} initialIncomeTaxMethod={company?.incomeTaxMethod ?? null} initialIncomeTaxCustomRate={company?.incomeTaxCustomRate ?? null} />}</div>

      {!onboarding && <div className="order-[-20]"><InventoryConfigurationPanel
        settings={inventorySettings}
        warehouses={warehouses}
        loading={loading}
        busy={busy}
        expanded={expandedSection === "inventory"}
        onToggle={() => setExpandedSection(expandedSection === "inventory" ? null : "inventory")}
        onRefresh={refreshInventoryConfiguration}
        onSave={saveInventorySettings}
      /></div>}


      <button type="button" onClick={() => navigate("/print-studio")} className="order-[-10] glass-card flex w-full items-center justify-between gap-4 rounded-xl p-4 text-left transition hover:border-primary/40 hover:bg-muted/20 sm:p-5">
        <span className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-lg bg-primary/10 text-primary"><Printer size={19}/></span><span><span className="block font-semibold">Print Studio</span><span className="mt-0.5 block text-sm text-muted-foreground">Configure document templates, assignments, and printing preferences.</span></span></span><ArrowUpRight size={17} className="shrink-0 text-muted-foreground"/>
      </button>

      <section className="order-[-50] glass-card overflow-hidden">
        <div className="flex items-center justify-between gap-4 p-5 sm:p-6">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-4 text-left"
          onClick={() => setCompanyExpanded((expanded) => !expanded)}
          aria-expanded={companyExpanded}
        >
          <span className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 items-center justify-center">
              {companyExpanded ? <ChevronDown className="h-5 w-5 text-muted-foreground" /> : <ChevronRight className="h-5 w-5 text-muted-foreground" />}
            </span>
            <Building2 className="mt-1 h-5 w-5 text-primary" />
            <span>
              <span className="block text-lg font-semibold">Company Configuration</span>
              <span className="block text-sm text-muted-foreground">{company?.onboardingCompleted ? "Used on invoices, reports, and company documents." : "Add your company details to finish workspace setup."}</span>
            </span>
          </span>
        </button>
        {company?.onboardingCompleted && <span className="hidden rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 sm:inline-flex dark:text-emerald-400">Profile active</span>}
        {!company?.onboardingCompleted && <Button type="button" onClick={completeOnboarding} disabled={busy || loading || !companyAddressComplete}>{busy ? "Saving..." : "Complete company setup"}</Button>}
        </div>
        {companyExpanded && <div className="space-y-5 px-5 pb-5 sm:px-6 sm:pb-6">
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border/70 bg-gradient-to-br from-card via-card to-primary/[0.06] p-4 shadow-sm sm:p-5">
            <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-primary/10 text-xl font-bold text-primary ring-1 ring-primary/15">
              {(companyForm.logoDataUrl || company?.logoDataUrl) ? <img src={companyForm.logoDataUrl || company?.logoDataUrl} alt={`${companyForm.name || company?.name || "Company"} logo`} className="h-full w-full object-contain p-1" /> : (companyForm.name || company?.name || "C").trim().split(/\s+/).slice(0, 2).map((part: string) => part[0]).join("").toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-semibold">{companyForm.name || company?.name || "Your company"}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{[companyForm.localLevel, companyForm.province, companyForm.country].filter(Boolean).join(", ") || "Business profile and preferences"}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {companyForm.legalStructure && <span className="rounded-full border border-primary/15 bg-primary/5 px-2.5 py-1 text-xs font-medium text-primary">{companyForm.legalStructure}</span>}
                <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">{companyForm.taxRegistrationStatus === "vat_registered" ? "VAT registered" : companyForm.taxRegistrationStatus === "pan_registered" ? "PAN registered" : companyForm.taxRegistrationStatus === "pending" ? "Registration pending" : "Tax status not set"}</span>
              </div>
            </div>
            <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${company?.onboardingCompleted ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/10 text-amber-700 dark:text-amber-300"}`}><span className={`h-2 w-2 rounded-full ${company?.onboardingCompleted ? "bg-emerald-500" : "bg-amber-500"}`} />{company?.onboardingCompleted ? "Active" : "Setup in progress"}</span>
          </div>
          <nav aria-label="Company configuration sections" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {([ ["company", "Company", Building2], ["taxation", "Taxation", ShieldCheck], ["registrations", "Registrations", FileBadge], ["address", "Address", MapPin], ["contact", "Contact", Contact], ["preferences", "Preferences", Globe2] ] as const).map(([id, label, Icon]) => <button key={id} type="button" aria-current={companyTab === id ? "page" : undefined} onClick={() => setCompanyTab(id)} className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-medium transition ${companyTab === id ? "border-primary/40 bg-primary/10 text-primary shadow-sm" : "border-border/70 bg-card text-muted-foreground hover:border-primary/25 hover:bg-muted/40 hover:text-foreground"}`}><Icon className="h-4 w-4" />{label}</button>)}
          </nav>
          <div className="rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/[0.06] via-card to-card p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">Company setup at a glance</h2>
                <p className="mt-1 text-xs text-muted-foreground">Keep these details together so invoices and reports stay consistent.</p>
              </div>
              {!company?.onboardingCompleted && <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${companyAddressComplete ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground"}`}>{companyAddressComplete ? "Ready to finish" : "In progress"}</span>}
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {[
                { label: "Company details", complete: companyIdentityComplete },
                { label: "Tax registration", complete: taxStatusClassified && companyTaxFieldsComplete },
                { label: "Address & fiscal year", complete: companyLocationAndFiscalComplete },
                { label: "Contact information", complete: companyContactComplete },
              ].map(({ label, complete }) => (
                <div key={label} className="flex items-center gap-2 rounded-lg border border-border/70 bg-background/70 px-3 py-2.5">
                  <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${complete ? "bg-emerald-500" : "bg-muted-foreground/40"}`} />
                  <span className="min-w-0 flex-1 text-xs font-medium">{label}</span>
                  <span className={`text-[11px] ${complete ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>{complete ? "Ready" : "To do"}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <details open className={`sm:col-span-2 rounded-xl border ${companyTab === "company" ? "" : "hidden"}`}>
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-semibold"><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Building2 className="h-5 w-5" /></span><span><span className="block text-base">Company Information</span><span className="mt-0.5 block text-xs font-normal text-muted-foreground">Legal identity and business details</span></span><ChevronDown className="ml-auto h-4 w-4 text-muted-foreground" /></summary>
              <div className="grid gap-4 border-t p-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <label htmlFor="company-name" className="text-sm font-medium">Company Name{!company?.onboardingCompleted && <span className="text-destructive"> *</span>}</label>
              <Input id="company-name" className="h-11" required={!company?.onboardingCompleted} value={companyForm.name ?? ""} onChange={(event) => setCompanyForm({ ...companyForm, name: event.target.value })} />
            </div>
            <div className="space-y-2"><label htmlFor="company-trade-name" className="text-sm font-medium">Trade Name</label><Input id="company-trade-name" className="h-11" value={companyForm.tradeName ?? ""} onChange={(event) => setCompanyForm({ ...companyForm, tradeName: event.target.value })} /></div>
            <div className="space-y-2"><label htmlFor="company-legal-structure" className="text-sm font-medium">Legal Structure{!company?.onboardingCompleted && <span className="text-destructive"> *</span>}</label><select id="company-legal-structure" required={!company?.onboardingCompleted} className="h-11 w-full border border-input bg-background px-3 text-sm" value={companyForm.legalStructure ?? ""} onChange={(event) => setCompanyForm({ ...companyForm, legalStructure: event.target.value })}><option value="">Select legal structure</option><option>Sole Proprietorship / Private Firm</option><option>Partnership Firm</option><option>Private Limited Company</option><option>Public Limited Company</option><option>Cooperative</option><option>Non-Profit Organization</option><option>Foreign Company / Branch</option><option>Other</option></select></div>
            <div className="space-y-2"><label htmlFor="company-industry" className="text-sm font-medium">Industry / Business Activity</label><select id="company-industry" className="h-11 w-full border border-input bg-background px-3 text-sm" value={companyForm.businessActivity ?? ""} onChange={(event) => setCompanyForm({ ...companyForm, businessActivity: event.target.value })}><option value="">Select activity</option>{["Retail","Wholesale","Trading & Distribution","Manufacturing","Professional Services","Food & Beverage","Construction","Agriculture","Import & Export","Hospitality","Healthcare","Education","Other"].map((value) => <option key={value}>{value}</option>)}</select></div>
            <div className="space-y-2">
              <label htmlFor="company-owner-name" className="text-sm font-medium">
                {(companyForm.legalStructure ?? "").startsWith("Sole") ? "Proprietor / Authorized Representative" :
                  (companyForm.legalStructure ?? "").includes("Foreign") ? "Authorized Representative" : "Authorized Representative / Director"}
                {!company?.onboardingCompleted && <span className="text-destructive"> *</span>}
              </label>
              <Input id="company-owner-name" className="h-11" required={!company?.onboardingCompleted} value={companyForm.ownerName ?? ""} onChange={(event) => setCompanyForm({ ...companyForm, ownerName: event.target.value })} />
            </div>
              </div>
              {!company?.onboardingCompleted && !taxStatusClassified && <p className="text-xs text-amber-700 sm:col-span-2">Choose a tax registration status before completing company setup.</p>}
                        <div className="border-t border-border/60 p-4">
            <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border/70 bg-muted/20 p-4 sm:col-span-2">
              <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl border bg-background text-xl font-bold text-primary">
                {companyForm.logoDataUrl ? <img src={companyForm.logoDataUrl} alt="Company logo preview" className="h-full w-full object-contain p-1" /> : (companyForm.name || company?.name || "C").trim().split(/\s+/).slice(0, 2).map((part: string) => part[0]).join("").toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">Company logo <span className="font-normal text-muted-foreground">(optional)</span></p>
                <p className="mt-1 text-xs text-muted-foreground">PNG, JPEG, WebP, GIF, BMP, AVIF, or HEIC/HEIF · up to 5 MB. HEIC is converted for previews and documents.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <label htmlFor="desktop-company-logo-upload" className="inline-flex min-h-9 cursor-pointer items-center rounded-xl border border-border bg-background px-3 text-xs font-semibold hover:bg-muted">{companyForm.logoDataUrl ? "Replace logo" : "Upload logo"}</label>
                  {companyForm.logoDataUrl && <Button type="button" variant="outline" size="sm" onClick={() => setCompanyForm((current: any) => ({ ...current, logoDataUrl: null }))}>Remove logo</Button>}
                  <input id="desktop-company-logo-upload" type="file" accept=".png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.heic,.heif,image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/heic,image/heif" className="sr-only" onChange={async (event) => {
                    const file = event.currentTarget.files?.[0];
                    if (!file) return;
                    const extension = file.name.split(".").pop()?.toLowerCase();
                    if (!new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp", "avif", "heic", "heif"]).has(extension || "") || file.size > 5 * 1024 * 1024) {
                      setError("Choose a PNG, JPEG, WebP, GIF, BMP, AVIF, HEIC, or HEIF logo no larger than 5 MB.");
                      event.currentTarget.value = "";
                      return;
                    }
                    try {
                      const logoDataUrl = await readCompanyLogo(file);
                      setCompanyForm((current: any) => ({ ...current, logoDataUrl }));
                    } catch (logoError: any) {
                      setError(logoError?.message || "The selected logo could not be read.");
                    }
                  }} />
                </div>
              </div>
            </div>

            </div>
            </details>
<details open className={`sm:col-span-2 rounded-xl border ${companyTab === "taxation" ? "" : "hidden"}`}>
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-semibold"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600"><ShieldCheck className="h-5 w-5" /></span><span><span className="block text-base">Tax Registration</span><span className="mt-0.5 block text-xs font-normal text-muted-foreground">PAN and VAT registration status</span></span><ChevronDown className="ml-auto h-4 w-4 text-muted-foreground" /></summary>
              <div className="grid gap-4 border-t p-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/[0.07] via-card to-primary/[0.04] p-4 sm:col-span-2 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Current registration status</p>
                  <p className="mt-1 text-xl font-semibold">{companyForm.taxRegistrationStatus === "vat_registered" ? "VAT registered" : companyForm.taxRegistrationStatus === "pan_registered" ? "PAN registered" : companyForm.taxRegistrationStatus === "pending" ? "Registration pending" : "Not registered"}</p>
                  <p className="mt-1 text-sm text-muted-foreground">PAN {companyTaxNumber || "not entered"}{companyForm.taxRegistrationStatus === "vat_registered" ? ` · effective ${companyForm.vatEffectiveDate?.slice(0, 10) || "date not set"}` : ""}</p>
                </div>
                {companyForm.taxRegistrationStatus === "pan_registered" && <Button type="button" variant="outline" className="rounded-xl" onClick={() => { setCompanyForm((current: any) => ({ ...current, taxRegistrationStatus: "vat_registered", trackTaxableExemptSales: true, vatNumber: current.panNumber || current.panVatNumber || current.vatNumber || "" })); setAdditionalTaxExpanded(true); }}><ShieldCheck className="mr-2 h-4 w-4" />Record VAT registration</Button>}
                {companyForm.taxRegistrationStatus === "vat_registered" && <Button type="button" variant="outline" className="rounded-xl" onClick={() => setAdditionalTaxExpanded(true)}>Edit VAT registration</Button>}
              </div>
            </div>
            <div className="space-y-3 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-medium">Tax Registration</label>
                {!['vat_registered', 'pan_registered', 'pending', 'unregistered_business'].includes(companyForm.taxRegistrationStatus) ? <span className="text-xs text-muted-foreground">Preserved legacy status: {companyForm.taxRegistrationStatus || "Unclassified"}</span> : null}
              </div>
              <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tax registration status">
                {[
                  ["vat_registered", "VAT registered", "Your PAN remains the same; VAT registration is a separate status."],
                  ["pan_registered", "PAN only", "Enter your PAN now; you can switch to VAT later without re-entering it."],
                  ["pending", "Registration pending", "Add the registration number and dates once registration is complete."],
                  ["unregistered_business", "Not registered", "Update this status whenever your business registration changes."],
                ].map(([value,label,description]) => (
                  <button key={value} type="button" role="radio" aria-checked={companyForm.taxRegistrationStatus === value}
                    onClick={() => {
                      setCompanyForm((current: any) => {
                        const taxNumber = String(current.panNumber || current.panVatNumber || current.vatNumber || "").trim();
                        return { ...current, taxRegistrationStatus: value, trackTaxableExemptSales: value === "vat_registered" ? true : current.trackTaxableExemptSales, panNumber: taxNumber, panVatNumber: taxNumber, vatNumber: value === "vat_registered" ? taxNumber : "" };
                      });
                      if (value === "vat_registered") setAdditionalTaxExpanded(true);
                    }}
                    className={`min-h-16 rounded-xl border p-3 text-left transition ${companyForm.taxRegistrationStatus === value ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border bg-card hover:border-primary/40"}`}>
                    <span className={`block text-sm font-semibold ${companyForm.taxRegistrationStatus === value ? "text-primary" : "text-foreground"}`}>{label}</span>
                    <span className="mt-1 block text-xs font-normal text-muted-foreground">{description}</span>
                  </button>
                ))}
              </div>
              {companyForm.legalStructure?.includes("Foreign") && <p className="text-xs text-muted-foreground">Foreign legal structure is independent of local tax registration status.</p>}
            </div>
            {(companyForm.taxRegistrationStatus === "vat_registered" || companyForm.taxRegistrationStatus === "pan_registered") && <div className="space-y-2 rounded-xl border border-primary/15 bg-primary/[0.03] p-4 sm:col-span-2">
              <label htmlFor="company-pan-vat" className="text-sm font-semibold">{companyForm.taxRegistrationStatus === "vat_registered" ? "PAN / VAT number" : "PAN number"} <span className="text-destructive">*</span></label>
              <Input id="company-pan-vat" required pattern="[0-9]{9}" minLength={9} maxLength={9} inputMode="numeric" title="Enter the 9-digit Nepal PAN / VAT number" className="h-11" placeholder="Enter 9-digit number" value={companyForm.panNumber || companyForm.panVatNumber || companyForm.vatNumber || ""} onChange={(event) => {
                const taxNumber = event.target.value.replace(/\D/g, "").slice(0, 9);
                setCompanyForm((current: any) => ({ ...current, panNumber: taxNumber, panVatNumber: taxNumber, vatNumber: current.taxRegistrationStatus === "vat_registered" ? taxNumber : "" }));
                if (companyForm.taxRegistrationStatus === "vat_registered" && taxNumber.length === 9) setAdditionalTaxExpanded(true);
              }} />
              <p className="text-xs text-muted-foreground">In Nepal, your 9-digit PAN stays the same when you register for VAT. Enter it once; VAT registration only adds its effective date.</p>
            </div>}
            <div className="sm:col-span-2 rounded-xl border">
              <button type="button" className="flex w-full items-center justify-between px-4 py-3 text-left" onClick={() => setAdditionalTaxExpanded((open) => !open)} aria-expanded={additionalTaxExpanded}>
                <span className="text-sm font-semibold">Additional Tax Details</span>{additionalTaxExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
              {additionalTaxExpanded && <div className="grid gap-3 border-t p-4 sm:grid-cols-2">
                {(companyForm.taxRegistrationStatus === "pan_registered" || companyForm.taxRegistrationStatus === "vat_registered") && <DualDateInput label="PAN Registration Date" required value={{ ad: companyForm.panRegistrationDate?.slice(0, 10) ?? "", bs: "" }} onChange={(value) => setCompanyForm((current: any) => ({ ...current, panRegistrationDate: value.ad || null }))} />}
                {companyForm.taxRegistrationStatus === "vat_registered" && <DualDateInput label="VAT Registration Effective Date" required value={{ ad: companyForm.vatEffectiveDate?.slice(0, 10) ?? "", bs: "" }} onChange={(value) => setCompanyForm((current: any) => ({ ...current, vatEffectiveDate: value.ad || null }))} />}
                <label className="space-y-1 text-xs font-medium">Tax Office Name (optional)<Input value={companyForm.taxOfficeName ?? ""} placeholder="Enter tax office name" onChange={(event) => setCompanyForm((current: any) => ({ ...current, taxOfficeName: event.target.value }))} /></label>
                <label className="space-y-1 text-xs font-medium">Tax Office Code (optional)<Input value={companyForm.taxOfficeCode ?? ""} placeholder="Enter tax office code" onChange={(event) => setCompanyForm((current: any) => ({ ...current, taxOfficeCode: event.target.value }))} /></label>
                <label className="space-y-1 text-xs font-medium sm:col-span-2">Registration Application Reference (optional)<Input value={companyForm.taxApplicationReference ?? ""} placeholder="Enter application reference" onChange={(event) => setCompanyForm((current: any) => ({ ...current, taxApplicationReference: event.target.value }))} /></label>
                <p className="text-xs text-muted-foreground sm:col-span-2">Official tax-office master data is not verified in this interface. The fields above use manual entry.</p>
              </div>}
            </div>
            <div className="space-y-1 sm:col-span-2">
              <div className="flex items-center justify-between gap-4 rounded-2xl border border-emerald-500/20 bg-gradient-to-r from-emerald-500/[0.06] via-card to-primary/[0.03] p-4 sm:p-5">
                <div className="min-w-0"><p className="font-semibold">Track taxable, zero-rated &amp; exempt sales</p><p className="mt-1 text-sm text-muted-foreground">{companyForm.taxRegistrationStatus === "vat_registered" ? "Required for VAT registration. VAT is applied according to each transaction’s treatment and effective date." : "Keep a sales breakdown by tax treatment without charging VAT while the company is PAN-only."}</p>{companyForm.taxRegistrationStatus === "vat_registered" && <span className="mt-2 inline-flex rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">Required · always on</span>}</div>
                <button type="button" role="switch" aria-checked={companyForm.taxRegistrationStatus === "vat_registered" || Boolean(companyForm.trackTaxableExemptSales)} aria-label="Track taxable, zero-rated, and exempt sales" disabled={companyForm.taxRegistrationStatus === "vat_registered"} onClick={() => setCompanyForm((current: any) => ({ ...current, trackTaxableExemptSales: !current.trackTaxableExemptSales }))} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition ${companyForm.taxRegistrationStatus === "vat_registered" || companyForm.trackTaxableExemptSales ? "bg-emerald-600" : "bg-muted-foreground/30"} ${companyForm.taxRegistrationStatus === "vat_registered" ? "cursor-not-allowed opacity-80" : "cursor-pointer"}`}><span className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${companyForm.taxRegistrationStatus === "vat_registered" || companyForm.trackTaxableExemptSales ? "translate-x-5" : "translate-x-0"}`} /></button>
              </div>
              <div className="flex items-center justify-between gap-4 rounded-2xl border border-border/70 bg-card p-4 sm:p-5">
                <div className="min-w-0"><p className="font-semibold">Enable TDS management</p><p className="mt-1 text-sm text-muted-foreground">Manage withholding settings here, then maintain applicable rules in Tax Configuration.</p></div>
                <button type="button" role="switch" aria-checked={Boolean(companyForm.tdsEnabled)} aria-label="Enable TDS management" onClick={() => setCompanyForm((current: any) => ({ ...current, tdsEnabled: !current.tdsEnabled }))} className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition ${companyForm.tdsEnabled ? "bg-emerald-600" : "bg-muted-foreground/30"}`}><span className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${companyForm.tdsEnabled ? "translate-x-5" : "translate-x-0"}`} /></button>
              </div>
            </div>
              </div>
            </details>
                        <details open className={`sm:col-span-2 rounded-xl border ${companyTab === "registrations" ? "" : "hidden"}`}>
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-semibold"><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><FileBadge className="h-5 w-5" /></span><span><span className="block text-base">Business Registration</span><span className="mt-0.5 block text-xs font-normal text-muted-foreground">Registration number and authority</span></span><ChevronDown className="ml-auto h-4 w-4 text-muted-foreground" /></summary>
              <div className="grid gap-3 border-t p-4 sm:grid-cols-2">
                <label className="space-y-1 text-xs font-medium">Company / Business Registration Number<Input value={companyForm.companyRegistrationNumber ?? ""} onChange={(event) => setCompanyForm((current: any) => ({ ...current, companyRegistrationNumber: event.target.value }))} /></label>
                <DualDateInput label="Business Registration Date" value={{ ad: companyForm.businessRegistrationDate?.slice(0, 10) ?? "", bs: "" }} onChange={(value) => setCompanyForm((current: any) => ({ ...current, businessRegistrationDate: value.ad || null }))} />
                <label className="space-y-1 text-xs font-medium">Registration Authority<Input value={companyForm.registrationAuthority ?? ""} onChange={(event) => setCompanyForm((current: any) => ({ ...current, registrationAuthority: event.target.value }))} /></label>
                {companyForm.legalStructure?.includes("Foreign") && <>
                  <label className="space-y-1 text-xs font-medium">Country of Incorporation<Input value={companyForm.foreignCountryOfIncorp ?? ""} onChange={(event) => setCompanyForm((current: any) => ({ ...current, foreignCountryOfIncorp: event.target.value }))} /></label>
                  <label className="space-y-1 text-xs font-medium">Foreign Registration Number<Input value={companyForm.foreignRegistrationNumber ?? ""} onChange={(event) => setCompanyForm((current: any) => ({ ...current, foreignRegistrationNumber: event.target.value }))} /></label>
                  <label className="space-y-1 text-xs font-medium">Foreign Tax Identifier<Input value={companyForm.foreignTaxIdentifier ?? ""} onChange={(event) => setCompanyForm((current: any) => ({ ...current, foreignTaxIdentifier: event.target.value }))} /></label>
                </>}
                <p className="text-xs text-muted-foreground sm:col-span-2">Additional registrations are stored separately using the normalized registration API.</p>
              </div>
            </details>
            <div className={`sm:col-span-2 rounded-xl border ${companyTab === "registrations" ? "" : "hidden"}`}>
              <div className="flex items-center justify-between px-4 py-3">
                <button type="button" className="flex flex-1 items-center justify-between text-left" onClick={() => setAdditionalRegistrationsExpanded((open) => !open)} aria-expanded={additionalRegistrationsExpanded}>
                  <span className="text-sm font-semibold">Additional Registrations</span>{additionalRegistrationsExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
                {company?.onboardingCompleted && <Button type="button" size="sm" variant="outline" onClick={() => setAdditionalRegistrationsExpanded(true)}>+ Add Registration</Button>}
              </div>
              {additionalRegistrationsExpanded && <div className="space-y-3 border-t p-4">
                {registrationsError && <p role="alert" className="rounded-lg border border-red-200 p-2 text-xs text-red-700">{registrationsError}</p>}
                {company?.onboardingCompleted ? <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs font-medium">Registration Type<select className="h-10 w-full border border-input bg-background px-3 text-sm" value={newRegistrationType} onChange={(event) => { const type = event.target.value; setNewRegistrationType(type); setNewRegistration((current) => ({ ...current, expiresAt: registrationTypeHasExpiry(type) ? current.expiresAt : undefined })); }}><option value="">Select registration</option><option value="municipal_business">Municipal Business Registration</option><option value="industry_registration">Industry Registration</option><option value="dftqc">DFTQC License</option><option value="exim_code">EXIM Code</option><option value="excise_license">Excise License</option><option value="social_security_fund">Social Security Fund</option><option value="other_registration">Other Registration</option></select></label>
                    {newRegistrationType === "other_registration" && <label className="space-y-1 text-xs font-medium">Registration name<Input placeholder="e.g., Professional Council License" value={newRegistration.name ?? ""} onChange={(event) => setNewRegistration((current) => ({ ...current, name: event.target.value }))} /></label>}
                    <label className="space-y-1 text-xs font-medium">Registration Number<Input value={newRegistration.number ?? ""} onChange={(event) => setNewRegistration((current) => ({ ...current, number: event.target.value }))} /></label>
                    <label className="space-y-1 text-xs font-medium">Issuing Authority<Input value={newRegistration.issuingAuthority ?? ""} onChange={(event) => setNewRegistration((current) => ({ ...current, issuingAuthority: event.target.value }))} /></label>
                    <DualDateInput label="Issue Date" value={{ ad: newRegistration.issuedAt?.slice(0, 10) ?? "", bs: "" }} onChange={(value) => setNewRegistration((current) => ({ ...current, issuedAt: value.ad || undefined }))} />
                    {registrationTypeHasExpiry(newRegistrationType) && <div className="space-y-1"><DualDateInput label="Expiry / Renewal Date (optional)" value={{ ad: newRegistration.expiresAt?.slice(0, 10) ?? "", bs: "" }} onChange={(value) => setNewRegistration((current) => ({ ...current, expiresAt: value.ad || undefined }))} /><p className="text-xs text-muted-foreground">Enter this only when the certificate or your issuing authority specifies a date.</p></div>}
                  </div>
                  <div className="flex justify-end"><Button type="button" size="sm" onClick={() => void addRegistration()} disabled={registrationBusy}>{registrationBusy ? "Saving..." : "Add Registration"}</Button></div>
                </> : <p className="text-xs text-muted-foreground">Complete company creation before creating normalized registrations.</p>}
                {registrations.map((registration) => <div key={registration.id} className="rounded-lg border">
                  <button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left" onClick={() => setExpandedRegistrationId(expandedRegistrationId === registration.id ? null : registration.id)}>
                    <span className="text-sm font-medium">{registration.name || registration.type.replace(/_/g, " ")} — {registration.number}</span>{expandedRegistrationId === registration.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </button>
                  {expandedRegistrationId === registration.id && <RegistrationEditorDesktop registration={registration} onSaved={refreshRegistrations} onDeleted={refreshRegistrations} setError={setRegistrationsError} />}
                </div>)}
                {registrations.length === 0 && <p className="rounded-md bg-muted/30 px-3 py-2 text-xs text-muted-foreground">No additional registrations added.</p>}
              </div>}
            </div>
            <details open className={`sm:col-span-2 rounded-xl border ${companyTab === "address" ? "" : "hidden"}`}>
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-semibold"><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><MapPin className="h-5 w-5" /></span><span><span className="block text-base">Registered Address</span><span className="mt-0.5 block text-xs font-normal text-muted-foreground">Official business location</span></span><ChevronDown className="ml-auto h-4 w-4 text-muted-foreground" /></summary>
              <div className="grid gap-4 border-t p-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor="company-country" className="text-sm font-medium">Country</label>
              <Input id="company-country" className="h-11" value={companyForm.country ?? ""} onChange={(event) => setCompanyForm({ ...companyForm, country: event.target.value })} />
            </div>
            <div className="space-y-2">
              <label htmlFor="company-province" className="text-sm font-medium">Province{!company?.onboardingCompleted && <span className="text-destructive"> *</span>}</label>
              <select id="company-province" required={!company?.onboardingCompleted} className="h-11 w-full border border-input bg-background px-3 text-sm" value={companyForm.province ?? ""} onChange={(event) => setCompanyForm({ ...companyForm, province: event.target.value, district: "", localLevel: "", ward: undefined })}>
                <option value="">Select province</option>
                {NEPAL_ADDRESS_DATA.map((province) => <option key={province.code} value={province.name}>{province.name}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <label htmlFor="company-district" className="text-sm font-medium">District{!company?.onboardingCompleted && <span className="text-destructive"> *</span>}</label>
              <select id="company-district" required={!company?.onboardingCompleted} className="h-11 w-full border border-input bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50" disabled={!selectedProvince} value={companyForm.district ?? ""} onChange={(event) => setCompanyForm({ ...companyForm, district: event.target.value, localLevel: "", ward: undefined })}>
                <option value="">Select district</option>
                {selectedProvince?.districts.map((district) => <option key={district.code} value={district.name}>{district.name}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <label htmlFor="company-local-level" className="text-sm font-medium">Local Level{!company?.onboardingCompleted && <span className="text-destructive"> *</span>}</label>
              <select id="company-local-level" required={!company?.onboardingCompleted} className="h-11 w-full border border-input bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50" disabled={!selectedDistrict} value={companyForm.localLevel ?? ""} onChange={(event) => setCompanyForm({ ...companyForm, localLevel: event.target.value, ward: undefined })}>
                <option value="">Select local level</option>
                {selectedDistrict?.localLevels.map((localLevel) => <option key={localLevel.code} value={localLevel.name}>{localLevel.name}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <label htmlFor="company-ward" className="text-sm font-medium">Ward{!company?.onboardingCompleted && <span className="text-destructive"> *</span>}</label>
              <select id="company-ward" required={!company?.onboardingCompleted} className="h-11 w-full border border-input bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50" disabled={!selectedLocalLevel} value={companyForm.ward ?? ""} onChange={(event) => setCompanyForm({ ...companyForm, ward: event.target.value ? Number(event.target.value) : undefined })}>
                <option value="">Select ward</option>
                {selectedLocalLevel?.wards.map((ward) => <option key={ward} value={ward}>Ward {ward}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <label htmlFor="company-tole" className="text-sm font-medium">Tole (Local Address)</label>
              <Input id="company-tole" className="h-11" value={companyForm.tole ?? ""} onChange={(event) => setCompanyForm({ ...companyForm, tole: event.target.value })} />
            </div>
            <div className="space-y-2">
              <label htmlFor="company-address" className="text-sm font-medium">Address Line / Landmark</label>
              <Input id="company-address" className="h-11" value={companyForm.address ?? ""} onChange={(event) => setCompanyForm({ ...companyForm, address: event.target.value })} />
            </div>
              </div>
            </details>
            <details open className={`sm:col-span-2 rounded-xl border ${companyTab === "contact" ? "" : "hidden"}`}>
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-semibold"><span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Contact className="h-5 w-5" /></span><span><span className="block text-base">Contact Information</span><span className="mt-0.5 block text-xs font-normal text-muted-foreground">Ways to reach your business</span></span><ChevronDown className="ml-auto h-4 w-4 text-muted-foreground" /></summary>
              <div className="grid gap-4 border-t p-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor="company-phone" className="text-sm font-medium">Phone</label>
              <PhoneInput defaultCountry="np" value={companyForm.phone ?? ""} onChange={(value) => setCompanyForm((current: any) => ({ ...current, phone: value }))} inputProps={{ id: "company-phone", autoComplete: "tel", "aria-label": "Company phone number", placeholder: "01-5551234" }} className="lekhaly-phone-input" />
            </div>
            <div className="space-y-2">
              <label htmlFor="company-email" className="text-sm font-medium">Company Email{!company?.onboardingCompleted && <span className="text-destructive"> *</span>}</label>
              <div className="flex h-12 items-center gap-3 rounded-xl border border-input bg-background px-3"><Mail className="h-4 w-4 shrink-0 text-emerald-600" /><Input id="company-email" className="h-full w-0 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 shadow-none focus-visible:ring-0" type="email" autoCapitalize="none" autoComplete="email" placeholder="info@company.com" required={!company?.onboardingCompleted} value={companyForm.email ?? ""} onChange={(event) => setCompanyForm((current: any) => ({ ...current, email: event.target.value }))} /></div>
            </div>
            <div className="space-y-2">
              <label htmlFor="company-mobile-number" className="text-sm font-medium">Mobile Number</label>
              <PhoneInput defaultCountry="np" value={companyForm.mobileNumber ?? ""} onChange={(value) => setCompanyForm((current: any) => ({ ...current, mobileNumber: value }))} inputProps={{ id: "company-mobile-number", autoComplete: "tel-national", "aria-label": "Company mobile number", placeholder: "9841234567" }} className="lekhaly-phone-input" />
            </div>
            <div className="space-y-2">
              <label htmlFor="company-website" className="text-sm font-medium">Website</label>
              <div className="flex h-12 items-center gap-3 rounded-xl border border-input bg-background px-3"><Globe2 className="h-4 w-4 shrink-0 text-emerald-600" /><Input id="company-website" className="h-full w-0 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 shadow-none focus-visible:ring-0" type="url" autoCapitalize="none" inputMode="url" placeholder="www.company.com.np" value={companyForm.website ?? ""} onChange={(event) => setCompanyForm((current: any) => ({ ...current, website: event.target.value }))} /></div>
            </div>
              </div>
            </details>
            <div className={`space-y-4 border-t border-border pt-5 mt-1 sm:col-span-2 ${companyTab === "company" ? "" : "hidden"}`}>
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600"><Calendar className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1"><h3 className="text-base font-semibold">Fiscal Year</h3><p className="mt-0.5 text-xs text-muted-foreground">Current accounting period</p></div>
                <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{company?.onboardingCompleted ? "Active" : "Setup"}</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <DualDateInput label="Start Date" required={!company?.onboardingCompleted} disabled={Boolean(company?.onboardingCompleted)} value={fiscalYearStartDate} onChange={(value) => {
                  setFiscalYearStartDate(value);
                  setFiscalYearEndDate(getFiscalYearEndDate(value.bs));
                  setCompanyForm((current: any) => ({ ...current, fiscalYearStartMonth: value.bs ? Number(value.bs.slice(5, 7)) : undefined }));
                }} />
                <DualDateInput label="End Date (calculated)" disabled value={fiscalYearEndDate} onChange={() => {}} />
              </div>
              {!company?.onboardingCompleted && <div className="flex items-center justify-between border-t border-border pt-3 text-sm">
                <span className="text-muted-foreground">Invoice number example</span>
                <span className="font-semibold tabular-nums">{invoiceNumberExample}</span>
              </div>}
            </div>
          </div>
          {companyTab === "preferences" && <div className="sm:col-span-2">
          <Card className={cn("glass-card overflow-hidden lg:col-span-2")}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div className="flex items-center gap-3">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Monitor className="h-5 w-5 text-blue-600" />
                  System & Regional Preferences
                </CardTitle>
                <CardDescription>Setup your business calendar, currency, and date formats</CardDescription>
              </div>
            </div>
          </CardHeader>
            <CardContent className="animate-in fade-in slide-in-from-top-1 duration-200 lg:p-8">
              <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-4">
                {/* Calendar preference */}
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                      <Ruler className="h-4 w-4 text-blue-500" />
                      Calendar Input
                    </h4>
                    <p className="text-xs text-muted-foreground mt-1">Default calendar for entry</p>
                  </div>
                  <div className="flex p-1 bg-muted/40 dark:bg-muted/10 border border-border/50 rounded-2xl w-full">
                    {(["BS", "AD"] as const).map(pref => (
                      <button
                        key={pref}
                        type="button"
                        onClick={() => setCalendarPreference(pref)}
                        className={cn(
                          "flex-1 py-3 rounded-xl text-xs font-bold transition-all duration-200",
                          calendarPreference === pref
                            ? "bg-blue-600 text-white shadow-lg shadow-blue-500/30 ring-1 ring-blue-500/50"
                            : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
                        )}
                      >
                        {pref}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Report display defaults */}
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                      <Calculator className="h-4 w-4 text-blue-500" />
                      Report Display Settings
                    </h4>
                    <p className="text-xs text-muted-foreground mt-1">Default ledger balance and currency display</p>
                  </div>
                  <div className="space-y-2 rounded-xl border bg-muted/20 p-3 dark:bg-muted/10">
                    <div role="group" aria-label="Default ledger balance format" className="grid grid-cols-2 gap-1 rounded-lg bg-muted/50 p-1">
                      {([
                        ["dr-cr", "Dr / Cr"],
                        ["brackets", "Brackets"],
                      ] as const).map(([style, label]) => (
                        <button
                          key={style}
                          type="button"
                          aria-pressed={ledgerBalanceStyle === style}
                          onClick={() => setLedgerDisplayPreferences({ ledgerBalanceStyle: style })}
                          className={cn(
                            "rounded-md px-2 py-2 text-[10px] font-bold transition-colors",
                            ledgerBalanceStyle === style
                              ? "bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-300"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                      <input
                        type="checkbox"
                        checked={ledgerShowCurrencySymbol}
                        onChange={(event) => setLedgerDisplayPreferences({ ledgerShowCurrencySymbol: event.target.checked })}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>Show currency symbol in ledger</span>
                    </label>
                  </div>
                </div>

                {/* Date display format */}
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                      <ChevronRight className="h-4 w-4 text-emerald-500" />
                      Display Format
                    </h4>
                    <p className="text-xs text-muted-foreground mt-1">How dates appear in lists</p>
                  </div>
                  <div className="flex p-1 bg-muted/40 dark:bg-muted/10 border border-border/50 rounded-2xl w-full">
                    {(["bs", "ad"] as const).map(pref => (
                      <button
                        key={pref}
                        type="button"
                        onClick={() => setDateFormat(pref)}
                        className={cn(
                          "flex-1 py-3 rounded-xl text-xs font-bold uppercase transition-all duration-200",
                          dateFormat === pref
                            ? "bg-emerald-600 text-white shadow-lg shadow-emerald-500/30 ring-1 ring-emerald-500/50"
                            : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
                        )}
                      >
                        {pref}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Date range default */}
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                      <Search className="h-4 w-4 text-orange-500" />
                      Default range
                    </h4>
                    <p className="text-xs text-muted-foreground mt-1">Initial filter for reports</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 p-1 bg-muted/40 dark:bg-muted/10 border border-border/50 rounded-2xl">
                    {(["today", "this_week", "this_month", "this_quarter", "this_year"] as const).map(range => (
                      <button
                        key={range}
                        type="button"
                        onClick={() => setDefaultDateRange(range)}
                        className={cn(
                          "py-2 px-2 rounded-xl text-[10px] font-bold uppercase tracking-tight transition-all duration-200 border",
                          defaultDateRange === range
                            ? "bg-orange-500 border-orange-400 text-white shadow-md shadow-orange-500/30"
                            : "bg-transparent border-transparent text-muted-foreground hover:bg-background/50 hover:text-foreground"
                        )}
                      >
                        {range.replace("_", " ")}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Currency settings */}
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                      <Calculator className="h-4 w-4 text-indigo-500" />
                      Currency & Format
                    </h4>
                    <p className="text-xs text-muted-foreground mt-1">Formatting and symbol</p>
                  </div>
                  <div className="space-y-3">
                    <div className="flex p-1 bg-muted/40 dark:bg-muted/10 border border-border/50 rounded-2xl w-full">
                      {(["रु.", "NPR", "Rs."] as const).map(symbol => (
                        <button
                          key={symbol}
                          type="button"
                          onClick={() => setCurrencySymbol(symbol)}
                          className={cn(
                            "flex-1 py-3 rounded-xl text-[10px] font-bold transition-all duration-200",
                            currencySymbol === symbol
                              ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/30 ring-1 ring-indigo-500/50"
                              : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
                          )}
                        >
                          {symbol}
                        </button>
                      ))}
                    </div>
                    <div className="flex p-1 bg-muted/40 dark:bg-muted/10 border border-border/50 rounded-2xl w-full">
                      {(["en-IN", "en-US"] as const).map(format => (
                        <button
                          key={format}
                          type="button"
                          onClick={() => setNumberFormat(format)}
                          className={cn(
                            "flex-1 py-3 rounded-xl text-[10px] font-bold transition-all duration-200",
                            numberFormat === format
                              ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/30 ring-1 ring-indigo-500/50"
                              : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
                          )}
                        >
                          {format === "en-IN" ? "1,23,456" : "123,456"}
                        </button>
                      ))}
                    </div>
                    <div className="rounded-xl border bg-muted/30 dark:bg-muted/10 px-4 py-2 text-center">
                      <div className="text-[10px] font-bold text-muted-foreground uppercase opacity-50">Preview</div>
                      <div className="text-sm font-bold text-indigo-600">
                        <MoneyText value={1234567.89} />
                      </div>
                    </div>
                </div>
              </div>
            </div>

            </CardContent>
        </Card>
          </div>}
          <div className="flex justify-end gap-3">
          {company?.onboardingCompleted && <>
            <Button type="button" variant="outline" onClick={() => void saveCompanyConfiguration()} disabled={busy || loading || !companyTaxFieldsComplete}>
              <Save className="mr-2 h-4 w-4" />{busy ? "Saving changes…" : "Save changes"}
            </Button>
            <Button type="button" onClick={() => void saveAndContinue()} disabled={busy || loading || !companyTaxFieldsComplete}>
              <span>{companyTab === "preferences" ? "Save & finish" : "Save & continue"}</span><ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </>}
          </div>
        </div>}
      </section>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/30 flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <p>{error}</p>
          <Button variant="ghost" size="sm" onClick={() => setError(null)} className="ml-auto text-red-800 hover:bg-accent dark:hover:bg-accent/20">
            Dismiss
          </Button>
        </div>
      )}

      {/* items-start ensures cards don't stretch to fill the row height when collapsed */}
      <div className="grid gap-6 lg:grid-cols-2 items-start">
        {/* Units Section */}
        <Card ref={unitsRef} className={cn("glass-card overflow-hidden", focus === "units" && "ring-2 ring-blue-500/50")}>
          <CardHeader
            onClick={() => setExpandedSection(expandedSection === "units" ? null : "units")}
            className={cn("flex flex-row items-center justify-between cursor-pointer hover:bg-accent/10 transition-colors select-none", expandedSection === "units" ? "pb-2" : "pb-4")}
          >
            <div className="flex items-center gap-3">
               <div className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-accent transition-colors">
                 {expandedSection === "units" ? <ChevronDown className="h-5 w-5 text-muted-foreground" /> : <ChevronRight className="h-5 w-5 text-muted-foreground" />}
               </div>
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Ruler className="h-5 w-5 text-blue-500" />
                  Units
                </CardTitle>
                <CardDescription>Measurement units for items</CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setAddUnitOpen(true); }} className="rounded-xl">
                <Plus className="h-4 w-4 mr-1" /> Add New
              </Button>
            </div>
          </CardHeader>
          {expandedSection === "units" && (
            <CardContent className="animate-in fade-in slide-in-from-top-1 duration-200">
              <div className="mb-4 relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search units..."
                  value={qUnits}
                  onChange={e => setQUnits(e.target.value)}
                  className="pl-9 rounded-xl border-border"
                />
              </div>
              <div className="grid gap-2">
                {loading ? (
                  <div className="py-8 text-center text-sm text-muted-foreground">Loading units...</div>
                ) : filteredUnits.length ? (
                  <SortableList
                    items={filteredUnits}
                    onReorder={handleReorderUnits}
                    getId={(u) => u.id}
                    renderItem={(u) => (
                      <div className="flex w-full items-center justify-between rounded-2xl border bg-muted/20 px-4 py-3 text-sm transition-all hover:bg-muted/40">
                        <span className="font-medium text-foreground">{u.name}</span>
                        <div className="flex items-center gap-1 text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => { setEditUnit(u); setAddUnitOpen(true); }}
                            disabled={busy}
                            className="h-8 w-8 text-blue-600 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/30"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => onRemoveUnit(u.id)}
                            disabled={busy}
                            className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    )}
                  />
                ) : (
                  <div className="py-8 text-center text-sm text-muted-foreground border-2 border-dashed rounded-2xl">
                    {qUnits ? `No units matching "${qUnits}"` : "No units added yet."}
                  </div>
                )}
              </div>
            </CardContent>
          )}
        </Card>

        {/* Groups Section */}
        <Card ref={groupsRef} className={cn("glass-card overflow-hidden", focus === "groups" && "ring-2 ring-orange-500/50")}>
          <CardHeader
            onClick={() => setExpandedSection(expandedSection === "groups" ? null : "groups")}
            className={cn("flex flex-row items-center justify-between cursor-pointer hover:bg-accent/10 transition-colors select-none", expandedSection === "groups" ? "pb-2" : "pb-4")}
          >
            <div className="flex items-center gap-3">
               <div className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-accent transition-colors">
                 {expandedSection === "groups" ? <ChevronDown className="h-5 w-5 text-muted-foreground" /> : <ChevronRight className="h-5 w-5 text-muted-foreground" />}
               </div>
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Layers className="h-5 w-5 text-orange-500" />
                  Groups
                </CardTitle>
                <CardDescription>Item categorization groups</CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setAddGroupOpen(true); }} className="rounded-xl">
                <Plus className="h-4 w-4 mr-1" /> Add New
              </Button>
            </div>
          </CardHeader>
          {expandedSection === "groups" && (
            <CardContent className="animate-in fade-in slide-in-from-top-1 duration-200">
              <div className="mb-4 relative">
                <Search className="absolute left-3 top-1/2 h-4 w-1 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search groups..."
                  value={qGroups}
                  onChange={e => setQGroups(e.target.value)}
                  className="pl-9 rounded-xl border-border"
                />
              </div>
              <div className="grid gap-2">
                {loading ? (
                  <div className="py-8 text-center text-sm text-muted-foreground">Loading groups...</div>
                ) : filteredGroups.length ? (
                  <SortableList
                    items={filteredGroups}
                    onReorder={handleReorderGroups}
                    getId={(g) => g.id}
                    renderItem={(g) => (
                      <div className="flex w-full items-center justify-between rounded-2xl border bg-muted/20 px-4 py-3 text-sm transition-all hover:bg-muted/40">
                        <span className="font-medium text-foreground">{g.name}</span>
                        <div className="flex items-center gap-1 text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => { setEditGroup(g); setAddGroupOpen(true); }}
                            disabled={busy}
                            className="h-8 w-8 text-orange-600 hover:bg-orange-50 hover:text-orange-700 dark:hover:bg-orange-950/30"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => onRemoveGroup(g.id)}
                            disabled={busy}
                            className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    )}
                  />
                ) : (
                  <div className="py-8 text-center text-sm text-muted-foreground border-2 border-dashed rounded-2xl">
                    {qGroups ? `No groups matching "${qGroups}"` : "No groups added yet."}
                  </div>
                )}
              </div>
            </CardContent>
          )}
        </Card>

        {/* Bill Sundries Section */}
        <Card ref={sundriesRef} className={cn("glass-card overflow-hidden lg:col-span-2", focus === "sundries" && "ring-2 ring-indigo-500/50")}>
          <CardHeader
            onClick={() => setExpandedSection(expandedSection === "sundries" ? null : "sundries")}
            className={cn("flex flex-row items-center justify-between cursor-pointer hover:bg-accent/10 transition-colors select-none", expandedSection === "sundries" ? "pb-2" : "pb-4")}
          >
            <div className="flex items-center gap-3">
               <div className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-accent transition-colors">
                 {expandedSection === "sundries" ? <ChevronDown className="h-5 w-5 text-muted-foreground" /> : <ChevronRight className="h-5 w-5 text-muted-foreground" />}
               </div>
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Calculator className="h-5 w-5 text-indigo-500" />
                  Bill Sundries
                </CardTitle>
                <CardDescription>Predefined additional charges or discounts</CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setAddSundryOpen(true); }} className="rounded-xl">
                <Plus className="h-4 w-4 mr-1" /> Add New
              </Button>
            </div>
          </CardHeader>
          {expandedSection === "sundries" && (
            <CardContent className="animate-in fade-in slide-in-from-top-1 duration-200">
              <div className="mb-4 relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search bill sundries..."
                  value={qSundries}
                  onChange={e => setQSundries(e.target.value)}
                  className="pl-9 rounded-xl border-border"
                />
              </div>
              <div className="grid gap-3">
                {loading ? (
                  <div className="col-span-2 py-8 text-center text-sm text-muted-foreground">Loading sundries...</div>
                ) : filteredSundries.length ? (
                  <SortableList
                    items={filteredSundries}
                    onReorder={handleReorderSundries}
                    getId={(s) => s.id}
                    className="sm:grid-cols-2"
                    renderItem={(s) => (
                      <div className="flex w-full items-center justify-between rounded-2xl border bg-muted/20 p-4 transition-all hover:bg-muted/40">
                        <div className="flex items-center gap-3">
                          <div className={cn(
                            "flex h-10 w-10 items-center justify-center rounded-xl",
                            s.type === "add" ? "bg-emerald-100 text-emerald-600 dark:bg-emerald-950/30 font-medium" : "bg-red-100 text-red-600 dark:bg-red-950/30 font-medium"
                          )}>
                            {s.type === "add" ? <Plus className="h-5 w-5" /> : <Calculator className="h-5 w-5" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 font-semibold text-foreground truncate">
                              {s.name}
                              {["Discount", "Shipping & Handling", "Packaging Charges", "Insurance", "Round Off", "VAT"].includes(s.name) && (
                                 <span className="bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400 text-[10px] px-1.5 py-0.5 rounded-md font-medium shrink-0">System</span>
                              )}
                            </div>
                            <div className="font-mono text-xs uppercase tracking-tight text-muted-foreground truncate">
                              {s.rate ? `${s.rate}%` : "Manual"} • {s.type} {s.account?.name ? `• ${s.account.name}` : ""}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => { setEditSundry(s); setAddSundryOpen(true); }}
                            disabled={busy}
                            className="h-8 w-8 text-indigo-600 hover:bg-indigo-50 hover:text-indigo-700 dark:hover:bg-indigo-950/30"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          {!["Discount", "Shipping & Handling", "Packaging Charges", "Insurance", "Round Off", "VAT"].includes(s.name) && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => onRemoveSundry(s.id)}
                              disabled={busy}
                              className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/30"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  />
                ) : (
                  <div className="col-span-2 py-8 text-center text-sm text-muted-foreground border-2 border-dashed rounded-2xl">
                    {qSundries ? `No sundries matching "${qSundries}"` : "No predefined sundries found."}
                  </div>
                )}
              </div>
            </CardContent>
          )}
        </Card>

        {/* Payment Methods Section */}
        <Card className={cn("glass-card overflow-hidden", expandedSection === "payment-methods" && "ring-2 ring-emerald-500/50")}>
          <CardHeader
            onClick={() => setExpandedSection(expandedSection === "payment-methods" ? null : "payment-methods")}
            className={cn("flex flex-row items-center justify-between cursor-pointer hover:bg-accent/10 transition-colors select-none", expandedSection === "payment-methods" ? "pb-2" : "pb-4")}
          >
            <div className="flex items-center gap-3">
               <div className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-accent transition-colors">
                 {expandedSection === "payment-methods" ? <ChevronDown className="h-5 w-5 text-muted-foreground" /> : <ChevronRight className="h-5 w-5 text-muted-foreground" />}
               </div>
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <CreditCard className="h-5 w-5 text-emerald-500" />
                  Payment Methods
                </CardTitle>
                <CardDescription>Manage available payment options</CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setEditPaymentMethod(undefined); setAddPaymentMethodOpen(true); }} className="rounded-xl">
                <Plus className="h-4 w-4 mr-1" /> Add New
              </Button>
            </div>
          </CardHeader>
          {expandedSection === "payment-methods" && (
            <CardContent className="animate-in fade-in slide-in-from-top-1 duration-200">
              <div className="mb-4 relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search payment methods..."
                  value={qPaymentMethods}
                  onChange={e => setQPaymentMethods(e.target.value)}
                  className="pl-9 rounded-xl border-border"
                />
              </div>
              <div className="grid gap-2">
                {loading ? (
                  <div className="py-8 text-center text-sm text-muted-foreground">Loading...</div>
                ) : filteredPaymentMethods.length ? (
                  <SortableList
                    items={filteredPaymentMethods}
                    onReorder={handleReorderPaymentMethods}
                    getId={(pm) => pm.id}
                    renderItem={(pm) => (
                      <div className="flex w-full items-center justify-between rounded-2xl border bg-muted/20 px-4 py-3 text-sm transition-all hover:bg-muted/40">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-foreground">{pm.name}</span>
                          {!pm.isActive && <span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-md">Inactive</span>}
                        </div>
                        <div className="flex items-center gap-1 text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={(e) => { e.stopPropagation(); setEditPaymentMethod(pm); setAddPaymentMethodOpen(true); }}
                            disabled={busy}
                            className="h-8 w-8 text-blue-600 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/30"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={(e) => { e.stopPropagation(); onRemovePaymentMethod(pm.id); }}
                            disabled={busy}
                            className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    )}
                  />
                ) : (
                  <div className="py-8 text-center text-sm text-muted-foreground border-2 border-dashed rounded-2xl">
                    No payment methods found.
                  </div>
                )}
              </div>
            </CardContent>
          )}
        </Card>

        <TradeTypesPanel
          types={Array.from(new Map([...saleTypes, ...purchaseTypes].map((type) => [type.id, type])).values())}
          loading={loading} busy={busy} expanded={expandedSection === "trade-types"}
          onToggle={() => setExpandedSection(expandedSection === "trade-types" ? null : "trade-types")}
          onAdd={() => { setEditTradeType(undefined); setAddTradeTypeOpen(true); }}
          onEdit={(type) => { setEditTradeType(type); setAddTradeTypeOpen(true); }}
          onRemove={(id) => setConfirmState({ id, name: [...saleTypes, ...purchaseTypes].find((type) => type.id === id)?.name || "", type: "trade-type", open: true })}
          onReorder={async (types) => { await reorderTradeTypes(types.map((type, sortOrder) => ({ id: type.id, sortOrder }))); await fetchData(); }}
        />

        {company?.onboardingCompleted && <FiscalSessionsPanel
          sessions={fiscalSessions}
          activeSessionId={activeFiscalSessionId}
          loading={loading}
          busy={busy}
          expanded={expandedSection === "sessions"}
          onToggle={() => setExpandedSection(expandedSection === "sessions" ? null : "sessions")}
          onAdd={() => setAddFiscalSessionOpen(true)}
          onCreateNext={(sessionId) => {
            const session = fiscalSessions.find((item) => item.id === sessionId);
            if (!session) return;
            const nextStartAdDate = new Date(`${session.endDate.slice(0, 10)}T12:00:00.000Z`);
            nextStartAdDate.setUTCDate(nextStartAdDate.getUTCDate() + 1);
            const startAd = nextStartAdDate.toISOString().slice(0, 10);
            const startDate = { ad: startAd, bs: adToBs(startAd) };
            const endDate = getFiscalYearEndDate(startDate.bs);
            setError(null);
            setNextFiscalYearTarget({ sessionId, startDate, endDate });
          }}
          onSwitch={handleSwitchFiscalSession}
          onToggleLock={handleToggleFiscalSessionLock}
        />}

        {/* Inventory Configuration Section */}
        <div className="hidden">
        <Card className={cn("glass-card overflow-hidden lg:col-span-2", expandedSection === "inventory" && "ring-2 ring-emerald-500/50")}>
          <CardHeader
            className="cursor-pointer hover:bg-muted/50 transition-colors select-none"
            onClick={() => setExpandedSection(expandedSection === "inventory" ? null : "inventory")}
          >
            <div className="flex items-center justify-between w-full">
              <div className="flex items-center gap-3">
                <div className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-emerald-100 dark:hover:bg-emerald-950/50 transition-colors">
                  {expandedSection === "inventory" ? <ChevronDown className="h-5 w-5 text-muted-foreground" /> : <ChevronRight className="h-5 w-5 text-muted-foreground" />}
                </div>
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-emerald-50 p-2 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">
                    <PackageCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <CardTitle className="text-lg font-bold">Inventory Configuration</CardTitle>
                    <CardDescription>Choose how this company maintains stock movements</CardDescription>
                  </div>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="rounded-xl"
                disabled={busy}
                onClick={(e) => { e.stopPropagation(); refreshInventoryConfiguration(); }}
              >
                Refresh
              </Button>
            </div>
          </CardHeader>

          {expandedSection === "inventory" && (
            <CardContent className="space-y-5 pt-0 animate-in fade-in slide-in-from-top-1">
              {!inventorySettings ? (
                <div className="py-12 text-center text-sm text-muted-foreground bg-muted/20 rounded-2xl border-2 border-dashed">
                  {loading ? "Loading inventory settings..." : "Inventory settings are currently unavailable."}
                </div>
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2">
                    <InventoryToggleRow label="Inventory Tracking" description="Maintain item stock quantities" checked={inventorySettings.inventoryTrackingEnabled} onChange={(v) => saveInventorySettings({ inventoryTrackingEnabled: v })} />
                    <InventoryToggleRow label="Allow Negative Stock" description="Permit outbound movements below available stock" checked={inventorySettings.allowNegativeStock} disabled={!inventorySettings.inventoryTrackingEnabled} onChange={(v) => saveInventorySettings({ allowNegativeStock: v })} />
                    <InventoryToggleRow label="Warehouses" description="Track stock by storage location" checked={inventorySettings.warehousesEnabled} disabled={!inventorySettings.inventoryTrackingEnabled} onChange={(v) => saveInventorySettings({ warehousesEnabled: v })} />
                    <InventoryToggleRow label="Bins" description="Track stock inside warehouse bins" checked={inventorySettings.binsEnabled} disabled={!inventorySettings.inventoryTrackingEnabled || !inventorySettings.warehousesEnabled} onChange={(v) => saveInventorySettings({ binsEnabled: v })} />
                    <InventoryToggleRow label="Batch Tracking" description="Allow batch numbers on stock movements" checked={inventorySettings.batchTrackingEnabled} disabled={!inventorySettings.inventoryTrackingEnabled} onChange={(v) => saveInventorySettings({ batchTrackingEnabled: v })} />
                    <InventoryToggleRow label="Lot Tracking" description="Allow lot numbers on stock movements" checked={inventorySettings.lotTrackingEnabled} disabled={!inventorySettings.inventoryTrackingEnabled} onChange={(v) => saveInventorySettings({ lotTrackingEnabled: v })} />
                    <InventoryToggleRow label="Expiry Tracking" description="Store expiry dates and expiry alerts" checked={inventorySettings.expiryTrackingEnabled} disabled={!inventorySettings.inventoryTrackingEnabled} onChange={(v) => saveInventorySettings({ expiryTrackingEnabled: v })} />
                    <InventoryToggleRow label="Serial Numbers" description="Track unique serial numbers per unit" checked={inventorySettings.serialTrackingEnabled} disabled={!inventorySettings.inventoryTrackingEnabled} onChange={(v) => saveInventorySettings({ serialTrackingEnabled: v })} />
                    <InventoryToggleRow label="Kits & Assemblies" description="Enable BOM and kit assembly flows" checked={inventorySettings.kitsEnabled} disabled={!inventorySettings.inventoryTrackingEnabled} onChange={(v) => saveInventorySettings({ kitsEnabled: v })} />
                    <InventoryToggleRow label="Goods Receipt Workflow" description="Receive purchase orders through a GRN register before purchase invoicing" checked={inventorySettings.goodsReceiptWorkflowEnabled} disabled={!inventorySettings.inventoryTrackingEnabled} onChange={(v) => saveInventorySettings({ goodsReceiptWorkflowEnabled: v })} />
                    <InventoryToggleRow label="Delivery / Dispatch Workflow" description="Issue stock against sales orders through a dispatch register" checked={inventorySettings.dispatchWorkflowEnabled} disabled={!inventorySettings.inventoryTrackingEnabled} onChange={(v) => saveInventorySettings({ dispatchWorkflowEnabled: v })} />
                    <InventoryToggleRow label="Approve Stock Adjustments" description="Require approval before manual stock adjustments post to ledger" checked={inventorySettings.adjustmentApprovalRequired} disabled={!inventorySettings.inventoryTrackingEnabled} onChange={(v) => saveInventorySettings({ adjustmentApprovalRequired: v })} />
                    <InventoryToggleRow label="Approve Stock Transfers" description="Require approval before warehouse/bin transfers post" checked={inventorySettings.transferApprovalRequired} disabled={!inventorySettings.inventoryTrackingEnabled || !inventorySettings.warehousesEnabled} onChange={(v) => saveInventorySettings({ transferApprovalRequired: v })} />
                    <InventoryToggleRow label="Approve Negative Stock Overrides" description="Require approval when a movement needs negative stock override" checked={inventorySettings.negativeStockApprovalRequired} disabled={!inventorySettings.inventoryTrackingEnabled} onChange={(v) => saveInventorySettings({ negativeStockApprovalRequired: v })} />
                    <InventoryToggleRow label="Approve Reversals" description="Require approval before reversing approved stock movements" checked={inventorySettings.reversalApprovalRequired} disabled={!inventorySettings.inventoryTrackingEnabled} onChange={(v) => saveInventorySettings({ reversalApprovalRequired: v })} />
                    <InventoryToggleRow label="Require Warehouse" description="Require warehouse on stock movements" checked={inventorySettings.requireWarehouseOnMovements} disabled={!inventorySettings.inventoryTrackingEnabled || !inventorySettings.warehousesEnabled} onChange={(v) => saveInventorySettings({ requireWarehouseOnMovements: v })} />
                  </div>

                  <div className="mt-5 grid gap-4 md:grid-cols-2 pt-4 border-t">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground ml-1">Default Warehouse</label>
                      <select
                        value={inventorySettings.defaultWarehouseId ?? ""}
                        disabled={!inventorySettings.warehousesEnabled}
                        onChange={(event) => saveInventorySettings({ defaultWarehouseId: event.target.value || null })}
                        className="h-10 w-full rounded-xl border bg-background px-3 text-sm focus:ring-2 focus:ring-emerald-500/20 transition-all"
                      >
                        <option value="">No default warehouse</option>
                        {warehouses.map((warehouse) => (
                          <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground ml-1">Costing Method</label>
                      <select
                        value={inventorySettings.costingMethod}
                        onChange={(event) => saveInventorySettings({ costingMethod: event.target.value as InventorySettings["costingMethod"] })}
                        className="h-10 w-full rounded-xl border bg-background px-3 text-sm focus:ring-2 focus:ring-emerald-500/20 transition-all"
                      >
                        <option value="moving_average">Moving average</option>
                        <option value="fifo">FIFO</option>
                      </select>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          )}
        </Card>
        </div>

      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Voucher Numbering Section */}
        <Card ref={numberingRef} className="glass-card overflow-hidden lg:col-span-2 scroll-mt-6">
          <CardHeader onClick={() => setExpandedSection(expandedSection === "numbering" ? null : "numbering")} className="cursor-pointer hover:bg-accent/10 transition-colors select-none border-b border-border/10">
            <div className="flex items-center gap-4">
              {expandedSection === "numbering" ? (
                <ChevronDown className="h-5 w-5 text-muted-foreground animate-in fade-in" />
              ) : (
                <ChevronRight className="h-5 w-5 text-muted-foreground animate-in fade-in" />
              )}
              <div className="flex items-center gap-2">
                <Hash className="h-5 w-5 text-indigo-500" />
                <div>
                  <CardTitle className="text-lg">Voucher Numbering</CardTitle>
                  <CardDescription>Setup prefixes and sequences for all document series</CardDescription>
                </div>
              </div>
            </div>
          </CardHeader>
          {expandedSection === "numbering" && (
            <CardContent className="space-y-6 animate-in fade-in slide-in-from-top-1 pt-6">
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 text-xs text-indigo-800 dark:border-indigo-900/50 dark:bg-indigo-950/20 flex items-start gap-3">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Important:</strong> Numbering settings should be finalized before issuing the first voucher. You can change the prefix and suffix freely until the first invoice or voucher is issued in each series.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-x-8 gap-y-8">
                {/* Sales Invoice */}
                <NumberingRow
                  label="Sales Invoice"
                  locked={companyForm.numberingLocks?.invoice === true}
                  prefix={companyForm.invoicePrefix}
                  seq={companyForm.nextInvoiceNumber}
                  suffix={companyForm.invoiceSuffix}
                  onPrefixChange={v => setCompanyForm({...companyForm, invoicePrefix: v.toUpperCase()})}
                  onSeqChange={v => setCompanyForm({...companyForm, nextInvoiceNumber: v})}
                  onSuffixChange={v => setCompanyForm({...companyForm, invoiceSuffix: v})}
                  onSave={() => saveCompanySettings({ invoicePrefix: companyForm.invoicePrefix, nextInvoiceNumber: companyForm.nextInvoiceNumber, invoiceSuffix: companyForm.invoiceSuffix })}
                />

                {/* Purchase Invoice */}
                <NumberingRow
                  label="Purchase Invoice"
                  locked={companyForm.numberingLocks?.purchase === true}
                  prefix={companyForm.purchasePrefix}
                  seq={companyForm.nextPurchaseNumber}
                  suffix={companyForm.purchaseSuffix}
                  onPrefixChange={v => setCompanyForm({...companyForm, purchasePrefix: v.toUpperCase()})}
                  onSeqChange={v => setCompanyForm({...companyForm, nextPurchaseNumber: v})}
                  onSuffixChange={v => setCompanyForm({...companyForm, purchaseSuffix: v})}
                  onSave={() => saveCompanySettings({ purchasePrefix: companyForm.purchasePrefix, nextPurchaseNumber: companyForm.nextPurchaseNumber, purchaseSuffix: companyForm.purchaseSuffix })}
                />

                {/* Sales Return */}
                <NumberingRow
                  label="Sales Return"
                  locked={companyForm.numberingLocks?.salesReturn === true}
                  prefix={companyForm.salesReturnPrefix}
                  seq={companyForm.nextSalesReturnNumber}
                  suffix={companyForm.salesReturnSuffix}
                  onPrefixChange={v => setCompanyForm({...companyForm, salesReturnPrefix: v.toUpperCase()})}
                  onSeqChange={v => setCompanyForm({...companyForm, nextSalesReturnNumber: v})}
                  onSuffixChange={v => setCompanyForm({...companyForm, salesReturnSuffix: v})}
                  onSave={() => saveCompanySettings({ salesReturnPrefix: companyForm.salesReturnPrefix, nextSalesReturnNumber: companyForm.nextSalesReturnNumber, salesReturnSuffix: companyForm.salesReturnSuffix })}
                />

                {/* Purchase Return */}
                <NumberingRow
                  label="Purchase Return"
                  locked={companyForm.numberingLocks?.purchaseReturn === true}
                  prefix={companyForm.purchaseReturnPrefix}
                  seq={companyForm.nextPurchaseReturnNumber}
                  suffix={companyForm.purchaseReturnSuffix}
                  onPrefixChange={v => setCompanyForm({...companyForm, purchaseReturnPrefix: v.toUpperCase()})}
                  onSeqChange={v => setCompanyForm({...companyForm, nextPurchaseReturnNumber: v})}
                  onSuffixChange={v => setCompanyForm({...companyForm, purchaseReturnSuffix: v})}
                  onSave={() => saveCompanySettings({ purchaseReturnPrefix: companyForm.purchaseReturnPrefix, nextPurchaseReturnNumber: companyForm.nextPurchaseReturnNumber, purchaseReturnSuffix: companyForm.purchaseReturnSuffix })}
                />

                {/* Receipt Voucher */}
                <NumberingRow
                  label="Receipt Voucher"
                  locked={companyForm.numberingLocks?.receipt === true}
                  prefix={companyForm.receiptPrefix}
                  seq={companyForm.nextReceiptNumber}
                  suffix={companyForm.receiptSuffix}
                  onPrefixChange={v => setCompanyForm({...companyForm, receiptPrefix: v.toUpperCase()})}
                  onSeqChange={v => setCompanyForm({...companyForm, nextReceiptNumber: v})}
                  onSuffixChange={v => setCompanyForm({...companyForm, receiptSuffix: v})}
                  onSave={() => saveCompanySettings({ receiptPrefix: companyForm.receiptPrefix, nextReceiptNumber: companyForm.nextReceiptNumber, receiptSuffix: companyForm.receiptSuffix })}
                />

                {/* Payment Voucher */}
                <NumberingRow
                  label="Payment Voucher"
                  locked={companyForm.numberingLocks?.payment === true}
                  prefix={companyForm.paymentPrefix}
                  seq={companyForm.nextPaymentNumber}
                  suffix={companyForm.paymentSuffix}
                  onPrefixChange={v => setCompanyForm({...companyForm, paymentPrefix: v.toUpperCase()})}
                  onSeqChange={v => setCompanyForm({...companyForm, nextPaymentNumber: v})}
                  onSuffixChange={v => setCompanyForm({...companyForm, paymentSuffix: v})}
                  onSave={() => saveCompanySettings({ paymentPrefix: companyForm.paymentPrefix, nextPaymentNumber: companyForm.nextPaymentNumber, paymentSuffix: companyForm.paymentSuffix })}
                />

                {/* Journal Voucher */}
                <NumberingRow
                  label="Journal Voucher"
                  locked={companyForm.numberingLocks?.journal === true}
                  prefix={companyForm.journalPrefix}
                  seq={companyForm.nextJournalNumber}
                  suffix={companyForm.journalSuffix}
                  onPrefixChange={v => setCompanyForm({...companyForm, journalPrefix: v.toUpperCase()})}
                  onSeqChange={v => setCompanyForm({...companyForm, nextJournalNumber: v})}
                  onSuffixChange={v => setCompanyForm({...companyForm, journalSuffix: v})}
                  onSave={() => saveCompanySettings({ journalPrefix: companyForm.journalPrefix, nextJournalNumber: companyForm.nextJournalNumber, journalSuffix: companyForm.journalSuffix })}
                />

                <NumberingRow
                  label="Reversal Voucher"
                  locked={companyForm.numberingLocks?.reversal === true}
                  prefix={companyForm.reversalPrefix}
                  seq={companyForm.nextReversalNumber}
                  suffix={companyForm.reversalSuffix}
                  onPrefixChange={v => setCompanyForm({...companyForm, reversalPrefix: v.toUpperCase()})}
                  onSeqChange={v => setCompanyForm({...companyForm, nextReversalNumber: v})}
                  onSuffixChange={v => setCompanyForm({...companyForm, reversalSuffix: v})}
                  onSave={() => saveCompanySettings({ reversalPrefix: companyForm.reversalPrefix, nextReversalNumber: companyForm.nextReversalNumber, reversalSuffix: companyForm.reversalSuffix })}
                />

                <NumberingRow
                  label="Contra Voucher"
                  locked={companyForm.numberingLocks?.contra === true}
                  prefix={companyForm.contraPrefix}
                  seq={companyForm.nextContraNumber}
                  suffix={companyForm.contraSuffix}
                  onPrefixChange={v => setCompanyForm({...companyForm, contraPrefix: v.toUpperCase()})}
                  onSeqChange={v => setCompanyForm({...companyForm, nextContraNumber: v})}
                  onSuffixChange={v => setCompanyForm({...companyForm, contraSuffix: v})}
                  onSave={() => saveCompanySettings({ contraPrefix: companyForm.contraPrefix, nextContraNumber: companyForm.nextContraNumber, contraSuffix: companyForm.contraSuffix })}
                />

                {/* Quotation */}
                <NumberingRow
                  label="Quotation"
                  locked={companyForm.numberingLocks?.quotation === true}
                  prefix={companyForm.quotationPrefix}
                  seq={companyForm.nextQuotationNumber}
                  suffix={companyForm.quotationSuffix}
                  onPrefixChange={v => setCompanyForm({...companyForm, quotationPrefix: v.toUpperCase()})}
                  onSeqChange={v => setCompanyForm({...companyForm, nextQuotationNumber: v})}
                  onSuffixChange={v => setCompanyForm({...companyForm, quotationSuffix: v})}
                  onSave={() => saveCompanySettings({ quotationPrefix: companyForm.quotationPrefix, nextQuotationNumber: companyForm.nextQuotationNumber, quotationSuffix: companyForm.quotationSuffix })}
                />

                {/* Sales Order */}
                <NumberingRow
                  label="Sales Order"
                  locked={companyForm.numberingLocks?.order === true}
                  prefix={companyForm.orderPrefix}
                  seq={companyForm.nextOrderNumber}
                  suffix={companyForm.orderSuffix}
                  onPrefixChange={v => setCompanyForm({...companyForm, orderPrefix: v.toUpperCase()})}
                  onSeqChange={v => setCompanyForm({...companyForm, nextOrderNumber: v})}
                  onSuffixChange={v => setCompanyForm({...companyForm, orderSuffix: v})}
                  onSave={() => saveCompanySettings({ orderPrefix: companyForm.orderPrefix, nextOrderNumber: companyForm.nextOrderNumber, orderSuffix: companyForm.orderSuffix })}
                />

                {/* Purchase Order */}
                <NumberingRow
                  label="Purchase Order"
                  locked={companyForm.numberingLocks?.purchaseOrder === true}
                  prefix={companyForm.purchaseOrderPrefix}
                  seq={companyForm.nextPurchaseOrderNumber}
                  suffix={companyForm.purchaseOrderSuffix}
                  onPrefixChange={v => setCompanyForm({...companyForm, purchaseOrderPrefix: v.toUpperCase()})}
                  onSeqChange={v => setCompanyForm({...companyForm, nextPurchaseOrderNumber: v})}
                  onSuffixChange={v => setCompanyForm({...companyForm, purchaseOrderSuffix: v})}
                  onSave={() => saveCompanySettings({ purchaseOrderPrefix: companyForm.purchaseOrderPrefix, nextPurchaseOrderNumber: companyForm.nextPurchaseOrderNumber, purchaseOrderSuffix: companyForm.purchaseOrderSuffix })}
                />
              </div>

              <div className="flex justify-end pt-4 border-t border-border/10">
                <Button
                  type="button"
                  onClick={() => handleSaveAllNumbering()}
                  disabled={savingNumbering}
                  className={cn(
                    "gap-2 transition-all px-6 py-2 shadow-md font-medium",
                    savedSuccessNumbering
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "bg-indigo-600 hover:bg-indigo-700 text-white"
                  )}
                >
                  {savingNumbering ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Saving Settings...</span>
                    </>
                  ) : savedSuccessNumbering ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>Settings Saved Successfully!</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      <span>Save All Numbering Settings</span>
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          )}
        </Card>

        <div className="space-y-6">
          {/* Global Credit Management */}
          <Card className="glass-card overflow-hidden">
            <CardHeader onClick={() => setExpandedSection(expandedSection === "credit" ? null : "credit")} className="cursor-pointer hover:bg-accent/10 transition-colors select-none">
              <CardTitle className="text-lg flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-emerald-500" />
                Credit Management
              </CardTitle>
              <CardDescription>Global business credit safety</CardDescription>
            </CardHeader>
            {expandedSection === "credit" && (
              <CardContent className="space-y-4 animate-in fade-in slide-in-from-top-1">
                <div className="space-y-3">
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase text-muted-foreground">Default Credit Limit (Rs.)</label>
                    <div className="relative">
                      <CreditCard className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        type="number"
                        value={companyForm.creditLimitAmount || 0}
                        onChange={e => setCompanyForm({...companyForm, creditLimitAmount: parseFloat(e.target.value)})}
                        onBlur={() => saveCompanySettings({ creditLimitAmount: companyForm.creditLimitAmount })}
                        className="pl-9 h-11 rounded-xl font-bold text-emerald-600"
                        placeholder="0.00"
                      />
                    </div>
                    <p className="text-[10px] text-muted-foreground">This is the default limit for new customers unless overridden individually.</p>
                  </div>

                </div>
              </CardContent>
            )}
          </Card>
        </div>
      </div>

      <AddFiscalSessionDialog
        open={addFiscalSessionOpen}
        onClose={() => setAddFiscalSessionOpen(false)}
        onSuccess={() => { void fetchData(); }}
      />

      <CreateNextFiscalYearDialog
        open={Boolean(nextFiscalYearTarget)}
        sessionId={nextFiscalYearTarget?.sessionId}
        startDate={nextFiscalYearTarget?.startDate}
        endDate={nextFiscalYearTarget?.endDate}
        onClose={() => setNextFiscalYearTarget(null)}
        onSubmit={async (input) => {
          if (!nextFiscalYearTarget) return;
          await createNextFiscalSession(nextFiscalYearTarget.sessionId, input);
          await fetchData();
        }}
      />

      <FiscalSessionLockDialog
        open={Boolean(fiscalSessionLockTarget)}
        sessionName={fiscalSessionLockTarget?.name ?? ""}
        lock={fiscalSessionLockTarget?.lock ?? false}
        onClose={() => setFiscalSessionLockTarget(null)}
        onSubmit={confirmFiscalSessionLock}
      />

      <AddUnitDialog
        open={addUnitOpen}
        onClose={() => { setAddUnitOpen(false); setEditUnit(undefined); }}
        onSuccess={() => fetchData()}
        unit={editUnit}
      />
      <AddItemGroupDialog
        open={addGroupOpen}
        onClose={() => { setAddGroupOpen(false); setEditGroup(undefined); }}
        onSuccess={() => fetchData()}
        group={editGroup}
      />
      <AddBillSundryDialog
        open={addSundryOpen}
        onClose={() => { setAddSundryOpen(false); setEditSundry(undefined); }}
        onSuccess={() => fetchData()}
        sundry={editSundry}
      />

      <AddPaymentMethodDialog
        open={addPaymentMethodOpen}
        onClose={() => { setAddPaymentMethodOpen(false); setEditPaymentMethod(undefined); }}
        onSuccess={() => { fetchData(); setEditPaymentMethod(undefined); }}
        initialData={editPaymentMethod}
      />

      <AddTradeTypeDialog open={addTradeTypeOpen} onClose={() => { setAddTradeTypeOpen(false); setEditTradeType(undefined); }} onSuccess={() => { fetchData(); setEditTradeType(undefined); }} initialData={editTradeType} />

      <ConfirmDialog
        open={confirmState.open}
        title={`Delete ${confirmState.type.split("-").map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(" ")}`}
        description={`Are you sure you want to delete '${confirmState.name}'? This action cannot be undone.`}
        variant="danger"
        confirmText="Delete"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmState(prev => ({ ...prev, open: false }))}
        loading={busy}
      />

      <ConfirmDialog
        open={alertState.open}
        title={alertState.title}
        description={alertState.message}
        variant="danger"
        confirmText="OK"
        onConfirm={() => setAlertState(prev => ({ ...prev, open: false }))}
      />
    </div>
  );
}
