import * as React from "react";
import { Activity, FileText, ListTree } from "lucide-react";
import { cn } from "@/lib/utils";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";

export type TransactionDetailTab = "details" | "ledger" | "activity";

type Props = {
  active: TransactionDetailTab;
  onChange: (tab: TransactionDetailTab) => void;
  detailsLabel?: string;
  ledgerHref?: string;
  createdAt?: string;
  status?: string;
  currencySymbol?: string;
  ledgerLines?: any[];
};

export default function TransactionDetailTabs({ active, onChange, detailsLabel = "Document Details", ledgerHref, createdAt, status, currencySymbol = "₹", ledgerLines = [] }: Props) {
  const [configuredCurrency, setConfiguredCurrency] = React.useState(() => getCurrencySettings().currencySymbol);
  React.useEffect(() => subscribeUi((next) => setConfiguredCurrency(next.currencySymbol)), []);
  const displayCurrency = configuredCurrency || currencySymbol;
  const tabs = [["details", detailsLabel, FileText], ["ledger", "Ledger Entries", ListTree], ["activity", "Activity & Audit", Activity]] as const;
  const debit = ledgerLines.reduce((sum, line) => sum + Number(line.debit || 0), 0);
  const credit = ledgerLines.reduce((sum, line) => sum + Number(line.credit || 0), 0);
  const balanced = Math.abs(debit - credit) < 0.005;

  return <div className="transaction-detail-tabs w-full" data-active={active}>
    <style>{`.transaction-detail-tabs[data-active="ledger"] ~ *, .transaction-detail-tabs[data-active="activity"] ~ * { display: none; }`}</style>
    <div className="flex w-full items-center gap-1 border-b border-slate-200 dark:border-slate-800" role="tablist">
      {tabs.map(([key, label, Icon]) => <button key={key} type="button" role="tab" aria-selected={active === key} onClick={() => onChange(key)} className={cn("flex flex-1 items-center justify-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors", active === key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}><Icon className="h-4 w-4" />{label}</button>)}
    </div>

    {active === "ledger" && <section className="mx-0 mt-6 overflow-hidden rounded-3xl border bg-white/90 p-8 text-slate-900 shadow-sm dark:bg-slate-900/80 dark:text-slate-100">
      <div className="mb-6 flex items-center justify-between border-b border-slate-200 pb-5 dark:border-slate-800"><h2 className="text-xl font-semibold">Ledger Entries</h2><span className={cn("text-xs font-bold uppercase tracking-wider", balanced ? "text-emerald-500" : "text-rose-500")}>{balanced ? "Balanced" : "Unbalanced"}</span></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-sm"><thead><tr className="border-b border-slate-200 text-left text-xs font-bold uppercase tracking-wider text-slate-400 dark:border-slate-800"><th className="px-0 py-4">Account / Party</th><th className="px-4 py-4 text-right">Debit ({displayCurrency})</th><th className="px-0 py-4 text-right">Credit ({displayCurrency})</th></tr></thead><tbody>
        {ledgerLines.map((line, index) => { const account = line.account?.name || line.accountName || line.party?.name || line.partyName || "Ledger account"; const party = line.party?.name || line.partyName; const accountId = line.account?.id || line.accountId; const partyId = line.party?.id || line.partyId; const href = partyId ? `/reports/ledger?partyId=${encodeURIComponent(partyId)}` : accountId ? `/reports/ledger?accountId=${encodeURIComponent(accountId)}` : undefined; const lineDebit = Number(line.debit || 0); const lineCredit = Number(line.credit || 0); return <tr key={line.id || index} className="border-b border-slate-100 last:border-b-0 dark:border-slate-800"><td className="px-0 py-4 align-top"><div className="font-medium">{href ? <a href={href} className="underline-offset-4 hover:text-primary hover:underline">{account}</a> : account}</div>{party && party !== account && <div className="mt-1 text-slate-500">{party}</div>}</td><td className="px-4 py-4 text-right align-top font-mono tabular-nums font-medium text-emerald-500">{lineDebit ? lineDebit.toFixed(2) : "—"}</td><td className="px-0 py-4 text-right align-top font-mono tabular-nums font-medium text-rose-400">{lineCredit ? lineCredit.toFixed(2) : "—"}</td></tr>; })}
        {!ledgerLines.length && <tr><td colSpan={3} className="px-7 py-10 text-center text-slate-400">No persisted ledger entries are available.</td></tr>}
      </tbody><tfoot><tr className="border-t border-slate-200 font-semibold dark:border-slate-800"><td className="px-0 py-5">Total</td><td className="px-4 py-5 text-right font-mono tabular-nums text-emerald-500">{debit.toFixed(2)}</td><td className="px-0 py-5 text-right font-mono tabular-nums text-rose-400">{credit.toFixed(2)}</td></tr></tfoot></table></div>
      {ledgerHref && <div className="border-t border-slate-200 px-6 py-4 dark:border-slate-800"><a href={ledgerHref} className="text-sm font-semibold text-primary hover:underline">View full accounting voucher</a></div>}
    </section>}

    {active === "activity" && <section className="mt-5 rounded-2xl border border-slate-200 p-6 dark:border-slate-800"><h2 className="text-xl font-semibold">Activity &amp; Audit</h2><div className="mt-5 space-y-5"><div className="flex gap-4"><span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-primary" /><div><div className="font-medium">Document created</div><div className="text-sm text-muted-foreground">{createdAt ? new Date(createdAt).toLocaleString() : "Creation time unavailable"}</div><div className="text-sm text-muted-foreground">Uploaded by System</div></div></div>{status && <div className="flex gap-4"><span className={cn("mt-1 h-3 w-3 shrink-0 rounded-full", status.toLowerCase() === "posted" ? "bg-emerald-400" : "bg-slate-400")} /><div><div className="font-medium">Document {status.toLowerCase()}</div><div className="text-sm text-muted-foreground">Status recorded on this document</div><div className="text-sm text-muted-foreground">Actor: System</div></div></div>}</div></section>}
  </div>;
}
