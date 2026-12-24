"use client";

import * as React from "react";
import { TaxSummaryReport } from "@lekhaly/ui";
import { getVatSummary, getWithholdingRegister, getWithholdingSummary } from "@/lib/api/taxes";
import type { VatRegisterSummary } from "@lekhaly/ui";

export default function TaxSummaryPage() {
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [data, setData] = React.useState<VatRegisterSummary | null>(null);
  const [withholding, setWithholding] = React.useState<{ payable: string; receivable: string; netPayable: string; entries: number } | null>(null);
  const [withholdingRows, setWithholdingRows] = React.useState<Awaited<ReturnType<typeof getWithholdingRegister>>>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async (period: { from?: string; to?: string }) => {
    setLoading(true);
    setError(null);
    setData(null);
    try {
      const [vat, tds, tdsRows] = await Promise.all([getVatSummary(period), getWithholdingSummary(period), getWithholdingRegister(period)]);
      setData(vat);
      setWithholding(tds);
      setWithholdingRows(tdsRows);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load tax summary.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load({});
  }, [load]);

  return (
    <TaxSummaryReport
      data={data}
      withholding={withholding}
      withholdingRows={withholdingRows}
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
