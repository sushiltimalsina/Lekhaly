"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AccountsService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../common/prisma/prisma.service");
let AccountsService = class AccountsService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async listTypes() {
        const types = await this.prisma.$queryRaw `
      SELECT e.enumlabel AS value
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'CoaType' AND pg_type_is_visible(t.oid)
      ORDER BY e.enumsortorder
    `;
        const labels = {
            asset: "Assets",
            liability: "Liabilities",
            equity: "Equity",
            income: "Income",
            expense: "Expenses",
        };
        return types.map(({ value }) => ({ value, label: labels[value] ?? value }));
    }
    async validateParent(companyId, parentId, type, id, db = this.prisma) {
        if (!parentId)
            return { parentId: null, level: 0, parentCode: undefined, parentLevel: null };
        if (id && parentId === id)
            throw new common_1.BadRequestException("Account cannot be its own parent");
        const parent = await db.chartOfAccount.findFirst({
            where: { id: parentId, companyId }
        });
        if (!parent)
            throw new common_1.BadRequestException("Invalid parent account");
        if (!parent.isGroup)
            throw new common_1.BadRequestException("Parent account must be a group");
        if (parent.type !== type)
            throw new common_1.BadRequestException("Parent and child accounts must have the same type");
        const visited = new Set();
        let ancestorId = parent.parentId;
        while (ancestorId) {
            if (ancestorId === id)
                throw new common_1.BadRequestException("Account cannot be moved under one of its descendants");
            if (visited.has(ancestorId))
                throw new common_1.BadRequestException("Invalid account hierarchy");
            visited.add(ancestorId);
            const ancestor = await db.chartOfAccount.findFirst({
                where: { id: ancestorId, companyId },
                select: { parentId: true }
            });
            ancestorId = ancestor?.parentId ?? null;
        }
        return { parentId, level: parent.level + 1, parentCode: parent.code, parentLevel: parent.level };
    }
    async nextAvailableAccountCode(db, companyId, type, parent) {
        const rangeStart = {
            [client_1.CoaType.asset]: 1000,
            [client_1.CoaType.equity]: 2000,
            [client_1.CoaType.liability]: 3000,
            [client_1.CoaType.income]: 4000,
            [client_1.CoaType.expense]: 5000,
        };
        const isAvailable = async (code) => !(await db.chartOfAccount.findUnique({
            where: { companyId_code: { companyId, code } },
            select: { id: true },
        }));
        if (!parent.parentId) {
            for (let code = rangeStart[type]; code < rangeStart[type] + 1000; code += 1) {
                const candidate = String(code);
                if (await isAvailable(candidate))
                    return candidate;
            }
        }
        else if (parent.parentCode && /^\d{4}$/.test(parent.parentCode) && parent.parentLevel !== null && parent.parentLevel <= 2) {
            const step = parent.parentLevel === 0 ? 100 : parent.parentLevel === 1 ? 10 : 1;
            const maxOffset = parent.parentLevel === 0 ? 900 : parent.parentLevel === 1 ? 90 : 9;
            for (let offset = step; offset <= maxOffset; offset += step) {
                const candidate = String(Number(parent.parentCode) + offset);
                if (await isAvailable(candidate))
                    return candidate;
            }
        }
        else {
            const prefix = parent.parentCode ?? String(rangeStart[type]);
            for (let suffix = 1; suffix <= 10000; suffix += 1) {
                const candidate = `${prefix}${suffix}`;
                if (candidate.length > 16)
                    break;
                if (await isAvailable(candidate))
                    return candidate;
            }
        }
        if (parent.parentCode) {
            const prefix = parent.parentCode;
            for (let suffix = 1; suffix <= 10000; suffix += 1) {
                const candidate = `${prefix}${suffix}`;
                if (candidate.length > 16)
                    break;
                if (await isAvailable(candidate))
                    return candidate;
            }
            throw new common_1.BadRequestException(`No account codes remain under parent group ${parent.parentCode}. Enter a code manually.`);
        }
        throw new common_1.BadRequestException(`No account codes remain in the ${type} code range. Enter a code manually.`);
    }
    async create(user, input) {
        const type = input.type;
        const isGroup = input.isGroup ?? false;
        const isContra = input.isContra ?? false;
        if (isContra && (isGroup || (type !== client_1.CoaType.income && type !== client_1.CoaType.expense))) {
            throw new common_1.BadRequestException("Contra accounts must be income or expense ledgers");
        }
        const requestedCode = typeof input.code === "string" ? input.code.trim() : "";
        try {
            return await this.prisma.$transaction(async (tx) => {
                await tx.$executeRaw `SELECT pg_advisory_xact_lock(hashtext(${user.companyId}), hashtext(${type}))`;
                if (requestedCode) {
                    const existing = await tx.chartOfAccount.findUnique({
                        where: { companyId_code: { companyId: user.companyId, code: requestedCode } },
                        select: { id: true },
                    });
                    if (existing)
                        throw new common_1.BadRequestException(`Account code ${requestedCode} is already in use.`);
                }
                const parent = await this.validateParent(user.companyId, input.parentId, type, undefined, tx);
                const code = requestedCode || await this.nextAvailableAccountCode(tx, user.companyId, type, parent);
                return tx.chartOfAccount.create({
                    data: {
                        companyId: user.companyId,
                        code,
                        name: input.name,
                        type,
                        parentId: parent.parentId,
                        level: parent.level,
                        isGroup,
                        isPostable: !isGroup,
                        isContra,
                        isActive: input.isActive ?? true
                    }
                });
            });
        }
        catch (error) {
            if (error instanceof client_1.Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
                throw new common_1.BadRequestException(requestedCode ? `Account code ${requestedCode} is already in use.` : "An account code conflict occurred. Please retry.");
            }
            throw error;
        }
    }
    async update(user, id, input) {
        const account = await this.prisma.chartOfAccount.findFirst({ where: { id, companyId: user.companyId } });
        if (!account)
            throw new common_1.NotFoundException("Account not found");
        const parentId = Object.prototype.hasOwnProperty.call(input, "parentId") ? input.parentId : account.parentId;
        const type = input.type ?? account.type;
        const parent = await this.validateParent(user.companyId, parentId, type, id);
        const isGroup = input.isGroup ?? account.isGroup;
        const isContra = input.isContra ?? account.isContra;
        if (isContra && (isGroup || (type !== client_1.CoaType.income && type !== client_1.CoaType.expense))) {
            throw new common_1.BadRequestException("Contra accounts must be income or expense ledgers");
        }
        if (account.isGroup && type !== account.type) {
            const childCount = await this.prisma.chartOfAccount.count({ where: { companyId: user.companyId, parentId: id } });
            if (childCount > 0)
                throw new common_1.BadRequestException("A group with child accounts cannot change financial type");
        }
        if (type !== account.type || isContra !== account.isContra) {
            const references = await this.getReferenceCounts(user.companyId, id);
            const referenceCount = Object.values(references ?? {}).reduce((total, count) => total + count, 0);
            if (referenceCount > 0) {
                throw new common_1.BadRequestException("Financial type or contra status cannot change while the account is referenced");
            }
        }
        if (!isGroup && account.isGroup) {
            const childCount = await this.prisma.chartOfAccount.count({ where: { companyId: user.companyId, parentId: id } });
            if (childCount > 0)
                throw new common_1.BadRequestException("A group with child accounts cannot be changed to a ledger account");
        }
        return this.prisma.chartOfAccount.update({
            where: { id },
            data: {
                code: input.code,
                name: input.name,
                type,
                parentId: parent.parentId,
                level: parent.level,
                isGroup,
                isPostable: !isGroup,
                isContra,
                isActive: input.isActive
            }
        });
    }
    async get(user, id) {
        const account = await this.prisma.chartOfAccount.findFirst({ where: { id, companyId: user.companyId } });
        if (!account)
            throw new common_1.NotFoundException("Account not found");
        return account;
    }
    async list(user, filters) {
        const where = { companyId: user.companyId };
        if (filters.type) {
            where.type = filters.type;
        }
        if (filters.isActive !== undefined) {
            where.isActive = filters.isActive;
        }
        if (filters.q) {
            where.name = { contains: filters.q, mode: "insensitive" };
        }
        const accounts = await this.prisma.chartOfAccount.findMany({
            where,
            orderBy: { code: "desc" },
            skip: filters.skip ? Number(filters.skip) : 0,
            take: filters.take ? Number(filters.take) : 1000
        });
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
            const balanceMap = new Map(balances.map(b => [
                b.accountId,
                (Number(b._sum.debit) || 0) - (Number(b._sum.credit) || 0)
            ]));
            return accounts.map(acc => ({
                ...acc,
                closingBalance: balanceMap.get(acc.id) || 0
            }));
        }
        return accounts;
    }
    async remove(user, id) {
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
        if (!account)
            throw new common_1.NotFoundException("Account not found");
        if (account._count.children > 0)
            throw new common_1.BadRequestException("Remove or move child accounts before removing this group");
        const { children: _children, ...references } = account._count;
        const referenceCount = Object.values(references).reduce((total, count) => total + count, 0);
        if (referenceCount > 0) {
            return this.prisma.chartOfAccount.update({ where: { id }, data: { isActive: false } });
        }
        return this.prisma.chartOfAccount.delete({ where: { id } });
    }
    async getReferenceCounts(companyId, id) {
        const account = await this.prisma.chartOfAccount.findFirst({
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
    async restore(user, id) {
        const account = await this.prisma.chartOfAccount.findFirst({ where: { id, companyId: user.companyId } });
        if (!account)
            throw new common_1.NotFoundException("Account not found");
        return this.prisma.chartOfAccount.update({
            where: { id },
            data: { isActive: true }
        });
    }
    async getSummary(user) {
        const results = await this.prisma.$queryRaw `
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
          "isContra"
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
        t.direct_balance,
        SUM(r.direct_balance) as total_balance
      FROM tree_balances t
      JOIN rolled_up_balances r ON t.id = r.id
      GROUP BY
        t.id, t."parentId", t.name, t.code, t.type, t."isGroup", t.level, t."isContra", t.direct_balance
      ORDER BY t.code DESC;
    `;
        return results;
    }
};
exports.AccountsService = AccountsService;
exports.AccountsService = AccountsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], AccountsService);
//# sourceMappingURL=accounts.service.js.map