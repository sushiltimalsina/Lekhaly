"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ForeignCurrencyReport, useReportDownload, type VoucherReport } from "@lekhaly/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { getLedgerBookReport, exportLedgerBookReport } from "@/lib/api/reports";
import { stepUp } from "@/lib/api/auth";
import { useReportDisplay } from "@/lib/report-display";

const PAGE_SIZE = 100;
const date = (value?: Date | null) => value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}` : undefined;
type Period = { from?: string; to?: string; q?: string };

export default function ForeignCurrencyPage() {
  const router = useRouter();
  const { formatAmount, formatDate } = useReportDisplay();
  const [data, setData] = React.useState<VoucherReport | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [period, setPeriod] = React.useState<Period>({});
  const [page, setPage] = React.useState(1);
  const requestId = React.useRef(0);
  const exp = useReportDownload((query: any, token?: string) => exportLedgerBookReport("foreign-currency" as any, query, token), stepUp);

  const load = React.useCallback(async (filters: Period, nextPage: number) => {
    const request = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const result = await getLedgerBookReport("foreign-currency" as any, { ...filters, page: nextPage, pageSize: PAGE_SIZE });
      if (request === requestId.current) setData(result as VoucherReport);
    } catch (failure) {
      if (request === requestId.current) setError(failure instanceof Error ? failure.message : "Could not load foreign currency vouchers.");
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, []);

  React.useEffect(() => { void load({}, 1); }, [load]);
  const changePage = (nextPage: number) => {
    setPage(nextPage);
    void load(period, nextPage);
  };
  const bar = <AdvancedFilterBar config={{ search: { enabled: true, placeholder: "Search voucher, party, or reference..." }, dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } }, filters: [], columns: [], theme: { accentColor: "blue", density: "comfortable", variant: "flat" } }} className="print:hidden" onChange={(state: FilterValueState) => {
    const next = { from: date(state.dateRange?.from), to: date(state.dateRange?.to), q: state.search || undefined };
    setPeriod(next);
    setPage(1);
    void load(next, 1);
  }} />;

  return <><ForeignCurrencyReport data={data} loading={loading} error={error} formatAmount={formatAmount} formatDate={formatDate} filterBar={bar}
    pagination={{ page, pageSize: PAGE_SIZE, total: data?.pagination?.total ?? 0, onPageChange: changePage, disabled: loading }}
    onVoucherClick={(id) => router.push(`/vouchers/${encodeURIComponent(id)}`)}
    onBack={() => router.back()} onDashboard={() => router.push("/dashboard")} onExport={(format) => void exp.download({ ...period, format })} exportBusy={exp.busy} />{exp.feedback}</>;
}
