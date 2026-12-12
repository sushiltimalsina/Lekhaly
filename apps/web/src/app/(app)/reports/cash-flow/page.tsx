"use client";

import * as React from "react";
import { CashFlowReport, type CashFlowQuery, type CashFlowReportResult } from "@lekhaly/ui";
import { getCashFlow } from "@/lib/api/reports";

const initialFilters: CashFlowQuery = { page: 1, pageSize: 50 };

export default function CashFlowPage() {
  const [filters, setFilters] = React.useState(initialFilters);
  const [data, setData] = React.useState<CashFlowReportResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback(async (query: CashFlowQuery) => {
    setLoading(true);
    setError(null);
    try {
      setData(await getCashFlow(query));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load the cash flow statement.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load(initialFilters);
  }, [load]);

  return (
    <CashFlowReport
      data={data}
      filters={filters}
      loading={loading}
      error={error}
      onFilterChange={setFilters}
      onApply={() => void load(filters)}
      onRetry={() => void load(filters)}
      onPageChange={(page) => {
        const next = { ...filters, page };
        setFilters(next);
        void load(next);
      }}
      onPrint={() => window.print()}
    />
  );
}
