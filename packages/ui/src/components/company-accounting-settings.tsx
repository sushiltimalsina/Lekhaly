import * as React from "react";
import { BookOpen, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "./ui/button";
import type { ReportingFramework } from "../lib/balance-sheet-report-types";

const frameworks: Record<ReportingFramework, string> = {
  nfrs: "NFRS",
  nfrs_sme: "NFRS for SMEs",
  nas_me: "NAS for Micro Entities",
  nas_npo: "NAS for Not-for-Profit Organizations"
};

const frameworkDescriptions: Record<ReportingFramework, string> = {
  nfrs: "For entities applying Nepal Financial Reporting Standards.",
  nfrs_sme: "For eligible small and medium sized entities.",
  nas_me: "For micro entities applying Nepal Accounting Standards.",
  nas_npo: "For not-for-profit organizations."
};

export function CompanyAccountingSettings({ framework, canConfigure, onSave }: {
  framework: ReportingFramework | null;
  canConfigure: boolean;
  onSave: (framework: ReportingFramework) => Promise<void>;
}) {
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const [expanded, setExpanded] = React.useState(false);
  const [selectedFramework, setSelectedFramework] = React.useState<ReportingFramework | null>(framework);
  React.useEffect(() => setSelectedFramework(framework), [framework]);

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedFramework) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await onSave(selectedFramework);
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the reporting framework.");
    } finally {
      setSaving(false);
    }
  };

  return <section id="company-accounting-settings" className="glass-card overflow-hidden rounded-xl">
    <header className="flex items-center justify-between gap-4 p-4 sm:p-5">
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        {expanded ? <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground" /> : <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />}
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><BookOpen className="h-5 w-5" /></span>
        <span className="min-w-0"><span className="block text-lg font-semibold">Company Accounting Settings</span><span className="mt-1 block text-sm text-muted-foreground">Choose the financial reporting framework used for company reports.</span></span>
      </button>
      {canConfigure && <Button type="submit" form="company-accounting-settings-form" size="sm" disabled={saving || !selectedFramework || !expanded}>{saving ? "Saving…" : "Save Framework"}</Button>}
    </header>
    {expanded && <div className="space-y-4 border-t border-border px-4 py-4 sm:px-5">
      {canConfigure ? <form id="company-accounting-settings-form" className="space-y-3" onSubmit={save}>
        <fieldset disabled={saving} className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Select the reporting framework</legend>
          <div role="radiogroup" aria-label="Reporting framework" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {Object.entries(frameworks).map(([code, name]) => {
              const value = code as ReportingFramework;
              const selected = selectedFramework === value;
              return <button key={code} type="button" role="radio" aria-checked={selected} onClick={() => { setSelectedFramework(value); setSaved(false); }}
                className={`min-h-24 rounded-xl border p-3 text-left transition-colors ${selected ? "border-primary bg-primary/10 ring-1 ring-primary" : "border-border bg-background hover:border-primary/50"}`}>
                <span className="flex items-center justify-between gap-2 font-semibold">{name}<span className={`grid h-5 w-5 place-items-center rounded-full border text-xs ${selected ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50"}`}>{selected ? "✓" : ""}</span></span>
                <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{frameworkDescriptions[value]}</span>
              </button>;
            })}
          </div>
        </fieldset>
        {framework && <p className="text-xs text-muted-foreground">Current framework: {frameworks[framework]}</p>}
      </form> : <p className="text-sm text-muted-foreground">Reporting framework · {framework ? frameworks[framework] : "Not configured"}</p>}
      {saved && <p role="status" className="text-sm text-muted-foreground">Reporting framework saved.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>}
  </section>;
}
