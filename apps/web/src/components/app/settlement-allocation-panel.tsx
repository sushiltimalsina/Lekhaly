"use client";

import * as React from "react";
import { Button, Input } from "@lekhaly/ui";
import { allocateVoucherBalance, listOpenVoucherBalances } from "@/lib/api/vouchers";

type Balance = {
  id: string; voucherNumber: string | null; voucherType: string; documentCurrency: string;
  remainingAmount: string; balanceSide: "debit" | "credit";
};

export function SettlementAllocationPanel({ partyId, targetVoucherId, targetType, currency }: {
  partyId: string; targetVoucherId: string; targetType: string; currency: string;
}) {
  const [balances, setBalances] = React.useState<Balance[]>([]);
  const [sourceId, setSourceId] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const load = React.useCallback(async () => {
    const result = await listOpenVoucherBalances(partyId);
    setBalances(result.data ?? []);
  }, [partyId]);
  React.useEffect(() => { void load().catch((e) => setError(e.message || "Could not load party balances")); }, [load]);

  const pairings: Record<string, string[]> = {
    sales_invoice: ["receipt", "sales_return"], sales_return: ["payment"],
    purchase: ["payment", "purchase_return"], purchase_return: ["receipt"]
  };
  const target = balances.find((row) => row.id === targetVoucherId && row.voucherType === targetType);
  const sources = balances.filter((row) => row.id !== targetVoucherId && pairings[targetType]?.includes(row.voucherType)
    && row.documentCurrency.toUpperCase() === currency.toUpperCase());
  const selected = sources.find((row) => row.id === sourceId);

  async function allocate() {
    const value = Number(amount);
    if (!selected || !target || !Number.isFinite(value) || value <= 0) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await allocateVoucherBalance(selected.id, targetVoucherId, value, crypto.randomUUID());
      setAmount("");
      await load();
      setNotice("Allocation saved. The posted cash or bank entry is unchanged; this links its party balance to this document.");
    } catch (e: any) { setError(e?.message || "Allocation failed"); }
    finally { setBusy(false); }
  }

  if (!target) return null;
  const createPath = targetType === "sales_invoice" || targetType === "purchase_return" ? "receipts" : "payments";
  const createHref = `/${createPath}/create?partyId=${encodeURIComponent(partyId)}&amount=${encodeURIComponent(target.remainingAmount)}&targetVoucherId=${encodeURIComponent(targetVoucherId)}`;
  return <section className="rounded-2xl border bg-card p-5 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="font-semibold">Settlement allocation</h2><p className="text-sm text-muted-foreground">Open balance: {currency} {Number(target.remainingAmount).toLocaleString()}</p></div>
    </div>
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto]">
      <select aria-label="Settlement or credit document" className="h-10 rounded-md border bg-background px-3 text-sm" value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
        <option value="">Choose posted receipt, payment, or credit note</option>
        {sources.map((row) => <option key={row.id} value={row.id}>{row.voucherNumber || row.id} · {row.voucherType.replace(/_/g, " ")} · {row.documentCurrency} {Number(row.remainingAmount).toLocaleString()} available</option>)}
      </select>
      <Input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={selected ? `Up to ${selected.remainingAmount}` : "Amount"} aria-label="Allocation amount" />
      <Button onClick={() => void allocate()} disabled={busy || !selected || !target || !amount}>Allocate</Button>
    </div>
    <p className="text-sm text-muted-foreground">Need to record a new settlement? <a className="font-medium text-primary underline" href={createHref}>Create a prefilled {createPath === "receipts" ? "receipt" : "payment"} draft</a>, post it, then return here to allocate it.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
  </section>;
}
