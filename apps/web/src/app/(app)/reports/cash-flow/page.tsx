"use client";

import { CashFlowReportPage } from "@lekhaly/ui";
import { stepUp } from "@/lib/api/auth";
import { exportCashFlow, getCashFlow } from "@/lib/api/reports";

export default function CashFlowPage() {
  return <CashFlowReportPage getReport={getCashFlow} exportReport={exportCashFlow} authorizeExport={stepUp} />;
}
