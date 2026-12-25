import { apiClient } from "./client";
import { listTradeTypes, createTradeType, updateTradeType, deleteTradeType, reorderTradeTypes } from "./trade-types";
export async function listSaleTypes(params: { isActive?: boolean; take?: number } = {}) { return listTradeTypes({ ...params, appliesTo: "sales" }); }
export async function createSaleType(data: { name: string; isActive?: boolean }) { return createTradeType({ ...data, appliesTo: "sales" }); }
export async function updateSaleType(id: string, data: { name?: string; isActive?: boolean }) { return updateTradeType(id, data); }
export async function deleteSaleType(id: string) { return deleteTradeType(id); }
export async function reorderSaleTypes(items: { id: string; sortOrder: number }[]) { return reorderTradeTypes(items); }
