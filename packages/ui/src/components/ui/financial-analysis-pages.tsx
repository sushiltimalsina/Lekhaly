import * as React from "react";
import { Activity, ChartNoAxesCombined, ChartPie, Coins } from "lucide-react";
import { AnalysisReportFrame, ReportMetric, ReportTable, type ReportFormat, type ReportPagination } from "./financial-analysis-report";

type FrameProps = { onBack: () => void; onDashboard: () => void; onExport: (format: ReportFormat) => void; onVoucherClick?: (id: string) => void; filterBar?: React.ReactNode; exportBusy?: boolean; pagination?: ReportPagination };
const money = (value: unknown, currency: string) => `${currency} ${Number(value ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const amountCell = (value: unknown, currency: string) => <span className="whitespace-nowrap font-mono tabular-nums">{money(value, currency)}</span>;
type DisplayProps = { formatAmount?: (value: unknown, currency: string) => React.ReactNode; formatDate?: (value: string) => string };
const displayedAmount = (fn: DisplayProps["formatAmount"], value: unknown, currency: string) => fn ? fn(value, currency) : amountCell(value, currency);
const displayedDate = (fn: DisplayProps["formatDate"], value: string) => fn ? fn(value) : value;

export function PerformanceRatiosReport({ data, loading, error, formatAmount, formatDate, ...frame }: FrameProps & DisplayProps & { data: any; loading: boolean; error?: string | null }) {
  void formatAmount; void formatDate;
  const rows = [["Gross margin", data?.grossMargin, "%", "Gross profit ÷ revenue"], ["Net margin", data?.netMargin, "%", "Net profit ÷ revenue"], ["Current ratio", data?.currentRatio, "x", "Current assets ÷ current liabilities"], ["Operating expense ratio", data?.efficiencyRatio, "%", "Operating expenses ÷ revenue"], ["Debt to equity", data?.debtToEquity, "x", "Liabilities ÷ equity including reported profit"], ["Return on assets", data?.returnOnAssets, "%", "Period profit ÷ period-end assets"]];
  return <AnalysisReportFrame {...frame} title="Performance Ratios" description="Period profitability and period-end liquidity and leverage, calculated from posted Profit & Loss and Balance Sheet reports." icon={ChartNoAxesCombined} category="Business Analytics" reportId="performance-ratios">
    {error ? <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">{error}</p> : null}
    {!loading && data?.currentRatio == null ? <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-800 dark:text-amber-200">Current ratio is unavailable because current asset or liability classification is incomplete or the denominator is zero.</p> : null}
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{rows.map(([label, value, unit, formula]) => <ReportMetric key={String(label)} label={String(label)} value={loading ? "Loading…" : value == null || !Number.isFinite(Number(value)) ? "—" : `${Number(value).toFixed(2)} ${unit}`} detail={String(formula)} />)}</section>
    <p className="text-xs text-muted-foreground">Management indicators from posted accounting statements. They are not tax ratios or statutory filing amounts.</p>
  </AnalysisReportFrame>;
}

export function SalesProfitabilityReport({ data, loading, error, formatAmount, formatDate, ...frame }: FrameProps & DisplayProps & { data: any; loading: boolean; error?: string | null }) {
  const rows = (data?.rows ?? []).map((row: any) => [displayedDate(formatDate,row.accountingDate), row.voucherId && frame.onVoucherClick ? <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => frame.onVoucherClick?.(row.voucherId)}>{row.voucherNumber}</button> : row.voucherNumber, row.party?.name ?? "—", row.currency, displayedAmount(formatAmount,row.postedRevenue,row.currency), displayedAmount(formatAmount,row.postedCostOfSales,row.currency), row.grossProfit == null ? "Incomplete COGS" : displayedAmount(formatAmount,row.grossProfit,row.currency)]);
  return <AnalysisReportFrame {...frame} title="Sales Profitability" description="Posted invoice and sales-return revenue, mapped cost of sales, and gross profit. Totals remain separated by document currency." icon={Coins} category="Business Analytics" reportId="sales-profitability">
    {error ? <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">{error}</p> : null}
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{(data?.totalsByCurrency ?? []).map((total: any) => <ReportMetric key={total.currency} label={`${total.currency} gross profit`} value={total.grossProfit == null ? "Incomplete" : displayedAmount(formatAmount,total.grossProfit,total.currency)} detail={`${total.missingCostDocuments ?? 0} document(s) missing cost of sales`} />)}</section>
    {data?.incompleteDocuments ? <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-800 dark:text-amber-200">{data.incompleteDocuments} document(s) lack complete source data and are excluded from detail totals.</p> : null}
    <ReportTable columns={["Date", "Voucher", "Party", "Currency", "Posted revenue", "Cost of sales", "Gross profit"]} rows={loading ? [] : rows} empty={loading ? "Loading sales profitability…" : "No posted sales documents match this period."}/>
    <p className="text-xs text-muted-foreground">Gross profit is unavailable where cost of sales is missing. This report does not allocate operating expenses or calculate taxable income.</p>
  </AnalysisReportFrame>;
}

export function ForeignCurrencyReport({ data, loading, error, formatAmount, formatDate, ...frame }: FrameProps & DisplayProps & { data: any; loading: boolean; error?: string | null }) {
  const rows = (data?.rows ?? []).map((row: any) => [displayedDate(formatDate,row.accountingDate), row.id && frame.onVoucherClick ? <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => frame.onVoucherClick?.(row.id)}>{row.voucherNumber ?? "—"}</button> : row.voucherNumber ?? "—", row.partyName ?? "—", row.documentCurrency ?? "—", row.documentExchangeRate ?? "—", displayedAmount(formatAmount,row.debit,data?.metadata?.currency ?? ""), displayedAmount(formatAmount,row.credit,data?.metadata?.currency ?? ""), row.memo ?? "—"]);
  return <AnalysisReportFrame {...frame} title="Foreign Currency Reports" description="Posted vouchers recorded in a foreign document currency, with the stored transaction rate and base-currency ledger movement." icon={Activity} category="Foreign Currency" reportId="foreign-currency-ledger">
    {error ? <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">{error}</p> : null}
    <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-4 text-sm text-muted-foreground">Transaction register at the recorded rate. This view does not calculate period-end IAS 21 remeasurement or unrealized exchange gains/losses because closing rates and revaluation postings are not part of this report source.</div>
    <ReportTable columns={["Date", "Voucher", "Party", "Document currency", "Recorded rate", `Base debit (${data?.metadata?.currency ?? ""})`, `Base credit (${data?.metadata?.currency ?? ""})`, "Memo"]} rows={loading ? [] : rows} empty={loading ? "Loading foreign currency vouchers…" : "No posted foreign-currency vouchers match this period."}/>
  </AnalysisReportFrame>;
}

export function ChangesInEquityReport({ data, loading, error, formatAmount, formatDate, ...frame }: FrameProps & DisplayProps & { data: any; loading: boolean; error?: string | null }) {
  const currency = data?.metadata?.currency ?? "";
  const rows = (data?.rows ?? []).map((row: any) => [row.accountCode ?? "—", row.name, displayedAmount(formatAmount,row.opening,currency), displayedAmount(formatAmount,row.movement,currency), displayedAmount(formatAmount,row.closing,currency)]);
  return <AnalysisReportFrame {...frame} title="Changes in Equity" description="Opening balances, posted equity-ledger movement, and closing balances for the selected period." icon={ChartPie} category="Financial Statements" reportId="changes-in-equity">
    {error ? <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">{error}</p> : null}
    <section className="grid gap-3 sm:grid-cols-3"><ReportMetric label="Opening equity" value={displayedAmount(formatAmount,data?.totals?.opening,currency)} detail={data?.metadata?.from ? `At ${displayedDate(formatDate,data.metadata.from)}` : undefined}/><ReportMetric label="Period movement" value={displayedAmount(formatAmount,data?.totals?.movement,currency)} detail="Closing less opening"/><ReportMetric label="Closing equity" value={displayedAmount(formatAmount,data?.totals?.closing,currency)} detail={data?.metadata?.to ? `At ${displayedDate(formatDate,data.metadata.to)}` : undefined}/></section>
    <ReportTable columns={["Account code", "Equity account", "Opening balance", "Period movement", "Closing balance"]} rows={loading ? [] : rows} empty={loading ? "Loading equity movement…" : "No equity balances were returned for this period."}/>
    <p className="text-xs text-muted-foreground">{data?.basis ?? "Opening and closing balances come from posted books. Owner transactions and OCI are not separately identified unless those movements are mapped to distinct equity ledgers."}</p>
  </AnalysisReportFrame>;
}
