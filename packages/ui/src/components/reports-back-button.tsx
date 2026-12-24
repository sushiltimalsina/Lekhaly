"use client";

import * as React from "react";
import { ArrowLeft, ChevronDown, LayoutDashboard, type LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";
import { getReportCategoryTheme } from "../lib/report-category-themes";
import type { ReportCategory } from "../lib/report-registry";

export function ReportsBackButton({
  onBack,
  onDestination,
  destinationLabel = "Go to Dashboard",
  destinationIcon: DestinationIcon = LayoutDashboard,
  reportCategory,
}: {
  onBack: () => void;
  onDestination: () => void;
  destinationLabel?: string;
  destinationIcon?: LucideIcon;
  reportCategory?: ReportCategory;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const reportTheme = reportCategory ? getReportCategoryTheme(reportCategory) : undefined;

  React.useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  return (
    <div
      ref={ref}
      className="relative inline-flex flex-col items-start"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <div
        className="inline-flex h-9 overflow-hidden rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-800 shadow-sm transition-all dark:border-zinc-700 dark:bg-zinc-900 dark:text-slate-200"
        style={reportTheme ? { borderColor: reportTheme.background } : undefined}
      >
        <button type="button" onClick={onBack} className={cn("inline-flex items-center gap-2 pl-3.5 pr-2 hover:bg-muted", reportTheme ? "" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-400")} style={reportTheme ? { color: reportTheme.background } : undefined}>
          <ArrowLeft className="h-3.5 w-3.5" />Back
        </button>
        <button type="button" aria-label="Show Back Options" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)} className={cn("inline-flex items-center border-l border-slate-200 px-2.5 hover:bg-muted dark:border-zinc-700", reportTheme ? "" : "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-400")} style={reportTheme ? { color: reportTheme.background, borderColor: reportTheme.background } : undefined}>
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>

      <div
        className={cn(
          "w-[220px] overflow-hidden transition-[max-height,opacity,transform] duration-300 ease-out",
          open ? "max-h-20 translate-y-0 opacity-100" : "pointer-events-none max-h-0 -translate-y-2 opacity-0"
        )}
      >
        <div className="pt-1.5">
          <div role="menu" className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-1 shadow-2xl shadow-slate-900/10 dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); onDestination(); }}
              className={cn("flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-xs font-bold transition-colors hover:bg-muted", reportTheme ? "" : "text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-blue-950/40 dark:hover:text-blue-400")}
              style={reportTheme ? { color: reportTheme.background } : undefined}
            >
              <DestinationIcon className="h-4 w-4 shrink-0" />
              <span>{destinationLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
