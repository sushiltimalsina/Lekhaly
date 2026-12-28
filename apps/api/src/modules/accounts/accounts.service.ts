import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { CoaControlPurpose, CoaType, Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import { lockCompanyPosting } from "../../common/transactions/posting-lock";
import { resolveBalanceSheetClass } from "./balance-sheet-classification";
import { assertCompatiblePurpose, inheritedPurpose } from "./account-purpose";

@Injectable()
export class AccountsService {
  constructor(private prisma: PrismaService) { }

  private async accountsHiddenByTaxConfiguration(companyId: string) {
    if (!this.prisma.company?.findUnique) return [];
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { taxRegistrationStatus: true, tdsEnabled: true }
    });
    const hiddenCodes: string[] = [];
    if (company?.taxRegistrationStatus !== "vat_registered") hiddenCodes.push("1122", "3112", "1140", "3120");
    if (!company?.tdsEnabled) hiddenCodes.push("1150", "3130");
    return hiddenCodes;
  }

  private async validateTdsAssignment(db: Prisma.TransactionClient, companyId: string, type: CoaType, isGroup: boolean, tdsApplicable: boolean, tdsRuleId?: string | null) {
    if (!tdsApplicable) return { tdsApplicable: false, tdsRuleId: null };
    if (isGroup || (type !== CoaType.expense && type !== CoaType.income)) throw new BadRequestException("TDS can be enabled only on an expense or income ledger.");
    if (!tdsRuleId) throw new BadRequestException("Choose a TDS rule for this ledger.");
    const company = await db.company.findUnique({ where: { id: companyId }, select: { tdsEnabled: true } });
    if (!company?.tdsEnabled) throw new BadRequestException("Enable TDS in Tax Configuration before assigning a TDS rule.");
    const rule = await db.withholdingTaxRule.findFirst({ where: { id: tdsRuleId, companyId, isActive: true } });
    const direction = type === CoaType.expense ? "withheld_by_company" : "withheld_from_company";
    const appliesTo = type === CoaType.expense ? "payment" : "receipt";
    if (!rule || rule.direction !== direction || (rule.appliesTo !== "both" && rule.appliesTo !== appliesTo)) throw new BadRequestException("Choose an active TDS rule that matches this ledger type.");
    return { tdsApplicable: true, tdsRuleId };
  }

  async listTypes() {
    const types = await this.prisma.$queryRaw<{ value: string }[]>`
      SELECT e.enumlabel AS value
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'CoaType' AND pg_type_is_visible(t.oid)
      ORDER BY e.enumsortorder
    `;
    const labels: Record<string, string> = {
      asset: "Assets",
      liability: "Liabilities",
      equity: "Equity",
      income: "Income",
      expense: "Expenses",
    };

    return types.map(({ value }) => ({ value, label: labels[value] ?? value }));
  }

  private async validateParent(
    companyId: string,
    parentId: string | null | undefined,
    requestedType: CoaType | undefined,
    id?: string,
    db: PrismaService | Prisma.TransactionClient = this.prisma
  ) {
    if (!parentId) return { parentId: null, level: 0, parentCode: undefined, parentLevel: null, type: requestedType, ancestors: [] as { controlPurpose: CoaControlPurpose; purposeOverride: boolean }[] };
    if (id && parentId === id) throw new BadRequestException("Account cannot be its own parent");
    const parent = await db.chartOfAccount.findFirst({
      where: { id: parentId, companyId }
    });
    if (!parent) throw new BadRequestException("Invalid parent account");
    if (!parent.isGroup) throw new BadRequestException("Parent account must be a group");
    if (parent.isActive === false) throw new BadRequestException("Parent account group must be active");

    const ancestors: { controlPurpose: CoaControlPurpose; purposeOverride: boolean }[] = [parent];
    const visited = new Set<string>([parentId]);
    let ancestorId = parent.parentId;
    while (ancestorId) {
      if (ancestorId === id) throw new BadRequestException("Account cannot be moved under one of its descendants");
      if (visited.has(ancestorId)) throw new BadRequestException("Invalid account hierarchy");
      visited.add(ancestorId);
      const ancestor = await db.chartOfAccount.findFirst({
        where: { id: ancestorId, companyId },
        select: { parentId: true, controlPurpose: true, purposeOverride: true, type: true, systemKey: true, reportSection: true }
      });
      if (!ancestor) throw new BadRequestException("Invalid account hierarchy");
      ancestors.push(ancestor);
      ancestorId = ancestor?.parentId ?? null;
    }

    return { parentId, level: parent.level + 1, parentCode: parent.code, parentLevel: parent.level, type: parent.type as CoaType, ancestors };
  }

  private async nextAvailableAccountCode(
    db: Prisma.TransactionClient,
    companyId: string,
    type: CoaType,
    parent: { parentId: string | null; parentCode?: string; parentLevel: number | null }
  ) {
    const rangeStart: Record<CoaType, number> = {
      [CoaType.asset]: 1000,
      [CoaType.equity]: 2000,
      [CoaType.liability]: 3000,
      [CoaType.income]: 4000,
      [CoaType.expense]: 5000,
    };

    const isAvailable = async (code: string) => !(await db.chartOfAccount.findUnique({
      where: { companyId_code: { companyId, code } },
      select: { id: true },
    }));

    if (!parent.parentId) {
      for (let code = rangeStart[type]; code < rangeStart[type] + 1000; code += 1) {
        const candidate = String(code);
        if (await isAvailable(candidate)) return candidate;
      }
    } else if (parent.parentCode && /^\d{4}$/.test(parent.parentCode) && parent.parentLevel !== null && parent.parentLevel <= 2) {
      const step = parent.parentLevel === 0 ? 100 : parent.parentLevel === 1 ? 10 : 1;
      const maxOffset = parent.parentLevel === 0 ? 900 : parent.parentLevel === 1 ? 90 : 9;
      for (let offset = step; offset <= maxOffset; offset += step) {
        const candidate = String(Number(parent.parentCode) + offset);
        if (await isAvailable(candidate)) return candidate;
      }
    } else {
      const prefix = parent.parentCode ?? String(rangeStart[type]);
      for (let suffix = 1; suffix <= 10000; suffix += 1) {
        const candidate = `${prefix}${suffix}`;
        if (candidate.length > 16) break;
        if (await isAvailable(candidate)) return candidate;
      }
    }

    if (parent.parentCode) {
      const prefix = parent.parentCode;
      for (let suffix = 1; suffix <= 10000; suffix += 1) {
        const candidate = `${prefix}${suffix}`;
        if (candidate.length > 16) break;
        if (await isAvailable(candidate)) return candidate;
      }
      throw new BadRequestException(`No account codes remain under parent group ${parent.parentCode}. Enter a code manually.`);
    }

    throw new BadRequestException(`No account codes remain in the ${type} code range. Enter a code manually.`);
  }

  private validateBalanceSheetClass(type: CoaType, classification: string | null | undefined) {
    if (classification && type !== CoaType.asset && type !== CoaType.liability) {
      throw new BadRequestException("Only assets and liabilities have a balance sheet classification");
    }
    if (classification === "current_quick" && type !== CoaType.asset) {
      throw new BadRequestException("Only current assets can be quick assets");
    }
  }

  async create(user: AuthUser, input: Omit<Prisma.ChartOfAccountCreateInput, "type"> & { type?: CoaType }) {
    const isGroup = input.isGroup ?? false;
    const isContra = (input as any).isContra ?? false;
    const requestedPurpose = (input as any).controlPurpose as CoaControlPurpose | undefined;
    const overrideRequested = (input as any).purposeOverride === true || ((input as any).purposeOverride === undefined && requestedPurpose !== undefined);
    if (overrideRequested && !requestedPurpose) throw new BadRequestException("Choose an accounting purpose for this explicit override");
    if (overrideRequested && !user.perms?.includes("masters.write")) throw new BadRequestException("Accounting purpose override requires masters.write permission");
    const requestedCode = typeof (input as any).code === "string" ? (input as any).code.trim() : "";

    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockCompanyPosting(tx, user.companyId);
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.companyId}), hashtext('coa'))`;
        if (requestedCode) {
          const existing = await tx.chartOfAccount.findUnique({
            where: { companyId_code: { companyId: user.companyId, code: requestedCode } },
            select: { id: true },
          });
          if (existing) throw new BadRequestException(`Account code ${requestedCode} is already in use.`);
        }
        const requestedType = (input as any).parentId ? undefined : input.type;
        const parent = await this.validateParent(user.companyId, (input as any).parentId, requestedType, undefined, tx);
        const type = parent.type ?? input.type;
        if (!type) throw new BadRequestException("Select a parent group; a top-level account also requires its financial type.");
        this.validateBalanceSheetClass(type, input.balanceSheetClass);
        if (overrideRequested && requestedPurpose) assertCompatiblePurpose(type, requestedPurpose);
        if (isContra && (isGroup || (type !== CoaType.asset && type !== CoaType.income && type !== CoaType.expense))) {
          throw new BadRequestException("Contra accounts must be asset, income, or expense ledgers");
        }
        const tdsAssignment = await this.validateTdsAssignment(tx, user.companyId, type, isGroup, Boolean((input as any).tdsApplicable), (input as any).tdsRuleId);
        const controlPurpose = overrideRequested ? requestedPurpose! : inheritedPurpose(type, parent.ancestors);
        const code = requestedCode || await this.nextAvailableAccountCode(tx, user.companyId, type, parent);

        const created = await tx.chartOfAccount.create({
          data: {
            companyId: user.companyId,
            code,
            name: input.name,
            type,
            balanceSheetClass: input.balanceSheetClass,
            parentId: parent.parentId,
            level: parent.level,
            isGroup,
            isPostable: !isGroup,
            isContra,
            ...tdsAssignment,
            controlPurpose,
            purposeOverride: overrideRequested,
            isActive: input.isActive ?? true
          }
        });
        if (!isGroup && controlPurpose === "bank") {
          await tx.bankAccount.upsert({
            where: { companyId_accountId: { companyId: user.companyId, accountId: created.id } },
            create: { companyId: user.companyId, accountId: created.id, bankName: created.name },
            update: { bankName: created.name }
          });
        }
        return created;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new BadRequestException(
          requestedCode ? `Account code ${requestedCode} is already in use.` : "An account code conflict occurred. Please retry."
        );
      }
      throw error;
    }
  }

  async update(user: AuthUser, id: string, input: Prisma.ChartOfAccountUpdateInput) {
    return this.prisma.$transaction(async tx => {
    await lockCompanyPosting(tx, user.companyId);
    const account = await tx.chartOfAccount.findFirst({ where: { id, companyId: user.companyId } });
    if (!account) throw new NotFoundException("Account not found");
    const parentId = Object.prototype.hasOwnProperty.call(input, "parentId") ? (input as any).parentId : account.parentId;
    const requestedType = (input as any).type as CoaType | undefined;
    const balanceSheetClass = input.balanceSheetClass as typeof account.balanceSheetClass | undefined;
    const nextBalanceSheetClass = balanceSheetClass === undefined ? account.balanceSheetClass : balanceSheetClass;
    const requestedTypeOrExisting = requestedType ?? account.type;
    if (balanceSheetClass !== undefined && Object.keys(input).length === 1) {
      if (!user.perms?.includes("masters.write")) throw new BadRequestException("Balance Sheet maturity override requires masters.write permission");
      this.validateBalanceSheetClass(account.type, balanceSheetClass);
      if (balanceSheetClass === account.balanceSheetClass) return account;
      const updated = await tx.chartOfAccount.update({ where: { id }, data: { balanceSheetClass } });
      await this.auditBalanceSheetClassChange(tx, user, id);
      return updated;
    }
    const parent = await this.validateParent(user.companyId, parentId, parentId ? undefined : requestedTypeOrExisting, id, tx);
    const type = (parent.type ?? requestedTypeOrExisting) as CoaType;
    this.validateBalanceSheetClass(type, nextBalanceSheetClass);
    const isGroup = (input as any).isGroup ?? account.isGroup;
    const isContra = (input as any).isContra ?? account.isContra;
    const tdsAssignment = await this.validateTdsAssignment(tx, user.companyId, type, isGroup, (input as any).tdsApplicable ?? account.tdsApplicable, (input as any).tdsApplicable === false ? null : (input as any).tdsRuleId ?? account.tdsRuleId);
    const requestedPurpose = (input as any).controlPurpose as CoaControlPurpose | undefined;
    const hasOverrideIntent = Object.prototype.hasOwnProperty.call(input, "purposeOverride");
    const purposeOverride = hasOverrideIntent
      ? Boolean((input as any).purposeOverride)
      : requestedPurpose !== undefined ? true : account.purposeOverride;
    if (purposeOverride && !requestedPurpose && !account.purposeOverride) throw new BadRequestException("Choose an accounting purpose for this explicit override");
    if (purposeOverride && requestedPurpose) assertCompatiblePurpose(type, requestedPurpose);
    if ((purposeOverride !== account.purposeOverride || (purposeOverride && requestedPurpose !== undefined)) && !user.perms?.includes("masters.write")) throw new BadRequestException("Accounting purpose override requires masters.write permission");
    const controlPurpose = purposeOverride
      ? requestedPurpose ?? account.controlPurpose
      : inheritedPurpose(type, parent.ancestors);
    if (isContra && (isGroup || (type !== CoaType.asset && type !== CoaType.income && type !== CoaType.expense))) {
      throw new BadRequestException("Contra accounts must be asset, income, or expense ledgers");
    }
    if (account.systemKey && (type !== account.type || parentId !== account.parentId || !isGroup)) {
      throw new BadRequestException("Standard chart-of-accounts groups are protected from reclassification or moving.");
    }
    if (account.isGroup && type !== account.type) {
      const childCount = await tx.chartOfAccount.count({ where: { companyId: user.companyId, parentId: id } });
      if (childCount > 0) throw new BadRequestException("A group with child accounts cannot change financial type");
    }
    if (type !== account.type || isContra !== account.isContra || controlPurpose !== account.controlPurpose || parentId !== account.parentId) {
      const references = await this.getReferenceCounts(user.companyId, id, tx);
      const referenceCount = Object.values(references ?? {}).reduce((total, count) => total + count, 0);
      if (referenceCount > 0) {
        throw new BadRequestException("Financial type, control purpose, parent or contra status cannot change while the account is referenced");
      }
    }
    if (!isGroup && account.isGroup) {
      const childCount = await tx.chartOfAccount.count({ where: { companyId: user.companyId, parentId: id } });
      if (childCount > 0) throw new BadRequestException("A group with child accounts cannot be changed to a ledger account");
    }

    let descendantsToReclassify: { id: string; parentId: string | null; controlPurpose: CoaControlPurpose; purposeOverride: boolean }[] = [];
    const referencedDescendantIds = new Set<string>();
    if (account.isGroup && (controlPurpose !== account.controlPurpose || purposeOverride !== account.purposeOverride || parentId !== account.parentId || type !== account.type)) {
      const descendants = await tx.chartOfAccount.findMany({ where: { companyId: user.companyId }, select: { id: true, parentId: true, controlPurpose: true, purposeOverride: true } });
      const affected = new Set([id]);
      for (let changed = true; changed;) {
        changed = false;
        for (const child of descendants) if (child.parentId && affected.has(child.parentId) && !affected.has(child.id)) { affected.add(child.id); changed = true; }
      }
      for (const descendantId of affected) {
        const refs = await this.getReferenceCounts(user.companyId, descendantId, tx);
        if (Object.values(refs ?? {}).some(count => count > 0)) referencedDescendantIds.add(descendantId);
      }
      descendantsToReclassify = descendants.filter(child => child.id !== id && child.parentId && affected.has(child.parentId));
    }

    const updated = await tx.chartOfAccount.update({
      where: { id },
      data: {
        code: (input as any).code,
        name: (input as any).name,
        type,
        balanceSheetClass,
        parentId: parent.parentId,
        level: parent.level,
        isGroup,
        isPostable: !isGroup,
        isContra,
        ...tdsAssignment,
        controlPurpose,
        purposeOverride,
        isActive: (input as any).isActive
      }
    });
    const resolved = new Map<string, CoaControlPurpose>([[id, controlPurpose]]);
    const pending = [...descendantsToReclassify];
    while (pending.length) {
      const index = pending.findIndex(child => child.parentId && resolved.has(child.parentId));
      if (index < 0) throw new BadRequestException("Invalid account hierarchy");
      const [child] = pending.splice(index, 1);
      const inherited = child.purposeOverride ? child.controlPurpose : resolved.get(child.parentId!)!;
      const preserveMappedPurpose = referencedDescendantIds.has(child.id) && !child.purposeOverride && child.controlPurpose !== inherited;
      const effective = preserveMappedPurpose ? child.controlPurpose : inherited;
      resolved.set(child.id, effective);
      if (preserveMappedPurpose) {
        // Keep referenced ledger mappings stable; future child ledgers inherit the new group role.
        await tx.chartOfAccount.update({ where: { id: child.id }, data: { controlPurpose: child.controlPurpose, purposeOverride: true } });
      } else if (!child.purposeOverride && child.controlPurpose !== inherited) {
        await tx.chartOfAccount.update({ where: { id: child.id }, data: { controlPurpose: inherited } });
      }
    }
    if (!isGroup && controlPurpose === "bank") {
      await tx.bankAccount.upsert({
        where: { companyId_accountId: { companyId: user.companyId, accountId: id } },
        create: { companyId: user.companyId, accountId: id, bankName: updated.name },
        update: { bankName: updated.name }
      });
    }
    if (controlPurpose !== account.controlPurpose || purposeOverride !== account.purposeOverride || parentId !== account.parentId) {
      await tx.auditLog.create({ data: { companyId: user.companyId, actorType: "user", actorUserId: user.sub, action: "account_purpose_or_parent_changed", entityType: "ChartOfAccount", entityId: id } });
    }
    if (nextBalanceSheetClass !== account.balanceSheetClass) {
      await this.auditBalanceSheetClassChange(tx, user, id);
    }
    return updated;
    });
  }

  private auditBalanceSheetClassChange(tx: Prisma.TransactionClient, user: AuthUser, id: string) {
    return tx.auditLog.create({ data: {
      companyId: user.companyId, actorType: "user", actorUserId: user.sub,
      action: "balance_sheet_class_changed", entityType: "ChartOfAccount", entityId: id
    } });
  }

  async listBalanceSheetClassifications(user: AuthUser) {
    const hiddenCodes = await this.accountsHiddenByTaxConfiguration(user.companyId);
    const accounts = await this.prisma.chartOfAccount.findMany({
      where: { companyId: user.companyId, type: { in: ["asset", "liability"] }, code: { notIn: hiddenCodes } },
      select: {
        id: true, code: true, name: true, type: true, parentId: true, isGroup: true,
        isActive: true, balanceSheetClass: true, controlPurpose: true
      },
      orderBy: { code: "asc" }
    });
    const byId = new Map(accounts.map((account) => [account.id, account]));
    return {
      canConfigure: user.perms?.includes("masters.write") ?? false,
      accounts: accounts.map(({ controlPurpose: _controlPurpose, ...account }) => {
        const inherited = new Set<string>();
        let parentId = account.parentId;
        let inheritedClassification: typeof account.balanceSheetClass = null;
        while (parentId && !inherited.has(parentId)) {
          inherited.add(parentId);
          const parent = byId.get(parentId);
          if (!parent || parent.type !== account.type) break;
          if (parent.balanceSheetClass) {
            inheritedClassification = parent.balanceSheetClass;
            break;
          }
          parentId = parent.parentId;
        }
        return {
          ...account,
          inheritedClassification,
          ...resolveBalanceSheetClass(account, byId)
        };
      })
    };
  }

  async get(user: AuthUser, id: string) {
    const account = await this.prisma.chartOfAccount.findFirst({ where: { id, companyId: user.companyId } });
    if (!account) throw new NotFoundException("Account not found");
    return account;
  }

  async list(user: AuthUser, filters: { type?: string; isActive?: boolean; q?: string; skip?: number; take?: number; includeBalance?: boolean }) {
    const hiddenCodes = await this.accountsHiddenByTaxConfiguration(user.companyId);
    const sourceAccounts = await this.prisma.chartOfAccount.findMany({
      where: { companyId: user.companyId, code: { notIn: hiddenCodes } },
      orderBy: { code: "desc" }
    });
    const byId = new Map(sourceAccounts.map((account) => [account.id, account]));
    const classified = sourceAccounts.map((account) => {
      let parentId = account.parentId;
      let inheritedType: CoaType | null = null;
      const visited = new Set<string>();
      while (parentId && !visited.has(parentId)) {
        visited.add(parentId);
        const parent = byId.get(parentId);
        if (!parent) break;
        if (parent.isGroup) inheritedType = parent.type;
        parentId = parent.parentId;
      }
      return inheritedType ? { ...account, type: inheritedType } : account;
    }).filter((account) =>
      (!filters.type || account.type === filters.type) &&
      (filters.isActive === undefined || account.isActive === filters.isActive) &&
      (!filters.q || account.name.toLocaleLowerCase().includes(filters.q.toLocaleLowerCase()))
    );
    const skip = filters.skip ? Number(filters.skip) : 0;
    const take = filters.take ? Number(filters.take) : 1000;
    const accounts = classified.slice(skip, skip + take);

    if (filters.includeBalance || String(filters.includeBalance) === 'true') {
      const accountIds = accounts.map(a => a.id);

      const balances = await this.prisma.voucherLine.groupBy({
        by: ['accountId'],
        where: {
          companyId: user.companyId,
          accountId: { in: accountIds },
          voucher: { status: "posted" }
        },
        _sum: {
          debit: true,
          credit: true
        }
      });

      const balanceMap = new Map(
        balances.map(b => [
          b.accountId,
          (Number(b._sum.debit) || 0) - (Number(b._sum.credit) || 0)
        ])
      );

      return accounts.map(acc => ({
        ...acc,
        closingBalance: balanceMap.get(acc.id) || 0
      }));
    }

    return accounts;
  }

  async remove(user: AuthUser, id: string) {
    const account = await this.prisma.chartOfAccount.findFirst({
      where: { id, companyId: user.companyId },
      include: {
        _count: {
          select: {
            children: true,
            voucherLines: true,
            incomeItems: true,
            expenseItems: true,
            inputTaxCodes: true,
            outputTaxCodes: true,
            bankAccounts: true,
            partyReceivables: true,
            partyPayables: true,
            invoices: true,
            billSundries: true,
            invoiceSundries: true,
            quotationSundries: true,
            salesOrderSundries: true,
            purchaseOrderSundries: true,
          },
        },
      },
    });
    if (!account) throw new NotFoundException("Account not found");
    if (account.systemKey) throw new BadRequestException("Standard chart-of-accounts groups cannot be deleted.");
    if (account._count.children > 0) throw new BadRequestException("Remove or move child accounts before removing this group");

    const { children: _children, ...references } = account._count;
    const referenceCount = Object.values(references).reduce((total, count) => total + count, 0);
    if (referenceCount > 0) {
      return this.prisma.chartOfAccount.update({ where: { id }, data: { isActive: false } });
    }

    return this.prisma.chartOfAccount.delete({ where: { id } });
  }

  private async getReferenceCounts(companyId: string, id: string, db: PrismaService | Prisma.TransactionClient = this.prisma) {
    const account = await db.chartOfAccount.findFirst({
      where: { id, companyId },
      select: {
        _count: {
          select: {
            voucherLines: true,
            incomeItems: true,
            expenseItems: true,
            inputTaxCodes: true,
            outputTaxCodes: true,
            bankAccounts: true,
            partyReceivables: true,
            partyPayables: true,
            invoices: true,
            billSundries: true,
            invoiceSundries: true,
            quotationSundries: true,
            salesOrderSundries: true,
            purchaseOrderSundries: true,
          },
        },
      },
    });
    return account?._count;
  }

  async restore(user: AuthUser, id: string) {
    const account = await this.prisma.chartOfAccount.findFirst({ where: { id, companyId: user.companyId } });
    if (!account) throw new NotFoundException("Account not found");

    return this.prisma.chartOfAccount.update({
      where: { id },
      data: { isActive: true }
    });
  }

  /**
   * Fetches the entire COA tree with recursively aggregated balances.
   */
  async getSummary(user: AuthUser) {
    // This uses a PostgreSQL Recursive CTE to calculate the balance of each account
    // including the sum of all its children (if it's a group).
    const results = await this.prisma.$queryRaw<any[]>`
      WITH RECURSIVE coa_hierarchy AS (
        -- Base case: Leaf accounts (those with no children) or all accounts to start
        SELECT
          id,
          "parentId",
          name,
          code,
          type,
          "isGroup",
          level,
          "isPostable",
          "isContra",
          "controlPurpose",
          "purposeOverride",
          "systemKey",
          "reportSection"
        FROM "ChartOfAccount"
        WHERE "companyId" = ${user.companyId} AND "isActive" = true
      ),
      balances AS (
        -- Get raw balances for each account from voucher lines
        SELECT
          "accountId",
          SUM(debit - credit) as balance
        FROM "VoucherLine"
        WHERE "companyId" = ${user.companyId}
        GROUP BY "accountId"
      ),
      tree_balances AS (
        -- Map balances to the hierarchy
        SELECT
          h.id,
          h."parentId",
          h.name,
          h.code,
          h.type,
          h."isGroup",
          h.level,
          h."isContra",
          h."controlPurpose",
          h."purposeOverride",
          h."systemKey",
          h."reportSection",
          COALESCE(b.balance, 0) as direct_balance
        FROM coa_hierarchy h
        LEFT JOIN balances b ON h.id = b."accountId"
      ),
      rolled_up_balances AS (
        -- Initial state for recursion: just the direct balances
        SELECT
          id as top_id,
          id,
          direct_balance
        FROM tree_balances

        UNION ALL

        -- Recursive step: propagate child balances up to all ancestors
        SELECT
          t.top_id,
          h."parentId",
          t.direct_balance
        FROM rolled_up_balances t
        JOIN tree_balances h ON t.id = h.id
        WHERE h."parentId" IS NOT NULL
      )
      SELECT
        t.id,
        t."parentId",
        t.name,
        t.code,
        t.type,
        t."isGroup",
        t.level,
        t."isContra",
        t."controlPurpose",
        t."purposeOverride",
        t."systemKey",
        t."reportSection",
        t.direct_balance,
        SUM(r.direct_balance) as total_balance
      FROM tree_balances t
      JOIN rolled_up_balances r ON t.id = r.id
      GROUP BY
        t.id, t."parentId", t.name, t.code, t.type, t."isGroup", t.level, t."isContra", t."controlPurpose", t."purposeOverride", t."systemKey", t."reportSection", t.direct_balance
      ORDER BY t.code DESC;
    `;

    const hiddenCodes = await this.accountsHiddenByTaxConfiguration(user.companyId);
    const byId = new Map(results.map((account) => [account.id, account]));
    return results.filter((account) => !hiddenCodes.includes(account.code)).map((account) => {
      let parentId = account.parentId;
      let inheritedType: CoaType | null = null;
      const visited = new Set<string>();
      while (parentId && !visited.has(parentId)) {
        visited.add(parentId);
        const parent = byId.get(parentId);
        if (!parent) break;
        if (parent.isGroup) inheritedType = parent.type;
        parentId = parent.parentId;
      }
      return inheritedType ? { ...account, type: inheritedType } : account;
    });
  }
}
