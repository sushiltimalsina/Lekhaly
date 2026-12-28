import { resolveBalanceSheetClass } from "./balance-sheet-classification";

type TestAccount = { id: string; parentId: string | null; type: string; balanceSheetClass: any };
const accountMap = (...accounts: TestAccount[]) => new Map(accounts.map((account) => [account.id, account]));

describe("resolveBalanceSheetClass", () => {
  it("inherits current maturity from the standard Current Assets group", () => {
    const group = { id: "current-assets", parentId: "assets", type: "asset", balanceSheetClass: "current" };
    const ledger = { id: "cash-ledger", parentId: group.id, type: "asset", balanceSheetClass: null };
    expect(resolveBalanceSheetClass(ledger, accountMap(group, ledger))).toEqual({ classification: "current", source: "group" });
  });

  it("leaves a direct ledger under an unclassified parent unresolved", () => {
    const root = { id: "assets", parentId: null, type: "asset", balanceSheetClass: null };
    const ledger = { id: "loan", parentId: root.id, type: "asset", balanceSheetClass: null };
    expect(resolveBalanceSheetClass(ledger, accountMap(root, ledger))).toEqual({ classification: null, source: null });
  });

  it("uses an explicit exception and clearing it resumes parent inheritance", () => {
    const group = { id: "fixed-assets", parentId: null, type: "asset", balanceSheetClass: "non_current" };
    const overridden = { id: "exception", parentId: group.id, type: "asset", balanceSheetClass: "current" };
    expect(resolveBalanceSheetClass(overridden, accountMap(group, overridden))).toEqual({ classification: "current", source: "explicit" });
    const cleared = { ...overridden, balanceSheetClass: null };
    expect(resolveBalanceSheetClass(cleared, accountMap(group, cleared))).toEqual({ classification: "non_current", source: "group" });
  });

  it("does not substitute workflow purpose or financial type for maturity classification", () => {
    const bankLedger = { id: "bank", parentId: null, type: "asset", balanceSheetClass: null };
    expect(resolveBalanceSheetClass(bankLedger, accountMap(bankLedger))).toEqual({ classification: null, source: null });
  });
});
