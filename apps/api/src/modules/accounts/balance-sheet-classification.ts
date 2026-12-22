import type { BalanceSheetClass, CoaControlPurpose, CoaType } from "@prisma/client";

type Account = {
  id: string;
  parentId: string | null;
  type: CoaType;
  balanceSheetClass: BalanceSheetClass | null;
  controlPurpose: CoaControlPurpose;
};

const purposeDefaults: Partial<Record<CoaControlPurpose, BalanceSheetClass>> = {
  cash: "current_quick",
  bank: "current_quick",
  trade_receivable: "current_quick",
  inventory: "current",
  supplier_advance: "current",
  fixed_asset: "non_current",
  trade_payable: "current",
  customer_advance: "current"
};

export function resolveBalanceSheetClass(account: Account, accounts: ReadonlyMap<string, Account>) {
  if (account.type !== "asset" && account.type !== "liability") return { classification: null, source: null };

  const visited = new Set<string>();
  let node: Account | undefined = account;
  while (node && node.type === account.type && !visited.has(node.id)) {
    if (node.balanceSheetClass) {
      return {
        classification: node.balanceSheetClass,
        source: node.id === account.id ? "explicit" as const : "group" as const
      };
    }
    visited.add(node.id);
    node = node.parentId ? accounts.get(node.parentId) : undefined;
  }

  const classification = purposeDefaults[account.controlPurpose] ?? null;
  return { classification, source: classification ? "purpose" as const : null };
}
