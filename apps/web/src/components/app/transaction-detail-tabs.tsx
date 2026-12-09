"use client";

import { FileText, ListTree, Activity } from "lucide-react";
import { cn } from "@/lib/utils";

export type TransactionDetailTab = "details" | "ledger" | "activity";

export default function TransactionDetailTabs({ active, onChange, detailsLabel = "Document Details", ledgerHref, createdAt, status, ledgerLines = [] }: { active: TransactionDetailTab; onChange: (tab: TransactionDetailTab) => void; detailsLabel?: string; ledgerHref?: string; createdAt?: string; status?: string; ledgerLines?: any[] }) {
  const tabs = [
    ["details", detailsLabel, FileText],
    ["ledger", "Ledger Entries", ListTree],
    ["activity", "Activity & Audit", Activity],
  ] as const;
  return <div className="transaction-detail-tabs w-full" data-active={active}>
  <style>{`.transaction-detail-tabs[data-active="ledger"] ~ *, .transaction-detail-tabs[data-active="activity"] ~ * { display: none; }`}</style>
  <div className="flex w-full items-center gap-1 border-b border-slate-200 dark:border-slate-800" role="tablist">
    {tabs.map(([key, label, Icon]) => <button key={key} type="button" role="tab" aria-selected={active === key} onClick={() => onChange(key)} className={cn("flex flex-1 items-center justify-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors", active === key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}><Icon className="h-4 w-4" />{label}</button>)}
  </div>
  {active === "ledger" && <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800"><div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800"><h2 className="font-semibold">Ledger Entries</h2>{ledgerHref && <a href={ledgerHref} className="rounded-lg border px-3 py-2 text-sm font-semibold text-primary">View full ledger</a>}</div><table className="w-full text-sm"><thead><tr className="border-b text-left text-xs uppercase text-muted-foreground"><th className="px-5 py-3">Account / Party</th><th className="px-5 py-3 text-right">Debit</th><th className="px-5 py-3 text-right">Credit</th><th className="px-5 py-3">Note</th></tr></thead><tbody>{ledgerLines.map((line, i) => <tr key={line.id || i} className="border-b"><td className="px-5 py-3 font-medium">{line.account?.name || line.accountName || line.party?.name || line.partyName || "Ledger account"}</td><td className="px-5 py-3 text-right text-emerald-500">{Number(line.debit || 0) ? Number(line.debit).toFixed(2) : "—"}</td><td className="px-5 py-3 text-right text-red-400">{Number(line.credit || 0) ? Number(line.credit).toFixed(2) : "—"}</td><td className="px-5 py-3 text-muted-foreground">{line.narration || line.description || line.note || "—"}</td></tr>)}{!ledgerLines.length && <tr><td colSpan={4} className="px-5 py-8 text-center text-muted-foreground">No persisted ledger entries are available.</td></tr>}</tbody></table></div>}
  {active === "activity" && <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-900/60"><h2 className="font-semibold text-foreground">Activity &amp; Audit</h2><div className="mt-3 grid gap-3 text-sm text-muted-foreground sm:grid-cols-2"><div><span className="font-medium text-foreground">Status</span><div>{status || "Unavailable"}</div></div><div><span className="font-medium text-foreground">Created</span><div>{createdAt ? new Date(createdAt).toLocaleString() : "Unavailable"}</div></div></div></div>}
  </div>;
}
