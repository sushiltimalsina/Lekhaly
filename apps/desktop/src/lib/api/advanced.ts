import { apiRequest } from "./client";

export function runReconciliation(sessionId: string) {
  return apiRequest<any>({ method: "POST", path: `/banking/reconciliation/sessions/${sessionId}/run` });
}
export function getReconciliation(sessionId: string) {
  return apiRequest<any>({ method: "GET", path: `/banking/reconciliation/sessions/${sessionId}` });
}
export function reviewReconciliationMatch(matchId: string, action: "accept" | "reject" | "manual", voucherId?: string, voucherLineId?: string) {
  return apiRequest<any>({ method: "POST", path: `/banking/reconciliation/matches/${matchId}/review`, body: { action, voucherId, voucherLineId } });
}
export function integrityDashboard() {
  return apiRequest<any>({ method: "GET", path: "/integrity/dashboard" });
}
export function verifyIntegrityBatch(batchId: string) {
  return apiRequest<any>({ method: "POST", path: `/integrity/batches/${batchId}/verify` });
}
export function verifyIntegrityRecord(voucherId: string) {
  return apiRequest<any>({ method: "POST", path: `/integrity/records/${voucherId}/verify` });
}
export function anomalyDashboard() {
  return apiRequest<any>({ method: "GET", path: "/anomalies/dashboard" });
}
export function reviewAnomaly(alertId: string, status: "legitimate" | "dismissed" | "escalated" | "resolved", notes?: string) {
  return apiRequest<any>({ method: "POST", path: `/anomalies/alerts/${alertId}/review`, body: { status, notes } });
}
