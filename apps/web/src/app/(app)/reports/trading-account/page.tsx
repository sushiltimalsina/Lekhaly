"use client";

import { TradingAccountReport } from "@lekhaly/ui";
import { stepUp } from "@/lib/api/auth";
import { exportTradingAccount, getTradingAccount } from "@/lib/api/reports";

export default function TradingAccountPage() {
  return <TradingAccountReport getReport={getTradingAccount} exportReport={exportTradingAccount} authorizeExport={stepUp} />;
}
