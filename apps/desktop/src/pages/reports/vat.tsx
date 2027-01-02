import React from "react";
import { useNavigate } from "react-router-dom";
import { VatRegisterReport, useReportDownload, type VatRegisterColumn, type VatRegisterRow, type VatRegisterSource } from "@lekhaly/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { exportVatReport, getVatReport, getVatTurnoverMonitoring } from "@/lib/api/taxes";
import { listUnclassifiedItemsForReview } from "@/lib/api/items";
import { stepUp } from "@/lib/api/auth";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import { useSettings } from "@/lib/store/settings";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";

const pad2 = (value: number) => String(value).padStart(2, "0");
const inputDate = (value: Date | null | undefined) => value ? `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}` : "";
const defaultColumns: VatRegisterColumn[] = ["date", "document", "party", "source", "taxCode", "taxableAmount", "rate", "vatAmount", "account"];

export default function VatReportPage() {
  const navigate = useNavigate();
  const [rows, setRows] = React.useState<VatRegisterRow[]>([]);
  const [turnover, setTurnover] = React.useState<any>(null);
  const [classificationReview, setClassificationReview] = React.useState<{ required: boolean; items: Array<{ id: string; name: string; sku?: string | null; type?: string }> } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [initialized, setInitialized] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [sourceFilter, setSourceFilter] = React.useState<"all" | VatRegisterSource>("all");
  const [visibleColumns, setVisibleColumns] = React.useState<VatRegisterColumn[]>(defaultColumns);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [currencySettings, setCurrencySettings] = React.useState(() => getCurrencySettings());
  const exportAction = useReportDownload<{ from?: string; to?: string; source: VatRegisterSource | "all"; q?: string; format: "csv" | "xlsx" | "pdf" }>(
    (body, token) => exportVatReport(body, token), stepUp);
  const regionalSettings = useSettings();
  const { dateFormat } = useDateFormat();
  React.useEffect(() => subscribeUi((settings) => setCurrencySettings({ currencyCode: settings.currencyCode, currencySymbol: settings.currencySymbol, numberFormat: settings.numberFormat })), []);
  React.useEffect(() => { void getVatTurnoverMonitoring().then(setTurnover).catch(() => setTurnover(null)); }, []);
  React.useEffect(() => { void listUnclassifiedItemsForReview().then(setClassificationReview).catch(() => setClassificationReview(null)); }, []);

  const load = React.useCallback(async (period: { from?: string; to?: string }) => {
    setLoading(true); setError(null);
    try { setRows((await getVatReport(period)).rows); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load VAT transaction register."); }
    finally { setLoading(false); setInitialized(true); }
  }, []);

  const handleFilterChange = (state: FilterValueState) => {
    setSearchQuery(state.search ?? "");
    setSourceFilter(((Array.isArray(state.filters.source) ? state.filters.source[0] : state.filters.source) || "all") as "all" | VatRegisterSource);
    setVisibleColumns((state.visibleColumns as VatRegisterColumn[] | undefined)?.length ? state.visibleColumns as VatRegisterColumn[] : defaultColumns);
    const nextFrom = inputDate(state.dateRange?.from);
    const nextTo = inputDate(state.dateRange?.to);
    if (nextFrom && nextTo && (nextFrom !== from || nextTo !== to)) {
      setFrom(nextFrom); setTo(nextTo); void load({ from: nextFrom, to: nextTo });
    }
  };

  const filterBar = <AdvancedFilterBar config={{
    search: { enabled: true, placeholder: "Search documents, parties, tax codes, or accounts..." },
    dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } },
    defaultValues: { source: "all" },
    filters: [{ key: "source", label: "VAT Source", type: "select", priority: "primary", options: [
      { value: "all", label: "All Sources" }, { value: "sales", label: "Sales" }, { value: "purchase", label: "Purchases" },
      { value: "expense", label: "Expenses" }, { value: "fixed_asset", label: "Fixed Assets" }, { value: "other", label: "Other" },
    ] }],
    columns: [
      { key: "date", label: "Date", defaultVisible: true }, { key: "document", label: "Document Number", defaultVisible: true },
      { key: "party", label: "Party", defaultVisible: true }, { key: "source", label: "Source", defaultVisible: true },
      { key: "taxCode", label: "Tax Code / Treatment", defaultVisible: true }, { key: "taxableAmount", label: "Taxable Amount", defaultVisible: true },
      { key: "rate", label: "VAT Rate", defaultVisible: true }, { key: "vatAmount", label: "VAT Amount", defaultVisible: true },
      { key: "account", label: "Mapped VAT Account", defaultVisible: true },
    ], theme: { accentColor: "orange", density: "comfortable", variant: "flat" },
  }} onChange={handleFilterChange} className="w-full border-none bg-transparent p-0 shadow-none" />;

  const turnoverNumber = (value: string | undefined) => `${currencySettings.currencySymbol} ${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return <>{classificationReview?.required && classificationReview.items.length > 0 && <section className="mb-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-base font-semibold">Review unclassified items</h2><p className="mt-1 text-sm text-muted-foreground">This company is VAT registered. Assign each item a treatment before using it on a sales invoice.</p></div><span className="rounded-full bg-amber-500/10 px-3 py-1 text-xs font-semibold">{classificationReview.items.length} to review</span></div><div className="mt-3 flex flex-wrap gap-2">{classificationReview.items.slice(0, 12).map((item) => <button key={item.id} type="button" onClick={() => navigate(`/items/edit/${encodeURIComponent(item.id)}`)} className="rounded-xl border border-border bg-background px-3 py-2 text-left text-sm hover:border-primary"><span className="font-medium">{item.name}</span><span className="ml-2 text-xs text-muted-foreground">{item.type === "services" ? "Service" : "Goods"}{item.sku ? ` · ${item.sku}` : ""}</span></button>)}</div>{classificationReview.items.length > 12 && <p className="mt-2 text-xs text-muted-foreground">Showing 12 items. More remain in the item catalog.</p>}</section>}{turnover && <section className="mb-4 rounded-2xl border border-border bg-card p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-base font-semibold">Taxable turnover monitor</h2><p className="mt-1 text-sm text-muted-foreground">Rolling 12-month sales view · monitoring only; does not change registration.</p></div><span className="rounded-full border px-3 py-1 text-xs font-medium">{turnover.criteria.thresholdIndicator === "review_registration" ? "Review registration status" : "Below monitored threshold"}</span></div><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[["Goods · taxable", turnover.amounts.goodsTaxableSales], ["Services · taxable", turnover.amounts.servicesTaxableSales], ["Exempt sales", turnover.amounts.exemptSales], ["Unclassified sales · review", turnover.amounts.unclassifiedSales]].map(([label, amount]) => <div key={label} className="rounded-xl border border-border/70 bg-background p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-semibold tabular-nums">{turnoverNumber(amount)}</p></div>)}</div><p className="mt-3 text-xs text-muted-foreground">Monitored threshold for {turnover.activity}: {turnoverNumber(turnover.criteria.applicableThresholdNpr)}. {turnover.criteria.limitation}</p></section>}<VatRegisterReport rows={rows} filterBar={filterBar} searchQuery={searchQuery} sourceFilter={sourceFilter} visibleColumns={visibleColumns} currencySymbol={currencySettings.currencySymbol} numberFormat={currencySettings.numberFormat} showCurrencySymbol={regionalSettings.ledgerShowCurrencySymbol} formatDate={(date) => getDateDisplay({ ad: date, format: dateFormat }).primary} loading={loading || !initialized} error={error} exportBusy={exportAction.busy} onExport={(format) => exportAction.download({ from: from || undefined, to: to || undefined, source: sourceFilter, q: searchQuery, format })} onVoucherClick={(id) => navigate(`/vouchers/view/${encodeURIComponent(id)}`)} onLedgerClick={(id) => navigate(`/reports/ledger?accountId=${encodeURIComponent(id)}`)} onRetry={() => void load({ from: from || undefined, to: to || undefined })} onBack={() => navigate("/reports")} onDashboard={() => navigate("/dashboard")} />{exportAction.feedback}</>;
}
