import type { BalanceSheetClass } from "@prisma/client";

type Account = {
  id: string;
  parentId: string | null;
  type: string;
  balanceSheetClass: BalanceSheetClass | null;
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

  return { classification: null, source: null };
}
