import * as React from "react";
import { Button } from "./ui/button";
import type { ReportingFramework } from "../lib/balance-sheet-report-types";

const frameworks: Record<ReportingFramework, string> = {
  nfrs: "NFRS",
  nfrs_sme: "NFRS for SMEs",
  nas_me: "NAS for Micro Entities",
  nas_npo: "NAS for Not-for-Profit Organizations"
};

export function CompanyAccountingSettings({ framework, canConfigure, onSave }: {
  framework: ReportingFramework | null;
  canConfigure: boolean;
  onSave: (framework: ReportingFramework) => Promise<void>;
}) {
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  return <section id="company-accounting-settings" className="space-y-3 rounded-xl border border-border bg-card p-4 sm:p-5">
    <h2 className="text-lg font-semibold">Company Accounting Settings</h2>
    {canConfigure ? <form className="flex flex-wrap items-end gap-3" onSubmit={async (event) => {
      event.preventDefault();
      const value = new FormData(event.currentTarget).get("framework") as ReportingFramework;
      setSaving(true);
      setError(null);
      setSaved(false);
      try {
        await onSave(value);
        setSaved(true);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not save the reporting framework.");
      } finally {
        setSaving(false);
      }
    }}>
      <label className="grid gap-1 text-sm font-medium">
        Reporting framework
        <select key={framework ?? "unset"} name="framework" defaultValue={framework ?? ""} required disabled={saving}
          onChange={() => setSaved(false)} className="min-h-9 rounded-lg border border-input bg-background px-2 text-sm">
          <option value="" disabled>Select a framework</option>
          {Object.entries(frameworks).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
      <Button type="submit" size="sm" disabled={saving}>Save framework</Button>
    </form> : <p className="text-sm text-muted-foreground">Reporting framework · {framework ? frameworks[framework] : "Not configured"}</p>}
    {saved && <p role="status" className="text-sm text-muted-foreground">Reporting framework saved.</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>;
}
