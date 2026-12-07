"use client";

import * as React from "react";
import { Button, Input } from "@lekhaly/ui";
import { allocateVoucherBalance, listOpenVoucherBalances, listVoucherAllocations, reverseVoucherAllocation } from "@/lib/api/vouchers";
import { getPartyOpeningBalanceDetails, PartyOpeningBalanceDetail } from "@/lib/api/parties";

type Balance = {
  id: string; accountId: string; voucherNumber: string | null; voucherType: string; documentCurrency: string;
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
  const [sourceAllocations, setSourceAllocations] = React.useState<Awaited<ReturnType<typeof listVoucherAllocations>>>([]);
  const [reassignmentId, setReassignmentId] = React.useState("");
  const [reversalReason, setReversalReason] = React.useState("");
  const load = React.useCallback(async () => {
    const result = await listOpenVoucherBalances(partyId);
    setBalances(result.data ?? []);
  }, [partyId]);
  React.useEffect(() => { void load().catch((e) => setError(e.message || "Could not load party balances")); }, [load]);
  React.useEffect(() => {
    if (!sourceId) { setSourceAllocations([]); return; }
    void listVoucherAllocations(sourceId)
      .then(setSourceAllocations)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load allocation history."));
  }, [sourceId]);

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
      await allocateVoucherBalance(selected.id, targetVoucherId, value, crypto.randomUUID(), {
        ...(reassignmentId ? { reassignmentOfAllocationId: reassignmentId } : {})
      });
      setAmount("");
      setReassignmentId("");
      await load();
      setNotice("Allocation saved. The posted cash or bank entry is unchanged; this links its party balance to this document.");
    } catch (e: any) { setError(e?.message || "Allocation failed"); }
    finally { setBusy(false); }
  }

  async function reverse(allocationId: string) {
    if (!selected || reversalReason.trim().length < 8) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await reverseVoucherAllocation(selected.id, allocationId, reversalReason.trim(), crypto.randomUUID());
      setReversalReason("");
      setReassignmentId(allocationId);
      setSourceAllocations(await listVoucherAllocations(selected.id));
      await load();
      setNotice("Allocation reversed with an audit reason. Choose the replacement target and allocate the released balance.");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not reverse allocation."); }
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
    {selected && sourceAllocations.filter((row) => row.sourceVoucherId === selected.id).length > 0 && <div className="space-y-2 border-t pt-3">
      <div className="text-sm font-medium">Allocation history for selected settlement</div>
      {sourceAllocations.filter((row) => row.sourceVoucherId === selected.id).map((allocation) => <div key={allocation.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>{allocation.targetVoucher.voucherNumber} · {Number(allocation.amount).toLocaleString()}{allocation.openingDetail ? ` · ${allocation.openingDetail.referenceNo}` : ""}{allocation.reversedAt ? ` · reversed (${allocation.reversalReason || "no reason"})` : ""}</span>
        {!allocation.reversedAt && <div className="flex gap-2"><Input aria-label={`Reason to reverse ${allocation.id}`} value={reversalReason} onChange={(event) => setReversalReason(event.target.value)} placeholder="Reversal reason (8+ chars)" /><Button variant="outline" disabled={busy || reversalReason.trim().length < 8} onClick={() => void reverse(allocation.id)}>Reverse</Button></div>}
      </div>)}
      {sourceAllocations.some((row) => row.sourceVoucherId === selected.id && row.reversedAt) && <label className="block text-sm">Reassign reversed allocation<select className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={reassignmentId} onChange={(event) => setReassignmentId(event.target.value)}><option value="">Not a reassignment</option>{sourceAllocations.filter((row) => row.sourceVoucherId === selected.id && row.reversedAt).map((row) => <option key={row.id} value={row.id}>{row.targetVoucher.voucherNumber} · {Number(row.amount).toLocaleString()} reversed</option>)}</select></label>}
    </div>}
    <p className="text-sm text-muted-foreground">Need to record a new settlement? <a className="font-medium text-primary underline" href={createHref}>Create a prefilled {createPath === "receipts" ? "receipt" : "payment"} draft</a>, post it, then return here to allocate it.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
  </section>;
}

function OpeningAccountAllocationCard({ target, balances, details, onSaved }: {
  target: Balance & { accountId: string };
  balances: Balance[];
  details: PartyOpeningBalanceDetail[];
  onSaved: () => Promise<void>;
}) {
  const [sourceId, setSourceId] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [mode, setMode] = React.useState<"automatic" | "explicit" | "unaged">("automatic");
  const [detailId, setDetailId] = React.useState("");
  const [detailAmount, setDetailAmount] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const sources = balances.filter((row) =>
    row.id !== target.id && row.accountId === target.accountId &&
    row.balanceSide !== target.balanceSide &&
    (target.balanceSide === "debit" ? ["receipt", "sales_return"] : ["payment", "purchase_return"]).includes(row.voucherType)
  );
  const selectedSource = sources.find((row) => row.id === sourceId);
  const eligibleDetails = details.filter((detail) => detail.accountId === target.accountId && Number(detail.remainingAmount) > 0);
  const selectedDetail = eligibleDetails.find((detail) => detail.id === detailId);

  async function allocate() {
    const total = Number(amount);
    const invoiceAmount = Number(detailAmount);
    if (!selectedSource || !Number.isFinite(total) || total <= 0) return;
    if (mode === "explicit" && (!selectedDetail || !Number.isFinite(invoiceAmount) || invoiceAmount <= 0 || invoiceAmount > total)) {
      setError("Choose an open invoice and enter a positive invoice allocation no greater than the settlement amount.");
      return;
    }
    setBusy(true); setError("");
    try {
      await allocateVoucherBalance(selectedSource.id, target.id, total, crypto.randomUUID(), {
        allocationMode: mode,
        ...(mode === "explicit" ? { detailAllocations: [{ detailId, amount: invoiceAmount }] } : {})
      });
      setAmount(""); setDetailAmount(""); setDetailId("");
      await onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not allocate opening settlement."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-3 rounded-lg border p-4">
    <div><h3 className="font-medium">{target.voucherNumber || "Opening balance"} · {target.accountId}</h3><p className="text-sm text-muted-foreground">Remaining: {target.documentCurrency} {Number(target.remainingAmount).toLocaleString()}</p></div>
    <div className="grid gap-3 md:grid-cols-2">
      <label className="text-sm">Settlement<select aria-label={`Settlement for ${target.accountId}`} className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={sourceId} onChange={(event) => setSourceId(event.target.value)}><option value="">Choose posted receipt, payment, or credit</option>{sources.map((row) => <option key={row.id} value={row.id}>{row.voucherNumber || row.id} · {row.voucherType.replace(/_/g, " ")} · {row.documentCurrency} {Number(row.remainingAmount).toLocaleString()}</option>)}</select></label>
      <label className="text-sm">Settlement amount<Input aria-label={`Settlement amount for ${target.accountId}`} type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
      <label className="text-sm">Allocation method<select className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}><option value="automatic">FIFO by oldest due date</option><option value="explicit">Choose invoice first</option><option value="unaged">Unaged opening balance</option></select></label>
      {mode === "explicit" && <>
        <label className="text-sm">Invoice<select className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={detailId} onChange={(event) => setDetailId(event.target.value)}><option value="">Choose open invoice</option>{eligibleDetails.map((detail) => <option key={detail.id} value={detail.id}>{detail.referenceNo} · due {new Date(detail.dueDate).toLocaleDateString()} · {Number(detail.remainingAmount).toLocaleString()} remaining</option>)}</select></label>
        <label className="text-sm">Amount applied to invoice<Input type="number" min="0.01" step="0.01" value={detailAmount} onChange={(event) => setDetailAmount(event.target.value)} /></label>
      </>}
    </div>
    {mode === "automatic" && <p className="text-xs text-muted-foreground">The settlement applies to open opening invoices by oldest due date; any remainder reduces the unaged balance.</p>}
    {mode === "explicit" && <p className="text-xs text-muted-foreground">The selected amount applies to this invoice first; any remainder reduces the unaged balance.</p>}
    <Button onClick={() => void allocate()} disabled={busy || !selectedSource || !amount}>{busy ? "Allocating…" : "Allocate settlement"}</Button>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}

function OpeningAllocationHistoryRow({ allocation, onChanged }: {
  allocation: Awaited<ReturnType<typeof listVoucherAllocations>>[number];
  onChanged: () => Promise<void>;
}) {
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  async function reverse() {
    if (reason.trim().length < 8) return;
    setBusy(true); setError("");
    try {
      await reverseVoucherAllocation(allocation.sourceVoucherId, allocation.id, reason.trim(), crypto.randomUUID());
      await onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not reverse opening settlement."); }
    finally { setBusy(false); }
  }
  return <div className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm">
    <span>{allocation.sourceVoucher.voucherNumber} → {allocation.targetVoucher.voucherNumber} · {Number(allocation.amount).toLocaleString()}{allocation.openingDetail ? ` · ${allocation.openingDetail.referenceNo}` : ""}{allocation.reversedAt ? ` · reversed (${allocation.reversalReason || "no reason"})` : ""}</span>
    {!allocation.reversedAt && <div className="flex gap-2"><Input aria-label={`Reason to reverse ${allocation.id}`} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reversal reason (8+ chars)" /><Button variant="outline" disabled={busy || reason.trim().length < 8} onClick={() => void reverse()}>Reverse</Button></div>}
    {error && <p role="alert" className="w-full text-destructive">{error}</p>}
  </div>;
}

export function OpeningBalanceSettlementPanel({ partyId, openingVoucherId }: {
  partyId: string;
  openingVoucherId: string;
}) {
  const [balances, setBalances] = React.useState<Array<Balance & { accountId: string }>>([]);
  const [details, setDetails] = React.useState<PartyOpeningBalanceDetail[]>([]);
  const [allocations, setAllocations] = React.useState<Awaited<ReturnType<typeof listVoucherAllocations>>>([]);
  const [error, setError] = React.useState("");
  const load = React.useCallback(async () => {
    const [balanceResult, detailResult, allocationResult] = await Promise.all([
      listOpenVoucherBalances(partyId),
      getPartyOpeningBalanceDetails(partyId),
      listVoucherAllocations(openingVoucherId)
    ]);
    setBalances(balanceResult.data);
    setDetails(detailResult.data);
    setAllocations(allocationResult);
  }, [partyId, openingVoucherId]);
  React.useEffect(() => { void load().catch((e) => setError(e instanceof Error ? e.message : "Could not load opening settlements.")); }, [load]);
  if (!balances.length && !error) return null;
  return <section className="space-y-4 rounded-2xl border bg-card p-5">
    <div><h2 className="font-semibold">Opening balance settlements</h2><p className="text-sm text-muted-foreground">Allocations only reconcile posted balances; they do not create new GL, revenue, expense, or VAT entries.</p></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {balances.filter((row) => row.id === openingVoucherId).map((target) => <OpeningAccountAllocationCard key={target.accountId} target={target} balances={balances} details={details} onSaved={load} />)}
    {allocations.length > 0 && <div><h3 className="mb-2 text-sm font-medium">Opening settlement audit history</h3>{allocations.map((allocation) => <OpeningAllocationHistoryRow key={allocation.id} allocation={allocation} onChanged={load} />)}</div>}
  </section>;
}
