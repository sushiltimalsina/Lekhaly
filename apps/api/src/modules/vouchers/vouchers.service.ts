import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, VoucherStatus, VoucherType } from "@prisma/client";
import type { ChartOfAccount, Item, Party, TaxCode } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import crypto from "crypto";
import { adToBsDate, normalizeFiscalYearSuffix, resolveAdDate } from "../../common/date/nepali-date";
import { companyDateExclusiveCutoff } from "../../common/date/company-date-boundary";
import { returnableSerialNumbers as getReturnableSerialNumbers } from "../../common/transactions/return-allocation";
import { InventoryService } from "../inventory/inventory.service";
import { assertPhysicalReturnCarryingValue, calculatePurchaseReturn, type PurchaseReturnDetails } from "./purchase-return";
import { lockCompanyPosting, runSettlementTransaction } from "../../common/transactions/posting-lock";
import { requireMatchingFulfillment } from "../../common/transactions/fulfilled-quantity";
import { identitySnapshot, itemSnapshot } from "../../common/transactions/document-snapshot";
import { purchaseVat } from "../../common/transactions/purchase-vat";
import { deriveDueDate, isCompanyVatRegistered, isCompanyVatRegisteredOnDate, isVat13TradeType, isVatBillSundryName, isVatRegistered, requireImportedGoodsHsCode, requireSupplierVatEvidence, validateRegistrationIdentifiers } from "../../common/transactions/transaction-validation";
import { CreateVoucherDraftSchema } from "./dto/voucher.schemas";

type DraftInput = PurchaseReturnDetails & {
  voucherType?: VoucherType;
  voucherDate?: Date;
  voucherDateBs?: string;
  dueDate?: Date | null;
  dueDateBs?: string | null;
  partyId?: string;
  referenceNo?: string;
  vendorInvoiceNo?: string;
  vendorInvoiceDate?: Date;
  purchaseDocumentKind?: "supplier_invoice" | "alternative";
  customsDeclarationNo?: string | null;
  customsDeclarationDate?: Date | null;
  goodsReceiptId?: string | null;
  paymentMethod?: string;
  paymentMethodId?: string;
  purchaseType?: string;
  purchaseTypeId?: string;
  purchaseSupplyType?: "domestic" | "import";
  memo?: string;
  additionalNote?: string;
  termsText?: string;
  documentCurrency?: string;
  documentExchangeRate?: number;
  lines?: Array<{
    originalLineId?: string | null;
    accountId?: string;
    partyId?: string;
    itemId?: string;
    description?: string;
    debit?: number;
    credit?: number;
    qty?: number | Prisma.Decimal;
    taxCodeId?: string;
    taxAmount?: number;
    withholdingRuleId?: string;
    withholdingBaseAmount?: number;
    withholdingConfirmed?: boolean;
    withholdingCertificateReference?: string;
    inputVatRecoveryPercent?: number;
    inputVatCharged?: boolean;
    inputVatDocumentAmount?: number;
    warehouseId?: string | null;
    binId?: string | null;
    batchNo?: string | null;
    lotNo?: string | null;
    expiryDate?: Date | null;
    expiryDateBs?: string | null;
    serialNumbers?: string[];
  }>;
};

type TaxLineInput = {
  lineNo: number;
  accountId: string;
  description?: string;
  debit: Prisma.Decimal;
  credit: Prisma.Decimal;
  qty?: Prisma.Decimal;
  taxCodeId?: string;
  taxAmount?: Prisma.Decimal;
};

type NormalizedVoucherInventoryLine = {
  warehouseId: string | null;
  binId: string | null;
  batchNo: string | null;
  lotNo: string | null;
  expiryDate: Date | null;
  expiryDateBs: string | null;
  serialNumbers: string[];
};

@Injectable()
export class VouchersService {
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

  private parseDateOrNull(value: Date | string | null | undefined) {
    if (!value) return null;
    const dt = value instanceof Date ? value : new Date(value);
    return Number.isNaN(dt.getTime()) ? null : dt;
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
    tx: Prisma.TransactionClient,
    companyId: string,
    settings: any,
    item: any,
    line: {
      warehouseId?: string | null;
      binId?: string | null;
      batchNo?: string | null;
      lotNo?: string | null;
      expiryDate?: Date | null;
      expiryDateBs?: string | null;
      serialNumbers?: string[];
    },
    qty: Prisma.Decimal
  ): Promise<NormalizedVoucherInventoryLine> {
    const warehouseId = line.warehouseId || settings.defaultWarehouseId || null;
    const binId = line.binId || null;
    const batchNo = line.batchNo?.trim() || null;
    const lotNo = line.lotNo?.trim() || null;
    const expiryDate = this.parseDateOrNull(line.expiryDate);
    const expiryDateBs = line.expiryDateBs?.trim() || null;

    if (item.isSerialized && !settings.serialTrackingEnabled) {
      throw new BadRequestException("Enable serial tracking in inventory configuration before posting serialized items");
    }
    if (item.isKit && !settings.kitsEnabled) {
      throw new BadRequestException("Enable kits in inventory configuration before posting kit vouchers");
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
      const warehouse = await tx.warehouse.findFirst({ where: { id: warehouseId, companyId, isActive: true } });
      if (!warehouse) throw new BadRequestException("Warehouse not found");
    }
    if (binId) {
      const bin = await tx.warehouseBin.findFirst({
        where: { id: binId, companyId, warehouseId, isActive: true }
      });
      if (!bin) throw new BadRequestException("Bin not found for selected warehouse");
    }

    const serialNumbers = this.assertSerializedLine(item, qty, line.serialNumbers);
    return { warehouseId, binId, batchNo, lotNo, expiryDate, expiryDateBs, serialNumbers };
  }

  private async getScopedStock(
    tx: Prisma.TransactionClient,
    companyId: string,
    itemId: string,
    scope: NormalizedVoucherInventoryLine
  ) {
    const balance = await tx.stockLedger.aggregate({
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
    scope: NormalizedVoucherInventoryLine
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

  private async allocateOutgoingByBatch(
    tx: Prisma.TransactionClient,
    companyId: string,
    itemId: string,
    requiredQty: Prisma.Decimal
  ) {
    const ledgerRows = await tx.stockLedger.findMany({
      where: { companyId, itemId },
      select: {
        date: true,
        qtyIn: true,
        qtyOut: true,
        batchNo: true,
        lotNo: true,
        expiryDate: true
      },
      orderBy: { date: "asc" }
    });

    const buckets = new Map<
      string,
      {
        batchNo: string | null;
        lotNo: string | null;
        expiryDate: Date | null;
        firstDate: Date;
        qty: Prisma.Decimal;
      }
    >();

    for (const row of ledgerRows) {
      const key = `${row.batchNo ?? ""}__${row.lotNo ?? ""}__${row.expiryDate ? new Date(row.expiryDate).toISOString() : ""}`;
      const existing = buckets.get(key);
      if (!existing) {
        buckets.set(key, {
          batchNo: row.batchNo ?? null,
          lotNo: row.lotNo ?? null,
          expiryDate: row.expiryDate ?? null,
          firstDate: row.date,
          qty: row.qtyIn.sub(row.qtyOut)
        });
      } else {
        existing.qty = existing.qty.add(row.qtyIn).sub(row.qtyOut);
      }
    }

    const sources = Array.from(buckets.values())
      .filter((b) => b.qty.gt(0))
      .sort((a, b) => {
        if (a.expiryDate && b.expiryDate) return a.expiryDate.getTime() - b.expiryDate.getTime();
        if (a.expiryDate && !b.expiryDate) return -1;
        if (!a.expiryDate && b.expiryDate) return 1;
        return a.firstDate.getTime() - b.firstDate.getTime();
      });

    const allocations: Array<{ batchNo: string | null; lotNo: string | null; expiryDate: Date | null; qty: Prisma.Decimal }> = [];
    let remaining = requiredQty;
    for (const src of sources) {
      if (remaining.lte(0)) break;
      const take = src.qty.gte(remaining) ? remaining : src.qty;
      allocations.push({
        batchNo: src.batchNo,
        lotNo: src.lotNo,
        expiryDate: src.expiryDate,
        qty: take
      });
      remaining = remaining.sub(take);
    }

    if (remaining.gt(0)) {
      throw new BadRequestException("Insufficient batch stock to allocate outgoing quantity");
    }

    return allocations;
  }

  private enforceVoucherRules(voucherType: VoucherType, partyId?: string | null) {
    const requiresParty: VoucherType[] = [
      VoucherType.sales_invoice,
      VoucherType.sales_return,
      VoucherType.purchase,
      VoucherType.purchase_return
    ];
    const forbidsParty: VoucherType[] = [
      VoucherType.journal,
      VoucherType.opening,
      VoucherType.reversal,
      VoucherType.contra
    ];

    if (requiresParty.includes(voucherType) && !partyId) {
      throw new BadRequestException("Party is required for this voucher type");
    }
    if (forbidsParty.includes(voucherType) && partyId) {
      throw new BadRequestException("Party is not allowed for this voucher type");
    }
  }

  private async applyPartyControlAccount<T extends { partyId?: string | null; itemId?: string | null; accountId?: string }>(
    db: any,
    companyId: string,
    voucherType: VoucherType,
    partyId: string | null | undefined,
    lines: T[]
  ) {
    if (voucherType === VoucherType.purchase || voucherType === VoucherType.purchase_return) {
      if (!partyId) throw new BadRequestException("Vendor is required for this voucher type");

      const party = await db.party.findFirst({ where: { id: partyId, companyId } });
      if (!party) throw new BadRequestException("Vendor not found");
      if (party.type !== "supplier" && party.type !== "both") {
        throw new BadRequestException("Purchase vouchers require a vendor party");
      }

      let accountId = party.payableAccountId;
      if (!accountId) {
        const defaultAccount = await db.chartOfAccount.findFirst({
          where: { companyId, type: "liability", controlPurpose: "trade_payable", isActive: true, isPostable: true },
          orderBy: [{ code: "asc" }],
          select: { id: true }
        });
        accountId = defaultAccount?.id;
      }
      if (!accountId) {
        throw new BadRequestException("Vendor is not linked to an Accounts Payable account");
      }

      const account = await db.chartOfAccount.findFirst({
        where: { id: accountId, companyId, type: "liability", controlPurpose: "trade_payable", isActive: true, isPostable: true },
        select: { id: true }
      });
      if (!account) throw new BadRequestException("Vendor Accounts Payable account is invalid or inactive");

      let partyLineCount = 0;
      const normalizedLines = lines.map((line) => {
        if (line.partyId !== partyId || line.itemId) return line;
        partyLineCount += 1;
        return { ...line, accountId } as T;
      });
      if (partyLineCount === 0) {
        throw new BadRequestException("Purchase voucher must include a vendor Accounts Payable line");
      }

      return normalizedLines;
    }

    if (voucherType !== VoucherType.receipt && voucherType !== VoucherType.payment) return lines;

    return Promise.all(lines.map(async (line) => {
      if (!line.partyId || line.itemId) return line;

      const party = await db.party.findFirst({ where: { id: line.partyId, companyId } });
      if (!party) throw new BadRequestException("Party not found");

      const isPayable = party.type === "supplier" ||
        (party.type === "both" && voucherType === VoucherType.payment);
      const controlType = isPayable ? "liability" : "asset";
      const controlPurpose = isPayable ? "trade_payable" : "trade_receivable";
      const accountId = isPayable ? party.payableAccountId : party.receivableAccountId;
      const resolvedAccountId = accountId ?? (await db.chartOfAccount.findFirst({
        where: { companyId, type: controlType, controlPurpose, isActive: true, isPostable: true },
        orderBy: [{ code: "asc" }],
        select: { id: true }
      }))?.id;

      if (!resolvedAccountId) {
        throw new BadRequestException(`Party is not linked to an Accounts ${isPayable ? "Payable" : "Receivable"} account`);
      }

      const account = await db.chartOfAccount.findFirst({
        where: { id: resolvedAccountId, companyId, type: controlType, controlPurpose, isActive: true, isPostable: true },
        select: { id: true }
      });
      if (!account) {
        throw new BadRequestException(`Party Accounts ${isPayable ? "Payable" : "Receivable"} account is invalid or inactive`);
      }

      return { ...line, accountId: resolvedAccountId } as T;
    }));
  }

  private toJsonSafe(value: unknown): Prisma.InputJsonValue {
    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  }

  private hasIncompleteDraft(input: DraftInput) {
    const partyRequired = [
      VoucherType.sales_invoice,
      VoucherType.sales_return,
      VoucherType.purchase,
      VoucherType.purchase_return
    ].some((type) => type === input.voucherType);
    return !Array.isArray(input.lines) || !input.lines.length ||
      (partyRequired && !input.partyId) ||
      input.lines.some((line) => !line || typeof line !== "object" || !line.accountId ||
        ![line.debit, line.credit].some((amount) => typeof amount === "number" && Number.isFinite(amount)));
  }

  private async idempotencyGuard(
    user: AuthUser,
    action: string,
    idempotencyKey?: string,
    payload?: unknown,
    db: Prisma.TransactionClient = this.prisma
  ): Promise<{ kind: "existing"; response: Prisma.JsonValue } | { kind: "new"; requestHash: string | null } | null> {
    if (!idempotencyKey) return null;

    const requestHash = payload
      ? crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex")
      : null;

    const existing = await db.apiIdempotency.findUnique({
      where: {
        companyId_key_action: {
          companyId: user.companyId,
          key: idempotencyKey,
          action
        }
      }
    });
    if (existing) {
      if (requestHash && existing.requestHash && existing.requestHash !== requestHash) {
        throw new ConflictException("Idempotency key reused with different payload");
      }
      return { kind: "existing", response: existing.responseJson };
    }

    return { kind: "new", requestHash };
  }

  private async storeIdempotency(
    user: AuthUser,
    action: string,
    idempotencyKey: string,
    requestHash: string | null,
    responseJson: Prisma.InputJsonValue,
    db: Prisma.TransactionClient = this.prisma
  ) {
    await db.apiIdempotency.create({
      data: {
        companyId: user.companyId,
        userId: user.sub,
        key: idempotencyKey,
        action,
        requestHash,
        responseJson
      }
    });
  }

  private async getCompanyOrThrow(companyId: string, db: Prisma.TransactionClient = this.prisma) {
    const company = await db.company.findUnique({ where: { id: companyId } });
    if (!company) throw new BadRequestException("Company not found");
    return company;
  }

  private ensureVoucherDate(company: { lockDate: Date | null }, voucherDate: Date) {
    if (company.lockDate && voucherDate <= company.lockDate) {
      throw new BadRequestException("Voucher date is locked");
    }
  }

  private async validateReferences(
    companyId: string,
    input: DraftInput,
    voucherType?: VoucherType,
    db: Prisma.TransactionClient = this.prisma
  ) {
    const partyIds = new Set<string>();
    const accountIds = new Set<string>();
    const itemIds = new Set<string>();
    const taxCodeIds = new Set<string>();
    const withholdingRuleIds = new Set<string>();

    if (input.partyId) partyIds.add(input.partyId);
    for (const line of input.lines || []) {
      if (line.accountId) accountIds.add(line.accountId);
      if (line.partyId) partyIds.add(line.partyId);
      if (line.itemId) itemIds.add(line.itemId);
      if (line.taxCodeId) taxCodeIds.add(line.taxCodeId);
      if (line.withholdingRuleId) withholdingRuleIds.add(line.withholdingRuleId);
    }

    if (input.purchaseTypeId && voucherType === VoucherType.purchase) {
      const tradeType = await db.tradeType.findFirst({ where: { id: input.purchaseTypeId, companyId, appliesTo: { in: ["both", "purchases"] } }, select: { id: true, name: true } });
      if (!tradeType) throw new BadRequestException("Invalid purchase trade type");
      const company = await db.company.findUnique({ where: { id: companyId }, select: { taxRegistrationStatus: true } });
      if (!isCompanyVatRegistered(company?.taxRegistrationStatus) && isVat13TradeType(tradeType.name)) throw new BadRequestException("VAT 13% trade type is available only to a VAT-registered company.");
    }

    const [accounts, parties, items, taxCodes, withholdingRules] = await Promise.all([
      accountIds.size
        ? db.chartOfAccount.findMany({
          where: { id: { in: Array.from(accountIds) }, companyId }
        })
        : Promise.resolve([] as ChartOfAccount[]),
      partyIds.size
        ? db.party.findMany({ where: { id: { in: Array.from(partyIds) }, companyId } })
        : Promise.resolve([] as Party[]),
      itemIds.size
        ? db.item.findMany({ where: { id: { in: Array.from(itemIds) }, companyId } })
        : Promise.resolve([] as Item[]),
      taxCodeIds.size
        ? db.taxCode.findMany({ where: { id: { in: Array.from(taxCodeIds) }, companyId } })
        : Promise.resolve([] as TaxCode[]),
      withholdingRuleIds.size
        ? db.withholdingTaxRule.findMany({ where: { id: { in: Array.from(withholdingRuleIds) }, companyId, isActive: true } })
        : Promise.resolve([])
    ]);

    if (accounts.length !== accountIds.size) throw new BadRequestException("Invalid account");
    if (parties.length !== partyIds.size) throw new BadRequestException("Invalid party");
    if (items.length !== itemIds.size) throw new BadRequestException("Invalid item");
    if (taxCodes.length !== taxCodeIds.size) throw new BadRequestException("Invalid tax code");
    // Tax codes describe the item's/document's tax treatment. PAN-only and
    // pre-effective-date companies still need to record supplier VAT charged;
    // recoverability is decided during posting from registration and evidence.
    if (withholdingRules.length !== withholdingRuleIds.size) throw new BadRequestException("Invalid or inactive withholding tax rule");

    if (accounts.some((a) => !a.isActive || !a.isPostable)) {
      throw new BadRequestException("Account not postable");
    }

    if (withholdingRuleIds.size) {
      const companyTds = await db.company.findUnique({ where: { id: companyId }, select: { tdsEnabled: true } });
      if (!companyTds?.tdsEnabled) {
        throw new BadRequestException("TDS is disabled in company tax configuration. Existing posted withholding history is unchanged.");
      }
      if (voucherType !== VoucherType.payment && voucherType !== VoucherType.receipt) {
        throw new BadRequestException("Withholding tax can only be applied to payment or receipt vouchers");
      }
      const resolvedDate = resolveAdDate(input.voucherDate, input.voucherDateBs).date;
      const rules = new Map(withholdingRules.map((rule) => [rule.id, rule]));
      for (const line of input.lines || []) {
        if (!line.withholdingRuleId) continue;
        const rule = rules.get(line.withholdingRuleId)!;
        if (voucherType === VoucherType.receipt && !line.withholdingConfirmed) {
          throw new BadRequestException("Confirm that the customer or payer actually withheld this TDS before recording it as a receipt credit.");
        }
        if ((rule as typeof rule & { triggerEvent?: string }).triggerEvent === "credit") {
          throw new BadRequestException("This rule is configured for credit-event withholding; post it through an invoice tax workflow instead of a settlement voucher.");
        }
        const direction = voucherType === VoucherType.payment ? "withheld_by_company" : "withheld_from_company";
        if (rule.direction !== direction || (rule.appliesTo !== "both" && rule.appliesTo !== voucherType)) {
          throw new BadRequestException("This withholding rule does not apply to this voucher type");
        }
        const partyRuleField = voucherType === VoucherType.payment ? "tdsPayableRuleId" : "tdsReceivableRuleId";
        const assignedToParty = [...(input.partyId ? [input.partyId] : []), ...(input.lines || []).map((entry) => entry.partyId).filter(Boolean) as string[]]
          .some((partyId) => parties.find((party) => party.id === partyId)?.tdsEligible && (parties.find((party) => party.id === partyId) as any)?.[partyRuleField] === rule.id);
        const eligibleAccountSide = voucherType === VoucherType.payment ? "debit" : "credit";
        const assignedToLedger = (input.lines || []).some((entry) => {
          if (!entry.accountId || Number(entry[eligibleAccountSide] || 0) <= 0) return false;
          const account = accounts.find((candidate) => candidate.id === entry.accountId) as (ChartOfAccount & { tdsApplicable?: boolean; tdsRuleId?: string | null }) | undefined;
          return account?.tdsApplicable && account.tdsRuleId === rule.id;
        });
        if (!assignedToParty && !assignedToLedger) {
          throw new BadRequestException("Assign this TDS rule to the vendor/customer or applicable income/expense ledger first.");
        }
        if (resolvedDate < rule.effectiveFrom || (rule.effectiveTo && resolvedDate > rule.effectiveTo)) {
          throw new BadRequestException("This withholding rule is not effective on the voucher date");
        }
        const mappedAccountId = direction === "withheld_by_company" ? rule.payableAccountId : rule.receivableAccountId;
        if (!mappedAccountId || line.accountId !== mappedAccountId) throw new BadRequestException("Use the ledger account mapped to this withholding rule");
        const isCorrectSide = direction === "withheld_by_company"
          ? Number(line.credit) > 0 && Number(line.debit || 0) === 0
          : Number(line.debit) > 0 && Number(line.credit || 0) === 0;
        if (!isCorrectSide) throw new BadRequestException("Withheld TDS must be a credit in a payment or a debit in a receipt");
        const base = new Prisma.Decimal(line.withholdingBaseAmount ?? 0);
        if (base.lt(rule.threshold)) throw new BadRequestException("The withholding base is below the configured threshold");
        const expected = base.mul(rule.rate).div(100).toDecimalPlaces(2);
        const entered = new Prisma.Decimal(direction === "withheld_by_company" ? line.credit! : line.debit!);
        if (!expected.eq(entered)) throw new BadRequestException("TDS amount must equal the configured rate applied to the withholding base");
      }
    }

    if (voucherType && itemIds.size) {
      const itemMap = new Map(items.map((i) => [i.id, i]));
      for (const line of input.lines || []) {
        if (!line.itemId) continue;
        const item = itemMap.get(line.itemId);
        if (!item) throw new BadRequestException("Invalid item");
        if (voucherType === VoucherType.purchase) {
          if (!item.unit?.trim()) throw new BadRequestException(`${item.name} requires a unit before it can be purchased`);
          if (!line.qty || new Prisma.Decimal(line.qty).lte(0)) throw new BadRequestException(`${item.name} requires a positive purchase quantity`);
          if (!line.description?.trim()) line.description = item.name;
        }
        if (
          voucherType === VoucherType.sales_invoice ||
          voucherType === VoucherType.sales_return ||
          voucherType === VoucherType.receipt
        ) {
          if (!item.incomeAccountId) throw new BadRequestException("Item missing income account");
          if (item.incomeAccountId !== line.accountId) {
            throw new BadRequestException("Item income account mismatch");
          }
        }
        if (voucherType === VoucherType.payment || voucherType === VoucherType.purchase || voucherType === VoucherType.purchase_return) {
          if (!item.expenseAccountId) throw new BadRequestException("Item missing expense account");
          if (item.expenseAccountId !== line.accountId) {
            throw new BadRequestException("Item expense account mismatch");
          }
        }
      }
    }
  }

  private async buildTaxLines(
    companyId: string,
    voucherType: VoucherType,
    lines: Array<{
      lineNo: number;
      accountId: string;
      debit: Prisma.Decimal;
      credit: Prisma.Decimal;
      taxCodeId?: string;
      taxAmount?: Prisma.Decimal;
    }>,
    db: Prisma.TransactionClient = this.prisma,
    originalPurchaseId?: string
  ): Promise<TaxLineInput[]> {
    const taxCodeIds = Array.from(new Set(lines.map((l) => l.taxCodeId).filter(Boolean))) as string[];
    if (taxCodeIds.length === 0) return [];

    if (
      voucherType === VoucherType.journal ||
      voucherType === VoucherType.opening ||
      voucherType === VoucherType.reversal ||
      voucherType === VoucherType.contra
    ) {
      throw new BadRequestException("Tax codes are not allowed for this voucher type");
    }

    const taxCodes = await db.taxCode.findMany({ where: { id: { in: taxCodeIds }, companyId } });
    // A tax code is a treatment snapshot, not proof that VAT can be recovered.
    // PAN-only buyers must be able to persist VAT charged by a supplier.
    const sourceTaxes = originalPurchaseId ? await db.voucherLine.findMany({
      where: {
        companyId, voucherId: originalPurchaseId, itemId: null, partyId: null,
        taxCodeId: { in: taxCodeIds }, debit: { gt: 0 }
      }
    }) : [];
    const taxMap = new Map(taxCodes.map((t) => [t.id, t]));
    const accountIds = new Set<string>();

    const result: TaxLineInput[] = [];
    let nextLineNo = Math.max(...lines.map((l) => l.lineNo), 0) + 1;

    for (const line of lines) {
      if (!line.taxCodeId) continue;
      const taxCode = taxMap.get(line.taxCodeId);
      if (!taxCode) throw new BadRequestException("Invalid tax code");
      if (!taxCode.isActive) throw new BadRequestException("This tax code is disabled. Select an active tax code.");
      const taxAmount = line.taxAmount ? new Prisma.Decimal(line.taxAmount) : new Prisma.Decimal(0);
      if (taxAmount.isZero()) continue;
      if (taxAmount.lt(0)) throw new BadRequestException("Tax amount cannot be negative");

      if (
        voucherType === VoucherType.sales_invoice ||
        voucherType === VoucherType.receipt ||
        voucherType === VoucherType.purchase_return
      ) {
        if (line.credit.lte(0)) {
          throw new BadRequestException("Tax on sales must be on credit lines");
        }
        const accountId = voucherType === VoucherType.purchase_return
          ? sourceTaxes.find((source) => source.taxCodeId === taxCode.id)?.accountId
          : taxCode.outputTaxAccountId;
        if (!accountId) throw new BadRequestException("Tax posting account is unavailable");
        accountIds.add(accountId);
        result.push({
          lineNo: nextLineNo++,
          accountId,
          description: "Tax",
          debit: new Prisma.Decimal(0),
          credit: taxAmount,
          taxCodeId: taxCode.id,
          taxAmount
        });
      }

      if (voucherType === VoucherType.payment || voucherType === VoucherType.purchase || voucherType === VoucherType.sales_return) {
        if (line.debit.lte(0)) {
          throw new BadRequestException("Tax on purchases must be on debit lines");
        }
        if (!taxCode.inputTaxAccountId) throw new BadRequestException("Tax code missing input account");
        accountIds.add(taxCode.inputTaxAccountId);
        result.push({
          lineNo: nextLineNo++,
          accountId: taxCode.inputTaxAccountId,
          description: "Tax",
          debit: taxAmount,
          credit: new Prisma.Decimal(0),
          taxCodeId: taxCode.id,
          taxAmount
        });
      }
    }

    if (accountIds.size) {
      const accounts = await db.chartOfAccount.findMany({
        where: { id: { in: Array.from(accountIds) }, companyId }
      });
      if (accounts.length !== accountIds.size) throw new BadRequestException("Invalid tax account");
      if (accounts.some((a) => !a.isActive || !a.isPostable)) {
        throw new BadRequestException("Tax account not postable");
      }
    }

    return result;
  }

  private normalizeLines(lines: NonNullable<DraftInput["lines"]>, allowZeroPurchaseLines = false) {
    if (lines.length === 0) throw new BadRequestException("Lines required");
    return lines.map((line, idx) => {
      const debit = Number(line.debit || 0);
      const credit = Number(line.credit || 0);
      if (debit < 0 || credit < 0) throw new BadRequestException("Negative amounts not allowed");
      const zeroPurchaseLine = allowZeroPurchaseLines && (line.partyId || Number(line.qty) > 0);
      if ((debit > 0 && credit > 0) || (debit === 0 && credit === 0 && !zeroPurchaseLine)) {
        throw new BadRequestException("Each line must have either debit or credit");
      }
      return {
        lineNo: idx + 1,
        originalLineId: line.originalLineId,
        accountId: (() => {
          if (!line.accountId) throw new BadRequestException("Line missing accountId");
          return line.accountId;
        })(),
        partyId: line.partyId,
        itemId: line.itemId,
        description: line.description,
        debit: new Prisma.Decimal(debit),
        credit: new Prisma.Decimal(credit),
        qty: new Prisma.Decimal(Number(line.qty || 0)),
        taxCodeId: line.taxCodeId || null,
        taxAmount: new Prisma.Decimal(line.taxAmount || 0),
        withholdingRuleId: line.withholdingRuleId || null,
        withholdingBaseAmount: line.withholdingBaseAmount === undefined ? null : new Prisma.Decimal(line.withholdingBaseAmount),
        withholdingConfirmed: line.withholdingConfirmed ?? false,
        withholdingCertificateReference: line.withholdingCertificateReference?.trim() || null,
        inputVatRecoveryPercent: line.inputVatRecoveryPercent === undefined ? null : new Prisma.Decimal(line.inputVatRecoveryPercent),
        inputVatCharged: line.inputVatCharged ?? null,
        inputVatDocumentAmount: line.inputVatDocumentAmount === undefined ? null : new Prisma.Decimal(line.inputVatDocumentAmount),
        warehouseId: line.warehouseId || null,
        binId: line.binId || null,
        batchNo: line.batchNo?.trim() || null,
        lotNo: line.lotNo?.trim() || null,
        expiryDate: this.parseDateOrNull(line.expiryDate),
        expiryDateBs: line.expiryDateBs?.trim() || null,
        serialNumbers: this.normalizeSerialNumbers(line.serialNumbers)
      };
    });
  }

  private computeTotals(lines: { debit: Prisma.Decimal; credit: Prisma.Decimal }[]) {
    let debit = new Prisma.Decimal(0);
    let credit = new Prisma.Decimal(0);
    for (const line of lines) {
      debit = debit.add(line.debit);
      credit = credit.add(line.credit);
    }
    return { debit, credit };
  }

  private async validateGoodsReceipt(
    tx: Prisma.TransactionClient, companyId: string, partyId: string | null | undefined,
    type: VoucherType, receiptId: string | null | undefined, purchaseOrderId: string | null | undefined
  ) {
    if (!receiptId) return;
    const receipt = await tx.goodsReceipt.findFirst({
      where: { id: receiptId, companyId, status: "posted", supplierId: partyId ?? "" },
      include: { lines: true }
    });
    if (type !== VoucherType.purchase || !receipt || (receipt.purchaseOrderId ?? null) !== (purchaseOrderId ?? null)) {
      throw new BadRequestException("Select a posted goods receipt for this vendor and purchase order");
    }
    return receipt;
  }

  async createDraft(
    user: AuthUser,
    input: DraftInput,
    idempotencyKey?: string,
    orderSource?: { tx: Prisma.TransactionClient; purchaseOrderId: string }
  ) {
    if (!input.voucherType || (!input.voucherDate && !input.voucherDateBs)) throw new BadRequestException("Voucher type and date are required");
    if (input.voucherType === VoucherType.reversal) {
      throw new BadRequestException("Reversal vouchers can only be created by void");
    }
    const voucherType = input.voucherType;
    const guard = await this.idempotencyGuard(user, "voucher.createDraft", idempotencyKey, input);
    if (guard?.kind === "existing") {
      return guard.response;
    }

    const completeInput = CreateVoucherDraftSchema.safeParse(input);
    if (orderSource && !completeInput.success) {
      throw new BadRequestException("Complete the purchase order accounting lines before converting it");
    }
    if (!completeInput.success && this.hasIncompleteDraft(input)) {
      const resolved = resolveAdDate(input.voucherDate, input.voucherDateBs);
      const save = async (db: Prisma.TransactionClient) => {
        if (idempotencyKey) {
          await lockCompanyPosting(db, user.companyId);
          const repeated = await this.idempotencyGuard(user, "voucher.createDraft", idempotencyKey, input, db);
          if (repeated?.kind === "existing") return repeated.response;
        }
        const voucher = await db.voucher.create({
          data: {
            companyId: user.companyId,
            voucherType,
            status: VoucherStatus.draft,
            voucherDate: resolved.date,
            voucherDateBs: resolved.bs || null,
            createdByUserId: user.sub,
            draftData: this.toJsonSafe(input)
          }
        });
        if (idempotencyKey && guard?.kind === "new") {
          await this.storeIdempotency(user, "voucher.createDraft", idempotencyKey, guard.requestHash, this.toJsonSafe(voucher), db);
        }
        return voucher;
      };
      return idempotencyKey ? this.prisma.$transaction(save) : save(this.prisma as Prisma.TransactionClient);
    }

    if (completeInput.success) input = completeInput.data as DraftInput;
    this.enforceVoucherRules(voucherType, input.partyId);
    if (voucherType !== VoucherType.purchase && (input.customsDeclarationNo || input.customsDeclarationDate)) {
      throw new BadRequestException("Customs declaration details only apply to purchase vouchers");
    }
    const normalizedLines = input.lines ?? [];

    const save = async (db: Prisma.TransactionClient) => {
      if (idempotencyKey) {
        await lockCompanyPosting(db, user.companyId);
        const repeated = await this.idempotencyGuard(user, "voucher.createDraft", idempotencyKey, input, db);
        if (repeated?.kind === "existing") return repeated.response;
      }
      const company = await this.getCompanyOrThrow(user.companyId, db);
      const draftCurrency = (input.documentCurrency ?? company.baseCurrency).toUpperCase();
      if (draftCurrency !== company.baseCurrency.toUpperCase() && input.documentExchangeRate === undefined) {
        throw new BadRequestException("A document exchange rate is required for foreign-currency vouchers");
      }
      if (draftCurrency === company.baseCurrency.toUpperCase() && input.documentExchangeRate !== undefined && input.documentExchangeRate !== 1) {
        throw new BadRequestException("Base-currency vouchers must use an exchange rate of 1");
      }
      if (input.paymentMethodId) {
        const method = await db.paymentMethod.findFirst({ where: { id: input.paymentMethodId, companyId: user.companyId, isActive: true }, select: { id: true } });
        if (!method) throw new BadRequestException("Select an active payment method for this company");
      }
      const resolved = resolveAdDate(input.voucherDate, input.voucherDateBs);
      const resolvedDueDate = input.dueDate || input.dueDateBs
        ? resolveAdDate(input.dueDate ?? undefined, input.dueDateBs ?? undefined)
        : undefined;
      this.ensureVoucherDate(company, resolved.date);
      const purchaseReturn = voucherType === VoucherType.purchase_return
        ? await calculatePurchaseReturn(db, user.companyId, input.partyId, resolved.date, input, normalizedLines)
        : null;
      if (!purchaseReturn && (input.originalPurchaseId || input.returnReason || input.returnStockMode || normalizedLines.some((line) => line.originalLineId))) {
        throw new BadRequestException("Return details only apply to a purchase return");
      }
      const inputLines = purchaseReturn?.lines ?? await this.applyPartyControlAccount(
        db, user.companyId, voucherType, input.partyId, normalizedLines
      );
      await this.validateReferences(user.companyId, { ...input, lines: inputLines }, purchaseReturn ? undefined : voucherType, db);
      await this.validateGoodsReceipt(db, user.companyId, input.partyId, voucherType, input.goodsReceiptId, orderSource?.purchaseOrderId);
      const lines = this.normalizeLines(inputLines, Boolean(orderSource || purchaseReturn));

      const voucher = await db.voucher.create({
        data: {
          companyId: user.companyId,
          voucherType: voucherType,
          purchaseOrderId: orderSource?.purchaseOrderId,
          goodsReceiptId: input.goodsReceiptId,
          purchaseDocumentKind: input.purchaseDocumentKind,
          purchaseSupplyType: purchaseReturn?.source.purchaseSupplyType ?? input.purchaseSupplyType ?? "domestic",
          customsDeclarationNo: voucherType === VoucherType.purchase ? input.customsDeclarationNo?.trim() || null : null,
          customsDeclarationDate: voucherType === VoucherType.purchase ? input.customsDeclarationDate ?? null : null,
          status: VoucherStatus.draft,
          voucherDate: resolved.date,
          voucherDateBs: resolved.bs || null,
          dueDate: resolvedDueDate?.date ?? null,
          dueDateBs: resolvedDueDate?.bs ?? null,
          partyId: input.partyId,
          referenceNo: input.referenceNo,
          originalPurchaseId: purchaseReturn?.source.id,
          returnReason: input.returnReason?.trim(),
          returnStockMode: input.returnStockMode,
          supplierCreditNoteNo: input.supplierCreditNoteNo,
          supplierCreditNoteDate: input.supplierCreditNoteDate,
          vendorInvoiceNo: purchaseReturn ? purchaseReturn.source.vendorInvoiceNo : input.vendorInvoiceNo,
          vendorInvoiceDate: purchaseReturn ? purchaseReturn.source.vendorInvoiceDate : input.vendorInvoiceDate,
          paymentMethod: input.paymentMethod,
          paymentMethodId: input.paymentMethodId,
          purchaseType: input.purchaseType,
          purchaseTypeId: input.purchaseTypeId,
          memo: input.memo,
          additionalNote: input.additionalNote,
          termsText: input.termsText,
          draftData: this.toJsonSafe(input),
          documentCurrency: input.documentCurrency ?? null,
          documentExchangeRate: input.documentExchangeRate ? new Prisma.Decimal(input.documentExchangeRate) : new Prisma.Decimal(1),
          createdByUserId: user.sub,
          lines: {
            create: lines.map((l) => ({ ...l, accountId: l.accountId!, companyId: user.companyId }))
          }
        } as any,
        include: { lines: true }
      });

      if (idempotencyKey && guard?.kind === "new") {
        await this.storeIdempotency(
          user,
          "voucher.createDraft",
          idempotencyKey,
          guard.requestHash,
          this.toJsonSafe(voucher),
          db
        );
      }

      return voucher;
    };
    return orderSource ? save(orderSource.tx) : idempotencyKey ? this.prisma.$transaction(save) : save(this.prisma);
  }

  async updateDraft(user: AuthUser, voucherId: string, input: DraftInput) {
    const requestInput = input;
    return this.prisma.$transaction(async (tx) => {
      await lockCompanyPosting(tx, user.companyId);
      const voucher = await tx.voucher.findFirst({
        where: { id: voucherId, companyId: user.companyId }, include: { lines: true }
      });
      if (!voucher) throw new NotFoundException("Voucher not found");
      if (voucher.status !== VoucherStatus.draft) throw new ForbiddenException("Only draft vouchers can be edited");
      {
        const fallback = voucher.draftData as Record<string, any> | null ?? {
          voucherType: voucher.voucherType,
          voucherDate: voucher.voucherDate,
          voucherDateBs: voucher.voucherDateBs ?? undefined,
          dueDate: voucher.dueDate ?? undefined,
          dueDateBs: voucher.dueDateBs ?? undefined,
          referenceNo: voucher.referenceNo ?? undefined,
          vendorInvoiceNo: voucher.vendorInvoiceNo ?? undefined,
          vendorInvoiceDate: voucher.vendorInvoiceDate ?? undefined,
          purchaseDocumentKind: voucher.purchaseDocumentKind ?? undefined,
          customsDeclarationNo: voucher.customsDeclarationNo ?? undefined,
          customsDeclarationDate: voucher.customsDeclarationDate ?? undefined,
          goodsReceiptId: voucher.goodsReceiptId ?? undefined,
          originalPurchaseId: voucher.originalPurchaseId ?? undefined,
          returnReason: voucher.returnReason ?? undefined,
          returnStockMode: voucher.returnStockMode ?? undefined,
          supplierCreditNoteNo: voucher.supplierCreditNoteNo ?? undefined,
          supplierCreditNoteDate: voucher.supplierCreditNoteDate ?? undefined,
          paymentMethod: voucher.paymentMethod ?? undefined,
          paymentMethodId: voucher.paymentMethodId ?? undefined,
          purchaseType: voucher.purchaseType ?? undefined,
          purchaseTypeId: voucher.purchaseTypeId ?? undefined,
          purchaseSupplyType: voucher.purchaseSupplyType ?? "domestic",
          partyId: voucher.partyId ?? undefined,
          memo: voucher.memo ?? undefined,
          additionalNote: voucher.additionalNote ?? undefined,
          termsText: voucher.termsText ?? undefined,
          documentCurrency: voucher.documentCurrency ?? undefined,
          documentExchangeRate: Number(voucher.documentExchangeRate),
          lines: voucher.lines.map((line) => ({
            originalLineId: line.originalLineId ?? undefined,
            accountId: line.accountId,
            partyId: line.partyId ?? undefined,
            itemId: line.itemId ?? undefined,
            description: line.description ?? undefined,
            debit: Number(line.debit),
            credit: Number(line.credit),
            qty: Number(line.qty),
            taxCodeId: line.taxCodeId ?? undefined,
            taxAmount: Number(line.taxAmount),
            inputVatRecoveryPercent: line.inputVatRecoveryPercent == null ? undefined : Number(line.inputVatRecoveryPercent),
            inputVatCharged: line.inputVatCharged ?? undefined,
            inputVatDocumentAmount: line.inputVatDocumentAmount == null ? undefined : Number(line.inputVatDocumentAmount),
            warehouseId: line.warehouseId ?? undefined,
            binId: line.binId ?? undefined,
            batchNo: line.batchNo ?? undefined,
            lotNo: line.lotNo ?? undefined,
            expiryDate: line.expiryDate ?? undefined,
            expiryDateBs: line.expiryDateBs ?? undefined,
            serialNumbers: line.serialNumbers
          }))
        };
        const merged = {
          ...fallback,
          ...input,
          voucherType: input.voucherType ?? voucher.voucherType
        };
        const parsed = CreateVoucherDraftSchema.safeParse(merged);
        if (!parsed.success) {
          const dateChanged = input.voucherDate !== undefined || input.voucherDateBs !== undefined;
          const resolved = dateChanged ? resolveAdDate(input.voucherDate, input.voucherDateBs) : null;
          return tx.voucher.update({
            where: { id: voucher.id },
            data: {
              draftData: this.toJsonSafe(merged),
              ...(resolved ? { voucherDate: resolved.date, voucherDateBs: resolved.bs || null } : {})
            }
          });
        }
        input = parsed.data as DraftInput;
      }
      if (input.voucherType === VoucherType.reversal) {
        throw new BadRequestException("Reversal vouchers can only be created by void");
      }
      const nextType = input.voucherType ?? voucher.voucherType;
      if (nextType !== VoucherType.purchase && (input.customsDeclarationNo || input.customsDeclarationDate)) {
        throw new BadRequestException("Customs declaration details only apply to purchase vouchers");
      }
      if (voucher.purchaseOrderId && nextType !== VoucherType.purchase) {
        throw new BadRequestException("A purchase invoice linked to an order must keep its voucher type");
      }
      const nextParty =
        input.partyId !== undefined ? input.partyId : voucher.partyId ? voucher.partyId : undefined;
      this.enforceVoucherRules(nextType, nextParty);
      if (nextType !== voucher.voucherType && (nextType === VoucherType.purchase_return || voucher.voucherType === VoucherType.purchase_return)) {
        throw new BadRequestException("The return voucher type cannot be changed");
      }
      const details = {
        originalPurchaseId: voucher.originalPurchaseId,
        returnReason: voucher.returnReason,
        returnStockMode: voucher.returnStockMode,
        supplierCreditNoteNo: voucher.supplierCreditNoteNo,
        supplierCreditNoteDate: voucher.supplierCreditNoteDate,
        ...input
      };
      const purchaseReturn = nextType === VoucherType.purchase_return ? await calculatePurchaseReturn(
        tx, user.companyId, nextParty,
        input.voucherDate || input.voucherDateBs ? resolveAdDate(input.voucherDate, input.voucherDateBs).date : voucher.voucherDate,
        details, input.lines ?? voucher.lines
      ) : null;
      const inputLines = purchaseReturn?.lines ?? (input.lines
        ? await this.applyPartyControlAccount(tx, user.companyId, nextType, nextParty, input.lines)
        : undefined);

      const data: any = {};
      if (input.voucherType) data.voucherType = input.voucherType;
      // date fields resolved in transaction below
      if (input.partyId !== undefined) {
        data.partyId = input.partyId || null;
      }
      if (input.referenceNo !== undefined) data.referenceNo = input.referenceNo;
      if (input.vendorInvoiceNo !== undefined) data.vendorInvoiceNo = input.vendorInvoiceNo;
      if (input.vendorInvoiceDate !== undefined) data.vendorInvoiceDate = input.vendorInvoiceDate;
      if (input.purchaseDocumentKind !== undefined) data.purchaseDocumentKind = input.purchaseDocumentKind;
      if (input.customsDeclarationNo !== undefined) data.customsDeclarationNo = input.customsDeclarationNo?.trim() || null;
      if (input.customsDeclarationDate !== undefined) data.customsDeclarationDate = input.customsDeclarationDate;
      if (input.goodsReceiptId !== undefined) data.goodsReceiptId = input.goodsReceiptId;
      await this.validateGoodsReceipt(tx, user.companyId, nextParty, nextType,
        input.goodsReceiptId === undefined ? voucher.goodsReceiptId : input.goodsReceiptId, voucher.purchaseOrderId);
      if (input.paymentMethod !== undefined) data.paymentMethod = input.paymentMethod;
      if (input.paymentMethodId !== undefined) data.paymentMethodId = input.paymentMethodId;
      if (input.purchaseType !== undefined) data.purchaseType = input.purchaseType;
      if (input.purchaseTypeId !== undefined) data.purchaseTypeId = input.purchaseTypeId;
      if (input.purchaseSupplyType !== undefined) data.purchaseSupplyType = input.purchaseSupplyType;
      if (input.memo !== undefined) data.memo = input.memo;
      if (input.additionalNote !== undefined) data.additionalNote = input.additionalNote;
      if (input.termsText !== undefined) data.termsText = input.termsText;
      data.draftData = this.toJsonSafe(input);
      if (input.documentCurrency !== undefined) data.documentCurrency = input.documentCurrency;
      if (input.documentExchangeRate !== undefined) {
        if (input.documentExchangeRate <= 0) throw new BadRequestException("Exchange rate must be positive");
        data.documentExchangeRate = new Prisma.Decimal(input.documentExchangeRate);
      }

      if (purchaseReturn) {
        data.originalPurchaseId = purchaseReturn.source.id;
        data.returnReason = details.returnReason?.trim();
        data.returnStockMode = details.returnStockMode;
        data.supplierCreditNoteNo = details.supplierCreditNoteNo;
        data.supplierCreditNoteDate = details.supplierCreditNoteDate;
        data.vendorInvoiceNo = purchaseReturn.source.vendorInvoiceNo;
        data.vendorInvoiceDate = purchaseReturn.source.vendorInvoiceDate;
        data.purchaseSupplyType = purchaseReturn.source.purchaseSupplyType ?? "domestic";
      }

      const company = await this.getCompanyOrThrow(user.companyId, tx);
      const nextDocumentCurrency = (data.documentCurrency ?? voucher.documentCurrency ?? company.baseCurrency).toUpperCase();
      const currencyChangedToForeign = requestInput.documentCurrency !== undefined &&
        nextDocumentCurrency !== (voucher.documentCurrency ?? company.baseCurrency).toUpperCase() &&
        nextDocumentCurrency !== company.baseCurrency.toUpperCase();
      if (currencyChangedToForeign && requestInput.documentExchangeRate === undefined) {
        throw new BadRequestException("A document exchange rate is required when changing to foreign currency");
      }
      if (nextDocumentCurrency === company.baseCurrency.toUpperCase()) {
        if (requestInput.documentExchangeRate !== undefined && requestInput.documentExchangeRate !== 1) {
          throw new BadRequestException("Base-currency vouchers must use an exchange rate of 1");
        }
        if (requestInput.documentCurrency !== undefined &&
          nextDocumentCurrency !== (voucher.documentCurrency ?? company.baseCurrency).toUpperCase() &&
          requestInput.documentExchangeRate === undefined) {
          data.documentExchangeRate = new Prisma.Decimal(1);
        }
      }
      if (input.paymentMethodId) {
        const method = await tx.paymentMethod.findFirst({ where: { id: input.paymentMethodId, companyId: user.companyId, isActive: true }, select: { id: true } });
        if (!method) throw new BadRequestException("Select an active payment method for this company");
      }
      if (input.voucherDate || input.voucherDateBs) {
        const resolved = resolveAdDate(input.voucherDate, input.voucherDateBs);
        data.voucherDate = resolved.date;
        data.voucherDateBs = resolved.bs || null;
        this.ensureVoucherDate(company, resolved.date);
      }
      if (input.dueDate !== undefined || input.dueDateBs !== undefined) {
        if (input.dueDate === null && !input.dueDateBs) {
          data.dueDate = null;
          data.dueDateBs = null;
        } else {
          const resolved = resolveAdDate(input.dueDate ?? undefined, input.dueDateBs ?? undefined);
          data.dueDate = resolved.date;
          data.dueDateBs = resolved.bs || null;
        }
      }
      if (inputLines || input.partyId) {
        await this.validateReferences(user.companyId, { ...input, lines: inputLines }, purchaseReturn ? undefined : nextType, tx);
      }

      if (inputLines) {
        const lines = this.normalizeLines(inputLines, Boolean(voucher.purchaseOrderId || purchaseReturn));
        await tx.voucherLine.deleteMany({ where: { voucherId: voucher.id } });
        await tx.voucherLine.createMany({
          data: lines.map((l) => ({ ...l, accountId: l.accountId!, voucherId: voucher.id, companyId: user.companyId }))
        });
      }

      const updated = await tx.voucher.update({
        where: { id: voucher.id },
        data: data as any
      });

      return tx.voucher.findUnique({ where: { id: updated.id }, include: { lines: true } });
    });
  }

  async deleteDraft(user: AuthUser, voucherId: string) {
    return this.prisma.$transaction(async (tx) => {
      await lockCompanyPosting(tx, user.companyId);
      const voucher = await tx.voucher.findFirst({ where: { id: voucherId, companyId: user.companyId }, select: { id: true, status: true } });
      if (!voucher) throw new NotFoundException("Voucher not found");
      if (voucher.status !== VoucherStatus.draft) throw new ForbiddenException("Only draft vouchers can be deleted");
      await tx.voucher.delete({ where: { id: voucher.id } });
      return { id: voucher.id, deleted: true };
    });
  }

  async preview(user: AuthUser, voucherId: string) {
    const voucher = await this.prisma.voucher.findFirst({
      where: { id: voucherId, companyId: user.companyId },
      include: { lines: true }
    });
    if (!voucher) throw new NotFoundException("Voucher not found");

    const normalized = voucher.lines.map((l) => ({
      lineNo: l.lineNo,
      accountId: l.accountId,
      debit: l.debit,
      credit: l.credit,
      taxCodeId: l.taxCodeId || undefined,
      taxAmount: l.taxAmount
    }));
    const taxLines = voucher.status === VoucherStatus.draft
      ? await this.buildTaxLines(user.companyId, voucher.voucherType, normalized, this.prisma, voucher.originalPurchaseId ?? undefined)
      : [];
    const totals = this.computeTotals(
      [...normalized, ...taxLines].map((l) => ({ debit: l.debit, credit: l.credit }))
    );
    const balanced = totals.debit.equals(totals.credit);

    return {
      voucherId: voucher.id,
      status: voucher.status,
      totalDebit: totals.debit,
      totalCredit: totals.credit,
      balanced
    };
  }

  async listOpenBalances(user: AuthUser, partyId: string) {
    const party = await this.prisma.party.findFirst({
      where: { id: partyId, companyId: user.companyId },
      select: { id: true, openingVoucherId: true }
    });
    if (!party) throw new NotFoundException("Party not found");
    const [company, vouchers, openingVoucher, controlAccounts] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: user.companyId }, select: { baseCurrency: true } }),
      this.prisma.voucher.findMany({
        where: {
          companyId: user.companyId, partyId, status: VoucherStatus.posted,
          voucherType: { in: [VoucherType.sales_invoice, VoucherType.sales_return, VoucherType.purchase,
            VoucherType.purchase_return, VoucherType.receipt, VoucherType.payment] }
        },
        orderBy: [{ voucherDate: "asc" }, { createdAt: "asc" }],
        include: { lines: true }
      }),
      party.openingVoucherId ? this.prisma.voucher.findFirst({
        where: {
          id: party.openingVoucherId,
          companyId: user.companyId,
          status: VoucherStatus.posted,
          voucherType: VoucherType.opening
        },
        include: { lines: true }
      }) : Promise.resolve(null),
      this.prisma.chartOfAccount.findMany({
        where: {
          companyId: user.companyId,
          controlPurpose: { in: ["trade_receivable", "trade_payable"] }
        },
        select: { id: true, controlPurpose: true }
      })
    ]);
    if (!company) throw new NotFoundException("Company not found");
    const allVouchers = [...vouchers, ...(openingVoucher ? [openingVoucher] : [])];
    const voucherIds = allVouchers.map((voucher) => voucher.id);
    const purposeByAccount = new Map(controlAccounts.map((account) => [account.id, account.controlPurpose]));
    const [allocations, advanceApplications] = voucherIds.length ? await Promise.all([
      this.prisma.voucherSettlementAllocation.findMany({
      where: {
        companyId: user.companyId,
        partyId,
        reversedAt: null,
        OR: [{ sourceVoucherId: { in: voucherIds } }, { targetVoucherId: { in: voucherIds } }]
      },
      select: { sourceVoucherId: true, targetVoucherId: true, accountId: true, amount: true }
      }),
      this.prisma.partyAdvanceApplication.findMany({
        where: { companyId: user.companyId, partyId, targetVoucherId: { in: voucherIds }, reversedAt: null },
        select: { targetVoucherId: true, controlAccountId: true, amount: true }
      })
    ]) : [[], []];
    const allocationTotals = new Map<string, Prisma.Decimal>();
    for (const allocation of allocations) {
      for (const voucherId of [allocation.sourceVoucherId, allocation.targetVoucherId]) {
        const key = `${voucherId}:${allocation.accountId}`;
        allocationTotals.set(key, (allocationTotals.get(key) ?? new Prisma.Decimal(0)).add(allocation.amount));
      }
    }
    for (const application of advanceApplications) {
      const key = `${application.targetVoucherId}:${application.controlAccountId}`;
      allocationTotals.set(key, (allocationTotals.get(key) ?? new Prisma.Decimal(0)).add(application.amount));
    }
    const data = allVouchers.flatMap((voucher) => {
      const byAccount = new Map<string, Prisma.Decimal>();
      for (const line of voucher.lines) {
        if (line.partyId !== partyId || line.itemId) continue;
        if (!["trade_receivable", "trade_payable"].includes(purposeByAccount.get(line.accountId) ?? "")) continue;
        byAccount.set(line.accountId, (byAccount.get(line.accountId) ?? new Prisma.Decimal(0)).add(line.debit).sub(line.credit));
      }
      return [...byAccount.entries()].flatMap(([accountId, balance]) => {
        if (balance.isZero()) return [];
        const allocated = allocationTotals.get(`${voucher.id}:${accountId}`) ?? new Prisma.Decimal(0);
        const remaining = balance.abs().sub(allocated);
        if (remaining.lte(0)) return [];
        return [{
          id: voucher.id, voucherNumber: voucher.voucherNumber, voucherType: voucher.voucherType,
          voucherDate: voucher.voucherDate, partyId, accountId,
          documentCurrency: voucher.voucherType === VoucherType.opening
            ? company.baseCurrency
            : voucher.documentCurrency || company.baseCurrency,
          balanceSide: balance.gt(0) ? "debit" : "credit", balanceAmount: balance.abs(), allocatedAmount: allocated,
          remainingAmount: remaining
        }];
      });
    });
    return { data };
  }

  async listAllocations(user: AuthUser, voucherId: string) {
    const voucher = await this.prisma.voucher.findFirst({ where: { id: voucherId, companyId: user.companyId }, select: { id: true } });
    if (!voucher) throw new NotFoundException("Voucher not found");
    return this.prisma.voucherSettlementAllocation.findMany({
      where: { companyId: user.companyId, OR: [{ sourceVoucherId: voucherId }, { targetVoucherId: voucherId }] },
      orderBy: { createdAt: "asc" },
      include: {
        sourceVoucher: { select: { id: true, voucherNumber: true, voucherType: true, voucherDate: true } },
        targetVoucher: { select: { id: true, voucherNumber: true, voucherType: true, voucherDate: true } },
        openingDetail: { select: { id: true, referenceNo: true, documentDate: true, dueDate: true } },
        reassignmentOfAllocation: { select: { id: true, reversedAt: true } }
      }
    });
  }

  async listPartyAdvanceApplications(user: AuthUser, partyId: string, asOf?: Date) {
    const party = await this.prisma.party.findFirst({
      where: { id: partyId, companyId: user.companyId },
      select: { id: true }
    });
    if (!party) throw new NotFoundException("Party not found");
    const company = asOf
      ? await this.prisma.company.findUnique({ where: { id: user.companyId }, select: { timezone: true } })
      : null;
    if (asOf && !company) throw new NotFoundException("Company not found");
    const cutoff = asOf ? companyDateExclusiveCutoff(asOf, company!.timezone || "UTC") : undefined;
    const applications = await this.prisma.partyAdvanceApplication.findMany({
      where: {
        companyId: user.companyId,
        partyId,
        ...(cutoff ? {
          applicationVoucher: { voucherDate: { lt: cutoff } },
          OR: [
            { reversalVoucherId: null },
            { reversalVoucher: { is: { voucherDate: { gte: cutoff } } } }
          ]
        } : {})
      },
      orderBy: [{ applicationVoucher: { voucherDate: "asc" } }, { id: "asc" }],
      include: {
        advanceAccount: { select: { controlPurpose: true } },
        applicationVoucher: { select: { id: true, voucherNumber: true, voucherDate: true, status: true } },
        targetVoucher: { select: { id: true, voucherNumber: true, voucherType: true, voucherDate: true, dueDate: true } },
        openingDetail: { select: { id: true, referenceNo: true, documentDate: true, dueDate: true } },
        reversalVoucher: { select: { id: true, voucherNumber: true, voucherDate: true, status: true } }
      }
    });
    if (!cutoff) return applications;
    return applications.map((application) => {
      const reversedAfterAsOf = application.reversalVoucher && application.reversalVoucher.voucherDate >= cutoff;
      return reversedAfterAsOf
        ? { ...application, reversedAt: null, reversedByUserId: null, reversalReason: null, reversalVoucherId: null, reversalVoucher: null }
        : application;
    });
  }

  async applyPartyAdvance(
    user: AuthUser,
    input: { partyId: string; partyRole?: "customer" | "supplier"; advanceAccountId?: string; voucherDate?: Date; allocations: Array<{ targetVoucherId: string; openingDetailId?: string; amount: number }> },
    idempotencyKey?: string
  ) {
    if (!idempotencyKey?.trim()) throw new BadRequestException("Idempotency-Key is required for advance application");
    const request = {
      partyId: input.partyId,
      partyRole: input.partyRole ?? null,
      advanceAccountId: input.advanceAccountId ?? null,
      voucherDate: input.voucherDate?.toISOString() ?? null,
      allocations: input.allocations.map((entry) => ({ targetVoucherId: entry.targetVoucherId, openingDetailId: entry.openingDetailId ?? null, amount: String(entry.amount) }))
    };
    const action = "party.advance.apply";
    const guard = await this.idempotencyGuard(user, action, idempotencyKey, request);
    if (guard?.kind === "existing") return guard.response;

    return this.prisma.$transaction(async (tx) => {
      await lockCompanyPosting(tx, user.companyId);
      const repeated = await this.idempotencyGuard(user, action, idempotencyKey, request, tx);
      if (repeated?.kind === "existing") return repeated.response;
      const [company, party] = await Promise.all([
        tx.company.findUnique({ where: { id: user.companyId } }),
        tx.party.findFirst({ where: { id: input.partyId, companyId: user.companyId } })
      ]);
      if (!company || !party) throw new NotFoundException("Company or party not found");
      const requestedRole = input.partyRole ?? party.type;
      const isCustomer = requestedRole === "customer";
      const isSupplier = requestedRole === "supplier";
      const targetTypes: VoucherType[] = isCustomer
        ? [VoucherType.sales_invoice, VoucherType.opening]
        : isSupplier ? [VoucherType.purchase, VoucherType.opening] : [];
      const advancePurpose = isCustomer ? "customer_advance" : "supplier_advance";
      const tradePurpose = isCustomer ? "trade_receivable" : "trade_payable";
      const tradeBalanceSide = isCustomer ? "debit" : "credit";
      if (!targetTypes.length) throw new BadRequestException("Party role is not eligible for advance application");
      if (party.type === "both" && !input.partyRole) {
        throw new BadRequestException("Select the customer or vendor role for a both-role party");
      }
      if ((isCustomer && !["customer", "both"].includes(party.type)) || (isSupplier && !["supplier", "both"].includes(party.type))) {
        throw new BadRequestException("Selected role is not enabled for this party");
      }
      const targetIds = [...new Set(input.allocations.map((entry) => entry.targetVoucherId))];
      const targetKeys = input.allocations.map((entry) => `${entry.targetVoucherId}:${entry.openingDetailId ?? "unaged"}`);
      if (new Set(targetKeys).size !== targetKeys.length) throw new BadRequestException("An invoice or opening detail can only appear once");
      const amounts = input.allocations.map((entry) => new Prisma.Decimal(String(entry.amount)));
      if (amounts.some((amount) => amount.decimalPlaces() > 2 || amount.lte(0))) {
        throw new BadRequestException("Application amounts must be positive and use no more than two decimal places");
      }
      const total = amounts.reduce((sum, amount) => sum.add(amount), new Prisma.Decimal(0));
      const companyWithSession = await tx.company.findUnique({
        where: { id: user.companyId },
        include: { fiscalSessions: { where: { id: company.activeFiscalSessionId ?? undefined } } }
      });
      const session = companyWithSession?.fiscalSessions[0];
      if (!session) throw new BadRequestException("No active fiscal session found. Please create and activate a fiscal session first.");
      if (session.isLocked) throw new BadRequestException("The active fiscal session is locked.");
      const voucherDate = input.voucherDate ?? new Date();
      if (voucherDate < session.startDate || voucherDate > session.endDate) throw new BadRequestException("Advance application date is outside the active fiscal session");
      this.ensureVoucherDate(company, voucherDate);

      const advanceAccounts = await tx.chartOfAccount.findMany({
        where: {
          companyId: user.companyId,
          controlPurpose: advancePurpose,
          type: isCustomer ? "liability" : "asset",
          isActive: true,
          isPostable: true,
          ...(input.advanceAccountId ? { id: input.advanceAccountId } : {})
        },
        select: { id: true }
      });
      if (!advanceAccounts.length) throw new BadRequestException("Configure an active postable advance control account first");
      const advanceLines = await tx.voucherLine.findMany({
        where: {
          companyId: user.companyId,
          partyId: party.id,
          itemId: null,
          accountId: { in: advanceAccounts.map((account) => account.id) },
          voucher: { companyId: user.companyId, status: VoucherStatus.posted }
        },
        select: { accountId: true, debit: true, credit: true }
      });
      const availableByAccount = new Map<string, Prisma.Decimal>();
      for (const line of advanceLines) {
        const movement = isCustomer ? line.credit.sub(line.debit) : line.debit.sub(line.credit);
        availableByAccount.set(line.accountId, (availableByAccount.get(line.accountId) ?? new Prisma.Decimal(0)).add(movement));
      }
      const eligibleAdvanceAccounts = [...availableByAccount.entries()].filter(([, balance]) => balance.gt(0));
      const selectedAdvance = input.advanceAccountId
        ? eligibleAdvanceAccounts.find(([accountId]) => accountId === input.advanceAccountId)
        : eligibleAdvanceAccounts.length === 1 ? eligibleAdvanceAccounts[0] : null;
      if (!selectedAdvance) {
        if (eligibleAdvanceAccounts.length > 1) throw new BadRequestException("Select the advance control account to apply");
        throw new BadRequestException("The party has no available advance balance");
      }
      if (total.gt(selectedAdvance[1])) throw new BadRequestException("Application exceeds the available advance balance");

      const targets = await tx.voucher.findMany({
        where: { id: { in: targetIds }, companyId: user.companyId, voucherType: { in: targetTypes }, status: VoucherStatus.posted },
          include: { lines: { include: { account: { select: { id: true, controlPurpose: true, type: true, isActive: true, isPostable: true } } } } }
      });
      if (targets.length !== targetIds.length) throw new BadRequestException("Every target must be a posted eligible invoice for this party");
      const applications: Array<{ targetVoucherId: string; controlAccountId: string; openingDetailId: string | null; amount: Prisma.Decimal }> = [];
      for (let index = 0; index < input.allocations.length; index++) {
        const requestLine = input.allocations[index];
        const target = targets.find((voucher) => voucher.id === requestLine.targetVoucherId)!;
        const targetIsOpening = target.voucherType === VoucherType.opening;
        if (targetIsOpening ? party.openingVoucherId !== target.id : target.partyId !== party.id) {
          throw new BadRequestException("Every target must belong to this party and selected commercial role");
        }
        if (requestLine.openingDetailId && !targetIsOpening) {
          throw new BadRequestException("Opening invoice detail is only valid for the party opening balance");
        }
        const currency = (target.documentCurrency || company.baseCurrency).toUpperCase();
        if (currency !== company.baseCurrency.toUpperCase()) throw new BadRequestException("Advance application currently requires invoices in the company base currency");
        const controls = new Map<string, Prisma.Decimal>();
        for (const line of target.lines) {
          if (line.partyId !== party.id || line.itemId || line.account.controlPurpose !== tradePurpose ||
            line.account.type !== (isCustomer ? "asset" : "liability") || !line.account.isActive || !line.account.isPostable) continue;
          controls.set(line.accountId, (controls.get(line.accountId) ?? new Prisma.Decimal(0)).add(line.debit.sub(line.credit)));
        }
        const candidates = [...controls.entries()].filter(([, balance]) => balance.mul(tradeBalanceSide === "debit" ? 1 : -1).gt(0));
        if (candidates.length !== 1) throw new BadRequestException("Each invoice must have one matching party control account");
        const [controlAccountId, signedBalance] = candidates[0];
        const targetBalance = signedBalance.abs();
        const [settled, applied] = await Promise.all([
          tx.voucherSettlementAllocation.aggregate({
            where: {
              companyId: user.companyId, accountId: controlAccountId, reversedAt: null,
              ...(targetIsOpening
                ? { targetVoucherId: target.id, openingDetailId: requestLine.openingDetailId ?? null }
                : { OR: [{ sourceVoucherId: target.id }, { targetVoucherId: target.id }] })
            },
            _sum: { amount: true }
          }),
          tx.partyAdvanceApplication.aggregate({
            where: {
              companyId: user.companyId, targetVoucherId: target.id, controlAccountId, reversedAt: null,
              ...(targetIsOpening ? { openingDetailId: requestLine.openingDetailId ?? null } : {})
            },
            _sum: { amount: true }
          })
        ]);
        let eligibleBalance = targetBalance;
        if (targetIsOpening) {
          if (requestLine.openingDetailId) {
            const detail = await tx.partyOpeningBalanceDetail.findFirst({
              where: {
                id: requestLine.openingDetailId, companyId: user.companyId, partyId: party.id,
                openingVoucherId: target.id, accountId: controlAccountId
              },
              select: { amount: true }
            });
            if (!detail) throw new BadRequestException("Opening detail does not belong to this party, balance or control account");
            eligibleBalance = detail.amount;
          } else {
            const [details, agedSettlements, agedApplications] = await Promise.all([
              tx.partyOpeningBalanceDetail.aggregate({
                where: { companyId: user.companyId, partyId: party.id, openingVoucherId: target.id, accountId: controlAccountId },
                _sum: { amount: true }
              }),
              tx.voucherSettlementAllocation.aggregate({
                where: { companyId: user.companyId, targetVoucherId: target.id, accountId: controlAccountId, openingDetailId: { not: null }, reversedAt: null },
                _sum: { amount: true }
              }),
              tx.partyAdvanceApplication.aggregate({
                where: { companyId: user.companyId, targetVoucherId: target.id, controlAccountId, openingDetailId: { not: null }, reversedAt: null },
                _sum: { amount: true }
              })
            ]);
            const detailTotal = details._sum.amount ?? new Prisma.Decimal(0);
            const agedAllocated = (agedSettlements._sum.amount ?? new Prisma.Decimal(0))
              .add(agedApplications._sum.amount ?? new Prisma.Decimal(0));
            eligibleBalance = Prisma.Decimal.max(targetBalance.sub(detailTotal).sub(agedAllocated), new Prisma.Decimal(0));
          }
        }
        const outstanding = eligibleBalance.sub(settled._sum.amount ?? new Prisma.Decimal(0)).sub(applied._sum.amount ?? new Prisma.Decimal(0));
        if (amounts[index].gt(outstanding)) throw new BadRequestException(`Application exceeds invoice ${target.voucherNumber || target.id} outstanding balance`);
        applications.push({ targetVoucherId: target.id, controlAccountId, openingDetailId: requestLine.openingDetailId ?? null, amount: amounts[index] });
      }

      const [advanceAccount] = await Promise.all([
        tx.chartOfAccount.findFirst({ where: { id: selectedAdvance[0], companyId: user.companyId } })
      ]);
      if (!advanceAccount) throw new BadRequestException("Advance account is unavailable");
      const sequence = session.nextReversalNumber;
      const prefix = session.reversalPrefix || "REV";
      const normalizedSuffix = normalizeFiscalYearSuffix(session.reversalSuffix, session.startDate, session.endDate);
      const suffix = normalizedSuffix ? (normalizedSuffix.startsWith("-") ? normalizedSuffix : `-${normalizedSuffix}`) : "";
      const voucherNumber = `${prefix ? (prefix.endsWith("-") ? prefix : `${prefix}-`) : ""}${sequence}${suffix}`;
      const voucher = await tx.voucher.create({
        data: {
          companyId: user.companyId,
          voucherType: VoucherType.journal,
          status: VoucherStatus.posted,
          voucherNumber,
          voucherDate,
          partyId: party.id,
          memo: `Advance application ${party.name}`,
          source: "api",
          createdByUserId: user.sub,
          postedByUserId: user.sub,
          postedAt: new Date(),
          fiscalSessionId: session.id,
          documentCurrency: company.baseCurrency,
          documentExchangeRate: new Prisma.Decimal(1),
          lines: {
            create: applications.flatMap((entry, index) => [
              {
                companyId: user.companyId, lineNo: index * 2 + 1, accountId: advanceAccount.id, partyId: party.id,
                description: "Apply existing party advance", debit: isCustomer ? entry.amount : new Prisma.Decimal(0),
                credit: isSupplier ? entry.amount : new Prisma.Decimal(0), qty: new Prisma.Decimal(0), taxAmount: new Prisma.Decimal(0)
              },
              {
                companyId: user.companyId, lineNo: index * 2 + 2, accountId: entry.controlAccountId, partyId: party.id,
                description: `Advance application to ${targets.find((target) => target.id === entry.targetVoucherId)?.voucherNumber || entry.targetVoucherId}`,
                debit: isSupplier ? entry.amount : new Prisma.Decimal(0),
                credit: isCustomer ? entry.amount : new Prisma.Decimal(0), qty: new Prisma.Decimal(0), taxAmount: new Prisma.Decimal(0)
              }
            ])
          }
        },
        include: { lines: true }
      });
      await tx.partyAdvanceApplication.createMany({
        data: applications.map((entry) => ({
          companyId: user.companyId, partyId: party.id, applicationVoucherId: voucher.id,
          targetVoucherId: entry.targetVoucherId, advanceAccountId: advanceAccount.id,
          controlAccountId: entry.controlAccountId, openingDetailId: entry.openingDetailId, amount: entry.amount
        }))
      });
      await tx.fiscalSession.update({ where: { id: session.id }, data: { nextReversalNumber: { increment: 1 } } });
      const result = { id: voucher.id, applicationVoucher: voucher, allocations: applications, availableAdvanceAfter: selectedAdvance[1].sub(total) };
      const json = this.toJsonSafe(result);
      await this.storeIdempotency(user, action, idempotencyKey, repeated?.kind === "new" ? repeated.requestHash : null, json, tx);
      return result;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async reversePartyAdvance(
    user: AuthUser,
    applicationVoucherId: string,
    reason: string,
    idempotencyKey?: string,
    reversalDate?: Date
  ) {
    if (!idempotencyKey?.trim()) throw new BadRequestException("Idempotency-Key is required for advance application reversal");
    const request = { applicationVoucherId, reason: reason.trim(), voucherDate: reversalDate?.toISOString() ?? null };
    const action = "party.advance.reverse";
    const guard = await this.idempotencyGuard(user, action, idempotencyKey, request);
    if (guard?.kind === "existing") return guard.response;
    return this.prisma.$transaction(async (tx) => {
      await lockCompanyPosting(tx, user.companyId);
      const repeated = await this.idempotencyGuard(user, action, idempotencyKey, request, tx);
      if (repeated?.kind === "existing") return repeated.response;
      const applications = await tx.partyAdvanceApplication.findMany({
        where: { companyId: user.companyId, applicationVoucherId },
        include: { applicationVoucher: { include: { lines: true } } }
      });
      if (!applications.length) throw new NotFoundException("Advance application not found");
      if (applications.some((entry) => entry.reversedAt)) throw new ConflictException("Advance application has already been reversed");
      const original = applications[0].applicationVoucher;
      if (original.status !== VoucherStatus.posted || applications.some((entry) => entry.applicationVoucherId !== original.id)) {
        throw new BadRequestException("Advance application is not a posted reclassification voucher");
      }
      const company = await tx.company.findUnique({ where: { id: user.companyId } });
      if (!company) throw new NotFoundException("Company not found");
      const voucherDate = reversalDate ?? new Date();
      const session = await tx.fiscalSession.findFirst({
        where: { companyId: user.companyId, startDate: { lte: voucherDate }, endDate: { gte: voucherDate } },
        orderBy: { startDate: "desc" }
      });
      if (!session || session.isLocked) throw new BadRequestException("An active unlocked fiscal session is required for reversal");
      if (voucherDate < session.startDate || voucherDate > session.endDate) throw new BadRequestException("Reversal date is outside the active fiscal session");
      this.ensureVoucherDate(company, voucherDate);
      const sequence = session.nextJournalNumber;
      const prefix = session.journalPrefix || "";
      const suffix = session.journalSuffix ? (session.journalSuffix.startsWith("-") ? session.journalSuffix : `-${session.journalSuffix}`) : "";
      const voucherNumber = `${prefix ? (prefix.endsWith("-") ? prefix : `${prefix}-`) : ""}${sequence}${suffix}`;
      const reversal = await tx.voucher.create({
        data: {
          companyId: user.companyId, voucherType: VoucherType.reversal, status: VoucherStatus.posted,
          voucherNumber, voucherDate, partyId: original.partyId, memo: `Reversal of advance application ${original.voucherNumber || original.id}: ${reason.trim()}`,
          source: "api", createdByUserId: user.sub, postedByUserId: user.sub, postedAt: new Date(),
          fiscalSessionId: session.id, reversalOfVoucherId: original.id,
          documentCurrency: company.baseCurrency, documentExchangeRate: new Prisma.Decimal(1),
          lines: { create: original.lines.map((line, index) => ({
            companyId: user.companyId, lineNo: index + 1, accountId: line.accountId, partyId: line.partyId,
            description: `Reverse: ${line.description || "Advance application"}`,
            debit: line.credit, credit: line.debit, qty: new Prisma.Decimal(0), taxAmount: new Prisma.Decimal(0)
          })) }
        }, include: { lines: true }
      });
      await tx.partyAdvanceApplication.updateMany({
        where: { companyId: user.companyId, applicationVoucherId, reversedAt: null },
        data: { reversedAt: new Date(), reversedByUserId: user.sub, reversalReason: reason.trim(), reversalVoucherId: reversal.id }
      });
      await tx.fiscalSession.update({ where: { id: session.id }, data: { nextJournalNumber: { increment: 1 } } });
      const result = { id: applicationVoucherId, applicationVoucherId, reversalVoucherId: reversal.id, reversalVoucher: reversal, reason: reason.trim() };
      await this.storeIdempotency(user, action, idempotencyKey, repeated?.kind === "new" ? repeated.requestHash : null, this.toJsonSafe(result), tx);
      return result;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async allocateSettlement(
    user: AuthUser,
    sourceVoucherId: string,
    input: {
      targetVoucherId: string;
      amount: number;
      allocationMode?: "automatic" | "explicit" | "unaged";
      detailAllocations?: Array<{ detailId: string; amount: number }>;
      reassignmentOfAllocationId?: string;
    },
    idempotencyKey?: string
  ) {
    if (!idempotencyKey?.trim()) throw new BadRequestException("Idempotency-Key is required for settlement allocation");
    if (sourceVoucherId === input.targetVoucherId) throw new BadRequestException("A voucher cannot be allocated to itself");
    if (!Number.isFinite(input.amount) || input.amount <= 0) throw new BadRequestException("Allocation amount must be a positive finite number");
    const request = {
      sourceVoucherId,
      targetVoucherId: input.targetVoucherId,
      amount: String(input.amount),
      allocationMode: input.allocationMode ?? null,
      detailAllocations: input.detailAllocations?.map((row) => ({ detailId: row.detailId, amount: String(row.amount) })) ?? [],
      reassignmentOfAllocationId: input.reassignmentOfAllocationId ?? null
    };
    const action = "voucher.settlement.allocate";
    const guard = await this.idempotencyGuard(user, action, idempotencyKey, request);
    if (guard?.kind === "existing") return guard.response;

    return runSettlementTransaction(this.prisma, user.companyId, async (tx) => {
      const repeated = await this.idempotencyGuard(user, action, idempotencyKey, request, tx);
      if (repeated?.kind === "existing") return repeated.response;
      const [company, source, target] = await Promise.all([
        tx.company.findUnique({ where: { id: user.companyId }, select: { baseCurrency: true } }),
        tx.voucher.findFirst({ where: { id: sourceVoucherId, companyId: user.companyId }, include: { lines: true } }),
        tx.voucher.findFirst({ where: { id: input.targetVoucherId, companyId: user.companyId }, include: { lines: true } })
      ]);
      if (!company) throw new NotFoundException("Company not found");
      if (!source || !target) throw new NotFoundException("Settlement or target voucher not found in this company");
      if (source.status !== VoucherStatus.posted || target.status !== VoucherStatus.posted) {
        throw new BadRequestException("Only posted vouchers can be allocated");
      }
      if (!source.partyId) throw new BadRequestException("Settlement and target must belong to the same party");
      const targetIsOpening = target.voucherType === VoucherType.opening;
      const targetParty = targetIsOpening
        ? await tx.party.findFirst({
          where: { companyId: user.companyId, id: source.partyId, openingVoucherId: target.id },
          select: { id: true }
        })
        : target.partyId === source.partyId ? { id: source.partyId } : null;
      if (!targetParty) throw new BadRequestException("Settlement and target must belong to the same party");
      const allowedPairs: Partial<Record<VoucherType, VoucherType[]>> = {
        [VoucherType.receipt]: [VoucherType.sales_invoice, VoucherType.purchase_return],
        [VoucherType.payment]: [VoucherType.purchase, VoucherType.sales_return],
        [VoucherType.sales_return]: [VoucherType.sales_invoice],
        [VoucherType.purchase_return]: [VoucherType.purchase]
      };
      const openingTargetSourceTypes: VoucherType[] = [
        VoucherType.receipt,
        VoucherType.payment,
        VoucherType.sales_return,
        VoucherType.purchase_return
      ];
      const canAllocateOpening = openingTargetSourceTypes.includes(source.voucherType);
      if (targetIsOpening
        ? !canAllocateOpening
        : !allowedPairs[source.voucherType]?.includes(target.voucherType)) {
        throw new BadRequestException("This settlement/credit document cannot be allocated to the selected invoice");
      }
      const sourceCurrency = (source.documentCurrency || company.baseCurrency).toUpperCase();
      const targetCurrency = (targetIsOpening ? company.baseCurrency : target.documentCurrency || company.baseCurrency).toUpperCase();
      if (sourceCurrency !== targetCurrency || sourceCurrency !== company.baseCurrency.toUpperCase()) {
        throw new BadRequestException("Settlement allocation currently requires both documents to use the company base currency");
      }

      const controlAccounts = await tx.chartOfAccount.findMany({
        where: {
          companyId: user.companyId,
          id: { in: [...new Set([...source.lines, ...target.lines].map((line) => line.accountId))] },
          controlPurpose: { in: ["trade_receivable", "trade_payable"] }
        },
        select: { id: true }
      });
      const controlAccountIds = new Set(controlAccounts.map((account) => account.id));
      const partyControl = (voucher: typeof source) => {
        const byAccount = new Map<string, Prisma.Decimal>();
        for (const line of voucher.lines) {
          if (line.partyId !== source.partyId || line.itemId || !controlAccountIds.has(line.accountId)) continue;
          const net = line.debit.sub(line.credit);
          if (net.isZero()) continue;
          byAccount.set(line.accountId, (byAccount.get(line.accountId) ?? new Prisma.Decimal(0)).add(net));
        }
        return byAccount;
      };
      const sourceControl = partyControl(source);
      const targetControl = partyControl(target);
      const candidates = [...sourceControl.entries()].filter(([accountId, sourceNet]) => {
        const targetNet = targetControl.get(accountId);
        return targetNet && !targetNet.isZero() && sourceNet.mul(targetNet).lt(0);
      });
      if (candidates.length !== 1) {
        throw new BadRequestException(candidates.length
          ? "These documents use multiple matching control accounts; allocate them separately"
          : "The documents do not have opposite balances in the same party control account");
      }
      const [accountId, sourceNet] = candidates[0];
      const targetNet = targetControl.get(accountId)!;
      const [sourceAllocated, targetAllocated, targetAdvanceApplied] = await Promise.all([
        tx.voucherSettlementAllocation.aggregate({
          where: {
            companyId: user.companyId,
            accountId,
            reversedAt: null,
            OR: [{ sourceVoucherId }, { targetVoucherId: sourceVoucherId }]
          },
          _sum: { amount: true }
        }),
        tx.voucherSettlementAllocation.aggregate({
          where: {
            companyId: user.companyId,
            accountId,
            reversedAt: null,
            OR: [{ sourceVoucherId: input.targetVoucherId }, { targetVoucherId: input.targetVoucherId }]
          },
          _sum: { amount: true }
        }),
        tx.partyAdvanceApplication.aggregate({
          where: { companyId: user.companyId, targetVoucherId: input.targetVoucherId, controlAccountId: accountId, reversedAt: null },
          _sum: { amount: true }
        })
      ]);
      const amount = new Prisma.Decimal(String(input.amount));
      const sourceAvailable = sourceNet.abs().sub(sourceAllocated._sum.amount ?? new Prisma.Decimal(0));
      const targetAvailable = targetNet.abs()
        .sub(targetAllocated._sum.amount ?? new Prisma.Decimal(0))
        .sub(targetAdvanceApplied._sum.amount ?? new Prisma.Decimal(0));
      if (amount.decimalPlaces() > 2) throw new BadRequestException("Allocation amount cannot have more than two decimal places");
      if (amount.gt(sourceAvailable)) throw new BadRequestException("Allocation exceeds the source settlement or credit balance");
      if (amount.gt(targetAvailable)) throw new BadRequestException("Allocation exceeds the target invoice outstanding balance");

      if (input.reassignmentOfAllocationId) {
        const reassigned = await tx.voucherSettlementAllocation.findFirst({
          where: {
            id: input.reassignmentOfAllocationId,
            companyId: user.companyId,
            sourceVoucherId,
            partyId: targetParty.id,
            accountId,
            reversedAt: { not: null }
          },
          select: { id: true, amount: true }
        });
        if (!reassigned) throw new BadRequestException("Reassignment must reference a reversed allocation from this settlement and control account");
        if (amount.gt(reassigned.amount)) throw new BadRequestException("Reassignment cannot exceed the reversed allocation amount");
        const alreadyReassigned = await tx.voucherSettlementAllocation.findFirst({
          where: { companyId: user.companyId, reassignmentOfAllocationId: input.reassignmentOfAllocationId },
          select: { id: true }
        });
        if (alreadyReassigned) throw new ConflictException("This reversed allocation has already been reassigned");
      }

      type AllocationPlan = { openingDetailId: string | null; amount: Prisma.Decimal };
      const plans: AllocationPlan[] = [];
      let unagedOpeningBalanceAfter: Prisma.Decimal | null = null;
      if (targetIsOpening) {
        const mode = input.allocationMode ?? (input.detailAllocations?.length ? "explicit" : "automatic");
        const requestedDetails = input.detailAllocations ?? [];
        if (mode === "explicit" && requestedDetails.length === 0) {
          throw new BadRequestException("Select at least one invoice detail for explicit allocation");
        }
        if (mode === "unaged" && requestedDetails.length) {
          throw new BadRequestException("An unaged allocation cannot include invoice details");
        }
        if (mode === "automatic" && requestedDetails.length) {
          throw new BadRequestException("Automatic FIFO allocation cannot include explicit invoice details");
        }
        const detailIds = [...new Set(requestedDetails.map((detail) => detail.detailId))];
        if (detailIds.length !== requestedDetails.length) {
          throw new BadRequestException("An invoice detail can only be selected once");
        }
        const details = mode === "explicit"
          ? await tx.partyOpeningBalanceDetail.findMany({
            where: {
              companyId: user.companyId,
              partyId: targetParty.id,
              openingVoucherId: target.id,
              accountId,
              id: { in: detailIds }
            },
            orderBy: [{ dueDate: "asc" }, { documentDate: "asc" }, { id: "asc" }]
          })
          : mode === "automatic"
            ? await tx.partyOpeningBalanceDetail.findMany({
              where: {
                companyId: user.companyId,
                partyId: targetParty.id,
                openingVoucherId: target.id,
                accountId
              },
              orderBy: [{ dueDate: "asc" }, { documentDate: "asc" }, { id: "asc" }]
            })
            : [];
        if (mode === "explicit" && details.length !== detailIds.length) {
          throw new BadRequestException("One or more selected invoice details do not belong to this party's opening balance");
        }

        const [detailAllocations, detailAdvanceApplications] = details.length
          ? await Promise.all([
            tx.voucherSettlementAllocation.groupBy({
            by: ["openingDetailId"],
            where: {
              companyId: user.companyId,
              partyId: targetParty.id,
              targetVoucherId: target.id,
              accountId,
              openingDetailId: { in: details.map((detail) => detail.id) },
              reversedAt: null
            },
            _sum: { amount: true }
            }),
            tx.partyAdvanceApplication.groupBy({
              by: ["openingDetailId"],
              where: {
                companyId: user.companyId,
                partyId: targetParty.id,
                targetVoucherId: target.id,
                controlAccountId: accountId,
                openingDetailId: { in: details.map((detail) => detail.id) },
                reversedAt: null
              },
              _sum: { amount: true }
            })
          ])
          : [[], []];
        const allocatedByDetail = new Map(
          detailAllocations.map((allocation) => [
            allocation.openingDetailId,
            allocation._sum.amount ?? new Prisma.Decimal(0)
          ])
        );
        for (const application of detailAdvanceApplications) {
          if (!application.openingDetailId) continue;
          allocatedByDetail.set(
            application.openingDetailId,
            (allocatedByDetail.get(application.openingDetailId) ?? new Prisma.Decimal(0))
              .add(application._sum.amount ?? new Prisma.Decimal(0))
          );
        }
        let remainingToDistribute = amount;
        if (mode === "explicit") {
          const requestedByDetail = new Map(requestedDetails.map((row) => [
            row.detailId,
            new Prisma.Decimal(String(row.amount))
          ]));
          for (const detail of details) {
            const requested = requestedByDetail.get(detail.id)!;
            const detailRemaining = detail.amount.sub(allocatedByDetail.get(detail.id) ?? new Prisma.Decimal(0));
            if (requested.lte(0)) throw new BadRequestException("Detail allocation amount must be positive");
            if (requested.decimalPlaces() > 2) throw new BadRequestException("Detail allocation cannot have more than two decimal places");
            if (requested.gt(detailRemaining)) throw new BadRequestException(`Allocation exceeds invoice ${detail.referenceNo} outstanding balance`);
            plans.push({ openingDetailId: detail.id, amount: requested });
            remainingToDistribute = remainingToDistribute.sub(requested);
          }
          if (remainingToDistribute.lt(0)) {
            throw new BadRequestException("Selected invoice allocations exceed the requested settlement amount");
          }
        } else if (mode === "automatic") {
          for (const detail of details) {
            if (remainingToDistribute.isZero()) break;
            const detailRemaining = Prisma.Decimal.max(
              detail.amount.sub(allocatedByDetail.get(detail.id) ?? new Prisma.Decimal(0)),
              new Prisma.Decimal(0)
            );
            const applied = Prisma.Decimal.min(remainingToDistribute, detailRemaining);
            if (applied.gt(0)) {
              plans.push({ openingDetailId: detail.id, amount: applied });
              remainingToDistribute = remainingToDistribute.sub(applied);
            }
          }
        }

        const [detailTotals, unagedAllocations, unagedAdvanceApplications] = await Promise.all([
          tx.partyOpeningBalanceDetail.aggregate({
            where: { companyId: user.companyId, partyId: targetParty.id, openingVoucherId: target.id, accountId },
            _sum: { amount: true }
          }),
          tx.voucherSettlementAllocation.aggregate({
            where: {
              companyId: user.companyId,
              partyId: targetParty.id,
              targetVoucherId: target.id,
              accountId,
              openingDetailId: null,
              reversedAt: null
            },
            _sum: { amount: true }
          }),
          tx.partyAdvanceApplication.aggregate({
            where: {
              companyId: user.companyId,
              partyId: targetParty.id,
              targetVoucherId: target.id,
              controlAccountId: accountId,
              openingDetailId: null,
              reversedAt: null
            },
            _sum: { amount: true }
          })
        ]);
        const unagedAvailable = Prisma.Decimal.max(
          targetNet.abs()
            .sub(detailTotals._sum.amount ?? new Prisma.Decimal(0))
            .sub(unagedAllocations._sum.amount ?? new Prisma.Decimal(0))
            .sub(unagedAdvanceApplications._sum.amount ?? new Prisma.Decimal(0)),
          new Prisma.Decimal(0)
        );
        if (remainingToDistribute.gt(unagedAvailable)) {
          throw new BadRequestException("Allocation exceeds the remaining unaged opening balance");
        }
        unagedOpeningBalanceAfter = unagedAvailable.sub(remainingToDistribute);
        if (remainingToDistribute.gt(0)) {
          plans.push({ openingDetailId: null, amount: remainingToDistribute });
        }
      } else {
        if (input.detailAllocations?.length || input.allocationMode) {
          throw new BadRequestException("Invoice detail allocation options are only available for opening balances");
        }
        plans.push({ openingDetailId: null, amount });
      }

      const allocations = [];
      for (const plan of plans) {
        allocations.push(await tx.voucherSettlementAllocation.create({
          data: {
            companyId: user.companyId,
            sourceVoucherId,
            targetVoucherId: input.targetVoucherId,
            partyId: targetParty.id,
            accountId,
            openingDetailId: plan.openingDetailId,
            reassignmentOfAllocationId: input.reassignmentOfAllocationId,
            amount: plan.amount
          }
        }));
      }
      const result = {
        ...(allocations.length === 1 ? allocations[0] : {}),
        allocations,
        amount,
        sourceAvailableAfter: sourceAvailable.sub(amount),
        targetOutstandingAfter: targetAvailable.sub(amount),
        unagedOpeningBalanceAfter
      };
      const json = this.toJsonSafe(result);
      await this.storeIdempotency(user, action, idempotencyKey, repeated?.kind === "new" ? repeated.requestHash : null, json, tx);
      return result;
    });
  }

  async reverseSettlementAllocation(
    user: AuthUser,
    sourceVoucherId: string,
    allocationId: string,
    reason: string,
    idempotencyKey?: string,
    reversalDate?: Date
  ) {
    if (!idempotencyKey?.trim()) throw new BadRequestException("Idempotency-Key is required for settlement allocation reversal");
    const request = { sourceVoucherId, allocationId, reason: reason.trim(), voucherDate: reversalDate?.toISOString() ?? null };
    const action = "voucher.settlement.reverse";
    const guard = await this.idempotencyGuard(user, action, idempotencyKey, request);
    if (guard?.kind === "existing") return guard.response;

    return runSettlementTransaction(this.prisma, user.companyId, async (tx) => {
      const repeated = await this.idempotencyGuard(user, action, idempotencyKey, request, tx);
      if (repeated?.kind === "existing") return repeated.response;

      const allocation = await tx.voucherSettlementAllocation.findFirst({
        where: { id: allocationId, companyId: user.companyId, sourceVoucherId },
        select: { id: true, reversedAt: true }
      });
      if (!allocation) throw new NotFoundException("Settlement allocation not found");
      if (allocation.reversedAt) throw new ConflictException("Settlement allocation has already been reversed");
      const company = await tx.company.findUnique({
        where: { id: user.companyId },
        select: { timezone: true, activeFiscalSessionId: true }
      });
      if (!company) throw new NotFoundException("Company not found");
      const session = company.activeFiscalSessionId
        ? await tx.fiscalSession.findFirst({ where: { id: company.activeFiscalSessionId, companyId: user.companyId } })
        : null;
      if (!session || session.isLocked) throw new BadRequestException("An active unlocked fiscal session is required for reversal");
      let effectiveReversalDate = reversalDate;
      if (!effectiveReversalDate) {
        const parts = new Intl.DateTimeFormat("en-US", {
          timeZone: company.timezone || "UTC", year: "numeric", month: "2-digit", day: "2-digit"
        }).formatToParts(new Date());
        const value = (type: "year" | "month" | "day") => Number(parts.find((part) => part.type === type)?.value);
        effectiveReversalDate = new Date(Date.UTC(value("year"), value("month") - 1, value("day")));
      }
      if (effectiveReversalDate < session.startDate || effectiveReversalDate > session.endDate) {
        throw new BadRequestException("Reversal date is outside the active fiscal session");
      }
      const reversedAt = new Date();
      const updated = await tx.voucherSettlementAllocation.updateMany({
        where: { id: allocationId, companyId: user.companyId, sourceVoucherId, reversedAt: null },
        data: { reversedAt, reversalDate: effectiveReversalDate, reversedByUserId: user.sub, reversalReason: reason.trim() }
      });
      if (updated.count !== 1) throw new ConflictException("Settlement allocation was reversed by another request");
      const result = await tx.voucherSettlementAllocation.findFirst({
        where: { id: allocationId, companyId: user.companyId },
        include: {
          sourceVoucher: { select: { id: true, voucherNumber: true, voucherType: true, voucherDate: true } },
          targetVoucher: { select: { id: true, voucherNumber: true, voucherType: true, voucherDate: true } },
          openingDetail: { select: { id: true, referenceNo: true, documentDate: true, dueDate: true } }
        }
      });
      if (!result) throw new NotFoundException("Settlement allocation not found after reversal");
      const json = this.toJsonSafe(result);
      await this.storeIdempotency(user, action, idempotencyKey, repeated?.kind === "new" ? repeated.requestHash : null, json, tx);
      return result;
    });
  }

  async post(user: AuthUser, voucherId: string, idempotencyKey?: string) {
    const guard = await this.idempotencyGuard(user, "voucher.post", idempotencyKey, { voucherId });
    if (guard?.kind === "existing") {
      return guard.response;
    }

    return this.prisma.$transaction(async (tx) => {
      await lockCompanyPosting(tx, user.companyId);
      const repeated = await this.idempotencyGuard(user, "voucher.post", idempotencyKey, { voucherId }, tx);
      if (repeated?.kind === "existing") return repeated.response;
      const voucher = await tx.voucher.findFirst({
        where: { id: voucherId, companyId: user.companyId },
        include: { lines: true }
      });
      if (!voucher) throw new NotFoundException("Voucher not found");
      if (voucher.status !== VoucherStatus.draft) throw new ForbiddenException("Only draft vouchers can be posted");
      if (voucher.lines.length === 0) throw new BadRequestException("Voucher has no lines");
      if (voucher.draftData && !CreateVoucherDraftSchema.safeParse(voucher.draftData).success) {
        throw new BadRequestException("Complete the voucher before posting it");
      }
      if (voucher.voucherType === VoucherType.purchase && !voucher.paymentMethodId) {
        throw new BadRequestException("Select a payment method before posting the purchase invoice");
      }
      this.enforceVoucherRules(voucher.voucherType, voucher.partyId);

      if (voucher.voucherType === VoucherType.sales_return) {
        throw new BadRequestException("Post sales returns through the sales invoice workflow");
      }
      const isPurchaseReturn = voucher.voucherType === VoucherType.purchase_return;
      if (isPurchaseReturn) {
        const calculated = await calculatePurchaseReturn(tx, user.companyId, voucher.partyId, voucher.voucherDate, voucher, voucher.lines);
        const normalized = this.normalizeLines(calculated.lines, true);
        await tx.voucherLine.deleteMany({ where: { voucherId: voucher.id } });
        voucher.lines = await tx.voucherLine.createManyAndReturn({
          data: normalized.map((line) => ({ ...line, voucherId: voucher.id, companyId: user.companyId }))
        });
      }
      const postingLines = isPurchaseReturn ? voucher.lines
        : await this.applyPartyControlAccount(tx, user.companyId, voucher.voucherType, voucher.partyId, voucher.lines);
      const withholdingIds = [...new Set(postingLines.map((line) => line.withholdingRuleId).filter(Boolean))] as string[];
      if (withholdingIds.length) {
        const rules = await tx.withholdingTaxRule.findMany({ where: { companyId: user.companyId, id: { in: withholdingIds } } });
        const ruleMap = new Map(rules.map((rule) => [rule.id, rule]));
        for (const line of postingLines) {
          const rule = line.withholdingRuleId ? ruleMap.get(line.withholdingRuleId) : undefined;
          if (!rule) throw new BadRequestException("The TDS rule for this voucher is unavailable.");
          await tx.voucherLine.update({ where: { id: line.id }, data: {
            withholdingRateSnapshot: rule.rate,
            withholdingCodeSnapshot: rule.code,
            withholdingDirectionSnapshot: rule.direction,
            withholdingCalculationBaseSnapshot: rule.calculationBase,
            withholdingNameSnapshot: rule.name,
            withholdingLegalReferenceSnapshot: rule.legalReference,
            withholdingAccountIdSnapshot: rule.direction === "withheld_by_company" ? rule.payableAccountId : rule.receivableAccountId
          } });
        }
      }
      const payableLineUpdates = postingLines.flatMap((line, index) =>
        line.accountId !== voucher.lines[index].accountId ? [{ id: voucher.lines[index].id, accountId: line.accountId }] : []
      );
      for (const line of payableLineUpdates) {
        await tx.voucherLine.update({ where: { id: line.id }, data: { accountId: line.accountId } });
      }

      const isPurchase = voucher.voucherType === VoucherType.purchase;
      if (isPurchase) {
        const sundryAccountIds = [...new Set(postingLines.filter((line) => !line.itemId).map((line) => line.accountId))];
        if (sundryAccountIds.length) {
          const vatSundries = await tx.billSundry.findMany({
            where: { companyId: user.companyId, accountId: { in: sundryAccountIds } },
            select: { name: true }
          });
          if (vatSundries.some((sundry) => isVatBillSundryName(sundry.name))) {
            throw new BadRequestException("VAT is calculated from purchase lines. Remove the VAT bill sundry to avoid duplicate tax.");
          }
        }
      }
      for (const line of postingLines.filter((entry) => entry.itemId || entry.taxCodeId || entry.inputVatCharged === true)) {
        if (line.taxAmount.gt(0) && !line.taxCodeId) {
          throw new BadRequestException("A purchase VAT amount requires a line tax code");
        }
        if (line.inputVatCharged === true && !line.taxCodeId) {
          throw new BadRequestException("Select the purchase line tax treatment before recording VAT from a vendor invoice");
        }
      }
      if (isPurchase) {
        const purchaseTaxLines = postingLines.filter((line) => line.taxCodeId);
        if (purchaseTaxLines.length) {
          const [company, supplier, taxes] = await Promise.all([
            tx.company.findUnique({ where: { id: user.companyId }, select: { name: true, address: true, panNumber: true, vatNumber: true, taxRegistrationStatus: true, vatEffectiveDate: true } }),
            tx.party.findFirst({ where: { id: voucher.partyId!, companyId: user.companyId }, select: { name: true, address: true, panNumber: true, vatNumber: true, taxRegistrationStatus: true } }),
            tx.taxCode.findMany({ where: { companyId: user.companyId, isActive: true, id: { in: purchaseTaxLines.map((line) => line.taxCodeId!) } } })
          ]);
          for (const line of purchaseTaxLines) {
            const tax = taxes.find((entry) => entry.id === line.taxCodeId);
            if (!tax) throw new BadRequestException("Select an active purchase tax code");
            if (!company || !supplier) throw new BadRequestException("Purchaser or vendor is unavailable");
            const companyVatRegistered = isCompanyVatRegisteredOnDate(company.taxRegistrationStatus, company.vatEffectiveDate, voucher.voucherDate);
            validateRegistrationIdentifiers({
              status: company.taxRegistrationStatus, panNumber: company.panNumber, vatNumber: company.vatNumber, label: "Purchasing company"
            });
            validateRegistrationIdentifiers({
              status: supplier.taxRegistrationStatus, panNumber: supplier.panNumber, vatNumber: supplier.vatNumber, label: "Vendor"
            });
            const recoveryPercent = new Prisma.Decimal(line.inputVatRecoveryPercent ?? 0);
            const hasImportTaxDocument = voucher.purchaseSupplyType === "import" &&
              Boolean(voucher.customsDeclarationNo?.trim() && voucher.customsDeclarationDate);
            if (!recoveryPercent.isZero() && !hasImportTaxDocument && !supplier.address?.trim()) {
              throw new BadRequestException("Recoverable input VAT requires the vendor address from its VAT invoice");
            }
            if (!recoveryPercent.isZero() && !company.address?.trim()) {
              throw new BadRequestException("Recoverable input VAT requires the purchaser address shown on the VAT invoice");
            }
            const hasSupplierVatInvoice = Boolean(
              isVatRegistered(supplier.taxRegistrationStatus, supplier.vatNumber) &&
              voucher.vendorInvoiceNo?.trim() && voucher.vendorInvoiceDate && voucher.purchaseDocumentKind !== "alternative"
            );
            const hasInputVatEvidence = hasSupplierVatInvoice || hasImportTaxDocument;
            const inputVatCharged = line.inputVatCharged ?? line.taxAmount.gt(0);
            if (inputVatCharged && !hasInputVatEvidence) {
              throw new BadRequestException("Input VAT needs a VAT vendor invoice or import customs declaration showing VAT");
            }
            if (!inputVatCharged && line.taxAmount.gt(0)) {
              throw new BadRequestException("Remove the input VAT amount when the vendor invoice does not show VAT");
            }
            if (hasImportTaxDocument && !hasSupplierVatInvoice && !recoveryPercent.isZero()) {
              if (!companyVatRegistered) {
                throw new BadRequestException("Recoverable import VAT requires a VAT-registered purchasing company");
              }
            } else {
              requireSupplierVatEvidence({
                companyStatus: company.taxRegistrationStatus,
                companyVatNumber: company.vatNumber,
                supplierStatus: supplier.taxRegistrationStatus,
                supplierVatNumber: supplier.vatNumber,
                hasSupplierInvoice: hasSupplierVatInvoice,
                recoveryPercent
              });
            }
            let breakdown = { net: line.debit, totalVat: new Prisma.Decimal(0), recoverable: new Prisma.Decimal(0), nonRecoverable: new Prisma.Decimal(0) };
            if (inputVatCharged && hasImportTaxDocument && !hasSupplierVatInvoice) {
              if (line.inputVatDocumentAmount === null) {
                throw new BadRequestException("Enter the VAT amount shown on the import customs document.");
              }
              if (recoveryPercent.gt(0) && !companyVatRegistered) {
                throw new BadRequestException("Recoverable import VAT requires a VAT-registered purchasing company");
              }
              const totalVat = line.inputVatDocumentAmount;
              const recoverable = totalVat.mul(recoveryPercent).div(100).toDecimalPlaces(2);
              breakdown = { net: line.debit, totalVat, recoverable, nonRecoverable: totalVat.sub(recoverable) };
            } else if (inputVatCharged) {
              breakdown = purchaseVat(line.debit, tax, recoveryPercent,
                companyVatRegistered, hasInputVatEvidence);
            }
            if (!line.taxAmount.equals(breakdown.totalVat)) throw new BadRequestException("Purchase VAT no longer matches the tax code and line value");
            const debit = breakdown.net.add(breakdown.nonRecoverable);
            await tx.voucherLine.update({
              where: { id: line.id }, data: { debit, taxAmount: breakdown.recoverable, nonRecoverableVat: breakdown.nonRecoverable, inputVatCharged }
            });
            line.debit = debit;
            line.taxAmount = breakdown.recoverable;
            line.nonRecoverableVat = breakdown.nonRecoverable;
          }
        }
      }

      const normalized = postingLines.map((l) => ({
        lineNo: l.lineNo,
        id: l.id,
        accountId: l.accountId,
        debit: l.debit,
        credit: l.credit,
        qty: (l as any).qty,
        taxCodeId: l.taxCodeId || undefined,
        taxAmount: l.taxAmount
      }));
      const taxLines = await this.buildTaxLines(user.companyId, voucher.voucherType, normalized, tx, voucher.originalPurchaseId ?? undefined);
      const company = await tx.company.findUnique({
        where: { id: user.companyId },
        include: { fiscalSessions: { where: { id: (await tx.company.findFirst({ where: { id: user.companyId } }))?.activeFiscalSessionId || undefined } } }
      });
      if (!company) throw new BadRequestException("Company not found");
      const postingDocumentCurrency = voucher.documentCurrency || company.baseCurrency;
      const exchangeRate = voucher.documentExchangeRate ?? new Prisma.Decimal(1);
      if (postingDocumentCurrency !== company.baseCurrency) {
        for (const line of normalized) {
          line.debit = line.debit.mul(exchangeRate).toDecimalPlaces(2);
          line.credit = line.credit.mul(exchangeRate).toDecimalPlaces(2);
          await tx.voucherLine.update({
            where: { id: line.id },
            data: { debit: line.debit, credit: line.credit }
          });
        }
        for (const line of taxLines) {
          line.debit = line.debit.mul(exchangeRate).toDecimalPlaces(2);
          line.credit = line.credit.mul(exchangeRate).toDecimalPlaces(2);
        }
      }
      const totals = this.computeTotals(
        [...normalized, ...taxLines].map((l) => ({ debit: l.debit, credit: l.credit }))
      );
      if (!totals.debit.equals(totals.credit)) throw new BadRequestException("Voucher not balanced");

      const activeSession = company.fiscalSessions[0];
      if (!activeSession) {
        throw new BadRequestException("No active fiscal session found. Please create and activate a fiscal session first.");
      }
      if (activeSession.isLocked) {
        throw new BadRequestException("The active fiscal session is locked.");
      }

      // Validate date is within session range
      if (voucher.voucherDate < activeSession.startDate || voucher.voucherDate > activeSession.endDate) {
        throw new BadRequestException(`Voucher date (${voucher.voucherDate.toISOString().split("T")[0]}) is outside the active fiscal session range (${activeSession.startDate.toISOString().split("T")[0]} to ${activeSession.endDate.toISOString().split("T")[0]}).`);
      }

      this.ensureVoucherDate(company, voucher.voucherDate);

      await this.validateReferences(user.companyId, {
        partyId: voucher.partyId || undefined,
        lines: postingLines.map((l) => ({
          accountId: l.accountId,
          partyId: l.partyId || undefined,
          itemId: l.itemId || undefined,
          qty: l.qty,
          taxCodeId: l.taxCodeId || undefined
        }))
      }, isPurchaseReturn ? undefined : voucher.voucherType, tx);

      let receiptAlreadyPosted = false;
      let postedPartySnapshot: Prisma.InputJsonValue | undefined;
      let postedIssuerSnapshot: Prisma.InputJsonValue | undefined;
      let documentCurrency: string | undefined;
      if (isPurchase || isPurchaseReturn) {
        const [party, catalog, original] = await Promise.all([
          tx.party.findFirst({ where: { companyId: user.companyId, id: voucher.partyId! } }),
          tx.item.findMany({ where: { companyId: user.companyId, id: { in: postingLines.flatMap((line) => line.itemId ? [line.itemId] : []) } } }),
          voucher.originalPurchaseId ? tx.voucher.findFirst({
            where: { companyId: user.companyId, id: voucher.originalPurchaseId },
            include: { lines: { select: { id: true, itemSnapshot: true } } }
          }) : null
        ]);
        if (!party) throw new BadRequestException("Vendor not found");
        postedPartySnapshot = original?.partySnapshot ?? identitySnapshot(party);
        postedIssuerSnapshot = original?.issuerSnapshot ?? identitySnapshot(company);
        documentCurrency = original?.documentCurrency ?? company.baseCurrency;
        for (const line of postingLines.filter((entry) => entry.itemId)) {
          const item = catalog.find((entry) => entry.id === line.itemId);
          const snapshot = original?.lines.find((entry) => entry.id === line.originalLineId)?.itemSnapshot;
          if (snapshot || item) await tx.voucherLine.update({
            where: { id: line.id }, data: { itemSnapshot: snapshot ?? itemSnapshot(item!) }
          });
        }

        const settings = await this.getInventorySettings(user.companyId, tx);
        if (isPurchase) {
          for (const item of catalog) {
            requireImportedGoodsHsCode(voucher.purchaseSupplyType === "import" && item.type === "goods"
              ? { ...item, origin: "imported" }
              : item);
          }
        }
        if (isPurchase && settings.inventoryTrackingEnabled) {
          for (const line of postingLines) {
            const item = catalog.find((entry) => entry.id === line.itemId);
            if (!item || item.type === "services" || !item.trackInventory) continue;
            const accountId = await this.inventory.resolveInventoryAssetAccountId(user.companyId, item, tx);
            if (line.accountId !== accountId) {
              await tx.voucherLine.update({ where: { id: line.id }, data: { accountId } });
            }
          }
        }
        if (isPurchaseReturn && voucher.returnStockMode === "physical" && !settings.inventoryTrackingEnabled) {
          throw new BadRequestException("Inventory tracking must be enabled before sending goods back");
        }
        if (isPurchase) {
        if (voucher.purchaseSupplyType === "import" && (!voucher.customsDeclarationNo?.trim() || !voucher.customsDeclarationDate)) {
          throw new BadRequestException("Import purchases need a customs declaration reference and date before posting.");
        }
          const alternative = voucher.purchaseDocumentKind === "alternative";
          const invoiceNo = voucher.vendorInvoiceNo?.trim();
          if (alternative) {
            if (!voucher.referenceNo?.trim()) throw new BadRequestException("Enter the alternative purchase document reference");
            if (postingLines.some((line) => line.taxAmount.gt(0))) {
              throw new BadRequestException("Input VAT requires vendor invoice documentation");
            }
          } else {
            if (!invoiceNo || !voucher.vendorInvoiceDate) throw new BadRequestException("Vendor invoice number and date are required");
            const duplicate = await tx.voucher.findFirst({
              where: {
                id: { not: voucher.id }, companyId: user.companyId, voucherType: "purchase", status: "posted",
                partyId: voucher.partyId, vendorInvoiceNo: { equals: invoiceNo, mode: "insensitive" },
                OR: [{ fiscalSessionId: activeSession.id }, { vendorInvoiceDate: voucher.vendorInvoiceDate }]
              },
              select: { id: true }
            });
            if (duplicate) throw new ConflictException("A posted purchase already uses this vendor invoice reference");
          }
          const explicitReceipt = await this.validateGoodsReceipt(
            tx, user.companyId, voucher.partyId, voucher.voucherType, voucher.goodsReceiptId, voucher.purchaseOrderId
          );
          const receipts = explicitReceipt ? [explicitReceipt] : voucher.purchaseOrderId ? await tx.goodsReceipt.findMany({
            where: { companyId: user.companyId, purchaseOrderId: voucher.purchaseOrderId, status: "posted" },
            include: { lines: true }
          }) : [];
          const tracked = new Set(catalog.filter((item) => item.trackInventory && item.type !== "services").map((item) => item.id));
          const stockLines = postingLines.filter((line) => line.itemId && tracked.has(line.itemId));
          if (receipts.some((receipt) => receipt.supplierId !== voucher.partyId || receipt.date > voucher.voucherDate)) {
            throw new BadRequestException("Linked goods receipt does not match the vendor or invoice date");
          }
          if (receipts.length) requireMatchingFulfillment(stockLines, receipts.flatMap((receipt) => receipt.lines), "goods receipt");
          receiptAlreadyPosted = receipts.length > 0;
        }
      }

      // Determine correct sequence and prefix based on voucher type from the ACTIVE SESSION
      let sequence: number;
      let prefix: string;
      let suffix: string;
      const seqUpdate: Record<string, number> = {};

      switch (voucher.voucherType) {
        case VoucherType.sales_invoice:
          sequence = activeSession.nextInvoiceNumber;
          prefix = activeSession.invoicePrefix;
          suffix = normalizeFiscalYearSuffix(activeSession.invoiceSuffix, activeSession.startDate, activeSession.endDate);
          seqUpdate.nextInvoiceNumber = sequence + 1;
          break;
        case VoucherType.purchase:
          sequence = activeSession.nextPurchaseNumber;
          prefix = activeSession.purchasePrefix;
          suffix = normalizeFiscalYearSuffix(activeSession.purchaseSuffix, activeSession.startDate, activeSession.endDate);
          seqUpdate.nextPurchaseNumber = sequence + 1;
          break;
        case VoucherType.purchase_return:
          sequence = activeSession.nextPurchaseReturnNumber;
          prefix = activeSession.purchaseReturnPrefix;
          suffix = normalizeFiscalYearSuffix(activeSession.purchaseReturnSuffix, activeSession.startDate, activeSession.endDate);
          seqUpdate.nextPurchaseReturnNumber = sequence + 1;
          break;
        case VoucherType.receipt:
          sequence = activeSession.nextReceiptNumber;
          prefix = activeSession.receiptPrefix;
          suffix = normalizeFiscalYearSuffix(activeSession.receiptSuffix, activeSession.startDate, activeSession.endDate);
          seqUpdate.nextReceiptNumber = sequence + 1;
          break;
        case VoucherType.payment:
          sequence = activeSession.nextPaymentNumber;
          prefix = activeSession.paymentPrefix;
          suffix = normalizeFiscalYearSuffix(activeSession.paymentSuffix, activeSession.startDate, activeSession.endDate);
          seqUpdate.nextPaymentNumber = sequence + 1;
          break;
        case VoucherType.contra:
          sequence = activeSession.nextContraNumber;
          prefix = activeSession.contraPrefix;
          suffix = normalizeFiscalYearSuffix(activeSession.contraSuffix, activeSession.startDate, activeSession.endDate);
          seqUpdate.nextContraNumber = sequence + 1;
          break;
        case VoucherType.journal:
        case VoucherType.opening:
          sequence = activeSession.nextJournalNumber;
          prefix = activeSession.journalPrefix;
          suffix = normalizeFiscalYearSuffix(activeSession.journalSuffix, activeSession.startDate, activeSession.endDate);
          seqUpdate.nextJournalNumber = sequence + 1;
          break;
        case VoucherType.reversal:
          sequence = activeSession.nextReversalNumber;
          prefix = activeSession.reversalPrefix;
          suffix = normalizeFiscalYearSuffix(activeSession.reversalSuffix, activeSession.startDate, activeSession.endDate);
          seqUpdate.nextReversalNumber = sequence + 1;
          break;
        default:
          sequence = activeSession.nextJournalNumber;
          prefix = activeSession.journalPrefix;
          suffix = normalizeFiscalYearSuffix(activeSession.journalSuffix, activeSession.startDate, activeSession.endDate);
          seqUpdate.nextJournalNumber = sequence + 1;
          break;
      }

      const p = prefix || "";
      const s = suffix || "";
      const formattedPrefix = p ? (p.endsWith("-") ? p : `${p}-`) : "";
      const formattedSuffix = s ? (s.startsWith("-") ? s : `-${s}`) : "";
      const voucherNumber = `${formattedPrefix}${sequence}${formattedSuffix}`;

      let dueDate = isPurchase ? voucher.dueDate ?? undefined : undefined;
      let dueDateBs = isPurchase ? voucher.dueDateBs ?? undefined : undefined;
      if (isPurchase && !dueDate) {
        const supplierTerms = await tx.party.findFirst({
          where: { id: voucher.partyId!, companyId: user.companyId }, select: { creditDays: true }
        });
        dueDate = deriveDueDate(voucher.voucherDate, supplierTerms?.creditDays);
        if (dueDate) dueDateBs = adToBsDate(dueDate);
      }
      if (dueDate && dueDate < voucher.voucherDate) throw new BadRequestException("Purchase due date cannot be before the invoice date");

      const posted = await tx.voucher.update({
        where: { id: voucher.id },
        data: {
          status: VoucherStatus.posted,
          postedAt: new Date(),
          postedByUserId: user.sub,
          voucherNumber,
          dueDate: dueDate ?? null,
          dueDateBs: dueDateBs ?? null,
          partySnapshot: postedPartySnapshot,
          issuerSnapshot: postedIssuerSnapshot,
          documentCurrency,
          fiscalSessionId: activeSession.id
        }
      });

      if (isPurchase || isPurchaseReturn) {
        const purchaseTaxCodes = await tx.taxCode.findMany({
          where: { companyId: user.companyId, id: { in: postingLines.map((line) => line.taxCodeId).filter(Boolean) as string[] } },
          select: { id: true, name: true, rate: true, treatment: true, inputTaxAccountId: true, outputTaxAccountId: true }
        });
        const purchaseTaxById = new Map(purchaseTaxCodes.map((code) => [code.id, code]));
        const vatRows = postingLines.filter((line) => line.taxCodeId && (isPurchaseReturn || line.inputVatCharged)).map((line) => ({
          companyId: user.companyId, voucherId: voucher.id, partyId: voucher.partyId, date: voucher.voucherDate,
          type: "purchase", taxCodeId: line.taxCodeId,
          rateSnapshot: purchaseTaxById.get(line.taxCodeId!)?.rate ?? null,
          treatmentSnapshot: purchaseTaxById.get(line.taxCodeId!)?.treatment ?? null,
          taxCodeNameSnapshot: purchaseTaxById.get(line.taxCodeId!)?.name ?? null,
          inputTaxAccountIdSnapshot: purchaseTaxById.get(line.taxCodeId!)?.inputTaxAccountId ?? null,
          outputTaxAccountIdSnapshot: purchaseTaxById.get(line.taxCodeId!)?.outputTaxAccountId ?? null,
          companyTaxRegistrationStatusSnapshot: company.taxRegistrationStatus,
          companyVatEffectiveDateSnapshot: company.vatEffectiveDate,
          partyTaxRegistrationStatusSnapshot: (postedPartySnapshot as { taxRegistrationStatus?: string | null } | undefined)?.taxRegistrationStatus ?? null,
          companyPanNumberSnapshot: company.panNumber,
          companyVatNumberSnapshot: company.vatNumber,
          partyPanNumberSnapshot: (postedPartySnapshot as { panNumber?: string | null } | undefined)?.panNumber ?? null,
          partyVatNumberSnapshot: (postedPartySnapshot as { vatNumber?: string | null } | undefined)?.vatNumber ?? null,
          transactionTypeSnapshot: voucher.purchaseSupplyType ?? "domestic",
          evidenceReferenceSnapshot: voucher.purchaseSupplyType === "import" ? voucher.customsDeclarationNo ?? voucher.vendorInvoiceNo ?? null : voucher.vendorInvoiceNo ?? voucher.customsDeclarationNo ?? null,
          evidenceDateSnapshot: voucher.purchaseSupplyType === "import" ? voucher.customsDeclarationDate ?? voucher.vendorInvoiceDate ?? null : voucher.vendorInvoiceDate ?? voucher.customsDeclarationDate ?? null,
          inputVatCharged: Boolean(line.inputVatCharged),
          nonRecoverableVatAmount: line.nonRecoverableVat ?? new Prisma.Decimal(0),
          taxableAmount: isPurchaseReturn ? line.credit.neg() : line.debit.sub(line.nonRecoverableVat ?? 0),
          vatAmount: isPurchaseReturn ? line.taxAmount.neg() : line.taxAmount
        }));
        if (vatRows.length) await tx.vatRegisterLine.createMany({ data: vatRows });
      }

      await tx.fiscalSession.update({
        where: { id: activeSession.id },
        data: seqUpdate
      });

      if (taxLines.length) {
        await tx.voucherLine.createMany({
          data: taxLines.map((l) => ({
            voucherId: voucher.id,
            companyId: user.companyId,
            lineNo: l.lineNo,
            accountId: l.accountId,
            description: l.description,
            debit: l.debit,
            credit: l.credit,
            qty: l.qty || new Prisma.Decimal(0),
            taxCodeId: l.taxCodeId,
            taxAmount: l.taxAmount
          }))
        });
      }

      // Create stock ledger entries for item-related lines with batch-aware outgoing allocation (FEFO).
      const itemLines = receiptAlreadyPosted || voucher.returnStockMode === "financial_only" ? [] : postingLines.filter((line) => line.itemId);
      if (itemLines.length > 0) {
        const inventorySettings = await this.getInventorySettings(user.companyId, tx);
        if (!inventorySettings.inventoryTrackingEnabled) {
          const result = await tx.voucher.findUnique({ where: { id: posted.id }, include: { lines: true } });
          if (idempotencyKey && guard?.kind === "new" && result) {
            await tx.apiIdempotency.create({
              data: {
                companyId: user.companyId,
                userId: user.sub,
                key: idempotencyKey,
                action: "voucher.post",
                requestHash: guard.requestHash,
                responseJson: this.toJsonSafe(result)
              }
            });
          }
          return result;
        }

        const itemIds = Array.from(new Set(itemLines.map((line) => (line as any).itemId).filter(Boolean))) as string[];
        const itemMap = new Map(
          (await tx.item.findMany({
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
          })).map((item) => [item.id, item])
        );
        const stockEntries: Array<{
          companyId: string;
          itemId: string;
          date: Date;
          dateBs?: string;
          voucherId: string;
          sourceDocumentType?: string;
          sourceDocumentId?: string;
          qtyIn: Prisma.Decimal;
          qtyOut: Prisma.Decimal;
          rate: Prisma.Decimal;
          amount: Prisma.Decimal;
          warehouseId?: string | null;
          binId?: string | null;
          batchNo?: string | null;
          lotNo?: string | null;
          expiryDate?: Date | null;
          expiryDateBs?: string | null;
        }> = [];

        for (const line of itemLines) {
          const l = line as any; // Cast to access qty
          const item = itemMap.get(l.itemId!);
          if (!item || (item as any).type === "services" || (item as any).trackInventory === false) continue;

          const isStockIn = voucher.voucherType === VoucherType.purchase;
          const isStockOut = voucher.voucherType === VoucherType.sales_invoice || voucher.voucherType === VoucherType.purchase_return;

          // Determine quantity based on voucher type
          let qtyIn = new Prisma.Decimal(0);
          let qtyOut = new Prisma.Decimal(0);
          let amount = new Prisma.Decimal(0);
          let rate = new Prisma.Decimal(0);

          // Use the stored quantity from the line, or default to 1 if 0/null (fallback)
          const quantity = (l.qty && l.qty.equals(0) === false) ? l.qty : new Prisma.Decimal(1);
          const scope = await this.normalizeInventoryLine(tx, user.companyId, inventorySettings, item, {
            warehouseId: l.warehouseId,
            binId: l.binId,
            batchNo: l.batchNo,
            lotNo: l.lotNo,
            expiryDate: l.expiryDate,
            expiryDateBs: l.expiryDateBs,
            serialNumbers: l.serialNumbers
          }, quantity);

          if (isStockIn) {
            // Stock-in vouchers use debit for purchases and credit reversal for sales returns.
            amount = l.debit;
            qtyIn = quantity; // Use stored qty
            // Prevent division by zero if quantity is somehow 0
            rate = quantity.equals(0) ? new Prisma.Decimal(0) : amount.div(quantity);
          } else if (isStockOut) {
            // Stock-out vouchers use credit for sales and debit reversal for purchase returns.
            amount = l.credit;
            if (voucher.voucherType === VoucherType.purchase_return && amount.equals(0)) amount = l.debit;
            qtyOut = quantity; // Use stored qty
            rate = quantity.equals(0) ? new Prisma.Decimal(0) : amount.div(quantity);
          }

          if (qtyOut.gt(0)) {
            if (!inventorySettings.allowNegativeStock) {
              const available = await this.getScopedStock(tx, user.companyId, l.itemId!, scope);
              if (available.sub(qtyOut).lt(0)) {
                throw new BadRequestException(`Insufficient stock for ${(item as any).name}`);
              }
            }
            const cost = await this.inventory.consumeInventoryCost(tx, {
              companyId: user.companyId,
              itemId: l.itemId!,
              qty: qtyOut,
              costingMethod: inventorySettings.costingMethod,
              allowNegative: inventorySettings.allowNegativeStock,
              warehouseId: scope.warehouseId,
              binId: scope.binId,
              batchNo: scope.batchNo,
              lotNo: scope.lotNo,
              expiryDate: scope.expiryDate
            });
            if (voucher.voucherType === VoucherType.purchase_return && voucher.returnStockMode === "physical") {
              assertPhysicalReturnCarryingValue(new Prisma.Decimal(l.credit ?? 0), cost.amount);
            }
            rate = cost.unitCost;
            amount = cost.amount;
            stockEntries.push({
              companyId: user.companyId,
              itemId: l.itemId!,
              date: voucher.voucherDate,
              dateBs: voucher.voucherDateBs || undefined,
              voucherId: voucher.id,
              sourceDocumentType: "voucher",
              sourceDocumentId: voucher.id,
              warehouseId: scope.warehouseId,
              binId: scope.binId,
              qtyIn: new Prisma.Decimal(0),
              qtyOut,
              rate,
              amount,
              batchNo: scope.batchNo,
              lotNo: scope.lotNo,
              expiryDate: scope.expiryDate,
              expiryDateBs: scope.expiryDateBs
            });
            if (scope.serialNumbers.length) {
              const serialRows = await this.ensureSerialsAvailable(tx, user.companyId, l.itemId!, scope.serialNumbers, scope);
              await tx.serialNumber.updateMany({
                where: { id: { in: serialRows.map((serial) => serial.id) } },
                data: {
                  status: voucher.voucherType === VoucherType.purchase_return ? "returned" : "sold"
                }
              });
            }
            continue;
          }

          stockEntries.push({
            companyId: user.companyId,
            itemId: l.itemId!,
            date: voucher.voucherDate,
            dateBs: voucher.voucherDateBs || undefined,
            voucherId: voucher.id,
            sourceDocumentType: "voucher",
            sourceDocumentId: voucher.id,
            warehouseId: scope.warehouseId,
            binId: scope.binId,
            qtyIn,
            qtyOut,
            rate,
            amount,
            batchNo: scope.batchNo,
            lotNo: scope.lotNo,
            expiryDate: scope.expiryDate,
            expiryDateBs: scope.expiryDateBs
          });
          if (qtyIn.gt(0) && scope.serialNumbers.length) {
            const existing = await tx.serialNumber.findMany({
              where: {
                companyId: user.companyId,
                itemId: l.itemId!,
                serialNo: { in: scope.serialNumbers }
              },
              select: { id: true, serialNo: true, status: true }
            });
            const duplicateAvailable = existing.find((serial) => serial.status === "available");
            if (duplicateAvailable) {
              throw new BadRequestException(`Serial number already available: ${duplicateAvailable.serialNo}`);
            }
            if (existing.length) {
              await tx.serialNumber.updateMany({
                where: { id: { in: existing.map((serial) => serial.id) } },
                data: {
                  status: "available",
                  warehouseId: scope.warehouseId,
                  binId: scope.binId
                }
              });
            }
            const existingSet = new Set(existing.map((serial) => serial.serialNo.toLowerCase()));
            const toCreate = scope.serialNumbers.filter((serial) => !existingSet.has(serial.toLowerCase()));
            if (toCreate.length) {
              await tx.serialNumber.createMany({
                data: toCreate.map((serialNo) => ({
                  companyId: user.companyId,
                  itemId: l.itemId!,
                  serialNo,
                  warehouseId: scope.warehouseId,
                  binId: scope.binId,
                  status: "available"
                }))
              });
            }
          }
        }

        if (stockEntries.length) {
          for (const entry of stockEntries) {
            const ledger = await tx.stockLedger.create({ data: entry });
            if (entry.qtyIn.gt(0)) {
              await this.inventory.receiveInventoryLayer(tx, {
                companyId: entry.companyId,
                itemId: entry.itemId,
                qty: entry.qtyIn,
                unitCost: entry.rate,
                date: entry.date,
                sourceLedgerId: ledger.id,
                sourceVoucherId: entry.voucherId,
                sourceType: String(voucher.voucherType),
                warehouseId: entry.warehouseId ?? null,
                binId: entry.binId ?? null,
                batchNo: entry.batchNo ?? null,
                lotNo: entry.lotNo ?? null,
                expiryDate: entry.expiryDate ?? null,
                expiryDateBs: entry.expiryDateBs ?? null
              });
            }
          }
        }
      }


      const result = await tx.voucher.findUnique({ where: { id: posted.id }, include: { lines: true } });
      if (idempotencyKey && guard?.kind === "new" && result) {
        await tx.apiIdempotency.create({
          data: {
            companyId: user.companyId,
            userId: user.sub,
            key: idempotencyKey,
            action: "voucher.post",
            requestHash: guard.requestHash,
            responseJson: this.toJsonSafe(result)
          }
        });
      }
      return result;
    });
  }

  async void(user: AuthUser, voucherId: string, idempotencyKey?: string) {
    const guard = await this.idempotencyGuard(user, "voucher.void", idempotencyKey, { voucherId });
    if (guard?.kind === "existing") {
      return guard.response;
    }

    return this.prisma.$transaction(async (tx) => {
      await lockCompanyPosting(tx, user.companyId);
      const voucher = await tx.voucher.findFirst({
        where: { id: voucherId, companyId: user.companyId },
        include: { lines: true }
      });
      if (!voucher) throw new NotFoundException("Voucher not found");
      if (voucher.status !== VoucherStatus.posted) throw new ForbiddenException("Only posted vouchers can be voided");
      if (voucher.voucherType === VoucherType.reversal || voucher.reversalOfVoucherId) {
        throw new ForbiddenException("System-generated reversal vouchers cannot be voided independently");
      }
      const linkedInvoice = await tx.invoice.findFirst({ where: { voucherId, companyId: user.companyId }, select: { id: true } });
      if (linkedInvoice) throw new ConflictException("Void the sales document through the invoice workflow");
      const linkedReturn = await tx.voucher.findFirst({
        where: { companyId: user.companyId, originalPurchaseId: voucherId, status: VoucherStatus.posted }, select: { id: true }
      });
      if (linkedReturn) throw new ConflictException("Reverse the linked purchase returns before voiding the original purchase");
      const stockMovement = await tx.stockLedger.findFirst({ where: { voucherId }, select: { id: true } });
      if (stockMovement) throw new ConflictException("Voiding a voucher with stock movements requires an inventory reversal");
      if (voucher.lines.some((line) => line.withholdingRuleId)) {
        const activeRemittance = await tx.tdsRemittanceAllocation.findFirst({
          where: { withholdingVoucherLineId: { in: voucher.lines.map((line) => line.id) }, remittance: { companyId: user.companyId, status: { in: ["draft", "posted"] } } },
          select: { id: true }
        });
        if (activeRemittance) throw new ConflictException("Reverse or cancel the TDS remittance before reversing its withholding voucher.");
      }

      const company = await tx.company.findUnique({ where: { id: user.companyId } });
      if (!company) throw new BadRequestException("Company not found");
      this.ensureVoucherDate(company, voucher.voucherDate);
      const reversalDate = new Date();
      const session = await tx.fiscalSession.findFirst({
        where: { companyId: voucher.companyId, startDate: { lte: reversalDate }, endDate: { gte: reversalDate } },
        orderBy: { startDate: "desc" }
      });
      if (!session || session.isLocked) throw new BadRequestException("An active unlocked fiscal session is required for reversal");
      const reversalSequence = session.nextReversalNumber;
      const reversalPrefix = session.reversalPrefix || "REV";
      const normalizedReversalSuffix = normalizeFiscalYearSuffix(session.reversalSuffix, session.startDate, session.endDate);
      const reversalSuffix = normalizedReversalSuffix ? (normalizedReversalSuffix.startsWith("-") ? normalizedReversalSuffix : `-${normalizedReversalSuffix}`) : "";
      const reversalNumber = `${reversalPrefix.endsWith("-") ? reversalPrefix : `${reversalPrefix}-`}${reversalSequence}${reversalSuffix}`;

      const reversal = await tx.voucher.create({
        data: {
          companyId: voucher.companyId,
          voucherType: VoucherType.reversal,
          status: VoucherStatus.posted,
          voucherNumber: reversalNumber,
          voucherDate: reversalDate,
          partyId: voucher.partyId,
          memo: `Reversal of ${voucher.voucherNumber || voucher.id}`,
          postedAt: reversalDate,
          postedByUserId: user.sub,
          fiscalSessionId: session.id,
          reversalOfVoucherId: voucher.id,
          lines: {
            create: voucher.lines.map((l, idx) => ({
              companyId: voucher.companyId,
              lineNo: idx + 1,
              accountId: l.accountId,
              partyId: l.partyId,
              itemId: l.itemId,
              description: l.description,
              debit: l.credit,
              credit: l.debit,
              taxCodeId: l.taxCodeId,
              taxAmount: l.taxAmount,
              withholdingRuleId: l.withholdingRuleId,
              withholdingBaseAmount: l.withholdingBaseAmount,
              withholdingConfirmed: l.withholdingConfirmed,
              withholdingCertificateReference: l.withholdingCertificateReference,
              withholdingRateSnapshot: l.withholdingRateSnapshot,
              withholdingCodeSnapshot: l.withholdingCodeSnapshot,
              withholdingDirectionSnapshot: l.withholdingDirectionSnapshot,
              withholdingCalculationBaseSnapshot: l.withholdingCalculationBaseSnapshot,
              withholdingNameSnapshot: l.withholdingNameSnapshot,
              withholdingLegalReferenceSnapshot: l.withholdingLegalReferenceSnapshot,
              withholdingAccountIdSnapshot: l.withholdingAccountIdSnapshot
            }))
          }
        }
      });
      const originalVatRows = await tx.vatRegisterLine.findMany({ where: { companyId: user.companyId, voucherId: voucher.id } });
      if (originalVatRows.length) {
        await tx.vatRegisterLine.createMany({ data: originalVatRows.map((row) => ({
          companyId: user.companyId, voucherId: reversal.id, date: reversalDate, partyId: row.partyId,
          taxableAmount: row.taxableAmount.neg(), vatAmount: row.vatAmount.neg(), type: row.type,
          taxCodeId: row.taxCodeId, rateSnapshot: row.rateSnapshot, treatmentSnapshot: row.treatmentSnapshot,
          taxCodeNameSnapshot: row.taxCodeNameSnapshot, inputTaxAccountIdSnapshot: row.inputTaxAccountIdSnapshot,
          outputTaxAccountIdSnapshot: row.outputTaxAccountIdSnapshot,
          companyTaxRegistrationStatusSnapshot: row.companyTaxRegistrationStatusSnapshot,
          companyVatEffectiveDateSnapshot: row.companyVatEffectiveDateSnapshot,
          partyTaxRegistrationStatusSnapshot: row.partyTaxRegistrationStatusSnapshot,
          companyPanNumberSnapshot: row.companyPanNumberSnapshot,
          companyVatNumberSnapshot: row.companyVatNumberSnapshot,
          partyPanNumberSnapshot: row.partyPanNumberSnapshot,
          partyVatNumberSnapshot: row.partyVatNumberSnapshot,
          transactionTypeSnapshot: row.transactionTypeSnapshot,
          evidenceReferenceSnapshot: row.evidenceReferenceSnapshot,
          evidenceDateSnapshot: row.evidenceDateSnapshot,
          inputVatCharged: row.inputVatCharged,
          nonRecoverableVatAmount: row.nonRecoverableVatAmount?.neg() ?? null
        })) });
      }
      await tx.fiscalSession.update({ where: { id: session.id }, data: { nextReversalNumber: { increment: 1 } } });

      await tx.voucher.update({
        where: { id: voucher.id },
        data: {
          status: VoucherStatus.void,
          voidedAt: new Date(),
          voidedByUserId: user.sub
        }
      });

      const result = { voidedVoucherId: voucher.id, reversalVoucherId: reversal.id };
      if (idempotencyKey && guard?.kind === "new") {
        await tx.apiIdempotency.create({
          data: {
            companyId: user.companyId,
            userId: user.sub,
            key: idempotencyKey,
            action: "voucher.void",
            requestHash: guard.requestHash,
            responseJson: this.toJsonSafe(result)
          }
        });
      }
      return result;
    });
  }

  async getById(user: AuthUser, voucherId: string) {
    let voucher = await this.prisma.voucher.findFirst({
      where: { id: voucherId, companyId: user.companyId },
      include: {
        lines: {
          include: {
            item: { select: { id: true, name: true, hsCode: true, productType: true, size: true, model: true, brand: true, unit: true, type: true, trackInventory: true, isSerialized: true } },
            account: { select: { id: true, code: true, name: true, type: true, controlPurpose: true } },
            party: { select: { id: true, name: true } },
            returnLines: { where: { voucher: { companyId: user.companyId, status: "posted" } }, select: { qty: true, credit: true, serialNumbers: true } }
          },
        },
        party: {
          select: { id: true, name: true, address: true, panNumber: true, vatNumber: true }
        },
        originalPurchase: { select: { id: true, voucherNumber: true, vendorInvoiceNo: true, vendorInvoiceDate: true, voucherDate: true } }
        ,reversalOfVoucher: { select: { id: true, voucherNumber: true, voucherDate: true, status: true, voidedAt: true, voidedByUserId: true, memo: true } }
        ,reversals: { select: { id: true, voucherNumber: true, voucherDate: true, status: true, memo: true, createdAt: true } }
      }
    });
    if (!voucher) throw new NotFoundException("Voucher not found");

    const draftData = voucher.draftData;
    const draftLines = draftData && typeof draftData === "object" && !Array.isArray(draftData) && Array.isArray(draftData.lines)
      ? draftData.lines
      : [];
    const recoveredPartyIds = new Map<number, string>();
    for (const line of voucher.lines) {
      if (line.partyId) continue;
      const draftLine = draftLines[line.lineNo - 1];
      if (!draftLine || typeof draftLine !== "object" || Array.isArray(draftLine)) continue;
      const partyId = draftLine.partyId;
      if (typeof partyId === "string") recoveredPartyIds.set(line.lineNo, partyId);
    }

    const recoveredPartyIdsList = Array.from(new Set(recoveredPartyIds.values()));
    const recoveredParties = recoveredPartyIdsList.length
      ? await this.prisma.party.findMany({
          where: { companyId: user.companyId, id: { in: recoveredPartyIdsList } },
          select: { id: true, name: true }
        })
      : [];
    const recoveredPartyById = new Map(recoveredParties.map((party) => [party.id, party]));
    voucher = {
      ...voucher,
      lines: voucher.lines.map((line) => {
        const partyId = line.partyId || recoveredPartyIds.get(line.lineNo);
        const party = line.party ?? (partyId ? recoveredPartyById.get(partyId) : undefined);
        return partyId && party ? { ...line, partyId, party } : line;
      })
    };

    if (voucher.voucherType !== VoucherType.purchase && voucher.voucherType !== VoucherType.purchase_return) return voucher;

    const accountIds = Array.from(new Set(voucher.lines.map((line) => line.accountId)));
    const sundryAccounts = accountIds.length
      ? await this.prisma.billSundry.findMany({
          where: { companyId: user.companyId, accountId: { in: accountIds } },
          select: { accountId: true, name: true, type: true },
        })
      : [];
    const sundryByAccount = new Map(sundryAccounts.map((sundry) => [sundry.accountId, sundry]));
    const vendorBalancingAccountIds = new Set(voucher.lines.flatMap((line) => {
      if (line.itemId) return [];
      const isPartyLine = line.partyId === voucher.partyId;
      const isLegacyPartyLine = !line.partyId && Number(line.debit) > 0 && Number(line.credit) === 0 && line.description === voucher.memo;
      return isPartyLine || isLegacyPartyLine ? [line.accountId] : [];
    }));
    const sundries = voucher.lines.flatMap((line) => {
      const sundry = sundryByAccount.get(line.accountId);
      if (line.itemId || vendorBalancingAccountIds.has(line.accountId)) return [];
      if (!sundry && line.taxCodeId) return [];
      if (!sundry && !line.description && !voucher.purchaseOrderId) return [];
      return [{
        id: line.id,
        name: sundry?.name || line.description || line.account?.name || "Bill sundry",
        type: voucher.purchaseOrderId
          ? (line.credit.gt(0) ? "less" : "add")
          : sundry?.type ?? (line.credit.gt(0) ? "less" : "add"),
        amount: Number(line.debit) || Number(line.credit) || 0,
      }];
    });

    return {
      ...voucher,
      lines: voucher.lines.map(({ returnLines, ...line }) => {
        const returnedQty = returnLines.reduce((sum, entry) => sum.add(entry.qty), new Prisma.Decimal(0));
        const returnedAmount = returnLines.reduce((sum, entry) => sum.add(entry.credit ?? 0), new Prisma.Decimal(0));
        const returnedSerialNumbers = returnLines.flatMap((entry) => entry.serialNumbers ?? []);
        const returnableSerials = getReturnableSerialNumbers(line.serialNumbers, returnedSerialNumbers);
        return {
          ...line,
          returnedQty,
          returnableQty: line.qty.sub(returnedQty),
          returnedAmount,
          returnableAmount: Prisma.Decimal.max(line.debit.sub(returnedAmount), 0),
          returnedSerialNumbers,
          returnableSerialNumbers: returnableSerials
        };
      }),
      sundries
    };
  }

  async list(
    user: AuthUser,
    filters: {
      status?: VoucherStatus | "unposted";
      voucherType?: VoucherType;
      partyId?: string;
      createdByUserId?: string;
      postedByUserId?: string;
      voidedByUserId?: string;
      voucherNumber?: string;
      memo?: string;
      q?: string;
      from?: Date;
      to?: Date;
      skip?: number;
      take?: number;
    }
  ) {
    const where: Prisma.VoucherWhereInput = { companyId: user.companyId };
    if (filters.status) where.status = filters.status === "unposted" ? { in: ["draft", "pending_post"] } : filters.status;
    if (filters.voucherType) where.voucherType = filters.voucherType;
    if (filters.partyId) where.partyId = filters.partyId;
    if (filters.createdByUserId) where.createdByUserId = filters.createdByUserId;
    if (filters.postedByUserId) where.postedByUserId = filters.postedByUserId;
    if (filters.voidedByUserId) where.voidedByUserId = filters.voidedByUserId;
    if (filters.voucherNumber) where.voucherNumber = filters.voucherNumber;
    if (filters.memo) where.memo = { contains: filters.memo, mode: "insensitive" };
    if (filters.from || filters.to) {
      where.voucherDate = {};
      if (filters.from) (where.voucherDate as Prisma.DateTimeFilter).gte = filters.from;
      if (filters.to) (where.voucherDate as Prisma.DateTimeFilter).lte = filters.to;
    }
    if (filters.q) {
      where.OR = [
        { voucherNumber: { contains: filters.q, mode: "insensitive" } },
        { memo: { contains: filters.q, mode: "insensitive" } },
        { additionalNote: { contains: filters.q, mode: "insensitive" } },
        { party: { name: { contains: filters.q, mode: "insensitive" } } }
      ];
    }

    const [total, data] = await this.prisma.$transaction([
      this.prisma.voucher.count({ where }),
      this.prisma.voucher.findMany({
        where,
        orderBy: [{ voucherDate: "desc" }, { createdAt: "desc" }],
        skip: filters.skip || 0,
        take: filters.take || 50,
        include: {
          invoice: {
            select: {
              id: true,
              invoiceNo: true,
              originalInvoice: { select: { invoiceNo: true } }
            }
          },
          originalPurchase: { select: { voucherNumber: true, vendorInvoiceNo: true } },
          party: { select: { id: true, name: true, panNumber: true, vatNumber: true } },
          lines: {
            include: {
              item: { select: { id: true, name: true, sku: true } },
              account: { select: { id: true, name: true, code: true } },
              party: { select: { id: true, name: true } }
            }
          },
          stockLedger: {
            select: {
              id: true,
              itemId: true,
              qtyIn: true,
              qtyOut: true,
              rate: true
            }
          }
        }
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

  async listAttachments(user: AuthUser, voucherId: string) {
    const voucher = await this.prisma.voucher.findFirst({
      where: { id: voucherId, companyId: user.companyId }
    });
    if (!voucher) throw new NotFoundException("Voucher not found");

    return this.prisma.voucherAttachment.findMany({
      where: { voucherId: voucher.id, companyId: user.companyId },
      orderBy: { createdAt: "desc" },
      include: {
        uploadedByUser: { select: { id: true, email: true, name: true } }
      }
    });
  }

  async getAttachmentUrl(user: AuthUser, voucherId: string, attachmentId: string) {
    const voucher = await this.prisma.voucher.findFirst({
      where: { id: voucherId, companyId: user.companyId }
    });
    if (!voucher) throw new NotFoundException("Voucher not found");

    const attachment = await this.prisma.voucherAttachment.findFirst({
      where: { id: attachmentId, voucherId: voucher.id, companyId: user.companyId }
    });
    if (!attachment) throw new NotFoundException("Attachment not found");

    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const url = `https://files.local/${attachment.storageKey}?expires=${encodeURIComponent(
      expiresAt.toISOString()
    )}`;

    return {
      attachmentId: attachment.id,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      url,
      expiresAt
    };
  }

  async addAttachment(
    user: AuthUser,
    voucherId: string,
    input: { fileName: string; mimeType: string; sizeBytes: number; storageKey: string }
  ) {
    const voucher = await this.prisma.voucher.findFirst({
      where: { id: voucherId, companyId: user.companyId }
    });
    if (!voucher) throw new NotFoundException("Voucher not found");
    if (voucher.status === VoucherStatus.void) {
      throw new ForbiddenException("Cannot attach to void vouchers");
    }

    return this.prisma.voucherAttachment.create({
      data: {
        companyId: user.companyId,
        voucherId: voucher.id,
        uploadedByUserId: user.sub,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        storageKey: input.storageKey
      }
    });
  }

  async removeAttachment(user: AuthUser, voucherId: string, attachmentId: string) {
    const voucher = await this.prisma.voucher.findFirst({
      where: { id: voucherId, companyId: user.companyId }
    });
    if (!voucher) throw new NotFoundException("Voucher not found");

    const attachment = await this.prisma.voucherAttachment.findFirst({
      where: { id: attachmentId, voucherId: voucher.id, companyId: user.companyId }
    });
    if (!attachment) throw new NotFoundException("Attachment not found");

    await this.prisma.voucherAttachment.delete({ where: { id: attachment.id } });
    return { id: attachment.id, deleted: true };
  }
}
