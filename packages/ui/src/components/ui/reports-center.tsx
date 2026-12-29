import * as React from "react";
import {
  Activity,
  AlertCircle,
  BadgePercent,
  BarChart3,
  ChartNoAxesCombined,
  PieChart as ChartPie,
  ArrowLeftRight,
  Banknote,
  BookOpen,
  BookUser,
  BookCheck,
  Boxes,
  Calculator,
  CalendarDays,
  ChartNoAxesColumnDecreasing,
  ClipboardList,
  ChevronRight,
  Clock,
  Coins,
  FileDigit,
  FileCheck2,
  FileMinus2,
  FileText,
  History,
  Hourglass,
  HandCoins,
  Landmark,
  LayoutDashboard,
  Package,
  ReceiptText,
  Scale,
  Search,
  ShieldCheck,
  Star,
  Table2,
  X,
  Wallet,
  WalletCards,
  CalendarClock,
  UsersRound,
} from "lucide-react";
import { REPORT_CATEGORIES, REPORT_REGISTRY, type ReportCategory, type ReportDefinition } from "../../lib/report-registry";
import { reportCategoryThemes } from "../../lib/report-category-themes";
import { transactionReportIcons, voucherRegisterIcons } from "../../lib/transaction-report-icons";
import { ReportsBackButton } from "../reports-back-button";
import { ReportPageIcon } from "../report-page-icon";
import { Button } from "./button";
import { Card, CardContent } from "./card";
import { Input } from "./input";
import type { TaxCodeReportListItem } from "./tax-code-report";

type UsageRecord = { count: number; lastVisitedAt: string };
type Preferences = { favorites: string[]; usage: Record<string, UsageRecord> };
type ReportView = "all" | "favorites" | "recent" | "frequent";

type ReportsCenterProps = {
  navigate: (path: string) => void;
  onBack: () => void;
  inventoryEnabled: boolean | null;
  inventoryError?: string;
  tdsEnabled: boolean | null;
  vatRegistered: boolean | null;
  taxCodes: TaxCodeReportListItem[];
};

const STORAGE_KEY = "lekhaly.reports-center.v1";
const EMPTY_PREFERENCES: Preferences = { favorites: [], usage: {} };
const REPORT_ORDER_BY_CATEGORY: Partial<Record<ReportCategory, string[]>> = {
  "Fixed Assets & Depreciation": ["fixed-asset-register", "depreciation-schedule"],
  "Sales Reports": ["sales-register", "sales-return-register", "sales-order-register"],
  "Purchase Reports": ["purchase-register", "purchase-return-register", "purchase-order-register"],
  "Voucher Registers": [
    "receipt-register",
    "payment-register",
    "contra-register",
    "journal-register",
    "reversal-register",
    "voided-vouchers",
    "unposted-vouchers",
  ],
} satisfies Partial<Record<ReportCategory, readonly string[]>>;

const iconByKey = {
  balance: Scale,
  ledger: BookOpen,
  generalLedger: BookOpen,
  accountLedger: BookUser,
  dayBook: CalendarDays,
  cashBook: Wallet,
  bankBook: Landmark,
  cashBankMovements: ArrowLeftRight,
  expenseDetails: ReceiptText,
  openingBalance: History,
  voucherRegister: ClipboardList,
  receiptRegister: voucherRegisterIcons.receipt,
  contraRegister: voucherRegisterIcons.contra,
  journalRegister: voucherRegisterIcons.journal,
  reversalRegister: voucherRegisterIcons.reversal,
  voidedVouchers: voucherRegisterIcons.voided,
  unpostedVouchers: voucherRegisterIcons.unposted,
  sales: transactionReportIcons.sales,
  salesReturn: transactionReportIcons.salesReturn,
  salesOrder: transactionReportIcons.salesOrder,
  purchase: transactionReportIcons.purchase,
  purchaseReturn: transactionReportIcons.purchaseReturn,
  purchaseOrder: transactionReportIcons.purchaseOrder,
  paymentRegister: transactionReportIcons.paymentRegister,
  party: UsersRound,
  receivableSummary: HandCoins,
  payableSummary: WalletCards,
  partyAging: CalendarClock,
  inventory: Package,
  stockSummary: Boxes,
  stockLedger: BookCheck,
  stockValuation: Calculator,
  stockAging: Hourglass,
  vatReconciliation: FileCheck2,
  vatRegister: FileDigit,
  tdsRegister: FileMinus2,
  taxCodeReport: FileDigit,
  tax: BadgePercent,
  assets: Landmark,
  depreciationSchedule: ChartNoAxesColumnDecreasing,
  audit: ShieldCheck,
  analytics: BarChart3,
  currency: Activity,
  profitLoss: ChartNoAxesCombined,
  balanceSheet: Scale,
  trialBalance: Table2,
  tradingAccount: ArrowLeftRight,
  cashFlowStatement: Banknote,
  performanceRatios: ChartNoAxesCombined,
  salesProfitability: Coins,
  changesInEquity: ChartPie,
} as const;

function readPreferences(): { preferences: Preferences; error?: string } {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return { preferences: EMPTY_PREFERENCES };
    const value = JSON.parse(stored) as Partial<Preferences>;
    const favorites = Array.isArray(value.favorites)
      ? value.favorites.filter((id): id is string => typeof id === "string" && (REPORT_REGISTRY.some((report) => report.id === id) || id.startsWith("tax-code:")))
      : [];
    const usage = value.usage && typeof value.usage === "object" ? value.usage : {};
    return {
      preferences: {
        favorites,
        usage: Object.fromEntries(
          Object.entries(usage)
            .filter(([id, record]) => (REPORT_REGISTRY.some((report) => report.id === id) || id.startsWith("tax-code:")) &&
              typeof record?.count === "number" && Number.isFinite(record.count) &&
              typeof record.lastVisitedAt === "string")
            .map(([id, record]) => [id, { count: record.count, lastVisitedAt: record.lastVisitedAt }])
        ),
      },
    };
  } catch {
    return { preferences: EMPTY_PREFERENCES, error: "Report preferences could not be loaded from this browser." };
  }
}

function availabilityLabel(report: ReportDefinition, inventoryEnabled: boolean | null) {
  if (report.feature === "inventory" && inventoryEnabled === false) return "Disabled by company";
  if (report.feature === "inventory" && inventoryEnabled === null) return "Checking availability";
  if (report.availability === "available") return "Existing route";
  return report.availability === "incomplete" ? "Incomplete" : "Coming soon";
}

function canOpen(report: ReportDefinition, inventoryEnabled: boolean | null) {
  return report.availability === "available" &&
    (!report.feature || (report.feature === "inventory" && inventoryEnabled === true));
}

function statusStyle(report: ReportDefinition, inventoryEnabled: boolean | null) {
  const label = availabilityLabel(report, inventoryEnabled);
  if (label === "Existing route") return "border-blue-500/30 bg-blue-500/10 text-blue-800 dark:text-blue-300";
  if (report.availability === "incomplete") return "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300";
  return "border-border bg-muted/60 text-muted-foreground";
}

export function ReportsCenter({ navigate, onBack, inventoryEnabled, inventoryError, tdsEnabled, vatRegistered, taxCodes }: ReportsCenterProps) {
  const [preferences, setPreferences] = React.useState<Preferences>(EMPTY_PREFERENCES);
  const [preferencesReady, setPreferencesReady] = React.useState(false);
  const [preferencesError, setPreferencesError] = React.useState<string>();
  const [query, setQuery] = React.useState("");
  const [activeCategory, setActiveCategory] = React.useState<string>("All categories");
  const [activeView, setActiveView] = React.useState<ReportView>("all");
  const reports = React.useMemo<ReportDefinition[]>(() => [
    ...REPORT_REGISTRY,
    ...taxCodes.map((code) => ({
      id: `tax-code:${code.id}`,
      title: `${code.name} Report`,
      description: `Review ${code.name} voucher amounts, collected and paid totals, and mapped tax accounts.`,
      category: "Taxation and Compliance" as const,
      path: `/reports/tax-codes/${encodeURIComponent(code.id)}`,
      icon: "taxCodeReport" as const,
      availability: "available" as const,
    })),
  ], [taxCodes]);

  React.useEffect(() => {
    const result = readPreferences();
    setPreferences(result.preferences);
    setPreferencesError(result.error);
    setPreferencesReady(true);
  }, []);

  React.useEffect(() => {
    if (!preferencesReady) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      setPreferencesError("Report preferences could not be saved in this browser.");
    }
  }, [preferences, preferencesReady]);

  const visibleReports = React.useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return reports.filter((report) => {
      const matchesQuery = !normalizedQuery ||
        `${report.title} ${report.description} ${report.category}`.toLocaleLowerCase().includes(normalizedQuery);
      const matchesCategory = activeCategory === "All categories" || report.category === activeCategory;
      const matchesTds = report.id !== "tds-register" || tdsEnabled === true;
      const matchesVat = !["vat-report", "vat-reconciliation"].includes(report.id) || vatRegistered === true;
      const usage = preferences.usage[report.id];
      const matchesView = activeView === "all" ||
        (activeView === "favorites" && preferences.favorites.includes(report.id)) ||
        (activeView === "recent" && Boolean(usage)) ||
        (activeView === "frequent" && (usage?.count ?? 0) >= 3);
      return matchesQuery && matchesCategory && matchesView && matchesTds && matchesVat;
    });
  }, [activeCategory, activeView, preferences, query, tdsEnabled, vatRegistered, reports]);

  const toggleFavorite = (reportId: string) => {
    setPreferences((current) => ({
      ...current,
      favorites: current.favorites.includes(reportId)
        ? current.favorites.filter((id) => id !== reportId)
        : [...current.favorites, reportId],
    }));
  };

  const openReport = (report: ReportDefinition) => {
    if (!report.path || !canOpen(report, inventoryEnabled)) return;
    setPreferences((current) => {
      const previous = current.usage[report.id];
      return {
        ...current,
        usage: {
          ...current.usage,
          [report.id]: { count: (previous?.count ?? 0) + 1, lastVisitedAt: new Date().toISOString() },
        },
      };
    });
    navigate(report.path);
  };

  const orderedReports = [...visibleReports].sort((a, b) => {
    if (activeView === "recent") {
      return (preferences.usage[b.id]?.lastVisitedAt ?? "").localeCompare(preferences.usage[a.id]?.lastVisitedAt ?? "");
    }
    if (activeView === "frequent") return (preferences.usage[b.id]?.count ?? 0) - (preferences.usage[a.id]?.count ?? 0);
    if (a.category === b.category) {
      const reportOrder = REPORT_ORDER_BY_CATEGORY[a.category];
      if (reportOrder) return reportOrder.indexOf(a.id) - reportOrder.indexOf(b.id);
    }
    return REPORT_CATEGORIES.indexOf(a.category) - REPORT_CATEGORIES.indexOf(b.category) ||
      a.title.localeCompare(b.title);
  });
  const groupedReports = REPORT_CATEGORIES.map((category) => ({
    category,
    reports: orderedReports.filter((report) => report.category === category),
  })).filter((group) => group.reports.length > 0);

  const views: Array<{ key: ReportView; label: string }> = [
    { key: "all", label: "All reports" },
    { key: "favorites", label: "Favorites" },
    { key: "recent", label: "Recent" },
    { key: "frequent", label: "Frequent" },
  ];

  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <ReportsBackButton
          onBack={onBack}
          onDestination={() => navigate("/dashboard")}
          destinationLabel="Go to Dashboard"
          destinationIcon={LayoutDashboard}
        />
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Reports</p>
          <h1 className="text-3xl font-semibold tracking-tight">Reports Center</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Find financial, operational, and compliance reports. Availability reflects current application support, not accounting approval.
          </p>
        </div>
      </header>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search reports, descriptions, or categories"
            aria-label="Search reports"
            className="h-11 pl-10"
          />
        </label>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Report views">
          {views.map((view) => (
            <Button
              key={view.key}
              type="button"
              role="tab"
              aria-selected={activeView === view.key}
              variant={activeView === view.key ? "default" : "outline"}
              className="h-11"
              onClick={() => setActiveView(view.key)}
            >
              {view.label}
            </Button>
          ))}
        </div>
      </div>

      <nav className="flex gap-2 overflow-x-auto pb-2" aria-label="Report categories">
        <Button
          type="button"
          variant={activeCategory === "All categories" ? "default" : "outline"}
          className="shrink-0"
          onClick={() => setActiveCategory("All categories")}
        >
          All categories
        </Button>
        {REPORT_CATEGORIES.map((category) => (
          (() => {
            const theme = reportCategoryThemes[category];
            const Icon = theme.icon;
            return (
              <Button
                key={category}
                type="button"
                variant={activeCategory === category ? "default" : "outline"}
                className="shrink-0"
                onClick={() => setActiveCategory(category)}
              >
                <span className="mr-2 flex h-5 w-5 items-center justify-center rounded" style={{ color: theme.foreground, backgroundColor: theme.background }}>
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                {category}
              </Button>
            );
          })()
        ))}
      </nav>

      {inventoryError && (
        <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
          Inventory report availability could not be checked: {inventoryError}
        </p>
      )}
      {preferencesError && (
        <p role="status" className="rounded-xl border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          {preferencesError}
        </p>
      )}

      {groupedReports.length ? groupedReports.map((group) => (
        <section key={group.category} aria-labelledby={`report-category-${group.category.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`} className="space-y-3">
          <h2
            id={`report-category-${group.category.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`}
            className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ color: reportCategoryThemes[group.category].foreground, backgroundColor: reportCategoryThemes[group.category].background }}>
              {React.createElement(reportCategoryThemes[group.category].icon, { className: "h-4 w-4", "aria-hidden": true })}
            </span>
            {group.category}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {group.reports.map((report) => {
              const Icon = iconByKey[report.icon];
              const favorite = preferences.favorites.includes(report.id);
              const enabled = canOpen(report, inventoryEnabled);
              return (
                <Card key={report.id} className="h-full">
                  <CardContent className="flex h-full flex-col gap-4 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <ReportPageIcon icon={Icon} size="card" category={report.category} />
                        <div className="min-w-0">
                          <h3 className="font-semibold">{report.title}</h3>
                          <span className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusStyle(report, inventoryEnabled)}`}>
                            {availabilityLabel(report, inventoryEnabled)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!preferencesReady}
                        aria-label={`${favorite ? "Remove" : "Add"} ${report.title} ${favorite ? "from" : "to"} favorites`}
                        aria-pressed={favorite}
                        onClick={() => toggleFavorite(report.id)}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait disabled:opacity-50"
                      >
                        <Star className={`h-4 w-4 ${favorite ? "fill-amber-400 text-amber-500" : ""}`} aria-hidden="true" />
                      </button>
                    </div>
                    <p className="flex-1 text-sm leading-6 text-muted-foreground">{report.description}</p>
                    <div className="flex items-center justify-between border-t border-border/70 pt-3">
                      <span className="text-xs text-muted-foreground">
                        {preferences.usage[report.id]?.count
                          ? `Opened ${preferences.usage[report.id].count} times`
                          : report.availability === "available" ? "Existing interface; not a verification claim" : "Not available yet"}
                      </span>
                      {enabled ? (
                        <Button type="button" variant="ghost" className="h-9 px-2" onClick={() => openReport(report)}>
                          Open report <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
                        </Button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" aria-label={`${availabilityLabel(report, inventoryEnabled)}: ${report.title}`}>
                          {report.availability === "incomplete" ? <AlertCircle className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                          {report.availability === "incomplete" ? "Needs work" : "Unavailable"}
                        </span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      )) : (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center">
          <FileText className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <h2 className="mt-3 font-semibold">No reports found</h2>
          <p className="mt-1 text-sm text-muted-foreground">Change the search, category, or report view to see more results.</p>
          <Button
            type="button"
            variant="outline"
            className="mt-4"
            onClick={() => {
              setQuery("");
              setActiveCategory("All categories");
              setActiveView("all");
            }}
          >
            <X className="mr-2 h-4 w-4" /> Clear filters
          </Button>
        </div>
      )}

      {groupedReports.some((group) => group.reports.some((report) => report.availability === "available")) && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          Existing route means a report page is present; it does not certify report calculations, permissions, or accounting policy.
        </p>
      )}
    </div>
  );
}
