"use client";

import * as React from "react";
import { FileText, type LucideIcon } from "lucide-react";
import { MoneyText } from "@/components/app/money";
import { cn } from "@/lib/utils";

const accents = {
  emerald: {
    selected: "border-emerald-500 ring-1 ring-emerald-500/30",
    idle: "hover:border-emerald-400 dark:hover:border-emerald-700",
    icon: "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/20",
  },
  orange: {
    selected: "border-orange-500 ring-1 ring-orange-500/30",
    idle: "hover:border-orange-400 dark:hover:border-orange-700",
    icon: "bg-orange-50 text-orange-600 dark:bg-orange-900/20",
  },
  rose: {
    selected: "border-rose-500 ring-1 ring-rose-500/30",
    idle: "hover:border-rose-400 dark:hover:border-rose-700",
    icon: "bg-rose-50 text-rose-600 dark:bg-rose-900/20",
  },
  sky: {
    selected: "border-sky-500 ring-1 ring-sky-500/30",
    idle: "hover:border-sky-400 dark:hover:border-sky-700",
    icon: "bg-sky-50 text-sky-600 dark:bg-sky-900/20",
  },
  blue: {
    selected: "border-blue-500 ring-1 ring-blue-500/30",
    idle: "hover:border-blue-400 dark:hover:border-blue-700",
    icon: "bg-blue-50 text-blue-600 dark:bg-blue-900/20",
  },
  amber: {
    selected: "border-amber-500 ring-1 ring-amber-500/30",
    idle: "hover:border-amber-400 dark:hover:border-amber-700",
    icon: "bg-amber-50 text-amber-600 dark:bg-amber-900/20",
  },
  green: {
    selected: "border-green-600 ring-1 ring-green-600/30",
    idle: "hover:border-green-500 dark:hover:border-green-700",
    icon: "bg-green-50 text-green-700 dark:bg-green-900/20",
  },
} as const;

type Props = {
  totalLabel: string;
  total: number;
  recordCount: number;
  draftCount: number;
  activeStatus: string;
  onSelectAll: () => void;
  onSelectDrafts: () => void;
  accent: keyof typeof accents;
  totalIcon: LucideIcon;
};

export default function RegisterSummaryCards({
  totalLabel,
  total,
  recordCount,
  draftCount,
  activeStatus,
  onSelectAll,
  onSelectDrafts,
  accent,
  totalIcon: TotalIcon,
}: Props) {
  const tone = accents[accent];
  const cardClass = "text-left bg-white dark:bg-slate-900/50 p-5 rounded-2xl border shadow-sm flex items-center justify-between transition-colors";

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <button type="button" onClick={onSelectAll} aria-pressed={activeStatus === "all"} className={cn(cardClass, activeStatus === "all" ? tone.selected : `border-slate-100 dark:border-slate-800 ${tone.idle}`)}>
        <div className="flex flex-col">
          <span className="text-[10px] uppercase font-black tracking-widest text-slate-400">{totalLabel}</span>
          <span className="text-xl font-black text-slate-900 dark:text-white mt-1"><MoneyText value={total} /></span>
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-2">Total Records: {recordCount}</span>
        </div>
        <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center", tone.icon)}>
          <TotalIcon className="h-5 w-5" />
        </div>
      </button>
      <button type="button" onClick={onSelectDrafts} aria-pressed={activeStatus === "draft"} className={cn(cardClass, activeStatus === "draft" ? tone.selected : `border-slate-100 dark:border-slate-800 ${tone.idle}`)}>
        <div className="flex flex-col">
          <span className="text-[10px] uppercase font-black tracking-widest text-slate-400">Pending Drafts</span>
          <span className="text-xl font-black text-slate-900 dark:text-white mt-1">{draftCount}</span>
        </div>
        <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center", tone.icon)}>
          <FileText className="h-5 w-5" />
        </div>
      </button>
    </div>
  );
}
