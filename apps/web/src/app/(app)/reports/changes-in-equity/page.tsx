"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { ChangesInEquityReport } from "@lekhaly/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { getChangesInEquity, exportChangesInEquity } from "@/lib/api/reports";
import { stepUp } from "@/lib/api/auth";
import { useReportDownload } from "@lekhaly/ui";
import { useReportDisplay } from "@/lib/report-display";
const inputDate = (value?: Date | null) => value ? `${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,"0")}-${String(value.getDate()).padStart(2,"0")}` : undefined;
export default function ChangesInEquityPage() {
  const router = useRouter(); const {formatAmount,formatDate}=useReportDisplay(); const [data,setData]=React.useState<any>(null); const [error,setError]=React.useState<string|null>(null); const [loading,setLoading]=React.useState(true); const [period,setPeriod]=React.useState<{from?:string;to?:string}>({});
  const exporter=useReportDownload((query:any, token?:string)=>exportChangesInEquity(query,token),stepUp);
  const load=React.useCallback(async(next=period)=>{setLoading(true);setError(null);try{setData(await getChangesInEquity(next));}catch(e){setError(e instanceof Error?e.message:"Could not load changes in equity.");}finally{setLoading(false);}},[period]); React.useEffect(()=>{void load({});},[]);
  const filterBar=<AdvancedFilterBar config={{search:{enabled:false},dateRange:{enabled:true,defaultRange:"this_year",allowCustom:true,allowComparison:false,rangeLabels:{this_year:"Current Fiscal Year"}},filters:[],columns:[],theme:{accentColor:"blue",density:"comfortable",variant:"flat"}}} className="print:hidden" onChange={(state:FilterValueState)=>{const next={from:inputDate(state.dateRange?.from),to:inputDate(state.dateRange?.to)};if(next.from&&next.to&&(next.from!==period.from||next.to!==period.to)){setPeriod(next);void load(next);}}}/>;
  return <><ChangesInEquityReport data={data} loading={loading} error={error} formatAmount={formatAmount} formatDate={formatDate} filterBar={filterBar} onBack={()=>router.back()} onDashboard={()=>router.push("/dashboard")} onExport={(format)=>void exporter.download({...period,format})} exportBusy={exporter.busy} />{exporter.feedback}</>;
}
