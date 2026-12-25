import { listTradeTypes, createTradeType, updateTradeType, deleteTradeType, reorderTradeTypes } from "./trade-types";
export async function listPurchaseTypes(params: { isActive?: boolean; take?: number } = {}) { return listTradeTypes({ ...params, appliesTo: "purchases" }); }
export async function createPurchaseType(data: { name: string; isActive?: boolean }) { return createTradeType({ ...data, appliesTo: "purchases" }); }
export async function updatePurchaseType(id: string, data: { name?: string; isActive?: boolean }) { return updateTradeType(id, data); }
export async function deletePurchaseType(id: string) { return deleteTradeType(id); }
export async function reorderPurchaseTypes(items: { id: string; sortOrder: number }[]) { return reorderTradeTypes(items); }
