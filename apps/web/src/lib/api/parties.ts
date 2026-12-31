// apps/web/src/lib/api/parties.ts

import { apiRequest } from "./client";

export type PartyRecord = {
  id: string;
  name: string;
  createdAt?: string;
  baseCurrency?: string | null;
  type?: "customer" | "supplier" | "both";
  email?: string | null;
  phone?: string | null;
  mobileNumber?: string | null;
  mobile?: string | null;
  address?: string | null;
  website?: string | null;
  pan?: string | null;
  panNumber?: string | null;
  vatNumber?: string | null;
  registrationReference?: string | null;
  foreignRegistrationNumber?: string | null;
  taxRegistrationStatus?: "unknown" | "vat_registered" | "pan_registered" | "unregistered_business" | "unregistered_individual" | "foreign";
  tdsEligible?: boolean;
  tdsPayableRuleId?: string | null;
  tdsReceivableRuleId?: string | null;
  creditDays?: number | null;
  creditLimit?: number | string | null;
  relatedPartyType?: "none" | "parent_company" | "subsidiary" | "fellow_subsidiary" | "associate" | "joint_venture" | "key_management" | "controlling_shareholder" | "close_family" | "director_controlled" | "other" | null;
  relatedPartyFrom?: string | null;
  relatedPartyTo?: string | null;
  relatedPartyDetails?: string | null;
  receivableAccountId?: string | null;
  payableAccountId?: string | null;
  openingVoucherId?: string | null;
  isActive?: boolean;
  tradeReceivableBalance?: number | string;
  tradePayableBalance?: number | string;
  customerAdvanceBalance?: number | string;
  supplierAdvanceBalance?: number | string;
  unappliedSupplierPaymentBalance?: number | string;
  unagedOpeningReceivableBalance?: number | string;
  unagedOpeningPayableBalance?: number | string;
  advanceAccountBalances?: Array<{
    accountId: string;
    accountCode: string;
    accountName: string;
    partyRole: "customer" | "supplier";
    controlPurpose: string;
    ledgerBalance: number | string;
    availableBalance: number | string;
  }>;
  availableAdvanceEntries?: Array<{
    id: string;
    voucherId: string;
    voucherNumber: string | null;
    referenceNo: string | null;
    voucherDate: string;
    voucherDateBs: string | null;
    advanceAccountId: string;
    accountCode: string;
    accountName: string;
    partyRole: "customer" | "supplier";
    originalAmount: number | string;
    netAmount: number | string;
    appliedAmount: number | string;
    availableAmount: number | string;
  }>;
  netFinancialExposure?: number | string;
  financialPosition?: "net_debit" | "net_credit" | "net_zero";
  overdueReceivable?: number | string;
  overduePayable?: number | string;
  openDocuments?: Array<{
    id: string;
    voucherId?: string | null;
    openingDetailId?: string;
    accountId?: string;
    invoiceNo: string | null;
    type: string;
    date: string;
    dueDate: string | null;
    total: number | string;
    allocated: number | string;
    outstanding: number | string;
    overdue: boolean;
  }>;
};

export function getPartyRole(party: Pick<PartyRecord, "type" | "receivableAccountId" | "payableAccountId">): NonNullable<PartyRecord["type"]> {
  if (party.type) return party.type;
  if (party.receivableAccountId && party.payableAccountId) return "both";
  return party.payableAccountId ? "supplier" : "customer";
}

export type PartyOpeningBalanceDetail = {
  id: string;
  accountId: string;
  referenceNo: string;
  documentDate: string;
  dueDate: string;
  amount: string | number;
  allocatedAmount: string | number;
  remainingAmount: string | number;
  account: { id: string; code: string; name: string; controlPurpose: string | null };
};

export type PartyDuplicateWarning = {
  id: string;
  name: string;
  type: "customer" | "supplier" | "both";
  panNumber: string | null;
  vatNumber: string | null;
  isActive: boolean;
  reasons: string[];
};

export type PartyCreateResponse = PartyRecord & {
  duplicateWarnings?: PartyDuplicateWarning[];
};

export async function listParties(params?: { type?: string; q?: string; skip?: number; take?: number; includeBalance?: boolean; isActive?: boolean; includeInactive?: boolean; financialPosition?: "net_debit" | "net_credit" | "net_zero"; asOf?: string }) {
  const { includeInactive, ...filters } = params ?? {};
  const safeParams = {
    ...filters,
    isActive: filters.isActive ?? (includeInactive ? undefined : true),
    ...(filters.take && filters.take > 100 ? { take: 100 } : {}),
  };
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
  mobileNumber?: string;
  website?: string;
  address?: string;
  panNumber?: string;
  vatNumber?: string;
  registrationReference?: string;
  foreignRegistrationNumber?: string;
  taxRegistrationStatus?: PartyRecord["taxRegistrationStatus"];
  tdsEligible?: boolean;
  tdsPayableRuleId?: string | null;
  tdsReceivableRuleId?: string | null;
  creditDays?: number;
  creditLimit?: number;
  relatedPartyType?: PartyRecord["relatedPartyType"];
  relatedPartyFrom?: string | null;
  relatedPartyTo?: string | null;
  relatedPartyDetails?: string | null;
  receivableAccountId?: string;
  payableAccountId?: string;
  openingBalance?: {
    currency?: string;
    exchangeRate?: number;
    receivableAccountId?: string;
    payableAccountId?: string;
    customerAdvanceAccountId?: string;
    supplierAdvanceAccountId?: string;
    receivableAmount: number;
    payableAmount: number;
    customerAdvanceAmount: number;
    supplierAdvanceAmount: number;
  };
}) {
  return apiRequest<PartyCreateResponse>({
    method: "POST",
    path: "/parties",
    body: input,
  });
}

export async function getParty(id: string) {
  return apiRequest<PartyRecord>({ method: "GET", path: `/parties/${id}` });
}

export async function updateParty(id: string, input: Partial<Parameters<typeof createParty>[0]> & { isActive?: boolean }) {
  return apiRequest<PartyRecord>({ method: "PUT", path: `/parties/${id}`, body: input });
}

export async function postPartyOpeningBalance(id: string, input: {
  openingDate: string;
  openingDateBs?: string;
  referenceNo: string;
  currency?: string;
  exchangeRate: number;
  receivableAccountId?: string;
  payableAccountId?: string;
  customerAdvanceAccountId?: string;
  supplierAdvanceAccountId?: string;
  receivableAmount: number;
  payableAmount: number;
  customerAdvanceAmount: number;
  supplierAdvanceAmount: number;
}) {
  return apiRequest<any>({ method: "POST", path: `/parties/${id}/opening-balance`, body: input });
}

export async function getPartyAging(id: string, params?: { asOf?: string }) {
  return apiRequest<any>({ method: "GET", path: `/parties/${id}/aging`, query: params });
}

export async function getPartyOpeningBalanceDetails(id: string) {
  return apiRequest<{
    partyId: string;
    openingVoucherId: string | null;
    unagedOpeningBalance: { receivable: string | number; payable: string | number };
    data: PartyOpeningBalanceDetail[];
  }>({ method: "GET", path: `/parties/${id}/opening-details` });
}

export async function reconcilePartyOpeningBalanceDetails(
  id: string,
  details: Array<{ accountId: string; referenceNo: string; documentDate: string; dueDate: string; amount: number }>,
  idempotencyKey: string
) {
  return apiRequest<any>({
    method: "POST",
    path: `/parties/${id}/opening-details`,
    headers: { "Idempotency-Key": idempotencyKey },
    body: { details }
  });
}

export async function getPartyDuplicates(id: string) {
  return apiRequest<{ partyId: string; warnings: PartyDuplicateWarning[] }>({
    method: "GET",
    path: `/parties/${id}/duplicates`
  });
}

export async function findPartyCreateDuplicates(input: {
  name: string;
  panNumber?: string;
  vatNumber?: string;
}) {
  const name = input.name.trim();
  if (!name && !input.panNumber?.trim() && !input.vatNumber?.trim()) return [];
  const candidates = await listParties({
    q: name || input.panNumber?.trim() || input.vatNumber?.trim(),
    take: 100,
  });
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
  const normalizedName = normalize(name);
  const pan = normalize(input.panNumber ?? "");
  const vat = normalize(input.vatNumber ?? "");
  return candidates
    .filter((party) => {
      const partyName = normalize(party.name);
      const partyPan = normalize(party.panNumber ?? party.pan ?? "");
      const partyVat = normalize(party.vatNumber ?? "");
      return Boolean(
        (normalizedName && partyName === normalizedName) ||
        (pan && partyPan === pan) ||
        (vat && partyVat === vat)
      );
    })
    .map((party) => {
      const reasons: string[] = [];
      if (normalizedName && normalize(party.name) === normalizedName) reasons.push("name");
      if (pan && normalize(party.panNumber ?? party.pan ?? "") === pan) reasons.push("PAN");
      if (vat && normalize(party.vatNumber ?? "") === vat) reasons.push("VAT");
      return {
        id: party.id,
        name: party.name,
        type: party.type ?? "customer",
        panNumber: party.panNumber ?? party.pan ?? null,
        vatNumber: party.vatNumber ?? null,
        isActive: party.isActive !== false,
        reasons,
      } satisfies PartyDuplicateWarning;
    });
}
