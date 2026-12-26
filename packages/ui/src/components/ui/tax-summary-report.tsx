import * as React from "react";
import { BadgePercent, Calculator, FileText, Landmark, ReceiptText, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "./button";
import { Card, CardContent } from "./card";
import { ReportsBackButton } from "../reports-back-button";
import type { VatRegisterSummary } from "./vat-register-report";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";

export type TaxSummaryCompany = {
  taxRegistrationStatus?: string | null;
  tdsEnabled?: boolean;
  incomeTaxMethod?: string | null;
  incomeTaxCustomRate?: number | string | null;
  currency?: string | null;
};

type Props = {
  data: VatRegisterSummary | null;
  withholding?: { payable: string; receivable: string; netPayable: string; entries: number } | null;
  withholdingRows?: Array<{ id: string; voucherNumber: string | null; voucherType: string; date: string; dateBs?: string | null; party?: { id: string; name: string } | null; account: { code: string; name: string }; rule: { code: string; name: string; rate: string } | null; base: string; amount: string }>;
  company: TaxSummaryCompany | null;
  profitBeforeTax: string | number | null;
  from: string;
  to: string;
  loading: boolean;
  error: string | null;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onApply: () => void;
  onRetry: () => void;
  onBack: () => void;
  onDashboard: () => void;
  onConfigure: () => void;
};

const num = (value: unknown) => Number(value ?? 0);
const inr = (value: number) => value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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

function money(value: number, currency: string) {
  return `${currency} ${inr(value)}`;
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
  data, withholding, withholdingRows = [], company, profitBeforeTax, from, to, loading, error,
  onFromChange, onToChange, onApply, onRetry, onBack, onDashboard, onConfigure,
}: Props) {
  const vatApplicable = company?.taxRegistrationStatus === "vat_registered";
  const tdsApplicable = company?.tdsEnabled === true;
  const currency = company?.currency || "NPR";
  const incomeTaxEstimate = estimateIncomeTax(num(profitBeforeTax), company?.incomeTaxMethod, num(company?.incomeTaxCustomRate));
  const netVat = num(data?.netVat);
  const netTds = num(withholding?.netPayable);

  return <main className="space-y-5">
    <div className="space-y-4">
      <ReportsBackButton onBack={onBack} onDestination={onDashboard} reportCategory="Taxation and Compliance" />
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><BadgePercent className="h-6 w-6" /></span>
          <div><h1 className="text-2xl font-bold tracking-tight text-foreground">Tax Summary</h1><p className="mt-1 text-sm text-muted-foreground">VAT, TDS, and estimated income tax for the selected period.</p></div>
        </div>
        <Button type="button" variant="outline" onClick={onRetry} disabled={loading} className="gap-2"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />Refresh</Button>
      </header>
    </div>

    <form onSubmit={(event) => { event.preventDefault(); onApply(); }} className="sticky top-16 z-30 flex flex-col gap-3 rounded-2xl border border-border/70 bg-background/95 p-3 shadow-lg shadow-foreground/5 backdrop-blur sm:flex-row sm:items-end sm:px-4 print:hidden">
      <div className="mr-auto hidden min-w-32 sm:block"><div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Report Period</div><div className="mt-1 text-sm font-semibold">Tax activity</div></div>
      <label className="text-xs font-semibold text-muted-foreground">From<input type="date" aria-label="Period from" value={from} onChange={(event) => onFromChange(event.target.value)} className="mt-1 block h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground" /></label>
      <label className="text-xs font-semibold text-muted-foreground">To<input type="date" aria-label="Period to" value={to} onChange={(event) => onToChange(event.target.value)} className="mt-1 block h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground" /></label>
      <Button type="submit" disabled={loading} className="h-10">{loading ? "Loading…" : "Apply filters"}</Button>
    </form>

    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><span>{error}</span><Button type="button" variant="outline" onClick={onRetry} disabled={loading}>Retry</Button></div>}
    {loading && !company ? <ReportLoadingSkeleton label="tax summary" columns={6} summaryCards={4} /> : null}

    {company && !loading && !vatApplicable && !tdsApplicable && incomeTaxEstimate === null && <Card className="border-dashed"><CardContent className="flex flex-col items-center gap-3 py-12 text-center"><ShieldCheck className="h-8 w-8 text-muted-foreground" /><div><h2 className="font-semibold">No tax sections configured</h2><p className="mt-1 max-w-xl text-sm text-muted-foreground">VAT is shown for VAT-registered businesses, TDS when enabled, and income tax after its method is set in Tax Configuration.</p></div><Button type="button" onClick={onConfigure}>Open Tax Configuration</Button></CardContent></Card>}

    {company && <>
      <section aria-label="Tax summary metrics" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 print:hidden">
        {vatApplicable && <>
          <MetricCard title="VAT activity · sales / purchases" icon={ReceiptText} tone="blue"><div className="grid grid-cols-2 gap-3"><div><div className="text-[11px] text-muted-foreground">Output VAT</div><div className="mt-1 whitespace-nowrap text-sm font-black tabular-nums text-foreground">{money(num(data?.totalSalesVat), currency)}</div></div><div><div className="text-[11px] text-muted-foreground">Input VAT recorded</div><div className="mt-1 whitespace-nowrap text-sm font-black tabular-nums text-foreground">{money(num(data?.totalPurchaseVat), currency)}</div></div></div></MetricCard>
          <MetricCard title={netVat >= 0 ? "Net VAT payable" : "Net VAT credit"} icon={Landmark} tone={netVat > 0 ? "amber" : "green"}><div className="whitespace-nowrap text-xl font-black tabular-nums text-foreground">{money(Math.abs(netVat), currency)}</div><p className="mt-1 text-xs text-muted-foreground">Sales VAT less recorded purchase VAT. Claimable input credit may differ.</p></MetricCard>
        </>}
        {tdsApplicable && <MetricCard title={netTds >= 0 ? "Net TDS payable" : "Net TDS receivable"} icon={FileText} tone={netTds > 0 ? "amber" : "green"}><div className="whitespace-nowrap text-xl font-black tabular-nums text-foreground">{money(Math.abs(netTds), currency)}</div><div className="mt-2 grid grid-cols-2 gap-2 text-xs"><span className="text-muted-foreground">Payable outstanding <strong className="block text-foreground">{money(num(withholding?.payable), currency)}</strong></span><span className="text-muted-foreground">Receivable <strong className="block text-foreground">{money(num(withholding?.receivable), currency)}</strong></span></div></MetricCard>}
        {incomeTaxEstimate !== null ? <MetricCard title="Expected income tax · estimate" icon={Calculator} tone="blue"><div className="whitespace-nowrap text-xl font-black tabular-nums text-foreground">{money(incomeTaxEstimate, currency)}</div><p className="mt-1 text-xs text-muted-foreground">Applied to accounting profit before tax of {money(num(profitBeforeTax), currency)}.</p></MetricCard>
          : <MetricCard title="Expected income tax" icon={Calculator} tone="amber"><p className="text-sm font-semibold text-foreground">Choose a tax method</p><p className="mt-1 text-xs text-muted-foreground">PAN registration alone doesn’t set an income tax rate.</p><Button type="button" variant="link" className="mt-1 h-auto p-0" onClick={onConfigure}>Configure estimate</Button></MetricCard>}
      </section>

      {incomeTaxEstimate !== null && <section className="flex items-start gap-3 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm text-muted-foreground"><Calculator className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><p><strong className="text-foreground">Planning estimate only.</strong> Accounting profit is not the same as taxable income. The estimate excludes tax adjustments, deductions, advances/credits, concessions, and any qualifying turnover-based or presumptive scheme. Confirm the applicable fiscal-year schedule before relying on it.</p></section>}

      {tdsApplicable && <Card className="overflow-hidden border-border/50 shadow-xl shadow-foreground/5" aria-label="TDS register">
        <div className="border-b border-border/60 px-5 py-4"><h2 className="font-semibold">Posted TDS activity</h2><p className="mt-1 text-sm text-muted-foreground">Posted withholding for the selected period · {withholding?.entries ?? 0} entries. Draft vouchers are excluded.</p></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-sm"><thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Voucher</th><th className="px-4 py-3">Party</th><th className="px-4 py-3">TDS rule</th><th className="px-4 py-3 text-right">Base</th><th className="px-4 py-3 text-right">Withheld</th><th className="px-4 py-3">Ledger</th></tr></thead><tbody>{withholdingRows.map((row) => <tr key={row.id} className="border-t border-border"><td className="px-4 py-3 tabular-nums">{row.dateBs || new Date(row.date).toLocaleDateString()}</td><td className="px-4 py-3 font-medium">{row.voucherNumber || row.voucherType}</td><td className="px-4 py-3">{row.party?.name || "—"}</td><td className="px-4 py-3">{row.rule ? `${row.rule.code} · ${row.rule.name} (${row.rule.rate}%)` : "—"}</td><td className="px-4 py-3 text-right tabular-nums">{money(num(row.base), currency)}</td><td className="px-4 py-3 text-right font-semibold tabular-nums">{money(num(row.amount), currency)}</td><td className="px-4 py-3">{row.account.code} · {row.account.name}</td></tr>)}{withholdingRows.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">No posted TDS entries for this period.</td></tr>}</tbody></table></div>
      </Card>}
    </>}
  </main>;
}
