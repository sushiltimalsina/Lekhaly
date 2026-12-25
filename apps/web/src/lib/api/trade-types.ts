import { apiClient } from "./client";
export type TradeTypeScope = "both" | "sales" | "purchases";
export type TradeTypeRecord = { id: string; name: string; appliesTo: TradeTypeScope; isActive: boolean; sortOrder: number };
export async function listTradeTypes(params: { appliesTo?: TradeTypeScope; isActive?: boolean; take?: number } = {}) { return apiClient.get("/trade-types", { params }); }
export async function createTradeType(data: { name: string; appliesTo?: TradeTypeScope; isActive?: boolean }) { return apiClient.post("/trade-types", data); }
export async function updateTradeType(id: string, data: { name?: string; appliesTo?: TradeTypeScope; isActive?: boolean }) { return apiClient.patch(`/trade-types/${id}`, data); }
export async function deleteTradeType(id: string) { return apiClient.delete(`/trade-types/${id}`); }
export async function reorderTradeTypes(items: { id: string; sortOrder: number }[]) { return apiClient.patch("/trade-types/reorder", items); }
