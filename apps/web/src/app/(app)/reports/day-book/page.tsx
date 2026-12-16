"use client";

import { LedgerBookReportPage } from "@lekhaly/ui";
import { stepUp } from "@/lib/api/auth";
import { exportLedgerBookReport, getLedgerBookReport } from "@/lib/api/reports";

export default function AccountingReportPage() {
  return <LedgerBookReportPage kind="day-book" getReport={getLedgerBookReport} exportReport={exportLedgerBookReport} authorizeExport={stepUp} />;
}
