"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import PageHeader from "@/components/app/page-header";
import { Button, Input } from "@lekhaly/ui";
import { getParty, getPartyStatement, PartyRecord, updateParty } from "@/lib/api/parties";
import { MoneyText } from "@/components/app/money";

type Statement = { partyName: string; from: string | null; to: string; receivable: { openingBalance: string | number; closingBalance: string | number } | null; payable: { openingBalance: string | number; closingBalance: string | number } | null; movements: Array<{ date: string; voucherNumber: string | null; voucherType: string; description: string; type: string; debit: string | number; credit: string | number; balance: string | number }> };
const moneyValue = (value: string | number | null | undefined) => Number(value ?? 0);

export default function PartyProfilePage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [party, setParty] = React.useState<PartyRecord | null>(null);
  const [statement, setStatement] = React.useState<Statement | null>(null);
  const [editing, setEditing] = React.useState(false);
  const [busy, setBusy] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState(new Date().toISOString().slice(0, 10));

  const refresh = React.useCallback(async () => {
    setBusy(true); setError("");
    try { setParty(await getParty(id)); } catch (e) { setError(e instanceof Error ? e.message : "Could not load party."); }
    finally { setBusy(false); }
  }, [id]);
  React.useEffect(() => { void refresh(); }, [refresh]);
  const loadStatement = async () => {
    setError("");
    try { setStatement(await getPartyStatement(id, { from: from || undefined, to: to || undefined })); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load statement."); }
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
      });
      setParty(updated); setEditing(false); setNotice("Party details saved.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save party."); }
    finally { setSaving(false); }
  };

  if (busy) return <div className="p-8 text-muted-foreground">Loading party…</div>;
  if (!party) return <div role="alert" className="p-8 text-destructive">{error || "Party not found."}<Button variant="outline" className="ml-3" onClick={() => void refresh()}>Retry</Button></div>;
  return <div className="space-y-5">
    <PageHeader title={party.name} description={`${party.type ?? "Party"} · ${party.isActive === false ? "Inactive" : "Active"}`} actions={<div className="flex gap-2"><Button variant="outline" onClick={() => { setEditing((value) => !value); setStatement(null); }}>{editing ? "Cancel edit" : "Edit"}</Button><Button onClick={() => { setEditing(false); void loadStatement(); }}>Statement</Button></div>} />
    {error && <div role="alert" className="text-sm text-destructive">{error}</div>}{notice && <div role="status" className="text-sm text-green-700">{notice}</div>}
    {editing ? <form onSubmit={save} className="grid gap-4 rounded-xl border bg-card p-5 md:grid-cols-2">
      <label className="text-sm">Name<Input name="name" required minLength={2} defaultValue={party.name} /></label>
      <label className="text-sm">Role<select name="type" defaultValue={party.type ?? "customer"} className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="customer">Customer</option><option value="supplier">Supplier</option><option value="both">Customer and supplier</option></select></label>
      <label className="text-sm">Email<Input name="email" type="email" defaultValue={party.email ?? ""} /></label><label className="text-sm">Phone<Input name="phone" defaultValue={party.phone ?? ""} /></label>
      <label className="text-sm md:col-span-2">Address<Input name="address" defaultValue={party.address ?? ""} /></label>
      <label className="text-sm">PAN<Input name="panNumber" defaultValue={party.panNumber ?? party.pan ?? ""} /></label><label className="text-sm">VAT number<Input name="vatNumber" defaultValue={party.vatNumber ?? ""} /></label>
      <div className="md:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button></div>
    </form> : <div className="grid gap-3 rounded-xl border bg-card p-5 sm:grid-cols-2"><div>Email: {party.email || "—"}</div><div>Phone: {party.phone || "—"}</div><div>Address: {party.address || "—"}</div><div>PAN: {party.panNumber ?? party.pan ?? "—"}</div><div>VAT: {party.vatNumber || "—"}</div><div>Tax status: {party.taxRegistrationStatus || "Unknown"}</div></div>}
    {statement && <section className="space-y-4 rounded-xl border bg-card p-5"><div className="flex flex-wrap items-end gap-3"><label className="text-sm">From<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label><label className="text-sm">To<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label><Button variant="outline" onClick={() => void loadStatement()}>Refresh statement</Button></div>
      <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg border p-3">Trade receivable: opening <MoneyText value={moneyValue(statement.receivable?.openingBalance)} /> · closing <MoneyText value={moneyValue(statement.receivable?.closingBalance)} /></div><div className="rounded-lg border p-3">Trade payable: opening <MoneyText value={moneyValue(statement.payable?.openingBalance)} /> · closing <MoneyText value={moneyValue(statement.payable?.closingBalance)} /></div></div>
      {statement.movements.length === 0 ? <p className="py-6 text-center text-muted-foreground">No posted trade-control movements in this period.</p> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Date</th><th className="p-2">Reference</th><th className="p-2">Description</th><th className="p-2">Role</th><th className="p-2 text-right">Debit</th><th className="p-2 text-right">Credit</th><th className="p-2 text-right">Balance</th></tr></thead><tbody>{statement.movements.map((m, index) => <tr className="border-b" key={`${m.voucherNumber}-${index}`}><td className="p-2">{new Date(m.date).toLocaleDateString()}</td><td className="p-2">{m.voucherNumber || m.voucherType}</td><td className="p-2">{m.description}</td><td className="p-2 capitalize">{m.type}</td><td className="p-2 text-right"><MoneyText value={moneyValue(m.debit)} /></td><td className="p-2 text-right"><MoneyText value={moneyValue(m.credit)} /></td><td className="p-2 text-right"><MoneyText value={moneyValue(m.balance)} /></td></tr>)}</tbody></table></div>}
    </section>}
  </div>;
}
