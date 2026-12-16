"use client";

import * as React from "react";
import { VatReconciliationReport, type VatReconciliationResponse } from "@lekhaly/ui";
import { getVatReconciliation } from "@/lib/api/reports";

export default function VatReconciliationPage() {
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [data, setData] = React.useState<VatReconciliationResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async (period: { from?: string; to?: string }) => {
    setLoading(true);
    setError(null);
    try {
      setData(await getVatReconciliation(period));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load VAT reconciliation.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load({});
  }, [load]);

  return (
    <VatReconciliationReport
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
