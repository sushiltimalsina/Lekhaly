import { Injectable } from "@nestjs/common";
import { BalanceSheetClass, CoaControlPurpose, CoaReportSection, CoaType, Prisma } from "@prisma/client";

export const SALES_RETURNS_ACCOUNT_CODE = "4120";
export const SALES_RETURNS_ACCOUNT_NAMES = ["Sales Returns", "Sales Return"];

export function findSalesReturnsAccount(db: Prisma.TransactionClient, companyId: string) {
  return db.chartOfAccount.findFirst({
    where: {
      companyId,
      name: { in: SALES_RETURNS_ACCOUNT_NAMES, mode: "insensitive" },
      type: "income",
      isContra: true,
      isActive: true,
      isGroup: false,
      isPostable: true,
      parent: {
        companyId,
        type: "income",
        isActive: true,
        isGroup: true,
        OR: [{ code: "4100" }, { name: { equals: "Revenue from Operations", mode: "insensitive" } }]
      }
    },
    orderBy: { code: "asc" },
    select: { id: true }
  });
}

type DefaultAccount = {
  code: string;
  name: string;
  type: CoaType;
  parentCode?: string;
  isGroup: boolean;
  level: number;
  isContra?: boolean;
  controlPurpose?: CoaControlPurpose;
  balanceSheetClass?: BalanceSheetClass;
  reportSection?: CoaReportSection;
  systemKey?: string;
  conditional?: "vat" | "tds";
  isPostable?: boolean;
};

export const DEFAULT_ACCOUNTS: DefaultAccount[] = [
  { code: "1000", name: "Assets", type: CoaType.asset, isGroup: true, level: 0, controlPurpose: "general_asset", systemKey: "root.assets" },
  { code: "1100", name: "Current Assets", type: CoaType.asset, parentCode: "1000", isGroup: true, level: 1, balanceSheetClass: "current", systemKey: "assets.current" },
  { code: "1110", name: "Cash and Cash Equivalents", type: CoaType.asset, parentCode: "1100", isGroup: true, level: 2, controlPurpose: "cash", balanceSheetClass: "current_quick", systemKey: "assets.cash_equivalents" },
  { code: "1111", name: "Cash in Hand", type: CoaType.asset, parentCode: "1110", isGroup: false, level: 3 },
  { code: "1112", name: "Bank Accounts", type: CoaType.asset, parentCode: "1110", isGroup: true, level: 3, controlPurpose: "bank", balanceSheetClass: "current_quick", systemKey: "assets.bank_accounts" },
  { code: "1120", name: "Trade Receivables", type: CoaType.asset, parentCode: "1100", isGroup: true, level: 2, controlPurpose: "trade_receivable", balanceSheetClass: "current_quick", systemKey: "assets.receivables" },
  { code: "1121", name: "Accounts Receivable Control", type: CoaType.asset, parentCode: "1120", isGroup: false, level: 3, balanceSheetClass: "current_quick" },
  { code: "1130", name: "Inventory", type: CoaType.asset, parentCode: "1100", isGroup: true, level: 2, controlPurpose: "inventory", balanceSheetClass: "current", systemKey: "assets.inventory" },
  { code: "1131", name: "Inventory Control", type: CoaType.asset, parentCode: "1130", isGroup: false, level: 3 },
  { code: "1140", name: "Input VAT Receivable", type: CoaType.asset, parentCode: "1100", isGroup: false, level: 2, conditional: "vat" },
  { code: "1150", name: "TDS Receivable", type: CoaType.asset, parentCode: "1100", isGroup: false, level: 2, conditional: "tds" },
  { code: "1160", name: "Supplier Advances", type: CoaType.asset, parentCode: "1100", isGroup: true, level: 2, controlPurpose: "supplier_advance", balanceSheetClass: "current", systemKey: "assets.supplier_advances" },
  { code: "1161", name: "Supplier Advances Control", type: CoaType.asset, parentCode: "1160", isGroup: false, level: 3 },
  { code: "1170", name: "Other Current Assets", type: CoaType.asset, parentCode: "1100", isGroup: true, level: 2, systemKey: "assets.other_current" },
  { code: "1200", name: "Non-Current Assets", type: CoaType.asset, parentCode: "1000", isGroup: true, level: 1, balanceSheetClass: "non_current", systemKey: "assets.non_current" },
  { code: "1210", name: "Fixed Assets", type: CoaType.asset, parentCode: "1200", isGroup: true, level: 2, controlPurpose: "fixed_asset", balanceSheetClass: "non_current", systemKey: "assets.fixed_assets" },
  { code: "1211", name: "Fixed Asset Cost", type: CoaType.asset, parentCode: "1210", isGroup: false, level: 3, balanceSheetClass: "non_current" },
  { code: "1212", name: "Accumulated Depreciation", type: CoaType.asset, parentCode: "1210", isGroup: false, level: 3, isContra: true, balanceSheetClass: "non_current" },
  { code: "2000", name: "Equity", type: CoaType.equity, isGroup: true, level: 0, systemKey: "root.equity" },
  { code: "2100", name: "Owner's / Share Capital", type: CoaType.equity, parentCode: "2000", isGroup: false, level: 1 },
  { code: "2200", name: "Retained Earnings", type: CoaType.equity, parentCode: "2000", isGroup: false, level: 1 },
  { code: "2300", name: "Current Year Profit or Loss", type: CoaType.equity, parentCode: "2000", isGroup: false, level: 1, isPostable: false },
  { code: "3000", name: "Liabilities", type: CoaType.liability, isGroup: true, level: 0, controlPurpose: "general_liability", systemKey: "root.liabilities" },
  { code: "3100", name: "Current Liabilities", type: CoaType.liability, parentCode: "3000", isGroup: true, level: 1, balanceSheetClass: "current", systemKey: "liabilities.current" },
  { code: "3110", name: "Trade Payables", type: CoaType.liability, parentCode: "3100", isGroup: true, level: 2, controlPurpose: "trade_payable", balanceSheetClass: "current", systemKey: "liabilities.trade_payables" },
  { code: "3111", name: "Accounts Payable Control", type: CoaType.liability, parentCode: "3110", isGroup: false, level: 3 },
  { code: "3120", name: "Output VAT Payable", type: CoaType.liability, parentCode: "3100", isGroup: false, level: 2, conditional: "vat" },
  { code: "3130", name: "TDS Payable", type: CoaType.liability, parentCode: "3100", isGroup: false, level: 2, conditional: "tds" },
  { code: "3140", name: "Customer Advances", type: CoaType.liability, parentCode: "3100", isGroup: true, level: 2, controlPurpose: "customer_advance", balanceSheetClass: "current", systemKey: "liabilities.customer_advances" },
  { code: "3141", name: "Customer Advances Control", type: CoaType.liability, parentCode: "3140", isGroup: false, level: 3 },
  { code: "3150", name: "Other Current Liabilities", type: CoaType.liability, parentCode: "3100", isGroup: true, level: 2, systemKey: "liabilities.other_current" },
  { code: "3200", name: "Non-current Liabilities", type: CoaType.liability, parentCode: "3000", isGroup: true, level: 1, balanceSheetClass: "non_current", systemKey: "liabilities.non_current" },
  { code: "3210", name: "Long-term Borrowings", type: CoaType.liability, parentCode: "3200", isGroup: false, level: 2 },
  { code: "4000", name: "Income", type: CoaType.income, isGroup: true, level: 0, controlPurpose: "general_income", systemKey: "root.income" },
  { code: "4100", name: "Revenue from Operations", type: CoaType.income, parentCode: "4000", isGroup: true, level: 1, reportSection: "operating_income", systemKey: "income.operating" },
  { code: "4110", name: "Sales", type: CoaType.income, parentCode: "4100", isGroup: false, level: 2 },
  { code: SALES_RETURNS_ACCOUNT_CODE, name: SALES_RETURNS_ACCOUNT_NAMES[0], type: CoaType.income, parentCode: "4100", isGroup: false, level: 2, isContra: true, reportSection: "sales_returns" },
  { code: "4130", name: "Sales Discounts", type: CoaType.income, parentCode: "4100", isGroup: false, level: 2, isContra: true, reportSection: "sales_discounts" },
  { code: "4200", name: "Other Income", type: CoaType.income, parentCode: "4000", isGroup: true, level: 1, reportSection: "other_income", systemKey: "income.other" },
  { code: "5000", name: "Expenses", type: CoaType.expense, isGroup: true, level: 0, controlPurpose: "general_expense", systemKey: "root.expenses" },
  { code: "5100", name: "Cost of Sales", type: CoaType.expense, parentCode: "5000", isGroup: true, level: 1, reportSection: "cost_of_sales", systemKey: "expenses.cost_of_sales" },
  { code: "5110", name: "Cost of Goods Sold", type: CoaType.expense, parentCode: "5100", isGroup: false, level: 2 },
  { code: "5200", name: "Operating Expenses", type: CoaType.expense, parentCode: "5000", isGroup: true, level: 1, reportSection: "operating_expenses", systemKey: "expenses.operating" },
  { code: "5210", name: "Administrative Expenses", type: CoaType.expense, parentCode: "5200", isGroup: true, level: 2, systemKey: "expenses.administrative" },
  { code: "5220", name: "Selling and Distribution Expenses", type: CoaType.expense, parentCode: "5200", isGroup: true, level: 2, systemKey: "expenses.selling_distribution" },
  { code: "5300", name: "Finance Costs", type: CoaType.expense, parentCode: "5000", isGroup: true, level: 1, reportSection: "finance_costs", systemKey: "expenses.finance_costs" },
  { code: "5400", name: "Income Tax Expense", type: CoaType.expense, parentCode: "5000", isGroup: true, level: 1, reportSection: "income_tax", systemKey: "expenses.income_tax" },
];

@Injectable()
export class CoaSeederService {
  async seedNfrs(tx: Prisma.TransactionClient, companyId: string, options: { vatRegistered?: boolean; tdsEnabled?: boolean } = {}) {
    const accounts = new Map<string, { id: string; controlPurpose: CoaControlPurpose; isGroup: boolean; type: CoaType; reportSection: CoaReportSection | null; systemKey: string | null }>();

    for (const definition of DEFAULT_ACCOUNTS) {
      if (definition.conditional === "vat" && !options.vatRegistered) continue;
      if (definition.conditional === "tds" && !options.tdsEnabled) continue;
      if (definition.code === SALES_RETURNS_ACCOUNT_CODE) {
        const existing = await findSalesReturnsAccount(tx, companyId);
        if (existing) {
          accounts.set(definition.code, { ...existing, controlPurpose: "general_income", isGroup: false, type: definition.type, reportSection: "sales_returns", systemKey: null });
          continue;
        }
      }
      const parentAccount = definition.parentCode ? accounts.get(definition.parentCode) : undefined;
      // Existing companies may already have a legacy leaf at a code that is now a default group.
      // Do not create descendants below it or alter its shape during a later seed.
      if (definition.parentCode && parentAccount && !parentAccount.isGroup) continue;
      const parentId = parentAccount?.id ?? null;
      const inherited = parentAccount?.controlPurpose ?? ({ asset: "general_asset", liability: "general_liability", equity: "general", income: "general_income", expense: "general_expense" } as Record<CoaType, CoaControlPurpose>)[definition.type];
      const controlPurpose = definition.controlPurpose ?? inherited;
      const data = {
        companyId,
        code: definition.code,
        name: definition.name,
        type: definition.type,
        systemKey: definition.systemKey,
        reportSection: definition.reportSection,
        balanceSheetClass: definition.balanceSheetClass,
        controlPurpose,
        purposeOverride: Boolean(definition.controlPurpose),
        parentId,
        isGroup: definition.isGroup,
        isPostable: definition.isPostable ?? !definition.isGroup,
        isActive: true,
        isContra: definition.isContra ?? false,
        level: definition.level,
      };
      const account = await tx.chartOfAccount.upsert({
        where: { companyId_code: { companyId, code: definition.code } },
        create: data,
        update: {},
      });
      accounts.set(definition.code, { id: account.id, controlPurpose: account.controlPurpose, isGroup: account.isGroup, type: account.type, reportSection: account.reportSection, systemKey: account.systemKey });
    }

    const getAccount = (code: string) => {
      const account = accounts.get(code);
      if (!account) throw new Error(`Default COA account ${code} was not seeded.`);
      return account;
    };

    return {
      cash: getAccount("1111"),
      bank: getAccount("1112"),
      accountsReceivable: getAccount("1121"),
      vatReceivable: accounts.get("1140"),
      accountsPayable: getAccount("3111"),
      vatPayable: accounts.get("3120"),
      tdsReceivable: accounts.get("1150"),
      tdsPayable: accounts.get("3130"),
      sales: getAccount("4110"),
      discountGiven: getAccount("4130"),
      salesReturns: getAccount("4120"),
      cogs: getAccount("5110"),
    };
  }
}
