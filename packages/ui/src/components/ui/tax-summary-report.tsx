import * as React from "react";
import { BadgePercent, Calculator, ChevronDown, Download, FileDown, FileSpreadsheet, FileText, Landmark, Printer, ReceiptText } from "lucide-react";
import { Button } from "./button";
import { Card, CardContent } from "./card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { ReportsBackButton } from "../reports-back-button";
import { ReportPageIcon } from "../report-page-icon";
import type { VatRegisterSummary } from "./vat-register-report";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";

export type TaxSummaryCompany = {
  taxRegistrationStatus?: string | null;
  tdsEnabled?: boolean;
  incomeTaxMethod?: string | null;
  incomeTaxCustomRate?: number | string | null;
  currency?: string | null;
  numberFormat?: "en-IN" | "en-US";
};

type Props = {
  data: VatRegisterSummary | null;
  withholding?: { payable: string; receivable: string; netPayable: string; entries: number } | null;
  company: TaxSummaryCompany | null;
  profitBeforeTax: string | number | null;
  loading: boolean;
  error: string | null;
  filterBar: React.ReactNode;
  amountDisplay: "brackets" | "dr-cr";
  showCurrencySymbol: boolean;
  searchQuery: string;
  exportBusy?: boolean;
  onExport: (format: "csv" | "xlsx" | "pdf", rows: string[][]) => void | Promise<void>;
  onRetry: () => void;
  onBack: () => void;
  onDashboard: () => void;
  onConfigure: () => void;
};

const num = (value: unknown) => Number(value ?? 0);
function estimateIncomeTax(profit: number, method: string | null | undefined, customRate: number) {
  const income = Math.max(0, profit);
  if (method === "entity_general") return income * 0.25;
  if (method === "entity_special_sector") return income * 0.30;
  if (method === "custom_flat") return income * customRate / 100;
  if (method !== "resident_individual_2083_84" && method !== "sole_proprietor_2083_84") return null;

  const bands = [
    { limit: 1_000_000, rate: method === "sole_proprietor_2083_84" ? 0 : 0.01 },
    { limit: 1_500_000, rate: 0.10 },
    { limit: 2_500_000, rate: 0.20 },
    { limit: 4_000_000, rate: 0.27 },
    { limit: Number.POSITIVE_INFINITY, rate: 0.29 },
  ];
  let lower = 0;
  let tax = 0;
  for (const band of bands) {
    const taxableInBand = Math.max(0, Math.min(income, band.limit) - lower);
    tax += taxableInBand * band.rate;
    lower = band.limit;
    if (income <= band.limit) break;
  }
  return tax;
}

function balance(value: number, currency: string, format: "brackets" | "dr-cr", numberFormat: "en-IN" | "en-US", showCurrencySymbol: boolean) {
  const formatted = new Intl.NumberFormat(numberFormat, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(value));
  const amount = showCurrencySymbol && currency ? `${currency} ${formatted}` : formatted;
  return format === "brackets" ? (value < 0 ? `(${amount})` : amount) : `${amount} ${value < 0 ? "Cr" : "Dr"}`;
}

function MetricCard({ title, icon: Icon, children, tone = "blue" }: { title: string; icon: React.ElementType; children: React.ReactNode; tone?: "blue" | "green" | "amber" | "red" }) {
  const toneClass = {
    blue: "border-blue-500/20 bg-blue-500/5 text-blue-600 dark:text-blue-400",
    green: "border-emerald-500/20 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400",
    amber: "border-amber-500/20 bg-amber-500/5 text-amber-600 dark:text-amber-400",
    red: "border-rose-500/20 bg-rose-500/5 text-rose-600 dark:text-rose-400",
  }[tone];
  return <Card className={`min-w-0 border ${toneClass.split(" ")[0]} ${toneClass.split(" ")[1]}`}><CardContent className="min-w-0 p-4 sm:p-5"><div className="flex items-center justify-between gap-3"><span className="truncate text-xs font-bold uppercase tracking-wide text-muted-foreground">{title}</span><Icon className={`h-4 w-4 shrink-0 ${toneClass.split(" ")[2]} ${toneClass.split(" ")[3] ?? ""}`} /></div><div className="mt-3">{children}</div></CardContent></Card>;
}

export function TaxSummaryReport({
  data, withholding, company, profitBeforeTax, loading, error, filterBar, amountDisplay,
  showCurrencySymbol, searchQuery, exportBusy = false, onExport, onRetry, onBack, onDashboard, onConfigure,
}: Props) {
  const vatApplicable = company?.taxRegistrationStatus === "vat_registered";
  const tdsApplicable = company?.tdsEnabled === true;
  const currency = company?.currency || "NPR";
  const numberFormat = company?.numberFormat || "en-IN";
  const incomeTaxEstimate = estimateIncomeTax(num(profitBeforeTax), company?.incomeTaxMethod, num(company?.incomeTaxCustomRate));
  const netVat = num(data?.netVat);
  const netTds = num(withholding?.netPayable);
  const query = searchQuery.trim().toLocaleLowerCase();
  const matches = (...labels: string[]) => !query || labels.some((label) => label.toLocaleLowerCase().includes(query));
  const vatPayable = -num(data?.totalSalesVat);
  const vatReceivable = num(data?.totalPurchaseVat);
  const tdsPayable = -num(withholding?.payable);
  const tdsReceivable = num(withholding?.receivable);
  const incomeTaxPayable = -num(incomeTaxEstimate);
  const exportRows: string[][] = [["Tax Summary", "Balance"]];
  if (vatApplicable) {
    if (matches("vat payable")) exportRows.push(["VAT Payable", balance(vatPayable, currency, amountDisplay, numberFormat, showCurrencySymbol)]);
    if (matches("vat receivable")) exportRows.push(["VAT Receivable", balance(vatReceivable, currency, amountDisplay, numberFormat, showCurrencySymbol)]);
    if (matches("net vat payable", "net vat receivable")) exportRows.push([netVat >= 0 ? "Net VAT Payable" : "Net VAT Receivable", balance(-netVat, currency, amountDisplay, numberFormat, showCurrencySymbol)]);
  }
  if (tdsApplicable) {
    if (matches("tds payable")) exportRows.push(["TDS Payable", balance(tdsPayable, currency, amountDisplay, numberFormat, showCurrencySymbol)]);
    if (matches("tds receivable")) exportRows.push(["TDS Receivable", balance(tdsReceivable, currency, amountDisplay, numberFormat, showCurrencySymbol)]);
    if (matches("net tds payable", "net tds receivable")) exportRows.push([netTds >= 0 ? "Net TDS Payable" : "Net TDS Receivable", balance(-netTds, currency, amountDisplay, numberFormat, showCurrencySymbol)]);
  }
  if (matches("income tax", "estimated tax")) exportRows.push(["Income Tax Payable (P&L Estimate)", incomeTaxEstimate === null ? "Configure an income tax method" : balance(incomeTaxPayable, currency, amountDisplay, numberFormat, showCurrencySymbol)]);
  const hasVisiblePanel = exportRows.length > 1;
  const plainMoney = (value: number) => `${showCurrencySymbol && currency ? `${currency} ` : ""}${new Intl.NumberFormat(numberFormat, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(value))}`;

  return <main className="space-y-5">
    <div className="space-y-4">
      <div className="print:hidden"><ReportsBackButton onBack={onBack} onDestination={onDashboard} reportCategory="Taxation and Compliance" /></div>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <ReportPageIcon icon={BadgePercent} reportId="tax-summary" />
          <div><h1 className="text-2xl font-bold tracking-tight text-foreground">Tax Summary</h1><p className="mt-1 text-sm text-muted-foreground">VAT, TDS, and income tax balances for the selected period.</p></div>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <Button type="button" variant="outline" onClick={() => window.print()} disabled={loading}><Printer className="mr-2 h-4 w-4" />Print</Button>
          <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" disabled={loading || exportBusy}>{exportBusy ? "Exporting…" : "Export"}<Download className="ml-2 h-4 w-4" /><ChevronDown className="ml-1 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" width={180}>
            <DropdownMenuItem onClick={() => void onExport("pdf", exportRows)}><FileDown className="mr-2 h-4 w-4" />PDF</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void onExport("xlsx", exportRows)}><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void onExport("csv", exportRows)}><FileDown className="mr-2 h-4 w-4" />CSV</DropdownMenuItem>
          </DropdownMenuContent></DropdownMenu>
        </div>
      </header>
    </div>

    <div className="sticky top-16 z-40 print:hidden">{filterBar}</div>

    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><span>{error}</span><Button type="button" variant="outline" onClick={onRetry} disabled={loading}>Retry</Button></div>}
    {loading && !company ? <ReportLoadingSkeleton label="tax summary" columns={6} summaryCards={4} /> : null}

    {company && <>
      {vatApplicable && (matches("vat payable") || matches("vat receivable") || matches("net vat")) && <section aria-label="VAT balances" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {matches("vat payable") && <MetricCard title="VAT Payable" icon={ReceiptText} tone="amber"><div className="whitespace-nowrap text-xl font-black tabular-nums text-foreground">{balance(vatPayable, currency, amountDisplay, numberFormat, showCurrencySymbol)}</div></MetricCard>}
        {matches("vat receivable") && <MetricCard title="VAT Receivable" icon={ReceiptText} tone="blue"><div className="whitespace-nowrap text-xl font-black tabular-nums text-foreground">{balance(vatReceivable, currency, amountDisplay, numberFormat, showCurrencySymbol)}</div></MetricCard>}
        {matches("net vat") && <MetricCard title={netVat >= 0 ? "Net VAT Payable" : "Net VAT Receivable"} icon={Landmark} tone={netVat > 0 ? "amber" : "green"}><div className="whitespace-nowrap text-xl font-black tabular-nums text-foreground">{balance(-netVat, currency, amountDisplay, numberFormat, showCurrencySymbol)}</div></MetricCard>}
      </section>}

      {tdsApplicable && (matches("tds payable") || matches("tds receivable") || matches("net tds")) && <section aria-label="TDS balances" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {matches("tds payable") && <MetricCard title="TDS Payable" icon={FileText} tone="amber"><div className="whitespace-nowrap text-xl font-black tabular-nums text-foreground">{balance(tdsPayable, currency, amountDisplay, numberFormat, showCurrencySymbol)}</div></MetricCard>}
        {matches("tds receivable") && <MetricCard title="TDS Receivable" icon={FileText} tone="blue"><div className="whitespace-nowrap text-xl font-black tabular-nums text-foreground">{balance(tdsReceivable, currency, amountDisplay, numberFormat, showCurrencySymbol)}</div></MetricCard>}
        {matches("net tds") && <MetricCard title={netTds >= 0 ? "Net TDS Payable" : "Net TDS Receivable"} icon={Landmark} tone={netTds > 0 ? "amber" : "green"}><div className="whitespace-nowrap text-xl font-black tabular-nums text-foreground">{balance(-netTds, currency, amountDisplay, numberFormat, showCurrencySymbol)}</div></MetricCard>}
      </section>}

      {matches("income tax", "estimated tax") && <section aria-label="Income tax estimate" className="mx-auto w-full max-w-3xl">
        <MetricCard title="Income Tax Payable · P&L Estimate" icon={Calculator} tone={incomeTaxEstimate === null ? "amber" : "blue"}>
          {incomeTaxEstimate !== null ? <><div className="whitespace-nowrap text-xl font-black tabular-nums text-foreground">{balance(incomeTaxPayable, currency, amountDisplay, numberFormat, showCurrencySymbol)}</div><p className="mt-1 text-xs text-muted-foreground">Calculated from P&L profit before tax of {plainMoney(num(profitBeforeTax))}.</p></> : <><p className="text-sm font-semibold text-foreground">Choose an income tax method</p><p className="mt-1 text-xs text-muted-foreground">PAN registration alone doesn’t determine the applicable income tax method.</p><Button type="button" variant="link" className="mt-1 h-auto p-0" onClick={onConfigure}>Configure income tax</Button></>}
          <p className="mt-3 border-t border-border/60 pt-3 text-xs leading-relaxed text-muted-foreground"><strong className="text-foreground">Planning estimate only.</strong> Accounting profit can differ from taxable income. This estimate excludes adjustments, deductions, advances or credits, concessions, and qualifying turnover-based or presumptive schemes. Confirm the applicable fiscal-year schedule before relying on it.</p>
        </MetricCard>
      </section>}

      {!hasVisiblePanel && <p role="status" className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">No tax panels match “{searchQuery}”.</p>}
    </>}
  </main>;
}
