import { apiRequest } from "./client";

export const getIntegrityDashboard = () => apiRequest<any>({ method:"GET", path:"/integrity/dashboard" });
export const verifyIntegrityBatch = (batchId:string) => apiRequest<any>({ method:"POST", path:`/integrity/batches/${batchId}/verify` });
export const verifyIntegrityRecord = (voucherId:string) => apiRequest<any>({ method:"POST", path:`/integrity/records/${voucherId}/verify` });
export const getAnomalyDashboard = () => apiRequest<any>({ method:"GET", path:"/anomalies/dashboard" });
export const reviewAnomaly = (id:string,status:"legitimate"|"dismissed"|"escalated"|"resolved",notes?:string) =>
  apiRequest<any>({ method:"POST", path:`/anomalies/alerts/${id}/review`, body:{status,notes} });
export const runReconciliation = (sessionId:string) => apiRequest<any>({ method:"POST", path:`/banking/reconciliation/sessions/${sessionId}/run` });
export const getReconciliation = (sessionId:string) => apiRequest<any>({ method:"GET", path:`/banking/reconciliation/sessions/${sessionId}` });
