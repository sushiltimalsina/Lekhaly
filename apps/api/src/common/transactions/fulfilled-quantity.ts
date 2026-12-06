import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

type QuantityLine = { itemId: string | null; qty: Prisma.Decimal };

function byItem(lines: QuantityLine[]) {
  const quantities = new Map<string, Prisma.Decimal>();
  for (const { itemId, qty } of lines) {
    if (itemId) quantities.set(itemId, (quantities.get(itemId) ?? new Prisma.Decimal(0)).add(qty));
  }
  return quantities;
}

export function requireMatchingFulfillment(invoiceLines: QuantityLine[], movementLines: QuantityLine[], document: string) {
  const invoiced = byItem(invoiceLines);
  const moved = byItem(movementLines);
  if (invoiced.size !== moved.size || [...invoiced].some(([itemId, qty]) => !moved.get(itemId)?.equals(qty))) {
    throw new BadRequestException(`Stock quantities must match the linked ${document} before posting`);
  }
}
