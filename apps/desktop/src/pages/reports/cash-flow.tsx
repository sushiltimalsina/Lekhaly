import * as React from "react";
import { useNavigate } from "react-router-dom";
import { CashFlowReportPage } from "@lekhaly/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { useReportDisplay } from "@/lib/report-display";
import { stepUp } from "@/lib/api/auth";
import { exportCashFlow, getCashFlow } from "@/lib/api/reports";
const date=(v?:Date|null)=>v?`${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,"0")}-${String(v.getDate()).padStart(2,"0")}`:undefined;

export default function CashFlowPage() {
  const navigate=useNavigate();const [period,setPeriod]=React.useState<{from?:string;to?:string}>({});const {formatAmount,formatDate}=useReportDisplay();
  const filterBar=<AdvancedFilterBar config={{search:{enabled:false},dateRange:{enabled:true,defaultRange:"this_year",allowCustom:true,allowComparison:false,rangeLabels:{this_year:"Current Fiscal Year"}},filters:[],columns:[],theme:{accentColor:"blue",density:"comfortable",variant:"flat"}}} className="print:hidden" onChange={(s:FilterValueState)=>{const next={from:date(s.dateRange?.from),to:date(s.dateRange?.to)};if(next.from&&next.to)setPeriod(next);}}/>;
  return <CashFlowReportPage getReport={getCashFlow} exportReport={exportCashFlow} authorizeExport={stepUp} filterBar={filterBar} initialQuery={period} formatAmount={(value,code)=>formatAmount(value,code)} formatDate={formatDate} onBack={()=>navigate(-1)} onDashboard={()=>navigate("/dashboard")} />;
}
