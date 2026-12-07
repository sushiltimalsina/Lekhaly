// apps/web/src/lib/api/parties.ts

import { apiRequest } from "./client";

export type PartyRecord = {
  id: string;
  name: string;
  type?: "customer" | "supplier" | "both";
  email?: string | null;
  phone?: string | null;
  mobile?: string | null;
  address?: string | null;
  pan?: string | null;
  panNumber?: string | null;
  vatNumber?: string | null;
  taxRegistrationStatus?: "unknown" | "vat_registered" | "pan_registered" | "unregistered_business" | "unregistered_individual" | "foreign";
  creditDays?: number | null;
  receivableAccountId?: string | null;
  payableAccountId?: string | null;
  isActive?: boolean;
  tradeReceivableBalance?: number | string;
  tradePayableBalance?: number | string;
  netFinancialExposure?: number | string;
};

export async function listParties(params?: { type?: string; q?: string; skip?: number; take?: number; includeBalance?: boolean }) {
  const safeParams = params?.take && params.take > 100 ? { ...params, take: 100 } : params;
  return apiRequest<PartyRecord[]>({
    method: "GET",
    path: "/parties",
    query: safeParams,
  });
}
export async function createParty(input: {
  name: string;
  type: "customer" | "supplier" | "both";
  email?: string;
  phone?: string;
  address?: string;
  panNumber?: string;
  vatNumber?: string;
  taxRegistrationStatus?: PartyRecord["taxRegistrationStatus"];
  creditDays?: number;
  openingBalance?: number;
  balanceType?: "dr" | "cr";
  receivableAccountId?: string;
  payableAccountId?: string;
}) {
  return apiRequest<PartyRecord>({
    method: "POST",
    path: "/parties",
    body: input,
  });
}

export async function getParty(id: string) {
  return apiRequest<PartyRecord>({ method: "GET", path: `/parties/${id}` });
}

export async function updateParty(id: string, input: Partial<Parameters<typeof createParty>[0]>) {
  return apiRequest<PartyRecord>({ method: "PUT", path: `/parties/${id}`, body: input });
}

export async function getPartyStatement(id: string, params?: { from?: string; to?: string; type?: "receivable" | "payable" }) {
  return apiRequest<any>({ method: "GET", path: `/parties/${id}/statement`, query: params });
}
