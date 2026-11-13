"use client";

import * as React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

type RegisterBackButtonProps = {
  registerPath: string;
  registerLabel: string;
  className?: string;
  onHoverChange?: (hovered: boolean) => void;
};

export default function RegisterBackButton({ registerPath, registerLabel, className, onHoverChange }: RegisterBackButtonProps) {
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const navigateGuarded = (action: () => void) => {
    const guard = typeof window !== "undefined" ? (window as any).lekhalyUnsavedChanges : null;
    if (guard && !guard.requestNavigation(action)) return;
    action();
  };

  const handleBack = () => navigateGuarded(() => {
    if (typeof window !== "undefined" && window.history.length > 1) navigate(-1);
    else navigate(registerPath);
  });

  const handleRegister = () => navigateGuarded(() => navigate(registerPath));

  return (
    <div
      ref={ref}
      className={cn("relative inline-flex", className)}
      onMouseEnter={() => { setOpen(true); onHoverChange?.(true); }}
      onMouseLeave={() => { setOpen(false); onHoverChange?.(false); }}
    >
      <button
        type="button"
        onClick={handleBack}
        className="inline-flex h-9 items-center gap-2 rounded-full border border-slate-200 bg-white pl-3.5 pr-4 text-xs font-bold text-slate-800 shadow-sm transition-all hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-slate-200 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-400"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back
      </button>

      <div
        className={cn(
          "absolute left-0 top-full z-50 pt-1.5 min-w-[210px] transition-all duration-150 ease-out",
          open ? "pointer-events-auto translate-y-0 opacity-100 scale-100" : "pointer-events-none -translate-y-1 opacity-0 scale-95"
        )}
      >
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-1 shadow-2xl shadow-slate-900/10 dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => { setOpen(false); handleRegister(); }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-xs font-bold text-slate-700 transition-colors hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-200 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-400"
          >
            <FileText className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{registerLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
