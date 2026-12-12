"use client";

import * as React from "react";
import { VatRegisterReport, type VatRegisterRow, type VatRegisterSummary } from "@lekhaly/ui";
import { getVatReport, getVatSummary } from "@/lib/api/taxes";

export default function VatReportPage() {
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [rows, setRows] = React.useState<VatRegisterRow[]>([]);
  const [summary, setSummary] = React.useState<VatRegisterSummary | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async (period: { from?: string; to?: string }) => {
    setLoading(true);
    setError(null);
    try {
      const [report, totals] = await Promise.all([getVatReport(period), getVatSummary(period)]);
      setRows(report.rows);
      setSummary(totals);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load VAT register.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load({});
  }, [load]);

  return (
    <VatRegisterReport
      rows={rows}
      summary={summary}
      from={from}
      to={to}
      loading={loading}
      error={error}
      onFromChange={setFrom}
      onToChange={setTo}
      onApply={() => void load({ from: from || undefined, to: to || undefined })}
      onRetry={() => void load({ from: from || undefined, to: to || undefined })}
    />
  );
}
