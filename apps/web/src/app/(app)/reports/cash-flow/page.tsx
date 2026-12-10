"use client";

import PageHeader from "@/components/app/page-header";

export default function CashFlowPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Cash Flow Statement"
        description="A cash flow report will be available when cash movements can be classified and reconciled from posted ledger data."
      />
      <section
        role="status"
        className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-950 dark:text-amber-100"
      >
        <h2 className="font-semibold">This report is not available yet</h2>
        <p className="mt-2 max-w-3xl leading-6">
          The current application does not provide verified operating, investing, and financing cash-flow classifications.
          No estimates or sample figures are shown.
        </p>
      </section>
    </div>
  );
}
