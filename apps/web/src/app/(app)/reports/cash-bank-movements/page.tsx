"use client";

import * as React from "react";
import {
  AccountSummaryReport,
  type AccountSummaryQuery,
  type AccountSummaryResponse,
} from "@lekhaly/ui";
import { getCashBankMovements } from "@/lib/api/reports";

const initialFilters: AccountSummaryQuery = { page: 1, pageSize: 50 };

export default function CashBankMovementsPage() {
  const [filters, setFilters] = React.useState(initialFilters);
  const [data, setData] = React.useState<AccountSummaryResponse | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback(async (query: AccountSummaryQuery) => {
    setLoading(true);
    setError(null);
    setData(null);
    try {
      setData(await getCashBankMovements(query));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load cash and bank movements.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load(initialFilters);
  }, [load]);

  return (
    <AccountSummaryReport
      mode="cash-bank"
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
