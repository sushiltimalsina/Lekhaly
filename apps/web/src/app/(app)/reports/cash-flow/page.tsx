"use client";

import { CashFlowReportPage } from "@lekhaly/ui";
import { stepUp } from "@/lib/api/auth";
import { exportCashFlow, getCashFlow } from "@/lib/api/reports";
import * as React from "react";
import { useRouter } from "next/navigation";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { useReportDisplay } from "@/lib/report-display";
const date = (value?: Date | null) => value ? `${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,"0")}-${String(value.getDate()).padStart(2,"0")}` : undefined;

export default function CashFlowPage() {
  const router=useRouter(); const [period,setPeriod]=React.useState<{from?:string;to?:string}>({});
  const {formatAmount,formatDate}=useReportDisplay();
  const filterBar=<AdvancedFilterBar config={{search:{enabled:false},dateRange:{enabled:true,defaultRange:"this_year",allowCustom:true,allowComparison:false,rangeLabels:{this_year:"Current Fiscal Year"}},filters:[],columns:[],theme:{accentColor:"blue",density:"comfortable",variant:"flat"}}} className="print:hidden" onChange={(state:FilterValueState)=>{const next={from:date(state.dateRange?.from),to:date(state.dateRange?.to)};if(next.from&&next.to&&(next.from!==period.from||next.to!==period.to))setPeriod(next);}}/>;
  return <CashFlowReportPage getReport={getCashFlow} exportReport={exportCashFlow} authorizeExport={stepUp} filterBar={filterBar} initialQuery={period} formatAmount={(value,code)=>formatAmount(value,code)} formatDate={formatDate} onBack={()=>router.back()} onDashboard={()=>router.push("/dashboard")} />;
}
