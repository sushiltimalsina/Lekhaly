import { BadRequestException } from "@nestjs/common";
import { CoaControlPurpose, CoaType } from "@prisma/client";

export const fallbackPurpose = (type: CoaType): CoaControlPurpose => ({
  asset: "general_asset", liability: "general_liability", equity: "general",
  income: "general_income", expense: "general_expense"
} as Record<CoaType, CoaControlPurpose>)[type];

const allowed: Record<CoaType, string[]> = {
  asset: ["general", "general_asset", "cash", "bank", "inventory", "fixed_asset", "trade_receivable", "supplier_advance", "opening_balance_adjustment"],
  liability: ["general", "general_liability", "trade_payable", "customer_advance", "opening_balance_adjustment"],
  equity: ["general", "opening_balance_adjustment"], income: ["general", "general_income"], expense: ["general", "general_expense"]
};

export function assertCompatiblePurpose(type: CoaType, purpose: CoaControlPurpose) {
  if (!allowed[type].includes(purpose)) {
    throw new BadRequestException("Accounting purpose is incompatible with the financial type");
  }
}

export function inheritedPurpose(type: CoaType, ancestors: { controlPurpose: CoaControlPurpose; purposeOverride?: boolean }[]) {
  const match = ancestors.find(account => account.purposeOverride || account.controlPurpose !== "general");
  return match?.controlPurpose ?? fallbackPurpose(type);
}
