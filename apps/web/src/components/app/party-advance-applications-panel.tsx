"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { listAccounts, type AccountRecord } from "@/lib/api/accounts";
import { getCompany } from "@/lib/api/auth";
import {
  getParty,
  getPartyOpeningBalanceDetails,
  type PartyOpeningBalanceDetail,
  type PartyRecord,
} from "@/lib/api/parties";
import {
  applyPartyAdvance,
  listOpenVoucherBalances,
  listPartyAdvanceApplications,
  reversePartyAdvanceApplication,
  type PartyAdvanceApplicationRecord,
} from "@/lib/api/vouchers";
import { Button } from "@lekhaly/ui";

type Props = {
  party: PartyRecord;
  onPartyRefresh: (party: PartyRecord) => void;
};

type OpenBalance = Awaited<ReturnType<typeof listOpenVoucherBalances>>["data"][number];
type ApplicationTarget = {
  key: string;
  targetVoucherId: string;
  openingDetailId?: string;
  label: string;
  currency: string;
  remaining: number;
};
type ApplicationGroup = {
  applicationVoucherId: string;
  rows: PartyAdvanceApplicationRecord[];
};

const money = (value: number | string) =>
  Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString("en-CA");
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "The request could not be completed.";
const idempotencyKey = () => {
  if (!globalThis.crypto?.randomUUID) throw new Error("Secure idempotency keys are unavailable in this browser.");
  return globalThis.crypto.randomUUID();
};

async function loadControlAccounts(): Promise<AccountRecord[]> {
  const accounts: AccountRecord[] = [];
  for (const type of ["asset", "liability"]) {
    for (let skip = 0; ; skip += 100) {
      const page = await listAccounts({ type, isActive: true, skip, take: 100 });
      accounts.push(...page);
      if (page.length < 100) break;
    }
  }
  return accounts.filter((account) =>
    account.isActive !== false &&
    account.isPostable !== false &&
    account.controlPurpose &&
    ["trade_receivable", "trade_payable", "customer_advance", "supplier_advance"].includes(account.controlPurpose)
  );
}

export function PartyAdvanceApplicationsPanel({ party, onPartyRefresh }: Props) {
  const [freshParty, setFreshParty] = useState(party);
  const [balances, setBalances] = useState<OpenBalance[]>([]);
  const [openingDetails, setOpeningDetails] = useState<PartyOpeningBalanceDetail[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [baseCurrency, setBaseCurrency] = useState("");
  const [role, setRole] = useState<"customer" | "supplier" | "">(
    party.type === "customer" || party.type === "supplier" ? party.type : ""
  );
  const [advanceAccountId, setAdvanceAccountId] = useState("");
  const [voucherDate, setVoucherDate] = useState(today);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [pendingReversal, setPendingReversal] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [history, setHistory] = useState<PartyAdvanceApplicationRecord[]>([]);
  const [historyAsOf, setHistoryAsOf] = useState(today);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [reversalReasons, setReversalReasons] = useState<Record<string, string>>({});
  const inFlight = useRef(false);
  const applicationKey = useRef<{ fingerprint: string; key: string } | null>(null);
  const reversalKeys = useRef<Record<string, { fingerprint: string; key: string }>>({});

  useEffect(() => { setFreshParty(party); }, [party]);

  const allowedRoles: Array<"customer" | "supplier"> = party.type === "both"
    ? ["customer", "supplier"]
    : party.type === "supplier"
      ? ["supplier"]
      : ["customer"];
  const selectedRole = role && allowedRoles.includes(role) ? role : "";
  const selectedRoleLabel = selectedRole === "supplier" ? "vendor" : "customer";

  const refreshPartyData = useCallback(async () => {
    const [openBalances, details, controlAccounts, company] = await Promise.all([
      listOpenVoucherBalances(party.id),
      party.openingVoucherId
        ? getPartyOpeningBalanceDetails(party.id)
        : Promise.resolve({ data: [] as PartyOpeningBalanceDetail[] }),
      loadControlAccounts(),
      getCompany(),
    ]);
    const companyCurrency = company?.baseCurrency ?? company?.currency;
    const currency = typeof companyCurrency === "string" ? companyCurrency.trim().toUpperCase() : "";
    if (!currency) throw new Error("The company base currency could not be determined; advance applications are unavailable.");
    setBalances(openBalances.data);
    setOpeningDetails(details.data);
    setAccounts(controlAccounts);
    setBaseCurrency(currency);
    const refreshedParty = await getParty(party.id);
    setFreshParty(refreshedParty);
    onPartyRefresh(refreshedParty);
  }, [onPartyRefresh, party.id, party.openingVoucherId]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError("");
    try {
      setHistory(await listPartyAdvanceApplications(party.id, historyAsOf));
    } catch (loadError) {
      const permissionHint = loadError instanceof ApiError && loadError.status === 403
        ? " Application history requires voucher.preview permission."
        : "";
      setHistoryError(`${errorText(loadError)}${permissionHint}`);
    } finally {
      setHistoryLoading(false);
    }
  }, [historyAsOf, party.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    refreshPartyData()
      .catch((loadError) => {
        if (active) setError(errorText(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [refreshPartyData]);

  useEffect(() => { void loadHistory(); }, [loadHistory]);

  useEffect(() => {
    setAdvanceAccountId("");
    setAmounts({});
  }, [selectedRole]);

  const advanceAccounts = useMemo(() => accounts.filter((account) =>
    account.controlPurpose === (selectedRole === "customer" ? "customer_advance" : "supplier_advance")
  ), [accounts, selectedRole]);

  useEffect(() => {
    if (advanceAccounts.length === 1) setAdvanceAccountId(advanceAccounts[0].id);
    else if (!advanceAccounts.some((account) => account.id === advanceAccountId)) setAdvanceAccountId("");
  }, [advanceAccountId, advanceAccounts]);

  const accountById = useMemo(() => new Map(accounts.map((account) => [account.id, account])), [accounts]);
  const targets = useMemo<ApplicationTarget[]>(() => {
    if (!selectedRole || !baseCurrency) return [];
    const expectedSide = selectedRole === "customer" ? "debit" : "credit";
    const controlPurpose = selectedRole === "customer" ? "trade_receivable" : "trade_payable";
    const result: ApplicationTarget[] = [];
    for (const balance of balances) {
      if (balance.balanceSide !== expectedSide) continue;
      const currency = balance.documentCurrency.toUpperCase();
      const remaining = Number(balance.remainingAmount);
      if (!(remaining > 0)) continue;
      if (balance.voucherType === "opening") {
        if (accountById.get(balance.accountId)?.controlPurpose !== controlPurpose) continue;
        const details = openingDetails.filter((detail) =>
          detail.accountId === balance.accountId &&
          detail.account.controlPurpose === controlPurpose &&
          Number(detail.remainingAmount) > 0
        );
        for (const detail of details) {
          result.push({
            key: `opening-detail:${detail.id}`,
            targetVoucherId: balance.id,
            openingDetailId: detail.id,
            label: `Opening invoice · ${detail.referenceNo} · due ${detail.dueDate.slice(0, 10)}`,
            currency,
            remaining: Number(detail.remainingAmount),
          });
        }
        const unagedRemaining = Math.max(0, remaining - details.reduce((sum, detail) => sum + Number(detail.remainingAmount), 0));
        if (unagedRemaining > 0) {
          result.push({
            key: `opening-unaged:${balance.id}:${balance.accountId}`,
            targetVoucherId: balance.id,
            label: `Unaged opening balance · ${accountById.get(balance.accountId)?.name ?? "Trade control account"}`,
            currency,
            remaining: unagedRemaining,
          });
        }
      } else {
        const expectedType = selectedRole === "customer" ? "sales_invoice" : "purchase";
        if (balance.voucherType !== expectedType) continue;
        result.push({
          key: `voucher:${balance.id}`,
          targetVoucherId: balance.id,
          label: `${balance.voucherNumber || "Invoice"} · ${balance.voucherDate.slice(0, 10)}`,
          currency,
          remaining,
        });
      }
    }
    return result;
  }, [accountById, balances, baseCurrency, openingDetails, selectedRole]);

  const aggregateAvailableAdvance = selectedRole === "customer"
    ? Number(freshParty.customerAdvanceBalance || 0)
    : selectedRole === "supplier"
      ? Number(freshParty.supplierAdvanceBalance || 0)
      : 0;
  const selectedAccountBalance = advanceAccountId
    ? freshParty.advanceAccountBalances?.find((balance) =>
      balance.accountId === advanceAccountId &&
      balance.partyRole === selectedRole
    )
    : undefined;
  const availableAdvance = selectedAccountBalance
    ? Number(selectedAccountBalance.availableBalance || 0)
    : aggregateAvailableAdvance;
  const allocations = targets
    .map((target) => ({ target, amount: Number(amounts[target.key] || 0) }))
    .filter((allocation) => allocation.amount > 0);
  const allocationTotal = allocations.reduce((sum, allocation) => sum + allocation.amount, 0);
  const unsupportedCurrencies = new Set(targets.filter((target) => target.currency !== baseCurrency).map((target) => target.currency));
  const eligibleTargets = targets.filter((target) => target.currency === baseCurrency);
  const applicationGroups = useMemo(() => {
    const groups = new Map<string, ApplicationGroup>();
    for (const row of history) {
      const key = row.applicationVoucherId || row.applicationVoucher.id;
      const group = groups.get(key) ?? { applicationVoucherId: key, rows: [] };
      group.rows.push(row);
      groups.set(key, group);
    }
    return Array.from(groups.values());
  }, [history]);

  const submitApplication = async () => {
    setError("");
    setNotice("");
    if (inFlight.current) return;
    if (!selectedRole) { setError("Select customer or vendor for this party before applying advances."); return; }
    if (advanceAccounts.length === 0) { setError(`No active ${selectedRole} advance control account is configured.`); return; }
    if (advanceAccounts.length > 1 && !advanceAccountId) { setError("Select the advance account to use."); return; }
    if (!voucherDate || allocations.length === 0) { setError("Enter an application date and at least one allocation."); return; }
    if (allocations.some(({ target, amount }) => target.currency !== baseCurrency || amount > target.remaining)) {
      setError("Applications must use company base currency and cannot exceed an invoice's remaining outstanding balance.");
      return;
    }
    if (allocations.some(({ target }) => !/^\d+(?:\.\d{1,2})?$/.test(amounts[target.key] || ""))) {
      setError("Each application amount must be a positive amount with no more than two decimal places.");
      return;
    }
    if (allocationTotal > availableAdvance) {
      setError("The allocation total exceeds the available party advance balance.");
      return;
    }
    if (allocationTotal <= 0) { setError("Enter a positive allocation amount."); return; }
    const request = {
      partyId: party.id,
      partyRole: selectedRole,
      ...(advanceAccountId ? { advanceAccountId } : {}),
      voucherDate,
      allocations: allocations.map(({ target, amount }) => ({
        targetVoucherId: target.targetVoucherId,
        ...(target.openingDetailId ? { openingDetailId: target.openingDetailId } : {}),
        amount,
      })),
    };
    if (!window.confirm(`Apply ${money(allocationTotal)} ${baseCurrency} of ${selectedRoleLabel} advances to ${allocations.length} outstanding item(s)? This creates an accounting reclassification only, not a cash or bank transaction.`)) return;
    inFlight.current = true;
    setSubmitting(true);
    try {
      const fingerprint = JSON.stringify(request);
      if (applicationKey.current?.fingerprint !== fingerprint) {
        applicationKey.current = { fingerprint, key: idempotencyKey() };
      }
      await applyPartyAdvance(request, applicationKey.current.key);
      applicationKey.current = null;
      setAmounts({});
      setNotice("Advance application posted. No cash or bank transaction was created.");
      const refreshResults = await Promise.allSettled([refreshPartyData(), loadHistory()]);
      if (refreshResults.some((result) => result.status === "rejected")) {
        setError("Application posted, but refreshed balances or history could not be loaded. Refresh the party profile before continuing.");
      }
    } catch (applyError) {
      const permissionHint = applyError instanceof ApiError && applyError.status === 403
        ? " Posting this application requires voucher.post permission."
        : "";
      setError(`${errorText(applyError)}${permissionHint}`);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const reverseApplication = async (group: ApplicationGroup) => {
    const reason = (reversalReasons[group.applicationVoucherId] || "").trim();
    if (reason.length < 8 || reason.length > 500) {
      setError("Reversal reason must contain 8–500 characters.");
      return;
    }
    if (!window.confirm("Reverse this advance application? The server will validate fiscal-period locks.")) return;
    setError("");
    setPendingReversal(group.applicationVoucherId);
    try {
      const fingerprint = reason;
      if (reversalKeys.current[group.applicationVoucherId]?.fingerprint !== fingerprint) {
        reversalKeys.current[group.applicationVoucherId] = { fingerprint, key: idempotencyKey() };
      }
      await reversePartyAdvanceApplication(group.applicationVoucherId, reason, reversalKeys.current[group.applicationVoucherId].key);
      delete reversalKeys.current[group.applicationVoucherId];
      setNotice("Advance application reversed.");
      setReversalReasons((current) => ({ ...current, [group.applicationVoucherId]: "" }));
      const refreshResults = await Promise.allSettled([refreshPartyData(), loadHistory()]);
      if (refreshResults.some((result) => result.status === "rejected")) {
        setError("Application reversed, but refreshed balances or history could not be loaded. Refresh the party profile.");
      }
    } catch (reverseError) {
      const permissionHint = reverseError instanceof ApiError && reverseError.status === 403
        ? " Reversal requires voucher.post permission."
        : "";
      setError(`${errorText(reverseError)}${permissionHint}`);
    } finally {
      setPendingReversal("");
    }
  };

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5" aria-labelledby="advance-applications-heading">
      <div>
        <h2 id="advance-applications-heading" className="text-lg font-semibold">Advance applications</h2>
        <p className="text-sm text-muted-foreground">Apply customer or vendor advances to posted outstanding invoices or opening balances. Balances are validated by the server.</p>
      </div>
      {error && <div role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{error}</div>}
      {notice && <div role="status" className="rounded-md border border-green-600/30 p-3 text-sm text-green-700">{notice}</div>}
      {loading ? <p className="text-sm text-muted-foreground">Loading server balances…</p> : (
        <div className="space-y-4">
          {!baseCurrency ? <p role="alert" className="text-sm text-destructive">Company base currency is unavailable.</p> : (
            <>
              {party.type === "both" && (
                <label className="block text-sm">Apply role
                  <select value={role} onChange={(event) => setRole(event.target.value as "customer" | "supplier" | "")} className="mt-1 h-10 w-full rounded-md border bg-background px-3">
                    <option value="">Select customer or vendor</option>
                    <option value="customer">Customer</option>
                    <option value="supplier">Vendor</option>
                  </select>
                </label>
              )}
              {selectedRole && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-md border p-3">
                      <div className="text-xs text-muted-foreground">Available {selectedRole} advances</div>
                      <strong>{money(availableAdvance)} {baseCurrency}</strong>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {selectedAccountBalance
                          ? `${selectedAccountBalance.accountCode} — ${selectedAccountBalance.accountName} (account-specific)`
                          : `Aggregate server balance: ${money(aggregateAvailableAdvance)} ${baseCurrency}`}
                      </p>
                    </div>
                    <div className="rounded-md border p-3"><div className="text-xs text-muted-foreground">Unaged opening balance</div><strong>{money(selectedRole === "customer" ? party.unagedOpeningReceivableBalance || 0 : party.unagedOpeningPayableBalance || 0)} {baseCurrency}</strong></div>
                    <div className="rounded-md border p-3"><div className="text-xs text-muted-foreground">Selected allocations</div><strong>{money(allocationTotal)} {baseCurrency}</strong></div>
                    <div className="rounded-md border p-3"><div className="text-xs text-muted-foreground">Advance remaining after allocation</div><strong>{money(availableAdvance - allocationTotal)} {baseCurrency}</strong></div>
                  </div>
                  {advanceAccounts.length > 1 && (
                    <label className="block text-sm">Advance account
                      <select value={advanceAccountId} onChange={(event) => setAdvanceAccountId(event.target.value)} className="mt-1 h-10 w-full rounded-md border bg-background px-3">
                        <option value="">Select advance account</option>
                        {advanceAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}
                      </select>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        Account-specific available balance: {selectedAccountBalance ? `${money(selectedAccountBalance.availableBalance)} ${baseCurrency}` : "select an account"}.
                        {" "}Aggregate party advance balance: {money(aggregateAvailableAdvance)} {baseCurrency}.
                      </span>
                    </label>
                  )}
                  {advanceAccounts.length === 0 && <p role="alert" className="text-sm text-destructive">No active {selectedRole} advance account is available.</p>}
                  {unsupportedCurrencies.size > 0 && <p role="status" className="text-sm text-amber-700">Applications in {Array.from(unsupportedCurrencies).join(", ")} are disabled. The backend supports company base currency ({baseCurrency}) only.</p>}
                  <label className="block max-w-xs text-sm">Application date
                    <input type="date" value={voucherDate} onChange={(event) => setVoucherDate(event.target.value)} className="mt-1 h-10 w-full rounded-md border bg-background px-3" />
                  </label>
                  {eligibleTargets.length === 0 ? <p className="text-sm text-muted-foreground">No eligible base-currency outstanding invoices or opening balances.</p> : (
                    <div className="overflow-x-auto rounded-md border">
                      <table className="w-full min-w-[640px] text-left text-sm">
                        <thead className="bg-muted/50"><tr><th className="p-3">Outstanding item</th><th className="p-3">Currency</th><th className="p-3">Remaining invoice outstanding</th><th className="p-3">Apply amount</th></tr></thead>
                        <tbody>{eligibleTargets.map((target) => (
                          <tr key={target.key} className="border-t">
                            <td className="p-3">{target.label}</td>
                            <td className="p-3">{target.currency}</td>
                            <td className="p-3">{money(target.remaining)}</td>
                            <td className="p-3"><input aria-label={`Apply amount to ${target.label}`} type="number" min="0" max={target.remaining} step="0.01" value={amounts[target.key] ?? ""} onChange={(event) => setAmounts((current) => ({ ...current, [target.key]: event.target.value }))} className="h-9 w-36 rounded-md border bg-background px-2" /></td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  )}
                  <Button onClick={() => void submitApplication()} disabled={submitting || loading || allocations.length === 0 || availableAdvance <= 0 || advanceAccounts.length === 0 || (advanceAccounts.length > 1 && !advanceAccountId)}>
                    {submitting ? "Applying…" : "Confirm advance application"}
                  </Button>
                  <p className="text-xs text-muted-foreground">Posting requires voucher.post permission. Duplicate submissions are guarded with an idempotency key. Fiscal locks, account availability, and over-allocation are enforced by the server.</p>
                </>
              )}
            </>
          )}
        </div>
      )}
      <div className="space-y-3 border-t pt-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h3 className="font-medium">Application history</h3><p className="text-xs text-muted-foreground">History requires voucher.preview permission.</p></div>
          <label className="text-sm">As of
            <input type="date" value={historyAsOf} onChange={(event) => setHistoryAsOf(event.target.value)} className="ml-2 h-9 rounded-md border bg-background px-2" />
          </label>
        </div>
        {historyLoading ? <p className="text-sm text-muted-foreground">Loading application history…</p> : historyError ? <p role="alert" className="text-sm text-destructive">{historyError}</p> : applicationGroups.length === 0 ? <p className="text-sm text-muted-foreground">No advance applications found.</p> : (
          <div className="space-y-3">{applicationGroups.map((group) => {
            const first = group.rows[0];
            const reversed = group.rows.some((row) => row.reversedAt || row.reversalVoucherId);
            return <article key={group.applicationVoucherId} className="space-y-2 rounded-md border p-3">
              <div className="flex flex-wrap justify-between gap-2 text-sm"><strong>{first.applicationVoucher.voucherNumber || "Advance application"}</strong><span>{first.applicationVoucher.voucherDate.slice(0, 10)} · {first.applicationVoucher.status}</span></div>
              <ul className="list-inside list-disc text-sm">{group.rows.map((row) => <li key={row.id}>{row.openingDetail ? `Opening invoice ${row.openingDetail.referenceNo}` : row.targetVoucher.voucherNumber || "Opening/unaged balance"} — {money(row.amount)} {baseCurrency}</li>)}</ul>
              {reversed ? <p className="text-xs text-muted-foreground">Reversed{first.reversalReason ? `: ${first.reversalReason}` : ""}</p> : (
                <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                  <label className="text-xs">Reversal reason (8–500 characters)
                    <textarea minLength={8} maxLength={500} value={reversalReasons[group.applicationVoucherId] || ""} onChange={(event) => setReversalReasons((current) => ({ ...current, [group.applicationVoucherId]: event.target.value }))} className="mt-1 min-h-16 w-full rounded-md border bg-background p-2 text-sm" />
                  </label>
                  <Button variant="outline" className="self-end" disabled={pendingReversal === group.applicationVoucherId || (reversalReasons[group.applicationVoucherId] || "").trim().length < 8} onClick={() => void reverseApplication(group)}>
                    {pendingReversal === group.applicationVoucherId ? "Reversing…" : "Reverse application"}
                  </Button>
                </div>
              )}
            </article>;
          })}</div>
        )}
      </div>
    </section>
  );
}
