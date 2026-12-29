"use client";

import * as React from "react";
import { ArrowLeft, ChevronDown, LayoutDashboard, PanelsTopLeft, type LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";
import { getReportCategoryTheme } from "../lib/report-category-themes";
import type { ReportCategory } from "../lib/report-registry";

export function ReportsBackButton({
  onBack,
  onDestination,
  destinationLabel = "Go to Dashboard",
  destinationIcon,
  reportCategory,
  accentColor,
  transparent = false,
}: {
  onBack: () => void;
  onDestination: () => void;
  destinationLabel?: string;
  destinationIcon?: LucideIcon;
  reportCategory?: ReportCategory;
  accentColor?: string;
  transparent?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const reportTheme = reportCategory ? getReportCategoryTheme(reportCategory) : undefined;
  const hasCustomAccent = accentColor !== undefined;
  const resolvedAccentColor = accentColor ?? reportTheme?.background;
  const accentStyle: React.CSSProperties & { "--back-button-accent"?: string } = hasCustomAccent
    ? { "--back-button-accent": accentColor ?? "" }
    : {};
  const DestinationIcon = destinationIcon === LayoutDashboard ? PanelsTopLeft : destinationIcon ?? PanelsTopLeft;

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
      style={accentStyle}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <div
        className={cn(
          "inline-flex h-9 overflow-hidden rounded-full border text-xs font-bold shadow-sm transition-all",
          transparent
            ? "border-slate-200 bg-transparent text-foreground shadow-none dark:border-zinc-700 dark:bg-transparent"
            : hasCustomAccent
            ? "border-[var(--back-button-accent)] bg-transparent text-[var(--back-button-accent)] hover:shadow-[0_0_0_3px_rgba(23,37,84,0.18)] dark:bg-[var(--back-button-accent)] dark:text-white dark:hover:shadow-[0_0_0_3px_rgba(255,255,255,0.16)]"
            : "border-slate-200 bg-white text-slate-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-slate-200",
          reportTheme && !hasCustomAccent && "border-current"
        )}
        style={reportTheme && !hasCustomAccent ? { borderColor: reportTheme.background } : undefined}
      >
        <button
          type="button"
          onClick={onBack}
          className={cn(
            "inline-flex items-center gap-2 pl-3.5 pr-2",
            transparent ? "text-foreground hover:bg-muted dark:text-slate-200" : hasCustomAccent ? "text-[var(--back-button-accent)] hover:bg-transparent hover:shadow-[0_0_0_3px_rgba(23,37,84,0.18)] dark:text-white dark:hover:shadow-[0_0_0_3px_rgba(255,255,255,0.16)]" : "hover:bg-muted",
            !resolvedAccentColor && "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-400"
          )}
          style={reportTheme && !hasCustomAccent ? { color: reportTheme.background } : undefined}
        >
          <ArrowLeft className="h-3.5 w-3.5" />Back
        </button>
        <button
          type="button"
          aria-label="Show Back Options"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className={cn(
            "inline-flex items-center border-l px-2.5",
            transparent ? "border-slate-200 text-muted-foreground hover:bg-muted dark:border-zinc-700" : hasCustomAccent ? "border-current/25 text-[var(--back-button-accent)] hover:bg-transparent hover:shadow-[0_0_0_3px_rgba(23,37,84,0.18)] dark:border-white/25 dark:text-white dark:hover:shadow-[0_0_0_3px_rgba(255,255,255,0.16)]" : "border-slate-200 hover:bg-muted dark:border-zinc-700",
            !resolvedAccentColor && "hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-400"
          )}
          style={reportTheme && !hasCustomAccent ? { color: reportTheme.background, borderColor: reportTheme.background } : undefined}
        >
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
          <div role="menu" className={cn("overflow-hidden rounded-2xl border p-1 shadow-2xl shadow-slate-900/10", hasCustomAccent ? "border-[var(--back-button-accent)] bg-white dark:bg-[var(--back-button-accent)]" : "border-slate-200/90 bg-white dark:border-zinc-800 dark:bg-zinc-900")}>
            <a
              href="/dashboard"
              role="menuitem"
              onClick={() => { setOpen(false); onDestination(); }}
              className={cn("flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-xs font-bold transition-colors", hasCustomAccent ? "text-[var(--back-button-accent)] hover:bg-transparent hover:shadow-[0_0_0_3px_rgba(23,37,84,0.18)] dark:text-white dark:hover:shadow-[0_0_0_3px_rgba(255,255,255,0.16)]" : "hover:bg-muted", !resolvedAccentColor && "text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-blue-950/40 dark:hover:text-blue-400")}
              style={reportTheme && !hasCustomAccent ? { color: reportTheme.background } : undefined}
            >
              <DestinationIcon className="h-4 w-4 shrink-0" />
              <span>{destinationLabel}</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
