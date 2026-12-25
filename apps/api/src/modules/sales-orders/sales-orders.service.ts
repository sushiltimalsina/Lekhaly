import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, SalesOrderStatus } from "@prisma/client";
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

import { InvoicesService } from "../invoices/invoices.service";
import { CreateSalesOrderSchema, type SalesOrderInput } from "./dto/sales-order.schemas";
import { isCompanyVatRegistered, isVat13TaxCode, isVat13TradeType } from "../../common/transactions/transaction-validation";

@Injectable()
export class SalesOrdersService {
    constructor(
        private prisma: PrismaService,
        private invoicesService: InvoicesService
    ) { }

    private async validateItems(
        companyId: string,
        items: Array<{ itemId?: string; taxCodeId?: string }>
    ) {
        if (items.some((item) => !item.itemId)) throw new BadRequestException("Every sales order line requires an item or service");
        const itemIds = Array.from(new Set(items.map((i) => i.itemId).filter(Boolean))) as string[];
        const taxCodeIds = Array.from(new Set(items.map((i) => i.taxCodeId).filter(Boolean))) as string[];

        if (!itemIds.length) throw new BadRequestException("Every sales order line requires an item or service");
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

    private async tryReserveOrderItems(tx: Prisma.TransactionClient, companyId: string, order: any) {
        const db = tx as any;
        if (!db.stockReservation) return;

        for (const line of order.items ?? []) {
            if (!line.itemId) continue;
            const item = await tx.item.findFirst({
                where: { id: line.itemId, companyId },
                select: { id: true, type: true, trackInventory: true }
            });
            if (!item || item.type === "services" || item.trackInventory === false) continue;

            const requiredQty = new Prisma.Decimal(line.qty ?? 0).sub(new Prisma.Decimal(line.fulfilledQty ?? 0));
            if (requiredQty.lte(0)) continue;

            const [stock, reservations] = await Promise.all([
                tx.stockLedger.aggregate({
                    where: { companyId, itemId: line.itemId },
                    _sum: { qtyIn: true, qtyOut: true }
                }),
                db.stockReservation.findMany({
                    where: { companyId, itemId: line.itemId, status: { in: ["active", "partial"] } },
                    select: { reservedQty: true, releasedQty: true, fulfilledQty: true }
                }).catch(() => [])
            ]);

            const onHand = new Prisma.Decimal(stock._sum.qtyIn ?? 0).sub(new Prisma.Decimal(stock._sum.qtyOut ?? 0));
            const alreadyReserved = reservations.reduce(
                (sum: Prisma.Decimal, row: any) => sum.add(row.reservedQty).sub(row.releasedQty).sub(row.fulfilledQty),
                new Prisma.Decimal(0)
            );
            const available = onHand.sub(alreadyReserved);
            const reservedQty = Prisma.Decimal.min(requiredQty, available.gt(0) ? available : new Prisma.Decimal(0));

            await db.stockReservation.create({
                data: {
                    companyId,
                    salesOrderId: order.id,
                    salesOrderItemId: line.id,
                    itemId: line.itemId,
                    qty: requiredQty,
                    reservedQty,
                    fulfilledQty: new Prisma.Decimal(line.fulfilledQty ?? 0),
                    status: reservedQty.gte(requiredQty) ? "active" : "partial"
                }
            }).catch(() => null);
        }
    }

    private async releaseOrderReservations(tx: Prisma.TransactionClient, companyId: string, salesOrderId: string) {
        const db = tx as any;
        if (!db.stockReservation) return;
        const reservations = await db.stockReservation.findMany({
            where: { companyId, salesOrderId, status: { in: ["active", "partial"] } }
        }).catch(() => []);
        for (const reservation of reservations) {
            const openQty = reservation.reservedQty.sub(reservation.releasedQty).sub(reservation.fulfilledQty);
            await db.stockReservation.update({
                where: { id: reservation.id },
                data: {
                    releasedQty: reservation.releasedQty.add(openQty.gt(0) ? openQty : new Prisma.Decimal(0)),
                    status: "released"
                }
            }).catch(() => null);
        }
    }

    private async prepareOrder(user: AuthUser, input: SalesOrderInput) {
        const catalog = await this.validateItems(user.companyId, input.items);

        const companyId = user.companyId;
        const warehouseIds = [...new Set(input.items.flatMap(item => item.warehouseId ? [item.warehouseId] : []))];
        const binIds = [...new Set(input.items.flatMap(item => item.binId ? [item.binId] : []))];
        const [party, paymentMethod, saleType, warehouses, bins, taxCodes] = await Promise.all([
            this.prisma.party.findFirst({ where: { id: input.partyId, companyId } }),
            input.paymentMethodId ? this.prisma.paymentMethod.findFirst({ where: { id: input.paymentMethodId, companyId } }) : null,
            input.saleTypeId ? this.prisma.tradeType.findFirst({ where: { id: input.saleTypeId, companyId, appliesTo: { in: ["both", "sales"] } } }) : null,
            warehouseIds.length ? this.prisma.warehouse.findMany({ where: { id: { in: warehouseIds }, companyId }, select: { id: true } }) : [],
            binIds.length ? this.prisma.warehouseBin.findMany({ where: { id: { in: binIds }, companyId }, select: { id: true, warehouseId: true } }) : [],
            this.prisma.taxCode.findMany({ where: { companyId } })
        ]);
        if (!party || !["customer", "both"].includes(party.type)) throw new BadRequestException("Customer not found");
        if (input.paymentMethodId && !paymentMethod) throw new BadRequestException("Invalid payment method");
        if (input.saleTypeId && !saleType) throw new BadRequestException("Invalid sales type");
        const companyTax = await this.prisma.company.findUnique({ where: { id: companyId }, select: { taxRegistrationStatus: true } });
        const vatCompany = isCompanyVatRegistered(companyTax?.taxRegistrationStatus);
        if (!vatCompany && saleType && isVat13TradeType(saleType.name)) throw new BadRequestException("VAT 13% trade type is available only to a VAT-registered company.");
        if (warehouses.length !== warehouseIds.length) throw new BadRequestException("Invalid warehouse");
        const warehouseByBin = new Map(bins.map(bin => [bin.id, bin.warehouseId]));
        if (input.items.some(item => item.binId && (!item.warehouseId || warehouseByBin.get(item.binId) !== item.warehouseId))) {
            throw new BadRequestException("Select a bin in the item's warehouse");
        }

        const resolvedDate = resolveAdDate(input.orderDate, input.orderDateBs);
        const resolvedDueDate = input.dueDate || input.dueDateBs
            ? resolveAdDate(input.dueDate ?? undefined, input.dueDateBs ?? undefined)
            : { date: null, bs: null };
        if (resolvedDueDate.date && resolvedDueDate.date < resolvedDate.date) throw new BadRequestException("Sales order due date cannot be before the order date");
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
            saleTypeId: input.saleTypeId,
            date: resolvedDate.date,
            dateBs: resolvedDate.bs || input.orderDateBs,
            dueDate: resolvedDueDate.date,
            dueDateBs: resolvedDueDate.bs || input.dueDateBs || null,
            expectedDelivery: resolvedDelivery.date,
            expectedDeliveryBs: resolvedDelivery.bs || input.expectedDeliveryBs || null,
            customerPoRef: input.customerPoRef ?? null,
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

    private async lockOrder(tx: Prisma.TransactionClient, companyId: string, id: string) {
        const rows = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM "SalesOrder" WHERE id = ${id} AND "companyId" = ${companyId} FOR UPDATE
        `;
        if (!rows.length) throw new NotFoundException("Sales order not found");
    }

    async create(user: AuthUser, input: SalesOrderInput, idempotencyKey?: string) {
        const key = requireIdempotencyKey(idempotencyKey);
        const action = "sales-order.create";
        const requestHash = idempotencyRequestHash(input);
        const prior = await findIdempotentResponse(this.prisma, user, action, key, requestHash);
        if (prior) return prior;

        const completeInput = CreateSalesOrderSchema.safeParse(input);
        const hasCompleteLines = Array.isArray(input.items) && input.items.length > 0 &&
            input.items.every((line) => typeof line.qty === "number" && line.qty > 0);
        if (!completeInput.success || !hasCompleteLines) {
            if (input.status === SalesOrderStatus.open) throw new BadRequestException("Complete the sales order before opening it");
            const resolved = resolveAdDate(input.orderDate, input.orderDateBs);
            return this.prisma.$transaction(async (tx) => {
                await lockIdempotencyKey(tx, user.companyId, action, key);
                const repeated = await findIdempotentResponse(tx, user, action, key, requestHash);
                if (repeated) return repeated;
                const order = await tx.salesOrder.create({
                    data: {
                        companyId: user.companyId,
                        date: resolved.date,
                        dateBs: resolved.bs || null,
                        subtotal: null,
                        vatAmount: null,
                        total: null,
                        status: SalesOrderStatus.draft,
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
                data: { nextOrderNumber: { increment: 1 } }
            });
            const suffix = normalizeFiscalYearSuffix(session.orderSuffix, session.startDate, session.endDate);
            const orderNo = formatDocumentNumber(session.orderPrefix || "SO", session.nextOrderNumber - 1, suffix);

            const order = await tx.salesOrder.create({
                data: {
                    companyId: user.companyId,
                    ...data,
                    orderNo,
                    status: input.status ?? SalesOrderStatus.open,
                    draftData: JSON.parse(JSON.stringify(input))
                },
                include: { items: true, sundries: true }
            });
            if (order.status === SalesOrderStatus.open) await this.tryReserveOrderItems(tx, user.companyId, order);
            await storeIdempotentResponse(tx, user, action, key, requestHash, order);
            return order;
        });
    }

    async update(user: AuthUser, id: string, input: SalesOrderInput) {
        const savedDraft = await this.prisma.salesOrder.findFirst({
            where: { id, companyId: user.companyId },
            include: { items: true, sundries: true }
        });
        if (savedDraft) {
            const fallback = savedDraft.draftData as Record<string, any> | null ?? {
                partyId: savedDraft.partyId ?? undefined,
                status: savedDraft.status,
                paymentMethodId: savedDraft.paymentMethodId,
                saleTypeId: savedDraft.saleTypeId,
                orderDate: savedDraft.date,
                orderDateBs: savedDraft.dateBs ?? undefined,
                dueDate: savedDraft.dueDate ?? undefined,
                dueDateBs: savedDraft.dueDateBs ?? undefined,
                expectedDelivery: savedDraft.expectedDelivery ?? undefined,
                expectedDeliveryBs: savedDraft.expectedDeliveryBs ?? undefined,
                customerPoRef: savedDraft.customerPoRef ?? undefined,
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
            const parsed = CreateSalesOrderSchema.safeParse(merged);
            const hasCompleteLines = Array.isArray(merged.items) && merged.items.length > 0 &&
                merged.items.every((line: any) => typeof line.qty === "number" && line.qty > 0);
            if (!parsed.success || !hasCompleteLines) {
                if (input.status === SalesOrderStatus.open) throw new BadRequestException("Complete the sales order before opening it");
                const resolved = input.orderDate !== undefined || input.orderDateBs !== undefined
                    ? resolveAdDate(input.orderDate, input.orderDateBs)
                    : null;
                return this.prisma.$transaction(async (tx) => {
                    await this.lockOrder(tx, user.companyId, id);
                    const existing = await tx.salesOrder.findUniqueOrThrow({ where: { id } });
                    if (existing.status !== SalesOrderStatus.draft) throw new BadRequestException("Only draft sales orders can be edited");
                    return tx.salesOrder.update({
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
            const existing = await tx.salesOrder.findUniqueOrThrow({
                where: { id },
                include: { items: true, invoice: { select: { id: true } } }
            });
            if (existing.invoice || existing.status === "cancelled" || existing.status === "fulfilled" ||
                existing.items.some(line => line.fulfilledQty.gt(0))) {
                throw new BadRequestException("Invoiced, cancelled, or fulfilled orders cannot be edited");
            }
            await this.releaseOrderReservations(tx, user.companyId, id);
            await tx.salesOrderItem.deleteMany({ where: { orderId: id } });
            await tx.salesOrderSundry.deleteMany({ where: { orderId: id } });
            const order = await tx.salesOrder.update({
                where: { id },
                data: { ...data, draftData: JSON.parse(JSON.stringify(input)), status: existing.status === SalesOrderStatus.draft ? input.status : undefined },
                include: { items: true, sundries: true }
            });
            if (order.status === SalesOrderStatus.open) await this.tryReserveOrderItems(tx, user.companyId, order);
            return order;
        });
    }

    async deleteDraft(user: AuthUser, id: string) {
        return this.prisma.$transaction(async (tx) => {
            const order = await tx.salesOrder.findFirst({ where: { id, companyId: user.companyId }, select: { status: true, invoice: { select: { id: true } } } });
            if (!order) throw new NotFoundException("Sales order not found");
            if (order.status !== SalesOrderStatus.draft || order.invoice) throw new BadRequestException("Only unlinked draft sales orders can be deleted");
            await tx.salesOrderItem.deleteMany({ where: { orderId: id } });
            await tx.salesOrderSundry.deleteMany({ where: { orderId: id } });
            return tx.salesOrder.delete({ where: { id } });
        });
    }

    async list(user: AuthUser, filters: any) {
        const where: Prisma.SalesOrderWhereInput = { companyId: user.companyId };
        if (filters.status) where.status = filters.status;
        if (filters.from || filters.to) {
            where.date = {};
            if (filters.from) (where.date as Prisma.DateTimeFilter).gte = filters.from;
            if (filters.to) (where.date as Prisma.DateTimeFilter).lte = filters.to;
        }

        if (filters.q) {
            where.OR = [
                { orderNo: { contains: filters.q, mode: "insensitive" } },
                { customerPoRef: { contains: filters.q, mode: "insensitive" } },
                { memo: { contains: filters.q, mode: "insensitive" } },
                { party: { name: { contains: filters.q, mode: "insensitive" } } }
            ];
        }

        return this.prisma.salesOrder.findMany({
            where,
            include: {
                party: { select: { id: true, name: true, panNumber: true, vatNumber: true } },
                invoice: { select: { id: true, status: true, invoiceNo: true } },
                items: { include: { item: { select: { id: true, name: true } } } }
            },
            orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }],
            skip: filters.skip || 0,
            take: filters.take || 50
        });
    }

    async getById(user: AuthUser, id: string) {
        const order = await this.prisma.salesOrder.findFirst({
            where: { id, companyId: user.companyId },
            include: {
                items: {
                    orderBy: { createdAt: "asc" },
                    include: { item: { select: { id: true, name: true, unit: true, hsCode: true, origin: true, productType: true, size: true, model: true, brand: true } } }
                },
                sundries: true,
                invoice: { select: { id: true, status: true, invoiceNo: true } },
                party: true,
                company: { select: { name: true, address: true, panNumber: true, vatNumber: true } }
            }
        });
        if (!order) throw new NotFoundException("Sales order not found");
        return order;
    }

    async cancel(user: AuthUser, id: string) {
        return this.prisma.$transaction(async (tx) => {
            await this.lockOrder(tx, user.companyId, id);
            const cancelled = await tx.salesOrder.update({
                where: { id },
                data: { status: SalesOrderStatus.cancelled }
            });
            await this.releaseOrderReservations(tx, user.companyId, id);
            return cancelled;
        });
    }

    async convertToInvoice(user: AuthUser, id: string) {
        return this.prisma.$transaction(async (tx) => {
            await this.lockOrder(tx, user.companyId, id);
            const order = await tx.salesOrder.findUniqueOrThrow({
                where: { id },
                include: { items: true, sundries: true, invoice: true }
            });
            if (order.invoice) return order.invoice;
            if (order.status === SalesOrderStatus.cancelled) {
                throw new BadRequestException("Cancelled orders cannot be converted");
            }
            if (!order.partyId || order.items.length === 0 || order.subtotal === null) {
                throw new BadRequestException("Complete the sales order before converting it");
            }
            const invoiceDate = new Date();
            const convertibleDueDate = order.dueDate && order.dueDate >= invoiceDate ? order.dueDate : undefined;

            const sundries = await tx.billSundry.findMany({
                where: { companyId: user.companyId, isActive: true },
                select: { id: true, name: true }
            });

            const invoice = await this.invoicesService.createDraft(user, {
                type: "sales",
                partyId: order.partyId,
                date: invoiceDate,
                dueDate: convertibleDueDate,
                dueDateBs: convertibleDueDate ? order.dueDateBs ?? undefined : undefined,
                referenceNo: order.orderNo ?? undefined,
                memo: order.memo ?? undefined,
                additionalNote: order.additionalNote ?? undefined,
                termsText: order.terms ?? undefined,
                paymentMethodId: order.paymentMethodId ?? undefined,
                saleTypeId: order.saleTypeId ?? undefined,
                items: order.items.map(item => ({
                    itemId: item.itemId ?? undefined,
                    description: item.description ?? undefined,
                    qty: item.qty.toNumber(),
                    rate: item.rate.toNumber(),
                    taxCodeIds: item.taxCodeId ? [item.taxCodeId] : [],
                    warehouseId: item.warehouseId,
                    binId: item.binId,
                    batchNo: item.batchNo,
                    lotNo: item.lotNo,
                    expiryDate: item.expiryDate,
                    expiryDateBs: item.expiryDateBs,
                    serialNumbers: item.serialNumbers
                })),
                sundries: order.sundries.map(sundry => ({
                    billSundryId: sundry.billSundryId ?? sundries.find(s => s.name.toLowerCase() === sundry.name.toLowerCase())?.id,
                    name: sundry.name,
                    type: sundry.type === "less" ? "less" : "add",
                    rate: sundry.rate?.toNumber() ?? null,
                    amount: sundry.amount.toNumber()
                }))
            }, undefined, undefined, { tx, salesOrderId: id });
            if (order.status === SalesOrderStatus.draft) {
                await tx.salesOrder.update({ where: { id }, data: { status: SalesOrderStatus.open } });
                await this.tryReserveOrderItems(tx, user.companyId, order);
            }
            return invoice;
        });
    }
}
