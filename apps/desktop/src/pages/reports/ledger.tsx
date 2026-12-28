"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import AdvancedFilterBar from "@/components/app/advanced-filter-bar";
import DataTable, { Column } from "@/components/app/data-table";
import { formatMoney, MoneyText } from "@/components/app/money";
import DateDisplay from "@/components/app/date-display";
import { getLedger } from "@/lib/api/reports";
import { getAccountClassifications, listAccounts, setBalanceSheetClass } from "@/lib/api/accounts";
import { listParties } from "@/lib/api/parties";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";
import { AccountClassificationSettings, Card, CardContent, Input, ReportPageIcon, getReportCategoryTheme } from "@lekhaly/ui";
import { Button } from "@lekhaly/ui";
import { Printer, FileDown, AlertCircle, BookOpen, BookUser, Building2, Search, ArrowDownUp, TrendingUp, TrendingDown, Scale, ArrowLeft, LayoutDashboard, Settings2, X, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import SearchableSelect from "@/components/app/searchable-select";
import { getDateRange } from "@/lib/dates/ranges";
import { getSettings, setLedgerDisplayPreferences, subscribeSettings, type LedgerBalanceStyle } from "@/lib/store/settings";
import { getCurrencySettings } from "@/lib/store/ui";

type Row = {
  voucherId?: string;
  invoiceId?: string | null;
  invoiceNumber?: string | null;
  vendorInvoiceNo?: string | null;
  dateBs?: string;
  date?: string;
  ref?: string;
  memo?: string;
  voucherType?: string;
  partyName?: string | null;
  debit?: number;
  credit?: number;
  balance?: number;
};

function toAmount(value: unknown): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

function formatLedgerVoucherType(voucherType?: string) {
  const labels: Record<string, string> = {
    sales_invoice: "Sales Invoice",
    sales_return: "Sales Return Invoice",
    purchase: "Purchase Invoice",
    purchase_return: "Purchase Return Invoice",
    journal: "Journal Entry",
    contra: "Contra Entry",
    payment: "Payment Voucher",
    receipt: "Receipt Voucher",
    opening: "Opening Entry",
    reversal: "Reversal Entry",
  };
  return voucherType
    ? labels[voucherType] ?? voucherType.split("_").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ")
    : "";
}

function getLedgerRowPath(row: Row) {
  if (!row.voucherId) return null;
  return `/vouchers/view/${encodeURIComponent(row.voucherId)}`;
}

function LedgerBalanceText({
  value,
  style,
  showCurrencySymbol,
  className,
}: {
  value: number;
  style: LedgerBalanceStyle;
  showCurrencySymbol: boolean;
  className?: string;
}) {
  const amount = toAmount(value);
  const isNegativeBracketed = style === "brackets" && amount < 0;
  return (
    <span className={cn("inline-flex items-baseline", className)}>
      {isNegativeBracketed ? "(" : null}
      <MoneyText
        value={Math.abs(amount)}
        currency={showCurrencySymbol ? undefined : ""}
      />
      {isNegativeBracketed ? ")" : null}
      {style === "dr-cr" && amount !== 0 ? (
        <span className="ml-1 text-[0.8em] font-semibold opacity-70">{amount < 0 ? "Cr" : "Dr"}</span>
      ) : null}
    </span>
  );
}

function LedgerBackButton({ navigate, onOpenChange }: { navigate: ReturnType<typeof useNavigate>; onOpenChange?: (open: boolean) => void }) {
  const reportTheme = getReportCategoryTheme("account-ledger");
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  React.useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      navigate(-1);
      return;
    }
    navigate("/dashboard");
  };

  const handleDashboard = () => {
    navigate("/dashboard");
  };

  return (
    <div
      ref={ref}
      className="relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={handleBack}
        className="inline-flex h-9 items-center gap-2 rounded-full border border-slate-200 bg-white pl-3.5 pr-4 text-xs font-bold text-slate-800 shadow-sm transition-all hover:bg-muted dark:border-zinc-700 dark:bg-zinc-900 dark:text-slate-200"
        style={reportTheme ? { color: reportTheme.background, borderColor: reportTheme.background } : undefined}
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back
      </button>

      <div
        className={cn(
          "absolute left-0 top-full z-50 pt-1.5 min-w-[220px] transition-all duration-150 ease-out",
          open ? "pointer-events-auto translate-y-0 opacity-100 scale-100" : "pointer-events-none -translate-y-1 opacity-0 scale-95"
        )}
      >
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-1 shadow-2xl shadow-slate-900/10 dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => { setOpen(false); handleDashboard(); }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-xs font-bold transition-colors hover:bg-muted"
            style={reportTheme ? { color: reportTheme.background } : undefined}
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            <span>Go to Dashboard</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default function LedgerPage() {
  const reportTheme = getReportCategoryTheme("account-ledger");
  const { dateFormat } = useDateFormat();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // Initialize with This Year
  const initialRange = getDateRange("this_year");
  const [from, setFrom] = React.useState<Date | null>(() =>
    searchParams.get("from") ? new Date(searchParams.get("from")!) : initialRange.from
  );
  const [to, setTo] = React.useState<Date | null>(() =>
    searchParams.get("to") ? new Date(searchParams.get("to")!) : initialRange.to
  );
  const preserveUrlRange = React.useRef(!!(searchParams.get("from") || searchParams.get("to")));
  const [accountId, setAccountId] = React.useState(() => searchParams.get("accountId") ?? "");
  const showMaturityOverride = searchParams.get("maturityOverride") === "1";
  const [partyId, setPartyId] = React.useState(() => searchParams.get("partyId") ?? "");

  const [loading, setLoading] = React.useState(false);
  const [rows, setRows] = React.useState<Row[]>([]);
  const [openingBalance, setOpeningBalance] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [hasFetched, setHasFetched] = React.useState(false);
  const [isBackMenuOpen, setIsBackMenuOpen] = React.useState(false);
  const [filterSettingsOpen, setFilterSettingsOpen] = React.useState(false);
  const [includeOpeningBalance, setIncludeOpeningBalance] = React.useState(true);
  const [includeClosingBalance, setIncludeClosingBalance] = React.useState(true);
  const [showOnlyNonZeroEntries, setShowOnlyNonZeroEntries] = React.useState(false);
  const [showSecondaryDateColumn, setShowSecondaryDateColumn] = React.useState(false);
  const [ledgerDisplaySettings, setLedgerDisplaySettings] = React.useState(() => {
    const settings = getSettings();
    return {
      balanceStyle: settings.ledgerBalanceStyle,
      showCurrencySymbol: settings.ledgerShowCurrencySymbol,
    };
  });
  const { balanceStyle, showCurrencySymbol } = ledgerDisplaySettings;
  const defaultVisibleLedgerColumns = ["sno", "date", "invoiceVoucherNo", "description", "debit", "credit", "balance"];
  const [visibleColumns, setVisibleColumns] = React.useState<string[]>(defaultVisibleLedgerColumns);
  const filterSettingsRef = React.useRef<HTMLDivElement>(null);
  const filterSettingsMenuRef = React.useRef<HTMLDivElement>(null);
  const filterSettingsButtonRef = React.useRef<HTMLButtonElement>(null);
  const [settingsMenuStyle, setSettingsMenuStyle] = React.useState<React.CSSProperties>({
    position: "fixed",
    top: -9999,
    left: -9999,
    width: 320,
    maxHeight: "75vh",
    opacity: 0,
    pointerEvents: "none",
  });

  React.useEffect(() => subscribeSettings((settings) => {
    setLedgerDisplaySettings({
      balanceStyle: settings.ledgerBalanceStyle,
      showCurrencySymbol: settings.ledgerShowCurrencySymbol,
    });
  }), []);

  React.useEffect(() => {
    if (!filterSettingsOpen || !filterSettingsButtonRef.current) return;

    const updatePosition = () => {
      const rect = filterSettingsButtonRef.current?.getBoundingClientRect();
      if (!rect) return;

      const menuWidth = 360;
      const menuHeight = Math.min(window.innerHeight * 0.74, 500);
      const left = Math.max(16, Math.min(window.innerWidth - menuWidth - 16, rect.right - menuWidth + 10));
      const top = Math.max(16, Math.min(window.innerHeight - menuHeight - 16, rect.bottom + 10));

      setSettingsMenuStyle({
        position: "fixed",
        top,
        left,
        width: menuWidth,
        height: menuHeight,
        maxHeight: menuHeight,
        zIndex: 100000,
        opacity: 1,
        pointerEvents: "auto",
      });
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [filterSettingsOpen]);

  const [accounts, setAccounts] = React.useState<any[]>([]);
  const [parties, setParties] = React.useState<any[]>([]);

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      const clickedButton = filterSettingsRef.current?.contains(target);
      const clickedMenu = filterSettingsMenuRef.current?.contains(target);
      if (!clickedButton && !clickedMenu) {
        setFilterSettingsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setFilterSettingsOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const sourceLabel = accountId ? "Account" : partyId ? "Party" : "Not Selected";
  const sourceOptions = React.useMemo(() => {
    const sortedParties = [...parties].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    const sortedAccounts = [...accounts].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    const partyOptions = sortedParties.map((p) => ({
      id: `party-${p.id}`,
      actualId: p.id,
      type: "party" as const,
      name: p.name,
      balance: p.closingBalance ?? p.balance ?? p.total_balance ?? 0,
    }));

    const accOptions = sortedAccounts.map((a) => ({
      id: `account-${a.id}`,
      actualId: a.id,
      type: "account" as const,
      name: `${a.code ? a.code + ' - ' : ''}${a.name}`,
      balance: a.closingBalance ?? a.balance ?? a.total_balance ?? a.direct_balance ?? 0,
    }));

    return [...partyOptions, ...accOptions];
  }, [accounts, parties]);

  const selectedSourceValue = React.useMemo(() => {
    if (accountId) return `account-${accountId}`;
    if (partyId) return `party-${partyId}`;
    return "";
  }, [accountId, partyId]);

  const hasSelection = !!accountId || !!partyId;
  const queryAccountId = searchParams.get("accountId") ?? "";
  const queryPartyId = searchParams.get("partyId") ?? "";

  React.useEffect(() => {
    if (queryAccountId !== accountId) setAccountId(queryAccountId);
    if (queryPartyId !== partyId) setPartyId(queryPartyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryAccountId, queryPartyId]);

  React.useEffect(() => {
    async function init() {
      try {
        const [accs, pts] = await Promise.all([
          listAccounts({ take: 100, includeBalance: true }),
          (async () => {
            const allParties: any[] = [];
            for (let skip = 0; ; skip += 100) {
              const page = await listParties({ skip, take: 100, includeBalance: true });
              const pageRows = Array.isArray(page) ? page : [];
              allParties.push(...pageRows);
              if (pageRows.length < 100) break;
            }
            return allParties;
          })()
        ]);
        setAccounts(Array.isArray(accs) ? accs : []);
        setParties(Array.isArray(pts) ? pts : []);
      } catch (e) {
        console.error("Failed to load filter options", e);
      }
    }
    init();
  }, []);

  async function run() {
    if (!hasSelection) return;
    setLoading(true);
    setHasFetched(false);
    setError(null);
    try {
      const res: any = await getLedger({
        from: from?.toISOString() || undefined,
        to: to?.toISOString() || undefined,
        accountId: accountId || undefined,
        partyId: partyId || undefined,
      });

      const data = Array.isArray(res) ? res : res?.rows ?? res?.data ?? res?.items ?? [];
      setRows(data.map((row: Row) => ({
        ...row,
        debit: toAmount(row.debit),
        credit: toAmount(row.credit),
        balance: toAmount(row.balance),
      })));
      setOpeningBalance(toAmount(res?.openingBalance));
      setHasFetched(true);
    } catch (e: any) {
      setError(e?.message ?? "Failed to load ledger");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }

  // Auto-fetch when filters change, but only if a selection exists
  React.useEffect(() => {
    if (hasSelection) {
      run();
    } else {
      setRows([]);
      setError(null);
      setHasFetched(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, accountId, partyId]);

  const filteredRows = React.useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const baseRows = rows.filter((row) => {
      if (!query) return true;
      const searchable = `${row.ref ?? ""} ${row.memo ?? ""} ${row.voucherType ?? ""} ${row.partyName ?? ""} ${(row as any)?.paymentMethod ?? ""} ${(row as any)?.additionalNotes ?? ""}`.toLowerCase();
      return searchable.includes(query);
    });

    return showOnlyNonZeroEntries
      ? baseRows.filter((row) => Number(row.debit ?? 0) !== 0 || Number(row.credit ?? 0) !== 0 || Number(row.balance ?? 0) !== 0)
      : baseRows;
  }, [rows, searchQuery, showOnlyNonZeroEntries]);

  const totalDebit = filteredRows.reduce((acc, r) => acc + (r.debit ?? 0), 0);
  const totalCredit = filteredRows.reduce((acc, r) => acc + (r.credit ?? 0), 0);
  const closingBalance = rows.length > 0 ? (rows[rows.length - 1].balance ?? 0) : openingBalance;

  const displayRows: Row[] = React.useMemo(() => {
    const rowsToDisplay: Row[] = [...filteredRows];

    if (includeOpeningBalance) {
      rowsToDisplay.unshift({
        date: from?.toISOString(),
        memo: "Opening Balance",
        balance: openingBalance,
      });
    }

    if (includeClosingBalance) {
      rowsToDisplay.push({
        date: to?.toISOString(),
        memo: "Closing Balance",
        balance: closingBalance,
      });
    }

    return rowsToDisplay;
  }, [filteredRows, includeOpeningBalance, includeClosingBalance, from, to, openingBalance, closingBalance]);

  const selectedLabel = (accountId && accounts.find(a => a.id === accountId)?.name)
    || (partyId && parties.find(p => p.id === partyId)?.name)
    || "—";
  const selectedAccountCode = accountId ? accounts.find((account) => account.id === accountId)?.code : undefined;

  const secondaryDateFormat = dateFormat === "bs" ? "ad" : "bs";
  const secondaryDateLabel = secondaryDateFormat === "bs" ? "Date (BS)" : "Date (AD)";

  const ledgerColumnDefinitions: Column<Row>[] = [
    {
      key: "sno",
      header: "S/N",
      width: 80,
      cell: (_, index) => <span className="font-medium text-slate-600 dark:text-slate-300">{index + 1}</span>,
    },
    {
      key: "date",
      header: "Date",
      width: 150,
      cell: (r) => {
        if (showSecondaryDateColumn) {
          const display = getDateDisplay({ ad: r.date, bs: r.dateBs, format: dateFormat });
          return (
            <div className="min-w-0">
              <div className="mono-numbers text-slate-700 dark:text-slate-200">{display.primary}</div>
            </div>
          );
        }

        return <DateDisplay ad={r.date} bs={r.dateBs} />;
      },
    },
    {
      key: "secondaryDate",
      header: secondaryDateLabel,
      width: 150,
      cell: (r) => {
        const display = getDateDisplay({ ad: r.date, bs: r.dateBs, format: secondaryDateFormat });
        return (
          <div className="min-w-0">
            <div className="mono-numbers text-slate-700 dark:text-slate-200">{display.primary}</div>
          </div>
        );
      },
    },
    {
      key: "invoiceVoucherNo",
      header: "Invoice / Voucher Number",
      width: 180,
      cell: (r) => {
        const numbers = [r.invoiceNumber || r.vendorInvoiceNo, r.ref]
          .filter((number, index, values): number is string => !!number && values.indexOf(number) === index);
        return (
          <div className="flex items-center gap-2">
            <div className="h-2 w-2 rounded-full bg-primary/40" />
            <span className="mono-numbers font-medium text-slate-700 dark:text-slate-300">{numbers.join(" / ") || "—"}</span>
          </div>
        );
      }
    },
    {
      key: "referenceNo",
      header: "Reference Number",
      width: 180,
      cell: (r) => (
        <span className="mono-numbers font-medium text-slate-700 dark:text-slate-300">{r.ref ?? "—"}</span>
      )
    },
    {
      key: "shortNarration",
      header: "Short Narration",
      width: 220,
      cell: (r) => <div className="text-sm text-slate-600 dark:text-slate-400 max-w-md truncate">{r.memo ?? "—"}</div>
    },
    {
      key: "description",
      header: "Description",
      width: 220,
      cell: (r) => {
        const isControlAccount = selectedAccountCode === "1121" || selectedAccountCode === "3111";
        const description = partyId
          ? formatLedgerVoucherType(r.voucherType) || r.memo || "—"
          : isControlAccount && r.partyName
            ? r.memo?.includes(r.partyName) ? r.memo : `${r.memo ?? ""}${r.memo ? " - " : ""}${r.partyName}`
            : r.partyName || r.memo || "—";
        return <div className="text-sm text-slate-600 dark:text-slate-400 max-w-md truncate">{description}</div>;
      }
    },
    {
      key: "debit",
      header: <span className="w-full block text-right">Debit</span>,
      align: "right",
      width: 140,
      cell: (r) => <MoneyText value={Number(r.debit ?? 0)} currency={showCurrencySymbol ? undefined : ""} className={cn("text-emerald-600 dark:text-emerald-400", r.debit === 0 && "text-muted-foreground/30")} />
    },
    {
      key: "credit",
      header: <span className="w-full block text-right">Credit</span>,
      align: "right",
      width: 140,
      cell: (r) => <MoneyText value={Number(r.credit ?? 0)} currency={showCurrencySymbol ? undefined : ""} className={cn("text-red-500 dark:text-red-400", r.credit === 0 && "text-muted-foreground/30")} />
    },
    {
      key: "balance",
      header: <span className="w-full block text-right font-normal text-foreground">Balance</span>,
      align: "right",
      width: 160,
      cell: (r) => (
        <div className="bg-slate-50 dark:bg-slate-900 px-3 py-1 rounded-lg border border-slate-100 dark:border-slate-800">
          <LedgerBalanceText value={Number(r.balance ?? 0)} style={balanceStyle} showCurrencySymbol={showCurrencySymbol} className="font-normal text-foreground" />
        </div>
      )
    },
    {
      key: "paymentMethod",
      header: "Payment Method",
      width: 160,
      cell: (r) => <span className="text-sm text-slate-600 dark:text-slate-400">{(r as any).paymentMethod ?? (r as any).paymentMethodName ?? "—"}</span>
    },
    {
      key: "additionalNotes",
      header: "Additional Notes",
      width: 180,
      cell: (r) => <span className="text-sm text-slate-600 dark:text-slate-400">{(r as any).additionalNotes ?? (r as any).additionalNote ?? "—"}</span>
    },
  ];

  const visibleLedgerColumns = React.useMemo(
    () => ledgerColumnDefinitions.filter((column) => {
      if (selectedAccountCode === "1121" && column.key === "credit") return false;
      if (selectedAccountCode === "3111" && column.key === "debit") return false;
      if (column.key === "secondaryDate") return showSecondaryDateColumn;
      return visibleColumns.includes(column.key);
    }),
    [ledgerColumnDefinitions, selectedAccountCode, showSecondaryDateColumn, visibleColumns]
  );

  const ledgerOptionFields = [
    { key: "includeClosingBalance", label: "Include Closing Balance", checked: includeClosingBalance, onChange: setIncludeClosingBalance },
    { key: "includeOpeningBalance", label: "Include Opening Balance", checked: includeOpeningBalance, onChange: setIncludeOpeningBalance },
    { key: "showOnlyNonZeroEntries", label: "Show Only Non-Zero Entries", checked: showOnlyNonZeroEntries, onChange: setShowOnlyNonZeroEntries },
  ] as const;

  const applyFilterSettings = () => {
    setFilterSettingsOpen(false);
  };

  const resetFilterSettings = () => {
    setIncludeOpeningBalance(true);
    setIncludeClosingBalance(true);
    setShowOnlyNonZeroEntries(false);
    setShowSecondaryDateColumn(false);
    setVisibleColumns([...defaultVisibleLedgerColumns]);
    setLedgerDisplayPreferences({ ledgerBalanceStyle: "dr-cr", ledgerShowCurrencySymbol: true });
  };

  const handlePrint = () => {
    window.print();
  };

  const handleFilterChange = (filters: any) => {
    if (filters.dateRange) {
      if (preserveUrlRange.current) {
        preserveUrlRange.current = false;
        return;
      }
      setFrom(filters.dateRange.from || null);
      setTo(filters.dateRange.to || null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <div className="rounded-[28px] border bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <div className="mb-5">
            <LedgerBackButton navigate={navigate} onOpenChange={setIsBackMenuOpen} />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className={cn("flex items-center gap-4 transition-all duration-200", isBackMenuOpen && "pt-6")}>
              <div className={cn("transition-all duration-200", isBackMenuOpen && "translate-y-4")}>
                <ReportPageIcon icon={BookUser} reportId="account-ledger" />
              </div>
              <div className={cn("transition-all duration-200", isBackMenuOpen && "translate-y-4")}>
                <h1 className="text-2xl font-bold italic tracking-tight text-slate-900 dark:text-slate-100" style={reportTheme ? { color: reportTheme.background } : undefined}>
                  {partyId ? "Party Ledger" : accountId ? "Account Ledger" : "Account & Party Ledgers"}
                </h1>
                <p className="mt-1 text-xs font-medium text-muted-foreground">
                  {partyId ? "Review this customer or supplier’s transactions and running receivable or payable balance." : accountId ? "Review this chart account’s posted transactions and running balance." : "Choose one chart account or customer/supplier to inspect its detailed running ledger."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={handlePrint} disabled={rows.length === 0} className="rounded-xl h-10 border-blue-200 bg-white text-blue-700 hover:border-blue-500 hover:text-blue-700 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300">
                <Printer className="mr-2 h-4 w-4" />
                Print
              </Button>
              <Button size="sm" disabled={rows.length === 0} className="rounded-xl h-10 bg-blue-600 text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700">
                <FileDown className="mr-2 h-4 w-4" />
                Export
              </Button>
            </div>
          </div>
        </div>
      </div>

      {showMaturityOverride && accountId && (accounts.find((account) => account.id === accountId)?.type === "asset" || accounts.find((account) => account.id === accountId)?.type === "liability") && <AccountClassificationSettings
        load={getAccountClassifications}
        update={setBalanceSheetClass}
        initialAccountId={accountId}
        fixedAccount
      />}

      <Card className="border-blue-200/80 bg-white/80 shadow-sm backdrop-blur-sm print:hidden dark:border-blue-900/60 dark:bg-slate-900/70">
        <CardContent className="p-4">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="w-full min-w-[260px] flex-1 xl:max-w-[calc(100%-500px)]">
              <label className="mb-2 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                <Building2 className="h-3 w-3" />
              Ledger View
              </label>
              <SearchableSelect
                options={sourceOptions}
                valueId={selectedSourceValue}
                getDetail={(opt) => {
                  const balance = opt.id === selectedSourceValue && hasFetched
                    ? closingBalance
                    : toAmount(opt.balance);
                  if (!Number.isFinite(balance)) return "";
                  const currency = getCurrencySettings();
                  const amount = formatMoney(Math.abs(balance), {
                    currency: showCurrencySymbol ? currency.currencyCode : "",
                    symbol: currency.currencySymbol,
                    format: currency.numberFormat,
                  });
                  if (balanceStyle === "dr-cr") return `${amount} ${balance < 0 ? "Cr" : "Dr"}`;
                  return balance < 0 ? `(${amount})` : amount;
                }}
                onChange={(id) => {
                  const selected = sourceOptions.find((option) => option.id === id);
                  if (!selected) return;

                  if (selected.type === "account") {
                    setAccountId(selected.actualId);
                    setPartyId("");
                  } else {
                    setPartyId(selected.actualId);
                    setAccountId("");
                  }
                }}
                placeholder="Choose Account or Party..."
                className="w-full rounded-xl border-blue-200 shadow-sm"
              />
              <div className="mt-2 text-[10px] font-bold uppercase tracking-[0.2em] text-blue-600 dark:text-blue-400">
                Source: {sourceLabel}
              </div>
            </div>

            <div className="flex w-full flex-1 flex-wrap items-center justify-end gap-3">
              <div className="order-2 relative w-full min-w-[220px] max-w-sm xl:max-w-[260px]">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search reference or narration"
                  className="h-10 border-blue-200 bg-white pl-9 text-sm shadow-sm focus-visible:ring-blue-500 dark:border-blue-800 dark:bg-slate-900"
                />
              </div>

              <div className="order-1 min-w-[260px] flex-1 xl:ml-auto flex justify-end">
                <div className="relative flex flex-col items-start w-max z-10">
                  <div className="flex items-center justify-end gap-2">
                  <AdvancedFilterBar
                    className="border-none shadow-none p-0 bg-transparent"
                    config={{
                      search: { enabled: false },
                      dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true },
                      columns: [],
                      theme: { accentColor: "blue", density: "comfortable", variant: "flat" },
                    }}
                    onFilterChange={handleFilterChange}
                    defaultRange="this_year"
                  />

                  <div ref={filterSettingsRef} className="relative">
                    <Button
                      ref={filterSettingsButtonRef}
                      variant="outline"
                      size="sm"
                      onClick={() => setFilterSettingsOpen((open) => !open)}
                      className="h-9 rounded-xl border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-sm hover:border-blue-500 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Settings2 className="mr-2 h-3.5 w-3.5 text-blue-600" />
                      Filter Settings
                    </Button>

                    {filterSettingsOpen
                      ? createPortal(
                          <div ref={filterSettingsMenuRef} style={settingsMenuStyle} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_18px_60px_rgba(15,23,42,0.18)] dark:border-slate-700 dark:bg-slate-900">
                            <div className="flex-shrink-0 border-b border-slate-100 p-3 dark:border-slate-800">
                              <div className="flex items-center justify-between">
                                <span className="text-sm font-bold text-slate-800 dark:text-slate-100">Filter Settings</span>
                                <button
                                  type="button"
                                  onClick={() => setFilterSettingsOpen(false)}
                                  className="rounded-full p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                  aria-label="Close filter settings"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-3.5 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700">
                              <div className="space-y-4">
                                <div>
                                  <div className="mb-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Amount Display</div>
                                  <div role="group" aria-label="Balance format" className="mb-3 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                                    {([
                                      ["dr-cr", "Dr / Cr"],
                                      ["brackets", "Brackets"],
                                    ] as const).map(([style, label]) => (
                                      <button
                                        key={style}
                                        type="button"
                                        aria-pressed={balanceStyle === style}
                                        title={style === "brackets" ? "Negative values use parentheses" : "Balances show Dr or Cr"}
                                        onClick={() => setLedgerDisplayPreferences({ ledgerBalanceStyle: style })}
                                        className={cn(
                                          "flex h-8 items-center justify-center gap-1 rounded-md px-2 text-xs font-semibold transition-colors",
                                          balanceStyle === style
                                            ? "bg-white text-blue-700 shadow-sm dark:bg-slate-900 dark:text-blue-300"
                                            : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
                                        )}
                                      >
                                        {balanceStyle === style ? <Check className="h-3.5 w-3.5" /> : null}
                                        {label}
                                      </button>
                                    ))}
                                  </div>
                                  <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                                    <input
                                      type="checkbox"
                                      checked={showCurrencySymbol}
                                      onChange={(event) => setLedgerDisplayPreferences({ ledgerShowCurrencySymbol: event.target.checked })}
                                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                    />
                                    <span>Show currency symbol</span>
                                  </label>
                                </div>

                                <div>
                                  <div className="mb-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Ledger Options</div>
                                  <div className="space-y-2.5">
                                    {ledgerOptionFields.map((option) => (
                                      <label key={option.key} className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                                        <input
                                          type="checkbox"
                                          checked={option.checked}
                                          onChange={(event) => option.onChange(event.target.checked)}
                                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                        />
                                        <span>{option.label}</span>
                                      </label>
                                    ))}
                                  </div>
                                </div>

                                <div>
                                  <div className="mb-2 text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Columns</div>
                                  <div className="bg-slate-50/70 p-2.5 dark:bg-slate-800/50">
                                    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-slate-700 dark:text-slate-200">
                                      <div className="flex-1">
                                        <div className="font-medium">Show secondary date</div>
                                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                          {dateFormat === "bs" ? "Displays AD date in a separate column" : "Displays BS date in a separate column"}
                                        </div>
                                      </div>
                                      <input
                                        type="checkbox"
                                        checked={showSecondaryDateColumn}
                                        onChange={(event) => setShowSecondaryDateColumn(event.target.checked)}
                                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                      />
                                    </label>
                                  </div>
                                  <div className="mt-3 space-y-2">
                                    {ledgerColumnDefinitions.map((column) => {
                                      if (column.key === "secondaryDate") return null;
                                      const checked = column.key === "description" || visibleColumns.includes(column.key);
                                      const isRequired = column.key === "description";
                                      return (
                                        <label
                                          key={column.key}
                                          className={cn(
                                            "flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/80",
                                            isRequired && "cursor-default"
                                          )}
                                          onClick={(event) => {
                                            if (isRequired) {
                                              event.preventDefault();
                                              event.stopPropagation();
                                            }
                                          }}
                                        >
                                          <span className="text-sm font-normal text-slate-700 dark:text-slate-200">{column.header}</span>
                                          <input
                                            type="checkbox"
                                            checked={checked}
                                            readOnly={isRequired}
                                            onChange={() => {
                                              if (isRequired) return;
                                              setVisibleColumns((current) => current.includes(column.key)
                                                ? current.filter((key) => key !== column.key)
                                                : [...current, column.key]);
                                            }}
                                            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-80"
                                          />
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="flex-shrink-0 border-t border-slate-100 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                              <div className="space-y-2">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    resetFilterSettings();
                                  }}
                                  className="h-8 w-full rounded-xl border-slate-200 bg-white text-xs font-bold text-blue-700 hover:border-blue-500 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300 dark:hover:border-blue-500 dark:hover:bg-blue-950/40"
                                >
                                  Reset to Default
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={applyFilterSettings}
                                  className="h-8 w-full rounded-xl bg-blue-600 text-xs font-bold text-white hover:bg-blue-700"
                                >
                                  Apply
                                </Button>
                              </div>
                            </div>
                          </div>,
                          document.body
                        )
                      : null}
                  </div>
                  </div>
                  {(from || to) && (
                    <div className="absolute top-[100%] left-0 mt-1.5 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/60 shadow-sm">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-blue-500 dark:text-blue-400">Range selected:</span>
                      <span className="text-[10px] font-semibold text-blue-700 dark:text-blue-300 mono-numbers">
                        {(() => {
                          const formatDt = (d: Date | string | null) => {
                            if (!d) return "…";
                            const adStr = d instanceof Date && !isNaN(d.getTime())
                              ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
                              : String(d).slice(0, 10);
                            const display = getDateDisplay({ ad: adStr, format: dateFormat });
                            return display.primary !== "--" ? display.primary : adStr;
                          };
                          return `${formatDt(from)} → ${formatDt(to)}`;
                        })()}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Error banner */}
      {error ? (
        <div className="flex items-center gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <div>
            <div className="font-semibold">Failed to load ledger</div>
            <div className="text-destructive/70 text-xs mt-0.5">{error}</div>
          </div>
        </div>
      ) : null}

      {/* Empty state â€” no selection */}
      {!hasSelection && !error ? (
        <Card className="border-border/50 border-dashed bg-muted/20 shadow-none">
          <CardContent className="flex flex-col items-center justify-center py-20 text-center">
            <div className="rounded-2xl bg-primary/10 p-4 mb-5">
              <Search className="h-8 w-8 text-primary" />
            </div>
            <h3 className="text-lg font-bold text-foreground">Select an Account or Party</h3>
            <p className="mt-2 text-sm text-muted-foreground max-w-md">
              Select one chart account to inspect its general ledger history, or one customer or supplier to see that party’s receivable or payable activity. The Day Book is the company-wide chronological voucher list.
            </p>
            <div className="flex items-center gap-6 mt-6 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5" />
                <span>Account Ledger</span>
              </div>
              <div className="text-border">|</div>
              <div className="flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5" />
                <span>Party Ledger</span>
              </div>
              <div className="text-border">|</div>
              <div className="flex items-center gap-1.5">
                <ArrowDownUp className="h-3.5 w-3.5" />
                <span>Running Balance</span>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Stats cards â€” only show when we have data */}
      {hasSelection && hasFetched ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
            <Card className="border-border/50 bg-slate-500/5 shadow-none overflow-hidden relative text-foreground group hover:bg-slate-500/8 transition-colors">
              <div className="absolute right-0 top-0 h-16 w-16 bg-slate-500/10 blur-2xl rounded-full translate-x-1/2 -translate-y-1/2" />
              <CardContent className="p-4">
                <div className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground flex items-center gap-1.5">
                  <Scale className="h-3 w-3" /> Opening Balance
                </div>
                <div className="mt-1.5 text-lg leading-tight font-bold tracking-tight">
                  <LedgerBalanceText value={openingBalance} style={balanceStyle} showCurrencySymbol={showCurrencySymbol} />
                </div>
              </CardContent>
            </Card>

            <Card className="border-border/50 bg-blue-500/5 shadow-none overflow-hidden relative text-foreground group hover:bg-blue-500/8 transition-colors">
              <div className="absolute right-0 top-0 h-16 w-16 bg-blue-500/10 blur-2xl rounded-full translate-x-1/2 -translate-y-1/2" />
              <CardContent className="p-4">
                <div className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                  <TrendingUp className="h-3 w-3" /> Total Debit
                </div>
                <div className="mt-1.5 text-lg leading-tight font-bold tracking-tight">
                  <MoneyText value={totalDebit} currency={showCurrencySymbol ? undefined : ""} className="text-emerald-600 dark:text-emerald-400" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-border/50 bg-orange-500/5 shadow-none overflow-hidden relative text-foreground group hover:bg-orange-500/8 transition-colors">
              <div className="absolute right-0 top-0 h-16 w-16 bg-orange-500/10 blur-2xl rounded-full translate-x-1/2 -translate-y-1/2" />
              <CardContent className="p-4">
                <div className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground text-orange-600 dark:text-orange-400 flex items-center gap-1.5">
                  <TrendingDown className="h-3 w-3" /> Total Credit
                </div>
                <div className="mt-1.5 text-lg leading-tight font-bold tracking-tight">
                  <MoneyText value={totalCredit} currency={showCurrencySymbol ? undefined : ""} className="text-red-500 dark:text-red-400" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-border/50 bg-primary/5 shadow-none overflow-hidden relative text-foreground ring-1 ring-primary/20 group hover:bg-primary/8 transition-colors">
              <div className="absolute right-0 top-0 h-16 w-16 bg-primary/10 blur-2xl rounded-full translate-x-1/2 -translate-y-1/2" />
              <CardContent className="p-4">
                <div className="text-[10px] uppercase font-bold tracking-widest text-primary flex items-center gap-1.5">
                  <Scale className="h-3 w-3" /> Closing Balance
                </div>
                <div className="mt-1.5 text-lg leading-tight font-bold tracking-tight">
                  <LedgerBalanceText value={closingBalance} style={balanceStyle} showCurrencySymbol={showCurrencySymbol} />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Data Table */}
          <Card className="border-border/50 glass-card overflow-hidden shadow-xl shadow-foreground/5 min-h-[400px]">
            {/* Print header */}
            <div className="hidden print:flex flex-col items-center p-8 border-b border-border/50 text-foreground">
              <h1 className="text-2xl font-black">Lekhaly</h1>
              <h2 className="text-lg font-bold mt-1 uppercase tracking-widest">Account or Party Ledger Report</h2>
              <div className="mt-4 flex gap-12 text-sm">
                <div>
                  <span className="font-bold text-muted-foreground uppercase text-[10px] tracking-widest mr-2">Account/Party:</span>
                  <span className="font-black">{selectedLabel}</span>
                </div>
                <div>
                  <span className="font-bold text-muted-foreground uppercase text-[10px] tracking-widest mr-2">Period:</span>
                  <span className="font-black">{from?.toLocaleDateString() || "Start"} - {to?.toLocaleDateString() || "End"}</span>
                </div>
              </div>
            </div>
            <DataTable
              rows={displayRows}
              columns={visibleLedgerColumns}
              loading={loading}
              emptyText="No ledger entries found for the selected filters"
              className="border-none"
              onRowClick={(row) => {
                const path = getLedgerRowPath(row);
                if (path) navigate(path);
              }}
            />
          </Card>
        </>
      ) : null}
    </div>
  );
}

