import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { ReportPageQuery } from "./dto/operations-report.schemas";
import {
  accountingDateWhere, localDateLabel, postedVoucherWhere, reportDateWhere, reportingMetadata, resolveReportingPeriod
} from "./reporting-period";

const zero = new Prisma.Decimal(0);

@Injectable()
export class InventoryReconciliationReportService {
  constructor(private readonly prisma: PrismaService) {}

  async current(companyId: string, page: Pick<ReportPageQuery, "page" | "pageSize">) {
    return this.prisma.$transaction(async (db) => {
      const company = await db.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
      if (!company) throw new NotFoundException("Company not found");
      const asOf = new Date();
      const to = localDateLabel(asOf, company.timezone);
      const period = await resolveReportingPeriod(db, companyId, { to }, asOf);
      const stockScope: Prisma.StockLedgerWhereInput = {
        companyId, item: { companyId, type: "goods", trackInventory: true },
        OR: [{ voucherId: null }, { voucher: postedVoucherWhere(companyId) }]
      };
      const [settings, accounts, layerBalances, movements, futureMovements] = await Promise.all([
        db.inventorySettings.findUnique({
          where: { companyId }, select: { inventoryTrackingEnabled: true, costingMethod: true }
        }),
        db.chartOfAccount.findMany({
          where: {
            companyId, type: "asset", isGroup: false, isPostable: true, OR: [
              { controlPurpose: "inventory" }, { code: "1130" },
              { expenseItems: { some: { companyId, type: "goods", trackInventory: true } } },
              { incomeItems: { some: { companyId, type: "goods", trackInventory: true } } }
            ]
          },
          orderBy: { code: "asc" },
          select: { id: true, code: true, name: true, controlPurpose: true }
        }),
        db.$queryRaw<{ itemId: string; quantity: Prisma.Decimal; value: Prisma.Decimal }[]>`
          SELECT layer."itemId", sum(layer."remainingQty") AS quantity,
            sum(layer."remainingQty" * layer."unitCost") AS value
          FROM "InventoryLayer" layer
          JOIN "Item" item ON item.id = layer."itemId" AND item."companyId" = layer."companyId"
          WHERE layer."companyId" = ${companyId} AND layer."remainingQty" > 0
            AND item.type = 'goods' AND item."trackInventory"
          GROUP BY layer."itemId"
        `,
        db.stockLedger.groupBy({
          by: ["itemId"], where: { ...stockScope, AND: [reportDateWhere("date", period)] }, _sum: { qtyIn: true, qtyOut: true }
        }),
        db.stockLedger.count({ where: { ...stockScope, NOT: reportDateWhere("date", period) } })
      ]);
      const ledgerAmounts = accounts.length ? await db.voucherLine.groupBy({
        by: ["accountId"],
        where: { companyId, accountId: { in: accounts.map((account) => account.id) },
          voucher: { AND: [postedVoucherWhere(companyId), accountingDateWhere(period)] } },
        _sum: { debit: true, credit: true }
      }) : [];
      const glByAccount = new Map(ledgerAmounts.map((entry) => [entry.accountId, entry._sum]));
      const accountBalances = accounts.map((account) => {
        const sums = glByAccount.get(account.id);
        return { account, balance: (sums?.debit ?? zero).sub(sums?.credit ?? zero) };
      });
      const layerQuantity = new Map(layerBalances.map((entry) => [entry.itemId, entry.quantity]));
      const movementQuantity = new Map(movements.map((entry) => [entry.itemId, (entry._sum.qtyIn ?? zero).sub(entry._sum.qtyOut ?? zero)]));
      const items = new Set([...layerQuantity.keys(), ...movementQuantity.keys()]);
      const exceptions = Array.from(items, (itemId) => {
        const stockQuantity = movementQuantity.get(itemId) ?? zero;
        const valuedQuantity = layerQuantity.get(itemId) ?? zero;
        return { itemId, stockQuantity, valuedQuantity, quantityDifference: stockQuantity.sub(valuedQuantity) };
      }).filter((row) => !row.quantityDifference.isZero()).sort((a, b) => a.itemId.localeCompare(b.itemId));
      const layerValue = layerBalances.reduce((sum, entry) => sum.add(entry.value), zero).toDecimalPlaces(2);
      const ledgerValue = accountBalances.reduce((sum, entry) => sum.add(entry.balance), zero);
      const reasons = [];
      if (settings?.inventoryTrackingEnabled === false) reasons.push("Inventory tracking is disabled");
      if (!accounts.length) reasons.push("No inventory control accounts are configured");
      if (futureMovements) reasons.push("Future-dated stock movements may already affect the current cost layers");
      if (exceptions.length) reasons.push("Some stock ledger quantities differ from the available cost layers");
      const offset = (page.page - 1) * page.pageSize;
      return {
        metadata: reportingMetadata(period), asOf, valuationSource: "remaining-cost-layers", costingMethod: settings?.costingMethod ?? null,
        layerValue, ledgerValue, difference: ledgerValue.sub(layerValue),
        reconciled: reasons.length === 0 && ledgerValue.equals(layerValue), reasons, futureMovements, accounts: accountBalances,
        quantityExceptions: exceptions.slice(offset, offset + page.pageSize),
        pagination: { page: page.page, pageSize: page.pageSize, total: exceptions.length }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15_000 });
  }
}
