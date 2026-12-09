"use client";

import { FileText, ListTree, Activity } from "lucide-react";
import { cn } from "@/lib/utils";

export type TransactionDetailTab = "details" | "ledger" | "activity";

export default function TransactionDetailTabs({ active, onChange, detailsLabel = "Document Details", ledgerHref, createdAt, status }: { active: TransactionDetailTab; onChange: (tab: TransactionDetailTab) => void; detailsLabel?: string; ledgerHref?: string; createdAt?: string; status?: string }) {
  const tabs = [
    ["details", detailsLabel, FileText],
    ["ledger", "Ledger Entries", ListTree],
    ["activity", "Activity & Audit", Activity],
  ] as const;
  return <div className="w-full">
  <div className="flex w-full items-center gap-1 border-b border-slate-200 dark:border-slate-800" role="tablist">
    {tabs.map(([key, label, Icon]) => <button key={key} type="button" role="tab" aria-selected={active === key} onClick={() => onChange(key)} className={cn("flex flex-1 items-center justify-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors", active === key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}><Icon className="h-4 w-4" />{label}</button>)}
  </div>
  {active === "ledger" && <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-900/60"><div className="flex items-center justify-between"><div><h2 className="font-semibold text-foreground">Ledger Entries</h2><p className="mt-1 text-sm text-muted-foreground">Open the persisted accounting lines for this transaction.</p></div>{ledgerHref && <a href={ledgerHref} className="rounded-lg border px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/10">View full ledger</a>}</div></div>}
  {active === "activity" && <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-900/60"><h2 className="font-semibold text-foreground">Activity &amp; Audit</h2><div className="mt-3 grid gap-3 text-sm text-muted-foreground sm:grid-cols-2"><div><span className="font-medium text-foreground">Status</span><div>{status || "Unavailable"}</div></div><div><span className="font-medium text-foreground">Created</span><div>{createdAt ? new Date(createdAt).toLocaleString() : "Unavailable"}</div></div></div></div>}
  </div>;
}
