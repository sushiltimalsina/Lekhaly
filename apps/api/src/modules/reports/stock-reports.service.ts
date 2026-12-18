import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { StockExpiryQuery, StockHealthQuery, StockHealthReport, StockReport, StockReportQuery } from "./dto/operations-report.schemas";
import {
  accountingDateLabel, dateLabel, localDateLabel, parseAccountingDate, postedVoucherWhere, reportDateWhere, reportingMetadata, resolveReportingPeriod
} from "./reporting-period";

const zero = new Prisma.Decimal(0);
const quantities = { qtyIn: true, qtyOut: true } as const;
const key = (itemId: string, warehouseId: string | null) => JSON.stringify([itemId, warehouseId]);
const movementSources = ["invoice", "voucher", "adjustment", "transfer", "goods_receipt", "dispatch", "reversal"];
const dayMilliseconds = 86_400_000;

@Injectable()
export class StockReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async expiry(companyId: string, query: StockExpiryQuery) {
    return this.prisma.$transaction(async (db) => {
      const company = await db.company.findUnique({
        where: { id: companyId }, select: { name: true, timezone: true }
      });
      if (!company) throw new NotFoundException("Company not found");
      const today = localDateLabel(new Date(), company.timezone);
      const todayTime = Date.parse(today);
      const end = new Date(todayTime + (query.daysAhead + 1) * dayMilliseconds);
      const [items, warehouses] = await Promise.all([
        db.item.findMany({
          where: { companyId, id: query.itemId, isActive: true, type: "goods", trackInventory: true },
          select: { id: true, name: true, sku: true, baseUnit: true, unit: true }
        }),
        db.warehouse.findMany({ where: { companyId, id: query.warehouseId }, select: { id: true, name: true } })
      ]);
      if (query.itemId && !items.length) throw new NotFoundException("Active tracked item not found");
      if (query.warehouseId && !warehouses.length) throw new NotFoundException("Warehouse not found");
      const itemById = new Map(items.map((item) => [item.id, item]));
      const warehouseById = new Map(warehouses.map((warehouse) => [warehouse.id, warehouse]));
      const where: Prisma.InventoryLayerWhereInput = {
        companyId, itemId: { in: [...itemById.keys()] }, remainingQty: { gt: 0 },
        expiryDate: { gte: query.includeExpired ? undefined : new Date(todayTime), lt: end },
        OR: [
          ...(query.warehouseId ? [] : [{ warehouseId: null }]),
          { warehouseId: { in: [...warehouseById.keys()] } }
        ]
      };
      const [layers, total] = await Promise.all([
        db.inventoryLayer.findMany({
          where, orderBy: [{ expiryDate: "asc" }, { id: "asc" }],
          skip: (query.page - 1) * query.pageSize, take: query.pageSize,
          select: { id: true, itemId: true, warehouseId: true, binId: true, batchNo: true, lotNo: true,
            expiryDate: true, expiryDateBs: true, remainingQty: true, sourceLedgerId: true }
        }),
        db.inventoryLayer.count({ where })
      ]);
      return {
        metadata: { companyId, companyName: company.name, timezone: company.timezone },
        asOf: today, through: dateLabel(new Date(end.getTime() - dayMilliseconds)),
        rows: layers.map(({ itemId, warehouseId, expiryDate, ...layer }) => {
          const date = dateLabel(expiryDate!);
          const daysUntilExpiry = (Date.parse(date) - todayTime) / dayMilliseconds;
          return {
            ...layer, item: itemById.get(itemId) ?? null, warehouse: warehouseId ? warehouseById.get(warehouseId) ?? null : null,
            expiryDate: date, daysUntilExpiry, status: daysUntilExpiry < 0 ? "expired" : daysUntilExpiry === 0 ? "expires-today" : "near-expiry"
          };
        }),
        pagination: { page: query.page, pageSize: query.pageSize, total }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15_000 });
  }

  async health(companyId: string, report: StockHealthReport, query: StockHealthQuery) {
    if (report === "overstock" && (!query.itemId || query.maximumQuantity === undefined)) {
      throw new BadRequestException("Overstock requires an item and a maximum quantity in its stock unit");
    }
    return this.prisma.$transaction(async (db) => {
      const company = await db.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
      if (!company) throw new NotFoundException("Company not found");
      const asOf = parseAccountingDate(query.asOf, query.asOfBs) ?? localDateLabel(new Date(), company.timezone);
      const period = await resolveReportingPeriod(db, companyId, { to: asOf });
      if (query.warehouseId && !await db.warehouse.findFirst({
        where: { companyId, id: query.warehouseId }, select: { id: true }
      })) throw new NotFoundException("Warehouse not found");
      const items = await db.item.findMany({
        where: { companyId, id: query.itemId, isActive: true, type: "goods", trackInventory: true },
        select: { id: true, name: true, sku: true, baseUnit: true, unit: true, reorderLevel: true, safetyStock: true, minStockLevel: true },
        orderBy: [{ name: "asc" }, { id: "asc" }]
      });
      if (query.itemId && !items.length) throw new NotFoundException("Active tracked item not found");
      const scope: Prisma.StockLedgerWhereInput = {
        companyId, itemId: query.itemId, warehouseId: query.warehouseId,
        item: { companyId, isActive: true, trackInventory: true, type: "goods" },
        AND: [
          reportDateWhere("date", period),
          { OR: [{ voucherId: null }, { voucher: postedVoucherWhere(companyId) }] },
          { OR: [{ warehouseId: null }, { warehouse: { companyId } }] }
        ]
      };
      const velocity = report === "slow-moving" || report === "dead-stock";
      const [balances, customerIssues, unidentifiedIssues] = await Promise.all([
        db.stockLedger.groupBy({ by: ["itemId"], where: scope, _sum: quantities, _min: { date: true } }),
        velocity ? db.stockLedger.groupBy({
          by: ["itemId"], where: { ...scope, qtyOut: { gt: 0 }, OR: [
            { sourceDocumentType: "dispatch" },
            { sourceDocumentType: { in: ["invoice", "voucher"] }, voucher: { companyId, voucherType: "sales_invoice" } }
          ] }, _max: { date: true }
        }) : [],
        velocity ? db.stockLedger.groupBy({
          by: ["itemId"], where: { ...scope, qtyOut: { gt: 0 }, OR: [
            { sourceDocumentType: null }, { sourceDocumentType: { notIn: movementSources } },
            { sourceDocumentType: { in: ["invoice", "voucher"] }, voucherId: null }
          ] }, _max: { date: true }
        }) : []
      ]);
      const balanceByItem = new Map(balances.map((value) => [value.itemId, value]));
      const issueByItem = new Map(customerIssues.map((value) => [value.itemId, value._max.date]));
      const unknownByItem = new Map(unidentifiedIssues.map((value) => [value.itemId, value._max.date]));
      const day = (date?: Date | null) => date ? accountingDateLabel(date, period.timezone) : null;
      const asOfTime = Date.parse(asOf);
      const age = (date: string) => (asOfTime - Date.parse(date)) / dayMilliseconds;
      const maximum = query.maximumQuantity === undefined ? null : new Prisma.Decimal(query.maximumQuantity);
      const rows = [];
      let unclassifiableItems = 0;
      for (const item of items) {
        const balance = balanceByItem.get(item.id);
        const onHand = (balance?._sum.qtyIn ?? zero).sub(balance?._sum.qtyOut ?? zero);
        const { reorderLevel, safetyStock, minStockLevel, ...identity } = item;
        if (report === "low-stock") {
          const threshold = Prisma.Decimal.max(reorderLevel, safetyStock, minStockLevel ?? zero);
          if (threshold.gt(0) && onHand.lte(threshold)) rows.push({ item: identity, onHand, threshold });
          continue;
        }
        if (report === "overstock" && maximum) {
          if (onHand.gt(maximum)) rows.push({ item: identity, onHand, threshold: maximum, excess: onHand.sub(maximum) });
          continue;
        }
        if (onHand.lte(0)) continue;
        const oldestEvidence = day(balance?._min.date);
        const lastIssueDate = day(issueByItem.get(item.id));
        const unidentifiedIssueDate = day(unknownByItem.get(item.id));
        const activityDate = lastIssueDate ?? oldestEvidence;
        if (!activityDate) continue;
        const inactivityDays = age(activityDate);
        const cutoff = report === "dead-stock" ? query.deadDays : query.slowDays;
        if (inactivityDays < cutoff) continue;
        if (unidentifiedIssueDate && age(unidentifiedIssueDate) < (report === "dead-stock" ? query.deadDays : inactivityDays)) {
          unclassifiableItems++;
          continue;
        }
        if (report === "slow-moving" && inactivityDays >= query.deadDays) continue;
        rows.push({ item: identity, onHand, lastIssueDate, firstMovementDate: oldestEvidence, inactivityDays });
      }
      const offset = (query.page - 1) * query.pageSize;
      return {
        metadata: reportingMetadata(period), report, asOf, warehouseId: query.warehouseId ?? null,
        slowDays: query.slowDays, deadDays: query.deadDays, unclassifiableItems,
        rows: rows.slice(offset, offset + query.pageSize),
        pagination: { page: query.page, pageSize: query.pageSize, total: rows.length }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15_000 });
  }

  async run(companyId: string, report: StockReport, query: StockReportQuery) {
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      if (query.itemId && !await db.item.findFirst({ where: { companyId, id: query.itemId }, select: { id: true } })) {
        throw new NotFoundException("Item not found");
      }
      if (query.warehouseId && !await db.warehouse.findFirst({
        where: { companyId, id: query.warehouseId }, select: { id: true }
      })) throw new NotFoundException("Warehouse not found");

      const scope: Prisma.StockLedgerWhereInput = {
        companyId, itemId: query.itemId, warehouseId: query.warehouseId,
        item: query.q?.trim() ? {
          companyId,
          OR: [
            { name: { contains: query.q.trim(), mode: "insensitive" } },
            { sku: { contains: query.q.trim(), mode: "insensitive" } }
          ]
        } : { companyId },
        AND: [
          { OR: [{ voucherId: null }, { voucher: postedVoucherWhere(companyId) }] },
          { OR: [{ warehouseId: null }, { warehouse: { companyId } }] }
        ]
      };
      const sourceType = report === "adjustments" ? "adjustment" : report === "transfers" ? "transfer" : undefined;
      const where = { ...scope, ...reportDateWhere("date", period), sourceDocumentType: sourceType };
      const page = { skip: (query.page - 1) * query.pageSize, take: query.pageSize };
      if (report !== "warehouse" && report !== "summary") {
        const [total, data, totals] = await Promise.all([
          db.stockLedger.count({ where }),
          db.stockLedger.findMany({
            where, ...page, orderBy: [{ date: "asc" }, { id: "asc" }],
            select: {
              id: true, voucherId: true, date: true, dateBs: true, qtyIn: true, qtyOut: true,
              rate: true, amount: true, batchNo: true, lotNo: true, expiryDate: true,
              sourceDocumentType: true, sourceDocumentId: true, sourceDocumentLineId: true,
              item: { select: { id: true, name: true, sku: true, baseUnit: true, unit: true } },
              warehouse: { select: { id: true, name: true } }, binId: true
            }
          }),
          query.itemId ? db.stockLedger.aggregate({ where, _sum: quantities }) : null
        ]);
        return {
          metadata: reportingMetadata(period), report,
          rows: data.map((row) => ({ ...row, accountingDate: accountingDateLabel(row.date, period.timezone) })),
          totals: totals ? { qtyIn: totals._sum.qtyIn ?? zero, qtyOut: totals._sum.qtyOut ?? zero } : null,
          pagination: { page: query.page, pageSize: query.pageSize, total }
        };
      }

      const separateWarehouse = report === "warehouse";
      const by: ("itemId" | "warehouseId")[] = separateWarehouse ? ["itemId", "warehouseId"] : ["itemId"];
      const [opening, movement] = await Promise.all([
        period.start ? db.stockLedger.groupBy({
          by, where: { ...scope, ...reportDateWhere("date", period, true) }, _sum: quantities
        }) : [],
        db.stockLedger.groupBy({ by, where, _sum: quantities })
      ]);
      const accumulators = new Map<string, { itemId: string; warehouseId: string | null; openingQty: Prisma.Decimal;
        qtyIn: Prisma.Decimal; qtyOut: Prisma.Decimal }>();
      const entry = (itemId: string, warehouseId?: string | null) => {
        const rowKey = key(itemId, warehouseId ?? null);
        const row = accumulators.get(rowKey) ?? { itemId, warehouseId: warehouseId ?? null, openingQty: zero, qtyIn: zero, qtyOut: zero };
        accumulators.set(rowKey, row);
        return row;
      };
      for (const row of opening) entry(row.itemId, row.warehouseId).openingQty = (row._sum.qtyIn ?? zero).sub(row._sum.qtyOut ?? zero);
      for (const row of movement) {
        const target = entry(row.itemId, row.warehouseId);
        target.qtyIn = row._sum.qtyIn ?? zero;
        target.qtyOut = row._sum.qtyOut ?? zero;
      }
      const grouped = [...accumulators.values()].sort((a, b) =>
        a.itemId.localeCompare(b.itemId) || (a.warehouseId ?? "").localeCompare(b.warehouseId ?? ""));
      const visible = grouped.slice(page.skip, page.skip + page.take);
      const [items, warehouses] = await Promise.all([
        db.item.findMany({ where: { companyId, id: { in: visible.map((row) => row.itemId) } },
          select: { id: true, name: true, sku: true, baseUnit: true, unit: true } }),
        db.warehouse.findMany({ where: { companyId, id: { in: visible.flatMap((row) => row.warehouseId ? [row.warehouseId] : []) } },
          select: { id: true, name: true } })
      ]);
      const itemById = new Map(items.map((item) => [item.id, item]));
      const warehouseById = new Map(warehouses.map((warehouse) => [warehouse.id, warehouse]));
      return {
        metadata: reportingMetadata(period), report,
        rows: visible.map(({ itemId, warehouseId, ...row }) => ({
          item: itemById.get(itemId) ?? null, warehouse: warehouseId ? warehouseById.get(warehouseId) ?? null : null,
          ...row, closingQty: row.openingQty.add(row.qtyIn).sub(row.qtyOut)
        })),
        totals: null, pagination: { page: query.page, pageSize: query.pageSize, total: grouped.length }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15_000 });
  }
}
