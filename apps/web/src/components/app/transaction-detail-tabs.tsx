"use client";

import { FileText, ListTree, Activity } from "lucide-react";
import { cn } from "@/lib/utils";

export type TransactionDetailTab = "details" | "ledger" | "activity";

export default function TransactionDetailTabs({ active, onChange, detailsLabel = "Document Details" }: { active: TransactionDetailTab; onChange: (tab: TransactionDetailTab) => void; detailsLabel?: string }) {
  const tabs = [
    ["details", detailsLabel, FileText],
    ["ledger", "Ledger Entries", ListTree],
    ["activity", "Activity & Audit", Activity],
  ] as const;
  return <div className="flex w-full items-center gap-1 border-b border-slate-200 dark:border-slate-800" role="tablist">
    {tabs.map(([key, label, Icon]) => <button key={key} type="button" role="tab" aria-selected={active === key} onClick={() => onChange(key)} className={cn("flex flex-1 items-center justify-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors", active === key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}><Icon className="h-4 w-4" />{label}</button>)}
  </div>;
}
