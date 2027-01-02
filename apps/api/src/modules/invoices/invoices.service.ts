import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, VoucherStatus, VoucherType } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import { adToBsDate, resolveAdDate, normalizeFiscalYearSuffix } from "../../common/date/nepali-date";
import { InventoryService } from "../inventory/inventory.service";
import crypto from "crypto";
import {
  allocateReturnAmount, requireReturnReason, returnQuantity, sumDecimals,
  validateReturnSerials, type ReturnStockMode
} from "../../common/transactions/return-allocation";
import { lockCompanyPosting } from "../../common/transactions/posting-lock";
import { calculateOutputVat, deriveDueDate, isCompanyVatRegistered, isCompanyVatRegisteredOnDate, isVatBillSundryName, requireImportedGoodsHsCode, validateRegistrationIdentifiers } from "../../common/transactions/transaction-validation";
import { requireMatchingFulfillment } from "../../common/transactions/fulfilled-quantity";
import { identitySnapshot, itemSnapshot } from "../../common/transactions/document-snapshot";

type InvoiceLineInput = {
  originalLineId?: string;
  itemId?: string;
  description?: string;
  qty: number;
  rate: number;
  adjustmentAmount?: number;
  taxCodeId?: string;
  taxCodeIds?: string[];
  warehouseId?: string | null;
  binId?: string | null;
  batchNo?: string | null;
  lotNo?: string | null;
  expiryDate?: Date | null;
  expiryDateBs?: string | null;
  serialNumbers?: string[];
};

type InvoiceDraftInput = {
  type: "sales" | "sales_return";
  supplyType?: "domestic" | "export";
  supplyEvidenceReference?: string;
  partyId: string;
  date?: Date;
  dateBs?: string;
  dueDate?: Date;
  dueDateBs?: string;
  receivableAccountId?: string;
  referenceNo?: string;
  originalInvoiceId?: string;
  stockDispatchId?: string;
  returnReason?: string;
  returnStockMode?: ReturnStockMode;
  items: InvoiceLineInput[];
  sundries?: Array<{ billSundryId?: string; name: string; type: "add" | "less"; rate?: number | null; amount: number }>;
  memo?: string;
  additionalNote?: string;
  termsText?: string;
  paymentMethodId?: string | null;
  saleTypeId?: string | null;
};

type NormalizedInventoryLine = {
  warehouseId: string | null;
  binId: string | null;
  batchNo: string | null;
  lotNo: string | null;
  expiryDate: Date | null;
  expiryDateBs: string | null;
  serialNumbers: string[];
};

@Injectable()
export class InvoicesService {
  constructor(
    private prisma: PrismaService,
    private inventory: InventoryService
  ) { }

  private async getInventorySettings(companyId: string, tx?: Prisma.TransactionClient) {
    const db = (tx ?? this.prisma) as any;
    const existing = await db.inventorySettings.findUnique({ where: { companyId } });
    if (existing) return existing;
    return db.inventorySettings.create({ data: { companyId } });
  }

  private normalizeSerialNumbers(serialNumbers?: string[]) {
    const normalized = (serialNumbers ?? []).map((serial) => serial.trim()).filter(Boolean);
    if (new Set(normalized.map((serial) => serial.toLowerCase())).size !== normalized.length) {
      throw new BadRequestException("Duplicate serial numbers are not allowed on a line");
    }
    return normalized;
  }

  private assertSerializedLine(item: any, qty: Prisma.Decimal, serialNumbers?: string[]) {
    const serials = this.normalizeSerialNumbers(serialNumbers);
    if (!item.isSerialized) {
      if (serials.length) throw new BadRequestException("Serial numbers are only allowed for serialized items");
      return serials;
    }

    const expected = Number(qty.abs().toString());
    if (!Number.isInteger(expected)) throw new BadRequestException("Serialized item quantity must be a whole number");
    if (serials.length !== expected) {
      throw new BadRequestException(`Serialized item requires ${expected} serial number(s)`);
    }
    return serials;
  }

  private async normalizeInventoryLine(
    db: Prisma.TransactionClient | PrismaService,
    companyId: string,
    settings: any,
    item: any,
    line: InvoiceLineInput,
    qty: Prisma.Decimal
  ): Promise<NormalizedInventoryLine> {
    const warehouseId = line.warehouseId || settings.defaultWarehouseId || null;
    const binId = line.binId || null;
    const batchNo = line.batchNo?.trim() || null;
    const lotNo = line.lotNo?.trim() || null;
    const expiryDate = line.expiryDate ?? null;
    const expiryDateBs = line.expiryDateBs?.trim() || null;

    if (item.isSerialized && !settings.serialTrackingEnabled) {
      throw new BadRequestException("Enable serial tracking in inventory configuration before posting serialized items");
    }
    if (item.isKit && !settings.kitsEnabled) {
      throw new BadRequestException("Enable kits in inventory configuration before posting kit invoices");
    }
    if ((batchNo || item.tracksBatch) && !settings.batchTrackingEnabled) {
      throw new BadRequestException("Batch tracking is disabled in inventory configuration");
    }
    if ((lotNo || item.tracksLot) && !settings.lotTrackingEnabled) {
      throw new BadRequestException("Lot tracking is disabled in inventory configuration");
    }
    if ((expiryDate || expiryDateBs || item.tracksExpiry) && !settings.expiryTrackingEnabled) {
      throw new BadRequestException("Expiry tracking is disabled in inventory configuration");
    }
    if (warehouseId && !settings.warehousesEnabled) {
      throw new BadRequestException("Warehouse tracking is disabled in inventory configuration");
    }
    if (binId && !settings.binsEnabled) {
      throw new BadRequestException("Bin tracking is disabled in inventory configuration");
    }
    if (settings.requireWarehouseOnMovements && !warehouseId) {
      throw new BadRequestException("Warehouse is required for stock movements");
    }

    if (item.tracksBatch && !batchNo) throw new BadRequestException("Batch number is required for this item");
    if (item.tracksLot && !lotNo) throw new BadRequestException("Lot number is required for this item");
    if (item.tracksExpiry && !expiryDate && !expiryDateBs) {
      throw new BadRequestException("Expiry date is required for this item");
    }

    if (warehouseId) {
      const warehouse = await (db as any).warehouse.findFirst({
        where: { id: warehouseId, companyId, isActive: true }
      });
      if (!warehouse) throw new BadRequestException("Warehouse not found");
    }
    if (binId) {
      const bin = await (db as any).warehouseBin.findFirst({
        where: { id: binId, companyId, warehouseId, isActive: true }
      });
      if (!bin) throw new BadRequestException("Bin not found for selected warehouse");
    }

    const serialNumbers = this.assertSerializedLine(item, qty, line.serialNumbers);
    return { warehouseId, binId, batchNo, lotNo, expiryDate, expiryDateBs, serialNumbers };
  }

  private async getScopedStock(
    db: Prisma.TransactionClient | PrismaService,
    companyId: string,
    itemId: string,
    scope: NormalizedInventoryLine
  ) {
    const balance = await (db as any).stockLedger.aggregate({
      where: {
        companyId,
        itemId,
        warehouseId: scope.warehouseId,
        binId: scope.binId,
        batchNo: scope.batchNo ?? undefined,
        lotNo: scope.lotNo ?? undefined,
        expiryDate: scope.expiryDate ?? undefined
      },
      _sum: { qtyIn: true, qtyOut: true }
    });
    return new Prisma.Decimal(balance._sum.qtyIn ?? 0).sub(new Prisma.Decimal(balance._sum.qtyOut ?? 0));
  }

  private async ensureSerialsAvailable(
    tx: Prisma.TransactionClient,
    companyId: string,
    itemId: string,
    serialNumbers: string[],
    scope: NormalizedInventoryLine
  ) {
    if (!serialNumbers.length) return [];
    const serialRows = await tx.serialNumber.findMany({
      where: {
        companyId,
        itemId,
        serialNo: { in: serialNumbers },
        status: "available",
        warehouseId: scope.warehouseId,
        binId: scope.binId
      },
      select: { id: true, serialNo: true }
    });
    if (serialRows.length !== serialNumbers.length) {
      throw new BadRequestException("One or more serial numbers are not available at the selected location");
    }
    return serialRows;
  }

  private async validateItems(
    companyId: string,
    items: Array<{ itemId?: string; taxCodeId?: string; taxCodeIds?: string[] }>,
    db: Prisma.TransactionClient = this.prisma,
    enforceItemTaxDefaults = false
  ) {
    const itemIds = Array.from(new Set(items.map((i) => i.itemId).filter(Boolean))) as string[];
    const taxCodeIds = Array.from(
      new Set(
        items.flatMap((i) => [
          ...(i.taxCodeId ? [i.taxCodeId] : []),
          ...(Array.isArray(i.taxCodeIds) ? i.taxCodeIds : [])
        ])
      )
    ) as string[];

    const dbItems = itemIds.length
      ? await db.item.findMany({ where: { id: { in: itemIds }, companyId }, select: { id: true, taxCodeId: true } })
      : [];
    if (itemIds.length) {
      if (dbItems.length !== itemIds.length) throw new BadRequestException("Invalid item");
    }
    if (taxCodeIds.length) {
      const dbTax = await db.taxCode.findMany({ where: { id: { in: taxCodeIds }, companyId } });
      if (dbTax.length !== taxCodeIds.length) throw new BadRequestException("Invalid tax code");
      if (enforceItemTaxDefaults) {
        const links = await db.itemTaxCode.findMany({ where: { itemId: { in: itemIds } }, select: { itemId: true, taxCodeId: true } });
        const assignedByItem = new Map<string, Set<string>>();
        for (const item of dbItems) {
          assignedByItem.set(item.id, new Set(item.taxCodeId ? [item.taxCodeId] : []));
        }
        for (const link of links) assignedByItem.get(link.itemId)?.add(link.taxCodeId);
        for (const line of items) {
          const selected = [...new Set([...(line.taxCodeId ? [line.taxCodeId] : []), ...(line.taxCodeIds ?? [])])];
          if (!selected.length) continue;
          const assigned = line.itemId ? assignedByItem.get(line.itemId) : undefined;
          if (!assigned || selected.some((id) => !assigned.has(id))) {
            throw new BadRequestException("Invoice line tax treatment must match the item's assigned tax treatment. Update the item tax settings to change it.");
          }
        }
      }
    }
  }

  private computeTotals(
    items: Array<{ qty: number; rate: number; adjustmentAmount?: number; taxCodeId?: string; taxAmount?: Prisma.Decimal }>
  ) {
    let subtotal = new Prisma.Decimal(0);
    let vatAmount = new Prisma.Decimal(0);
    for (const item of items) {
      const lineAmount = item.adjustmentAmount !== undefined
        ? new Prisma.Decimal(item.adjustmentAmount)
        : new Prisma.Decimal(item.qty).mul(item.rate);
      subtotal = subtotal.add(lineAmount);
      if (item.taxAmount) vatAmount = vatAmount.add(item.taxAmount);
    }
    const total = subtotal.add(vatAmount);
    return { subtotal, vatAmount, total };
  }

  private async enforceStockForSales(
    user: AuthUser,
    items: InvoiceLineInput[]
  ) {
    const settings = await this.getInventorySettings(user.companyId);
    if (!settings.inventoryTrackingEnabled || settings.allowNegativeStock) return;

    const itemIds = Array.from(new Set(items.map((i) => i.itemId).filter(Boolean))) as string[];
    if (!itemIds.length) return;

    const dbItems = await this.prisma.item.findMany({
      where: { id: { in: itemIds }, companyId: user.companyId },
      select: {
        id: true,
        name: true,
        type: true,
        trackInventory: true,
        isSerialized: true,
        isKit: true,
        tracksBatch: true,
        tracksLot: true,
        tracksExpiry: true
      }
    });

    const requiredByScope = new Map<
      string,
      { item: any; scope: NormalizedInventoryLine; qty: Prisma.Decimal }
    >();

    for (const line of items) {
      if (!line.itemId) continue;
      const item = dbItems.find((i) => i.id === line.itemId);
      if (!item || (item as any).type === "services" || (item as any).trackInventory === false) continue;
      const required = new Prisma.Decimal(line.qty);
      const scope = await this.normalizeInventoryLine(this.prisma, user.companyId, settings, item, line, required);
      const key = [
        line.itemId,
        scope.warehouseId ?? "",
        scope.binId ?? "",
        scope.batchNo ?? "",
        scope.lotNo ?? "",
        scope.expiryDate?.toISOString() ?? ""
      ].join("__");
      const existing = requiredByScope.get(key);
      if (existing) existing.qty = existing.qty.add(required);
      else requiredByScope.set(key, { item, scope, qty: required });
    }

    for (const { item, scope, qty } of requiredByScope.values()) {
      const available = await this.getScopedStock(this.prisma, user.companyId, item.id, scope);
      if (available.sub(qty).lt(0)) {
        throw new BadRequestException(`Insufficient stock for ${item.name}`);
      }
    }
  }

  private async calculateSalesReturn(
    db: Prisma.TransactionClient, companyId: string, input: InvoiceDraftInput, date: Date
  ) {
    if (!input.originalInvoiceId || !input.returnStockMode || !input.items.length) {
      throw new BadRequestException("Select an original sales invoice, at least one original line, and a stock treatment");
    }
    requireReturnReason(input.returnReason);
    const source = await db.invoice.findFirst({
      where: { id: input.originalInvoiceId, companyId, type: "sales", status: "posted", voucher: { status: "posted" } },
      include: {
        items: { include: { taxes: true } },
        sundries: true,
        voucher: { include: { lines: true } },
        salesReturns: {
          where: { companyId, status: "posted" },
          include: { items: { include: { taxes: true } }, sundries: true }
        }
      }
    });
    if (!source || source.partyId !== input.partyId) {
      throw new BadRequestException("Select a posted sales invoice belonging to this customer");
    }
    if (date < source.date) throw new BadRequestException("Return date cannot precede the original invoice");
    const previousItems = source.salesReturns.flatMap((entry) => entry.items);
    const previousSundries = source.salesReturns.flatMap((entry) => entry.sundries);
    const seen = new Set<string>();
    const items = input.items.map((line) => {
      const original = source.items.find((item) => item.id === line.originalLineId);
      if (!original || !original.itemId || seen.has(original.id)) {
        throw new BadRequestException("Each return line must identify a different item line on the original sale");
      }
      seen.add(original.id);
      const prior = previousItems.filter((item) => item.originalLineId === original.id);
      const previousQty = sumDecimals(prior, (item) => item.qty);
      const previousAmount = sumDecimals(prior, (item) => item.amount);
      const isAmountAdjustment = line.adjustmentAmount !== undefined;
      let qty: Prisma.Decimal;
      let amount: Prisma.Decimal;
      if (isAmountAdjustment) {
        if (input.returnStockMode !== "financial_only" || line.qty !== 0 || line.rate !== 0) {
          throw new BadRequestException("Amount-based adjustments require zero quantity, zero rate and financial-only treatment");
        }
        const requestedAmount = new Prisma.Decimal(line.adjustmentAmount!);
        if (!requestedAmount.isFinite() || requestedAmount.lte(0) || requestedAmount.decimalPlaces() > 2) {
          throw new BadRequestException("Adjustment amount must be positive with at most two decimal places");
        }
        amount = requestedAmount.toDecimalPlaces(2);
        if (previousAmount.add(amount).gt(original.amount)) {
          throw new BadRequestException(`Adjustment exceeds the remaining line value ${Prisma.Decimal.max(original.amount.sub(previousAmount), 0).toFixed(2)}`);
        }
        qty = new Prisma.Decimal(0);
      } else {
        qty = returnQuantity(line.qty, original.qty, previousQty);
        amount = allocateReturnAmount(original.amount, original.qty, previousQty, qty, previousAmount);
      }
      const originalTaxes = original.taxes.length ? original.taxes : original.taxCodeId
        ? [{ taxCodeId: original.taxCodeId, taxAmount: original.taxAmount }]
        : [];
      if (!originalTaxes.length && original.taxAmount.gt(0)) {
        throw new BadRequestException("The original line is missing its tax breakdown");
      }
      const taxBreakdown = originalTaxes.map((tax: any) => ({
        taxCodeId: tax.taxCodeId,
        taxAmount: isAmountAdjustment
          ? allocateReturnAmount(tax.taxAmount, original.amount, previousAmount, amount,
            sumDecimals(prior.flatMap((item) => item.taxes).filter((entry) => entry.taxCodeId === tax.taxCodeId), (entry) => entry.taxAmount))
          : allocateReturnAmount(tax.taxAmount, original.qty, previousQty, qty,
            sumDecimals(prior.flatMap((item) => item.taxes).filter((entry) => entry.taxCodeId === tax.taxCodeId), (entry) => entry.taxAmount)),
        rateSnapshot: tax.rateSnapshot ?? tax.taxCode?.rate ?? 0,
        treatmentSnapshot: tax.treatmentSnapshot ?? tax.taxCode?.treatment ?? "standard",
        nameSnapshot: tax.nameSnapshot ?? tax.taxCode?.name ?? null,
        inputTaxAccountIdSnapshot: tax.inputTaxAccountIdSnapshot ?? tax.taxCode?.inputTaxAccountId ?? null,
        outputTaxAccountIdSnapshot: tax.outputTaxAccountIdSnapshot ?? tax.taxCode?.outputTaxAccountId ?? null
      }));
      const serialNumbers = input.returnStockMode === "physical" ? this.normalizeSerialNumbers(line.serialNumbers) : [];
      validateReturnSerials(original.serialNumbers, serialNumbers, prior.flatMap((item) => item.serialNumbers));
      if (input.returnStockMode === "physical" && original.expiryDate && original.expiryDate < date) {
        throw new BadRequestException("Expired goods cannot be returned to saleable stock");
      }
      return {
        ...line,
        itemId: original.itemId,
        originalLineId: original.id,
        description: original.description ?? (original.itemSnapshot && typeof original.itemSnapshot === "object" && "name" in original.itemSnapshot
          ? String((original.itemSnapshot as { name: unknown }).name) : undefined),
        qty: qty.toNumber(),
        rate: isAmountAdjustment ? 0 : original.rate.toNumber(),
        taxCodeId: original.taxCodeId ?? undefined,
        batchNo: original.batchNo,
        lotNo: original.lotNo,
        expiryDate: original.expiryDate,
        expiryDateBs: original.expiryDateBs,
        serialNumbers,
        amount,
        taxTreatment: (original as any).taxTreatmentSnapshot ?? "unclassified",
        supplyCategory: (original as any).supplyCategorySnapshot ?? ((original.itemSnapshot as any)?.type === "services" ? "services" : "goods"),
        taxAmount: sumDecimals(taxBreakdown, (tax) => tax.taxAmount),
        taxBreakdown
      };
    });

    const sourceSubtotal = source.subtotal ?? new Prisma.Decimal(0);
    const useAmount = sourceSubtotal.gt(0);
    const sourceWeight = useAmount ? sourceSubtotal : sumDecimals(source.items, (item) => item.qty);
    const priorWeight = sumDecimals(previousItems, (item) => useAmount ? item.amount : item.qty);
    const returnWeight = sumDecimals(items, (item) => useAmount ? item.amount : new Prisma.Decimal(item.qty));
    const sundries = source.sundries.map((sundry) => ({
      ...sundry,
      originalSundryId: sundry.id,
      amount: allocateReturnAmount(sundry.amount, sourceWeight, priorWeight, returnWeight,
        sumDecimals(previousSundries.filter((entry) => entry.originalSundryId === sundry.id), (entry) => entry.amount))
    }));
    return { source, items, sundries };
  }

  async preview(
    user: AuthUser,
    input: InvoiceDraftInput,
    options?: { checkStock?: boolean; tx?: Prisma.TransactionClient }
  ) {
    const db = options?.tx ?? this.prisma;
    if (input.type === "sales" && input.supplyType === "export") {
      throw new BadRequestException("Export zero-rating is unavailable until structured eligibility and evidence checks are supported.");
    }
    const resolvedDate = resolveAdDate(input.date, input.dateBs);
    const original = input.type === "sales_return"
      ? await this.calculateSalesReturn(db, user.companyId, input, resolvedDate.date)
      : null;
    if (!original && (input.originalInvoiceId || input.returnReason || input.returnStockMode || input.items.some((line) => line.originalLineId))) {
      throw new BadRequestException("Original invoice and return details only apply to a return");
    }
    const requestedItems = original?.items ?? input.items;
    if (input.type === "sales" && input.items.some((line) => !line.itemId)) {
      throw new BadRequestException("Sales invoice lines require an item or service");
    }
    await this.validateItems(user.companyId, requestedItems, db, input.type === "sales");
    const [, selectedSaleType] = await Promise.all([
      input.paymentMethodId && db.paymentMethod.findFirstOrThrow({
        where: { id: input.paymentMethodId, companyId: user.companyId, isActive: true }, select: { id: true }
      }).catch(() => { throw new BadRequestException("Invalid payment method"); }),
      input.saleTypeId && db.tradeType.findFirstOrThrow({
        where: { id: input.saleTypeId, companyId: user.companyId, appliesTo: { in: ["both", "sales"] } }, select: { id: true, name: true }
      }).catch(() => { throw new BadRequestException("Invalid sale type"); })
    ]);
    const saleCompanyTax = await db.company.findUnique({ where: { id: user.companyId }, select: { taxRegistrationStatus: true, vatEffectiveDate: true } });
    if (selectedSaleType && !isCompanyVatRegisteredOnDate(saleCompanyTax?.taxRegistrationStatus, saleCompanyTax?.vatEffectiveDate, resolvedDate.date)) {
      if (/^\s*vat(?:\s*13|_13)(?:\s*%|\s+percent)?(?:\s+(?:sales|purchase|purchases))?\s*$/i.test(selectedSaleType.name)) {
        throw new BadRequestException("VAT 13% trade type is available only to a VAT-registered company.");
      }
    }
    if (input.stockDispatchId) {
      const dispatch = await db.stockDispatch.findFirst({
        where: { id: input.stockDispatchId, companyId: user.companyId, customerId: input.partyId, status: "posted" },
        select: { id: true }
      });
      if (!dispatch || input.type !== "sales") throw new BadRequestException("Select a posted dispatch for this customer");
    }
    if (options?.checkStock !== false && input.type === "sales" && !input.stockDispatchId) {
      await this.enforceStockForSales(user, input.items);
    }
    const party = await db.party.findFirst({
      where: { id: input.partyId, companyId: user.companyId }
    });
    if (!party) throw new BadRequestException("Party not found");
    if (party.type !== "customer" && party.type !== "both") {
      throw new BadRequestException("Sales invoices require a customer party");
    }

    const resolvedDue = !original && (input.dueDate || input.dueDateBs) ? resolveAdDate(input.dueDate, input.dueDateBs) : null;

    const itemIds = Array.from(new Set(requestedItems.map((i) => i.itemId).filter(Boolean))) as string[];
    const itemDefaults = itemIds.length
      ? await db.item.findMany({
        where: { id: { in: itemIds }, companyId: user.companyId },
        select: { id: true, name: true, unit: true, taxCodeId: true, taxTreatment: true, type: true }
      })
      : [];
    const catalog = new Map(itemDefaults.map((item) => [item.id, item]));
    if (input.type === "sales") {
      for (const line of input.items) {
        const item = line.itemId ? catalog.get(line.itemId) : undefined;
        if (!item) throw new BadRequestException("Sales invoice lines require a valid item or service");
        if (!item.unit?.trim()) throw new BadRequestException(`${item.name} requires a unit before it can be invoiced`);
      }
    }

    const explicitTaxIds = Array.from(
      new Set(
        requestedItems.flatMap((i) => [
          ...(i.taxCodeId ? [i.taxCodeId] : []),
          ...(Array.isArray(i.taxCodeIds) ? i.taxCodeIds : [])
        ]).concat(itemDefaults.map((i) => i.taxCodeId).filter(Boolean) as string[])
      )
    ) as string[];

    const [explicitTaxCodes, itemTaxLinks, companyTax] = await Promise.all([
      explicitTaxIds.length
        ? db.taxCode.findMany({ where: { id: { in: explicitTaxIds }, companyId: user.companyId } })
        : Promise.resolve([]),
      itemIds.length
        ? db.itemTaxCode.findMany({
          where: { itemId: { in: itemIds } },
          include: { taxCode: true }
        })
        : Promise.resolve([]),
      db.company.findUnique({ where: { id: user.companyId }, select: { taxRegistrationStatus: true, vatEffectiveDate: true, trackTaxableExemptSales: true } })
    ]);
    const companyHasVatRegistration = isCompanyVatRegisteredOnDate(companyTax?.taxRegistrationStatus, companyTax?.vatEffectiveDate, resolvedDate.date);
    const explicitTaxMap = new Map(explicitTaxCodes.map((t) => [t.id, t]));
    const itemTaxMap = new Map<string, typeof explicitTaxCodes>();
    for (const link of itemTaxLinks) {
      if (link.taxCode.companyId !== user.companyId) throw new BadRequestException("Invalid item tax code");
      const list = itemTaxMap.get(link.itemId) || [];
      list.push(link.taxCode);
      itemTaxMap.set(link.itemId, list);
    }
    for (const item of itemDefaults) {
      if (!item.taxCodeId) continue;
      if (itemTaxMap.has(item.id)) continue;
      const tax = explicitTaxMap.get(item.taxCodeId);
      if (tax) itemTaxMap.set(item.id, [tax]);
    }

    const itemNameById = new Map(itemDefaults.map((item) => [item.id, item.name]));
    const itemsWithTax = original?.items ?? requestedItems.map((item) => {
      const price = new Prisma.Decimal(item.qty).mul(item.rate).toDecimalPlaces(2);
      const chosenTaxCodes = Array.isArray(item.taxCodeIds)
        ? Array.from(new Set(item.taxCodeIds)).map((id) => explicitTaxMap.get(id))
        : item.taxCodeId
          ? [explicitTaxMap.get(item.taxCodeId)]
          : item.itemId
            ? (itemTaxMap.get(item.itemId) ?? [])
            : [];

      const taxes = chosenTaxCodes.map((tax) => {
        if (!tax?.isActive) throw new BadRequestException("Select an active tax code");
        if (input.type === "sales" && (input.supplyType ?? "domestic") === "export" && tax.treatment !== "zero_rated") {
          throw new BadRequestException("Export invoice lines must use a zero-rated tax treatment. Confirm the transaction qualifies and record its supporting document reference.");
        }
        return tax;
      });
      const itemDefaultsForLine = item.itemId ? catalog.get(item.itemId) : undefined;
      const codeTreatments = [...new Set(taxes.map((tax) => tax.treatment))];
      if (codeTreatments.length > 1) throw new BadRequestException("An invoice line cannot mix tax treatments.");
      const taxTreatment = (codeTreatments[0] ?? itemDefaultsForLine?.taxTreatment ?? "unclassified") as "standard" | "exempt" | "zero_rated" | "unclassified";
      if (itemDefaultsForLine && itemDefaultsForLine.taxTreatment !== "unclassified" && taxes.length && taxes.some((tax) => tax.treatment !== itemDefaultsForLine.taxTreatment)) {
        throw new BadRequestException(`${itemDefaultsForLine.name}: invoice tax code does not match its saved item classification.`);
      }
      if (input.type === "sales" && isCompanyVatRegistered(companyTax?.taxRegistrationStatus) && taxTreatment === "unclassified") {
        throw new BadRequestException(`${itemDefaultsForLine?.name ?? "Sales line"} needs a tax classification before a VAT-registered sale can be posted.`);
      }
      if (input.type === "sales" && isCompanyVatRegistered(companyTax?.taxRegistrationStatus) && taxTreatment === "standard" && taxes.length === 0) {
        throw new BadRequestException(`${itemDefaultsForLine?.name ?? "Standard-rated line"} needs an active VAT tax code before posting.`);
      }
      const inclusiveRate = companyHasVatRegistration
        ? sumDecimals(taxes.filter((tax) => tax.isInclusive), (tax) => tax.rate)
        : new Prisma.Decimal(0);
      const net = price.mul(100).div(inclusiveRate.add(100));
      const taxBreakdown = taxes.map((tax) => ({
        taxCodeId: tax.id, taxAmount: calculateOutputVat(net, tax, companyTax?.taxRegistrationStatus, companyTax?.vatEffectiveDate, resolvedDate.date),
        rateSnapshot: tax.rate, treatmentSnapshot: tax.treatment, nameSnapshot: tax.name,
        inputTaxAccountIdSnapshot: tax.inputTaxAccountId, outputTaxAccountIdSnapshot: tax.outputTaxAccountId
      }));
      const inclusiveTax = taxBreakdown.reduce((sum, tax, index) => taxes[index].isInclusive ? sum.add(tax.taxAmount) : sum, new Prisma.Decimal(0));
      const amount = price.sub(inclusiveTax);
      const taxAmount = taxBreakdown.reduce((sum, t) => sum.add(t.taxAmount), new Prisma.Decimal(0));
      const singleTaxId = taxBreakdown.length === 1 ? taxBreakdown[0].taxCodeId : undefined;

      return {
        ...item,
        taxTreatment,
        supplyCategory: itemDefaultsForLine?.type === "services" ? "services" : "goods",
        description: item.description?.trim() || (item.itemId ? itemNameById.get(item.itemId) : undefined),
        amount,
        taxAmount,
        taxCodeId: singleTaxId,
        taxBreakdown
      };
    });

    const totals = this.computeTotals(itemsWithTax);

    // Add sundries to total
    let sundryNet = new Prisma.Decimal(0);
    const billSundryIds = (input.sundries || []).map(s => s.billSundryId).filter(Boolean) as string[];
    const dbBillSundries = billSundryIds.length
      ? await db.billSundry.findMany({ where: { companyId: user.companyId, id: { in: billSundryIds } } })
      : [];

    const requestedVatSundry = (input.sundries ?? []).some((sundry) =>
      isVatBillSundryName(sundry.name) ||
      Boolean(sundry.billSundryId && dbBillSundries.some((configured) =>
        configured.id === sundry.billSundryId && isVatBillSundryName(configured.name)
      ))
    );
    if (requestedVatSundry) {
      throw new BadRequestException("VAT is calculated from invoice lines. Remove the VAT bill sundry to avoid duplicate tax.");
    }
    if (original?.sundries.some((sundry) => isVatBillSundryName(sundry.name))) {
      throw new BadRequestException("The original invoice contains a legacy VAT bill sundry. Review the return before posting it.");
    }

    const processedSundries = original?.sundries.map((s) => ({ ...s, rate: s.rate?.toNumber() })) ?? (input.sundries || []).map(s => {
      const amount = new Prisma.Decimal(s.amount).toDecimalPlaces(2);
      if (s.type === "add") sundryNet = sundryNet.add(amount);
      else sundryNet = sundryNet.sub(amount);

      const dbSundry = s.billSundryId ? dbBillSundries.find((b: any) => b.id === s.billSundryId) : null;
      return {
        ...s,
        originalSundryId: undefined,
        amount,
        accountId: dbSundry?.accountId || undefined
      };
    });
    if (original) {
      sundryNet = processedSundries.reduce((sum, s) => s.type === "add" ? sum.add(s.amount) : sum.sub(s.amount), sundryNet);
    }
    totals.total = totals.total.add(sundryNet);
    if (totals.total.lt(0)) throw new BadRequestException("Document total cannot be negative");
    if (original) {
      if (original.source.total === null) {
        throw new BadRequestException("The original invoice is missing its total");
      }
      const returnedTotal = original.source.salesReturns.reduce((sum, entry) => {
        if (entry.total === null) {
          throw new BadRequestException("A previously posted sales return is missing its total");
        }
        return sum.add(entry.total);
      }, new Prisma.Decimal(0));
      if (totals.total.add(returnedTotal).gt(original.source.total)) {
        throw new BadRequestException("Return exceeds the remaining value of the original invoice");
      }
    }

    const voucherLines: Array<{
      accountId: string;
      partyId?: string;
      debit: Prisma.Decimal;
      credit: Prisma.Decimal;
      description?: string;
      taxCodeId?: string;
      taxAmount?: Prisma.Decimal;
    }> = [];

    const defaultReceivable = party.receivableAccountId
      ? null
      : await db.chartOfAccount.findFirst({
        where: { companyId: user.companyId, type: "asset", controlPurpose: "trade_receivable", isActive: true, isPostable: true },
        orderBy: [{ code: "asc" }],
        select: { id: true }
      });
    const receivableAccountId = original?.source.receivableAccountId ?? party.receivableAccountId ?? defaultReceivable?.id;
    if (!receivableAccountId) throw new BadRequestException("Customer is not linked to an Accounts Receivable account");
    const receivable = await db.chartOfAccount.findFirst({
      where: { id: receivableAccountId, companyId: user.companyId, type: "asset", controlPurpose: "trade_receivable", isActive: true, isPostable: true }
    });
    if (!receivable) throw new BadRequestException("Receivable account not found");
    if (receivable.type !== "asset") {
      throw new BadRequestException("Receivable account must be an asset");
    }

    const itemMap = new Map<string, string>();
    if (itemsWithTax.some((i) => i.itemId)) {
      const itemIds = itemsWithTax.map((i) => i.itemId).filter(Boolean) as string[];
      const [dbItems, fallbackIncome] = await Promise.all([
        db.item.findMany({ where: { id: { in: itemIds }, companyId: user.companyId } }),
        db.chartOfAccount.findFirst({
          where: { companyId: user.companyId, type: "income", code: "4000" }
        })
      ]);
      const incomeFallback =
        fallbackIncome ??
        (await db.chartOfAccount.findFirst({
          where: { companyId: user.companyId, type: "income" }
        }));
      for (const dbItem of dbItems) {
        const incomeId = dbItem.incomeAccountId || incomeFallback?.id;
        if (!incomeId) {
          throw new BadRequestException("Item missing income account");
        }
        itemMap.set(dbItem.id, incomeId);
      }
    }

    for (const item of itemsWithTax) {
      const accountId = item.itemId ? itemMap.get(item.itemId) : undefined;
      // Map item lines
      if (accountId) {
        if (input.type === "sales") {
          voucherLines.push({
            accountId,
            debit: new Prisma.Decimal(0),
            credit: item.amount,
            description: item.description,
            taxCodeId: item.taxCodeId,
            taxAmount: item.taxAmount
          });
        } else {
          voucherLines.push({
            accountId,
            debit: item.amount,
            credit: new Prisma.Decimal(0),
            description: item.description,
            taxCodeId: item.taxCodeId,
            taxAmount: item.taxAmount
          });
        }
      }
    }

    const taxGroups = new Map<string, Prisma.Decimal>();
    for (const item of itemsWithTax as Array<{ taxBreakdown?: Array<{ taxCodeId: string; taxAmount: Prisma.Decimal }> }>) {
      const breakdown = item.taxBreakdown ?? [];
      for (const t of breakdown) {
        if (t.taxAmount.lte(0)) continue;
        taxGroups.set(
          t.taxCodeId,
          (taxGroups.get(t.taxCodeId) || new Prisma.Decimal(0)).add(t.taxAmount)
        );
      }
    }

    if (taxGroups.size) {
      const taxCodes = await db.taxCode.findMany({
        where: { id: { in: Array.from(taxGroups.keys()) }, companyId: user.companyId }
      });
      for (const taxCode of taxCodes) {
        const accountId = original
          ? original.source.voucher?.lines.find((line) => line.taxCodeId === taxCode.id && line.description === "Output VAT")?.accountId
          : taxCode.outputTaxAccountId;
        if (!accountId) throw new BadRequestException("Tax code missing original output account");
        const amount = taxGroups.get(taxCode.id) || new Prisma.Decimal(0);
        if (input.type === "sales") {
          voucherLines.push({
            accountId,
            debit: new Prisma.Decimal(0),
            credit: amount,
            description: "Output VAT",
            taxCodeId: taxCode.id,
            taxAmount: amount
          });
        } else {
          voucherLines.push({
            accountId,
            debit: amount,
            credit: new Prisma.Decimal(0),
            description: "Output VAT",
            taxCodeId: taxCode.id,
            taxAmount: amount
          });
        }
      }
    }

    for (const s of processedSundries) {
      if (s.amount.lte(0)) continue;

      const accountId = s.accountId;
      if (!accountId) continue;

      const isAdd = s.type === "add";
      const isSales = input.type === "sales";

      if (isSales) {
        voucherLines.push({
          accountId,
          debit: isAdd ? new Prisma.Decimal(0) : s.amount,
          credit: isAdd ? s.amount : new Prisma.Decimal(0),
          description: s.name
        });
      } else {
        voucherLines.push({
          accountId,
          debit: isAdd ? s.amount : new Prisma.Decimal(0),
          credit: isAdd ? new Prisma.Decimal(0) : s.amount,
          description: s.name
        });
      }
    }

    if (input.type === "sales") {
      voucherLines.push({
        accountId: receivable.id,
        partyId: input.partyId,
        debit: totals.total,
        credit: new Prisma.Decimal(0),
        description: "Accounts Receivable"
      });
    } else {
      voucherLines.push({
        accountId: receivable.id,
        partyId: input.partyId,
        debit: new Prisma.Decimal(0),
        credit: totals.total,
        description: "Accounts Receivable"
      });
    }

    return {
      totals,
      voucherType: input.type === "sales" ? VoucherType.sales_invoice : VoucherType.sales_return,
      voucherLines,
      receivableAccountId: receivable.id,
      partySnapshot: original?.source.partySnapshot ?? identitySnapshot(party),
      originalIssuer: original?.source.issuerSnapshot,
      originalCurrency: original?.source.documentCurrency,
      supplyTypeSnapshot: original?.source.supplyType ?? input.supplyType ?? "domestic",
      supplyEvidenceReferenceSnapshot: original?.source.supplyEvidenceReference ?? input.supplyEvidenceReference ?? null,
      items: itemsWithTax,
      sundries: processedSundries,
      date: resolvedDate.date,
      dateBs: resolvedDate.bs || input.dateBs,
      dueDate: resolvedDue?.date,
      dueDateBs: resolvedDue?.bs || input.dueDateBs,
      referenceNo: original?.source.invoiceNo ?? input.referenceNo,
      memo: input.memo,
      additionalNote: input.additionalNote,
      paymentMethodId: input.paymentMethodId,
      saleTypeId: input.saleTypeId
    };
  }

  async createDraft(
    user: AuthUser,
    input: InvoiceDraftInput,
    sourceProformaId?: string,
    idempotencyKey?: string,
    orderSource?: { tx: Prisma.TransactionClient; salesOrderId: string }
  ) {
    const requestHash = idempotencyKey
      ? crypto.createHash("sha256").update(JSON.stringify(input)).digest("hex")
      : null;
    try {
      if (sourceProformaId) {
        const existing = await this.prisma.invoice.findUnique({ where: { proformaId: sourceProformaId } });
        if (existing) return existing;
      }
      if (idempotencyKey) {
        const existingKey = await this.prisma.apiIdempotency.findUnique({
          where: { companyId_key_action: { companyId: user.companyId, key: idempotencyKey, action: "invoice.createDraft" } }
        });
        if (existingKey) {
          if (existingKey.requestHash && existingKey.requestHash !== requestHash) {
            throw new ConflictException("Idempotency key reused with different invoice data");
          }
          const response = existingKey.responseJson as { invoiceId?: string };
          if (!response.invoiceId) throw new ConflictException("Invoice request could not be recovered");
          let invoice = await this.prisma.invoice.findUnique({ where: { id: response.invoiceId } });
          if (!invoice) throw new ConflictException("Previously saved invoice no longer exists");
          if (sourceProformaId && invoice.proformaId !== sourceProformaId) {
            if (invoice.proformaId) throw new ConflictException("Invoice is already linked to another proforma");
            invoice = await this.prisma.invoice.update({
              where: { id: invoice.id },
              data: { proformaId: sourceProformaId }
            });
          }
          return invoice;
        }
      }
      const preview = await this.preview(user, input, { checkStock: !orderSource, tx: orderSource?.tx });
      const totals = preview.totals;

      const save = async (tx: Prisma.TransactionClient) => {
        const invoice = await tx.invoice.create({
          data: {
            companyId: user.companyId,
            type: input.type,
            partyId: input.partyId,
            date: preview.date,
            dateBs: preview.dateBs || null,
            dueDate: preview.dueDate,
            dueDateBs: preview.dueDateBs || null,
            referenceNo: preview.referenceNo,
            receivableAccountId: preview.receivableAccountId,
            subtotal: totals.subtotal,
            vatAmount: totals.vatAmount,
            total: totals.total,
            status: "draft",
            proformaId: sourceProformaId,
            salesOrderId: orderSource?.salesOrderId,
            stockDispatchId: input.stockDispatchId,
            originalInvoiceId: input.originalInvoiceId,
            returnReason: input.returnReason?.trim(),
            returnStockMode: input.returnStockMode,
            memo: input.memo,
            additionalNote: input.additionalNote,
            termsText: input.termsText,
            paymentMethodId: input.paymentMethodId,
            saleTypeId: input.saleTypeId,
            supplyType: input.supplyType ?? "domestic",
            supplyEvidenceReference: input.supplyEvidenceReference?.trim() || null,
            items: {
              create: preview.items.map((item: any) => ({
                originalLineId: item.originalLineId,
                itemId: item.itemId,
                description: item.description,
                qty: new Prisma.Decimal(item.qty),
                rate: new Prisma.Decimal(item.rate),
                amount: item.amount,
                adjustmentAmount: item.adjustmentAmount === undefined ? null : new Prisma.Decimal(item.adjustmentAmount),
                taxCodeId: item.taxCodeId,
                taxAmount: item.taxAmount,
                taxTreatmentSnapshot: item.taxTreatment ?? "unclassified",
                supplyCategorySnapshot: item.supplyCategory ?? null,
                warehouseId: item.warehouseId || null,
                binId: item.binId || null,
                batchNo: item.batchNo || null,
                lotNo: item.lotNo || null,
                expiryDate: item.expiryDate || null,
                expiryDateBs: item.expiryDateBs || null,
                serialNumbers: this.normalizeSerialNumbers(item.serialNumbers),
                taxes: item.taxBreakdown?.length
                  ? {
                    create: item.taxBreakdown.map((t: any) => ({
                      taxCodeId: t.taxCodeId,
                      taxAmount: t.taxAmount,
                      rateSnapshot: t.rateSnapshot ?? 0,
                      treatmentSnapshot: t.treatmentSnapshot ?? "standard",
                      nameSnapshot: t.nameSnapshot ?? null,
                      inputTaxAccountIdSnapshot: t.inputTaxAccountIdSnapshot ?? null,
                      outputTaxAccountIdSnapshot: t.outputTaxAccountIdSnapshot ?? null
                    }))
                  }
                  : undefined
              }))
            },
            sundries: {
              create: preview.sundries.map((s: any) => ({
                originalSundryId: s.originalSundryId,
                billSundryId: s.billSundryId,
                name: s.name,
                type: s.type,
                rate: s.rate ? new Prisma.Decimal(s.rate) : null,
                amount: s.amount,
                accountId: s.accountId
              }))
            }
          },
          include: { items: true, sundries: true }
        });
        if (idempotencyKey && requestHash) {
          await tx.apiIdempotency.create({
            data: {
              companyId: user.companyId,
              userId: user.sub,
              key: idempotencyKey,
              action: "invoice.createDraft",
              requestHash,
              responseJson: { invoiceId: invoice.id }
            }
          });
        }
        return invoice;
      };
      return await (orderSource ? save(orderSource.tx) : this.prisma.$transaction(save));
    } catch (e: any) {
      if ((sourceProformaId || idempotencyKey) && e?.code === "P2002") {
        if (sourceProformaId) {
          const existing = await this.prisma.invoice.findUnique({ where: { proformaId: sourceProformaId } });
          if (existing) return existing;
        }
        if (idempotencyKey) {
          const existingKey = await this.prisma.apiIdempotency.findUnique({
            where: { companyId_key_action: { companyId: user.companyId, key: idempotencyKey, action: "invoice.createDraft" } }
          });
          if (existingKey) {
            if (existingKey.requestHash && existingKey.requestHash !== requestHash) {
              throw new ConflictException("Idempotency key reused with different invoice data");
            }
            const response = existingKey.responseJson as { invoiceId?: string };
            const existing = response.invoiceId
              ? await this.prisma.invoice.findUnique({ where: { id: response.invoiceId } })
              : null;
            if (existing) return existing;
          }
        }
      }
      if (e instanceof ConflictException) throw e;
      throw new BadRequestException(e.message ?? "Failed to save draft");
    }
  }

  async deleteDraft(user: AuthUser, invoiceId: string) {
    return this.prisma.$transaction(async (tx) => {
      await lockCompanyPosting(tx, user.companyId);
      const invoice = await tx.invoice.findFirst({
        where: { id: invoiceId, companyId: user.companyId },
        select: { id: true, status: true, voucherId: true }
      });
      if (!invoice) {
        throw new NotFoundException("Invoice not found");
      }
      if (invoice.status !== "draft" || invoice.voucherId) throw new ForbiddenException("Only draft invoices can be deleted");
      await tx.invoice.delete({ where: { id: invoice.id } });
      return { id: invoice.id, deleted: true };
    });
  }

  async post(user: AuthUser, invoiceId: string) {
    return this.prisma.$transaction(async (tx) => {
      await lockCompanyPosting(tx, user.companyId);
      const invoice = await tx.invoice.findFirst({
        where: { id: invoiceId, companyId: user.companyId },
        include: { items: { include: { taxes: true } }, sundries: true }
      });
      if (!invoice) throw new NotFoundException("Invoice not found");
      if (invoice.status === "posted") return invoice;
      if (invoice.status !== "draft") throw new ForbiddenException("Only draft invoices can be posted");
      const partyId = invoice.partyId;
      if (!partyId) throw new BadRequestException("Select a customer before posting the invoice");
      if (invoice.type === "sales" && !invoice.paymentMethodId) {
        throw new BadRequestException("Select a payment method before posting the sales invoice");
      }

      const preview = await this.preview(user, {
        type: invoice.type as "sales" | "sales_return",
        partyId,
        date: invoice.date,
        dateBs: invoice.dateBs || undefined,
        dueDate: invoice.dueDate || undefined,
        dueDateBs: invoice.dueDateBs || undefined,
        originalInvoiceId: invoice.originalInvoiceId ?? undefined,
        stockDispatchId: invoice.stockDispatchId ?? undefined,
        returnReason: invoice.returnReason ?? undefined,
        returnStockMode: (invoice.returnStockMode ?? undefined) as ReturnStockMode | undefined,
        referenceNo: invoice.referenceNo || undefined,
        receivableAccountId: invoice.receivableAccountId ?? undefined,
        paymentMethodId: invoice.paymentMethodId,
        saleTypeId: invoice.saleTypeId,
        items: invoice.items.map((item) => ({
          ...item,
          originalLineId: item.originalLineId ?? undefined,
          itemId: item.itemId ?? undefined,
          description: item.description ?? undefined,
          qty: item.qty.toNumber(),
          rate: item.rate.toNumber(),
          adjustmentAmount: item.adjustmentAmount?.toNumber() ?? undefined,
          taxCodeId: item.taxCodeId ?? undefined,
          taxCodeIds: item.taxes.map((tax) => tax.taxCodeId)
        })),
        sundries: invoice.sundries.map((sundry) => ({
          ...sundry,
          billSundryId: sundry.billSundryId ?? undefined,
          type: sundry.type as "add" | "less",
          rate: sundry.rate?.toNumber(),
          amount: sundry.amount.toNumber()
        })),
        memo: invoice.memo || undefined,
        additionalNote: invoice.additionalNote || undefined
      }, { tx, checkStock: false });
      const voucherType = preview.voucherType;
      const debit = sumDecimals(preview.voucherLines, (line) => line.debit);
      const credit = sumDecimals(preview.voucherLines, (line) => line.credit);
      if (!debit.equals(credit)) throw new BadRequestException("Invoice is not balanced");
      const accountIds = [...new Set(preview.voucherLines.map((line) => line.accountId))];
      const accountCount = await tx.chartOfAccount.count({
        where: { companyId: user.companyId, id: { in: accountIds }, isActive: true, isPostable: true }
      });
      if (accountCount !== accountIds.length) throw new BadRequestException("Invoice contains an invalid posting account");

      const numberingCompany = await tx.company.findUnique({
        where: { id: user.companyId },
        select: {
          id: true,
          activeFiscalSessionId: true,
          lockDate: true,
          baseCurrency: true, name: true, address: true, panNumber: true, vatNumber: true, taxRegistrationStatus: true, vatEffectiveDate: true,
          invoicePrefix: true,
          invoiceSuffix: true,
          nextInvoiceNumber: true,
          salesReturnPrefix: true,
          salesReturnSuffix: true,
          nextSalesReturnNumber: true,
        },
      });
      if (!numberingCompany) throw new NotFoundException("Company not found");

      const activeSession = numberingCompany.activeFiscalSessionId
        ? await tx.fiscalSession.findFirst({
            where: { id: numberingCompany.activeFiscalSessionId, companyId: user.companyId },
          })
        : null;
      if (numberingCompany.lockDate && invoice.date <= numberingCompany.lockDate) {
        throw new BadRequestException("Invoice date is locked");
      }
      if (activeSession && (activeSession.isLocked || invoice.date < activeSession.startDate || invoice.date > activeSession.endDate)) {
        throw new BadRequestException("Invoice date must be in the unlocked active fiscal session");
      }
      const isSalesReturn = invoice.type === "sales_return";
      const inventorySettings = await this.getInventorySettings(user.companyId, tx);
      const itemIds = [...new Set(invoice.items.map((line) => line.itemId).filter((id): id is string => Boolean(id)))];
      const catalog = await tx.item.findMany({ where: { companyId: user.companyId, id: { in: itemIds } } });
      if (!isSalesReturn) {
        for (const item of catalog) requireImportedGoodsHsCode(item);
      }
      const trackedItems = new Set(catalog.filter((item) => item.trackInventory && item.type !== "services").map((item) => item.id));
      const stockItems = invoice.items.filter((item) => item.itemId && trackedItems.has(item.itemId));
      const dispatches = !isSalesReturn && (invoice.stockDispatchId || invoice.salesOrderId)
        ? await tx.stockDispatch.findMany({
          where: {
            companyId: user.companyId,
            status: "posted",
            ...(invoice.stockDispatchId ? { id: invoice.stockDispatchId } : { salesOrderId: invoice.salesOrderId })
          },
          include: { lines: true, invoice: { select: { id: true, status: true } } }
        }) : [];
      const dispatchLines = dispatches.flatMap((dispatch) => dispatch.lines);
      if (invoice.stockDispatchId && !dispatches.length) throw new BadRequestException("Linked dispatch is unavailable");
      if (dispatches.some((dispatch) => dispatch.customerId !== partyId || dispatch.date > invoice.date ||
          (dispatch.invoice && dispatch.invoice.id !== invoice.id && dispatch.invoice.status === "posted"))) {
        throw new BadRequestException("Linked dispatch has already been invoiced or does not match the invoice customer and date");
      }
      if (invoice.stockDispatchId && dispatches[0]?.salesOrderId) {
        const orderInvoice = await tx.invoice.findFirst({
          where: { companyId: user.companyId, salesOrderId: dispatches[0].salesOrderId, status: "posted" },
          select: { id: true }
        });
        if (orderInvoice) throw new BadRequestException("The linked sales order is already invoiced");
      }
      if (dispatches.length) requireMatchingFulfillment(stockItems, dispatchLines, "stock dispatch");
      if (isSalesReturn && invoice.returnStockMode === "physical" && !inventorySettings.inventoryTrackingEnabled) {
        throw new BadRequestException("Inventory tracking must be enabled before restocking goods");
      }
      const sourceLineSnapshots = isSalesReturn ? await tx.invoiceItem.findMany({
        where: { invoiceId: invoice.originalInvoiceId!, id: { in: invoice.items.flatMap((line) => line.originalLineId ? [line.originalLineId] : []) } },
        select: { id: true, itemSnapshot: true }
      }) : [];
      const issuerSnapshot = preview.originalIssuer ?? identitySnapshot(numberingCompany);
      const issuerVatEffectiveDateValue = issuerSnapshot && typeof issuerSnapshot === "object" && !Array.isArray(issuerSnapshot)
        ? (issuerSnapshot as Record<string, unknown>).vatEffectiveDate : null;
      const issuerVatEffectiveDateSnapshot = issuerVatEffectiveDateValue instanceof Date
        ? issuerVatEffectiveDateValue
        : typeof issuerVatEffectiveDateValue === "string" && Number.isFinite(Date.parse(issuerVatEffectiveDateValue))
          ? new Date(issuerVatEffectiveDateValue) : numberingCompany.vatEffectiveDate;
      const documentCurrency = preview.originalCurrency ?? numberingCompany.baseCurrency;
      if (!isSalesReturn) {
        const customerTerms = await tx.party.findFirst({
          where: { id: partyId, companyId: user.companyId },
          select: { creditLimit: true }
        });
        if (customerTerms?.creditLimit) {
          const receivableLines = await tx.voucherLine.findMany({
            where: {
              companyId: user.companyId,
              partyId,
              voucher: { status: "posted" },
              account: { controlPurpose: "trade_receivable" }
            },
            select: { debit: true, credit: true }
          });
          const existingExposure = receivableLines.reduce(
            (sum, line) => sum.add(line.debit).sub(line.credit),
            new Prisma.Decimal(0)
          );
          const proposedExposure = existingExposure.add(preview.totals.total);
          if (proposedExposure.gt(customerTerms.creditLimit)) {
            throw new BadRequestException(
              `Credit limit exceeded: exposure ${proposedExposure.toFixed(2)} exceeds limit ${customerTerms.creditLimit.toFixed(2)}`
            );
          }
        }
      }
      let dueDate = isSalesReturn ? undefined : invoice.dueDate ?? undefined;
      let dueDateBs = isSalesReturn ? undefined : invoice.dueDateBs ?? undefined;
      if (!isSalesReturn && !dueDate) {
        const customerTerms = await tx.party.findFirst({
          where: { id: partyId, companyId: user.companyId }, select: { creditDays: true }
        });
        dueDate = deriveDueDate(invoice.date, customerTerms?.creditDays);
        if (dueDate) dueDateBs = adToBsDate(dueDate);
      }
      if (dueDate && dueDate < invoice.date) throw new BadRequestException("Invoice due date cannot be before the invoice date");
      if (!isSalesReturn && preview.totals.vatAmount.gt(0)) {
        if (!isCompanyVatRegistered(numberingCompany.taxRegistrationStatus)) throw new BadRequestException("A VAT-registered company is required to issue an invoice with VAT");
        if (!numberingCompany.address?.trim() || !("address" in (preview.partySnapshot as object)) ||
            !(preview.partySnapshot as { address?: string }).address?.trim()) {
          throw new BadRequestException("Enter the company and customer billing addresses before issuing a full tax invoice");
        }
        validateRegistrationIdentifiers({
          status: numberingCompany.taxRegistrationStatus, panNumber: numberingCompany.panNumber,
          vatNumber: numberingCompany.vatNumber, label: "Issuing company"
        });
        const buyer = await tx.party.findFirst({
          where: { id: partyId, companyId: user.companyId },
          select: { taxRegistrationStatus: true, panNumber: true, vatNumber: true }
        });
        if (!buyer) throw new BadRequestException("Invoice customer is unavailable");
        validateRegistrationIdentifiers({
          status: buyer.taxRegistrationStatus, panNumber: buyer.panNumber, vatNumber: buyer.vatNumber, label: "Customer"
        });
      }

      const sessionSequence = isSalesReturn
        ? activeSession?.nextSalesReturnNumber
        : activeSession?.nextInvoiceNumber;
      const companySequence = isSalesReturn
        ? numberingCompany.nextSalesReturnNumber
        : numberingCompany.nextInvoiceNumber;
      const sequence = sessionSequence ?? companySequence;
      const prefix = isSalesReturn
        ? activeSession?.salesReturnPrefix || numberingCompany.salesReturnPrefix
        : activeSession?.invoicePrefix || numberingCompany.invoicePrefix;
      const configuredSuffix = isSalesReturn
        ? activeSession?.salesReturnSuffix || numberingCompany.salesReturnSuffix
        : activeSession?.invoiceSuffix || numberingCompany.invoiceSuffix;
      const suffix = activeSession
        ? normalizeFiscalYearSuffix(configuredSuffix, activeSession.startDate, activeSession.endDate) || ""
        : configuredSuffix || "";
      const formattedPrefix = prefix ? (prefix.endsWith("-") ? prefix : `${prefix}-`) : "";
      const formattedSuffix = suffix ? (suffix.startsWith("-") ? suffix : `-${suffix}`) : "";
      const voucherNumber = `${formattedPrefix}${sequence}${formattedSuffix}`;

      const voucher = await tx.voucher.create({
        data: {
          companyId: user.companyId,
          voucherType,
          status: VoucherStatus.posted,
          voucherDate: invoice.date,
          voucherDateBs: invoice.dateBs,
          partyId,
          referenceNo: invoice.referenceNo,
          partySnapshot: preview.partySnapshot,
          issuerSnapshot,
          documentCurrency,
          memo: preview.memo || `Invoice ${invoice.id}`,
          additionalNote: preview.additionalNote,
          postedAt: new Date(),
          postedByUserId: user.sub,
          voucherNumber,
          fiscalSessionId: activeSession?.id,
          lines: {
            create: preview.voucherLines.map((l, idx) => ({
              companyId: user.companyId,
              lineNo: idx + 1,
              accountId: l.accountId,
              partyId: l.partyId,
              description: l.description,
              debit: l.debit,
              credit: l.credit,
              taxCodeId: l.taxCodeId,
              taxAmount: l.taxAmount || new Prisma.Decimal(0)
            }))
          }
        }
      });

      const postedParty = await tx.party.findFirst({ where: { companyId: user.companyId, id: partyId }, select: {
        taxRegistrationStatus: true, panNumber: true, vatNumber: true
      } });
      const issuerTaxSnapshot = preview.originalIssuer && typeof preview.originalIssuer === "object" && !Array.isArray(preview.originalIssuer)
        ? preview.originalIssuer as Record<string, unknown>
        : numberingCompany;
      const partyTaxSnapshot = preview.partySnapshot && typeof preview.partySnapshot === "object" && !Array.isArray(preview.partySnapshot)
        ? preview.partySnapshot as Record<string, unknown>
        : postedParty;
      const vatRows = preview.items.flatMap((item) => item.taxBreakdown.map((tax) => ({
        companyId: user.companyId, voucherId: voucher.id, partyId, date: invoice.date,
        type: "sales", taxCodeId: tax.taxCodeId,
        rateSnapshot: tax.rateSnapshot ?? new Prisma.Decimal(0),
        treatmentSnapshot: tax.treatmentSnapshot ?? "standard",
        supplyCategorySnapshot: item.supplyCategory ?? null,
        taxCodeNameSnapshot: tax.nameSnapshot ?? null,
        inputTaxAccountIdSnapshot: tax.inputTaxAccountIdSnapshot ?? null,
        outputTaxAccountIdSnapshot: tax.outputTaxAccountIdSnapshot ?? null,
        companyTaxRegistrationStatusSnapshot: String(issuerTaxSnapshot.taxRegistrationStatus ?? "unknown"),
        companyVatEffectiveDateSnapshot: issuerVatEffectiveDateSnapshot,
        partyTaxRegistrationStatusSnapshot: String(partyTaxSnapshot?.taxRegistrationStatus ?? "unknown"),
        companyPanNumberSnapshot: typeof issuerTaxSnapshot.panNumber === "string" ? issuerTaxSnapshot.panNumber : null,
        companyVatNumberSnapshot: typeof issuerTaxSnapshot.vatNumber === "string" ? issuerTaxSnapshot.vatNumber : null,
        partyPanNumberSnapshot: typeof partyTaxSnapshot?.panNumber === "string" ? partyTaxSnapshot.panNumber : null,
        partyVatNumberSnapshot: typeof partyTaxSnapshot?.vatNumber === "string" ? partyTaxSnapshot.vatNumber : null,
        transactionTypeSnapshot: preview.supplyTypeSnapshot,
        evidenceReferenceSnapshot: preview.supplyEvidenceReferenceSnapshot,
        evidenceDateSnapshot: null,
        inputVatCharged: false,
        nonRecoverableVatAmount: new Prisma.Decimal(0),
        taxableAmount: isSalesReturn ? item.amount.neg() : item.amount,
        vatAmount: isSalesReturn ? tax.taxAmount.neg() : tax.taxAmount
      })));
      const classifiedSalesRows = preview.voucherType === "sales_invoice" || preview.voucherType === "sales_return"
        ? preview.items.filter((item) => !item.taxBreakdown.length).map((item) => ({
          companyId: user.companyId, voucherId: voucher.id, partyId, date: invoice.date,
          type: "sales", taxCodeId: null, rateSnapshot: null,
          treatmentSnapshot: item.taxTreatment ?? "unclassified",
          supplyCategorySnapshot: item.supplyCategory ?? null,
          taxCodeNameSnapshot: null, inputTaxAccountIdSnapshot: null, outputTaxAccountIdSnapshot: null,
          companyTaxRegistrationStatusSnapshot: String(issuerTaxSnapshot.taxRegistrationStatus ?? "unknown"),
          companyVatEffectiveDateSnapshot: issuerVatEffectiveDateSnapshot,
          partyTaxRegistrationStatusSnapshot: String(partyTaxSnapshot?.taxRegistrationStatus ?? "unknown"),
          companyPanNumberSnapshot: typeof issuerTaxSnapshot.panNumber === "string" ? issuerTaxSnapshot.panNumber : null,
          companyVatNumberSnapshot: typeof issuerTaxSnapshot.vatNumber === "string" ? issuerTaxSnapshot.vatNumber : null,
          partyPanNumberSnapshot: typeof partyTaxSnapshot?.panNumber === "string" ? partyTaxSnapshot.panNumber : null,
          partyVatNumberSnapshot: typeof partyTaxSnapshot?.vatNumber === "string" ? partyTaxSnapshot.vatNumber : null,
          transactionTypeSnapshot: preview.supplyTypeSnapshot,
          evidenceReferenceSnapshot: preview.supplyEvidenceReferenceSnapshot,
          evidenceDateSnapshot: null, inputVatCharged: false,
          nonRecoverableVatAmount: new Prisma.Decimal(0),
          taxableAmount: isSalesReturn ? item.amount.neg() : item.amount,
          vatAmount: new Prisma.Decimal(0)
        }))
        : [];
      const allVatRows = [...vatRows, ...classifiedSalesRows];
      if (allVatRows.length) await tx.vatRegisterLine.createMany({ data: allVatRows });

      await tx.company.update({
        where: { id: numberingCompany.id },
        data: isSalesReturn
          ? { nextSalesReturnNumber: sequence + 1 }
          : { nextInvoiceNumber: sequence + 1 },
      });
      if (activeSession) {
        await tx.fiscalSession.update({
          where: { id: activeSession.id },
          data: isSalesReturn
            ? { nextSalesReturnNumber: sequence + 1 }
            : { nextInvoiceNumber: sequence + 1 },
        });
      }

      const stockLedgerData: Prisma.StockLedgerCreateManyInput[] = [];
      for (const item of invoice.items) {
        if (!inventorySettings.inventoryTrackingEnabled || dispatches.length || (isSalesReturn && invoice.returnStockMode !== "physical")) continue;
        if (!item.itemId) continue;
        const isOut = invoice.type === "sales";
        const isIn = invoice.type === "sales_return";

        const qty = item.qty.toNumber ? item.qty.toNumber() : Number(item.qty);
        const rate = item.rate.toNumber ? item.rate.toNumber() : Number(item.rate);
        const qtyDecimal = new Prisma.Decimal(qty);

        // Check if this item is a kit — if so, do hybrid stock fulfillment
        const itemRecord = await tx.item.findUnique({
          where: { id: item.itemId },
          include: {
            components: {
              include: {
                component: {
                  select: {
                    id: true,
                    name: true,
                    type: true,
                    trackInventory: true,
                    isSerialized: true,
                    tracksBatch: true,
                    tracksLot: true,
                    tracksExpiry: true
                  }
                }
              }
            }
          }
        });
        if (!itemRecord || (itemRecord as any).type === "services" || itemRecord.trackInventory === false) continue;
        const scope = await this.normalizeInventoryLine(tx, user.companyId, inventorySettings, itemRecord, {
          itemId: item.itemId,
          qty,
          rate,
          warehouseId: item.warehouseId,
          binId: item.binId,
          batchNo: item.batchNo,
          lotNo: item.lotNo,
          expiryDate: item.expiryDate,
          expiryDateBs: item.expiryDateBs,
          serialNumbers: item.serialNumbers
        }, qtyDecimal);

        if (isOut && scope.expiryDate && scope.expiryDate < invoice.date) {
          throw new BadRequestException(`Expired inventory cannot be sold: ${itemRecord.name}`);
        }
        if (isOut && !inventorySettings.allowNegativeStock) {
          const available = await this.getScopedStock(tx, user.companyId, item.itemId, scope);
          if (available.sub(qtyDecimal).lt(0)) {
            throw new BadRequestException(`Insufficient stock for ${itemRecord.name}`);
          }
        }

        // Helper to compute Moving Average Cost (MAC)
        const computeMAC = async (targetItemId: string) => {
          const allEntries = await tx.stockLedger.findMany({
            where: { companyId: user.companyId, itemId: targetItemId },
            select: { qtyIn: true, qtyOut: true, amount: true }
          });
          let totalQty = 0;
          let totalValue = 0;
          for (const entry of allEntries) {
            const qIn = Number(entry.qtyIn || 0);
            const qOut = Number(entry.qtyOut || 0);
            const amt = Number(entry.amount || 0);
            if (qIn > 0) { totalQty += qIn; totalValue += amt; }
            if (qOut > 0) { totalQty -= qOut; totalValue -= amt; }
          }
          return {
            stock: totalQty,
            avgCost: totalQty > 0 ? (totalValue / totalQty) : 0
          };
        };

        if (itemRecord?.isKit && itemRecord.components.length > 0 && isOut) {
          // Smart Hybrid Kit Fulfillment
          const kitMac = await computeMAC(item.itemId);
          const currentKitStock = kitMac.stock;

          let qtyToDeductKit = 0;
          let qtyToExplode = qty;

          if (currentKitStock > 0) {
            qtyToDeductKit = Math.min(currentKitStock, qty);
            qtyToExplode = qty - qtyToDeductKit;
          }

          if (qtyToDeductKit > 0) {
            const kitCost = await this.inventory.consumeInventoryCost(tx, {
              companyId: user.companyId,
              itemId: item.itemId,
              qty: new Prisma.Decimal(qtyToDeductKit),
              costingMethod: inventorySettings.costingMethod,
              allowNegative: inventorySettings.allowNegativeStock,
              warehouseId: scope.warehouseId,
              binId: scope.binId,
              batchNo: scope.batchNo,
              lotNo: scope.lotNo,
              expiryDate: scope.expiryDate,
              excludeExpired: itemRecord?.tracksExpiry === true || Boolean(scope.expiryDate),
              excludeBlocked: itemRecord?.tracksBatch === true || itemRecord?.tracksLot === true || itemRecord?.tracksExpiry === true,
              movementDate: invoice.date
            });
            stockLedgerData.push({
              companyId: user.companyId,
              itemId: item.itemId,
              date: invoice.date,
              voucherId: voucher.id,
              sourceDocumentType: "invoice",
              sourceDocumentId: invoice.id,
              sourceDocumentLineId: item.id,
              warehouseId: scope.warehouseId,
              binId: scope.binId,
              qtyIn: 0,
              qtyOut: qtyToDeductKit,
              rate: kitCost.unitCost,
              amount: kitCost.amount,
              batchNo: scope.batchNo,
              lotNo: scope.lotNo,
              expiryDate: scope.expiryDate,
              expiryDateBs: scope.expiryDateBs
            });
          }

          if (qtyToExplode > 0) {
            // Auto-explode the remaining required quantity
            for (const comp of itemRecord.components) {
              if (
                comp.component?.isSerialized ||
                comp.component?.tracksBatch ||
                comp.component?.tracksLot ||
                comp.component?.tracksExpiry
              ) {
                throw new BadRequestException(
                  `Kit component "${comp.component.name}" requires tracking selection. Assemble the kit before selling it.`
                );
              }
              const compQty = Number(comp.qty) * qtyToExplode;
              const compCost = await this.inventory.consumeInventoryCost(tx, {
                companyId: user.companyId,
                itemId: comp.componentId,
                qty: new Prisma.Decimal(compQty),
                costingMethod: inventorySettings.costingMethod,
                allowNegative: inventorySettings.allowNegativeStock,
                movementDate: invoice.date
              });

              stockLedgerData.push({
                companyId: user.companyId,
                itemId: comp.componentId,
                date: invoice.date,
                voucherId: voucher.id,
                sourceDocumentType: "invoice",
                sourceDocumentId: invoice.id,
              sourceDocumentLineId: item.id,
                qtyIn: 0,
                qtyOut: compQty,
                rate: compCost.unitCost,
                amount: compCost.amount
              });
            }
          }
        } else {
          // Standard item (or INBOUND Kit)
          let finalRate = 0;
          let finalAmount = 0;
          if (isIn) {
            const sourceMovements = await tx.stockLedger.findMany({
              where: {
                companyId: user.companyId,
                sourceDocumentType: "invoice",
                sourceDocumentId: invoice.originalInvoiceId!,
                qtyOut: { gt: 0 },
                OR: [
                  { sourceDocumentLineId: item.originalLineId },
                  { sourceDocumentLineId: null, itemId: item.itemId }
                ]
              }
            });
            if (!sourceMovements.length || sourceMovements.some((movement) => movement.itemId !== item.itemId)) {
              throw new BadRequestException("Original stock cost is unavailable for this line");
            }
            const originalQty = sumDecimals(sourceMovements, (movement) => movement.qtyOut);
            const originalCost = sumDecimals(sourceMovements, (movement) => movement.amount);
            finalRate = originalCost.div(originalQty).toNumber();
            finalAmount = originalCost.mul(qtyDecimal).div(originalQty).toDecimalPlaces(2).toNumber();
          }

          if (isOut) {
            const cost = await this.inventory.consumeInventoryCost(tx, {
              companyId: user.companyId,
              itemId: item.itemId,
              qty: qtyDecimal,
              costingMethod: inventorySettings.costingMethod,
              allowNegative: inventorySettings.allowNegativeStock,
              warehouseId: scope.warehouseId,
              binId: scope.binId,
              batchNo: scope.batchNo,
              lotNo: scope.lotNo,
              expiryDate: scope.expiryDate,
              excludeExpired: itemRecord?.tracksExpiry === true || Boolean(scope.expiryDate),
              excludeBlocked: itemRecord?.tracksBatch === true || itemRecord?.tracksLot === true || itemRecord?.tracksExpiry === true,
              movementDate: invoice.date
            });
            finalRate = Number(cost.unitCost.toString());
            finalAmount = Number(cost.amount.toString());
          }

          stockLedgerData.push({
            companyId: user.companyId,
            itemId: item.itemId,
            date: invoice.date,
            voucherId: voucher.id,
            sourceDocumentType: "invoice",
            sourceDocumentId: invoice.id,
              sourceDocumentLineId: item.id,
            warehouseId: scope.warehouseId,
            binId: scope.binId,
            qtyIn: isIn ? qty : 0,
            qtyOut: isOut ? qty : 0,
            rate: finalRate,
            amount: finalAmount,
            batchNo: scope.batchNo,
            lotNo: scope.lotNo,
            expiryDate: scope.expiryDate,
            expiryDateBs: scope.expiryDateBs
          });
        }

        if (scope.serialNumbers.length) {
          if (isOut) {
            const serialRows = await this.ensureSerialsAvailable(
              tx,
              user.companyId,
              item.itemId,
              scope.serialNumbers,
              scope
            );
            await tx.serialNumber.updateMany({
              where: { id: { in: serialRows.map((serial) => serial.id) } },
              data: { status: "sold", salesInvoiceId: invoice.id }
            });
          } else if (isIn) {
            const existing = await tx.serialNumber.findMany({
              where: {
                companyId: user.companyId,
                itemId: item.itemId,
                serialNo: { in: scope.serialNumbers }
              },
              select: { id: true, serialNo: true, status: true, salesInvoiceId: true }
            });
            if (existing.length !== scope.serialNumbers.length ||
                existing.some((serial) => serial.status !== "sold" || serial.salesInvoiceId !== invoice.originalInvoiceId)) {
              throw new BadRequestException("The original invoice must still own each returned serial number");
            }
            if (existing.length) {
              await tx.serialNumber.updateMany({
                where: { id: { in: existing.map((serial) => serial.id) } },
                data: {
                  status: "available",
                  warehouseId: scope.warehouseId,
                  binId: scope.binId,
                  salesInvoiceId: null
                }
              });
            }

          }
        }
      }

      if (stockLedgerData.length > 0) {
        for (const row of stockLedgerData) {
          const ledger = await tx.stockLedger.create({ data: row });
          const qtyIn = new Prisma.Decimal(String(row.qtyIn ?? 0));
          if (qtyIn.gt(0)) {
            const amount = new Prisma.Decimal(String(row.amount ?? 0));
            const movementDate = row.date instanceof Date ? row.date : new Date(row.date);
            const expiryDate = row.expiryDate
              ? row.expiryDate instanceof Date ? row.expiryDate : new Date(row.expiryDate)
              : null;
            await this.inventory.receiveInventoryLayer(tx, {
              companyId: user.companyId,
              itemId: row.itemId,
              qty: qtyIn,
              unitCost: qtyIn.gt(0) ? amount.div(qtyIn) : new Prisma.Decimal(0),
              date: movementDate,
              sourceLedgerId: ledger.id,
              sourceVoucherId: voucher.id,
              sourceType: invoice.type === "sales_return" ? "sales_return" : "invoice",
              warehouseId: row.warehouseId ?? null,
              binId: row.binId ?? null,
              batchNo: row.batchNo ?? null,
              lotNo: row.lotNo ?? null,
              expiryDate,
              expiryDateBs: row.expiryDateBs ?? null
            });
          }
        }
      }

      const originalCostPosting = isSalesReturn ? await tx.voucherLine.findFirst({
        where: {
          companyId: user.companyId,
          voucher: { invoice: { id: invoice.originalInvoiceId! } },
          description: "Cost of goods sold",
          debit: { gt: 0 }
        },
        select: { accountId: true }
      }) : null;
      const costMovements = [
        ...stockLedgerData.map((row) => ({ itemId: row.itemId, amount: new Prisma.Decimal(String(row.amount ?? 0)) })),
        ...dispatchLines
      ].filter((row) => row.amount.gt(0));
      if (costMovements.length && (!isSalesReturn || originalCostPosting)) {
        const costAccount = await tx.chartOfAccount.findFirst({
          where: {
            companyId: user.companyId, type: "expense", isActive: true, isPostable: true,
            ...(originalCostPosting ? { id: originalCostPosting.accountId } : { code: "5110" })
          },
          select: { id: true }
        });
        if (!costAccount) throw new BadRequestException("Configure a posting account for cost of goods sold");
        const assetTotals = new Map<string, Prisma.Decimal>();
        for (const movement of costMovements) {
          const item = catalog.find((entry) => entry.id === movement.itemId) ?? await tx.item.findFirst({
            where: { companyId: user.companyId, id: movement.itemId }
          });
          const accountId = await this.inventory.resolveInventoryAssetAccountId(user.companyId, item, tx);
          assetTotals.set(accountId, (assetTotals.get(accountId) ?? new Prisma.Decimal(0)).add(movement.amount.toDecimalPlaces(2)));
        }
        let lineNo = preview.voucherLines.length + 1;
        const costTotal = sumDecimals([...assetTotals.values()], (amount) => amount);
        await tx.voucherLine.createMany({
          data: [
            {
              companyId: user.companyId, voucherId: voucher.id, accountId: costAccount.id, lineNo: lineNo++,
              description: "Cost of goods sold", debit: isSalesReturn ? 0 : costTotal, credit: isSalesReturn ? costTotal : 0
            },
            ...[...assetTotals].map(([accountId, amount]) => ({
              companyId: user.companyId, voucherId: voucher.id, accountId, lineNo: lineNo++,
              description: "Inventory cost", debit: isSalesReturn ? amount : 0, credit: isSalesReturn ? 0 : amount
            }))
          ]
        });
      }

      for (const [index, item] of invoice.items.entries()) {
        const calculated = preview.items[invoice.type === "sales_return"
          ? preview.items.findIndex((line) => line.originalLineId === item.originalLineId)
          : index];
        await tx.invoiceItem.update({
          where: { id: item.id },
          data: {
            amount: calculated.amount,
            itemSnapshot: sourceLineSnapshots.find((entry) => entry.id === item.originalLineId)?.itemSnapshot
              ?? (() => { const entry = catalog.find((row) => row.id === item.itemId); return entry ? itemSnapshot(entry) : undefined; })(),
            taxAmount: calculated.taxAmount,
            taxes: { deleteMany: {}, create: calculated.taxBreakdown }
          }
        });
      }
      if (isSalesReturn) {
        for (const sundry of invoice.sundries) {
          const calculated = preview.sundries.find((entry) =>
            "originalSundryId" in entry && entry.originalSundryId === sundry.originalSundryId);
          if (calculated) await tx.invoiceSundry.update({ where: { id: sundry.id }, data: { amount: calculated.amount } });
        }
      }

      return tx.invoice.update({
        where: { id: invoice.id },
        data: {
          status: "posted",
          subtotal: preview.totals.subtotal,
          partySnapshot: preview.partySnapshot,
          issuerSnapshot,
          documentCurrency,
          vatAmount: preview.totals.vatAmount,
          total: preview.totals.total,
          dueDate: dueDate ?? null,
          dueDateBs: dueDateBs ?? null,
          voucherId: voucher.id,
          invoiceNo: voucherNumber
        }
      });
    });
  }

  async void(user: AuthUser, invoiceId: string) {
    await this.prisma.$transaction(async (tx) => {
      await lockCompanyPosting(tx, user.companyId);
      const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, companyId: user.companyId } });
      if (!invoice) throw new NotFoundException("Invoice not found");
      if (invoice.status !== "posted" || !invoice.voucherId) {
        throw new ForbiddenException("Only posted invoices can be voided");
      }
      const voucherId = invoice.voucherId;
      const linkedReturn = await tx.invoice.findFirst({
        where: { companyId: user.companyId, originalInvoiceId: invoice.id, status: "posted" }, select: { id: true }
      });
      if (linkedReturn) throw new ConflictException("Reverse the linked sales returns before voiding the original sale");
      const stockMovement = await tx.stockLedger.findFirst({ where: { voucherId }, select: { id: true } });
      if (stockMovement) throw new ConflictException("Voiding a document with stock movements requires an inventory reversal");
      await tx.voucher.update({
        where: { id: voucherId },
        data: { status: VoucherStatus.void, voidedAt: new Date(), voidedByUserId: user.sub }
      });

      await tx.invoice.update({
        where: { id: invoice.id },
        data: { status: "void" }
      });
    });

    return { success: true };
  }

  async list(user: AuthUser, filters: { type?: string; status?: string; partyId?: string; q?: string; from?: Date; to?: Date; skip?: number; take?: number }) {
    const where: Prisma.InvoiceWhereInput = { companyId: user.companyId };
    if (filters.partyId) where.partyId = filters.partyId;
    if (filters.type) where.type = filters.type;
    if (filters.status) where.status = filters.status;
    if (filters.from || filters.to) {
      where.date = {};
      if (filters.from) (where.date as Prisma.DateTimeFilter).gte = filters.from;
      if (filters.to) (where.date as Prisma.DateTimeFilter).lte = filters.to;
    }

    if (filters.q) {
      where.OR = [
        { invoiceNo: { contains: filters.q, mode: "insensitive" } },
        { referenceNo: { contains: filters.q, mode: "insensitive" } },
        { memo: { contains: filters.q, mode: "insensitive" } },
        { additionalNote: { contains: filters.q, mode: "insensitive" } },
        { party: { name: { contains: filters.q, mode: "insensitive" } } }
      ];
    }

    return this.prisma.invoice.findMany({
      where,
      include: {
        party: {
          select: { id: true, name: true, panNumber: true, vatNumber: true }
        },
        items: {
          include: {
            item: { select: { id: true, name: true } }
          }
        },
        voucher: {
          select: { memo: true, referenceNo: true, additionalNote: true, postedAt: true }
        }
      },
      orderBy: { date: "desc" },
      skip: filters.skip || 0,
      take: filters.take || 50
    });
  }

  async getById(user: AuthUser, invoiceId: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, companyId: user.companyId },
      include: {
        party: { select: { id: true, name: true, email: true, phone: true, address: true, panNumber: true, vatNumber: true } },
        originalInvoice: { select: { id: true, invoiceNo: true, date: true, dateBs: true } },
        voucher: {
          select: {
            voucherNumber: true, postedAt: true,
            referenceNo: true,
            party: { select: { id: true, name: true } },
          },
        },
        paymentMethod: { select: { id: true, name: true } },
        saleType: { select: { id: true, name: true } },
        items: {
          include: {
            item: { select: { id: true, name: true, hsCode: true, productType: true, size: true, model: true, brand: true, unit: true, type: true, trackInventory: true, isSerialized: true } },
            returnLines: { where: { invoice: { companyId: user.companyId, status: "posted" } }, select: { qty: true } },
            taxes: { include: { taxCode: true } }
          }
        },
        sundries: { include: { billSundry: { select: { name: true } } } }
      }
    });
    if (!invoice) throw new NotFoundException("Invoice not found");
    return {
      ...invoice,
      invoiceNumber: invoice.invoiceNo || invoice.voucher?.voucherNumber || null,
      referenceNo: invoice.referenceNo || invoice.voucher?.referenceNo || null,
      partyName: invoice.party?.name || invoice.voucher?.party?.name || null,
      sundries: invoice.sundries.map((sundry) => ({
        ...sundry,
        name: sundry.billSundry?.name ?? sundry.name
      })),
      items: invoice.items.map(({ returnLines, ...it }) => ({
        ...it,
        returnedQty: sumDecimals(returnLines, (line) => line.qty),
        returnableQty: it.qty.sub(sumDecimals(returnLines, (line) => line.qty)),
        itemName: it.item?.name ?? undefined,
        hsCode: it.item?.hsCode ?? undefined,
        taxBreakdown: it.taxes?.map((t: any) => ({
          taxCodeId: t.taxCodeId,
          name: t.nameSnapshot ?? t.taxCode?.name,
          rate: t.rateSnapshot ?? t.taxCode?.rate,
          treatment: t.treatmentSnapshot,
          taxAmount: t.taxAmount
        }))
      }))
    };
  }

  async updateDraft(
    user: AuthUser,
    id: string,
    input: InvoiceDraftInput
  ) {
    return this.prisma.$transaction(async (tx) => {
      await lockCompanyPosting(tx, user.companyId);
      const existing = await tx.invoice.findFirst({ where: { id, companyId: user.companyId } });
      if (!existing) throw new NotFoundException("Invoice not found");
      if (existing.status !== "draft") throw new ForbiddenException("Only draft invoices can be updated");
      if (existing.type !== input.type) throw new BadRequestException("The invoice type cannot be changed");
      if (existing.salesOrderId && existing.partyId !== input.partyId) {
        throw new BadRequestException("The customer must match the linked sales order");
      }
      const preview = await this.preview(user, {
        ...input, stockDispatchId: input.stockDispatchId ?? existing.stockDispatchId ?? undefined
      }, { tx, checkStock: false });
      const totals = preview.totals;
      // Clear old items and sundries
      await tx.invoiceItemTax.deleteMany({ where: { invoiceItem: { invoiceId: id } } });
      await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
      await tx.invoiceSundry.deleteMany({ where: { invoiceId: id } });

      return await tx.invoice.update({
        where: { id },
        data: {
          type: input.type,
          supplyType: input.supplyType ?? "domestic",
          supplyEvidenceReference: input.supplyEvidenceReference?.trim() || null,
          originalInvoiceId: input.originalInvoiceId ?? null,
          stockDispatchId: input.stockDispatchId ?? existing.stockDispatchId,
          returnReason: input.returnReason?.trim() ?? null,
          returnStockMode: input.returnStockMode ?? null,
          partyId: input.partyId,
          date: preview.date,
          dateBs: preview.dateBs || null,
          dueDate: preview.dueDate,
          dueDateBs: preview.dueDateBs || null,
          referenceNo: preview.referenceNo,
          receivableAccountId: preview.receivableAccountId,
          subtotal: totals.subtotal,
          vatAmount: totals.vatAmount,
          total: totals.total,
          memo: input.memo,
          additionalNote: input.additionalNote,
          termsText: input.termsText,
          paymentMethodId: input.paymentMethodId,
          saleTypeId: input.saleTypeId,
          items: {
            create: preview.items.map((item: any) => ({
              originalLineId: item.originalLineId || null,
              itemId: item.itemId,
              description: item.description,
              qty: new Prisma.Decimal(item.qty),
              rate: new Prisma.Decimal(item.rate),
              amount: item.amount,
              adjustmentAmount: item.adjustmentAmount === undefined ? null : new Prisma.Decimal(item.adjustmentAmount),
              taxCodeId: item.taxCodeId,
              taxAmount: item.taxAmount,
              warehouseId: item.warehouseId || null,
              binId: item.binId || null,
              batchNo: item.batchNo || null,
              lotNo: item.lotNo || null,
              expiryDate: item.expiryDate || null,
              expiryDateBs: item.expiryDateBs || null,
              serialNumbers: this.normalizeSerialNumbers(item.serialNumbers),
              taxes: item.taxBreakdown?.length
                ? {
                  create: item.taxBreakdown.map((t: any) => ({
                    taxCodeId: t.taxCodeId,
                    taxAmount: t.taxAmount,
                    rateSnapshot: t.rateSnapshot ?? 0,
                    treatmentSnapshot: t.treatmentSnapshot ?? "standard",
                    nameSnapshot: t.nameSnapshot ?? null,
                    inputTaxAccountIdSnapshot: t.inputTaxAccountIdSnapshot ?? null,
                    outputTaxAccountIdSnapshot: t.outputTaxAccountIdSnapshot ?? null
                  }))
                }
                : undefined
            }))
          },
          sundries: {
            create: preview.sundries.map((s: any) => ({
              billSundryId: s.billSundryId,
              name: s.name,
              type: s.type,
              rate: s.rate ? new Prisma.Decimal(s.rate) : null,
              amount: s.amount,
              accountId: s.accountId
            }))
          }
        }
      });
    });
  }
}
