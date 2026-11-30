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
exports.PartiesService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../common/prisma/prisma.service");
let PartiesService = class PartiesService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async resolveDefaultControlAccount(companyId, type) {
        const accountCode = type === "receivable" ? "1121" : "3111";
        const accountType = type === "receivable" ? "asset" : "liability";
        const account = await this.prisma.chartOfAccount.findFirst({
            where: { companyId, type: accountType, code: accountCode, isActive: true, isPostable: true }
        });
        if (!account) {
            throw new common_1.BadRequestException(type === "receivable"
                ? "Accounts Receivable account (1121) is missing. Please configure the COA first."
                : "Accounts Payable account (3111) is missing. Please configure the COA first.");
        }
        return account.id;
    }
    async validateControlAccount(companyId, type, accountId) {
        if (!accountId)
            return null;
        const accountCode = type === "receivable" ? "1121" : "3111";
        const accountType = type === "receivable" ? "asset" : "liability";
        const account = await this.prisma.chartOfAccount.findFirst({
            where: {
                companyId,
                id: accountId,
                type: accountType,
                code: accountCode,
                isActive: true,
                isPostable: true
            }
        });
        if (!account) {
            throw new common_1.BadRequestException(type === "receivable"
                ? "Receivable account must be a valid, active, postable Accounts Receivable control account (1121)."
                : "Payable account must be a valid, active, postable Accounts Payable control account (3111).");
        }
        return account.id;
    }
    async create(user, input) {
        const partyType = input.type ?? "customer";
        const data = {
            companyId: user.companyId,
            type: partyType,
            name: input.name,
            email: input.email,
            phone: input.phone,
            address: input.address,
            panNumber: input.panNumber,
            vatNumber: input.vatNumber
        };
        if (partyType === "customer" || partyType === "both") {
            data.receivableAccountId = await this.validateControlAccount(user.companyId, "receivable", input.receivableAccountId) ?? await this.resolveDefaultControlAccount(user.companyId, "receivable");
        }
        if (partyType === "supplier" || partyType === "both") {
            data.payableAccountId = await this.validateControlAccount(user.companyId, "payable", input.payableAccountId) ?? await this.resolveDefaultControlAccount(user.companyId, "payable");
        }
        return this.prisma.party.create({
            data
        });
    }
    async update(user, id, input) {
        const party = await this.prisma.party.findFirst({
            where: { id, companyId: user.companyId }
        });
        if (!party)
            throw new common_1.NotFoundException("Party not found");
        const nextType = (input.type ?? party.type);
        const data = { ...input };
        if (nextType === "customer" || nextType === "both") {
            data.receivableAccountId = await this.validateControlAccount(user.companyId, "receivable", input.receivableAccountId ?? party.receivableAccountId) ?? await this.resolveDefaultControlAccount(user.companyId, "receivable");
        }
        if (nextType === "supplier" || nextType === "both") {
            data.payableAccountId = await this.validateControlAccount(user.companyId, "payable", input.payableAccountId ?? party.payableAccountId) ?? await this.resolveDefaultControlAccount(user.companyId, "payable");
        }
        return this.prisma.party.update({
            where: { id },
            data
        });
    }
    async get(user, id) {
        const party = await this.prisma.party.findFirst({
            where: { id, companyId: user.companyId }
        });
        if (!party)
            throw new common_1.NotFoundException("Party not found");
        return party;
    }
    async list(user, filters) {
        const where = { companyId: user.companyId };
        if (filters.type)
            where.type = filters.type;
        if (filters.isActive !== undefined)
            where.isActive = filters.isActive;
        if (filters.q)
            where.name = { contains: filters.q, mode: "insensitive" };
        const parties = await this.prisma.party.findMany({
            where,
            orderBy: { name: "asc" },
            skip: filters.skip ? Number(filters.skip) : 0,
            take: filters.take ? Number(filters.take) : 1000
        });
        if (filters.includeBalance || String(filters.includeBalance) === 'true') {
            const partyIds = parties.map(p => p.id);
            const balances = await this.prisma.voucherLine.groupBy({
                by: ['partyId'],
                where: {
                    companyId: user.companyId,
                    partyId: { in: partyIds, not: null },
                    voucher: { status: "posted" }
                },
                _sum: {
                    debit: true,
                    credit: true
                }
            });
            const balanceMap = new Map(balances.map(b => [
                b.partyId,
                (Number(b._sum.debit) || 0) - (Number(b._sum.credit) || 0)
            ]));
            return parties.map(p => ({
                ...p,
                closingBalance: balanceMap.get(p.id) || 0
            }));
        }
        return parties;
    }
    async remove(user, id) {
        const party = await this.prisma.party.findFirst({
            where: { id, companyId: user.companyId }
        });
        if (!party)
            throw new common_1.NotFoundException("Party not found");
        const [lineUsage, voucherUsage] = await Promise.all([
            this.prisma.voucherLine.count({
                where: { companyId: user.companyId, partyId: id }
            }),
            this.prisma.voucher.count({
                where: { companyId: user.companyId, partyId: id }
            })
        ]);
        if (lineUsage + voucherUsage > 0)
            throw new common_1.BadRequestException("Party is referenced by vouchers");
        return this.prisma.party.update({
            where: { id },
            data: { isActive: false }
        });
    }
    async restore(user, id) {
        const party = await this.prisma.party.findFirst({
            where: { id, companyId: user.companyId }
        });
        if (!party)
            throw new common_1.NotFoundException("Party not found");
        return this.prisma.party.update({
            where: { id },
            data: { isActive: true }
        });
    }
};
exports.PartiesService = PartiesService;
exports.PartiesService = PartiesService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], PartiesService);
//# sourceMappingURL=parties.service.js.map