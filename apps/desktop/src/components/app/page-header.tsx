"use client";

import * as React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { ArrowLeft, ChevronDown, ChevronUp, PanelsTopLeft } from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { getReportCategoryTheme } from "@lekhaly/ui";

type PageHeaderProps = {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  breadcrumb?: React.ReactNode;
  className?: string;
  headerClassName?: string;
  icon?: any;
  iconContainerClassName?: string;
  showBack?: boolean;
  backHref?: string;
  backLabel?: string;
  onBack?: () => void;
  backClassName?: string;
  backContainerClassName?: string;
};

const detailRoots = new Set([
  "items",
  "purchase",
  "purchase-orders",
  "quotations",
  "sales",
  "sales-orders",
  "vouchers"
]);

function getFallbackHref(pathname: string) {
  if (pathname.startsWith("/inventory/stock-counts/")) return "/inventory/stock-counts";
  if (pathname.startsWith("/sales/return/create")) return "/sales-return";
  if (pathname.startsWith("/purchase-return/create")) return "/purchase-return";
  if (pathname.startsWith("/sales-return/create")) return "/sales-return";
  if (pathname.startsWith("/contras/create")) return "/contras";

  const segments = pathname.split("/").filter(Boolean);
  const first = segments[0];
  if (!first) return "/dashboard";

  if (detailRoots.has(first)) return `/${first}`;
  if (segments.includes("create") || segments.includes("new") || segments.includes("edit") || segments.includes("view")) {
    return `/${first}`;
  }

  return "/dashboard";
}

function shouldAutoShowBack(pathname: string, breadcrumb?: React.ReactNode) {
  if (breadcrumb) return false;
  if (!pathname || pathname === "/" || pathname === "/dashboard") return false;
  if (pathname.startsWith("/reports/")) return false;

  const segments = pathname.split("/").filter(Boolean);
  if (segments.some((segment) => segment === "create" || segment === "new" || segment === "edit" || segment === "view")) return true;
  return segments.length >= 2 && detailRoots.has(segments[0]) && segments[1] === "view";
}

function BackButton({
  onBack,
  onDashboard,
  backLabel,
  backClassName,
  backContainerClassName,
  reportTheme,
  onMenuOpenChange,
}: {
  onBack: () => void;
  onDashboard: () => void;
  backLabel: string;
  backClassName?: string;
  backContainerClassName?: string;
  reportTheme?: ReturnType<typeof getReportCategoryTheme>;
  onMenuOpenChange: (open: boolean) => void;
}) {
  const t = useTranslation();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  // Close on outside click
  React.useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        onMenuOpenChange(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        onMenuOpenChange(false);
      }
    }
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onMenuOpenChange]);

  const accentStyle = reportTheme && !backClassName
    ? { color: reportTheme.background, borderColor: reportTheme.background }
    : undefined;
  const backButtonClass = cn(
    "inline-flex h-9 items-center gap-2 pl-3.5 pr-4 text-xs font-bold transition-colors",
    backClassName || "text-indigo-600 hover:bg-indigo-500/10 dark:text-indigo-400"
  );
  const menuButtonClass = cn(
    "flex min-h-0 w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-xs font-bold transition-colors",
    backClassName || "text-indigo-600 hover:bg-indigo-500/10 dark:text-indigo-400"
  );

  return (
    <div
      ref={ref}
      className="relative inline-flex"
      onMouseEnter={() => {
        setOpen(true);
        onMenuOpenChange(true);
      }}
      onMouseLeave={() => {
        setOpen(false);
        onMenuOpenChange(false);
      }}
    >
      <div
        className={cn(
          "inline-flex overflow-hidden rounded-full border bg-background shadow-sm transition-shadow hover:shadow-md",
          backContainerClassName || (backClassName ? "" : "border-indigo-500")
        )}
        style={accentStyle}
      >
        <button
          type="button"
          onClick={onBack}
          className={backButtonClass}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t(backLabel)}
        </button>
        <button
          type="button"
          aria-label="Show dashboard shortcut"
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={() => {
            if (!open) {
              setOpen(true);
              onMenuOpenChange(true);
            }
          }}
          className={cn(
            "grid h-9 w-9 place-items-center border-l transition-colors",
            backClassName || "border-indigo-500 text-indigo-600 hover:bg-indigo-500/10 dark:text-indigo-400"
          )}
          style={accentStyle}
        >
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>
      <div
        className={cn(
          "absolute left-0 top-full z-50 w-fit min-w-[210px] max-w-[calc(100vw_-_2rem)] pt-1.5 transition-all duration-150 ease-out",
          open ? "pointer-events-auto translate-y-0 opacity-100 scale-100" : "pointer-events-none -translate-y-2 opacity-0 scale-[0.98]"
        )}
      >
        <div role="menu" className="overflow-hidden rounded-2xl border border-border bg-card p-1 shadow-2xl shadow-slate-900/15">
          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onMenuOpenChange(false); onDashboard(); }}
            className={menuButtonClass}
            style={accentStyle}
          >
            <PanelsTopLeft className="h-4 w-4 shrink-0" />
            <span>{t("Go to Dashboard")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default function PageHeader({ title, description, actions, breadcrumb, className, headerClassName, icon: Icon, iconContainerClassName, showBack, backHref, backLabel = "Back", onBack, backClassName, backContainerClassName }: PageHeaderProps) {
  const t = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const reportTheme = getReportCategoryTheme(location.pathname);
  const HeaderIcon = Icon ?? reportTheme?.icon;
  const shouldShowBack = showBack ?? shouldAutoShowBack(location.pathname, breadcrumb);
  const isCreateOrEditRoute = location.pathname.split("/").some((segment) =>
    segment === "create" || segment === "new" || segment === "edit"
  );
  const resolvedHeaderClassName = headerClassName ?? (shouldShowBack && isCreateOrEditRoute ? "mt-14" : undefined);
  const [backMenuOpen, setBackMenuOpen] = React.useState(false);

  const handleBack = () => {
    const navigateBack = () => {
      if (onBack) {
        onBack();
        return;
      }
      if (typeof window !== "undefined" && window.history.length > 1) {
        navigate(-1);
        return;
      }
      navigate(backHref || getFallbackHref(location.pathname));
    };

    if (typeof window !== "undefined") {
      const guard = (window as any).lekhalyUnsavedChanges;
      if (guard && !guard.requestNavigation(navigateBack)) return;
    }

    navigateBack();
  };

  const handleDashboard = () => {
    const navigateDashboard = () => navigate("/dashboard");

    if (typeof window !== "undefined") {
      const guard = (window as any).lekhalyUnsavedChanges;
      if (guard && !guard.requestNavigation(navigateDashboard)) return;
    }

    navigateDashboard();
  };

  return (
    <div className={cn("mb-6 flex flex-col gap-3 transition-[gap] duration-200", className, backMenuOpen && "gap-[48px]")}>
      {shouldShowBack && (
        <BackButton
          onBack={handleBack}
          onDashboard={handleDashboard}
          backLabel={backLabel}
          backClassName={backClassName}
          backContainerClassName={backContainerClassName}
          reportTheme={reportTheme}
          onMenuOpenChange={setBackMenuOpen}
        />
      )}
      <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between", resolvedHeaderClassName)}>
        <div className="flex items-center gap-4">
          {HeaderIcon && (
            <div className={cn(
              "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl",
              reportTheme ? "" : "text-white",
              !reportTheme && (iconContainerClassName || "bg-orange-600 shadow-lg shadow-orange-500/20")
            )}
              style={reportTheme ? { color: reportTheme.foreground, backgroundColor: reportTheme.background } : undefined}
            >
              <HeaderIcon className="h-6 w-6" />
            </div>
          )}
          <div className="space-y-1">
            {breadcrumb ? <div className="mb-2">{breadcrumb}</div> : null}
            <h1 className="text-2xl font-heading font-bold tracking-tight text-foreground sm:text-3xl">
              <span style={reportTheme ? { color: reportTheme.background } : undefined}>{t(title)}</span>
            </h1>
            {description ? (
              <p className="text-sm text-muted-foreground max-w-2xl">              {typeof description === "string" ? t(description) : description}</p>
            ) : null}
          </div>
        </div>

        {actions ? (
          <div className="flex shrink-0 items-center gap-2 sm:self-end">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  );
}
