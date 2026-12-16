"use client";

import * as React from "react";
import { CashFlowReport, type CashFlowQuery, type CashFlowReportResult } from "@lekhaly/ui";
import { exportCashFlow, getCashFlow } from "@/lib/api/reports";

const initialFilters: CashFlowQuery = { page: 1, pageSize: 50 };

export default function CashFlowPage() {
  const [filters, setFilters] = React.useState(initialFilters);
  const [data, setData] = React.useState<CashFlowReportResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);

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

  const handleExport = async (format: "csv" | "xlsx" | "pdf") => {
    setExporting(true);
    setError(null);
    try {
      const result = await exportCashFlow({ ...filters, format });
      const bytes = Uint8Array.from(atob(result.contentBase64), (char) => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: result.contentType }));
      const link = document.createElement("a");
      link.href = url;
      link.download = result.fileName || `cash-flow.${format}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : `Could not export the cash flow as ${format.toUpperCase()}.`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <CashFlowReport
      data={data}
      filters={filters}
      loading={loading}
      error={error}
      exporting={exporting}
      onFilterChange={setFilters}
      onApply={() => void load(filters)}
      onRetry={() => void load(filters)}
      onExport={(format) => void handleExport(format)}
      onPageChange={(page) => {
        const next = { ...filters, page };
        setFilters(next);
        void load(next);
      }}
      onPrint={() => window.print()}
    />
  );
}
