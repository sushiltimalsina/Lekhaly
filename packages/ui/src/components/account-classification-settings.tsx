import * as React from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import type { BalanceSheetClass } from "../lib/balance-sheet-report-types";

type ClassificationAccount = {
  id: string;
  code: string;
  name: string;
  type: "asset" | "liability";
  isActive: boolean;
  isGroup: boolean;
  balanceSheetClass: BalanceSheetClass | null;
  inheritedClassification?: BalanceSheetClass | null;
  classification: BalanceSheetClass | null;
  source: "explicit" | "group" | null;
};

export type AccountClassifications = { canConfigure: boolean; accounts: ClassificationAccount[] };

const classes: Record<BalanceSheetClass, string> = {
  current: "Current",
  current_quick: "Current · Include in quick ratio",
  non_current: "Non-current"
};
const sources = { explicit: "set directly", group: "inherited from a group" };
const selectClass = "min-h-9 w-full rounded-lg border border-input bg-background px-2 text-sm";

export function AccountClassificationSettings({ load, update, initialAccountId, fixedAccount = false }: {
  load: () => Promise<AccountClassifications>;
  update: (id: string, classification: BalanceSheetClass | null) => Promise<unknown>;
  initialAccountId?: string;
  fixedAccount?: boolean;
}) {
  const [data, setData] = React.useState<AccountClassifications | null>(null);
  const [selectedId, setSelectedId] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const classificationId = React.useId();

  const refresh = React.useCallback(async () => {
    setError(null);
    try {
      setData(await load());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load account classifications.");
    }
  }, [load]);

  React.useEffect(() => {
    setSelectedId(initialAccountId ?? "");
    void refresh();
  }, [initialAccountId, refresh]);

  const term = search.trim().toLowerCase();
  const accounts = data?.accounts.filter((account) => (!fixedAccount || account.id === initialAccountId) && `${account.code} ${account.name}`.toLowerCase().includes(term)) ?? [];
  const account = accounts.find(({ id }) => id === selectedId) ?? (fixedAccount ? accounts[0] : accounts.find((row) => !row.isGroup && !row.classification) ?? accounts[0]);

  return <details id="account-maturity-override" className="rounded-xl border border-border bg-card">
    <summary className="cursor-pointer list-none px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">Advanced Balance Sheet maturity classification</summary>
    <div className="space-y-3 border-t border-border p-4">
    <p className="text-sm text-muted-foreground">This affects only current, quick-ratio, or non-current presentation for assets and liabilities. Financial Type and workflow account roles are separate. Use an override only when the group classification does not fit this account.</p>
    {account?.isGroup && <p className="text-sm text-muted-foreground">Changing this group’s classification also affects descendants that do not have a closer maturity classification.</p>}
    {data && !fixedAccount && <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm font-medium">Find an account or group
        <Input value={search} onChange={(event) => { setSearch(event.target.value); setSaved(false); }} disabled={saving} placeholder="Search by code or name" />
      </label>
      {account && <label className="grid gap-1 text-sm font-medium">Account or group to classify
        <select value={account.id} disabled={saving} className={selectClass} onChange={(event) => { setSelectedId(event.target.value); setSaved(false); }}>
          {accounts.map((row) => <option key={row.id} value={row.id}>{row.code} {row.name}{row.isGroup ? " (group)" : ""}{!row.isActive ? " (inactive)" : ""}</option>)}
        </select>
      </label>}
    </div>}
    {data && !account && <p className="text-sm text-muted-foreground">No matching asset or liability accounts.</p>}
    {account && <dl className="grid gap-2 rounded-lg bg-muted/30 p-3 text-sm sm:grid-cols-3">
      <div><dt className="text-muted-foreground">Inherited from group</dt><dd className="font-medium">{account.inheritedClassification ? classes[account.inheritedClassification] : "Not configured"}</dd></div>
      <div><dt className="text-muted-foreground">Override on this {account.isGroup ? "group" : "account"}</dt><dd className="font-medium">{account.balanceSheetClass ? classes[account.balanceSheetClass] : "None"}</dd></div>
      <div><dt className="text-muted-foreground">Effective classification</dt><dd className="font-medium">{account.classification ? `${classes[account.classification]} (${sources[account.source!]})` : "Unclassified"}</dd></div>
    </dl>}
    {account && data?.canConfigure && <form className="flex flex-wrap items-end gap-3" onSubmit={async (event) => {
      event.preventDefault();
      const value = new FormData(event.currentTarget).get("classification") as BalanceSheetClass | "";
      setSaving(true);
      setSaved(false);
      setError(null);
      try {
        await update(account.id, value || null);
        setSelectedId(account.id);
        setData(await load());
        setSaved(true);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not save the account classification.");
      } finally {
        setSaving(false);
      }
    }}>
      <div className="grid gap-1 text-sm font-medium">
        <label htmlFor={classificationId}>Override maturity classification</label>
        <select id={classificationId} key={`${account.id}:${account.balanceSheetClass}`} name="classification" className={selectClass} disabled={saving}
          defaultValue={account.balanceSheetClass ?? ""} onChange={() => setSaved(false)}>
          <option value="">Clear override and inherit from group</option>
          <option value="current">{classes.current}</option>
          {account.type === "asset" && <option value="current_quick">{classes.current_quick}</option>}
          <option value="non_current">{classes.non_current}</option>
        </select>
      </div>
      <Button type="submit" size="sm" disabled={saving}>Save override</Button>
    </form>}
    {account && !data?.canConfigure && <p className="text-sm text-muted-foreground">You can view this classification, but changing it requires Chart of Accounts write permission.</p>}
    {!data && !error && <p role="status" className="text-sm text-muted-foreground">Loading classifications…</p>}
    {saved && <p role="status" className="text-sm text-muted-foreground">Maturity override saved.</p>}
    {error && <div role="alert" className="flex items-center gap-2 text-sm text-destructive">{error}
      <Button type="button" size="sm" variant="outline" onClick={() => void refresh()}>Reload classifications</Button>
    </div>}
    </div>
  </details>;
}
