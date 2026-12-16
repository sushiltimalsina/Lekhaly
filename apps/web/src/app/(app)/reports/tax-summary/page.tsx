"use client";

import * as React from "react";
import { TaxSummaryReport } from "@lekhaly/ui";
import { getVatSummary } from "@/lib/api/taxes";
import type { VatRegisterSummary } from "@lekhaly/ui";

export default function TaxSummaryPage() {
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [data, setData] = React.useState<VatRegisterSummary | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async (period: { from?: string; to?: string }) => {
    setLoading(true);
    setError(null);
    setData(null);
    try {
      setData(await getVatSummary(period));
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
