"use client";

import { LedgerBookReportPage } from "@lekhaly/ui";
import { getLedgerBookReport } from "@/lib/api/reports";

export default function AccountingReportPage() {
  return <LedgerBookReportPage kind="general" getReport={getLedgerBookReport} />;
}
