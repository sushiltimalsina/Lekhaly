"use client";

import { CompanyAccountingSettings } from "@lekhaly/ui";
import * as React from "react";
import PageHeader from "@/components/app/page-header";
import { Button, Input, NEPAL_ADDRESS_DATA } from "@lekhaly/ui";
import { listUnits, type UnitRecord, deleteUnit, reorderUnits } from "@/lib/api/units";
import { listItemGroups, type ItemGroupRecord, deleteItemGroup, reorderItemGroups } from "@/lib/api/item-groups";
import { listBillSundries, type BillSundryRecord, deleteBillSundry, reorderBillSundries } from "@/lib/api/bill-sundries";
import { listPaymentMethods, deletePaymentMethod, reorderPaymentMethods } from "@/lib/api/payment-methods";
import { listSaleTypes, deleteSaleType, reorderSaleTypes } from "@/lib/api/sale-types";
import { listPurchaseTypes, deletePurchaseType, reorderPurchaseTypes } from "@/lib/api/purchase-types";
import { deleteTradeType, reorderTradeTypes, type TradeTypeRecord } from "@/lib/api/trade-types";
import { AlertCircle, ArrowRight, Building2, CalendarDays, ChevronDown, ChevronRight, Printer, ArrowUpRight, Save, Settings2, ShieldCheck, FileBadge, MapPin, Contact, Globe2, Mail } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import DualDateInput from "@/components/app/dual-date-input";
import { adToBs, bsToAd } from "@/lib/dates/convert";

import AddUnitDialog from "@/components/app/add-unit-dialog";
import AddGroupDialog from "@/components/app/add-group-dialog";
import AddBillSundryDialog from "@/components/app/add-bill-sundry-dialog";
import AddPaymentMethodDialog from "@/components/app/add-payment-method-dialog";
import AddTradeTypeDialog from "@/components/app/add-trade-type-dialog";
import ConfirmDialog from "@/components/app/confirm-dialog";
import AddFiscalSessionDialog from "./components/AddFiscalSessionDialog";
import CreateNextFiscalYearDialog from "./components/CreateNextFiscalYearDialog";
import FiscalSessionLockDialog from "./components/FiscalSessionLockDialog";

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
import { formatVoucherNumber, getActiveFiscalSession, listFiscalSessions, switchFiscalSession, lockFiscalSession, createNextFiscalSession, updateFiscalSessionNumbering, type FiscalSessionRecord } from "@/lib/api/fiscal-sessions";
import { getInventorySettings, updateInventorySettings, type InventorySettings } from "@/lib/api/inventory";
import { listWarehouses, type Warehouse } from "@/lib/api/warehouses";
import { PhoneInput } from "react-international-phone";

// Refactored Components
import { UnitsPanel } from "./components/UnitsPanel";
import { GroupsPanel } from "./components/GroupsPanel";
import { SundriesPanel } from "./components/SundriesPanel";
import { PaymentMethodsPanel } from "./components/PaymentMethodsPanel";
import { TradeTypesPanel } from "./components/TradeTypesPanel";
import { RegionalPreferences } from "./components/RegionalPreferences";
import { VoucherNumbering } from "./components/VoucherNumbering";
import { CreditManagementPanel } from "./components/SecurityCreditPanels";
import { FiscalSessionsPanel } from "./components/FiscalSessionsPanel";
import { InventoryConfigurationPanel } from "./components/InventoryConfigurationPanel";
import { TaxConfigurationPanel } from "./components/TaxConfigurationPanel";

function getFiscalYearEndDate(startBs: string) {
  if (!startBs) return { ad: "", bs: "" };
  const [year, month, day] = startBs.split("-").map(Number);
  let nextYearStartAd = "";

  for (let candidateDay = day; candidateDay > 0; candidateDay -= 1) {
    const candidateBs = `${year + 1}-${String(month).padStart(2, "0")}-${String(candidateDay).padStart(2, "0")}`;
    try {
      const candidateAd = bsToAd(candidateBs);
      if (adToBs(candidateAd) === candidateBs) {
        nextYearStartAd = candidateAd;
        break;
      }
    } catch {
      continue;
    }
  }

  if (!nextYearStartAd) return { ad: "", bs: "" };
  const endAdDate = new Date(`${nextYearStartAd}T12:00:00.000Z`);
  endAdDate.setUTCDate(endAdDate.getUTCDate() - 1);
  const ad = endAdDate.toISOString().slice(0, 10);
  return { ad, bs: adToBs(ad) };
}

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

function RegistrationEditorWeb({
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

  const handleError = (error: any) => {
    setError(error?.status === 409
      ? "A registration with this type and number already exists."
      : error?.status === 404
        ? "The registration is missing or inaccessible."
        : error?.status === 403
          ? "Changing registrations requires masters.write permission."
          : error?.status === 400
            ? error.message
            : error?.message ?? "Could not update company registration.");
  };

  const save = async () => {
    if (!draft.number?.trim()) {
      setError("Registration number is required.");
      return;
    }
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
    } catch (error: any) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (typeof window !== "undefined" && !window.confirm(`Remove registration ${registration.number}?`)) return;
    setBusy(true);
    try {
      await deleteCompanyRegistration(registration.id);
      await onDeleted();
      setError("");
    } catch (error: any) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-3 border-t p-3 sm:grid-cols-2">
      {draft.type === "other_registration" && <label className="space-y-1 text-xs font-medium">Registration name<Input placeholder="e.g., Professional Council License" value={draft.name ?? ""} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} /></label>}
      <label className="space-y-1 text-xs font-medium">Registration Number<Input value={draft.number} onChange={(event) => setDraft((current) => ({ ...current, number: event.target.value }))} /></label>
      <label className="space-y-1 text-xs font-medium">Issuing Authority<Input value={draft.issuingAuthority ?? ""} onChange={(event) => setDraft((current) => ({ ...current, issuingAuthority: event.target.value }))} /></label>
      <DualDateInput label="Issue Date" value={{ ad: draft.issuedAt?.slice(0, 10) ?? "", bs: "" }} onChange={(value) => setDraft((current) => ({ ...current, issuedAt: value.ad || null }))} />
      {registrationTypeHasExpiry(draft.type) && <div className="space-y-1"><DualDateInput label="Expiry / Renewal Date (optional)" value={{ ad: draft.expiresAt?.slice(0, 10) ?? "", bs: "" }} onChange={(value) => setDraft((current) => ({ ...current, expiresAt: value.ad || null }))} /><p className="text-xs text-muted-foreground">Enter this only when the certificate or your issuing authority specifies a date.</p></div>}
      <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" size="sm" onClick={() => void remove()} disabled={busy}>Remove</Button><Button type="button" size="sm" onClick={() => void save()} disabled={busy}>{busy ? "Saving..." : "Save"}</Button></div>
    </div>
  );
}

export default function ConfigurationPage() {
  return (
    <React.Suspense fallback={null}>
      <ConfigurationContent />
    </React.Suspense>
  );
}

function ConfigurationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const focus = searchParams.get("focus");
  const onboarding = searchParams.get("onboarding") === "true";

  const unitsRef = React.useRef<HTMLDivElement | null>(null);
  const groupsRef = React.useRef<HTMLDivElement | null>(null);
  const sundriesRef = React.useRef<HTMLDivElement | null>(null);

  const [units, setUnits] = React.useState<UnitRecord[]>([]);
  const [groups, setGroups] = React.useState<ItemGroupRecord[]>([]);
  const [sundries, setSundries] = React.useState<BillSundryRecord[]>([]);
  const [paymentMethods, setPaymentMethods] = React.useState<any[]>([]);
  const [saleTypes, setSaleTypes] = React.useState<any[]>([]);
  const [purchaseTypes, setPurchaseTypes] = React.useState<any[]>([]);
  const [sessions, setSessions] = React.useState<FiscalSessionRecord[]>([]);
  const [fiscalSessionLockTarget, setFiscalSessionLockTarget] = React.useState<{ id: string; name: string; lock: boolean } | null>(null);
  const [activeFiscalSessionId, setActiveFiscalSessionId] = React.useState<string | undefined>();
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
  const [addSessionOpen, setAddSessionOpen] = React.useState(false);
  const [nextFiscalYearTarget, setNextFiscalYearTarget] = React.useState<{
    sessionId: string;
    startDate: { ad: string; bs: string };
    endDate: { ad: string; bs: string };
  } | null>(null);

  const [editUnit, setEditUnit] = React.useState<UnitRecord | undefined>();
  const [editGroup, setEditGroup] = React.useState<ItemGroupRecord | undefined>();
  const [editSundry, setEditSundry] = React.useState<BillSundryRecord | undefined>();
  const [editPaymentMethod, setEditPaymentMethod] = React.useState<any | undefined>();
  const [editTradeType, setEditTradeType] = React.useState<TradeTypeRecord | undefined>();

  const [expandedSection, setExpandedSection] = React.useState<string | null>(null);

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
  const [fiscalYearStartDate, setFiscalYearStartDate] = React.useState({ ad: "", bs: "" });
  const [fiscalYearEndDate, setFiscalYearEndDate] = React.useState({ ad: "", bs: "" });
  const [companyExpanded, setCompanyExpanded] = React.useState(onboarding);
  const [companyTab, setCompanyTab] = React.useState<"company" | "taxation" | "registrations" | "address" | "contact" | "preferences">("company");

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
      const [uRes, gRes, sRes, pmRes, stRes, ptRes, cRes, sessRes, activeFiscalSession, invRes, whRes] = await Promise.all([
        listUnits({ take: 100 }),
        listItemGroups({ take: 100 }),
        listBillSundries({ take: 100 }),
        listPaymentMethods({ take: 100 }),
        listSaleTypes({ take: 100 }),
        listPurchaseTypes({ take: 100 }),
        getCompany(),
        listFiscalSessions(),
        getActiveFiscalSession(),
        getInventorySettings(),
        listWarehouses({ isActive: true })
      ]);
      setUnits(normalizeList<UnitRecord>(uRes));
      setGroups(normalizeList<ItemGroupRecord>(gRes));
      setSundries(normalizeList<BillSundryRecord>(sRes).map(s => ({
         ...s,
         id: s.id || (s as any)._id
      })));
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
      setActiveFiscalSessionId(activeFiscalSession?.id);
      const startAd = activeFiscalSession?.startDate.slice(0, 10) ?? "";
      const endAd = activeFiscalSession?.endDate.slice(0, 10) ?? "";
      setFiscalYearStartDate({ ad: startAd, bs: startAd ? adToBs(startAd) : "" });
      setFiscalYearEndDate({ ad: endAd, bs: endAd ? adToBs(endAd) : "" });
      setCompanyExpanded(onboarding || !cRes?.onboardingCompleted);
      setSessions(normalizeList<FiscalSessionRecord>(sessRes));
      setInventorySettings(invRes);
      setWarehouses(normalizeList<Warehouse>(whRes));
    } catch (e: any) {
      setError(e?.message ?? "Failed to load configuration data.");
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    fetchData();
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
    }
  }, [focus, loading]);

  const saveCompanySettings = async (updates: any) => {
    setBusy(true);
    setError(null);
    try {
      const numberingKeys = new Set([
        "invoicePrefix", "nextInvoiceNumber", "invoiceSuffix", "purchasePrefix", "nextPurchaseNumber", "purchaseSuffix",
        "salesReturnPrefix", "nextSalesReturnNumber", "salesReturnSuffix", "purchaseReturnPrefix", "nextPurchaseReturnNumber", "purchaseReturnSuffix",
        "receiptPrefix", "nextReceiptNumber", "receiptSuffix", "paymentPrefix", "nextPaymentNumber", "paymentSuffix",
        "journalPrefix", "nextJournalNumber", "journalSuffix", "contraPrefix", "nextContraNumber", "contraSuffix",
        "reversalPrefix", "nextReversalNumber", "reversalSuffix", "quotationPrefix", "nextQuotationNumber", "quotationSuffix",
        "orderPrefix", "nextOrderNumber", "orderSuffix", "purchaseOrderPrefix", "nextPurchaseOrderNumber", "purchaseOrderSuffix",
      ]);
      const isNumberingUpdate = Object.keys(updates).length > 0 && Object.keys(updates).every((key) => numberingKeys.has(key));
      const res = isNumberingUpdate && activeFiscalSessionId
        ? await updateFiscalSessionNumbering(activeFiscalSessionId, updates)
        : await updateCompany(updates);
      setCompany((current: any) => ({ ...current, ...res }));
      // Keep locally edited fields if an older API response omits an optional
      // registration property, so saving never makes the controls disappear.
      setCompanyForm((current: any) => ({ ...current, ...res }));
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
        panRegistrationDate: apiDateTime(companyForm.panRegistrationDate),
        vatEffectiveDate: apiDateTime(companyForm.vatEffectiveDate),
        taxOfficeName: companyForm.taxOfficeName || null,
        taxOfficeCode: companyForm.taxOfficeCode || null,
        taxApplicationReference: companyForm.taxApplicationReference || null,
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
      router.replace("/dashboard");
    } catch (e: any) {
      setError(e?.message ?? "Failed to complete company setup.");
    } finally {
      setBusy(false);
    }
  };

  const saveInventorySettings = async (updates: Partial<InventorySettings>) => {
    if (!inventorySettings) return;
    setBusy(true);
    setError(null);
    try {
      const payload: Partial<InventorySettings> = { ...inventorySettings, ...updates };
      if (updates.inventoryTrackingEnabled === false) {
        payload.warehousesEnabled = false;
        payload.binsEnabled = false;
        payload.batchTrackingEnabled = false;
        payload.lotTrackingEnabled = false;
        payload.expiryTrackingEnabled = false;
        payload.serialTrackingEnabled = false;
        payload.kitsEnabled = false;
        payload.allowNegativeStock = false;
        payload.requireWarehouseOnMovements = false;
        payload.defaultWarehouseId = null;
      }
      if (updates.warehousesEnabled === false) {
        payload.binsEnabled = false;
        payload.requireWarehouseOnMovements = false;
        payload.defaultWarehouseId = null;
      }
      if (updates.binsEnabled === false) {
        payload.binsEnabled = false;
      }
      const res = await updateInventorySettings(payload);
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

  const handleReorderTradeTypes = async (newItems: TradeTypeRecord[]) => {
    try { await reorderTradeTypes(newItems.map((type, index) => ({ id: type.id, sortOrder: index }))); await fetchData(); }
    catch (e: any) { setError(e.message); await fetchData(); }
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
         message: `${readableType} '${name}' cannot be deleted because it is currently used.`,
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
      <div className="order-[-40]">{!onboarding && <TaxConfigurationPanel taxRegistrationStatus={companyForm.taxRegistrationStatus} initialTdsEnabled={company?.tdsEnabled === true} initialPayableAccountId={company?.tdsPayableAccountId} initialReceivableAccountId={company?.tdsReceivableAccountId} initialOpeningBalanceAdjustmentAccountId={company?.openingBalanceAdjustmentAccountId} initialIncomeTaxMethod={company?.incomeTaxMethod ?? null} initialIncomeTaxCustomRate={company?.incomeTaxCustomRate ?? null} />}</div>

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


      <button type="button" onClick={() => router.push("/print-studio")} className="order-[-10] glass-card flex w-full items-center justify-between gap-4 rounded-xl p-4 text-left transition hover:border-primary/40 hover:bg-muted/20 sm:p-5">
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
        {!company?.onboardingCompleted && (
          <Button type="button" onClick={completeOnboarding} disabled={busy || loading || !companyAddressComplete}>
            {busy ? "Saving..." : "Complete company setup"}
          </Button>
        )}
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
            <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${company?.onboardingCompleted ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/10 text-amber-700 dark:text-amber-300"}`}>
              <span className={`h-2 w-2 rounded-full ${company?.onboardingCompleted ? "bg-emerald-500" : "bg-amber-500"}`} />{company?.onboardingCompleted ? "Active" : "Setup in progress"}
            </span>
          </div>

          <nav aria-label="Company configuration sections" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {([
              ["company", "Company", Building2], ["taxation", "Taxation", ShieldCheck], ["registrations", "Registrations", FileBadge],
              ["address", "Address", MapPin], ["contact", "Contact", Contact], ["preferences", "Preferences", Globe2],
            ] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" aria-current={companyTab === id ? "page" : undefined} onClick={() => setCompanyTab(id)}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-medium transition ${companyTab === id ? "border-primary/40 bg-primary/10 text-primary shadow-sm" : "border-border/70 bg-card text-muted-foreground hover:border-primary/25 hover:bg-muted/40 hover:text-foreground"}`}>
                <Icon className="h-4 w-4" />{label}
              </button>
            ))}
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
                        <div className="border-t border-border/60 p-4">
            <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border/70 bg-muted/20 p-4 sm:col-span-2">
              <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl border bg-background text-xl font-bold text-primary">
                {companyForm.logoDataUrl ? <img src={companyForm.logoDataUrl} alt="Company logo preview" className="h-full w-full object-contain p-1" /> : (companyForm.name || company?.name || "C").trim().split(/\s+/).slice(0, 2).map((part: string) => part[0]).join("").toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">Company logo <span className="font-normal text-muted-foreground">(optional)</span></p>
                <p className="mt-1 text-xs text-muted-foreground">PNG, JPEG, WebP, GIF, BMP, AVIF, or HEIC/HEIF · up to 5 MB. HEIC is converted for previews and documents.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <label htmlFor="company-logo-upload" className="inline-flex min-h-9 cursor-pointer items-center rounded-xl border border-border bg-background px-3 text-xs font-semibold hover:bg-muted">{companyForm.logoDataUrl ? "Replace logo" : "Upload logo"}</label>
                  {companyForm.logoDataUrl && <Button type="button" variant="outline" size="sm" onClick={() => setCompanyForm((current: any) => ({ ...current, logoDataUrl: null }))}>Remove logo</Button>}
                  <input id="company-logo-upload" type="file" accept=".png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.heic,.heif,image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/heic,image/heif" className="sr-only" onChange={async (event) => {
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
            <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.04] p-4 sm:col-span-2 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Current registration status</p>
                  <p className="mt-1 text-xl font-semibold text-foreground">{companyForm.taxRegistrationStatus === "vat_registered" ? "VAT registered" : companyForm.taxRegistrationStatus === "pan_registered" ? "PAN registered" : companyForm.taxRegistrationStatus === "pending" ? "Registration pending" : "Not registered"}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{companyForm.taxRegistrationStatus === "vat_registered" ? `PAN ${companyTaxNumber || "not entered"} · effective ${companyForm.vatEffectiveDate ? companyForm.vatEffectiveDate.slice(0, 10) : "date not set"}` : `PAN ${companyTaxNumber || "not entered"}`}</p>
                </div>
                {companyForm.taxRegistrationStatus === "pan_registered" && <Button type="button" variant="outline" className="rounded-xl" onClick={() => {
                  setCompanyForm((current: any) => ({ ...current, taxRegistrationStatus: "vat_registered", trackTaxableExemptSales: true, vatNumber: current.panNumber || current.panVatNumber || current.vatNumber || "" }));
                  setAdditionalTaxExpanded(true);
                }}><ShieldCheck className="mr-2 h-4 w-4" />Record VAT registration</Button>}
                {companyForm.taxRegistrationStatus === "vat_registered" && <Button type="button" variant="outline" className="rounded-xl" onClick={() => setAdditionalTaxExpanded(true)}>Edit VAT registration</Button>}
              </div>
            </div>
            <div className="space-y-3 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-medium">Tax Registration</label>
                {!['vat_registered', 'pan_registered', 'pending', 'unregistered_business'].includes(companyForm.taxRegistrationStatus) ? (
                  <span className="text-xs text-muted-foreground">Preserved legacy status: {companyForm.taxRegistrationStatus || "Unclassified"}</span>
                ) : null}
              </div>
              <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tax registration status">
                {[
                  ["vat_registered", "VAT registered", "Your PAN remains the same; VAT registration is a separate status."],
                  ["pan_registered", "PAN only", "Enter your PAN now; you can switch to VAT later without re-entering it."],
                  ["pending", "Registration pending", "Add the registration number and dates once registration is complete."],
                  ["unregistered_business", "Not registered", "Update this status whenever your business registration changes."],
                ].map(([value, label, description]) => (
                  <button key={value} type="button" role="radio" aria-checked={companyForm.taxRegistrationStatus === value}
                    onClick={() => {
                      setCompanyForm((current: any) => {
                        const taxNumber = String(current.panNumber || current.panVatNumber || current.vatNumber || "").trim();
                        return {
                          ...current,
                          taxRegistrationStatus: value,
                          trackTaxableExemptSales: value === "vat_registered" ? true : current.trackTaxableExemptSales,
                          panNumber: taxNumber,
                          panVatNumber: taxNumber,
                          vatNumber: value === "vat_registered" ? taxNumber : "",
                        };
                      });
                      if (value === "vat_registered") setAdditionalTaxExpanded(true);
                    }}
                    className={`min-h-16 rounded-xl border p-3 text-left transition ${companyForm.taxRegistrationStatus === value ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "border-border bg-card hover:border-primary/40"}`}>
                    <span className={`block text-sm font-semibold ${companyForm.taxRegistrationStatus === value ? "text-primary" : "text-foreground"}`}>{label}</span>
                    <span className="mt-1 block text-xs font-normal text-muted-foreground">{description}</span>
                  </button>
                ))}
              </div>
              {!company?.onboardingCompleted && !taxStatusClassified && <p className="text-xs text-amber-700 sm:col-span-2">Choose a tax registration status before completing company setup.</p>}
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
                <span className="text-sm font-semibold">Additional Tax Details</span>
                {additionalTaxExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
              {additionalTaxExpanded && <div className="grid gap-3 border-t p-4 sm:grid-cols-2">
                {(companyForm.taxRegistrationStatus === "pan_registered" || companyForm.taxRegistrationStatus === "vat_registered") && <DualDateInput label="PAN Registration Date" required value={{ ad: companyForm.panRegistrationDate?.slice(0, 10) ?? "", bs: "" }} onChange={(value) => setCompanyForm((current: any) => ({ ...current, panRegistrationDate: value.ad || null }))} />}
                {companyForm.taxRegistrationStatus === "vat_registered" && <DualDateInput label="VAT Registration Effective Date" required value={{ ad: companyForm.vatEffectiveDate?.slice(0, 10) ?? "", bs: "" }} onChange={(value) => setCompanyForm((current: any) => ({ ...current, vatEffectiveDate: value.ad || null }))} />}
                <div className="space-y-2"><label className="text-xs font-medium">Tax Office Name (optional)</label><Input value={companyForm.taxOfficeName ?? ""} placeholder="Enter tax office name" onChange={(event) => setCompanyForm((current: any) => ({ ...current, taxOfficeName: event.target.value }))} /></div>
                <div className="space-y-2"><label className="text-xs font-medium">Tax Office Code (optional)</label><Input value={companyForm.taxOfficeCode ?? ""} placeholder="Enter tax office code" onChange={(event) => setCompanyForm((current: any) => ({ ...current, taxOfficeCode: event.target.value }))} /></div>
                <div className="space-y-2 sm:col-span-2"><label className="text-xs font-medium">Registration Application Reference (optional)</label><Input value={companyForm.taxApplicationReference ?? ""} placeholder="Enter application reference" onChange={(event) => setCompanyForm((current: any) => ({ ...current, taxApplicationReference: event.target.value }))} /></div>
                <p className="text-xs text-muted-foreground sm:col-span-2">Official tax-office master data is not verified in this interface. The fields above use manual entry.</p>
              </div>}
            </div>
            <div className="space-y-1 sm:col-span-2">
              <div className="flex items-center justify-between gap-4 rounded-2xl border border-emerald-500/20 bg-gradient-to-r from-emerald-500/[0.06] via-card to-primary/[0.03] p-4 sm:p-5">
                <div className="min-w-0">
                  <p className="font-semibold">Track taxable, zero-rated &amp; exempt sales</p>
                  <p className="mt-1 text-sm text-muted-foreground">{companyForm.taxRegistrationStatus === "vat_registered" ? "Required for VAT registration. VAT is applied according to each transaction’s treatment and effective date." : "Keep a sales breakdown by tax treatment without charging VAT while the company is PAN-only."}</p>
                  {companyForm.taxRegistrationStatus === "vat_registered" && <span className="mt-2 inline-flex rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">Required · always on</span>}
                </div>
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
                  <span className="text-sm font-semibold">Additional Registrations</span>
                  {additionalRegistrationsExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
                {company?.onboardingCompleted && <Button type="button" size="sm" variant="outline" onClick={() => setAdditionalRegistrationsExpanded(true)}>+ Add Registration</Button>}
              </div>
              {additionalRegistrationsExpanded && <div className="space-y-3 border-t p-4">
                {registrationsError && <p role="alert" className="rounded-lg border border-red-200 p-2 text-xs text-red-700">{registrationsError}</p>}
                {company?.onboardingCompleted ? <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs font-medium">Registration Type
                      <select className="h-10 w-full border border-input bg-background px-3 text-sm" value={newRegistrationType} onChange={(event) => { const type = event.target.value; setNewRegistrationType(type); setNewRegistration((current) => ({ ...current, expiresAt: registrationTypeHasExpiry(type) ? current.expiresAt : undefined })); }}>
                        <option value="">Select registration</option>
                        <option value="municipal_business">Municipal Business Registration</option>
                        <option value="industry_registration">Industry Registration</option>
                        <option value="dftqc">DFTQC License</option>
                        <option value="exim_code">EXIM Code</option>
                        <option value="excise_license">Excise License</option>
                        <option value="social_security_fund">Social Security Fund</option>
                        <option value="other_registration">Other Registration</option>
                      </select>
                    </label>
                    {newRegistrationType === "other_registration" && <label className="space-y-1 text-xs font-medium">Registration name<Input placeholder="e.g., Professional Council License" value={newRegistration.name ?? ""} onChange={(event) => setNewRegistration((current) => ({ ...current, name: event.target.value }))} /></label>}
                    <label className="space-y-1 text-xs font-medium">Registration Number<Input value={newRegistration.number ?? ""} onChange={(event) => setNewRegistration((current) => ({ ...current, number: event.target.value }))} /></label>
                    <label className="space-y-1 text-xs font-medium">Issuing Authority<Input value={newRegistration.issuingAuthority ?? ""} onChange={(event) => setNewRegistration((current) => ({ ...current, issuingAuthority: event.target.value }))} /></label>
                    <DualDateInput label="Issue Date" value={{ ad: newRegistration.issuedAt?.slice(0, 10) ?? "", bs: "" }} onChange={(value) => setNewRegistration((current) => ({ ...current, issuedAt: value.ad || undefined }))} />
                    {registrationTypeHasExpiry(newRegistrationType) && <div className="space-y-1"><DualDateInput label="Expiry / Renewal Date (optional)" value={{ ad: newRegistration.expiresAt?.slice(0, 10) ?? "", bs: "" }} onChange={(value) => setNewRegistration((current) => ({ ...current, expiresAt: value.ad || undefined }))} /><p className="text-xs text-muted-foreground">Enter this only when the certificate or your issuing authority specifies a date.</p></div>}
                  </div>
                  <div className="flex justify-end"><Button type="button" size="sm" onClick={() => void addRegistration()} disabled={registrationBusy}>{registrationBusy ? "Saving..." : "Add Registration"}</Button></div>
                </> : <p className="text-xs text-muted-foreground">Complete company creation before creating normalized registrations.</p>}
                {registrations.map((registration) => (
                  <div key={registration.id} className="rounded-lg border">
                    <button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left" onClick={() => setExpandedRegistrationId(expandedRegistrationId === registration.id ? null : registration.id)}>
                      <span className="text-sm font-medium">{registration.name || registration.type.replace(/_/g, " ")} — {registration.number}</span>
                      {expandedRegistrationId === registration.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                    {expandedRegistrationId === registration.id && <RegistrationEditorWeb registration={registration} onSaved={refreshRegistrations} onDeleted={refreshRegistrations} setError={setRegistrationsError} />}
                  </div>
                ))}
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
            {companyTab === "preferences" && <div className="sm:col-span-2">
              <RegionalPreferences />
            </div>}
            <div className={`space-y-4 border-t border-border pt-5 mt-1 sm:col-span-2 ${companyTab === "company" ? "" : "hidden"}`}>
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600"><CalendarDays className="h-5 w-5" /></span>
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
          <Button variant="ghost" size="sm" onClick={() => setError(null)} className="ml-auto text-red-800 hover:bg-accent dark:text-red-400 dark:hover:bg-accent/20">
            Dismiss
          </Button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2 items-start">
        <UnitsPanel
          units={units}
          loading={loading}
          busy={busy}
          expanded={expandedSection === "units"}
          onToggle={() => setExpandedSection(expandedSection === "units" ? null : "units")}
          onAdd={() => setAddUnitOpen(true)}
          onEdit={(u) => { setEditUnit(u); setAddUnitOpen(true); }}
          onRemove={(id) => setConfirmState({ id, name: units.find(u => u.id === id)?.name || "", type: "unit", open: true })}
          onReorder={handleReorderUnits}
          focus={focus === "units"}
          forwardedRef={unitsRef}
        />

        <GroupsPanel
          groups={groups}
          loading={loading}
          busy={busy}
          expanded={expandedSection === "groups"}
          onToggle={() => setExpandedSection(expandedSection === "groups" ? null : "groups")}
          onAdd={() => setAddGroupOpen(true)}
          onEdit={(g) => { setEditGroup(g); setAddGroupOpen(true); }}
          onRemove={(id) => setConfirmState({ id, name: groups.find(g => g.id === id)?.name || "", type: "group", open: true })}
          onReorder={handleReorderGroups}
          focus={focus === "groups"}
          forwardedRef={groupsRef}
        />

        <SundriesPanel
          sundries={sundries}
          loading={loading}
          busy={busy}
          expanded={expandedSection === "sundries"}
          onToggle={() => setExpandedSection(expandedSection === "sundries" ? null : "sundries")}
          onAdd={() => setAddSundryOpen(true)}
          onEdit={(s) => { setEditSundry(s); setAddSundryOpen(true); }}
          onRemove={(id) => setConfirmState({ id, name: sundries.find(s => s.id === id)?.name || "", type: "sundry", open: true })}
          onReorder={handleReorderSundries}
          focus={focus === "sundries"}
          forwardedRef={sundriesRef}
        />

        <PaymentMethodsPanel
          paymentMethods={paymentMethods}
          loading={loading}
          busy={busy}
          expanded={expandedSection === "payment-methods"}
          onToggle={() => setExpandedSection(expandedSection === "payment-methods" ? null : "payment-methods")}
          onAdd={() => { setEditPaymentMethod(undefined); setAddPaymentMethodOpen(true); }}
          onEdit={(pm) => { setEditPaymentMethod(pm); setAddPaymentMethodOpen(true); }}
          onRemove={(id) => setConfirmState({ id, name: paymentMethods.find(pm => pm.id === id)?.name || "", type: "payment-method", open: true })}
          onReorder={handleReorderPaymentMethods}
          focus={focus === "payment-methods"}
        />

        <TradeTypesPanel
          types={Array.from(new Map([...saleTypes, ...purchaseTypes].map((type) => [type.id, type])).values())}
          loading={loading} busy={busy} expanded={expandedSection === "trade-types"}
          onToggle={() => setExpandedSection(expandedSection === "trade-types" ? null : "trade-types")}
          onAdd={() => { setEditTradeType(undefined); setAddTradeTypeOpen(true); }}
          onEdit={(type) => { setEditTradeType(type); setAddTradeTypeOpen(true); }}
          onRemove={(id) => setConfirmState({ id, name: [...saleTypes, ...purchaseTypes].find(type => type.id === id)?.name || "", type: "trade-type", open: true })}
          onReorder={handleReorderTradeTypes} focus={focus === "trade-types"}
        />

        <FiscalSessionsPanel
          sessions={sessions}
          activeSessionId={activeFiscalSessionId}
          loading={loading}
          busy={busy}
          expanded={expandedSection === "sessions"}
          onToggle={() => setExpandedSection(expandedSection === "sessions" ? null : "sessions")}
          onAdd={() => setAddSessionOpen(true)}
          onCreateNext={(id) => {
            const session = sessions.find((item) => item.id === id);
            if (!session) return;
            const nextStartAdDate = new Date(`${session.endDate.slice(0, 10)}T12:00:00.000Z`);
            nextStartAdDate.setUTCDate(nextStartAdDate.getUTCDate() + 1);
            const startAd = nextStartAdDate.toISOString().slice(0, 10);
            const startDate = { ad: startAd, bs: adToBs(startAd) };
            const endDate = getFiscalYearEndDate(startDate.bs);
            setError(null);
            setNextFiscalYearTarget({ sessionId: id, startDate, endDate });
          }}
          onSwitch={async (id) => {
            setBusy(true);
            try {
              await switchFiscalSession(id);
              await fetchData();
            } catch (e: any) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
          onToggleLock={(id, lock) => {
            const session = sessions.find((item) => item.id === id);
            if (session) setFiscalSessionLockTarget({ id, name: session.name, lock });
          }}
        />

        <div className="hidden"><InventoryConfigurationPanel
          settings={inventorySettings}
          warehouses={warehouses}
          loading={loading}
          busy={busy}
          expanded={expandedSection === "inventory"}
          onToggle={() => setExpandedSection(expandedSection === "inventory" ? null : "inventory")}
          onRefresh={refreshInventoryConfiguration}
          onSave={saveInventorySettings}
        /></div>

      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <VoucherNumbering
          expanded={expandedSection === "numbering"}
          onToggle={() => setExpandedSection(expandedSection === "numbering" ? null : "numbering")}
          companyForm={companyForm}
          setCompanyForm={setCompanyForm}
          onSave={async (updates) => { await saveCompanySettings(updates); }}
        />

        <div className="space-y-6">
          <CreditManagementPanel
            expanded={expandedSection === "credit"}
            onToggle={() => setExpandedSection(expandedSection === "credit" ? null : "credit")}
            companyForm={companyForm}
            setCompanyForm={setCompanyForm}
            onSave={async (updates) => { await saveCompanySettings(updates); }}
          />
        </div>
      </div>

      <div className="mt-8"></div>

      <AddUnitDialog
        open={addUnitOpen}
        onClose={() => { setAddUnitOpen(false); setEditUnit(undefined); }}
        onSuccess={() => fetchData()}
        unit={editUnit}
      />
      <AddGroupDialog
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

      <AddFiscalSessionDialog
        open={addSessionOpen}
        onClose={() => setAddSessionOpen(false)}
        onSuccess={() => fetchData()}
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
        onSubmit={async (credentials) => {
          if (!fiscalSessionLockTarget) return;
          setBusy(true);
          setError(null);
          try {
            await lockFiscalSession(fiscalSessionLockTarget.id, { lock: fiscalSessionLockTarget.lock, ...credentials });
            await fetchData();
            setFiscalSessionLockTarget(null);
          } catch (lockError: any) {
            setError(lockError?.message ?? "Failed to update fiscal-year lock");
            throw lockError;
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={confirmState.open}
        title={`Delete ${confirmState.type.charAt(0).toUpperCase() + confirmState.type.slice(1)}`}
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
