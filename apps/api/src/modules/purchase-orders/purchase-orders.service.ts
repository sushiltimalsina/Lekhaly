import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, PurchaseOrderStatus, VoucherType } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import { formatDocumentNumber } from "../../common/document-number";
import { lockCompanyPosting } from "../../common/transactions/posting-lock";
import { normalizeFiscalYearSuffix, resolveAdDate } from "../../common/date/nepali-date";
import {
    findIdempotentResponse,
    idempotencyRequestHash,
    lockIdempotencyKey,
    requireIdempotencyKey,
    storeIdempotentResponse
} from "../../common/idempotency/idempotency";

import { VouchersService } from "../vouchers/vouchers.service";
import { CreatePurchaseOrderSchema, type PurchaseOrderInput } from "./dto/purchase-order.schemas";
import { isCompanyVatRegistered, isVat13TaxCode, isVat13TradeType } from "../../common/transactions/transaction-validation";

@Injectable()
export class PurchaseOrdersService {
    constructor(
        private prisma: PrismaService,
        private vouchersService: VouchersService
    ) { }

    private async validateItems(
        companyId: string,
        items: Array<{ itemId?: string; taxCodeId?: string }>
    ) {
        if (items.some((item) => !item.itemId)) throw new BadRequestException("Every purchase order line requires an item or service");
        const itemIds = Array.from(new Set(items.map((i) => i.itemId).filter(Boolean))) as string[];
        const taxCodeIds = Array.from(new Set(items.map((i) => i.taxCodeId).filter(Boolean))) as string[];

        if (!itemIds.length) throw new BadRequestException("Every purchase order line requires an item or service");
        const dbItems = await this.prisma.item.findMany({ where: { id: { in: itemIds }, companyId }, select: { id: true, name: true, unit: true } });
        if (dbItems.length !== itemIds.length) throw new BadRequestException("Invalid item");
        const missingUnit = dbItems.find((item) => !item.unit?.trim());
        if (missingUnit) throw new BadRequestException(`${missingUnit.name} requires a unit before it can be ordered`);
        if (taxCodeIds.length) {
            const dbTax = await this.prisma.taxCode.findMany({ where: { id: { in: taxCodeIds }, companyId } });
            if (dbTax.length !== taxCodeIds.length) throw new BadRequestException("Invalid tax code");
        }
        return new Map(dbItems.map((item) => [item.id, item]));
    }

    private computeTotals(
        items: Array<{ amount: Prisma.Decimal; taxAmount: Prisma.Decimal }>
    ) {
        let subtotal = new Prisma.Decimal(0);
        let vatAmount = new Prisma.Decimal(0);
        for (const item of items) {
            subtotal = subtotal.add(item.amount);
            vatAmount = vatAmount.add(item.taxAmount);
        }
        const total = subtotal.add(vatAmount);
        return { subtotal, vatAmount, total };
    }

    private async lockOrder(tx: Prisma.TransactionClient, companyId: string, id: string) {
        const rows = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM "PurchaseOrder" WHERE id = ${id} AND "companyId" = ${companyId} FOR UPDATE
        `;
        if (!rows.length) throw new NotFoundException("Purchase order not found");
    }

    private async prepareOrder(user: AuthUser, input: PurchaseOrderInput) {
        const catalog = await this.validateItems(user.companyId, input.items);

        const companyId = user.companyId;
        const warehouseIds = [...new Set(input.items.flatMap(item => item.warehouseId ? [item.warehouseId] : []))];
        const binIds = [...new Set(input.items.flatMap(item => item.binId ? [item.binId] : []))];
        const [party, paymentMethod, purchaseType, warehouses, bins, taxCodes] = await Promise.all([
            this.prisma.party.findFirst({ where: { id: input.partyId, companyId } }),
            input.paymentMethodId ? this.prisma.paymentMethod.findFirst({ where: { id: input.paymentMethodId, companyId } }) : null,
            input.purchaseTypeId ? this.prisma.tradeType.findFirst({ where: { id: input.purchaseTypeId, companyId, appliesTo: { in: ["both", "purchases"] } } }) : null,
            warehouseIds.length ? this.prisma.warehouse.findMany({ where: { id: { in: warehouseIds }, companyId }, select: { id: true } }) : [],
            binIds.length ? this.prisma.warehouseBin.findMany({ where: { id: { in: binIds }, companyId }, select: { id: true, warehouseId: true } }) : [],
            this.prisma.taxCode.findMany({ where: { companyId } })
        ]);
        if (!party || !["supplier", "both"].includes(party.type)) throw new BadRequestException("Supplier not found");
        if (input.paymentMethodId && !paymentMethod) throw new BadRequestException("Invalid payment method");
        if (input.purchaseTypeId && !purchaseType) throw new BadRequestException("Invalid purchase type");
        const companyTax = await this.prisma.company.findUnique({ where: { id: companyId }, select: { taxRegistrationStatus: true } });
        const vatCompany = isCompanyVatRegistered(companyTax?.taxRegistrationStatus);
        if (!vatCompany && purchaseType && isVat13TradeType(purchaseType.name)) throw new BadRequestException("VAT 13% trade type is available only to a VAT-registered company.");
        if (warehouses.length !== warehouseIds.length) throw new BadRequestException("Invalid warehouse");
        const warehouseByBin = new Map(bins.map(bin => [bin.id, bin.warehouseId]));
        if (input.items.some(item => item.binId && (!item.warehouseId || warehouseByBin.get(item.binId) !== item.warehouseId))) {
            throw new BadRequestException("Select a bin in the item's warehouse");
        }

        const resolvedDate = resolveAdDate(input.orderDate, input.orderDateBs);
        const resolvedDueDate = input.dueDate || input.dueDateBs
            ? resolveAdDate(input.dueDate ?? undefined, input.dueDateBs ?? undefined)
            : { date: null, bs: null };
        if (resolvedDueDate.date && resolvedDueDate.date < resolvedDate.date) throw new BadRequestException("Purchase order due date cannot be before the order date");
        const resolvedDelivery = input.expectedDelivery || input.expectedDeliveryBs
            ? resolveAdDate(input.expectedDelivery, input.expectedDeliveryBs)
            : { date: null, bs: null };

        const taxMap = new Map(taxCodes.map(t => [t.id, t]));

        const processedItems = input.items.map((item) => {
            const price = new Prisma.Decimal(item.qty).mul(item.rate).toDecimalPlaces(2);
            const tax = item.taxCodeId ? taxMap.get(item.taxCodeId) : null;
            if (item.taxCodeId && !tax?.isActive) throw new BadRequestException("Select an active tax code");
            if (!vatCompany && tax && isVat13TaxCode(tax.name, tax.rate)) throw new BadRequestException("VAT 13% tax is available only to a VAT-registered company.");
            const taxAmount = tax ? price.mul(tax.rate).div(tax.isInclusive ? tax.rate.add(100) : 100).toDecimalPlaces(2) : new Prisma.Decimal(0);
            const amount = tax?.isInclusive ? price.sub(taxAmount) : price;
            const expiry = item.expiryDate || item.expiryDateBs
                ? resolveAdDate(item.expiryDate, item.expiryDateBs)
                : null;
            return {
                ...item,
                description: item.description?.trim() || catalog.get(item.itemId!)?.name,
                expiryDate: expiry?.date,
                expiryDateBs: expiry?.bs,
                serialNumbers: item.serialNumbers ?? [],
                amount,
                taxAmount
            };
        });

        const { subtotal, vatAmount, total: baseTotal } = this.computeTotals(processedItems);

        let total = baseTotal;
        const processedSundries = (input.sundries || []).map((s) => {
            const amt = new Prisma.Decimal(s.amount).toDecimalPlaces(2);
            if (s.type === "add") total = total.add(amt);
            else total = total.sub(amt);
            return { ...s, amount: amt };
        });

        if (total.lt(0)) throw new BadRequestException("Order total cannot be negative");

        return {
            partyId: input.partyId,
            paymentMethodId: input.paymentMethodId,
            purchaseTypeId: input.purchaseTypeId,
            date: resolvedDate.date,
            dateBs: resolvedDate.bs || input.orderDateBs,
            dueDate: resolvedDueDate.date,
            dueDateBs: resolvedDueDate.bs || input.dueDateBs || null,
            expectedDelivery: resolvedDelivery.date,
            expectedDeliveryBs: resolvedDelivery.bs || input.expectedDeliveryBs || null,
            vendorRef: input.vendorRef ?? null,
            subtotal,
            vatAmount,
            total,
            memo: input.memo ?? null,
            additionalNote: input.notes ?? null,
            terms: input.terms ?? null,
            items: {
                create: processedItems.map((item) => ({
                    ...item,
                    qty: new Prisma.Decimal(item.qty),
                    rate: new Prisma.Decimal(item.rate)
                }))
            },
            sundries: {
                create: processedSundries.map((s) => ({
                    billSundryId: s.billSundryId,
                    name: s.name,
                    type: s.type,
                    rate: s.rate ? new Prisma.Decimal(s.rate) : null,
                    amount: s.amount
                }))
            }
        };
    }

    async create(user: AuthUser, input: PurchaseOrderInput, idempotencyKey?: string) {
        const key = requireIdempotencyKey(idempotencyKey);
        const action = "purchase-order.create";
        const requestHash = idempotencyRequestHash(input);
        const prior = await findIdempotentResponse(this.prisma, user, action, key, requestHash);
        if (prior) return prior;

        const completeInput = CreatePurchaseOrderSchema.safeParse(input);
        const hasCompleteLines = Array.isArray(input.items) && input.items.length > 0 &&
            input.items.every((line) => typeof line.qty === "number" && line.qty > 0);
        if (!completeInput.success || !hasCompleteLines) {
            if (input.status === PurchaseOrderStatus.open) throw new BadRequestException("Complete the purchase order before opening it");
            const resolved = resolveAdDate(input.orderDate, input.orderDateBs);
            return this.prisma.$transaction(async (tx) => {
                await lockIdempotencyKey(tx, user.companyId, action, key);
                const repeated = await findIdempotentResponse(tx, user, action, key, requestHash);
                if (repeated) return repeated;
                const order = await tx.purchaseOrder.create({
                    data: {
                        companyId: user.companyId,
                        date: resolved.date,
                        dateBs: resolved.bs || null,
                        subtotal: null,
                        vatAmount: null,
                        total: null,
                        status: PurchaseOrderStatus.draft,
                        draftData: JSON.parse(JSON.stringify(input))
                    }
                });
                await storeIdempotentResponse(tx, user, action, key, requestHash, order);
                return order;
            });
        }
        input = completeInput.data;

        const data = await this.prepareOrder(user, input);
        const company = await this.prisma.company.findUnique({
            where: { id: user.companyId },
            include: { fiscalSessions: { where: { id: (await this.prisma.company.findFirst({ where: { id: user.companyId } }))?.activeFiscalSessionId || undefined } } }
        });
        if (!company) throw new BadRequestException("Company not found");

        const activeSession = company.fiscalSessions[0];
        if (!activeSession) throw new BadRequestException("No active fiscal session found");

        return this.prisma.$transaction(async (tx) => {
            await lockCompanyPosting(tx, user.companyId);
            await lockIdempotencyKey(tx, user.companyId, action, key);
            const repeated = await findIdempotentResponse(tx, user, action, key, requestHash);
            if (repeated) return repeated;

            const session = await tx.fiscalSession.update({
                where: { id: activeSession.id },
                data: { nextPurchaseOrderNumber: { increment: 1 } }
            });
            const suffix = normalizeFiscalYearSuffix(session.purchaseOrderSuffix, session.startDate, session.endDate);
            const orderNo = formatDocumentNumber(session.purchaseOrderPrefix || "PO", session.nextPurchaseOrderNumber - 1, suffix);

            const order = await tx.purchaseOrder.create({
                data: {
                    companyId: user.companyId,
                    ...data,
                    orderNo,
                    status: input.status ?? PurchaseOrderStatus.open,
                    draftData: JSON.parse(JSON.stringify(input))
                },
                include: { items: true, sundries: true }
            });
            await storeIdempotentResponse(tx, user, action, key, requestHash, order);
            return order;
        });
    }

    async update(user: AuthUser, id: string, input: PurchaseOrderInput) {
        const savedDraft = await this.prisma.purchaseOrder.findFirst({
            where: { id, companyId: user.companyId },
            include: { items: true, sundries: true }
        });
        if (savedDraft) {
            const fallback = savedDraft.draftData as Record<string, any> | null ?? {
                partyId: savedDraft.partyId ?? undefined,
                status: savedDraft.status,
                paymentMethodId: savedDraft.paymentMethodId,
                purchaseTypeId: savedDraft.purchaseTypeId,
                orderDate: savedDraft.date,
                orderDateBs: savedDraft.dateBs ?? undefined,
                dueDate: savedDraft.dueDate ?? undefined,
                dueDateBs: savedDraft.dueDateBs ?? undefined,
                expectedDelivery: savedDraft.expectedDelivery ?? undefined,
                expectedDeliveryBs: savedDraft.expectedDeliveryBs ?? undefined,
                vendorRef: savedDraft.vendorRef ?? undefined,
                memo: savedDraft.memo ?? undefined,
                notes: savedDraft.additionalNote ?? undefined,
                terms: savedDraft.terms ?? undefined,
                items: savedDraft.items.map((line) => ({
                    itemId: line.itemId ?? undefined,
                    description: line.description ?? undefined,
                    qty: Number(line.qty),
                    rate: Number(line.rate),
                    taxCodeId: line.taxCodeId ?? undefined,
                    warehouseId: line.warehouseId ?? undefined,
                    binId: line.binId ?? undefined,
                    batchNo: line.batchNo ?? undefined,
                    lotNo: line.lotNo ?? undefined,
                    expiryDate: line.expiryDate ?? undefined,
                    expiryDateBs: line.expiryDateBs ?? undefined,
                    serialNumbers: line.serialNumbers
                })),
                sundries: savedDraft.sundries.map((line) => ({
                    billSundryId: line.billSundryId ?? undefined,
                    name: line.name,
                    type: line.type,
                    rate: line.rate === null ? null : Number(line.rate),
                    amount: Number(line.amount)
                }))
            };
            const merged = { ...fallback, ...input };
            const parsed = CreatePurchaseOrderSchema.safeParse(merged);
            const hasCompleteLines = Array.isArray(merged.items) && merged.items.length > 0 &&
                merged.items.every((line: any) => typeof line.qty === "number" && line.qty > 0);
            if (!parsed.success || !hasCompleteLines) {
                if (input.status === PurchaseOrderStatus.open) throw new BadRequestException("Complete the purchase order before opening it");
                const resolved = input.orderDate !== undefined || input.orderDateBs !== undefined
                    ? resolveAdDate(input.orderDate, input.orderDateBs)
                    : null;
                return this.prisma.$transaction(async (tx) => {
                    await this.lockOrder(tx, user.companyId, id);
                    const existing = await tx.purchaseOrder.findUniqueOrThrow({ where: { id } });
                    if (existing.status !== PurchaseOrderStatus.draft) throw new BadRequestException("Only draft purchase orders can be edited");
                    return tx.purchaseOrder.update({
                        where: { id },
                        data: {
                            draftData: JSON.parse(JSON.stringify(merged)),
                            ...(resolved ? { date: resolved.date, dateBs: resolved.bs || null } : {})
                        }
                    });
                });
            }
            input = parsed.data;
        }
        const data = await this.prepareOrder(user, input);
        return this.prisma.$transaction(async (tx) => {
            await this.lockOrder(tx, user.companyId, id);
            const existing = await tx.purchaseOrder.findUniqueOrThrow({
                where: { id },
                include: { items: true, invoice: { select: { id: true } } }
            });
            if (existing.invoice) throw new BadRequestException("Invoiced orders cannot be edited");
            if (existing.status === PurchaseOrderStatus.cancelled) {
                throw new BadRequestException("Cancelled purchase orders cannot be edited");
            }
            if (existing.status === PurchaseOrderStatus.received || existing.items.some((line) => line.receivedQty.gt(0))) {
                throw new BadRequestException("Purchase orders with received goods cannot be edited");
            }

            await tx.purchaseOrderSundry.deleteMany({ where: { orderId: id } });
            await tx.purchaseOrderItem.deleteMany({ where: { orderId: id } });
            return tx.purchaseOrder.update({
                where: { id },
                data: { ...data, draftData: JSON.parse(JSON.stringify(input)), status: existing.status === PurchaseOrderStatus.draft ? input.status : undefined },
                include: { items: true, sundries: true, party: { select: { id: true, name: true } } }
            });
        });
    }

    async deleteDraft(user: AuthUser, id: string) {
        return this.prisma.$transaction(async (tx) => {
            const order = await tx.purchaseOrder.findFirst({ where: { id, companyId: user.companyId }, select: { status: true, invoice: { select: { id: true } } } });
            if (!order) throw new NotFoundException("Purchase order not found");
            if (order.status !== PurchaseOrderStatus.draft || order.invoice) throw new BadRequestException("Only unlinked draft purchase orders can be deleted");
            await tx.purchaseOrderItem.deleteMany({ where: { orderId: id } });
            await tx.purchaseOrderSundry.deleteMany({ where: { orderId: id } });
            return tx.purchaseOrder.delete({ where: { id } });
        });
    }

    async list(user: AuthUser, filters: any) {
        const where: Prisma.PurchaseOrderWhereInput = { companyId: user.companyId };
        if (filters.status) where.status = filters.status;
        if (filters.from || filters.to) {
            where.date = {};
            if (filters.from) (where.date as Prisma.DateTimeFilter).gte = filters.from;
            if (filters.to) (where.date as Prisma.DateTimeFilter).lte = filters.to;
        }

        if (filters.q) {
            where.OR = [
                { orderNo: { contains: filters.q, mode: "insensitive" } },
                { vendorRef: { contains: filters.q, mode: "insensitive" } },
                { memo: { contains: filters.q, mode: "insensitive" } },
                { party: { name: { contains: filters.q, mode: "insensitive" } } }
            ];
        }

        const [total, data] = await this.prisma.$transaction([
            this.prisma.purchaseOrder.count({ where }),
            this.prisma.purchaseOrder.findMany({
                where,
                include: {
                    party: { select: { id: true, name: true, panNumber: true, vatNumber: true } },
                    invoice: { select: { id: true, status: true, voucherNumber: true, vendorInvoiceNo: true } },
                    items: { include: { item: { select: { name: true } } } }
                },
                orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }],
                skip: filters.skip || 0,
                take: filters.take || 50
            })
        ]);

        const normalizedData = data.map((order) => ({
            ...order,
            orderDate: order.date,
            orderDateBs: order.dateBs,
            dueDate: order.dueDate ?? undefined,
            dueDateBs: order.dueDateBs ?? undefined,
            partyName: order.party?.name ?? null,
            items: order.items.map((line) => ({
                ...line,
                itemName: line.item?.name ?? null
            }))
        }));

        return {
            data: normalizedData,
            meta: {
                total,
                page: Math.floor((filters.skip || 0) / (filters.take || 50)) + 1,
                lastPage: Math.ceil(total / (filters.take || 50))
            }
        };
    }

    async getById(user: AuthUser, id: string) {
        const order = await this.prisma.purchaseOrder.findFirst({
            where: { id, companyId: user.companyId },
            include: {
                items: { include: { item: { select: { id: true, name: true, unit: true, hsCode: true, origin: true, productType: true, size: true, model: true, brand: true } } }, orderBy: { createdAt: "asc" } },
                sundries: true,
                invoice: { select: { id: true, status: true, voucherNumber: true, vendorInvoiceNo: true } },
                party: true,
                company: { select: { name: true, address: true, panNumber: true, vatNumber: true } }
            }
        });
        if (!order) throw new NotFoundException("Purchase order not found");
        return order;
    }

    async cancel(user: AuthUser, id: string) {
        return this.prisma.$transaction(async (tx) => {
            await this.lockOrder(tx, user.companyId, id);
            return tx.purchaseOrder.update({ where: { id }, data: { status: PurchaseOrderStatus.cancelled } });
        });
    }

    async convertToPurchase(user: AuthUser, id: string) {
        return this.prisma.$transaction(async (tx) => {
            await this.lockOrder(tx, user.companyId, id);
            const order = await tx.purchaseOrder.findUniqueOrThrow({
                where: { id },
                include: {
                    invoice: true,
                    items: { include: { item: true } },
                    sundries: true
                }
            });
            if (order.invoice) return order.invoice;
            if (order.status === PurchaseOrderStatus.cancelled) {
                throw new BadRequestException("Cancelled orders cannot be converted");
            }
            if (!order.partyId || order.items.length === 0 || order.subtotal === null) {
                throw new BadRequestException("Complete the purchase order before converting it");
            }

            const [settings, sundries, inputVat] = await Promise.all([
                tx.inventorySettings.findUnique({ where: { companyId: user.companyId } }),
                tx.billSundry.findMany({
                    where: { companyId: user.companyId },
                    select: { id: true, name: true, accountId: true, isActive: true }
                }),
                tx.chartOfAccount.findFirst({
                    where: { companyId: user.companyId, code: "1110", isActive: true, isPostable: true },
                    select: { id: true }
                })
            ]);
            const itemLines = order.items.map(line => {
                const accountId = line.item?.expenseAccountId;
                if (!accountId) {
                    throw new BadRequestException("Set a purchase account for " + (line.item?.name ?? line.description ?? "each item"));
                }
                return {
                    accountId,
                    itemId: line.itemId ?? undefined,
                    description: line.description ?? line.item?.name,
                    qty: line.qty.toNumber(),
                    debit: (line.rate ? line.qty.mul(line.rate).toDecimalPlaces(2) : line.amount).toNumber(),
                    taxCodeId: line.taxCodeId ?? undefined,
                    taxAmount: line.taxAmount.toNumber(),
                    warehouseId: line.warehouseId ?? settings?.defaultWarehouseId ?? undefined,
                    binId: line.binId,
                    batchNo: line.batchNo ?? undefined,
                    lotNo: line.lotNo ?? undefined,
                    expiryDate: line.expiryDate ?? undefined,
                    expiryDateBs: line.expiryDateBs ?? undefined,
                    serialNumbers: line.serialNumbers
                };
            });
            const sundryLines = order.sundries.filter(line => !line.amount.isZero()).map(line => {
                const definition = sundries.find(sundry => line.billSundryId
                    ? sundry.id === line.billSundryId
                    : sundry.isActive && sundry.name.toLowerCase() === line.name.toLowerCase());
                // The default VAT bill sundry is shared with sales. Purchases use input VAT.
                const accountId = line.accountId ??
                    (line.name.trim().toLowerCase() === "vat" && line.type === "add" ? inputVat?.id : undefined) ??
                    definition?.accountId;
                if (!accountId) throw new BadRequestException("Set an account for bill sundry " + line.name);
                const amount = line.amount.toNumber() * (line.type === "less" ? -1 : 1);
                return { accountId, description: line.name, debit: Math.max(amount, 0), credit: Math.max(-amount, 0) };
            });
            const payable = order.items.reduce((total, line) => total.add(line.amount).add(line.taxAmount), new Prisma.Decimal(0));
            const total = sundryLines.reduce((sum, line) => sum.add(line.debit).sub(line.credit), payable);
            const invoiceDate = new Date();
            const convertibleDueDate = order.dueDate && order.dueDate >= invoiceDate ? order.dueDate : undefined;
            const invoice = await this.vouchersService.createDraft(user, {
                voucherType: VoucherType.purchase,
                voucherDate: invoiceDate,
                dueDate: convertibleDueDate,
                dueDateBs: convertibleDueDate ? order.dueDateBs ?? undefined : undefined,
                partyId: order.partyId,
                referenceNo: order.orderNo ?? undefined,
                purchaseTypeId: order.purchaseTypeId ?? undefined,
                paymentMethodId: order.paymentMethodId ?? undefined,
                memo: order.memo ?? undefined,
                additionalNote: order.additionalNote ?? undefined,
                termsText: order.terms ?? undefined,
                lines: [...itemLines, ...sundryLines, { partyId: order.partyId, credit: total.toNumber() }]
            }, undefined, { tx, purchaseOrderId: id });
            if (order.status === PurchaseOrderStatus.draft) {
                await tx.purchaseOrder.update({ where: { id }, data: { status: PurchaseOrderStatus.open } });
            }
            return invoice;
        });
    }
}
