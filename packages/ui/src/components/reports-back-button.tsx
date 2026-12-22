"use client";

import * as React from "react";
import { ArrowLeft, ChevronDown, FileText, type LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";

export function ReportsBackButton({
  onBack,
  onDestination,
  destinationLabel = "Back to Reports",
  destinationIcon: DestinationIcon = FileText,
}: {
  onBack: () => void;
  onDestination: () => void;
  destinationLabel?: string;
  destinationIcon?: LucideIcon;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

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
      <div className="inline-flex h-9 overflow-hidden rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-800 shadow-sm transition-all hover:border-blue-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-slate-200">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-2 pl-3.5 pr-2 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-400">
          <ArrowLeft className="h-3.5 w-3.5" />Back
        </button>
        <button type="button" aria-label="Show Back Options" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="inline-flex items-center border-l border-slate-200 px-2.5 hover:bg-blue-50 hover:text-blue-700 dark:border-zinc-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-400">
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
              className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-xs font-bold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-blue-950/40 dark:hover:text-blue-400"
            >
              <DestinationIcon className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <span>{destinationLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
