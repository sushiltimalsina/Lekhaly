import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, QuotationStatus } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import { formatDocumentNumber } from "../../common/document-number";
import { normalizeFiscalYearSuffix, resolveAdDate } from "../../common/date/nepali-date";
import {
    findIdempotentResponse,
    idempotencyRequestHash,
    lockIdempotencyKey,
    requireIdempotencyKey,
    storeIdempotentResponse
} from "../../common/idempotency/idempotency";
import { CreateQuotationSchema } from "./dto/quotation.schemas";
import { isCompanyVatRegistered, isVat13TaxCode } from "../../common/transactions/transaction-validation";
import { lockCompanyPosting } from "../../common/transactions/posting-lock";

@Injectable()
export class QuotationsService {
    constructor(private prisma: PrismaService) { }

    private async validateItems(
        companyId: string,
        items: Array<{ itemId?: string; taxCodeId?: string }>
    ) {
        const itemIds = Array.from(new Set(items.map((i) => i.itemId).filter(Boolean))) as string[];
        const taxCodeIds = Array.from(new Set(items.map((i) => i.taxCodeId).filter(Boolean))) as string[];

        if (itemIds.length) {
            const dbItems = await this.prisma.item.findMany({ where: { id: { in: itemIds }, companyId } });
            if (dbItems.length !== itemIds.length) throw new BadRequestException("Invalid item");
        }
        if (taxCodeIds.length) {
            const dbTax = await this.prisma.taxCode.findMany({ where: { id: { in: taxCodeIds }, companyId } });
            if (dbTax.length !== taxCodeIds.length) throw new BadRequestException("Invalid tax code");
            const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { taxRegistrationStatus: true } });
            if (!isCompanyVatRegistered(company?.taxRegistrationStatus) && dbTax.some((taxCode) => isVat13TaxCode(taxCode.name, taxCode.rate))) {
                throw new BadRequestException("VAT 13% tax is available only to a VAT-registered company.");
            }
        }
    }

    private computeTotals(
        items: Array<{ qty: number; rate: number; taxAmount?: Prisma.Decimal }>
    ) {
        let subtotal = new Prisma.Decimal(0);
        let vatAmount = new Prisma.Decimal(0);
        for (const item of items) {
            const lineAmount = new Prisma.Decimal(item.qty).mul(item.rate);
            subtotal = subtotal.add(lineAmount);
            if (item.taxAmount) vatAmount = vatAmount.add(item.taxAmount);
        }
        const total = subtotal.add(vatAmount);
        return { subtotal, vatAmount, total };
    }

    async create(user: AuthUser, input: any, idempotencyKey?: string) {
        const key = requireIdempotencyKey(idempotencyKey);
        const action = "quotation.create";
        const requestHash = idempotencyRequestHash(input);
        const prior = await findIdempotentResponse(this.prisma, user, action, key, requestHash);
        if (prior) return prior;

        const completeInput = CreateQuotationSchema.safeParse(input);
        if (!completeInput.success) {
            const resolvedDate = resolveAdDate(input.quotationDate, input.quotationDateBs);
            return this.prisma.$transaction(async (tx) => {
                await lockIdempotencyKey(tx, user.companyId, action, key);
                const repeated = await findIdempotentResponse(tx, user, action, key, requestHash);
                if (repeated) return repeated;
                const quotation = await tx.quotation.create({
                    data: {
                        companyId: user.companyId,
                        date: resolvedDate.date,
                        dateBs: resolvedDate.bs || null,
                        subtotal: null,
                        vatAmount: null,
                        total: null,
                        status: QuotationStatus.draft,
                        draftData: JSON.parse(JSON.stringify(input))
                    }
                });
                await storeIdempotentResponse(tx, user, action, key, requestHash, quotation);
                return quotation;
            });
        }
        input = completeInput.data;

        await this.validateItems(user.companyId, input.items);

        const party = await this.prisma.party.findFirst({
            where: { id: input.partyId, companyId: user.companyId }
        });
        if (!party) throw new BadRequestException("Customer not found");

        const resolvedDate = resolveAdDate(input.quotationDate, input.quotationDateBs);
        const resolvedExpiry = input.expiryDate || input.expiryDateBs
            ? resolveAdDate(input.expiryDate, input.expiryDateBs)
            : { date: null, bs: null };

        const taxCodes = await this.prisma.taxCode.findMany({
            where: { companyId: user.companyId }
        });
        const taxMap = new Map(taxCodes.map(t => [t.id, t]));

        const processedItems = input.items.map((item: any) => {
            const amount = new Prisma.Decimal(item.qty).mul(item.rate);
            const tax = item.taxCodeId ? taxMap.get(item.taxCodeId) : null;
            const taxAmount = tax ? amount.mul(tax.rate).div(100) : new Prisma.Decimal(0);
            return {
                ...item,
                amount,
                taxAmount
            };
        });

        const { subtotal, vatAmount, total: baseTotal } = this.computeTotals(processedItems);

        let total = baseTotal;
        const processedSundries = (input.sundries || []).map((s: any) => {
            const amt = new Prisma.Decimal(s.amount);
            if (s.type === "add") total = total.add(amt);
            else total = total.sub(amt);
            return { ...s, amount: amt };
        });

        const company = await this.prisma.company.findUnique({ 
            where: { id: user.companyId },
            include: { fiscalSessions: { where: { id: (await this.prisma.company.findFirst({ where: { id: user.companyId } }))?.activeFiscalSessionId || undefined } } }
        });
        if (!company) throw new BadRequestException("Company not found");
        
        const activeSession = company.fiscalSessions[0];
        if (!activeSession) throw new BadRequestException("No active fiscal session found");

        return await this.prisma.$transaction(async (tx) => {
            await lockCompanyPosting(tx, user.companyId);
            await lockIdempotencyKey(tx, user.companyId, action, key);
            const repeated = await findIdempotentResponse(tx, user, action, key, requestHash);
            if (repeated) return repeated;

            const session = await tx.fiscalSession.update({
                where: { id: activeSession.id },
                data: { nextQuotationNumber: { increment: 1 } }
            });
            const prefix = session.quotationPrefix || "QT";
            const suffix = normalizeFiscalYearSuffix(session.quotationSuffix, session.startDate, session.endDate);
            const quotationNo = formatDocumentNumber(prefix, session.nextQuotationNumber - 1, suffix);

            const quotation = await tx.quotation.create({
                data: {
                    companyId: user.companyId,
                    partyId: input.partyId,
                    quotationNo,
                    status: QuotationStatus.draft,
                    date: resolvedDate.date,
                    dateBs: resolvedDate.bs || input.quotationDateBs,
                    expiryDate: resolvedExpiry.date,
                    expiryDateBs: resolvedExpiry.bs || input.expiryDateBs,
                    referenceNo: input.referenceNo,
                    subtotal,
                    vatAmount,
                    total,
                    memo: input.memo,
                    additionalNote: input.notes,
                    terms: input.terms,
                    draftData: JSON.parse(JSON.stringify(input)),
                    items: {
                        create: processedItems.map((item: any) => ({
                            itemId: item.itemId,
                            description: item.description,
                            qty: new Prisma.Decimal(item.qty),
                            rate: new Prisma.Decimal(item.rate),
                            amount: item.amount,
                            taxCodeId: item.taxCodeId,
                            taxAmount: item.taxAmount
                        }))
                    },
                    sundries: {
                        create: processedSundries.map((s: any) => ({
                            billSundryId: s.billSundryId,
                            name: s.name,
                            type: s.type,
                            rate: s.rate ? new Prisma.Decimal(s.rate) : null,
                            amount: s.amount
                        }))
                    }
                },
                include: { items: true, sundries: true }
            });
            await storeIdempotentResponse(tx, user, action, key, requestHash, quotation);
            return quotation;
        });
    }

    async updateDraft(user: AuthUser, id: string, input: any) {
        return this.prisma.$transaction(async (tx) => {
            const existing = await tx.quotation.findFirst({
                where: { id, companyId: user.companyId },
                include: { items: true, sundries: true }
            });
            if (!existing) throw new NotFoundException("Quotation not found");
            if (existing.status !== QuotationStatus.draft) throw new BadRequestException("Only draft quotations can be edited");

            const stored = existing.draftData as Record<string, any> | null;
            const fallback = stored ?? {
                partyId: existing.partyId ?? undefined,
                quotationDate: existing.date,
                quotationDateBs: existing.dateBs ?? undefined,
                expiryDate: existing.expiryDate ?? undefined,
                expiryDateBs: existing.expiryDateBs ?? undefined,
                referenceNo: existing.referenceNo ?? undefined,
                memo: existing.memo ?? undefined,
                notes: existing.additionalNote ?? undefined,
                terms: existing.terms ?? undefined,
                items: existing.items.map((item) => ({
                    itemId: item.itemId ?? undefined,
                    description: item.description ?? undefined,
                    qty: Number(item.qty),
                    rate: Number(item.rate),
                    taxCodeId: item.taxCodeId ?? undefined
                })),
                sundries: existing.sundries.map((sundry) => ({
                    billSundryId: sundry.billSundryId ?? undefined,
                    name: sundry.name,
                    type: sundry.type,
                    rate: sundry.rate === null ? null : Number(sundry.rate),
                    amount: Number(sundry.amount)
                }))
            };
            const merged = { ...fallback, ...input };
            const parsed = CreateQuotationSchema.safeParse(merged);
            if (!parsed.success) {
                const resolved = input.quotationDate !== undefined || input.quotationDateBs !== undefined
                    ? resolveAdDate(input.quotationDate, input.quotationDateBs)
                    : null;
                return tx.quotation.update({
                    where: { id },
                    data: {
                        draftData: JSON.parse(JSON.stringify(merged)),
                        ...(resolved ? { date: resolved.date, dateBs: resolved.bs || null } : {})
                    }
                });
            }

            const data = parsed.data;
            await this.validateItems(user.companyId, data.items);
            const party = await tx.party.findFirst({ where: { id: data.partyId, companyId: user.companyId } });
            if (!party) throw new BadRequestException("Customer not found");
            const resolvedDate = resolveAdDate(data.quotationDate, data.quotationDateBs);
            const resolvedExpiry = data.expiryDate || data.expiryDateBs
                ? resolveAdDate(data.expiryDate, data.expiryDateBs)
                : { date: null, bs: null };
            const taxCodes = await tx.taxCode.findMany({ where: { companyId: user.companyId } });
            const taxMap = new Map(taxCodes.map((tax) => [tax.id, tax]));
            const items = data.items.map((item) => {
                const amount = new Prisma.Decimal(item.qty).mul(item.rate);
                const tax = item.taxCodeId ? taxMap.get(item.taxCodeId) : null;
                return { ...item, amount, taxAmount: tax ? amount.mul(tax.rate).div(100) : new Prisma.Decimal(0) };
            });
            const totals = this.computeTotals(items);
            let total = totals.total;
            const sundries = (data.sundries ?? []).map((sundry) => {
                const amount = new Prisma.Decimal(sundry.amount);
                total = sundry.type === "add" ? total.add(amount) : total.sub(amount);
                return { ...sundry, amount };
            });

            await tx.quotationItem.deleteMany({ where: { quotationId: id } });
            await tx.quotationSundry.deleteMany({ where: { quotationId: id } });
            return tx.quotation.update({
                where: { id },
                data: {
                    partyId: data.partyId,
                    date: resolvedDate.date,
                    dateBs: resolvedDate.bs || data.quotationDateBs || null,
                    expiryDate: resolvedExpiry.date,
                    expiryDateBs: resolvedExpiry.bs || data.expiryDateBs || null,
                    referenceNo: data.referenceNo,
                    subtotal: totals.subtotal,
                    vatAmount: totals.vatAmount,
                    total,
                    memo: data.memo,
                    additionalNote: data.notes,
                    terms: data.terms,
                    draftData: JSON.parse(JSON.stringify(data)),
                    items: {
                        create: items.map((item) => ({
                            itemId: item.itemId,
                            description: item.description,
                            qty: new Prisma.Decimal(item.qty),
                            rate: new Prisma.Decimal(item.rate),
                            amount: item.amount,
                            taxCodeId: item.taxCodeId,
                            taxAmount: item.taxAmount
                        }))
                    },
                    sundries: {
                        create: sundries.map((sundry) => ({
                            billSundryId: sundry.billSundryId,
                            name: sundry.name,
                            type: sundry.type,
                            rate: sundry.rate ? new Prisma.Decimal(sundry.rate) : null,
                            amount: sundry.amount
                        }))
                    }
                },
                include: { items: true, sundries: true }
            });
        });
    }

    async list(user: AuthUser, filters: any) {
        const where: Prisma.QuotationWhereInput = { companyId: user.companyId };
        if (filters.status) where.status = filters.status;
        if (filters.from || filters.to) {
            where.date = {};
            if (filters.from) (where.date as Prisma.DateTimeFilter).gte = filters.from;
            if (filters.to) (where.date as Prisma.DateTimeFilter).lte = filters.to;
        }

        if (filters.q) {
            where.OR = [
                { quotationNo: { contains: filters.q, mode: "insensitive" } },
                { referenceNo: { contains: filters.q, mode: "insensitive" } },
                { memo: { contains: filters.q, mode: "insensitive" } },
                { party: { name: { contains: filters.q, mode: "insensitive" } } }
            ];
        }

        const [total, data] = await this.prisma.$transaction([
            this.prisma.quotation.count({ where }),
            this.prisma.quotation.findMany({
                where,
                include: {
                    party: { select: { id: true, name: true } },
                    items: { include: { item: { select: { name: true } } } }
                },
                orderBy: { date: "desc" },
                skip: filters.skip || 0,
                take: filters.take || 50
            })
        ]);

        return {
            data,
            meta: {
                total,
                page: Math.floor((filters.skip || 0) / (filters.take || 50)) + 1,
                lastPage: Math.ceil(total / (filters.take || 50))
            }
        };
    }

    async getById(user: AuthUser, id: string) {
        const quotation = await this.prisma.quotation.findFirst({
            where: { id, companyId: user.companyId },
            include: {
                items: { include: { item: { select: { name: true, unit: true } } } },
                sundries: true,
                party: true
            }
        });
        if (!quotation) throw new NotFoundException("Quotation not found");
        return quotation;
    }

    async updateStatus(user: AuthUser, id: string, status: QuotationStatus) {
        const quotation = await this.prisma.quotation.findFirst({
            where: { id, companyId: user.companyId },
            include: { items: true }
        });
        if (!quotation) throw new NotFoundException("Quotation not found");
        if (status !== QuotationStatus.draft &&
            (!quotation.partyId || quotation.items.length === 0 || quotation.subtotal === null ||
                (quotation.draftData && !CreateQuotationSchema.safeParse(quotation.draftData).success))) {
            throw new BadRequestException("Complete the quotation before changing its status");
        }
        return this.prisma.quotation.update({
            where: { id },
            data: { status }
        });
    }

    async deleteDraft(user: AuthUser, id: string) {
        return this.prisma.$transaction(async (tx) => {
            const quotation = await tx.quotation.findFirst({ where: { id, companyId: user.companyId }, select: { status: true } });
            if (!quotation) throw new NotFoundException("Quotation not found");
            if (quotation.status !== QuotationStatus.draft) throw new BadRequestException("Only draft quotations can be deleted");
            await tx.quotationItem.deleteMany({ where: { quotationId: id } });
            await tx.quotationSundry.deleteMany({ where: { quotationId: id } });
            return tx.quotation.delete({ where: { id } });
        });
    }

    async convertToSalesOrder(user: AuthUser, id: string) {
        const quotation = await this.prisma.quotation.findFirst({
            where: { id, companyId: user.companyId },
            include: { items: true, sundries: true }
        });
        if (!quotation) throw new NotFoundException("Quotation not found");
        if (!quotation.partyId || quotation.items.length === 0 || quotation.items.some((item) => !item.itemId) ||
            quotation.subtotal === null || quotation.vatAmount === null || quotation.total === null ||
            (quotation.draftData && !CreateQuotationSchema.safeParse(quotation.draftData).success)) {
            throw new BadRequestException("Complete the quotation before converting it");
        }
        // if (quotation.status !== QuotationStatus.accepted) throw new BadRequestException("Only accepted quotations can be converted");

        const company = await this.prisma.company.findUnique({
            where: { id: user.companyId },
            include: { fiscalSessions: { where: { id: (await this.prisma.company.findFirst({ where: { id: user.companyId } }))?.activeFiscalSessionId || undefined } } }
        });
        if (!company) throw new BadRequestException("Company not found");
        const activeSession = company.fiscalSessions[0];
        if (!activeSession) throw new BadRequestException("No active fiscal session found");
        const salesStatus = "draft"; // Prisma enum for SalesOrderStatus usually has draft? Check schema.
        // SalesOrderStatus: draft, open, fulfilled, cancelled. default draft.

        // Actually SalesOrdersService uses 'open' status for new orders in create().
        // But maybe converted inputs should be draft?
        // Let's create it as draft if schema allows, or open. schema has default(draft).

        // Logic similar to create but using quotation data
        const { subtotal, vatAmount, total } = this.computeTotals(quotation.items.map(i => ({
            qty: i.qty.toNumber(),
            rate: i.rate.toNumber(),
            taxAmount: i.taxAmount
        })));

        return await this.prisma.$transaction(async (tx) => {
            await lockCompanyPosting(tx, user.companyId);
            const session = await tx.fiscalSession.update({
                where: { id: activeSession.id },
                data: { nextOrderNumber: { increment: 1 } }
            });
            const suffix = normalizeFiscalYearSuffix(session.orderSuffix, session.startDate, session.endDate);
            const orderNo = formatDocumentNumber(session.orderPrefix || "SO", session.nextOrderNumber - 1, suffix);

            // Need to import SalesOrderStatus or use string if compatible
            // Let's rely on Prisma types being available or just string literal "draft" | "open"

            return await tx.salesOrder.create({
                data: {
                    companyId: user.companyId,
                    partyId: quotation.partyId,
                    quotationId: quotation.id,
                    orderNo,
                    status: "draft", // Start as draft so user can review
                    date: new Date(),
                    // dateBs? could resolve or leave null
                    expectedDelivery: quotation.expiryDate, // Maybe?
                    // expectedDeliveryBs: quotation.expiryDateBs,
                    memo: quotation.memo,
                    additionalNote: quotation.additionalNote,
                    terms: quotation.terms,
                    items: {
                        create: quotation.items.map(item => ({
                            itemId: item.itemId,
                            description: item.description,
                            qty: item.qty,
                            rate: item.rate,
                            amount: item.amount,
                            taxCodeId: item.taxCodeId,
                            taxAmount: item.taxAmount
                        }))
                    },
                    sundries: {
                        create: quotation.sundries.map(s => ({
                            billSundryId: s.billSundryId,
                            name: s.name,
                            type: s.type,
                            rate: s.rate,
                            amount: s.amount
                        }))
                    },
                    subtotal: quotation.subtotal,
                    vatAmount: quotation.vatAmount,
                    total: quotation.total
                }
            });
        });
    }
}
