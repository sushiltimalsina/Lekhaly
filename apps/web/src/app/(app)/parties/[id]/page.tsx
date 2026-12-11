"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import PageHeader from "@/components/app/page-header";
import { Button, Input } from "@lekhaly/ui";
import { getParty, getPartyAging, getPartyDuplicates, getPartyOpeningBalanceDetails, getPartyStatement, PartyDuplicateWarning, PartyOpeningBalanceDetail, PartyRecord, postPartyOpeningBalance, reconcilePartyOpeningBalanceDetails, updateParty } from "@/lib/api/parties";
import { AccountRecord, listAccounts } from "@/lib/api/accounts";
import { MoneyText } from "@/components/app/money";
import { OpeningBalanceSettlementPanel } from "@/components/app/settlement-allocation-panel";
import { PartyAdvanceApplicationsPanel } from "@/components/app/party-advance-applications-panel";
import { getCompany } from "@/lib/api/auth";
import { getCurrencySettings } from "@/lib/store/ui";

type Statement = { partyId?: string; partyName: string; from: string | null; to: string; receivable: { openingBalance: string | number; closingBalance: string | number; unagedOpeningBalance: string | number } | null; payable: { openingBalance: string | number; closingBalance: string | number; unagedOpeningBalance: string | number } | null; movements: Array<{ date: string; voucherNumber: string | null; voucherType: string; description: string; type: string; debit: string | number; credit: string | number; balance: string | number }> };
type Aging = { asOf: string; receivable: { totals: Record<string, string | number>; unagedOpeningBalance: string | number; controlBalance: string | number; unappliedCreditTotal: string | number }; payable: { totals: Record<string, string | number>; unagedOpeningBalance: string | number; controlBalance: string | number; unappliedCreditTotal: string | number } };
const moneyValue = (value: string | number | null | undefined) => Number(value ?? 0);

function partyStatementCsv(statement: Statement, partyName: string) {
  const escape = (value: unknown, numeric = false) => {
    let text = String(value ?? "");
    if (!numeric && /^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const row = (values: unknown[], numericColumns: number[] = []) =>
    values.map((value, index) => escape(value, numericColumns.includes(index))).join(",");
  const rows = [
    row(["Party statement", partyName]),
    row(["From", statement.from || ""]),
    row(["To", statement.to]),
    "",
    row(["Role", "Opening balance", "Unaged opening balance", "Closing balance"]),
    row(["Trade receivable", statement.receivable?.openingBalance, statement.receivable?.unagedOpeningBalance, statement.receivable?.closingBalance], [1, 2, 3]),
    row(["Trade payable", statement.payable?.openingBalance, statement.payable?.unagedOpeningBalance, statement.payable?.closingBalance], [1, 2, 3]),
    "",
    row(["Date", "Reference", "Description", "Role", "Debit", "Credit", "Balance"]),
    ...statement.movements.map((movement) => row([
      movement.date.slice(0, 10), movement.voucherNumber || movement.voucherType,
      movement.description, movement.type, movement.debit, movement.credit, movement.balance
    ], [4, 5, 6]))
  ];
  return rows.join("\r\n");
}

export default function PartyProfilePage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [party, setParty] = React.useState<PartyRecord | null>(null);
  const [duplicateWarnings, setDuplicateWarnings] = React.useState<PartyDuplicateWarning[]>([]);
  const [duplicateError, setDuplicateError] = React.useState("");
  const [statement, setStatement] = React.useState<Statement | null>(null);
  const [aging, setAging] = React.useState<Aging | null>(null);
  const [agingAsOf, setAgingAsOf] = React.useState(new Date().toISOString().slice(0, 10));
  const [editing, setEditing] = React.useState(false);
  const [busy, setBusy] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [opening, setOpening] = React.useState(false);
  const [openingDetailsOpen, setOpeningDetailsOpen] = React.useState(false);
  const [openingDetails, setOpeningDetails] = React.useState<{
    unagedOpeningBalance: { receivable: string | number; payable: string | number };
    data: PartyOpeningBalanceDetail[];
  } | null>(null);
  const [counterpartAccounts, setCounterpartAccounts] = React.useState<AccountRecord[]>([]);
  const [controlAccounts, setControlAccounts] = React.useState<AccountRecord[]>([]);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState(new Date().toISOString().slice(0, 10));

  const refresh = React.useCallback(async () => {
    setBusy(true); setError("");
    try { setParty(await getParty(id)); } catch (e) { setError(e instanceof Error ? e.message : "Could not load party."); }
    finally { setBusy(false); }
  }, [id]);
  React.useEffect(() => { void refresh(); }, [refresh]);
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
    void listAccounts({ isActive: true, take: 1000 })
      .then((accounts) => setCounterpartAccounts(accounts.filter((account) =>
        account.isPostable && !account.isGroup && account.controlPurpose === "general" &&
        ["asset", "liability", "equity"].includes(account.type))))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load opening-balance accounts."));
  }, [opening]);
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
    )).catch(() => setControlAccounts([]));
  }, [editing, openingDetailsOpen]);
  const loadOpeningDetails = async () => {
    setError("");
    try { setOpeningDetails(await getPartyOpeningBalanceDetails(id)); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load opening invoice details."); }
  };
  const loadStatement = async () => {
    setError("");
    try { setStatement(await getPartyStatement(id, { from: from || undefined, to: to || undefined })); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load statement."); }
  };
  const exportStatement = () => {
    if (!statement || !party) return;
    const csv = partyStatementCsv(statement, party.name);
    const fileName = `${party.name.replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "").toLowerCase() || "party"}_statement.csv`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  const exportStatementPdf = async () => {
    if (!statement || !party) return;
    setError("");
    try {
      const [{ default: jsPDF }, { default: autoTable }, company] = await Promise.all([
        import("jspdf"),
        import("jspdf-autotable"),
        getCompany().catch(() => null),
      ]);
      const doc = new jsPDF({ unit: "pt", format: "a4" });
      const ui = getCurrencySettings();
      const companyName = company?.name || company?.companyName || "Company";
      const companyAddress = [company?.address, company?.tole, company?.localLevel, company?.district, company?.province].filter(Boolean).join(", ");
      const currency = company?.baseCurrency || ui.currencyCode || "NPR";
      const partyIdentity = [party.address, party.panNumber ?? party.pan, party.vatNumber].filter(Boolean).join(" · ");
      doc.setFontSize(16);
      doc.text(companyName, 40, 40);
      doc.setFontSize(9);
      if (companyAddress) doc.text(companyAddress, 40, 54);
      doc.setFontSize(13);
      doc.text("Party Statement", 40, 82);
      doc.setFontSize(9);
      doc.text(`Party: ${party.name}`, 40, 98);
      if (partyIdentity) doc.text(partyIdentity, 40, 112);
      doc.text(`Period: ${statement.from ? statement.from.slice(0, 10) : "Opening"} to ${statement.to.slice(0, 10)} · Currency: ${currency}`, 40, 126);
      autoTable(doc, {
        startY: 142,
        head: [["Role", "Opening balance", "Unaged opening balance", "Closing balance"]],
        body: [
          ["Trade receivable", Number(statement.receivable?.openingBalance ?? 0).toFixed(2), Number(statement.receivable?.unagedOpeningBalance ?? 0).toFixed(2), Number(statement.receivable?.closingBalance ?? 0).toFixed(2)],
          ["Trade payable", Number(statement.payable?.openingBalance ?? 0).toFixed(2), Number(statement.payable?.unagedOpeningBalance ?? 0).toFixed(2), Number(statement.payable?.closingBalance ?? 0).toFixed(2)],
        ],
        styles: { fontSize: 8 },
        headStyles: { fillColor: [31, 41, 55] },
      });
      autoTable(doc, {
        startY: ((doc as any).lastAutoTable?.finalY || 220) + 18,
        head: [["Date", "Reference", "Description", "Role", "Debit", "Credit", "Balance"]],
        body: statement.movements.map((movement) => [
          movement.date.slice(0, 10),
          movement.voucherNumber || movement.voucherType,
          movement.description,
          movement.type,
          Number(movement.debit).toFixed(2),
          Number(movement.credit).toFixed(2),
          Number(movement.balance).toFixed(2),
        ]),
        styles: { fontSize: 8 },
        headStyles: { fillColor: [31, 41, 55] },
      });
      const fileName = `${party.name.replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "").toLowerCase() || "party"}_statement.pdf`;
      doc.save(fileName);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not export statement PDF.");
    }
  };
  const loadAging = async () => {
    setError("");
    try { setAging(await getPartyAging(id, { asOf: agingAsOf || undefined })); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load aging."); }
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

  if (busy) return <div className="p-8 text-muted-foreground">Loading party…</div>;
  if (!party) return <div role="alert" className="p-8 text-destructive">{error || "Party not found."}<Button variant="outline" className="ml-3" onClick={() => void refresh()}>Retry</Button></div>;
  return <div className="space-y-5">
    <PageHeader title={party.name} description={`${party.type ?? "Party"} · ${party.isActive === false ? "Inactive" : "Active"}`} actions={<div className="flex gap-2"><Button variant="outline" onClick={() => { setEditing((value) => !value); setStatement(null); setOpening(false); }}>{editing ? "Cancel edit" : "Edit"}</Button><Button variant="outline" disabled={Boolean(party.openingVoucherId)} onClick={() => { setEditing(false); setStatement(null); setOpening((value) => !value); }}>{party.openingVoucherId ? "Opening posted" : "Opening balance"}</Button>{party.openingVoucherId && <Button variant="outline" onClick={() => { const next = !openingDetailsOpen; setOpeningDetailsOpen(next); if (next) void loadOpeningDetails(); }}>Opening invoices</Button>}<Button variant="outline" onClick={() => { setEditing(false); setOpening(false); void loadAging(); }}>Aging</Button><Button onClick={() => { setEditing(false); setOpening(false); void loadStatement(); }}>Statement</Button></div>} />
    {error && <div role="alert" className="text-sm text-destructive">{error}</div>}{notice && <div role="status" className="text-sm text-green-700">{notice}</div>}
    {duplicateError && <div role="alert" className="text-sm text-destructive">Could not check for possible duplicate parties: {duplicateError}</div>}
    {duplicateWarnings.length > 0 && <section role="status" className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4"><h2 className="font-medium">Possible duplicate records</h2><p className="mt-1 text-sm text-muted-foreground">Review these matches before creating related records. No records are merged automatically.</p><ul className="mt-2 list-inside list-disc text-sm">{duplicateWarnings.map((warning) => <li key={warning.id}>{warning.name} ({warning.type}) — matches {warning.reasons.join(", ")}</li>)}</ul></section>}
    {party.creditLimit != null && moneyValue(party.tradeReceivableBalance) > moneyValue(party.creditLimit) && <div role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 text-sm">Trade receivable credit limit exceeded by <MoneyText value={moneyValue(party.tradeReceivableBalance) - moneyValue(party.creditLimit)} />. Opening receivables are included in exposure.</div>}
    {editing ? <form onSubmit={save} className="grid gap-4 rounded-xl border bg-card p-5 md:grid-cols-2">
      <label className="text-sm">Name<Input name="name" required minLength={2} defaultValue={party.name} /></label>
      <label className="text-sm">Role<select name="type" defaultValue={party.type ?? "customer"} className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="customer">Customer</option><option value="supplier">Supplier</option><option value="both">Customer and supplier</option></select></label>
      <label className="text-sm">Email<Input name="email" type="email" defaultValue={party.email ?? ""} /></label><label className="text-sm">Phone<Input name="phone" defaultValue={party.phone ?? ""} /></label>
      <label className="text-sm md:col-span-2">Address<Input name="address" defaultValue={party.address ?? ""} /></label>
      <label className="text-sm">PAN<Input name="panNumber" defaultValue={party.panNumber ?? party.pan ?? ""} /></label><label className="text-sm">VAT number<Input name="vatNumber" defaultValue={party.vatNumber ?? ""} /></label>
      <label className="text-sm">Tax registration<select name="taxRegistrationStatus" defaultValue={party.taxRegistrationStatus ?? "unknown"} className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="unknown">Unknown</option><option value="vat_registered">VAT registered</option><option value="pan_registered">PAN registered</option><option value="unregistered_business">Unregistered business</option><option value="unregistered_individual">Unregistered individual</option><option value="foreign">Foreign</option></select></label>
      <label className="text-sm">Credit days<Input name="creditDays" type="number" min="0" max="3650" defaultValue={party.creditDays ?? ""} /></label>
      <label className="text-sm">Credit limit<Input name="creditLimit" type="number" min="0" step="0.01" defaultValue={party.creditLimit ?? ""} /></label>
      <label className="text-sm">Related-party type<select name="relatedPartyType" defaultValue={party.relatedPartyType ?? "none"} className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="none">None / not disclosed</option><option value="subsidiary">Subsidiary</option><option value="associate">Associate</option><option value="joint_venture">Joint venture</option><option value="key_management">Key management</option><option value="close_family">Close family</option><option value="other">Other</option></select></label>
      <label className="text-sm">Relationship from<Input name="relatedPartyFrom" type="date" defaultValue={party.relatedPartyFrom?.slice(0, 10) ?? ""} /></label>
      <label className="text-sm">Relationship to<Input name="relatedPartyTo" type="date" defaultValue={party.relatedPartyTo?.slice(0, 10) ?? ""} /></label>
      {["customer", "both"].includes(party.type ?? "customer") && <label className="text-sm">Trade receivable account<select name="receivableAccountId" defaultValue={party.receivableAccountId ?? ""} className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="">Use company default</option>{controlAccounts.filter((account) => account.controlPurpose === "trade_receivable").map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}</select></label>}
      {["supplier", "both"].includes(party.type ?? "supplier") && <label className="text-sm">Trade payable account<select name="payableAccountId" defaultValue={party.payableAccountId ?? ""} className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="">Use company default</option>{controlAccounts.filter((account) => account.controlPurpose === "trade_payable").map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}</select></label>}
      <div className="md:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button></div>
    </form> : <><div className="grid gap-3 rounded-xl border bg-card p-5 sm:grid-cols-2"><div>Email: {party.email || "—"}</div><div>Phone: {party.phone || "—"}</div><div>Address: {party.address || "—"}</div><div>PAN: {party.panNumber ?? party.pan ?? "—"}</div><div>VAT: {party.vatNumber || "—"}</div><div>Tax status: {party.taxRegistrationStatus || "Unknown"}</div><div>Credit days: {party.creditDays ?? "—"}</div><div>Credit limit: {party.creditLimit ?? "—"}</div><div>Related party: {party.relatedPartyType ?? "none"}{party.relatedPartyFrom ? ` from ${party.relatedPartyFrom.slice(0, 10)}` : ""}{party.relatedPartyTo ? ` to ${party.relatedPartyTo.slice(0, 10)}` : ""}</div></div>
      <div className="grid gap-3 rounded-xl border bg-card p-5 sm:grid-cols-2 lg:grid-cols-4">
        <div><div className="text-xs text-muted-foreground">Trade receivable</div><MoneyText value={moneyValue(party.tradeReceivableBalance)} /></div>
        <div><div className="text-xs text-muted-foreground">Trade payable</div><MoneyText value={moneyValue(party.tradePayableBalance)} /></div>
        <div><div className="text-xs text-muted-foreground">Net exposure</div><MoneyText value={moneyValue(party.netFinancialExposure)} /></div>
        <div><div className="text-xs text-muted-foreground">Financial position</div><div className="font-medium">{party.financialPosition?.replace(/_/g, " ") ?? "net zero"}</div></div>
        <div><div className="text-xs text-muted-foreground">Customer advance</div><MoneyText value={moneyValue(party.customerAdvanceBalance)} /></div>
        <div><div className="text-xs text-muted-foreground">Supplier advance</div><MoneyText value={moneyValue(party.supplierAdvanceBalance)} /></div>
        <div><div className="text-xs text-muted-foreground">Unaged opening receivable</div><MoneyText value={moneyValue(party.unagedOpeningReceivableBalance)} /></div>
        <div><div className="text-xs text-muted-foreground">Unaged opening payable</div><MoneyText value={moneyValue(party.unagedOpeningPayableBalance)} /></div>
        <div><div className="text-xs text-muted-foreground">Overdue receivable</div><MoneyText value={moneyValue(party.overdueReceivable)} /></div>
        <div><div className="text-xs text-muted-foreground">Overdue payable</div><MoneyText value={moneyValue(party.overduePayable)} /></div>
      </div>
      {party.openDocuments && party.openDocuments.length > 0 && <div className="rounded-xl border bg-card p-5"><div className="mb-3 font-medium">Open documents</div><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Document</th><th className="p-2">Date</th><th className="p-2">Due</th><th className="p-2 text-right">Outstanding</th></tr></thead><tbody>{party.openDocuments.map((document) => <tr className="border-b" key={document.id}><td className="p-2">{document.invoiceNo || document.type}</td><td className="p-2">{new Date(document.date).toLocaleDateString()}</td><td className="p-2">{document.dueDate ? new Date(document.dueDate).toLocaleDateString() : "—"}{document.overdue ? " (Overdue)" : ""}</td><td className="p-2 text-right"><MoneyText value={moneyValue(document.outstanding)} /></td></tr>)}</tbody></table></div></div>}
    </>}
    {aging && <section className="space-y-4 rounded-xl border bg-card p-5"><div className="flex flex-wrap items-end gap-3"><div className="font-medium">As-of aging</div><label className="text-sm">As of<Input type="date" value={agingAsOf} onChange={(event) => setAgingAsOf(event.target.value)} /></label><Button variant="outline" onClick={() => void loadAging()}>Refresh aging</Button></div><div className="grid gap-3 md:grid-cols-2">{(["receivable", "payable"] as const).map((kind) => <div className="rounded-lg border p-3" key={kind}><div className="mb-2 font-medium capitalize">{kind}</div><div className="grid grid-cols-2 gap-2 text-sm">{[["Current", "current"], ["1–30 days", "1_30"], ["31–60 days", "31_60"], ["61–90 days", "61_90"], ["Over 90 days", "over_90"], ["Undated", "undated"]].map(([label, key]) => <div key={key}>{label}: <MoneyText value={moneyValue(aging[kind].totals[key])} /></div>)}</div><div className="mt-3 grid gap-1 border-t pt-2 text-sm"><div>Unaged opening balance: <MoneyText value={moneyValue(aging[kind].unagedOpeningBalance)} /></div><div>Gross control balance: <MoneyText value={moneyValue(aging[kind].controlBalance)} /></div><div>Unapplied credits: <MoneyText value={moneyValue(aging[kind].unappliedCreditTotal)} /></div></div></div>)}</div></section>}
    {opening && <form onSubmit={saveOpeningBalance} className="grid gap-4 rounded-xl border bg-card p-5 md:grid-cols-2">
      <label className="text-sm">Opening date<Input name="openingDate" type="date" required /></label>
      <label className="text-sm">Reference<Input name="referenceNo" required maxLength={100} /></label>
      <label className="text-sm">Currency<Input name="currency" defaultValue="NPR" minLength={3} maxLength={3} /></label>
      <label className="text-sm">Exchange rate<Input name="exchangeRate" type="number" step="0.00000001" min="0.00000001" defaultValue="1" required /></label>
      <label className="text-sm md:col-span-2">Opening trial-balance counterpart<select name="counterpartAccountId" required className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="">Select balance-sheet account</option>{counterpartAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}</select></label>
      {["customer", "both"].includes(party.type ?? "customer") && <><label className="text-sm">Trade receivable amount<Input name="receivableAmount" type="number" step="0.01" min="0" defaultValue="0" /></label><label className="text-sm">Customer advance amount<Input name="customerAdvanceAmount" type="number" step="0.01" min="0" defaultValue="0" /></label></>}
      {["supplier", "both"].includes(party.type ?? "supplier") && <><label className="text-sm">Trade payable amount<Input name="payableAmount" type="number" step="0.01" min="0" defaultValue="0" /></label><label className="text-sm">Supplier advance amount<Input name="supplierAdvanceAmount" type="number" step="0.01" min="0" defaultValue="0" /></label></>}
      <div className="md:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Posting…" : "Post opening balance"}</Button></div>
    </form>}
    {openingDetailsOpen && party.openingVoucherId && openingDetails && <section className="space-y-4 rounded-xl border bg-card p-5">
      <div><h2 className="font-semibold">Opening invoice details</h2><p className="text-sm text-muted-foreground">Amounts are in company base currency. Reconciliation only splits the posted opening balance; it does not create GL, revenue, expense, or VAT entries.</p></div>
      <div className="grid gap-3 sm:grid-cols-2 text-sm"><div>Unaged receivable: <MoneyText value={moneyValue(openingDetails.unagedOpeningBalance.receivable)} /></div><div>Unaged payable: <MoneyText value={moneyValue(openingDetails.unagedOpeningBalance.payable)} /></div></div>
      <form onSubmit={saveOpeningDetail} className="grid gap-3 md:grid-cols-2">
        <label className="text-sm">Control account<select name="accountId" required className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="">Select trade account</option>{controlAccounts.filter((account) => (account.controlPurpose === "trade_receivable" && ["customer", "both"].includes(party.type ?? "customer")) || (account.controlPurpose === "trade_payable" && ["supplier", "both"].includes(party.type ?? "customer"))).map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}</select></label>
        <label className="text-sm">Invoice/reference<Input name="referenceNo" required maxLength={100} /></label>
        <label className="text-sm">Document date<Input name="documentDate" type="date" required /></label>
        <label className="text-sm">Due date<Input name="dueDate" type="date" required /></label>
        <label className="text-sm">Base-currency amount<Input name="amount" type="number" step="0.01" min="0.01" required /></label>
        <div className="flex items-end"><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Reconcile invoice"}</Button></div>
      </form>
      {openingDetails.data.length === 0 ? <p className="text-sm text-muted-foreground">No dated opening invoices have been reconciled.</p> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Account</th><th className="p-2">Reference</th><th className="p-2">Document date</th><th className="p-2">Due date</th><th className="p-2 text-right">Original</th><th className="p-2 text-right">Remaining</th></tr></thead><tbody>{openingDetails.data.map((detail) => <tr key={detail.id} className="border-b"><td className="p-2">{detail.account.code} — {detail.account.name}</td><td className="p-2">{detail.referenceNo}</td><td className="p-2">{new Date(detail.documentDate).toLocaleDateString()}</td><td className="p-2">{new Date(detail.dueDate).toLocaleDateString()}</td><td className="p-2 text-right"><MoneyText value={moneyValue(detail.amount)} /></td><td className="p-2 text-right"><MoneyText value={moneyValue(detail.remainingAmount)} /></td></tr>)}</tbody></table></div>}
    </section>}
    {party.openingVoucherId && <OpeningBalanceSettlementPanel partyId={id} openingVoucherId={party.openingVoucherId} />}
    <PartyAdvanceApplicationsPanel party={party} onPartyRefresh={setParty} />
    {statement && <section className="space-y-4 rounded-xl border bg-card p-5"><div className="flex flex-wrap items-end gap-3"><label className="text-sm">From<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label><label className="text-sm">To<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label><Button variant="outline" onClick={() => void loadStatement()}>Refresh statement</Button><Button variant="outline" onClick={exportStatement}>Export CSV</Button><Button variant="outline" onClick={() => void exportStatementPdf()}>Export PDF</Button></div>
      <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg border p-3">Trade receivable: opening <MoneyText value={moneyValue(statement.receivable?.openingBalance)} /> · closing <MoneyText value={moneyValue(statement.receivable?.closingBalance)} /><div className="mt-1 text-xs text-muted-foreground">Unaged opening balance: <MoneyText value={moneyValue(statement.receivable?.unagedOpeningBalance)} /></div></div><div className="rounded-lg border p-3">Trade payable: opening <MoneyText value={moneyValue(statement.payable?.openingBalance)} /> · closing <MoneyText value={moneyValue(statement.payable?.closingBalance)} /><div className="mt-1 text-xs text-muted-foreground">Unaged opening balance: <MoneyText value={moneyValue(statement.payable?.unagedOpeningBalance)} /></div></div></div>
      {statement.movements.length === 0 ? <p className="py-6 text-center text-muted-foreground">No posted trade-control movements in this period.</p> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Date</th><th className="p-2">Reference</th><th className="p-2">Description</th><th className="p-2">Role</th><th className="p-2 text-right">Debit</th><th className="p-2 text-right">Credit</th><th className="p-2 text-right">Balance</th></tr></thead><tbody>{statement.movements.map((m, index) => <tr className="border-b" key={`${m.voucherNumber}-${index}`}><td className="p-2">{new Date(m.date).toLocaleDateString()}</td><td className="p-2">{m.voucherNumber || m.voucherType}</td><td className="p-2">{m.description}</td><td className="p-2 capitalize">{m.type}</td><td className="p-2 text-right"><MoneyText value={moneyValue(m.debit)} /></td><td className="p-2 text-right"><MoneyText value={moneyValue(m.credit)} /></td><td className="p-2 text-right"><MoneyText value={moneyValue(m.balance)} /></td></tr>)}</tbody></table></div>}
    </section>}
  </div>;
}
