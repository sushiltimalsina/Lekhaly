import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { StockReport, StockReportQuery } from "./dto/operations-report.schemas";
import { accountingDateLabel, postedVoucherWhere, reportDateWhere, reportingMetadata, resolveReportingPeriod } from "./reporting-period";

const zero = new Prisma.Decimal(0);
const quantities = { qtyIn: true, qtyOut: true } as const;
const key = (itemId: string, warehouseId: string | null) => JSON.stringify([itemId, warehouseId]);

@Injectable()
export class StockReportsService {
  constructor(private readonly prisma: PrismaService) {}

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
        item: { companyId }, AND: [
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
