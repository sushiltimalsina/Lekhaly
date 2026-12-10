"use client";

import PageHeader from "@/components/app/page-header";

export default function RatiosPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance Ratios"
        description="Financial ratios will be available when their report inputs and accounting policies are verified."
      />
      <section
        role="status"
        className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-950 dark:text-amber-100"
      >
        <h2 className="font-semibold">This report is not available yet</h2>
        <p className="mt-2 max-w-3xl leading-6">
          Existing statement responses do not provide all inputs used by this report. Ratios and health labels are withheld
          rather than calculated from missing or incompatible values.
        </p>
      </section>
    </div>
  );
}
