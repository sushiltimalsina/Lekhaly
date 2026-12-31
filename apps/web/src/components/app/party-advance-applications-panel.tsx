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
import { Wallet } from "lucide-react";
import { MoneyText } from "@/components/app/money";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";
import { adToBs } from "@/lib/dates/convert";
import DualDateInput from "@/components/app/dual-date-input";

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
  if (!globalThis.crypto?.randomUUID) throw new Error("Secure idempotency keys are unavailable in this client.");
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
  const [role, setRole] = useState<"customer" | "supplier">(
    party.type === "supplier" ? "supplier" : "customer"
  );
  const [advanceAccountId, setAdvanceAccountId] = useState("");
  const [applicationFormOpen, setApplicationFormOpen] = useState(false);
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
  const { dateFormat } = useDateFormat();

  useEffect(() => { setFreshParty(party); }, [party]);

  const allowedRoles: Array<"customer" | "supplier"> = party.type === "both"
    ? ["customer", "supplier"]
    : party.type === "supplier"
      ? ["supplier"]
      : ["customer"];
  const selectedRole = allowedRoles.includes(role) ? role : allowedRoles[0];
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
    setApplicationFormOpen(false);
  }, [selectedRole]);

  const advanceAccounts = useMemo(() => accounts.filter((account) =>
    account.controlPurpose === (selectedRole === "customer" ? "customer_advance" : "supplier_advance")
  ), [accounts, selectedRole]);

  useEffect(() => {
    if (advanceAccounts.length === 1) setAdvanceAccountId(advanceAccounts[0].id);
    else if (!advanceAccounts.some((account) => account.id === advanceAccountId)) setAdvanceAccountId("");
  }, [advanceAccountId, advanceAccounts]);

  const accountById = useMemo(() => new Map(accounts.map((account) => [account.id, account])), [accounts]);
  const roleAdvanceEntries = useMemo(() =>
    (freshParty.availableAdvanceEntries ?? [])
      .filter((entry) => entry.partyRole === selectedRole)
      .sort((left, right) => new Date(right.voucherDate).getTime() - new Date(left.voucherDate).getTime()),
  [freshParty.availableAdvanceEntries, selectedRole]);
  const availableSourceEntries = roleAdvanceEntries.filter((entry) => Number(entry.availableAmount) > 0);
  const roleApplications = useMemo(() => history.filter((row) => {
    const purpose = row.advanceAccount?.controlPurpose ?? accountById.get(row.advanceAccountId)?.controlPurpose;
    return purpose === (selectedRole === "customer" ? "customer_advance" : "supplier_advance");
  }), [accountById, history, selectedRole]);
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

  const aggregateAvailableAdvance = (freshParty.advanceAccountBalances ?? [])
    .filter((balance) => balance.partyRole === selectedRole)
    .reduce((sum, balance) => sum + Number(balance.availableBalance || 0), 0);
  const selectedAccountBalance = advanceAccountId
    ? freshParty.advanceAccountBalances?.find((balance) =>
      balance.accountId === advanceAccountId &&
      balance.partyRole === selectedRole
    )
    : undefined;
  const availableAdvance = selectedAccountBalance
    ? Number(selectedAccountBalance.availableBalance || 0)
    : aggregateAvailableAdvance;
  const netAdvanceTotal = roleAdvanceEntries.reduce((sum, entry) => sum + Number(entry.netAmount || 0), 0);
  const appliedAdvanceTotal = roleAdvanceEntries.reduce((sum, entry) => sum + Number(entry.appliedAmount || 0), 0);
  const outstandingTotal = targets.reduce((sum, target) => sum + target.remaining, 0);
  const formatDate = (ad: string, bs?: string | null) =>
    getDateDisplay({ ad, bs: bs ?? undefined, format: dateFormat }).primary;
  const historyDateValue = useMemo(() => ({
    ad: historyAsOf,
    bs: historyAsOf ? adToBs(historyAsOf) : "",
  }), [historyAsOf]);
  const allocations = targets
    .map((target) => ({ target, amount: Number(amounts[target.key] || 0) }))
    .filter((allocation) => allocation.amount > 0);
  const allocationTotal = allocations.reduce((sum, allocation) => sum + allocation.amount, 0);
  const unsupportedCurrencies = new Set(targets.filter((target) => target.currency !== baseCurrency).map((target) => target.currency));
  const eligibleTargets = targets.filter((target) => target.currency === baseCurrency);
  const applicationGroups = useMemo(() => {
    const groups = new Map<string, ApplicationGroup>();
    for (const row of roleApplications) {
      const key = row.applicationVoucherId || row.applicationVoucher.id;
      const group = groups.get(key) ?? { applicationVoucherId: key, rows: [] };
      group.rows.push(row);
      groups.set(key, group);
    }
    return Array.from(groups.values());
  }, [roleApplications]);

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

  const theme = selectedRole === "supplier"
    ? {
      accent: "text-orange-700 dark:text-orange-300",
      button: "bg-orange-600 text-white hover:bg-orange-700",
      card: "border-orange-200 bg-orange-50/70 dark:border-orange-900 dark:bg-orange-950/20",
    }
    : {
      accent: "text-emerald-700 dark:text-emerald-300",
      button: "bg-emerald-600 text-white hover:bg-emerald-700",
      card: "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/20",
    };

  return (
    <section className="space-y-5" aria-labelledby="advance-applications-heading">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`rounded-lg p-2 ${selectedRole === "supplier" ? "bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"}`}>
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="advance-applications-heading" className="text-lg font-semibold">Advances</h2>
            <p className="text-sm text-muted-foreground">View available advances and their invoice applications.</p>
          </div>
        </div>
      </header>

      {party.type === "both" && (
        <div role="tablist" aria-label="Party advance type" className="inline-flex rounded-lg border bg-muted/40 p-1">
          {allowedRoles.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={selectedRole === item}
              onClick={() => setRole(item)}
              className={`rounded-md px-4 py-2 text-sm font-medium transition-colors ${selectedRole === item ? (item === "supplier" ? "bg-orange-600 text-white" : "bg-emerald-600 text-white") : "text-muted-foreground hover:bg-background"}`}
            >
              {item === "supplier" ? "Vendor" : "Customer"}
            </button>
          ))}
        </div>
      )}

      {error && <div role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{error}</div>}
      {notice && <div role="status" className="rounded-md border border-green-600/30 p-3 text-sm text-green-700">{notice}</div>}

      {loading ? <p className="text-sm text-muted-foreground">Loading server balances…</p> : !baseCurrency ? (
        <p role="alert" className="text-sm text-destructive">Company base currency is unavailable.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <article className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{selectedRole === "supplier" ? "Advances paid" : "Advances received"}</p>
              <p className="mt-2 font-semibold"><MoneyText value={netAdvanceTotal} currency="" /> <span className="text-xs font-normal text-muted-foreground">{baseCurrency}</span></p>
            </article>
            <article className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">Advances applied</p>
              <p className="mt-2 font-semibold"><MoneyText value={appliedAdvanceTotal} currency="" /> <span className="text-xs font-normal text-muted-foreground">{baseCurrency}</span></p>
            </article>
            <article className={`rounded-xl border p-4 ${theme.card}`}>
              <p className={`text-sm font-medium ${theme.accent}`}>Available advance</p>
              <p className={`mt-2 font-semibold ${theme.accent}`}><MoneyText value={aggregateAvailableAdvance} currency="" /> <span className="text-xs font-normal">{baseCurrency}</span></p>
            </article>
            <article className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{selectedRole === "supplier" ? "Outstanding payable" : "Outstanding receivable"}</p>
              <p className="mt-2 font-semibold"><MoneyText value={outstandingTotal} currency="" /> <span className="text-xs font-normal text-muted-foreground">{baseCurrency}</span></p>
            </article>
          </div>

          <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="available-advances-heading">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 id="available-advances-heading" className="font-semibold">Available advances</h3>
                <p className="text-sm text-muted-foreground">Unapplied balances from posted {selectedRole === "supplier" ? "vendor payments" : "customer receipts"}.</p>
              </div>
              <Button
                type="button"
                className={theme.button}
                disabled={!applicationFormOpen && (advanceAccounts.length === 0 || aggregateAvailableAdvance <= 0 || eligibleTargets.length === 0)}
                onClick={() => setApplicationFormOpen((open) => !open)}
              >
                {applicationFormOpen ? "Close" : "Apply advance"}
              </Button>
            </div>
            {availableSourceEntries.length === 0 ? (
              <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                <p>{aggregateAvailableAdvance > 0 ? "No source-level advance vouchers are available to list." : `No available advances for this ${selectedRole === "supplier" ? "vendor" : "customer"}.`}</p>
                {aggregateAvailableAdvance > 0 && <p className="mt-1">Account balance of <MoneyText value={aggregateAvailableAdvance} currency="" /> {baseCurrency} can still be applied to eligible outstanding items.</p>}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="bg-muted/40 text-muted-foreground">
                    <tr><th className="px-4 py-3 font-medium">Date / Reference</th><th className="px-4 py-3 text-right font-medium">Original amount</th><th className="px-4 py-3 text-right font-medium">Available amount</th></tr>
                  </thead>
                  <tbody>
                    {availableSourceEntries.map((entry) => (
                      <tr key={entry.id} className="border-t">
                        <td className="px-4 py-3">
                          <div className="font-medium">{entry.voucherNumber || entry.referenceNo || "Advance"}</div>
                          <div className="text-xs text-muted-foreground">{formatDate(entry.voucherDate, entry.voucherDateBs)}</div>
                        </td>
                        <td className="px-4 py-3 text-right"><MoneyText value={Number(entry.originalAmount)} currency="" /> <span className="text-xs text-muted-foreground">{baseCurrency}</span></td>
                        <td className={`px-4 py-3 text-right font-semibold ${theme.accent}`}><MoneyText value={Number(entry.availableAmount)} currency="" /> <span className="text-xs font-normal">{baseCurrency}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {applicationFormOpen && (
            <section className={`space-y-4 rounded-xl border p-4 ${theme.card}`} aria-label="Apply advance">
              <div>
                <h3 className={`font-semibold ${theme.accent}`}>Apply advance</h3>
                <p className="text-sm text-muted-foreground">Allocate an available advance to posted invoices or opening balances.</p>
              </div>
              {advanceAccounts.length > 1 && (
                <label className="block max-w-xl text-sm">Advance account
                  <select value={advanceAccountId} onChange={(event) => setAdvanceAccountId(event.target.value)} className="mt-1 h-10 w-full rounded-md border bg-background px-3">
                    <option value="">Select advance account</option>
                    {advanceAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} — {account.name}</option>)}
                  </select>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Account-specific available balance: {selectedAccountBalance ? `${money(selectedAccountBalance.availableBalance)} ${baseCurrency}` : "select an account"}.
                  </span>
                </label>
              )}
              {advanceAccounts.length === 0 && <p role="alert" className="text-sm text-destructive">No active {selectedRole} advance account is available.</p>}
              {unsupportedCurrencies.size > 0 && <p role="status" className="text-sm text-amber-700">Applications in {Array.from(unsupportedCurrencies).join(", ")} are disabled. The backend supports company base currency ({baseCurrency}) only.</p>}
              <div className="flex flex-wrap items-end gap-4">
                <label className="block text-sm">Application date
                  <input type="date" value={voucherDate} onChange={(event) => setVoucherDate(event.target.value)} className="mt-1 h-10 rounded-md border bg-background px-3" />
                </label>
                <p className="pb-2 text-sm text-muted-foreground">Available to apply: <strong className="text-foreground"><MoneyText value={availableAdvance} currency="" /> {baseCurrency}</strong></p>
                <p className="pb-2 text-sm text-muted-foreground">Selected: <strong className="text-foreground"><MoneyText value={allocationTotal} currency="" /> {baseCurrency}</strong></p>
              </div>
              {eligibleTargets.length === 0 ? <p className="text-sm text-muted-foreground">No eligible base-currency outstanding invoices or opening balances.</p> : (
                <div className="overflow-x-auto rounded-lg border bg-card">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="bg-muted/40"><tr><th className="p-3">Outstanding item</th><th className="p-3">Currency</th><th className="p-3 text-right">Remaining outstanding</th><th className="p-3">Apply amount</th></tr></thead>
                    <tbody>{eligibleTargets.map((target) => (
                      <tr key={target.key} className="border-t">
                        <td className="p-3">{target.label}</td>
                        <td className="p-3">{target.currency}</td>
                        <td className="p-3 text-right"><MoneyText value={target.remaining} currency="" /> {baseCurrency}</td>
                        <td className="p-3"><input aria-label={`Apply amount to ${target.label}`} type="number" min="0" max={target.remaining} step="0.01" value={amounts[target.key] ?? ""} onChange={(event) => setAmounts((current) => ({ ...current, [target.key]: event.target.value }))} className="h-9 w-36 rounded-md border bg-background px-2" /></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">Posting requires voucher.post permission. Idempotency, fiscal locks, account availability, and over-allocation are enforced by the server.</p>
                <Button type="button" className={theme.button} onClick={() => void submitApplication()} disabled={submitting || loading || allocations.length === 0 || availableAdvance <= 0 || advanceAccounts.length === 0 || (advanceAccounts.length > 1 && !advanceAccountId)}>
                  {submitting ? "Applying…" : "Confirm application"}
                </Button>
              </div>
            </section>
          )}
        </>
      )}

      <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="application-history-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h3 id="application-history-heading" className="font-semibold">Application history</h3><p className="text-sm text-muted-foreground">Invoices settled by advance applications.</p></div>
          <div className="w-56">
            <DualDateInput
              label="As of"
              value={historyDateValue}
              onChange={({ ad }) => setHistoryAsOf(ad)}
              accentColor={selectedRole === "supplier" ? "bg-orange-600" : "bg-emerald-600"}
            />
          </div>
        </div>
        {historyLoading ? <p className="text-sm text-muted-foreground">Loading application history…</p> : historyError ? <p role="alert" className="text-sm text-destructive">{historyError}</p> : applicationGroups.length === 0 ? <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No voucher posted yet.</p> : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr><th className="px-4 py-3 font-medium">Invoice</th><th className="px-4 py-3 text-right font-medium">Applied amount</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Actions</th></tr>
              </thead>
              <tbody>
                {applicationGroups.map((group) => {
                  const first = group.rows[0];
                  const reversed = group.rows.some((row) => row.reversedAt || row.reversalVoucherId);
                  const groupAmount = group.rows.reduce((sum, row) => sum + Number(row.amount), 0);
                  return (
                    <tr key={group.applicationVoucherId} className="border-t align-top">
                      <td className="px-4 py-3">
                        <ul className="space-y-1">
                          {group.rows.map((row) => <li key={row.id} className="font-medium">{row.openingDetail ? `Opening invoice ${row.openingDetail.referenceNo}` : row.targetVoucher.voucherNumber || "Opening/unaged balance"}</li>)}
                        </ul>
                        <p className="mt-1 text-xs text-muted-foreground">{first.applicationVoucher.voucherNumber || "Advance application"} · {formatDate(first.applicationVoucher.voucherDate)}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium"><MoneyText value={groupAmount} currency="" /> <span className="text-xs text-muted-foreground">{baseCurrency}</span></td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${reversed ? "bg-muted text-muted-foreground" : selectedRole === "supplier" ? "bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"}`}>{reversed ? "Reversed" : "Applied"}</span>
                        {reversed && first.reversalReason && <p className="mt-2 max-w-xs text-xs text-muted-foreground">{first.reversalReason}</p>}
                      </td>
                      <td className="px-4 py-3">
                        {!reversed && (
                          <details className="max-w-xs">
                            <summary className={`cursor-pointer text-sm font-medium ${theme.accent}`}>Reverse</summary>
                            <div className="mt-2 space-y-2">
                              <label className="text-xs">Reason (8–500 characters)
                                <textarea minLength={8} maxLength={500} value={reversalReasons[group.applicationVoucherId] || ""} onChange={(event) => setReversalReasons((current) => ({ ...current, [group.applicationVoucherId]: event.target.value }))} className="mt-1 min-h-16 w-full rounded-md border bg-background p-2 text-sm" />
                              </label>
                              <Button type="button" variant="outline" disabled={pendingReversal === group.applicationVoucherId || (reversalReasons[group.applicationVoucherId] || "").trim().length < 8} onClick={() => void reverseApplication(group)}>
                                {pendingReversal === group.applicationVoucherId ? "Reversing…" : "Reverse application"}
                              </Button>
                            </div>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
