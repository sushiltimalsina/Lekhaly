import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { z } from "zod";

export const ReturnStockModeSchema = z.enum(["physical", "financial_only", "no_restock"]);
export type ReturnStockMode = z.infer<typeof ReturnStockModeSchema>;

export function requireReturnReason(reason?: string | null) {
  const text = reason?.trim();
  if (!text || text.length > 500 || /^other[\s.:,-]*$/i.test(text)) {
    throw new BadRequestException("Enter a return reason or explain why Other applies");
  }
  return text;
}

export function returnQuantity(requested: number | Prisma.Decimal, original: Prisma.Decimal, previous: Prisma.Decimal) {
  const quantity = new Prisma.Decimal(requested);
  if (!quantity.isFinite() || quantity.lte(0) || quantity.decimalPlaces() > 2) {
    throw new BadRequestException("Return quantity must be positive with at most two decimal places");
  }
  if (previous.add(quantity).gt(original)) {
    throw new BadRequestException(`Return quantity exceeds the remaining ${Prisma.Decimal.max(original.sub(previous), 0)}`);
  }
  return quantity;
}

export function allocateReturnAmount(
  amount: Prisma.Decimal,
  originalQty: Prisma.Decimal,
  previousQty: Prisma.Decimal,
  returnQty: Prisma.Decimal,
  previousAmount: Prisma.Decimal
) {
  const cumulative = amount.mul(previousQty.add(returnQty)).div(originalQty).toDecimalPlaces(2);
  return Prisma.Decimal.max(cumulative.sub(previousAmount), 0);
}

export function sumDecimals<T>(rows: T[], select: (row: T) => Prisma.Decimal) {
  return rows.reduce((sum, row) => sum.add(select(row)), new Prisma.Decimal(0));
}

export function validateReturnSerials(original: string[], selected: string[], previous: string[]) {
  const sold = new Set(original.map((serial) => serial.toLowerCase()));
  const returned = new Set(previous.map((serial) => serial.toLowerCase()));
  if (selected.some((serial) => !sold.has(serial.toLowerCase()) || returned.has(serial.toLowerCase()))) {
    throw new BadRequestException("Return serial numbers must belong to the original line and must not have been returned");
  }
}

export function returnableSerialNumbers(original: string[], previouslyReturned: string[]) {
  const returned = new Set(previouslyReturned.map((serial) => serial.toLowerCase()));
  return original.filter((serial) => !returned.has(serial.toLowerCase()));
}
