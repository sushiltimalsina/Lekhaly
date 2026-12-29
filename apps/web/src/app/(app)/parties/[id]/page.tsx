"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import PageHeader from "@/components/app/page-header";
import { Button, Input, ReportsBackButton } from "@lekhaly/ui";
import { ArrowDownLeft, ArrowUpRight, BookOpen, Building2, Clock3, ContactRound, FileText, HandCoins, Handshake, Landmark, Loader2, Mail, MapPin, Phone, Receipt, RefreshCw, Truck, UserRound, Wallet, type LucideIcon } from "lucide-react";
import { getParty, getPartyAging, getPartyDuplicates, getPartyOpeningBalanceDetails, getPartyRole, PartyDuplicateWarning, PartyOpeningBalanceDetail, PartyRecord, postPartyOpeningBalance, reconcilePartyOpeningBalanceDetails, updateParty } from "@/lib/api/parties";
import { AccountRecord, listAccounts } from "@/lib/api/accounts";
import { LedgerBalanceText, MoneyText } from "@/components/app/money";
import { getLedger } from "@/lib/api/reports";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";
import { OpeningBalanceSettlementPanel } from "@/components/app/settlement-allocation-panel";
import { PartyAdvanceApplicationsPanel } from "@/components/app/party-advance-applications-panel";
import { getActiveFiscalSession } from "@/lib/api/fiscal-sessions";
import DualDateInput from "@/components/app/dual-date-input";
import { adToBs } from "@/lib/dates/convert";

type Aging = { asOf: string; receivable: { totals: Record<string, string | number>; unagedOpeningBalance: string | number; controlBalance: string | number; unappliedCreditTotal: string | number }; payable: { totals: Record<string, string | number>; unagedOpeningBalance: string | number; controlBalance: string | number; unappliedCreditTotal: string | number } };
type PartyLedgerRow = { date?: string; dateBs?: string; ref?: string; memo?: string; voucherType?: string; debit?: number | string; credit?: number | string; balance?: number | string };
type PartyLedgerPreviewData = { openingBalance: number | string; balance: number | string; rows: PartyLedgerRow[] };
const moneyValue = (value: string | number | null | undefined) => Number(value ?? 0);
const AGING_BUCKETS = [
  { label: "Current", key: "current", color: "#10B981" },
  { label: "1–30 Days", key: "1_30", color: "#0EA5E9" },
  { label: "31–60 Days", key: "31_60", color: "#F59E0B" },
  { label: "61–90 Days", key: "61_90", color: "#F97316" },
  { label: "Over 90 Days", key: "over_90", color: "#EF4444" },
  { label: "Undated", key: "undated", color: "#8B5CF6" },
] as const;

function todayAsDualDate() {
  const now = new Date();
  const ad = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return { ad, bs: adToBs(ad) };
}

export default function PartyProfilePage() {
  const { dateFormat } = useDateFormat();
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const [party, setParty] = React.useState<PartyRecord | null>(null);
  const [duplicateWarnings, setDuplicateWarnings] = React.useState<PartyDuplicateWarning[]>([]);
  const [duplicateError, setDuplicateError] = React.useState("");
  const [aging, setAging] = React.useState<Aging | null>(null);
  const [agingLoading, setAgingLoading] = React.useState(false);
  const [agingAsOf, setAgingAsOf] = React.useState(todayAsDualDate);
  const [editing, setEditing] = React.useState(false);
  const [busy, setBusy] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [statusSaving, setStatusSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [opening, setOpening] = React.useState(false);
  const [openingDate, setOpeningDate] = React.useState("");
  const [openingDateError, setOpeningDateError] = React.useState("");
  const [openingDetailsOpen, setOpeningDetailsOpen] = React.useState(false);
  const [openingDetails, setOpeningDetails] = React.useState<{
    unagedOpeningBalance: { receivable: string | number; payable: string | number };
    data: PartyOpeningBalanceDetail[];
  } | null>(null);
  const [counterpartAccounts, setCounterpartAccounts] = React.useState<AccountRecord[]>([]);
  const [controlAccounts, setControlAccounts] = React.useState<AccountRecord[]>([]);
  const [activeTab, setActiveTab] = React.useState<"overview" | "transactions" | "outstanding" | "aging" | "advances">("overview");
  const [ledgerPreview, setLedgerPreview] = React.useState<PartyLedgerPreviewData | null>(null);
  const [ledgerPreviewLoading, setLedgerPreviewLoading] = React.useState(false);
  const [ledgerPreviewError, setLedgerPreviewError] = React.useState("");

  const refresh = React.useCallback(async () => {
    setBusy(true); setError("");
    try { setParty(await getParty(id)); } catch (e) { setError(e instanceof Error ? e.message : "Could not load party."); }
    finally { setBusy(false); }
  }, [id]);
  React.useEffect(() => { void refresh(); }, [refresh]);
  React.useEffect(() => {
    if (activeTab !== "transactions") return;
    let active = true;
    setLedgerPreviewLoading(true);
    setLedgerPreviewError("");
    getLedger({ partyId: id }).then((result: PartyLedgerPreviewData) => {
      if (active) setLedgerPreview(result);
    }).catch((e: unknown) => {
      if (active) setLedgerPreviewError(e instanceof Error ? e.message : "Could not load recent transactions.");
    }).finally(() => {
      if (active) setLedgerPreviewLoading(false);
    });
    return () => { active = false; };
  }, [activeTab, id]);
  React.useEffect(() => {
    if (!party?.id) return;
    let active = true;
    setDuplicateWarnings([]);
    setDuplicateError("");
    getPartyDuplicates(party.id)
      .then((result) => { if (active) setDuplicateWarnings(result.warnings); })
      .catch((e: unknown) => { if (active) setDuplicateError(e instanceof Error ? e.message : "Could not check for possible duplicate parties."); });
    return () => { active = false; };
  }, [party?.id]);
  React.useEffect(() => {
    if (!opening) return;
    let active = true;
    setOpeningDate("");
    setOpeningDateError("");
    void listAccounts({ isActive: true, take: 1000 })
      .then((accounts) => setCounterpartAccounts(accounts.filter((account) =>
        account.isPostable && !account.isGroup && account.controlPurpose === "general" &&
        ["asset", "liability", "equity"].includes(account.type))))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load opening-balance accounts."));
    void getActiveFiscalSession().then((session) => {
      if (!active) return;
      if (!session) {
        setOpeningDateError("Could not determine the active fiscal-year start date.");
        return;
      }
      const fiscalYearStart = session.startDate.slice(0, 10);
      const partyCreatedDate = party?.createdAt?.slice(0, 10);
      setOpeningDate(partyCreatedDate && partyCreatedDate >= fiscalYearStart && partyCreatedDate <= session.endDate.slice(0, 10)
        ? partyCreatedDate
        : fiscalYearStart);
    }).catch((e: unknown) => {
      if (active) setOpeningDateError(e instanceof Error ? e.message : "Could not load the active fiscal year.");
    });
    return () => { active = false; };
  }, [opening, party?.createdAt]);
  React.useEffect(() => {
    if (!editing && !openingDetailsOpen) return;
    void Promise.all([
      listAccounts({ type: "asset", isActive: true, take: 100 }),
      listAccounts({ type: "liability", isActive: true, take: 100 })
    ]).then(([assets, liabilities]) => setControlAccounts(
      [...assets, ...liabilities].filter((account) =>
        account.isPostable && !account.isGroup &&
        ["trade_receivable", "trade_payable"].includes(account.controlPurpose ?? "")
      )
    )).catch((e) => setError(e instanceof Error ? e.message : "Could not load trade control accounts."));
  }, [editing, openingDetailsOpen]);
  const loadOpeningDetails = async () => {
    setError("");
    try { setOpeningDetails(await getPartyOpeningBalanceDetails(id)); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load opening invoice details."); }
  };
  const loadAging = async () => {
    setAgingLoading(true);
    setError("");
    try { setAging(await getPartyAging(id, { asOf: agingAsOf.ad || undefined })); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load aging."); }
    finally { setAgingLoading(false); }
  };
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!party) return;
    const data = new FormData(event.currentTarget);
    setSaving(true); setError(""); setNotice("");
    try {
      const updated = await updateParty(id, {
        name: String(data.get("name") ?? "").trim(),
        type: String(data.get("type")) as PartyRecord["type"],
        email: String(data.get("email") ?? "").trim() || undefined,
        phone: String(data.get("phone") ?? "").trim() || undefined,
        address: String(data.get("address") ?? "").trim() || undefined,
        panNumber: String(data.get("panNumber") ?? "").trim() || undefined,
        vatNumber: String(data.get("vatNumber") ?? "").trim() || undefined,
        taxRegistrationStatus: String(data.get("taxRegistrationStatus")) as PartyRecord["taxRegistrationStatus"],
        tdsEligible: data.get("tdsEligible") === "on",
        creditDays: data.get("creditDays") ? Number(data.get("creditDays")) : undefined,
        creditLimit: data.get("creditLimit") ? Number(data.get("creditLimit")) : undefined,
        relatedPartyType: String(data.get("relatedPartyType") ?? "none") as PartyRecord["relatedPartyType"],
        relatedPartyFrom: String(data.get("relatedPartyFrom") ?? "").trim() || undefined,
        relatedPartyTo: String(data.get("relatedPartyTo") ?? "").trim() || undefined,
        receivableAccountId: String(data.get("receivableAccountId") ?? "").trim() || undefined,
        payableAccountId: String(data.get("payableAccountId") ?? "").trim() || undefined,
      });
      setParty(updated); setEditing(false); setNotice("Party details saved.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save party."); }
    finally { setSaving(false); }
  };
  const toggleActive = async () => {
    if (!party) return;
    const nextActive = party.isActive === false;
    setStatusSaving(true); setError(""); setNotice("");
    try {
      const updated = await updateParty(id, { isActive: nextActive });
      setParty((current) => current ? { ...current, isActive: updated.isActive } : updated);
      setNotice(nextActive ? "Party activated." : "Party deactivated.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update party status."); }
    finally { setStatusSaving(false); }
  };
  const saveOpeningBalance = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSaving(true); setError(""); setNotice("");
    try {
      await postPartyOpeningBalance(id, {
        openingDate: String(data.get("openingDate")),
        referenceNo: String(data.get("referenceNo")).trim(),
        currency: String(data.get("currency") || "NPR").trim().toUpperCase(),
        exchangeRate: Number(data.get("exchangeRate") || 1),
        counterpartAccountId: String(data.get("counterpartAccountId")),
        receivableAmount: Number(data.get("receivableAmount") || 0),
        payableAmount: Number(data.get("payableAmount") || 0),
        customerAdvanceAmount: Number(data.get("customerAdvanceAmount") || 0),
        supplierAdvanceAmount: Number(data.get("supplierAdvanceAmount") || 0)
      });
      setParty(await getParty(id));
      setOpening(false);
      setNotice("Opening balance voucher posted.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not post opening balance.");
    } finally {
      setSaving(false);
    }
  };
  const saveOpeningDetail = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaving(true); setError(""); setNotice("");
    try {
      await reconcilePartyOpeningBalanceDetails(id, [{
        accountId: String(data.get("accountId")),
        referenceNo: String(data.get("referenceNo")).trim(),
        documentDate: String(data.get("documentDate")),
        dueDate: String(data.get("dueDate")),
        amount: Number(data.get("amount"))
      }], crypto.randomUUID());
      await loadOpeningDetails();
      form.reset();
      setNotice("Opening invoice detail reconciled. No additional GL posting was created.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not reconcile opening invoice detail."); }
    finally { setSaving(false); }
  };

  if (busy) return <PartyProfileSkeleton />;
  if (!party) return <div role="alert" className="p-8 text-destructive">{error || "Party not found."}<Button variant="outline" className="ml-3" onClick={() => void refresh()}>Retry</Button></div>;
  const partyType = getPartyRole(party);
  const isCustomer = partyType === "customer" || partyType === "both";
  const isSupplier = partyType === "supplier" || partyType === "both";
  const roleLabel = partyType === "both" ? "Customer & Vendor" : partyType === "supplier" ? "Vendor" : "Customer";
  const theme = partyType === "customer"
    ? { accent: "#059669", button: "bg-emerald-600 text-white hover:bg-emerald-700" }
    : partyType === "supplier"
      ? { accent: "#EA580C", button: "bg-orange-600 text-white hover:bg-orange-700" }
      : { accent: "#4F46E5", button: "bg-indigo-600 text-white hover:bg-indigo-700" };
  const openingReceivable = moneyValue(party.unagedOpeningReceivableBalance);
  const openingPayable = moneyValue(party.unagedOpeningPayableBalance);
  const receivable = moneyValue(party.tradeReceivableBalance);
  const payable = moneyValue(party.tradePayableBalance);
  const advance = partyType === "both"
    ? Math.max(moneyValue(party.customerAdvanceBalance), moneyValue(party.supplierAdvanceBalance))
    : partyType === "supplier" ? moneyValue(party.supplierAdvanceBalance) : moneyValue(party.customerAdvanceBalance);
  const closing = moneyValue(party.netFinancialExposure);
  const openingValue = partyType === "both" ? Math.max(openingReceivable, openingPayable) : partyType === "supplier" ? openingPayable : openingReceivable;
  const primaryTrade = partyType === "both"
    ? receivable >= payable ? { label: "Trade Receivable", value: receivable, icon: ArrowDownLeft } : { label: "Trade Payable", value: payable, icon: ArrowUpRight }
    : partyType === "supplier" ? { label: "Trade Payable", value: payable, icon: ArrowUpRight } : { label: "Trade Receivable", value: receivable, icon: ArrowDownLeft };
  const overdue = partyType === "both"
    ? Math.max(moneyValue(party.overdueReceivable), moneyValue(party.overduePayable))
    : partyType === "supplier" ? moneyValue(party.overduePayable) : moneyValue(party.overdueReceivable);
  const openingLabel = partyType === "both"
    ? openingReceivable >= openingPayable ? "Opening Receivable" : "Opening Payable"
    : "Opening Balance";
  const advanceLabel = partyType === "both"
    ? moneyValue(party.customerAdvanceBalance) >= moneyValue(party.supplierAdvanceBalance) ? "Customer Advance" : "Vendor Advance"
    : partyType === "supplier" ? "Vendor Advance" : "Customer Advance";
  const balanceCards = [
    { label: openingLabel, value: openingValue, icon: Landmark, color: theme.accent },
    ...(primaryTrade.value > 0 ? [{ ...primaryTrade, color: theme.accent }] : []),
    ...(overdue > 0 ? [{ label: partyType === "supplier" || (partyType === "both" && moneyValue(party.overduePayable) > moneyValue(party.overdueReceivable)) ? "Overdue Payable" : "Overdue Receivable", value: overdue, icon: Clock3, color: "#D97706" }] : []),
    ...(advance > 0 ? [{ label: advanceLabel, value: advance, icon: HandCoins, color: theme.accent }] : []),
    ...(Math.abs(closing) > 0 ? [{ label: "Closing Balance", value: Math.abs(closing), icon: Wallet, color: theme.accent, detail: closing >= 0 ? "Receivable" : "Payable" }] : []),
  ];
  const tabs = ["Overview", "Transactions", "Outstanding", "Aging", "Advances"] as const;
  const partyIcon = partyType === "supplier" ? Truck : partyType === "both" ? Handshake : UserRound;
  const openDocumentsPanel = party.openDocuments && party.openDocuments.length > 0
    ? <section className="overflow-hidden rounded-xl border bg-card">
      <div className="border-b px-5 py-4"><h2 className="font-semibold">Outstanding Invoices</h2></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-sm"><thead className="bg-muted/50"><tr className="text-left"><th className="p-3">Invoice Date</th><th className="p-3">Invoice Number</th><th className="p-3">Status</th><th className="p-3">Due Date</th><th className="p-3 text-right">Outstanding Amount</th><th className="p-3 text-right">Action</th></tr></thead><tbody>{party.openDocuments.map((document) => {
        const targetVoucherId = document.voucherId || (document.openingDetailId ? party.openingVoucherId : undefined);
        const settlePath = document.type === "sales" ? "/receipts/create" : "/payments/create";
        const settleQuery = new URLSearchParams({ partyId: id, invoiceId: targetVoucherId ?? "", accountId: document.accountId ?? "", amount: String(moneyValue(document.outstanding)), ...(document.openingDetailId ? { openingDetailId: document.openingDetailId } : {}) });
        return <tr className="border-t" key={document.id}><td className="whitespace-nowrap p-3">{getDateDisplay({ ad: document.date, format: dateFormat }).primary}</td><td className="p-3 font-medium">{document.invoiceNo || document.type}</td><td className="p-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${document.overdue ? "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300" : "bg-muted text-muted-foreground"}`}>{document.overdue ? "Overdue" : "Open"}</span></td><td className="whitespace-nowrap p-3">{document.dueDate ? getDateDisplay({ ad: document.dueDate, format: dateFormat }).primary : "—"}</td><td className="p-3 text-right font-medium"><LedgerBalanceText value={document.outstanding} /></td><td className="p-3 text-right"><Button size="sm" className={theme.button} disabled={!targetVoucherId} onClick={() => router.push(`${settlePath}?${settleQuery.toString()}`)}>Settle This Invoice</Button></td></tr>;
      })}</tbody><tfoot className="bg-muted/40"><tr><th colSpan={4} className="p-3 text-left">Total Outstanding</th><th className="p-3 text-right"><LedgerBalanceText value={party.openDocuments.reduce((sum, document) => sum + moneyValue(document.outstanding), 0)} /></th><th /></tr></tfoot></table></div>
    </section>
    : <section className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">No outstanding invoices for this party.</section>;
  const unappliedSupplierPaymentPanel = moneyValue(party.unappliedSupplierPaymentBalance) > 0
    ? <section className="flex items-center justify-between gap-3 rounded-xl border border-orange-500/30 bg-orange-500/5 p-4" aria-label="Unapplied vendor advance">
      <div><h2 className="font-semibold">Unapplied vendor payment</h2><p className="text-sm text-muted-foreground">Remaining supplier payment shown separately as a vendor advance.</p></div>
      <span className="whitespace-nowrap font-semibold text-orange-700 dark:text-orange-300"><MoneyText value={moneyValue(party.unappliedSupplierPaymentBalance)} /></span>
    </section>
    : null;
  return <div className="space-y-5">
    <ReportsBackButton onBack={() => router.push("/parties")} onDestination={() => router.push("/dashboard")} transparent />
    <PageHeader title={party.name} description={<span className="inline-flex items-center gap-2"><span style={{ color: theme.accent }}>{roleLabel}</span><span aria-hidden="true">·</span><span role="status" className={`inline-flex items-center gap-1.5 font-medium ${party.isActive === false ? "text-red-500" : "text-emerald-500"}`}><span aria-hidden="true" className={`h-2 w-2 rounded-full ${party.isActive === false ? "bg-red-500" : "bg-emerald-500"}`} />{party.isActive === false ? "Inactive" : "Active"}</span></span>} icon={partyIcon} iconContainerClassName={partyType === "customer" ? "bg-emerald-600 shadow-lg shadow-emerald-500/20" : partyType === "supplier" ? "bg-orange-600 shadow-lg shadow-orange-500/20" : "bg-indigo-600 shadow-lg shadow-indigo-500/20"} actions={<div className="flex flex-wrap justify-end gap-2">
      {isCustomer && <Button className={theme.button} disabled={party.isActive === false} onClick={() => router.push(`/receipts/create?partyId=${encodeURIComponent(id)}`)}><Receipt className="mr-2 h-4 w-4" />Record Receipt</Button>}
      {isSupplier && <Button className={theme.button} disabled={party.isActive === false} onClick={() => router.push(`/payments/create?partyId=${encodeURIComponent(id)}`)}><Wallet className="mr-2 h-4 w-4" />Record Payment</Button>}
      <Button variant="outline" onClick={() => { setEditing((value) => !value); setOpening(false); }}>{editing ? "Cancel Edit" : "Edit Profile"}</Button>
      <Button variant="outline" disabled={statusSaving} onClick={() => void toggleActive()}>{statusSaving ? "Saving…" : party.isActive === false ? "Activate Party" : "Deactivate Party"}</Button>
      {party.openingVoucherId && <Button variant="outline" onClick={() => { const next = !openingDetailsOpen; setOpeningDetailsOpen(next); if (next) void loadOpeningDetails(); }}>Opening Invoices</Button>}
    </div>} />
    <nav aria-label="Party profile sections" className="flex gap-1 overflow-x-auto border-b">
      {tabs.map((tab) => {
        const key = tab.toLowerCase() as typeof activeTab;
        return <button key={tab} type="button" aria-current={activeTab === key ? "page" : undefined} onClick={() => { setActiveTab(key); if (key === "aging" && !aging) void loadAging(); }} className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${activeTab === key ? "border-current" : "border-transparent text-muted-foreground hover:text-foreground"}`} style={activeTab === key ? { color: theme.accent } : undefined}>{tab}</button>;
      })}
    </nav>
    {balanceCards.length > 0 && <section aria-label="Party balances" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{balanceCards.map((card) => <PartyBalanceCard key={card.label} {...card} />)}</section>}
    {error && <div role="alert" className="text-sm text-destructive">{error}</div>}{notice && <div role="status" className="text-sm text-green-700">{notice}</div>}
    {duplicateError && <div role="alert" className="text-sm text-destructive">Could not check for possible duplicate parties: {duplicateError}</div>}
    {duplicateWarnings.length > 0 && <section role="status" className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4"><h2 className="font-medium">Possible duplicate records</h2><p className="mt-1 text-sm text-muted-foreground">Review these matches before creating related records. No records are merged automatically.</p><ul className="mt-2 list-inside list-disc text-sm">{duplicateWarnings.map((warning) => <li key={warning.id}>{warning.name} ({warning.type}) — matches {warning.reasons.join(", ")}</li>)}</ul></section>}
    {party.creditLimit != null && moneyValue(party.tradeReceivableBalance) > moneyValue(party.creditLimit) && <div role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 text-sm">Trade receivable credit limit exceeded by <MoneyText value={moneyValue(party.tradeReceivableBalance) - moneyValue(party.creditLimit)} />. Opening receivables are included in exposure.</div>}
    {editing ? <form onSubmit={save} className="grid gap-4 rounded-xl border bg-card p-5 md:grid-cols-2">
      <label className="text-sm">Name<Input name="name" required minLength={2} defaultValue={party.name} /></label>
      <label className="text-sm">Role<select name="type" defaultValue={partyType} className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="customer">Customer</option><option value="supplier">Vendor</option><option value="both">Customer and vendor</option></select></label>
      <label className="text-sm">Email<Input name="email" type="email" defaultValue={party.email ?? ""} /></label><label className="text-sm">Phone<Input name="phone" defaultValue={party.phone ?? ""} /></label>
      <label className="text-sm md:col-span-2">Address<Input name="address" defaultValue={party.address ?? ""} /></label>
      <label className="text-sm">PAN<Input name="panNumber" defaultValue={party.panNumber ?? party.pan ?? ""} /></label><label className="text-sm">VAT number<Input name="vatNumber" defaultValue={party.vatNumber ?? ""} /></label>
      <label className="text-sm">Tax registration<select name="taxRegistrationStatus" defaultValue={party.taxRegistrationStatus ?? "unknown"} className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="unknown">Unknown</option><option value="vat_registered">VAT registered</option><option value="pan_registered">PAN registered</option><option value="unregistered_business">Unregistered business</option><option value="unregistered_individual">Unregistered individual</option><option value="foreign">Foreign</option></select></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="tdsEligible" defaultChecked={party.tdsEligible ?? false} className="h-4 w-4 accent-primary" />TDS eligible for withholding rules</label>
      <label className="text-sm">Credit days<Input name="creditDays" type="number" min="0" max="3650" defaultValue={party.creditDays ?? ""} /></label>
      <label className="text-sm">Credit limit<Input name="creditLimit" type="number" min="0" step="0.01" defaultValue={party.creditLimit ?? ""} /></label>
      <label className="text-sm">Related-party type<select name="relatedPartyType" defaultValue={party.relatedPartyType ?? "none"} className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="none">None / not disclosed</option><option value="subsidiary">Subsidiary</option><option value="associate">Associate</option><option value="joint_venture">Joint venture</option><option value="key_management">Key management</option><option value="close_family">Close family</option><option value="other">Other</option></select></label>
      <label className="text-sm">Relationship from<Input name="relatedPartyFrom" type="date" defaultValue={party.relatedPartyFrom?.slice(0, 10) ?? ""} /></label>
      <label className="text-sm">Relationship to<Input name="relatedPartyTo" type="date" defaultValue={party.relatedPartyTo?.slice(0, 10) ?? ""} /></label>
      {["customer", "both"].includes(partyType) && <label className="text-sm">Trade receivable account<select name="receivableAccountId" defaultValue={party.receivableAccountId ?? ""} className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="">Use company default</option>{controlAccounts.filter((account) => account.controlPurpose === "trade_receivable").map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}</select></label>}
      {["supplier", "both"].includes(partyType) && <label className="text-sm">Trade payable account<select name="payableAccountId" defaultValue={party.payableAccountId ?? ""} className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="">Use company default</option>{controlAccounts.filter((account) => account.controlPurpose === "trade_payable").map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}</select></label>}
      <div className="md:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button></div>
    </form> : activeTab === "overview" ? <div className="grid gap-5 lg:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.6fr)]">
      <section className="h-fit rounded-xl border bg-card p-5">
        <h2 className="mb-3 text-lg font-semibold">Party Information</h2>
        <dl className="divide-y text-sm">
          <PartyInfoRow label="Email" value={party.email || "—"} icon={Mail} />
          <PartyInfoRow label="Phone" value={party.phone || party.mobile || "—"} icon={Phone} />
          <PartyInfoRow label="Address" value={party.address || "—"} icon={MapPin} />
          <PartyInfoRow label="PAN" value={party.panNumber ?? party.pan ?? "—"} icon={Building2} />
          <PartyInfoRow label="VAT" value={party.vatNumber || "—"} icon={Building2} />
          <PartyInfoRow label="Tax Registration" value={(party.taxRegistrationStatus || "Unknown").replace(/_/g, " ")} icon={FileText} />
          <PartyInfoRow label="Credit Days" value={party.creditDays == null ? "—" : String(party.creditDays)} icon={Clock3} />
          <PartyInfoRow label="Credit Limit" value={party.creditLimit == null ? "—" : String(party.creditLimit)} icon={Wallet} />
          <PartyInfoRow label="Related Party" value={(party.relatedPartyType ?? "none").replace(/_/g, " ")} icon={ContactRound} />
        </dl>
        {!party.openingVoucherId && <Button variant="outline" className="mt-4" disabled={party.isActive === false} onClick={() => { setEditing(false); setOpening((value) => !value); }}>Opening Balance</Button>}
      </section>
      <div className="space-y-5">
        {openDocumentsPanel}
        {unappliedSupplierPaymentPanel}
        {party.openingVoucherId && <OpeningBalanceSettlementPanel partyId={id} openingVoucherId={party.openingVoucherId} />}
      </div>
    </div> : activeTab === "outstanding" ? <div className="space-y-5">{openDocumentsPanel}{unappliedSupplierPaymentPanel}</div> : activeTab === "transactions" ? <section className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4"><div><div className="flex items-center gap-2"><BookOpen className="h-5 w-5" style={{ color: theme.accent }} /><h2 className="text-lg font-semibold">Recent Transactions</h2></div><p className="mt-1 text-sm text-muted-foreground">Latest five entries with opening, running, and closing balances.</p></div><Button className={theme.button} onClick={() => router.push(`/reports/ledger?partyId=${encodeURIComponent(id)}`)}>View Full Ledger</Button></div>
      {ledgerPreviewLoading ? <div className="py-10 text-center text-sm text-muted-foreground"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Loading recent transactions…</div>
        : ledgerPreviewError ? <div role="alert" className="p-5 text-sm text-destructive">{ledgerPreviewError}</div>
        : ledgerPreview ? <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm"><thead className="bg-muted/50 text-left"><tr><th className="p-3 font-medium">Date</th><th className="p-3 font-medium">Transaction</th><th className="p-3 font-medium">Reference</th><th className="p-3 text-right font-medium">Debit</th><th className="p-3 text-right font-medium">Credit</th><th className="p-3 text-right font-medium">Balance</th></tr></thead><tbody>
          <tr className="border-t bg-muted/30 font-semibold"><td className="p-3">—</td><td className="p-3">Opening Balance</td><td className="p-3">—</td><td className="p-3 text-right">—</td><td className="p-3 text-right">—</td><td className="p-3 text-right"><LedgerBalanceText value={ledgerPreview.openingBalance} /></td></tr>
          {ledgerPreview.rows.slice(-5).map((row, index) => <tr className="border-t" key={`${row.ref ?? row.date ?? "transaction"}-${index}`}><td className="whitespace-nowrap p-3">{row.date ? getDateDisplay({ ad: row.date, bs: row.dateBs, format: dateFormat }).primary : "—"}</td><td className="p-3">{row.memo || row.voucherType?.replace(/_/g, " ") || "Transaction"}</td><td className="p-3">{row.ref || "—"}</td><td className="p-3 text-right text-green-600 dark:text-green-400"><MoneyText value={moneyValue(row.debit)} /></td><td className="p-3 text-right text-red-600 dark:text-red-400"><MoneyText value={moneyValue(row.credit)} /></td><td className="p-3 text-right font-medium"><LedgerBalanceText value={row.balance ?? 0} /></td></tr>)}
          {ledgerPreview.rows.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No transactions in the current fiscal period.</td></tr>}
          <tr className="border-t bg-muted/30 font-semibold"><td className="p-3">—</td><td className="p-3">Closing Balance</td><td className="p-3">—</td><td className="p-3 text-right">—</td><td className="p-3 text-right">—</td><td className="p-3 text-right"><LedgerBalanceText value={ledgerPreview.balance} /></td></tr>
        </tbody></table></div> : null}
    </section> : null}
    {activeTab === "aging" && (aging ? <section className="space-y-4 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="mr-auto text-lg font-semibold">Aging Summary</h2>
        <div className="ml-auto grid grid-cols-[minmax(220px,1fr)_40px] grid-rows-[auto_auto] items-start gap-x-3">
          <label htmlFor="party-aging-as-of" className="col-start-1 row-start-1 text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">As Of</label>
          <DualDateInput id="party-aging-as-of" value={agingAsOf} onChange={setAgingAsOf} className="col-start-1 row-start-2 min-w-[220px]" />
          <Button variant="outline" className="col-start-2 row-start-2 h-10 w-10 self-start p-0" onClick={() => void loadAging()} disabled={agingLoading} aria-label="Refresh aging" title="Refresh aging">
            <RefreshCw className={`h-4 w-4 ${agingLoading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>
      <div className={`grid gap-3 ${isCustomer && isSupplier ? "md:grid-cols-2" : ""}`}>
        {(["receivable", "payable"] as const).filter((kind) => kind === "receivable" ? isCustomer : isSupplier).map((kind) => {
          const unagedOpeningAmount = moneyValue(aging[kind].unagedOpeningBalance);
          const buckets: Array<{ label: string; key: string; color: string; amount: number }> = AGING_BUCKETS.map((bucket) => ({
            ...bucket,
            amount: moneyValue(aging[kind].totals[bucket.key])
          }));
          if (unagedOpeningAmount > 0) {
            buckets.push({ label: "Unaged Opening Balance", key: "unaged-opening", color: theme.accent, amount: unagedOpeningAmount });
          }
          const maxBucketAmount = Math.max(0, ...buckets.map((bucket) => bucket.amount));
          return <div className="rounded-lg border p-4" key={kind}>
            <h3 className="mb-3 font-semibold capitalize">{kind}</h3>
            <div className="space-y-3" role="list" aria-label={`${kind} aging amounts`}>
              {buckets.map((bucket) => {
                const width = maxBucketAmount > 0 ? bucket.amount / maxBucketAmount * 100 : 0;
                return <div className="grid grid-cols-[minmax(110px,auto)_minmax(0,1fr)_auto] items-center gap-3 text-sm" key={bucket.key} role="listitem">
                  <span className="text-muted-foreground">{bucket.label}</span>
                  <div className="h-5 overflow-hidden rounded bg-muted/50" aria-hidden="true">
                    <div className="h-full rounded" style={{ width: bucket.amount > 0 ? `${Math.max(1, width)}%` : "0%", backgroundColor: bucket.color }} />
                  </div>
                  <span className="whitespace-nowrap font-medium tabular-nums" style={{ color: theme.accent }}><MoneyText value={bucket.amount} /></span>
                </div>;
              })}
            </div>
            <div className="mt-4 grid gap-3 border-t pt-3 text-sm">
              <div>
                <div>Control Account Balance: <MoneyText value={moneyValue(aging[kind].controlBalance)} /></div>
                <p className="mt-1 text-xs text-muted-foreground">Net balance in this party's trade control ledger; use it to reconcile the aging amounts.</p>
              </div>
              <div>
                <div>Unapplied {kind === "payable" ? "Debit" : "Credit"} Notes: <MoneyText value={moneyValue(aging[kind].unappliedCreditTotal)} /></div>
                <p className="mt-1 text-xs text-muted-foreground">{kind === "payable" ? "Purchase return debit notes not yet matched to invoices." : "Sales return credit notes not yet matched to invoices."}</p>
              </div>
            </div>
          </div>;
        })}
      </div>
    </section> : <div className="py-10 text-center text-muted-foreground"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Loading aging…</div>)}
    {activeTab === "advances" && <PartyAdvanceApplicationsPanel party={party} onPartyRefresh={setParty} />}
    {opening && <form onSubmit={saveOpeningBalance} className="grid gap-4 rounded-xl border bg-card p-5 md:grid-cols-2">
      <label className="text-sm">Opening date<Input name="openingDate" type="date" value={openingDate} onChange={(event) => setOpeningDate(event.target.value)} required /></label>
      {openingDateError && <p role="alert" className="text-sm text-destructive md:col-span-2">{openingDateError}</p>}
      <label className="text-sm">Reference<Input name="referenceNo" required maxLength={100} /></label>
      <label className="text-sm">Currency<Input name="currency" defaultValue="NPR" minLength={3} maxLength={3} /></label>
      <label className="text-sm">Exchange rate<Input name="exchangeRate" type="number" step="0.00000001" min="0.00000001" defaultValue="1" required /></label>
      <label className="text-sm md:col-span-2">Opening trial-balance counterpart<select name="counterpartAccountId" required className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="">Select balance-sheet account</option>{counterpartAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}</select></label>
      {["customer", "both"].includes(partyType) && <><label className="text-sm">Trade receivable amount<Input name="receivableAmount" type="number" step="0.01" min="0" defaultValue="0" /></label><label className="text-sm">Customer advance amount<Input name="customerAdvanceAmount" type="number" step="0.01" min="0" defaultValue="0" /></label></>}
      {["supplier", "both"].includes(partyType) && <><label className="text-sm">Trade payable amount<Input name="payableAmount" type="number" step="0.01" min="0" defaultValue="0" /></label><label className="text-sm">Vendor advance amount<Input name="supplierAdvanceAmount" type="number" step="0.01" min="0" defaultValue="0" /></label></>}
      <div className="md:col-span-2"><Button type="submit" disabled={saving || !openingDate || Boolean(openingDateError)}>{saving ? "Posting…" : "Post opening balance"}</Button></div>
    </form>}
    {openingDetailsOpen && party.openingVoucherId && openingDetails && <section className="space-y-4 rounded-xl border bg-card p-5">
      <div><h2 className="font-semibold">Opening invoice details</h2><p className="text-sm text-muted-foreground">Amounts are in company base currency. Reconciliation only splits the posted opening balance; it does not create GL, revenue, expense, or VAT entries.</p></div>
      <div className="grid gap-3 sm:grid-cols-2 text-sm"><div>Unaged receivable: <MoneyText value={moneyValue(openingDetails.unagedOpeningBalance.receivable)} /></div><div>Unaged payable: <MoneyText value={moneyValue(openingDetails.unagedOpeningBalance.payable)} /></div></div>
      <form onSubmit={saveOpeningDetail} className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">Control account<select name="accountId" required className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="">Select trade account</option>{controlAccounts.filter((account) => (account.controlPurpose === "trade_receivable" && ["customer", "both"].includes(partyType)) || (account.controlPurpose === "trade_payable" && ["supplier", "both"].includes(partyType))).map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}</select></label>
        <label className="text-sm">Invoice/reference<Input name="referenceNo" required maxLength={100} /></label>
        <label className="text-sm">Document date<Input name="documentDate" type="date" required /></label>
        <label className="text-sm">Due date<Input name="dueDate" type="date" required /></label>
        <label className="text-sm">Base-currency amount<Input name="amount" type="number" step="0.01" min="0.01" required /></label>
        <div className="flex items-end"><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Reconcile invoice"}</Button></div>
      </form>
      {openingDetails.data.length === 0 ? <p className="text-sm text-muted-foreground">No dated opening invoices have been reconciled.</p> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Account</th><th className="p-2">Reference</th><th className="p-2">Document date</th><th className="p-2">Due date</th><th className="p-2 text-right">Original</th><th className="p-2 text-right">Remaining</th></tr></thead><tbody>{openingDetails.data.map((detail) => <tr key={detail.id} className="border-b"><td className="p-2">{detail.account.code} — {detail.account.name}</td><td className="p-2">{detail.referenceNo}</td><td className="p-2">{new Date(detail.documentDate).toLocaleDateString()}</td><td className="p-2">{new Date(detail.dueDate).toLocaleDateString()}</td><td className="p-2 text-right"><MoneyText value={moneyValue(detail.amount)} /></td><td className="p-2 text-right"><MoneyText value={moneyValue(detail.remainingAmount)} /></td></tr>)}</tbody></table></div>}
    </section>}
  </div>;
}

function PartyBalanceCard({ label, value, icon: Icon, color, detail }: {
  label: string;
  value: number;
  icon: LucideIcon;
  color: string;
  detail?: string;
}) {
  return <div className="rounded-xl border bg-card p-4 shadow-sm">
    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg" style={{ color, backgroundColor: `${color}14` }}><Icon className="h-5 w-5" /></div>
    <div className="text-sm text-muted-foreground">{label}</div>
    <div className="mt-1 text-xl font-bold" style={{ color }}><MoneyText value={value} /></div>
    {detail && <div className="mt-1 text-xs capitalize text-muted-foreground">{detail}</div>}
  </div>;
}

function PartyProfileSkeleton() {
  return <div aria-label="Loading party profile" aria-busy="true" className="animate-pulse space-y-5 p-5">
    <div className="h-10 w-28 rounded-full bg-muted" />
    <div className="flex items-center gap-4"><div className="h-16 w-16 rounded-2xl bg-muted" /><div className="space-y-2"><div className="h-8 w-56 rounded bg-muted" /><div className="h-4 w-36 rounded bg-muted" /></div></div>
    <div className="h-12 rounded-lg bg-muted" />
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((item) => <div key={item} className="h-36 rounded-xl border bg-card" />)}</div>
    <div className="grid gap-4 lg:grid-cols-[1fr_2fr]"><div className="h-64 rounded-xl border bg-card" /><div className="h-64 rounded-xl border bg-card" /></div>
  </div>;
}

function PartyInfoRow({ label, value, icon: Icon }: { label: string; value: string; icon: LucideIcon }) {
  return <div className="grid grid-cols-[minmax(125px,0.8fr)_minmax(0,1.2fr)] items-center gap-3 py-2.5">
    <dt className="flex items-center gap-2 text-muted-foreground"><Icon className="h-4 w-4 shrink-0" />{label}</dt>
    <dd className="break-words font-medium">{value}</dd>
  </div>;
}
