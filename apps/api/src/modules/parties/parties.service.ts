import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { CoaControlPurpose, Prisma, VoucherStatus, VoucherType } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import { validateRegistrationIdentifiers } from "../../common/transactions/transaction-validation";
import { lockCompanyPosting } from "../../common/transactions/posting-lock";
import { postedVoucherWhere, settlementAsOf, unreversedDocumentWhere } from "../../common/transactions/reporting-history";
import { companyDateExclusiveCutoff } from "../../common/date/company-date-boundary";

@Injectable()
export class PartiesService {
  constructor(private prisma: PrismaService) { }

  private async validateTdsRuleAssignments(companyId: string, partyType: string, tdsEligible: boolean, payableRuleId?: string | null, receivableRuleId?: string | null) {
    if (!tdsEligible && (payableRuleId || receivableRuleId)) throw new BadRequestException("Turn on TDS eligibility before assigning TDS rules to this party.");
    if (!payableRuleId && !receivableRuleId) return;
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { tdsEnabled: true } });
    if (!company?.tdsEnabled) throw new BadRequestException("Enable TDS in Tax Configuration before assigning a party rule.");
    const checks = [
      payableRuleId ? { id: payableRuleId, direction: "withheld_by_company", appliesTo: "payment", allowed: partyType === "supplier" || partyType === "both" } : null,
      receivableRuleId ? { id: receivableRuleId, direction: "withheld_from_company", appliesTo: "receipt", allowed: partyType === "customer" || partyType === "both" } : null
    ].filter(Boolean) as Array<{ id: string; direction: string; appliesTo: string; allowed: boolean }>;
    if (checks.some((check) => !check.allowed)) throw new BadRequestException("The selected TDS rule does not match this party type.");
    const rules = await this.prisma.withholdingTaxRule.findMany({ where: { companyId, id: { in: checks.map((check) => check.id) }, isActive: true } });
    if (rules.length !== checks.length || checks.some((check) => {
      const rule = rules.find((candidate) => candidate.id === check.id);
      return !rule || rule.direction !== check.direction || (rule.appliesTo !== "both" && rule.appliesTo !== check.appliesTo);
    })) throw new BadRequestException("Choose active TDS rules that match the party’s vendor/customer role.");
  }

  private async accountingDateCutoff(companyId: string, asOf: Date) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
    if (!company) throw new NotFoundException("Company not found");
    return companyDateExclusiveCutoff(asOf, company.timezone || "UTC");
  }

  private async idempotencyGuard(
    user: AuthUser,
    action: string,
    idempotencyKey: string,
    payload: unknown,
    db: Prisma.TransactionClient | PrismaService = this.prisma
  ) {
    const requestHash = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
    const existing = await db.apiIdempotency.findUnique({
      where: { companyId_key_action: { companyId: user.companyId, key: idempotencyKey, action } }
    });
    if (existing) {
      if (existing.requestHash && existing.requestHash !== requestHash) {
        throw new ConflictException("Idempotency key reused with different payload");
      }
      return { kind: "existing" as const, response: existing.responseJson };
    }
    return { kind: "new" as const, requestHash };
  }

  private async storeIdempotency(
    user: AuthUser,
    action: string,
    idempotencyKey: string,
    requestHash: string,
    response: unknown,
    db: Prisma.TransactionClient
  ) {
    await db.apiIdempotency.create({
      data: {
        companyId: user.companyId,
        userId: user.sub,
        key: idempotencyKey,
        action,
        requestHash,
        responseJson: JSON.parse(JSON.stringify(response)) as Prisma.InputJsonValue
      }
    });
  }

  private async resolveDefaultControlAccount(companyId: string, type: "receivable" | "payable") {
    const accountCode = type === "receivable" ? "1121" : "3111";
    const accountType = type === "receivable" ? "asset" : "liability";
    const account = await this.prisma.chartOfAccount.findFirst({
      where: { companyId, type: accountType, controlPurpose: type === "receivable" ? "trade_receivable" : "trade_payable", isActive: true, isPostable: true },
      orderBy: [{ code: "asc" }]
    });

    if (!account) {
      throw new BadRequestException(
        type === "receivable"
          ? "A trade receivable control account is missing. Configure an active postable asset ledger with trade receivable purpose."
          : "A trade payable control account is missing. Configure an active postable liability ledger with trade payable purpose."
      );
    }

    return account.id;
  }

  private async validateControlAccount(companyId: string, type: "receivable" | "payable", accountId?: string | null) {
    if (!accountId) return null;

    const accountType = type === "receivable" ? "asset" : "liability";

    const account = await this.prisma.chartOfAccount.findFirst({
      where: {
        companyId,
        id: accountId,
        type: accountType,
        controlPurpose: type === "receivable" ? "trade_receivable" : "trade_payable",
        isActive: true,
        isPostable: true
      }
    });

    if (!account) {
      throw new BadRequestException(
        type === "receivable"
          ? "Receivable account must be a company-owned, active, postable trade receivable asset account."
          : "Payable account must be a company-owned, active, postable trade payable liability account."
      );
    }

    return account.id;
  }

  private async getUnagedOpeningBalances(
    companyId: string,
    partyId: string,
    openingVoucherId: string | null,
    asOf?: Date
  ) {
    const zero = new Prisma.Decimal(0);
    if (!openingVoucherId) return { receivable: zero, payable: zero };

    const allocationCutoff = asOf ? await this.accountingDateCutoff(companyId, asOf) : undefined;
    const voucher = await this.prisma.voucher.findFirst({
      where: {
        id: openingVoucherId,
        companyId,
        ...(allocationCutoff ? unreversedDocumentWhere(companyId, allocationCutoff) : { status: VoucherStatus.posted }),
        voucherType: VoucherType.opening,
      },
      include: {
        lines: {
          where: { partyId },
          select: { accountId: true, debit: true, credit: true }
        }
      }
    });
    if (!voucher) return { receivable: zero, payable: zero };

    const controlAccounts = await this.prisma.chartOfAccount.findMany({
      where: {
        companyId,
        controlPurpose: { in: ["trade_receivable", "trade_payable"] }
      },
      select: { id: true, controlPurpose: true }
    });
    const purposeByAccount = new Map(controlAccounts.map((account) => [account.id, account.controlPurpose]));
    const accountIds = controlAccounts.map((account) => account.id);
    const allocations = accountIds.length ? await this.prisma.voucherSettlementAllocation.findMany({
      where: {
        companyId,
        targetVoucherId: voucher.id,
        accountId: { in: accountIds },
        openingDetailId: null,
        ...(allocationCutoff
          ? {
            sourceVoucher: { voucherDate: { lt: allocationCutoff } },
            ...settlementAsOf(companyId, allocationCutoff)
          }
          : { reversedAt: null })
      },
      select: { accountId: true, amount: true }
    }) : [];
    const advanceApplications = accountIds.length ? await this.prisma.partyAdvanceApplication.findMany({
      where: {
        companyId,
        partyId,
        targetVoucherId: voucher.id,
        controlAccountId: { in: accountIds },
        openingDetailId: null,
        ...(allocationCutoff
          ? {
            applicationVoucher: { voucherDate: { lt: allocationCutoff } },
            OR: [
              { reversalVoucherId: null },
              { reversalVoucher: { is: { voucherDate: { gte: allocationCutoff } } } }
            ]
          }
          : { reversedAt: null })
      },
      select: { controlAccountId: true, amount: true }
    }) : [];
    const allocatedByAccount = new Map<string, Prisma.Decimal>();
    for (const allocation of allocations) {
      allocatedByAccount.set(
        allocation.accountId,
        (allocatedByAccount.get(allocation.accountId) ?? zero).add(allocation.amount)
      );
    }
    for (const application of advanceApplications) {
      allocatedByAccount.set(
        application.controlAccountId,
        (allocatedByAccount.get(application.controlAccountId) ?? zero).add(application.amount)
      );
    }

    const openingByAccount = new Map<string, Prisma.Decimal>();
    for (const line of voucher.lines) {
      const purpose = purposeByAccount.get(line.accountId);
      if (purpose !== "trade_receivable" && purpose !== "trade_payable") continue;
      const balance = purpose === "trade_receivable"
        ? line.debit.sub(line.credit)
        : line.credit.sub(line.debit);
      openingByAccount.set(
        line.accountId,
        (openingByAccount.get(line.accountId) ?? zero).add(balance)
      );
    }

    const details = await this.prisma.partyOpeningBalanceDetail.findMany({
      where: {
        companyId,
        partyId,
        openingVoucherId: voucher.id,
        ...(allocationCutoff ? { documentDate: { lt: allocationCutoff } } : {})
      },
      select: { accountId: true, amount: true }
    });
    const detailAmountByAccount = new Map<string, Prisma.Decimal>();
    for (const detail of details) {
      detailAmountByAccount.set(
        detail.accountId,
        (detailAmountByAccount.get(detail.accountId) ?? zero).add(detail.amount)
      );
    }

    let receivable = zero;
    let payable = zero;
    for (const [accountId, openingBalance] of openingByAccount) {
      const remaining = Prisma.Decimal.max(
        openingBalance
          .sub(detailAmountByAccount.get(accountId) ?? zero)
          .sub(allocatedByAccount.get(accountId) ?? zero),
        zero
      );
      if (purposeByAccount.get(accountId) === "trade_receivable") receivable = receivable.add(remaining);
      else payable = payable.add(remaining);
    }
    return { receivable, payable };
  }

  async create(user: AuthUser, input: Prisma.PartyCreateInput & {
    openingBalance?: {
      currency?: string;
      exchangeRate: number;
      receivableAccountId?: string;
      payableAccountId?: string;
      customerAdvanceAccountId?: string;
      supplierAdvanceAccountId?: string;
      receivableAmount: number;
      payableAmount: number;
      customerAdvanceAmount: number;
      supplierAdvanceAmount: number;
    };
  }) {
    const partyType = input.type ?? "customer";
    const taxRegistrationStatus = (input as any).taxRegistrationStatus ?? (input.vatNumber ? "vat_registered" : "unknown");
    validateRegistrationIdentifiers({
      status: taxRegistrationStatus, panNumber: input.panNumber, vatNumber: input.vatNumber, label: "Party"
    });
    const isNineDigitIdentifier = (value: string | null | undefined) => /^\d{9}$/.test(value?.trim() ?? "");
    if (taxRegistrationStatus === "vat_registered" &&
      (!isNineDigitIdentifier(input.panNumber) || !isNineDigitIdentifier(input.vatNumber))) {
      throw new BadRequestException("PAN/VAT numbers for a VAT-registered party must each contain exactly 9 digits.");
    }
    if (taxRegistrationStatus === "pan_registered" && !isNineDigitIdentifier(input.panNumber)) {
      throw new BadRequestException("The PAN number for a PAN-registered party must contain exactly 9 digits.");
    }
    await this.validateTdsRuleAssignments(user.companyId, partyType, Boolean((input as any).tdsEligible), (input as any).tdsPayableRuleId, (input as any).tdsReceivableRuleId);
    const data: any = {
      companyId: user.companyId,
      type: partyType,
      name: input.name,
      email: input.email,
      phone: input.phone,
      mobileNumber: (input as any).mobileNumber,
      address: input.address,
      website: input.website,
      panNumber: input.panNumber,
      vatNumber: input.vatNumber,
      registrationReference: (input as any).registrationReference,
      foreignRegistrationNumber: (input as any).foreignRegistrationNumber,
      taxRegistrationStatus,
      tdsEligible: (input as any).tdsEligible ?? false,
      tdsPayableRuleId: (input as any).tdsPayableRuleId ?? null,
      tdsReceivableRuleId: (input as any).tdsReceivableRuleId ?? null,
      creditDays: (input as any).creditDays ?? null,
      creditLimit: (input as any).creditLimit == null ? null : new Prisma.Decimal((input as any).creditLimit),
      relatedPartyType: (input as any).relatedPartyType === undefined ? "none" : (input as any).relatedPartyType,
      relatedPartyFrom: (input as any).relatedPartyFrom ?? null,
      relatedPartyTo: (input as any).relatedPartyTo ?? null,
      relatedPartyDetails: (input as any).relatedPartyDetails ?? null
    };

    if (partyType === "customer" || partyType === "both") {
      data.receivableAccountId = await this.validateControlAccount(
        user.companyId,
        "receivable",
        (input as any).receivableAccountId
      ) ?? await this.resolveDefaultControlAccount(user.companyId, "receivable");
    }

    if (partyType === "supplier" || partyType === "both") {
      data.payableAccountId = await this.validateControlAccount(
        user.companyId,
        "payable",
        (input as any).payableAccountId
      ) ?? await this.resolveDefaultControlAccount(user.companyId, "payable");
    }

    const duplicateWarnings = await this.getDuplicateWarnings(user.companyId, {
      name: data.name,
      panNumber: data.panNumber,
      vatNumber: data.vatNumber
    });
    const openingBalance = input.openingBalance;
    const party = openingBalance
      ? await this.prisma.$transaction(async (tx) => {
          const created = await tx.party.create({ data });
          const voucher = await this.postOpeningBalanceInTransaction(tx, user, created.id, {
            ...openingBalance,
            referenceNo: `OB-${created.id}`
          });
          return { ...created, openingVoucherId: voucher.id };
        })
      : await this.prisma.party.create({ data });
    return { ...party, duplicateWarnings };
  }

  async update(user: AuthUser, id: string, input: Prisma.PartyUpdateInput) {
    const party = await this.prisma.party.findFirst({
      where: { id, companyId: user.companyId }
    });
    if (!party) throw new NotFoundException("Party not found");
    if (Object.keys(input).length === 1 && "isActive" in input) {
      return this.prisma.party.update({ where: { id }, data: { isActive: input.isActive } });
    }

    const nextType = (input.type ?? party.type) as any;
    const tdsSettingsChanged = (input as any).tdsEligible !== undefined ||
      (input as any).tdsPayableRuleId !== undefined ||
      (input as any).tdsReceivableRuleId !== undefined;
    const partyRoleChanged = input.type !== undefined && input.type !== party.type;
    if (tdsSettingsChanged || partyRoleChanged) {
      const company = partyRoleChanged && !tdsSettingsChanged
        ? await this.prisma.company.findUnique({ where: { id: user.companyId }, select: { tdsEnabled: true } })
        : null;
      if (!partyRoleChanged || tdsSettingsChanged || company?.tdsEnabled) {
        await this.validateTdsRuleAssignments(
          user.companyId,
          nextType,
          (input as any).tdsEligible ?? party.tdsEligible,
          (input as any).tdsEligible === false ? null : (input as any).tdsPayableRuleId === undefined ? party.tdsPayableRuleId : (input as any).tdsPayableRuleId,
          (input as any).tdsEligible === false ? null : (input as any).tdsReceivableRuleId === undefined ? party.tdsReceivableRuleId : (input as any).tdsReceivableRuleId
        );
      }
    }
    const data: any = { ...input };
    if ((input as any).tdsEligible === false) {
      data.tdsPayableRuleId = null;
      data.tdsReceivableRuleId = null;
    }
    if ((input as any).creditLimit !== undefined) {
      data.creditLimit = (input as any).creditLimit == null
        ? null
        : new Prisma.Decimal((input as any).creditLimit);
    }
    const nextRegistration = (input as any).taxRegistrationStatus ?? party.taxRegistrationStatus;
    validateRegistrationIdentifiers({
      status: nextRegistration,
      panNumber: input.panNumber === undefined ? party.panNumber : input.panNumber as string | null,
      vatNumber: input.vatNumber === undefined ? party.vatNumber : input.vatNumber as string | null,
      label: "Party"
    });

    if (nextType === "customer" || nextType === "both") {
      data.receivableAccountId = await this.validateControlAccount(
        user.companyId,
        "receivable",
        (input as any).receivableAccountId ?? party.receivableAccountId
      ) ?? await this.resolveDefaultControlAccount(user.companyId, "receivable");
    }

    if (nextType === "supplier" || nextType === "both") {
      data.payableAccountId = await this.validateControlAccount(
        user.companyId,
        "payable",
        (input as any).payableAccountId ?? party.payableAccountId
      ) ?? await this.resolveDefaultControlAccount(user.companyId, "payable");
    }

    return this.prisma.party.update({
      where: { id },
      data
    });
  }

  async postOpeningBalance(user: AuthUser, id: string, input: {
    openingDate: Date;
    openingDateBs?: string;
    referenceNo: string;
    currency?: string;
    exchangeRate: number;
    receivableAccountId?: string;
    payableAccountId?: string;
    customerAdvanceAccountId?: string;
    supplierAdvanceAccountId?: string;
    receivableAmount: number;
    payableAmount: number;
    customerAdvanceAmount: number;
    supplierAdvanceAmount: number;
  }) {
    return this.prisma.$transaction((tx) => this.postOpeningBalanceInTransaction(tx, user, id, input));
  }

  private async postOpeningBalanceInTransaction(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    input: {
      openingDate?: Date;
      openingDateBs?: string;
      referenceNo: string;
      currency?: string;
      exchangeRate: number;
      receivableAccountId?: string;
      payableAccountId?: string;
      customerAdvanceAccountId?: string;
      supplierAdvanceAccountId?: string;
      receivableAmount: number;
      payableAmount: number;
      customerAdvanceAmount: number;
      supplierAdvanceAmount: number;
    }
  ) {
      await lockCompanyPosting(tx, user.companyId);

      const party = await tx.party.findFirst({
        where: { id, companyId: user.companyId }
      }) as any;
      if (!party) throw new NotFoundException("Party not found");
      if (!party.isActive) throw new BadRequestException("An inactive party cannot receive an opening balance");
      if (party.openingVoucherId) {
        throw new ConflictException("This party already has a posted opening balance");
      }

      const company = await tx.company.findUnique({
        where: { id: user.companyId },
        select: { id: true, baseCurrency: true, lockDate: true, activeFiscalSessionId: true, openingBalanceAdjustmentAccountId: true }
      });
      if (!company) throw new NotFoundException("Company not found");
      if (!company.activeFiscalSessionId) {
        throw new BadRequestException("No active fiscal session found");
      }

      const session = await tx.fiscalSession.findFirst({
        where: { id: company.activeFiscalSessionId, companyId: user.companyId }
      });
      if (!session) throw new NotFoundException("Active fiscal session not found");
      if (session.isLocked) throw new BadRequestException("The active fiscal session is locked");
      const partyCreatedAt = party.createdAt instanceof Date ? party.createdAt : null;
      const openingDate = input.openingDate ?? (
        partyCreatedAt && partyCreatedAt >= session.startDate && partyCreatedAt <= session.endDate
          ? partyCreatedAt
          : session.startDate
      );
      if (openingDate < session.startDate || openingDate > session.endDate) {
        throw new BadRequestException("Opening balance date must fall within the active fiscal session");
      }
      if (company.lockDate && openingDate <= company.lockDate) {
        throw new BadRequestException("Opening balance date is locked");
      }

      const currency = input.currency ?? company.baseCurrency;
      if (!/^[A-Z]{3}$/.test(currency)) {
        throw new BadRequestException("Currency must be a three-letter uppercase code");
      }
      const rate = new Prisma.Decimal(input.exchangeRate);
      const baseAmount = (amount: number) =>
        new Prisma.Decimal(amount).mul(rate).toDecimalPlaces(2);

      const lines: Array<{
        lineNo: number;
        accountId: string;
        partyId: string | null;
        description: string;
        debit: Prisma.Decimal;
        credit: Prisma.Decimal;
      }> = [];

      if (input.receivableAmount > 0) {
        if (!["customer", "both"].includes(party.type)) {
          throw new BadRequestException("A receivable opening balance requires a customer or both-role party");
        }
        const requestedReceivableAccountId = input.receivableAccountId ?? party.receivableAccountId;
        const account = requestedReceivableAccountId
          ? await tx.chartOfAccount.findFirst({
              where: {
                id: requestedReceivableAccountId,
                companyId: user.companyId,
                type: "asset",
                controlPurpose: "trade_receivable",
                isActive: true,
                isPostable: true
              }
            })
          : await tx.chartOfAccount.findFirst({
              where: {
                companyId: user.companyId,
                type: "asset",
                controlPurpose: "trade_receivable",
                isActive: true,
                isPostable: true
              },
              orderBy: { code: "asc" }
            });
        if (!account) throw new BadRequestException("A valid trade receivable control account is required");
        lines.push({
          lineNo: lines.length + 1,
          accountId: account.id,
          partyId: party.id,
          description: "Opening trade receivable",
          debit: baseAmount(input.receivableAmount),
          credit: new Prisma.Decimal(0)
        });
      }

      if (input.payableAmount > 0) {
        if (!["supplier", "both"].includes(party.type)) {
          throw new BadRequestException("A payable opening balance requires a vendor or both-role party");
        }
        const requestedPayableAccountId = input.payableAccountId ?? party.payableAccountId;
        const account = requestedPayableAccountId
          ? await tx.chartOfAccount.findFirst({
              where: {
                id: requestedPayableAccountId,
                companyId: user.companyId,
                type: "liability",
                controlPurpose: "trade_payable",
                isActive: true,
                isPostable: true
              }
            })
          : await tx.chartOfAccount.findFirst({
              where: {
                companyId: user.companyId,
                type: "liability",
                controlPurpose: "trade_payable",
                isActive: true,
                isPostable: true
              },
              orderBy: { code: "asc" }
            });
        if (!account) throw new BadRequestException("A valid trade payable control account is required");
        lines.push({
          lineNo: lines.length + 1,
          accountId: account.id,
          partyId: party.id,
          description: "Opening trade payable",
          debit: new Prisma.Decimal(0),
          credit: baseAmount(input.payableAmount)
        });
      }

      if (input.customerAdvanceAmount > 0) {
        if (!["customer", "both"].includes(party.type)) {
          throw new BadRequestException("A customer advance requires a customer or both-role party");
        }
        const account = await tx.chartOfAccount.findFirst({
          where: {
            ...(input.customerAdvanceAccountId ? { id: input.customerAdvanceAccountId } : {}),
            companyId: user.companyId,
            type: "liability",
            controlPurpose: CoaControlPurpose.customer_advance,
            isActive: true,
            isPostable: true
          },
          orderBy: { code: "asc" }
        });
        if (!account) throw new BadRequestException("Configure an active postable liability account for customer advances");
        lines.push({
          lineNo: lines.length + 1,
          accountId: account.id,
          partyId: party.id,
          description: "Opening customer advance",
          debit: new Prisma.Decimal(0),
          credit: baseAmount(input.customerAdvanceAmount)
        });
      }

      if (input.supplierAdvanceAmount > 0) {
        if (!["supplier", "both"].includes(party.type)) {
          throw new BadRequestException("A vendor advance requires a vendor or both-role party");
        }
        const account = await tx.chartOfAccount.findFirst({
          where: {
            ...(input.supplierAdvanceAccountId ? { id: input.supplierAdvanceAccountId } : {}),
            companyId: user.companyId,
            type: "asset",
            controlPurpose: CoaControlPurpose.supplier_advance,
            isActive: true,
            isPostable: true
          },
          orderBy: { code: "asc" }
        });
        if (!account) throw new BadRequestException("Configure an active postable asset account for vendor advances");
        lines.push({
          lineNo: lines.length + 1,
          accountId: account.id,
          partyId: party.id,
          description: "Opening vendor advance",
          debit: baseAmount(input.supplierAdvanceAmount),
          credit: new Prisma.Decimal(0)
        });
      }

      const counterpart = company.openingBalanceAdjustmentAccountId ? await tx.chartOfAccount.findFirst({
        where: {
          id: company.openingBalanceAdjustmentAccountId,
          companyId: user.companyId,
          type: { in: ["asset", "liability", "equity"] },
          controlPurpose: "opening_balance_adjustment",
          isActive: true,
          isPostable: true
        }
      }) : null;
      if (!counterpart) {
        throw new BadRequestException("Configure an active postable balance-sheet account with opening balance adjustment purpose in company settings");
      }

      const debitTotal = lines.reduce((sum, line) => sum.add(line.debit), new Prisma.Decimal(0));
      const creditTotal = lines.reduce((sum, line) => sum.add(line.credit), new Prisma.Decimal(0));
      const net = debitTotal.sub(creditTotal);
      if (!net.equals(0)) {
        lines.push({
          lineNo: lines.length + 1,
          accountId: counterpart.id,
          partyId: null,
          description: "Opening balance trial balance counterpart",
          debit: net.lt(0) ? net.abs() : new Prisma.Decimal(0),
          credit: net.gt(0) ? net : new Prisma.Decimal(0)
        });
      }

      const sequence = session.nextJournalNumber;
      const prefix = session.journalPrefix || "";
      const suffix = session.journalSuffix || "";
      const formattedPrefix = prefix ? (prefix.endsWith("-") ? prefix : `${prefix}-`) : "";
      const formattedSuffix = suffix ? (suffix.startsWith("-") ? suffix : `-${suffix}`) : "";
      const voucherNumber = `${formattedPrefix}${sequence}${formattedSuffix}`;

      const duplicateReference = await tx.voucher.findFirst({
        where: {
          companyId: user.companyId,
          voucherType: VoucherType.opening,
          status: VoucherStatus.posted,
          lines: { some: { partyId: party.id } },
          referenceNo: input.referenceNo
        },
        select: { id: true }
      });
      if (duplicateReference) throw new ConflictException("A posted opening balance already uses this reference");

      const voucher = await tx.voucher.create({
        data: {
          companyId: user.companyId,
          voucherType: VoucherType.opening,
          status: VoucherStatus.posted,
          voucherNumber,
          voucherDate: openingDate,
          voucherDateBs: input.openingDateBs?.trim() || null,
          referenceNo: input.referenceNo,
          partyId: null,
          memo: `Party opening balance - ${party.name}`,
          documentCurrency: currency,
          documentExchangeRate: rate,
          fiscalSessionId: session.id,
          postedAt: new Date(),
          postedByUserId: user.sub,
          lines: {
            create: lines.map((line) => ({
              companyId: user.companyId,
              lineNo: line.lineNo,
              accountId: line.accountId,
              partyId: line.partyId,
              description: line.description,
              debit: line.debit,
              credit: line.credit,
              qty: new Prisma.Decimal(0),
              taxAmount: new Prisma.Decimal(0)
            }))
          }
        }
      } as any);

      await tx.party.update({
        where: { id: party.id },
        data: { openingVoucherId: voucher.id } as any
      });
      await tx.fiscalSession.update({
        where: { id: session.id },
        data: { nextJournalNumber: sequence + 1 }
      });

      return voucher;
  }

  async reconcileOpeningBalanceDetails(
    user: AuthUser,
    id: string,
    input: { details: Array<{ accountId: string; referenceNo: string; documentDate: Date; dueDate: Date; amount: number }> },
    idempotencyKey?: string
  ) {
    if (!idempotencyKey?.trim()) throw new BadRequestException("Idempotency-Key is required for opening detail reconciliation");
    const action = "party.opening-details.reconcile";
    const payload = { partyId: id, details: input.details };
    const guard = await this.idempotencyGuard(user, action, idempotencyKey, payload);
    if (guard.kind === "existing") return guard.response;

    return this.prisma.$transaction(async (tx) => {
      await lockCompanyPosting(tx, user.companyId);
      const repeated = await this.idempotencyGuard(user, action, idempotencyKey, payload, tx);
      if (repeated.kind === "existing") return repeated.response;

      const party = await tx.party.findFirst({
        where: { id, companyId: user.companyId },
        include: {
          openingVoucher: {
            include: { lines: { where: { partyId: id }, select: { accountId: true, debit: true, credit: true } } }
          }
        }
      });
      if (!party) throw new NotFoundException("Party not found");
      const openingVoucher = party.openingVoucher;
      if (!openingVoucher || openingVoucher.status !== VoucherStatus.posted || openingVoucher.voucherType !== VoucherType.opening) {
        throw new BadRequestException("Post the party opening voucher before reconciling invoice details");
      }

      const accountIds = [...new Set(input.details.map((detail) => detail.accountId))];
      const requestReferenceKeys = input.details.map((detail) => `${detail.accountId}:${detail.referenceNo.trim().toLowerCase()}`);
      if (new Set(requestReferenceKeys).size !== requestReferenceKeys.length) {
        throw new ConflictException("Opening detail references must be unique per control account");
      }
      const accounts = await tx.chartOfAccount.findMany({
        where: {
          companyId: user.companyId,
          id: { in: accountIds },
          controlPurpose: { in: ["trade_receivable", "trade_payable"] },
          isActive: true,
          isPostable: true
        },
        select: { id: true, controlPurpose: true }
      });
      const purposeByAccount = new Map(accounts.map((account) => [account.id, account.controlPurpose]));
      if (accounts.length !== accountIds.length) {
        throw new BadRequestException("Opening details must use active, postable trade receivable/payable control accounts");
      }

      const openingByAccount = new Map<string, Prisma.Decimal>();
      for (const line of openingVoucher.lines) {
        const purpose = purposeByAccount.get(line.accountId);
        if (purpose !== "trade_receivable" && purpose !== "trade_payable") continue;
        const balance = purpose === "trade_receivable"
          ? line.debit.sub(line.credit)
          : line.credit.sub(line.debit);
        openingByAccount.set(
          line.accountId,
          (openingByAccount.get(line.accountId) ?? new Prisma.Decimal(0)).add(balance)
        );
      }

      const [existingDetails, unagedAllocations, duplicateReferences] = await Promise.all([
        tx.partyOpeningBalanceDetail.groupBy({
          by: ["accountId"],
          where: { companyId: user.companyId, partyId: id, openingVoucherId: openingVoucher.id, accountId: { in: accountIds } },
          _sum: { amount: true }
        }),
        tx.voucherSettlementAllocation.groupBy({
          by: ["accountId"],
          where: {
            companyId: user.companyId,
            partyId: id,
            targetVoucherId: openingVoucher.id,
            accountId: { in: accountIds },
            openingDetailId: null,
            reversedAt: null
          },
          _sum: { amount: true }
        }),
        tx.partyOpeningBalanceDetail.findMany({
          where: {
            companyId: user.companyId,
            partyId: id,
            openingVoucherId: openingVoucher.id,
            accountId: { in: accountIds }
          },
          select: { accountId: true, referenceNo: true }
        })
      ]);
      const requestedReferenceSet = new Set(requestReferenceKeys);
      const duplicateReference = duplicateReferences.find((detail) =>
        requestedReferenceSet.has(`${detail.accountId}:${detail.referenceNo.trim().toLowerCase()}`)
      );
      if (duplicateReference) {
        throw new ConflictException(`Opening detail reference already exists: ${duplicateReference.referenceNo}`);
      }

      const detailAmountByAccount = new Map(existingDetails.map((row) => [
        row.accountId,
        row._sum.amount ?? new Prisma.Decimal(0)
      ]));
      const unagedAllocatedByAccount = new Map(unagedAllocations.map((row) => [
        row.accountId,
        row._sum.amount ?? new Prisma.Decimal(0)
      ]));
      const requestedByAccount = new Map<string, Prisma.Decimal>();
      for (const detail of input.details) {
        const purpose = purposeByAccount.get(detail.accountId);
        const roleAllowed = purpose === "trade_receivable"
          ? ["customer", "both"].includes(party.type)
          : ["supplier", "both"].includes(party.type);
        if (!roleAllowed) throw new BadRequestException("Invoice detail role does not match the party's permanent commercial role");
        if (detail.documentDate > openingVoucher.voucherDate) {
          throw new BadRequestException("Opening invoice date cannot be after the opening voucher date");
        }
        const amount = new Prisma.Decimal(detail.amount);
        if (amount.lte(0) || amount.decimalPlaces() > 2) {
          throw new BadRequestException("Opening invoice amount must be positive and cannot have more than two decimal places");
        }
        requestedByAccount.set(
          detail.accountId,
          (requestedByAccount.get(detail.accountId) ?? new Prisma.Decimal(0)).add(amount)
        );
      }
      for (const [accountId, requested] of requestedByAccount) {
        const available = (openingByAccount.get(accountId) ?? new Prisma.Decimal(0))
          .sub(detailAmountByAccount.get(accountId) ?? new Prisma.Decimal(0))
          .sub(unagedAllocatedByAccount.get(accountId) ?? new Prisma.Decimal(0));
        if (available.lt(0) || requested.gt(available)) {
          throw new BadRequestException("Invoice detail amounts exceed the remaining unaged opening balance for the selected control account");
        }
      }

      const created = [];
      for (const detail of input.details) {
        created.push(await tx.partyOpeningBalanceDetail.create({
          data: {
            companyId: user.companyId,
            partyId: id,
            openingVoucherId: openingVoucher.id,
            accountId: detail.accountId,
            referenceNo: detail.referenceNo.trim(),
            documentDate: detail.documentDate,
            dueDate: detail.dueDate,
            amount: new Prisma.Decimal(detail.amount),
            createdByUserId: user.sub
          },
          include: { account: { select: { id: true, code: true, name: true, controlPurpose: true } } }
        }));
      }
      const response = { partyId: id, openingVoucherId: openingVoucher.id, data: created };
      await this.storeIdempotency(user, action, idempotencyKey, repeated.requestHash, response, tx);
      return response;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async listOpeningBalanceDetails(user: AuthUser, id: string) {
    const party = await this.prisma.party.findFirst({
      where: { id, companyId: user.companyId },
      select: { id: true, openingVoucherId: true }
    });
    if (!party) throw new NotFoundException("Party not found");
    const details = party.openingVoucherId
      ? await this.prisma.partyOpeningBalanceDetail.findMany({
        where: { companyId: user.companyId, partyId: id, openingVoucherId: party.openingVoucherId },
        include: { account: { select: { id: true, code: true, name: true, controlPurpose: true } } },
        orderBy: [{ dueDate: "asc" }, { documentDate: "asc" }, { id: "asc" }]
      })
      : [];
    const detailIds = details.map((detail) => detail.id);
    const [allocations, advanceApplications] = detailIds.length
      ? await Promise.all([
        this.prisma.voucherSettlementAllocation.findMany({
        where: {
          companyId: user.companyId,
          partyId: id,
          openingDetailId: { in: detailIds },
          reversedAt: null
        },
        select: { openingDetailId: true, amount: true }
        }),
        this.prisma.partyAdvanceApplication.findMany({
          where: {
            companyId: user.companyId,
            partyId: id,
            openingDetailId: { in: detailIds },
            reversedAt: null
          },
          select: { openingDetailId: true, amount: true }
        })
      ])
      : [[], []];
    const allocatedByDetail = new Map<string, Prisma.Decimal>();
    for (const allocation of allocations) {
      if (!allocation.openingDetailId) continue;
      allocatedByDetail.set(
        allocation.openingDetailId,
        (allocatedByDetail.get(allocation.openingDetailId) ?? new Prisma.Decimal(0)).add(allocation.amount)
      );
    }
    for (const application of advanceApplications) {
      if (!application.openingDetailId) continue;
      allocatedByDetail.set(
        application.openingDetailId,
        (allocatedByDetail.get(application.openingDetailId) ?? new Prisma.Decimal(0)).add(application.amount)
      );
    }
    const unagedOpeningBalance = await this.getUnagedOpeningBalances(
      user.companyId,
      id,
      party.openingVoucherId
    );
    return {
      partyId: id,
      openingVoucherId: party.openingVoucherId,
      unagedOpeningBalance,
      data: details.map((detail) => {
        const allocatedAmount = allocatedByDetail.get(detail.id) ?? new Prisma.Decimal(0);
        return {
          ...detail,
          allocatedAmount,
          remainingAmount: Prisma.Decimal.max(detail.amount.sub(allocatedAmount), new Prisma.Decimal(0))
        };
      })
    };
  }

  async findDuplicates(user: AuthUser, id: string) {
    const party = await this.prisma.party.findFirst({
      where: { id, companyId: user.companyId },
      select: { id: true, name: true, panNumber: true, vatNumber: true }
    });
    if (!party) throw new NotFoundException("Party not found");
    const warnings = await this.getDuplicateWarnings(user.companyId, party, id);
    return { partyId: id, warnings };
  }

  private async getDuplicateWarnings(
    companyId: string,
    party: { name: string; panNumber?: string | null; vatNumber?: string | null },
    excludeId?: string
  ) {
    const normalizedName = party.name.trim().replace(/\s+/g, " ");
    const candidates = await this.prisma.party.findMany({
      where: {
        companyId,
        ...(excludeId ? { id: { not: excludeId } } : {}),
        OR: [
          ...(normalizedName ? [{ name: { equals: normalizedName, mode: "insensitive" as const } }] : []),
          ...(party.panNumber?.trim() ? [{ panNumber: { equals: party.panNumber.trim(), mode: "insensitive" as const } }] : []),
          ...(party.vatNumber?.trim() ? [{ vatNumber: { equals: party.vatNumber.trim(), mode: "insensitive" as const } }] : [])
        ]
      },
      select: { id: true, name: true, type: true, panNumber: true, vatNumber: true, isActive: true }
    });
    const normalizeText = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
    const normalizeIdentifier = (value: string) => value.trim().replace(/[\s-]+/g, "").toLowerCase();
    return candidates.map((candidate) => {
      const reasons: string[] = [];
      if (normalizeText(candidate.name) === normalizeText(party.name)) reasons.push("name");
      if (party.panNumber && candidate.panNumber && normalizeIdentifier(candidate.panNumber) === normalizeIdentifier(party.panNumber)) reasons.push("PAN");
      if (party.vatNumber && candidate.vatNumber && normalizeIdentifier(candidate.vatNumber) === normalizeIdentifier(party.vatNumber)) reasons.push("VAT");
      return { ...candidate, reasons };
    });
  }

  async get(user: AuthUser, id: string) {
    const party = await this.prisma.party.findFirst({
      where: { id, companyId: user.companyId }
    });
    if (!party) throw new NotFoundException("Party not found");
    const [company, controlAccounts, balanceLines, openInvoices, vouchers, advanceSourceLines, allocations, advanceApplications, openingDetails] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: user.companyId }, select: { baseCurrency: true } }),
      this.prisma.chartOfAccount.findMany({
        where: {
          companyId: user.companyId,
          controlPurpose: {
            in: ["trade_receivable", "trade_payable", "customer_advance", "supplier_advance"]
          }
        },
        select: { id: true, code: true, name: true, type: true, isActive: true, isPostable: true, controlPurpose: true }
      }),
      this.prisma.voucherLine.groupBy({
        by: ["accountId"],
        where: {
          companyId: user.companyId,
          partyId: id,
          voucher: {
            companyId: user.companyId,
            OR: [
              { status: "posted" },
              { status: "void", reversals: { some: { companyId: user.companyId, status: "posted" } } }
            ]
          }
        },
        _sum: { debit: true, credit: true }
      }),
      this.prisma.invoice.findMany({
        where: {
          companyId: user.companyId,
          partyId: id,
          status: "posted"
        },
        select: {
          id: true,
          invoiceNo: true,
          type: true,
          date: true,
          dueDate: true,
          total: true,
          voucherId: true
        },
        orderBy: [{ dueDate: "asc" }, { date: "asc" }]
      }),
      this.prisma.voucher.findMany({
        where: {
          companyId: user.companyId,
          partyId: id,
          status: "posted",
          voucherType: { in: [VoucherType.purchase, VoucherType.purchase_return, VoucherType.payment] }
        },
        select: {
          id: true,
          voucherNumber: true,
          referenceNo: true,
          voucherType: true,
          voucherDate: true,
          dueDate: true,
          vendorInvoiceNo: true,
          vendorInvoiceDate: true,
          documentCurrency: true,
          originalPurchaseId: true,
          createdAt: true,
          lines: { select: { accountId: true, partyId: true, itemId: true, debit: true, credit: true } }
        },
        orderBy: [{ voucherDate: "asc" }, { createdAt: "asc" }]
      }),
      this.prisma.voucherLine.findMany({
        where: {
          companyId: user.companyId,
          partyId: id,
          account: { controlPurpose: { in: ["customer_advance", "supplier_advance"] } },
          voucher: {
            ...postedVoucherWhere(user.companyId),
            voucherType: { in: [VoucherType.receipt, VoucherType.payment, VoucherType.opening, VoucherType.reversal] }
          }
        },
        select: {
          accountId: true,
          debit: true,
          credit: true,
          account: { select: { code: true, name: true, controlPurpose: true } },
          voucher: {
            select: {
              id: true,
              voucherNumber: true,
              referenceNo: true,
              voucherType: true,
              voucherDate: true,
              voucherDateBs: true,
              createdAt: true,
              reversalOfVoucherId: true
            }
          }
        }
      }),
      this.prisma.voucherSettlementAllocation.findMany({
        where: { companyId: user.companyId, partyId: id, reversedAt: null },
        select: { sourceVoucherId: true, targetVoucherId: true, openingDetailId: true, amount: true }
      }),
      this.prisma.partyAdvanceApplication.findMany({
        where: { companyId: user.companyId, partyId: id, reversedAt: null },
        select: { targetVoucherId: true, openingDetailId: true, advanceAccountId: true, amount: true }
      }),
      this.prisma.partyOpeningBalanceDetail.findMany({
        where: {
          companyId: user.companyId,
          partyId: id,
          openingVoucherId: party.openingVoucherId ?? ""
        },
        include: { account: { select: { controlPurpose: true } } },
        orderBy: [{ dueDate: "asc" }, { documentDate: "asc" }, { id: "asc" }]
      })
    ]);
    if (!company) throw new NotFoundException("Company not found");

    const purposeByAccount = new Map(controlAccounts.map((account) => [account.id, account.controlPurpose]));
    const trade = {
      receivable: new Prisma.Decimal(0),
      payable: new Prisma.Decimal(0),
      customerAdvance: new Prisma.Decimal(0),
      supplierAdvance: new Prisma.Decimal(0)
    };
    const balanceByAccount = new Map(balanceLines.map((line) => [
      line.accountId,
      {
        debit: line._sum.debit ?? new Prisma.Decimal(0),
        credit: line._sum.credit ?? new Prisma.Decimal(0)
      }
    ]));
    const advanceAccountBalances = controlAccounts.flatMap((account) => {
      const isCustomerAdvance = account.controlPurpose === "customer_advance" && account.type === "liability";
      const isSupplierAdvance = account.controlPurpose === "supplier_advance" && account.type === "asset";
      if ((!isCustomerAdvance && !isSupplierAdvance) || !account.isActive || !account.isPostable) return [];
      const balance = balanceByAccount.get(account.id) ?? { debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(0) };
      const ledgerBalance = isCustomerAdvance
        ? balance.credit.sub(balance.debit)
        : balance.debit.sub(balance.credit);
      return [{
        accountId: account.id,
        accountCode: account.code,
        accountName: account.name,
        partyRole: isCustomerAdvance ? "customer" : "supplier",
        controlPurpose: account.controlPurpose,
        ledgerBalance,
        availableBalance: Prisma.Decimal.max(ledgerBalance, new Prisma.Decimal(0))
      }];
    });
    for (const line of balanceLines) {
      const purpose = purposeByAccount.get(line.accountId);
      const debit = line._sum.debit ?? new Prisma.Decimal(0);
      const credit = line._sum.credit ?? new Prisma.Decimal(0);
      if (purpose === "trade_receivable") trade.receivable = trade.receivable.add(debit).sub(credit);
      else if (purpose === "trade_payable") trade.payable = trade.payable.add(credit).sub(debit);
      else if (purpose === "customer_advance") trade.customerAdvance = trade.customerAdvance.add(credit).sub(debit);
      else if (purpose === "supplier_advance") trade.supplierAdvance = trade.supplierAdvance.add(debit).sub(credit);
    }

    const sourceTypes = new Set<VoucherType>([VoucherType.receipt, VoucherType.payment, VoucherType.opening]);
    type AdvanceSource = {
      accountId: string;
      accountCode: string;
      accountName: string;
      partyRole: "customer" | "supplier";
      voucherId: string;
      voucherNumber: string | null;
      referenceNo: string | null;
      voucherDate: Date;
      voucherDateBs: string | null;
      createdAt: Date;
      amount: Prisma.Decimal;
    };
    const advanceSourceByKey = new Map<string, AdvanceSource>();
    const reversalAmountBySource = new Map<string, Prisma.Decimal>();
    for (const line of advanceSourceLines) {
      const partyRole = line.account.controlPurpose === "customer_advance" ? "customer" : "supplier";
      const normalAmount = partyRole === "customer"
        ? line.credit.sub(line.debit)
        : line.debit.sub(line.credit);
      const sourceVoucher = line.voucher.voucherType === VoucherType.reversal
        ? line.voucher.reversalOfVoucherId
        : sourceTypes.has(line.voucher.voucherType) ? line.voucher.id : null;
      if (!sourceVoucher) continue;
      const key = `${line.accountId}:${sourceVoucher}`;
      if (line.voucher.voucherType === VoucherType.reversal) {
        reversalAmountBySource.set(
          key,
          (reversalAmountBySource.get(key) ?? new Prisma.Decimal(0)).add(normalAmount)
        );
        continue;
      }
      const source = advanceSourceByKey.get(key) ?? {
        accountId: line.accountId,
        accountCode: line.account.code,
        accountName: line.account.name,
        partyRole,
        voucherId: line.voucher.id,
        voucherNumber: line.voucher.voucherNumber,
        referenceNo: line.voucher.referenceNo,
        voucherDate: line.voucher.voucherDate,
        voucherDateBs: line.voucher.voucherDateBs,
        createdAt: line.voucher.createdAt,
        amount: new Prisma.Decimal(0)
      };
      source.amount = source.amount.add(normalAmount);
      advanceSourceByKey.set(key, source);
    }
    const applicationsByAdvanceAccount = new Map<string, Prisma.Decimal>();
    for (const application of advanceApplications) {
      applicationsByAdvanceAccount.set(
        application.advanceAccountId,
        (applicationsByAdvanceAccount.get(application.advanceAccountId) ?? new Prisma.Decimal(0)).add(application.amount)
      );
    }
    const availableAdvanceEntries: Array<{
      id: string;
      voucherId: string;
      voucherNumber: string | null;
      referenceNo: string | null;
      voucherDate: Date;
      voucherDateBs: string | null;
      advanceAccountId: string;
      accountCode: string;
      accountName: string;
      partyRole: "customer" | "supplier";
      originalAmount: Prisma.Decimal;
      netAmount: Prisma.Decimal;
      appliedAmount: Prisma.Decimal;
      availableAmount: Prisma.Decimal;
    }> = [];
    const advanceSourcesByAccount = new Map<string, Array<AdvanceSource & { netAmount: Prisma.Decimal }>>();
    for (const [key, source] of advanceSourceByKey) {
      const amount = source.amount.add(reversalAmountBySource.get(key) ?? new Prisma.Decimal(0));
      if (amount.lte(0)) continue;
      const rows = advanceSourcesByAccount.get(source.accountId) ?? [];
      rows.push({ ...source, netAmount: amount });
      advanceSourcesByAccount.set(source.accountId, rows);
    }
    for (const [accountId, sources] of advanceSourcesByAccount) {
      sources.sort((left, right) =>
        left.voucherDate.getTime() - right.voucherDate.getTime() ||
        left.createdAt.getTime() - right.createdAt.getTime() ||
        left.voucherId.localeCompare(right.voucherId)
      );
      let unappliedApplications = applicationsByAdvanceAccount.get(accountId) ?? new Prisma.Decimal(0);
      for (const source of sources) {
        const applied = Prisma.Decimal.min(unappliedApplications, source.netAmount);
        unappliedApplications = unappliedApplications.sub(applied);
        availableAdvanceEntries.push({
          id: `${accountId}:${source.voucherId}`,
          voucherId: source.voucherId,
          voucherNumber: source.voucherNumber,
          referenceNo: source.referenceNo,
          voucherDate: source.voucherDate,
          voucherDateBs: source.voucherDateBs,
          advanceAccountId: source.accountId,
          accountCode: source.accountCode,
          accountName: source.accountName,
          partyRole: source.partyRole,
          originalAmount: source.amount,
          netAmount: source.netAmount,
          appliedAmount: applied,
          availableAmount: source.netAmount.sub(applied)
        });
      }
    }

    const allocatedByVoucher = new Map<string, Prisma.Decimal>();
    const allocatedByDetail = new Map<string, Prisma.Decimal>();
    for (const allocation of allocations) {
      for (const voucherId of [allocation.sourceVoucherId, allocation.targetVoucherId]) {
        allocatedByVoucher.set(
          voucherId,
          (allocatedByVoucher.get(voucherId) ?? new Prisma.Decimal(0)).add(allocation.amount)
        );
      }
      if (allocation.openingDetailId) {
        allocatedByDetail.set(
          allocation.openingDetailId,
          (allocatedByDetail.get(allocation.openingDetailId) ?? new Prisma.Decimal(0)).add(allocation.amount)
        );
      }
    }
    for (const application of advanceApplications) {
      allocatedByVoucher.set(
        application.targetVoucherId,
        (allocatedByVoucher.get(application.targetVoucherId) ?? new Prisma.Decimal(0)).add(application.amount)
      );
      if (application.openingDetailId) {
        allocatedByDetail.set(
          application.openingDetailId,
          (allocatedByDetail.get(application.openingDetailId) ?? new Prisma.Decimal(0)).add(application.amount)
        );
      }
    }
    const now = new Date();
    const invoiceDocuments = openInvoices.flatMap((invoice) => {
      if (invoice.total === null) return [];
      const allocated = invoice.voucherId
        ? allocatedByVoucher.get(invoice.voucherId) ?? new Prisma.Decimal(0)
        : new Prisma.Decimal(0);
      const outstanding = Prisma.Decimal.max(invoice.total.sub(allocated), new Prisma.Decimal(0));
      return [{
        id: invoice.id,
        voucherId: invoice.voucherId,
        invoiceNo: invoice.invoiceNo,
        type: invoice.type,
        date: invoice.date,
        dueDate: invoice.dueDate,
        total: invoice.total,
        allocated,
        outstanding,
        overdue: Boolean(invoice.dueDate && invoice.dueDate < now && !outstanding.isZero())
      }];
    });
    const openingDetailDocuments = openingDetails.map((detail) => {
      const allocated = allocatedByDetail.get(detail.id) ?? new Prisma.Decimal(0);
      const outstanding = Prisma.Decimal.max(detail.amount.sub(allocated), new Prisma.Decimal(0));
      const receivable = detail.account.controlPurpose === "trade_receivable";
      return {
        id: detail.id,
        voucherId: party.openingVoucherId,
        openingDetailId: detail.id,
        accountId: detail.accountId,
        invoiceNo: detail.referenceNo,
        type: receivable ? "sales" : "purchase",
        date: detail.documentDate,
        dueDate: detail.dueDate,
        total: detail.amount,
        allocated,
        outstanding,
        overdue: detail.dueDate < now && !outstanding.isZero()
      };
    });
    const payableInvoices = vouchers
      .filter((voucher) => voucher.voucherType === VoucherType.purchase)
      .map((voucher) => {
        const total = voucher.lines.reduce((sum, line) => {
          if (line.partyId !== id || line.itemId || purposeByAccount.get(line.accountId) !== "trade_payable") return sum;
          return sum.add(line.credit).sub(line.debit);
        }, new Prisma.Decimal(0));
        const allocated = allocatedByVoucher.get(voucher.id) ?? new Prisma.Decimal(0);
        const outstanding = Prisma.Decimal.max(total.sub(allocated), new Prisma.Decimal(0));
        return {
          id: voucher.id,
          voucherId: voucher.id,
          accountId: voucher.lines.find((line) =>
            line.partyId === id && !line.itemId && purposeByAccount.get(line.accountId) === "trade_payable"
          )?.accountId,
          invoiceNo: voucher.vendorInvoiceNo || voucher.voucherNumber || voucher.referenceNo || null,
          type: "purchase",
          date: voucher.vendorInvoiceDate ?? voucher.voucherDate,
          dueDate: voucher.dueDate,
          total,
          allocated,
          outstanding,
          overdue: Boolean(voucher.dueDate && voucher.dueDate < now && !outstanding.isZero()),
          currency: (voucher.documentCurrency || company.baseCurrency).toUpperCase(),
          originalPurchaseId: voucher.originalPurchaseId
        };
      })
      .filter((document) => document.total.gt(0));

    type FifoDocument = {
      id: string;
      voucherId?: string | null;
      openingDetailId?: string;
      date: Date;
      dueDate: Date | null;
      currency: string;
      remaining: Prisma.Decimal;
    };
    const baseCurrency = company.baseCurrency.toUpperCase();
    const fifoDocuments: FifoDocument[] = [
      ...payableInvoices.map((document) => ({
        id: document.id,
        voucherId: document.voucherId,
        date: document.date,
        dueDate: document.dueDate,
        currency: document.currency,
        remaining: document.outstanding
      })),
      ...openingDetailDocuments
        .filter((document) => document.type === "purchase")
        .map((document) => ({
          id: document.id,
          voucherId: null,
          openingDetailId: document.openingDetailId,
          date: document.date,
          dueDate: document.dueDate,
          currency: baseCurrency,
          remaining: document.outstanding
        }))
    ]
      .filter((document) => document.remaining.gt(0))
      .sort((left, right) => {
        const leftDate = left.dueDate?.getTime() ?? left.date.getTime();
        const rightDate = right.dueDate?.getTime() ?? right.date.getTime();
        return leftDate - rightDate || left.date.getTime() - right.date.getTime() || left.id.localeCompare(right.id);
      });
    const autoAllocatedByVoucher = new Map<string, Prisma.Decimal>();
    const autoAllocatedByDetail = new Map<string, Prisma.Decimal>();
    const applyCredit = (amount: Prisma.Decimal, preferredVoucherId?: string | null) => {
      let remaining = amount;
      const applyTo = (document: FifoDocument) => {
        if (document.currency !== baseCurrency || remaining.lte(0) || document.remaining.lte(0)) return;
        const applied = Prisma.Decimal.min(remaining, document.remaining);
        document.remaining = document.remaining.sub(applied);
        remaining = remaining.sub(applied);
        if (document.voucherId) {
          autoAllocatedByVoucher.set(
            document.voucherId,
            (autoAllocatedByVoucher.get(document.voucherId) ?? new Prisma.Decimal(0)).add(applied)
          );
        }
        if (document.openingDetailId) {
          autoAllocatedByDetail.set(
            document.openingDetailId,
            (autoAllocatedByDetail.get(document.openingDetailId) ?? new Prisma.Decimal(0)).add(applied)
          );
        }
      };
      if (preferredVoucherId) {
        const preferred = fifoDocuments.find((document) => document.voucherId === preferredVoucherId);
        if (preferred) applyTo(preferred);
      }
      for (const document of fifoDocuments) {
        if (remaining.lte(0)) break;
        if (document.voucherId === preferredVoucherId) continue;
        applyTo(document);
      }
      return remaining;
    };
    let unappliedSupplierPaymentBalance = new Prisma.Decimal(0);
    const settlementCredits = vouchers
      .filter((voucher) => voucher.voucherType === VoucherType.purchase_return || voucher.voucherType === VoucherType.payment)
      .map((voucher) => {
        const amount = voucher.lines.reduce((sum, line) => {
          if (line.partyId !== id || line.itemId || purposeByAccount.get(line.accountId) !== "trade_payable") return sum;
          return sum.add(line.debit).sub(line.credit);
        }, new Prisma.Decimal(0));
        return {
          voucher,
          amount: Prisma.Decimal.max(
            amount.sub(allocatedByVoucher.get(voucher.id) ?? new Prisma.Decimal(0)),
            new Prisma.Decimal(0)
          )
        };
      })
      .filter(({ amount }) => amount.gt(0))
      .sort((left, right) =>
        left.voucher.voucherDate.getTime() - right.voucher.voucherDate.getTime() ||
        left.voucher.createdAt.getTime() - right.voucher.createdAt.getTime()
      );
    for (const { voucher, amount } of settlementCredits) {
      if ((voucher.documentCurrency || company.baseCurrency).toUpperCase() !== baseCurrency) {
        if (voucher.voucherType === VoucherType.payment) {
          unappliedSupplierPaymentBalance = unappliedSupplierPaymentBalance.add(amount);
        }
        continue;
      }
      const remaining = applyCredit(
        amount,
        voucher.voucherType === VoucherType.purchase_return ? voucher.originalPurchaseId : null
      );
      if (voucher.voucherType === VoucherType.payment) {
        unappliedSupplierPaymentBalance = unappliedSupplierPaymentBalance.add(remaining);
      }
    }

    const payableInvoiceDocuments = payableInvoices.map((document) => {
      const autoAllocated = autoAllocatedByVoucher.get(document.id) ?? new Prisma.Decimal(0);
      const outstanding = Prisma.Decimal.max(document.outstanding.sub(autoAllocated), new Prisma.Decimal(0));
      return {
        ...document,
        allocated: document.allocated.add(autoAllocated),
        outstanding,
        overdue: Boolean(document.dueDate && document.dueDate < now && !outstanding.isZero())
      };
    });
    const payableOpeningDocuments = openingDetailDocuments.map((document) => {
      if (document.type !== "purchase") return document;
      const autoAllocated = autoAllocatedByDetail.get(document.openingDetailId) ?? new Prisma.Decimal(0);
      const outstanding = Prisma.Decimal.max(document.outstanding.sub(autoAllocated), new Prisma.Decimal(0));
      return {
        ...document,
        allocated: document.allocated.add(autoAllocated),
        outstanding,
        overdue: document.dueDate < now && !outstanding.isZero()
      };
    });
    const openDocuments = [...invoiceDocuments, ...payableInvoiceDocuments, ...payableOpeningDocuments]
      .filter((document) => !document.outstanding.isZero());
    const overdueReceivable = openDocuments
      .filter((invoice) => invoice.overdue && invoice.type === "sales")
      .reduce((sum, invoice) => sum.add(invoice.outstanding), new Prisma.Decimal(0));
    const overduePayable = openDocuments
      .filter((invoice) => invoice.overdue && invoice.type !== "sales")
      .reduce((sum, invoice) => sum.add(invoice.outstanding), new Prisma.Decimal(0));
    const net = balanceLines.reduce(
      (total, line) => total.add(line._sum.debit ?? new Prisma.Decimal(0)).sub(line._sum.credit ?? new Prisma.Decimal(0)),
      new Prisma.Decimal(0)
    );
    const unagedOpening = await this.getUnagedOpeningBalances(
      user.companyId,
      id,
      party.openingVoucherId
    );
    return {
      ...party,
      baseCurrency: company.baseCurrency,
      tradeReceivableBalance: trade.receivable,
      tradePayableBalance: trade.payable,
      customerAdvanceBalance: trade.customerAdvance,
      supplierAdvanceBalance: trade.supplierAdvance.add(unappliedSupplierPaymentBalance),
      unappliedSupplierPaymentBalance,
      advanceAccountBalances,
      availableAdvanceEntries,
      unagedOpeningReceivableBalance: unagedOpening.receivable,
      unagedOpeningPayableBalance: unagedOpening.payable,
      netFinancialExposure: net,
      financialPosition: net.gt(0) ? "net_debit" : net.lt(0) ? "net_credit" : "net_zero",
      overdueReceivable,
      overduePayable,
      openDocuments
    };
  }

  async aging(user: AuthUser, id: string, filters: { asOf?: Date }) {
    const party = await this.prisma.party.findFirst({
      where: { id, companyId: user.companyId },
      select: { id: true, openingVoucherId: true }
    });
    if (!party) throw new NotFoundException("Party not found");
    const allocationCutoff = filters.asOf
      ? await this.accountingDateCutoff(user.companyId, filters.asOf)
      : new Date();
    const asOf = filters.asOf ? new Date(allocationCutoff.getTime() - 1) : new Date();
    const openDocument = unreversedDocumentWhere(user.companyId, allocationCutoff);
    const [salesInvoices, salesReturnVouchers, purchaseVouchers, allocations, advanceApplications, controlAccounts, openingDetails] = await Promise.all([
      this.prisma.invoice.findMany({
        where: {
          companyId: user.companyId,
          partyId: id,
          type: "sales",
          voucher: { is: openDocument }
        },
        select: { id: true, invoiceNo: true, date: true, dueDate: true, total: true, voucherId: true }
      }),
      this.prisma.voucher.findMany({
        where: {
          ...openDocument,
          partyId: id,
          voucherType: VoucherType.sales_return
        },
        include: { lines: { select: { accountId: true, debit: true, credit: true } } }
      }),
      this.prisma.voucher.findMany({
        where: {
          ...openDocument,
          partyId: id,
          voucherType: { in: [VoucherType.purchase, VoucherType.purchase_return] }
        },
        include: { lines: { select: { accountId: true, debit: true, credit: true } } }
      }),
      this.prisma.voucherSettlementAllocation.findMany({
        where: {
          companyId: user.companyId,
          partyId: id,
          sourceVoucher: openDocument,
          targetVoucher: openDocument,
          ...settlementAsOf(user.companyId, allocationCutoff)
        },
        select: { sourceVoucherId: true, targetVoucherId: true, openingDetailId: true, amount: true }
      }),
      this.prisma.partyAdvanceApplication.findMany({
        where: {
          companyId: user.companyId,
          partyId: id,
          applicationVoucher: openDocument,
          targetVoucher: openDocument,
          OR: [
            { reversalVoucherId: null },
            { reversalVoucher: { is: { voucherDate: { gte: allocationCutoff } } } }
          ]
        },
        select: { targetVoucherId: true, controlAccountId: true, openingDetailId: true, amount: true }
      }),
      this.prisma.chartOfAccount.findMany({
        where: {
          companyId: user.companyId,
          controlPurpose: { in: ["trade_receivable", "trade_payable", "customer_advance", "supplier_advance"] }
        },
        select: { id: true, controlPurpose: true }
      }),
      this.prisma.partyOpeningBalanceDetail.findMany({
        where: {
          companyId: user.companyId,
          partyId: id,
          openingVoucherId: party.openingVoucherId ?? "",
          openingVoucher: openDocument,
          documentDate: { lt: allocationCutoff }
        },
        include: { account: { select: { controlPurpose: true } } },
        orderBy: [{ dueDate: "asc" }, { documentDate: "asc" }, { id: "asc" }]
      })
    ]);
    const controlLines = await this.prisma.voucherLine.groupBy({
      by: ["accountId"],
      where: {
        companyId: user.companyId,
        partyId: id,
        accountId: { in: controlAccounts.map((account) => account.id) },
        voucher: { ...postedVoucherWhere(user.companyId), voucherDate: { lt: allocationCutoff } }
      },
      _sum: { debit: true, credit: true }
    });

    const allocatedByVoucher = new Map<string, Prisma.Decimal>();
    const allocatedByOpeningDetail = new Map<string, Prisma.Decimal>();
    for (const allocation of allocations) {
      for (const voucherId of [allocation.sourceVoucherId, allocation.targetVoucherId]) {
        allocatedByVoucher.set(
          voucherId,
          (allocatedByVoucher.get(voucherId) ?? new Prisma.Decimal(0)).add(allocation.amount)
        );
      }
      if (allocation.openingDetailId) {
        allocatedByOpeningDetail.set(
          allocation.openingDetailId,
          (allocatedByOpeningDetail.get(allocation.openingDetailId) ?? new Prisma.Decimal(0)).add(allocation.amount)
        );
      }
    }
    for (const application of advanceApplications) {
      allocatedByVoucher.set(
        application.targetVoucherId,
        (allocatedByVoucher.get(application.targetVoucherId) ?? new Prisma.Decimal(0)).add(application.amount)
      );
      if (application.openingDetailId) {
        allocatedByOpeningDetail.set(
          application.openingDetailId,
          (allocatedByOpeningDetail.get(application.openingDetailId) ?? new Prisma.Decimal(0)).add(application.amount)
        );
      }
    }
    const purposeByAccount = new Map(controlAccounts.map((account) => [account.id, account.controlPurpose]));
    const bucket = (dueDate: Date | null) => {
      if (!dueDate) return "undated";
      const compareDate = filters.asOf ?? asOf;
      const asOfDay = Date.UTC(compareDate.getUTCFullYear(), compareDate.getUTCMonth(), compareDate.getUTCDate());
      const dueDay = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate());
      const days = Math.floor((asOfDay - dueDay) / 86400000);
      if (days <= 0) return "current";
      if (days <= 30) return "1_30";
      if (days <= 60) return "31_60";
      if (days <= 90) return "61_90";
      return "over_90";
    };
    const emptyBuckets = () => ({
      current: new Prisma.Decimal(0),
      "1_30": new Prisma.Decimal(0),
      "31_60": new Prisma.Decimal(0),
      "61_90": new Prisma.Decimal(0),
      over_90: new Prisma.Decimal(0),
      undated: new Prisma.Decimal(0)
    });
    const receivableDocuments = salesInvoices.flatMap((invoice) => {
      if (invoice.total === null) return [];
      const allocated = invoice.voucherId
        ? allocatedByVoucher.get(invoice.voucherId) ?? new Prisma.Decimal(0)
        : new Prisma.Decimal(0);
      const outstanding = Prisma.Decimal.max(invoice.total.sub(allocated), new Prisma.Decimal(0));
      return [{
        id: invoice.id,
        reference: invoice.invoiceNo ?? invoice.id,
        date: invoice.date,
        dueDate: invoice.dueDate,
        outstanding,
        bucket: bucket(invoice.dueDate),
        dueDateMissing: invoice.dueDate === null
      }];
    }).filter((invoice) => !invoice.outstanding.isZero());
    const openingReceivableDocuments = openingDetails
      .filter((detail) => detail.account.controlPurpose === "trade_receivable")
      .map((detail) => {
        const allocated = allocatedByOpeningDetail.get(detail.id) ?? new Prisma.Decimal(0);
        const outstanding = Prisma.Decimal.max(detail.amount.sub(allocated), new Prisma.Decimal(0));
        return {
          id: detail.id,
          reference: detail.referenceNo,
          date: detail.documentDate,
          dueDate: detail.dueDate,
          outstanding,
          bucket: bucket(detail.dueDate),
          dueDateMissing: detail.dueDate === null
        };
      })
      .filter((detail) => !detail.outstanding.isZero());
    const payableDocuments = purchaseVouchers.map((voucher) => {
      const balance = voucher.lines.reduce((sum, line) => {
        const purpose = purposeByAccount.get(line.accountId);
        if (purpose !== "trade_payable") return sum;
        return sum.add(line.credit).sub(line.debit);
      }, new Prisma.Decimal(0));
      const allocated = allocatedByVoucher.get(voucher.id) ?? new Prisma.Decimal(0);
      const outstanding = Prisma.Decimal.max(balance.sub(allocated), new Prisma.Decimal(0));
      return {
        id: voucher.id,
        reference: voucher.voucherNumber ?? voucher.referenceNo ?? voucher.id,
        date: voucher.voucherDate,
        dueDate: voucher.dueDate,
        outstanding,
        bucket: bucket(voucher.dueDate),
        dueDateMissing: voucher.dueDate === null
      };
    }).filter((voucher) => !voucher.outstanding.isZero() && voucher.outstanding.gte(0));
    const unappliedReceivableCredits = salesReturnVouchers.map((voucher) => {
      const controlCredit = voucher.lines.reduce((sum, line) => purposeByAccount.get(line.accountId) === "trade_receivable"
        ? sum.add(line.credit).sub(line.debit)
        : sum, new Prisma.Decimal(0));
      const remaining = Prisma.Decimal.max(controlCredit.sub(allocatedByVoucher.get(voucher.id) ?? 0), new Prisma.Decimal(0));
      return { id: voucher.id, reference: voucher.voucherNumber ?? voucher.referenceNo ?? voucher.id, date: voucher.voucherDate, outstanding: remaining };
    }).filter((credit) => !credit.outstanding.isZero());
    const unappliedPayableCredits = purchaseVouchers.map((voucher) => {
      const controlDebit = voucher.lines.reduce((sum, line) => purposeByAccount.get(line.accountId) === "trade_payable"
        ? sum.add(line.debit).sub(line.credit)
        : sum, new Prisma.Decimal(0));
      const remaining = Prisma.Decimal.max(controlDebit.sub(allocatedByVoucher.get(voucher.id) ?? 0), new Prisma.Decimal(0));
      return { id: voucher.id, reference: voucher.voucherNumber ?? voucher.referenceNo ?? voucher.id, date: voucher.voucherDate, outstanding: remaining };
    }).filter((credit) => !credit.outstanding.isZero());
    const openingPayableDocuments = openingDetails
      .filter((detail) => detail.account.controlPurpose === "trade_payable")
      .map((detail) => {
        const allocated = allocatedByOpeningDetail.get(detail.id) ?? new Prisma.Decimal(0);
        const outstanding = Prisma.Decimal.max(detail.amount.sub(allocated), new Prisma.Decimal(0));
        return {
          id: detail.id,
          reference: detail.referenceNo,
          date: detail.documentDate,
          dueDate: detail.dueDate,
          outstanding,
          bucket: bucket(detail.dueDate),
          dueDateMissing: detail.dueDate === null
        };
      })
      .filter((detail) => !detail.outstanding.isZero());
    receivableDocuments.push(...openingReceivableDocuments);
    payableDocuments.push(...openingPayableDocuments);
    const unagedOpening = await this.getUnagedOpeningBalances(
      user.companyId,
      id,
      party.openingVoucherId,
      filters.asOf
    );
    const receivableControlBalance = controlLines.reduce((total, line) => purposeByAccount.get(line.accountId) === "trade_receivable"
      ? total.add(line._sum.debit ?? 0).sub(line._sum.credit ?? 0)
      : total, new Prisma.Decimal(0));
    const payableControlBalance = controlLines.reduce((total, line) => purposeByAccount.get(line.accountId) === "trade_payable"
      ? total.add(line._sum.credit ?? 0).sub(line._sum.debit ?? 0)
      : total, new Prisma.Decimal(0));
    const customerAdvanceBalance = controlLines.reduce((total, line) => purposeByAccount.get(line.accountId) === "customer_advance"
      ? total.add(line._sum.credit ?? 0).sub(line._sum.debit ?? 0)
      : total, new Prisma.Decimal(0));
    const supplierAdvanceBalance = controlLines.reduce((total, line) => purposeByAccount.get(line.accountId) === "supplier_advance"
      ? total.add(line._sum.debit ?? 0).sub(line._sum.credit ?? 0)
      : total, new Prisma.Decimal(0));
    const sumBuckets = (documents: Array<{ outstanding: Prisma.Decimal; bucket: string }>) => {
      const totals = emptyBuckets();
      for (const document of documents) {
        (totals as any)[document.bucket] = (totals as any)[document.bucket].add(document.outstanding);
      }
      return totals;
    };
    return {
      partyId: id,
      asOf,
      customerAdvanceBalance,
      supplierAdvanceBalance,
      receivable: {
        documents: receivableDocuments,
        totals: sumBuckets(receivableDocuments),
        unagedOpeningBalance: unagedOpening.receivable,
        controlBalance: receivableControlBalance,
        unappliedCredits: unappliedReceivableCredits,
        unappliedCreditTotal: unappliedReceivableCredits.reduce((total, credit) => total.add(credit.outstanding), new Prisma.Decimal(0))
      },
      payable: {
        documents: payableDocuments,
        totals: sumBuckets(payableDocuments),
        unagedOpeningBalance: unagedOpening.payable,
        controlBalance: payableControlBalance,
        unappliedCredits: unappliedPayableCredits,
        unappliedCreditTotal: unappliedPayableCredits.reduce((total, credit) => total.add(credit.outstanding), new Prisma.Decimal(0))
      }
    };
  }

  private async getOverdueBalances(
    user: AuthUser,
    parties: Array<{ id: string; openingVoucherId: string | null }>,
    controlAccounts: Array<{ id: string; controlPurpose: string | null }>
  ) {
    const partyIds = parties.map((party) => party.id);
    const openingVoucherIds = parties
      .map((party) => party.openingVoucherId)
      .filter((id): id is string => Boolean(id));
    const [company, invoices, vouchers, allocations, advanceApplications, openingDetails] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: user.companyId }, select: { baseCurrency: true } }),
      this.prisma.invoice.findMany({
        where: { companyId: user.companyId, partyId: { in: partyIds }, type: "sales", status: "posted" },
        select: { id: true, partyId: true, invoiceNo: true, date: true, dueDate: true, total: true, voucherId: true }
      }),
      this.prisma.voucher.findMany({
        where: {
          companyId: user.companyId,
          partyId: { in: partyIds },
          status: "posted",
          voucherType: { in: [VoucherType.purchase, VoucherType.purchase_return, VoucherType.payment] }
        },
        select: {
          id: true,
          partyId: true,
          voucherNumber: true,
          referenceNo: true,
          voucherType: true,
          voucherDate: true,
          dueDate: true,
          vendorInvoiceNo: true,
          vendorInvoiceDate: true,
          documentCurrency: true,
          originalPurchaseId: true,
          createdAt: true,
          lines: { select: { accountId: true, partyId: true, itemId: true, debit: true, credit: true } }
        }
      }),
      this.prisma.voucherSettlementAllocation.findMany({
        where: { companyId: user.companyId, partyId: { in: partyIds }, reversedAt: null },
        select: { partyId: true, sourceVoucherId: true, targetVoucherId: true, openingDetailId: true, amount: true }
      }),
      this.prisma.partyAdvanceApplication.findMany({
        where: { companyId: user.companyId, partyId: { in: partyIds }, reversedAt: null },
        select: { partyId: true, targetVoucherId: true, openingDetailId: true, amount: true }
      }),
      this.prisma.partyOpeningBalanceDetail.findMany({
        where: { companyId: user.companyId, partyId: { in: partyIds }, openingVoucherId: { in: openingVoucherIds } },
        select: {
          id: true,
          partyId: true,
          accountId: true,
          amount: true,
          documentDate: true,
          dueDate: true,
          account: { select: { controlPurpose: true } }
        }
      })
    ]);
    if (!company) throw new NotFoundException("Company not found");

    const purposeByAccount = new Map(controlAccounts.map((account) => [account.id, account.controlPurpose]));
    const now = new Date();
    const baseCurrency = company.baseCurrency.toUpperCase();
    const result = new Map<string, { overdueReceivable: Prisma.Decimal; overduePayable: Prisma.Decimal }>();

    for (const party of parties) {
      const partyAllocations = allocations.filter((allocation) => allocation.partyId === party.id);
      const partyApplications = advanceApplications.filter((application) => application.partyId === party.id);
      const allocatedByVoucher = new Map<string, Prisma.Decimal>();
      const allocatedByDetail = new Map<string, Prisma.Decimal>();
      const addAmount = (map: Map<string, Prisma.Decimal>, key: string, amount: Prisma.Decimal) => {
        map.set(key, (map.get(key) ?? new Prisma.Decimal(0)).add(amount));
      };
      for (const allocation of partyAllocations) {
        addAmount(allocatedByVoucher, allocation.sourceVoucherId, allocation.amount);
        addAmount(allocatedByVoucher, allocation.targetVoucherId, allocation.amount);
        if (allocation.openingDetailId) addAmount(allocatedByDetail, allocation.openingDetailId, allocation.amount);
      }
      for (const application of partyApplications) {
        addAmount(allocatedByVoucher, application.targetVoucherId, application.amount);
        if (application.openingDetailId) addAmount(allocatedByDetail, application.openingDetailId, application.amount);
      }

      const receivableDocuments = invoices
        .filter((invoice) => invoice.partyId === party.id && invoice.total !== null)
        .map((invoice) => ({
          dueDate: invoice.dueDate,
          outstanding: Prisma.Decimal.max(
            invoice.total!.sub(invoice.voucherId ? allocatedByVoucher.get(invoice.voucherId) ?? new Prisma.Decimal(0) : new Prisma.Decimal(0)),
            new Prisma.Decimal(0)
          )
        }));
      const partyOpeningDetails = openingDetails.filter((detail) => detail.partyId === party.id);
      const openingDocuments = partyOpeningDetails.map((detail) => ({
        id: detail.id,
        accountId: detail.accountId,
        type: detail.account.controlPurpose === "trade_receivable" ? "sales" as const : "purchase" as const,
        date: detail.documentDate,
        dueDate: detail.dueDate,
        currency: baseCurrency,
        outstanding: Prisma.Decimal.max(
          detail.amount.sub(allocatedByDetail.get(detail.id) ?? new Prisma.Decimal(0)),
          new Prisma.Decimal(0)
        )
      }));
      const payableInvoices = vouchers
        .filter((voucher) => voucher.partyId === party.id && voucher.voucherType === VoucherType.purchase)
        .map((voucher) => {
          const total = voucher.lines.reduce((sum, line) => {
            if (line.partyId !== party.id || line.itemId || purposeByAccount.get(line.accountId) !== "trade_payable") return sum;
            return sum.add(line.credit).sub(line.debit);
          }, new Prisma.Decimal(0));
          const outstanding = Prisma.Decimal.max(
            total.sub(allocatedByVoucher.get(voucher.id) ?? new Prisma.Decimal(0)),
            new Prisma.Decimal(0)
          );
          return {
            id: voucher.id,
            dueDate: voucher.dueDate,
            date: voucher.vendorInvoiceDate ?? voucher.voucherDate,
            currency: (voucher.documentCurrency || company.baseCurrency).toUpperCase(),
            outstanding
          };
        })
        .filter((invoice) => invoice.outstanding.gt(0));

      type FifoDocument = {
        id: string;
        voucherId: string | null;
        openingDetailId: string | null;
        date: Date;
        dueDate: Date | null;
        currency: string;
        outstanding: Prisma.Decimal;
      };
      const fifoDocuments: FifoDocument[] = [
        ...payableInvoices.map((invoice) => ({
          ...invoice,
          voucherId: invoice.id,
          openingDetailId: null
        })),
        ...openingDocuments
          .filter((document) => document.type === "purchase")
          .map((document) => ({
            ...document,
            voucherId: null,
            openingDetailId: document.id
          }))
      ].sort((left, right) => {
        const leftDate = left.dueDate?.getTime() ?? left.date.getTime();
        const rightDate = right.dueDate?.getTime() ?? right.date.getTime();
        return leftDate - rightDate || left.date.getTime() - right.date.getTime() || left.id.localeCompare(right.id);
      });
      const autoAllocatedByVoucher = new Map<string, Prisma.Decimal>();
      const autoAllocatedByDetail = new Map<string, Prisma.Decimal>();
      const applyCredit = (amount: Prisma.Decimal, preferredVoucherId?: string | null) => {
        let remaining = amount;
        const applyTo = (document: FifoDocument) => {
          if (document.currency !== baseCurrency || remaining.lte(0) || document.outstanding.lte(0)) return;
          const applied = Prisma.Decimal.min(remaining, document.outstanding);
          document.outstanding = document.outstanding.sub(applied);
          remaining = remaining.sub(applied);
          if (document.voucherId) addAmount(autoAllocatedByVoucher, document.voucherId, applied);
          if (document.openingDetailId) addAmount(autoAllocatedByDetail, document.openingDetailId, applied);
        };
        if (preferredVoucherId) {
          const preferred = fifoDocuments.find((document) => document.voucherId === preferredVoucherId);
          if (preferred) applyTo(preferred);
        }
        for (const document of fifoDocuments) {
          if (remaining.lte(0)) break;
          if (document.voucherId === preferredVoucherId) continue;
          applyTo(document);
        }
      };
      const settlementCredits = vouchers
        .filter((voucher) =>
          voucher.partyId === party.id &&
          (voucher.voucherType === VoucherType.purchase_return || voucher.voucherType === VoucherType.payment)
        )
        .map((voucher) => ({
          voucher,
          amount: Prisma.Decimal.max(
            voucher.lines.reduce((sum, line) => {
              if (line.partyId !== party.id || line.itemId || purposeByAccount.get(line.accountId) !== "trade_payable") return sum;
              return sum.add(line.debit).sub(line.credit);
            }, new Prisma.Decimal(0)).sub(allocatedByVoucher.get(voucher.id) ?? new Prisma.Decimal(0)),
            new Prisma.Decimal(0)
          )
        }))
        .filter(({ amount }) => amount.gt(0))
        .sort((left, right) =>
          left.voucher.voucherDate.getTime() - right.voucher.voucherDate.getTime() ||
          left.voucher.createdAt.getTime() - right.voucher.createdAt.getTime()
        );
      for (const { voucher, amount } of settlementCredits) {
        if ((voucher.documentCurrency || company.baseCurrency).toUpperCase() !== baseCurrency) continue;
        applyCredit(amount, voucher.voucherType === VoucherType.purchase_return ? voucher.originalPurchaseId : null);
      }

      const overdueReceivable = [
        ...receivableDocuments,
        ...openingDocuments.filter((document) => document.type === "sales")
      ].reduce(
        (total, document) => document.dueDate && document.dueDate < now && document.outstanding.gt(0)
          ? total.add(document.outstanding)
          : total,
        new Prisma.Decimal(0)
      );
      const overduePayable = [
        ...payableInvoices.map((invoice) => ({
          dueDate: invoice.dueDate,
          outstanding: Prisma.Decimal.max(
            invoice.outstanding.sub(autoAllocatedByVoucher.get(invoice.id) ?? new Prisma.Decimal(0)),
            new Prisma.Decimal(0)
          )
        })),
        ...openingDocuments
          .filter((document) => document.type === "purchase")
          .map((document) => ({
            dueDate: document.dueDate,
            outstanding: Prisma.Decimal.max(
              document.outstanding.sub(autoAllocatedByDetail.get(document.id) ?? new Prisma.Decimal(0)),
              new Prisma.Decimal(0)
            )
          }))
      ].reduce(
        (total, document) => document.dueDate && document.dueDate < now && document.outstanding.gt(0)
          ? total.add(document.outstanding)
          : total,
        new Prisma.Decimal(0)
      );

      result.set(party.id, { overdueReceivable, overduePayable });
    }

    return result;
  }

  async list(
    user: AuthUser,
    filters: { type?: string; isActive?: boolean; includeInactive?: boolean; q?: string; skip?: number; take?: number; includeBalance?: boolean; financialPosition?: "net_debit" | "net_credit" | "net_zero"; asOf?: Date }
  ): Promise<any[]> {
    const allocationCutoff = filters.asOf
      ? await this.accountingDateCutoff(user.companyId, filters.asOf)
      : undefined;
    const where: Prisma.PartyWhereInput = { companyId: user.companyId };
    if (filters.type === "customer") where.type = { in: ["customer", "both"] };
    else if (filters.type === "supplier") where.type = { in: ["supplier", "both"] };
    else if (filters.type) where.type = filters.type as any;
    if (filters.isActive !== undefined) where.isActive = filters.isActive;
    else if (!filters.includeInactive) where.isActive = true;
    if (filters.q) where.OR = [
      { name: { contains: filters.q, mode: "insensitive" } },
      { email: { contains: filters.q, mode: "insensitive" } },
      { phone: { contains: filters.q, mode: "insensitive" } },
      { panNumber: { contains: filters.q, mode: "insensitive" } },
      { vatNumber: { contains: filters.q, mode: "insensitive" } }
    ];

    const needsBalanceFilter = filters.financialPosition !== undefined;
    const parties = await this.prisma.party.findMany({
      where,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      ...(needsBalanceFilter ? {} : {
        skip: filters.skip ? Number(filters.skip) : 0,
        take: filters.take ? Number(filters.take) : 1000
      })
    });

    if (filters.includeBalance || String(filters.includeBalance) === 'true' || filters.financialPosition) {
      const partyIds = parties.map(p => p.id);
      if (!partyIds.length) return [];
      const [controlAccounts, balances] = await Promise.all([
        this.prisma.chartOfAccount.findMany({
          where: { companyId: user.companyId, controlPurpose: { in: ["trade_receivable", "trade_payable", "customer_advance", "supplier_advance"] } },
          select: { id: true, controlPurpose: true }
        }),
        this.prisma.voucherLine.groupBy({
          by: ["partyId", "accountId"],
          where: {
            companyId: user.companyId,
            partyId: { in: partyIds, not: null },
            voucher: {
              ...postedVoucherWhere(user.companyId),
              ...(allocationCutoff ? { voucherDate: { lt: allocationCutoff } } : {})
            }
          },
          _sum: { debit: true, credit: true }
        })
      ]);
      const purposeByAccount = new Map(controlAccounts.map(account => [account.id, account.controlPurpose]));
      const balanceByParty = new Map<string, {
        receivable: Prisma.Decimal;
        payable: Prisma.Decimal;
        customerAdvance: Prisma.Decimal;
        supplierAdvance: Prisma.Decimal;
      }>();
      for (const balance of balances) {
        if (!balance.partyId) continue;
        const purpose = purposeByAccount.get(balance.accountId);
        const debit = balance._sum.debit ?? new Prisma.Decimal(0);
        const credit = balance._sum.credit ?? new Prisma.Decimal(0);
        const total = balanceByParty.get(balance.partyId) ?? {
          receivable: new Prisma.Decimal(0),
          payable: new Prisma.Decimal(0),
          customerAdvance: new Prisma.Decimal(0),
          supplierAdvance: new Prisma.Decimal(0)
        };
        if (purpose === "trade_receivable") total.receivable = total.receivable.add(debit).sub(credit);
        else if (purpose === "trade_payable") total.payable = total.payable.add(credit).sub(debit);
        else if (purpose === "customer_advance") total.customerAdvance = total.customerAdvance.add(credit).sub(debit);
        else if (purpose === "supplier_advance") total.supplierAdvance = total.supplierAdvance.add(debit).sub(credit);
        balanceByParty.set(balance.partyId, total);
      }

      const openingVoucherIds = parties
        .map((party) => party.openingVoucherId)
        .filter((id): id is string => Boolean(id));
      const unagedByParty = new Map<string, { receivable: Prisma.Decimal; payable: Prisma.Decimal }>();
      if (openingVoucherIds.length) {
        const controlAccountIds = controlAccounts
          .filter((account) => ["trade_receivable", "trade_payable"].includes(account.controlPurpose ?? ""))
          .map((account) => account.id);
        const [openingLines, openingAllocations, openingAdvanceApplications, openingDetails] = await Promise.all([
          this.prisma.voucherLine.groupBy({
            by: ["voucherId", "partyId", "accountId"],
            where: {
              companyId: user.companyId,
              voucherId: { in: openingVoucherIds },
              partyId: { in: partyIds, not: null },
              accountId: { in: controlAccountIds },
              voucher: {
                status: "posted",
                voucherType: VoucherType.opening,
                ...(allocationCutoff ? { voucherDate: { lt: allocationCutoff } } : {})
              }
            },
            _sum: { debit: true, credit: true }
          }),
          this.prisma.voucherSettlementAllocation.findMany({
            where: {
              companyId: user.companyId,
              targetVoucherId: { in: openingVoucherIds },
              accountId: { in: controlAccountIds },
              openingDetailId: null,
              ...(allocationCutoff
                ? {
                  sourceVoucher: { voucherDate: { lt: allocationCutoff } },
                  ...settlementAsOf(user.companyId, allocationCutoff)
                }
                : { reversedAt: null })
            },
            select: { targetVoucherId: true, accountId: true, amount: true }
          }),
          this.prisma.partyAdvanceApplication.findMany({
            where: {
              companyId: user.companyId,
              partyId: { in: partyIds },
              targetVoucherId: { in: openingVoucherIds },
              controlAccountId: { in: controlAccountIds },
              openingDetailId: null,
              ...(allocationCutoff
                ? {
                  applicationVoucher: { voucherDate: { lt: allocationCutoff } },
                  OR: [
                    { reversalVoucherId: null },
                    { reversalVoucher: { is: { voucherDate: { gte: allocationCutoff } } } }
                  ]
                }
                : { reversedAt: null })
            },
            select: { targetVoucherId: true, controlAccountId: true, amount: true }
          }),
          this.prisma.partyOpeningBalanceDetail.groupBy({
            by: ["openingVoucherId", "accountId"],
            where: {
              companyId: user.companyId,
              partyId: { in: partyIds },
              openingVoucherId: { in: openingVoucherIds },
              ...(allocationCutoff ? { documentDate: { lt: allocationCutoff } } : {})
            },
            _sum: { amount: true }
          })
        ]);
        const allocatedByOpeningAccount = new Map<string, Prisma.Decimal>();
        for (const allocation of openingAllocations) {
          const key = `${allocation.targetVoucherId}:${allocation.accountId}`;
          allocatedByOpeningAccount.set(
            key,
            (allocatedByOpeningAccount.get(key) ?? new Prisma.Decimal(0)).add(allocation.amount)
          );
        }
        for (const application of openingAdvanceApplications) {
          const key = `${application.targetVoucherId}:${application.controlAccountId}`;
          allocatedByOpeningAccount.set(
            key,
            (allocatedByOpeningAccount.get(key) ?? new Prisma.Decimal(0)).add(application.amount)
          );
        }
        const detailedByOpeningAccount = new Map<string, Prisma.Decimal>();
        for (const detail of openingDetails) {
          detailedByOpeningAccount.set(
            `${detail.openingVoucherId}:${detail.accountId}`,
            detail._sum.amount ?? new Prisma.Decimal(0)
          );
        }
        for (const line of openingLines) {
          if (!line.partyId) continue;
          const purpose = purposeByAccount.get(line.accountId);
          if (purpose !== "trade_receivable" && purpose !== "trade_payable") continue;
          const debit = line._sum.debit ?? new Prisma.Decimal(0);
          const credit = line._sum.credit ?? new Prisma.Decimal(0);
          const balance = purpose === "trade_receivable" ? debit.sub(credit) : credit.sub(debit);
          const remaining = Prisma.Decimal.max(
            balance
              .sub(detailedByOpeningAccount.get(`${line.voucherId}:${line.accountId}`) ?? new Prisma.Decimal(0))
              .sub(allocatedByOpeningAccount.get(`${line.voucherId}:${line.accountId}`) ?? new Prisma.Decimal(0)),
            new Prisma.Decimal(0)
          );
          const total = unagedByParty.get(line.partyId) ?? {
            receivable: new Prisma.Decimal(0),
            payable: new Prisma.Decimal(0)
          };
          if (purpose === "trade_receivable") total.receivable = total.receivable.add(remaining);
          else total.payable = total.payable.add(remaining);
          unagedByParty.set(line.partyId, total);
        }
      }

      const withPositions = parties.map(p => {
        const balances = balanceByParty.get(p.id) ?? {
          receivable: new Prisma.Decimal(0),
          payable: new Prisma.Decimal(0),
          customerAdvance: new Prisma.Decimal(0),
          supplierAdvance: new Prisma.Decimal(0)
        };
        const netFinancialExposure = balances.receivable
          .sub(balances.payable)
          .add(balances.supplierAdvance)
          .sub(balances.customerAdvance);
        const financialPosition =
          netFinancialExposure.gt(0) ? "net_debit" :
          netFinancialExposure.lt(0) ? "net_credit" :
          "net_zero";
        return {
          ...p,
          tradeReceivableBalance: balances.receivable,
          tradePayableBalance: balances.payable,
          customerAdvanceBalance: balances.customerAdvance,
          supplierAdvanceBalance: balances.supplierAdvance,
          unagedOpeningReceivableBalance: unagedByParty.get(p.id)?.receivable ?? new Prisma.Decimal(0),
          unagedOpeningPayableBalance: unagedByParty.get(p.id)?.payable ?? new Prisma.Decimal(0),
          receivableCreditBalance: balances.receivable.lt(0) ? balances.receivable.abs() : new Prisma.Decimal(0),
          payableCreditBalance: balances.payable.lt(0) ? balances.payable.abs() : new Prisma.Decimal(0),
          unappliedCreditBalance: (
            balances.receivable.lt(0) ? balances.receivable.abs() : new Prisma.Decimal(0)
          ).add(balances.payable.lt(0) ? balances.payable.abs() : new Prisma.Decimal(0)),
          netFinancialExposure,
          financialPosition,
          closingBalance: netFinancialExposure
        };
      });
      const filtered = filters.financialPosition
        ? withPositions.filter(party => party.financialPosition === filters.financialPosition)
        : withPositions;
      const page = needsBalanceFilter
        ? filtered.slice(Number(filters.skip) || 0, (Number(filters.skip) || 0) + (Number(filters.take) || 1000))
        : filtered;
      const overdueByParty = await this.getOverdueBalances(user, page, controlAccounts);
      const withOverdue = page.map((party) => ({
        ...party,
        overdueReceivable: overdueByParty.get(party.id)?.overdueReceivable ?? new Prisma.Decimal(0),
        overduePayable: overdueByParty.get(party.id)?.overduePayable ?? new Prisma.Decimal(0)
      }));
      return withOverdue;
    }

    return parties;
  }

  async remove(user: AuthUser, id: string) {
    const party = await this.prisma.party.findFirst({
      where: { id, companyId: user.companyId }
    });
    if (!party) throw new NotFoundException("Party not found");

    const [lineUsage, voucherUsage] = await Promise.all([
      this.prisma.voucherLine.count({
        where: { companyId: user.companyId, partyId: id }
      }),
      this.prisma.voucher.count({
        where: { companyId: user.companyId, partyId: id }
      })
    ]);
    if (lineUsage + voucherUsage > 0) throw new BadRequestException("Party is referenced by vouchers");

    return this.prisma.party.update({
      where: { id },
      data: { isActive: false }
    });
  }

  async restore(user: AuthUser, id: string) {
    const party = await this.prisma.party.findFirst({
      where: { id, companyId: user.companyId }
    });
    if (!party) throw new NotFoundException("Party not found");

    return this.prisma.party.update({
      where: { id },
      data: { isActive: true }
    });
  }
}
