import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

export type RegistrationStatus = "unknown" | "vat_registered" | "pan_registered" | "pending" | "unregistered_business" | "unregistered_individual" | "foreign";

export function deriveDueDate(invoiceDate: Date, creditDays: number | null | undefined) {
  if (creditDays == null || !Number.isInteger(creditDays) || creditDays <= 0) return undefined;
  return new Date(Date.UTC(
    invoiceDate.getUTCFullYear(), invoiceDate.getUTCMonth(), invoiceDate.getUTCDate() + creditDays
  ));
}

export function isVatRegistered(status: RegistrationStatus, vatNumber?: string | null) {
  if (status === "vat_registered") return true;
  if (status !== "unknown") return false;
  // Existing records predate the explicit classification. A VAT number is
  // direct registration evidence; PAN alone is deliberately not considered.
  return Boolean(vatNumber?.trim());
}

export function isCompanyVatRegistered(status: RegistrationStatus | string | null | undefined) {
  return status === "vat_registered";
}

export function isVat13TradeType(name: string | null | undefined) {
  return /^\s*vat(?:\s*13|_13)(?:\s*%|\s+percent)?(?:\s+(?:sales|purchase|purchases))?\s*$/i.test(name ?? "");
}

export function isVat13TaxCode(name: string | null | undefined, rate: Prisma.Decimal | number | string) {
  const normalizedName = name?.trim() ?? "";
  return isVat13TradeType(normalizedName) || (/\bvat\b/i.test(normalizedName) && new Prisma.Decimal(rate).eq(13));
}

export function isVatBillSundryName(name: string | null | undefined) {
  return /\bvat\b|value\s+added\s+tax/i.test(name ?? "");
}

export function validateRegistrationIdentifiers(args: {
  status: RegistrationStatus;
  panNumber?: string | null;
  vatNumber?: string | null;
  label: string;
}) {
  if (args.status === "vat_registered" && !args.vatNumber?.trim()) {
    throw new BadRequestException(`${args.label} is classified VAT registered but has no VAT number`);
  }
  if (args.status === "pan_registered" && !args.panNumber?.trim()) {
    throw new BadRequestException(`${args.label} is classified PAN registered but has no PAN number`);
  }
}

export function requireSupplierVatEvidence(args: {
  companyStatus: RegistrationStatus;
  companyVatNumber?: string | null;
  supplierStatus: RegistrationStatus;
  supplierVatNumber?: string | null;
  hasSupplierInvoice: boolean;
  recoveryPercent: Prisma.Decimal;
}) {
  if (args.recoveryPercent.isZero()) return;
  if (!isVatRegistered(args.companyStatus, args.companyVatNumber)) {
    throw new BadRequestException("Recoverable input VAT requires a VAT-registered purchasing company");
  }
  if (!isVatRegistered(args.supplierStatus, args.supplierVatNumber)) {
    throw new BadRequestException("Recoverable input VAT requires a VAT-registered supplier");
  }
  if (!args.hasSupplierInvoice) {
    throw new BadRequestException("Recoverable input VAT requires the supplier's VAT invoice number and date");
  }
}

export function requireImportedGoodsHsCode(item: { type: string; origin: string; hsCode?: string | null }) {
  // VAT Rules, Rule 17 requires the first four digits from the customs HS code
  // for imported goods on the tax invoice; the catalog may retain more digits.
  const normalizedDigits = item.hsCode?.replace(/\D/g, "") ?? "";
  if (item.type === "goods" && item.origin === "imported" && normalizedDigits.length < 4) {
    throw new BadRequestException("Imported goods need at least the first four HS code digits before posting");
  }
}
