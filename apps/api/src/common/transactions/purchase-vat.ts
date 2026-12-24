import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

export function purchaseVat(
  price: Prisma.Decimal,
  tax: { rate: Prisma.Decimal; isInclusive: boolean },
  recoveryPercent: Prisma.Decimal | null,
  hasVatRegistration: boolean,
  hasSupplierVatInvoice: boolean
) {
  if (tax.rate.isZero()) return { net: price, totalVat: tax.rate, recoverable: tax.rate, nonRecoverable: tax.rate };
  const recovery = recoveryPercent ?? new Prisma.Decimal(0);
  if (recovery.lt(0) || recovery.gt(100)) throw new BadRequestException("Input VAT recovery must be between 0% and 100%");
  // Item treatment and VAT actually charged by a supplier are separate. A
  // tax-coded item without a VAT invoice has no input VAT; recovery still
  // requires supplier and invoice evidence.
  if (!hasSupplierVatInvoice) {
    if (recovery.gt(0)) throw new BadRequestException("Recoverable input VAT requires the VAT-registered supplier's invoice");
    return { net: price, totalVat: new Prisma.Decimal(0), recoverable: new Prisma.Decimal(0), nonRecoverable: new Prisma.Decimal(0) };
  }
  if (recovery.gt(0) && !hasVatRegistration) throw new BadRequestException("Input VAT recovery requires company VAT registration");
  const totalVat = price.mul(tax.rate).div(tax.isInclusive ? tax.rate.add(100) : 100).toDecimalPlaces(2);
  const recoverable = totalVat.mul(recovery).div(100).toDecimalPlaces(2);
  return {
    net: tax.isInclusive ? price.sub(totalVat) : price,
    totalVat,
    recoverable,
    nonRecoverable: totalVat.sub(recoverable)
  };
}
