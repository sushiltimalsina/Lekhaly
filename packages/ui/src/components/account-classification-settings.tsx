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
  classification: BalanceSheetClass | null;
  source: "explicit" | "group" | "purpose" | null;
};

export type AccountClassifications = { canConfigure: boolean; accounts: ClassificationAccount[] };

const classes: Record<BalanceSheetClass, string> = {
  current: "Current",
  current_quick: "Current · Include in quick ratio",
  non_current: "Non-current"
};
const sources = { explicit: "set directly", group: "inherited from a group", purpose: "from accounting purpose" };
const selectClass = "min-h-9 w-full rounded-lg border border-input bg-background px-2 text-sm";

export function AccountClassificationSettings({ load, update }: {
  load: () => Promise<AccountClassifications>;
  update: (id: string, classification: BalanceSheetClass | null) => Promise<unknown>;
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
    setSelectedId(new URLSearchParams(window.location.search).get("classify") ?? "");
    void refresh();
  }, [refresh]);

  const term = search.trim().toLowerCase();
  const accounts = data?.accounts.filter((account) => `${account.code} ${account.name}`.toLowerCase().includes(term)) ?? [];
  const account = accounts.find(({ id }) => id === selectedId) ?? accounts.find((row) => !row.isGroup && !row.classification) ?? accounts[0];

  return <section id="account-classification" className="space-y-3 rounded-xl border border-border bg-card p-4">
    <h2 className="font-semibold">Current and non-current classification</h2>
    <p className="text-sm text-muted-foreground">Set a classification on a group to apply it to its accounts. Set an override on an individual account when it needs a different classification.</p>
    {data && <div className="grid gap-3 sm:grid-cols-2">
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
    {account && <p className="text-sm text-muted-foreground">Effective classification · {account.classification ? classes[account.classification] : "Unclassified"}{account.source && ` (${sources[account.source]})`}</p>}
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
        <label htmlFor={classificationId}>{account.isGroup ? "Group classification" : "Account classification"}</label>
        <select id={classificationId} key={`${account.id}:${account.balanceSheetClass}`} name="classification" className={selectClass} disabled={saving}
          defaultValue={account.balanceSheetClass ?? ""} onChange={() => setSaved(false)}>
          <option value="">Automatic (group or accounting purpose)</option>
          <option value="current">{classes.current}</option>
          {account.type === "asset" && <option value="current_quick">{classes.current_quick}</option>}
          <option value="non_current">{classes.non_current}</option>
        </select>
      </div>
      <Button type="submit" size="sm" disabled={saving}>Save classification</Button>
    </form>}
    {!data && !error && <p role="status" className="text-sm text-muted-foreground">Loading classifications…</p>}
    {saved && <p role="status" className="text-sm text-muted-foreground">Classification saved.</p>}
    {error && <div role="alert" className="flex items-center gap-2 text-sm text-destructive">{error}
      <Button type="button" size="sm" variant="outline" onClick={() => void refresh()}>Reload classifications</Button>
    </div>}
  </section>;
}
