import { BadRequestException, Injectable, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { VoucherType } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type {
  AccountSummaryQuery, ForecastQuery, LedgerBook, LedgerBookExportQuery, LedgerBookQuery, ReportPageQuery,
  VoucherRegister, VoucherRegisterExportQuery, VoucherRegisterQuery, OrderRegister, OrderRegisterExportQuery, OrderRegisterQuery,
  FixedAssetRegisterQuery
} from "./dto/operations-report.schemas";
import type { FixedAssetCreate, FixedAssetUpdate, FixedAssetActivityInput } from "./dto/operations-report.schemas";
import { assertReportExportRowLimit, encodeLargeReport, reportExportRowLimit, type ReportExportFormat } from "./report-table-export";
import { forecastWindow, trailingMean } from "./reporting-forecast";
import {
  accountingDateLabel, accountingDateWhere, postedVoucherWhere, reportDateWhere, reportingMetadata, resolveReportingPeriod
} from "./reporting-period";
import type { ReportingPeriod } from "./reporting-period";
import { voucherLineReportSearch, voucherReportSearch } from "./voucher-report-search";
import { companyDateExclusiveCutoff } from "../../common/date/company-date-boundary";
import { adToBsDate, parseBsDate } from "../../common/date/nepali-date";

const zero = new Prisma.Decimal(0);
const amounts = { debit: true, credit: true } as const;

type TaxScheduleAsset = {
  id: string; assetCode: string | null; name: string; cost: number; purchaseDate: Date; purchaseDateBs?: string | null;
  accountId: string; accountCode: string; accountName: string;
  availableForUseAt: Date; usefulLifeMonths: number | null; taxDepreciationClass: string | null; taxAccelerated: boolean;
  activities: Array<{ activityType: string; effectiveDate: Date; amount: number }>;
};

function taxYearStart(bsDate: string) {
  const { year, month } = parseBsDate(bsDate);
  return month < 4 ? year - 1 : year;
}

function taxYearLabel(year: number) {
  return `${year}/${String((year + 1) % 100).padStart(2, "0")}`;
}

function buildNepalTaxDepreciationSchedule(assets: TaxScheduleAsset[], asOfLabel: string) {
  const asOfBs = adToBsDate(new Date(`${asOfLabel}T00:00:00.000Z`));
  const asOfYear = taxYearStart(asOfBs);
  const mapped = assets.filter((asset) => asset.taxDepreciationClass);
  const rates: Record<string, number> = { A: 5, B: 25, C: 20, D: 15 };
  const rows: Array<{ taxClass: string; asset: string; ledgers: Array<{ id: string; code: string; name: string }>; year: number; opening: number; additions: number; additionsUpToPoush: number; additionsMaghChaitra: number; additionsBaisakhAshadh: number; disposals: number; base: number; rate: number | null; depreciation: number; closing: number }> = [];
  const yearsFor = (start: number) => Array.from({ length: Math.max(0, asOfYear - start + 1) }, (_, index) => start + index);

  for (const taxClass of ["A", "B", "C", "D"]) {
    for (const accelerated of [false, true]) {
      const group = mapped.filter((asset) => asset.taxDepreciationClass === taxClass && asset.taxAccelerated === accelerated);
      if (!group.length) continue;
      const displayClass = accelerated ? `${taxClass} · accelerated` : taxClass;
      const firstYear = Math.min(...group.map((asset) => taxYearStart(adToBsDate(asset.availableForUseAt > asset.purchaseDate ? asset.availableForUseAt : asset.purchaseDate))));
      let closing = 0;
      for (const year of yearsFor(firstYear)) {
        const acquisitions = group.flatMap((asset) => {
          const inUse = asset.availableForUseAt > asset.purchaseDate ? asset.availableForUseAt : asset.purchaseDate;
          const bsDate = adToBsDate(inUse);
          const acquiredYear = taxYearStart(bsDate);
          if (acquiredYear !== year) return [];
          const { year: bsYear, month } = parseBsDate(bsDate);
          const bucket = bsYear === year && month >= 4 && month <= 9 ? "upToPoush"
            : bsYear === year && month >= 10 ? "maghChaitra"
              : bsYear === year + 1 && month <= 3 ? "baisakhAshadh" : null;
          if (!bucket) return [];
          const weight = bucket === "upToPoush" ? 1 : bucket === "maghChaitra" ? 2 / 3 : 1 / 3;
          return [{ bucket, amount: asset.cost, weighted: asset.cost * weight }];
        });
        const additionsUpToPoush = acquisitions.filter((entry) => entry.bucket === "upToPoush").reduce((sum, entry) => sum + entry.amount, 0);
        const additionsMaghChaitra = acquisitions.filter((entry) => entry.bucket === "maghChaitra").reduce((sum, entry) => sum + entry.amount, 0);
        const additionsBaisakhAshadh = acquisitions.filter((entry) => entry.bucket === "baisakhAshadh").reduce((sum, entry) => sum + entry.amount, 0);
        const additions = additionsUpToPoush + additionsMaghChaitra + additionsBaisakhAshadh;
        const weightedAdditions = acquisitions.reduce((sum, entry) => sum + entry.weighted, 0);
        const disposals = group.flatMap((asset) => asset.activities)
          .filter((activity) => activity.activityType === "disposal" && taxYearStart(adToBsDate(activity.effectiveDate)) === year)
          .reduce((sum, activity) => sum + activity.amount, 0);
        const opening = closing;
        const base = Math.max(0, opening + weightedAdditions - disposals);
        const rate = rates[taxClass] * (accelerated ? 4 / 3 : 1);
        const normalCharge = base * rate / 100;
        const depreciation = normalCharge < 2000 && base > 0 ? base : normalCharge;
        closing = Math.max(0, opening + additions - disposals - depreciation);
        const ledgers = [...new Map(group.map((asset) => [asset.accountId, { id: asset.accountId, code: asset.accountCode, name: asset.accountName }])).values()].sort((a, b) => a.code.localeCompare(b.code));
        rows.push({ taxClass: displayClass, asset: `Class ${displayClass} pool`, ledgers, year, opening, additions, additionsUpToPoush, additionsMaghChaitra, additionsBaisakhAshadh, disposals, base, rate, depreciation, closing });
      }
    }
  }

  for (const asset of mapped.filter((entry) => entry.taxDepreciationClass === "E")) {
    if (!asset.usefulLifeMonths) continue;
    const inUse = asset.availableForUseAt > asset.purchaseDate ? asset.availableForUseAt : asset.purchaseDate;
    const firstYear = taxYearStart(adToBsDate(inUse));
    const lifeYears = Math.max(0.5, Math.round(asset.usefulLifeMonths / 6) / 2);
    let opening = 0;
    for (const year of yearsFor(firstYear)) {
      const disposal = asset.activities.filter((activity) => activity.activityType === "disposal" && taxYearStart(adToBsDate(activity.effectiveDate)) === year).reduce((sum, activity) => sum + activity.amount, 0);
      const firstYearAddition = year === firstYear ? asset.cost : 0;
      const base = Math.max(0, opening + firstYearAddition - disposal);
      const depreciation = Math.min(base, asset.cost / lifeYears);
      const closing = Math.max(0, base - depreciation);
      const bsInUse = adToBsDate(inUse);
      const { year: bsYear, month } = parseBsDate(bsInUse);
      const bucket = taxYearStart(bsInUse) === year ? (bsYear === year && month >= 4 && month <= 9 ? "upToPoush" : bsYear === year && month >= 10 ? "maghChaitra" : "baisakhAshadh") : null;
      rows.push({ taxClass: "E", asset: asset.assetCode ?? asset.name, ledgers: [{ id: asset.accountId, code: asset.accountCode, name: asset.accountName }], year, opening, additions: firstYearAddition, additionsUpToPoush: bucket === "upToPoush" ? firstYearAddition : 0, additionsMaghChaitra: bucket === "maghChaitra" ? firstYearAddition : 0, additionsBaisakhAshadh: bucket === "baisakhAshadh" ? firstYearAddition : 0, disposals: disposal, base, rate: 100 / lifeYears, depreciation, closing });
      opening = closing;
    }
  }

  return {
    year: taxYearLabel(asOfYear),
    rows: rows.filter((row) => row.year === asOfYear).sort((a, b) => a.taxClass.localeCompare(b.taxClass) || a.asset.localeCompare(b.asset)),
    history: rows.sort((a, b) => a.year - b.year || a.taxClass.localeCompare(b.taxClass) || a.asset.localeCompare(b.asset)),
    unmappedCount: assets.filter((asset) => !asset.taxDepreciationClass).length,
  };
}
const ledgerAccountSelect = {
  id: true, code: true, name: true, type: true, parentId: true, controlPurpose: true,
  isGroup: true, isPostable: true
} satisfies Prisma.ChartOfAccountSelect;
const sourceSelect = {
  id: true, voucherNumber: true, voucherDate: true, voucherDateBs: true, voucherType: true, status: true,
  referenceNo: true, memo: true, additionalNote: true, termsText: true, postedAt: true, voidedAt: true, reversalOfVoucherId: true,
  dueDate: true, dueDateBs: true, vendorInvoiceNo: true, vendorInvoiceDate: true, purchaseDocumentKind: true,
  paymentMethod: true, purchaseType: true, returnReason: true, supplierCreditNoteNo: true, supplierCreditNoteDate: true,
  customsDeclarationNo: true, customsDeclarationDate: true,
  originalPurchaseId: true,
  documentCurrency: true, documentExchangeRate: true,
  reversalOfVoucher: { select: { companyId: true, documentCurrency: true, documentExchangeRate: true } },
  invoice: { select: { id: true, companyId: true, invoiceNo: true, originalInvoiceId: true } },
  party: { select: { id: true, companyId: true, name: true } },
  reversals: { where: { status: "posted", voucherType: "reversal" }, select: { id: true, companyId: true } }
} satisfies Prisma.VoucherSelect;
type Source = Prisma.VoucherGetPayload<{ select: typeof sourceSelect }>;

const ledgerSort = [
  { voucher: { voucherDate: "asc" } }, { voucherId: "asc" }, { lineNo: "asc" }, { id: "asc" }
] satisfies Prisma.VoucherLineOrderByWithRelationInput[];

function compareLedgerLines(left: { id: string; lineNo: number; voucherId: string; voucher: { voucherDate: Date } },
  right: { id: string; lineNo: number; voucherId: string; voucher: { voucherDate: Date } }) {
  return left.voucher.voucherDate.getTime() - right.voucher.voucherDate.getTime() || left.voucherId.localeCompare(right.voucherId) ||
    left.lineNo - right.lineNo || left.id.localeCompare(right.id);
}

function paginate(query: ReportPageQuery, total: number) {
  return { page: query.page, pageSize: query.pageSize, total };
}

function windowFor(query: ReportPageQuery) {
  return { skip: (query.page - 1) * query.pageSize, take: query.pageSize };
}

type Movement = { debit: Prisma.Decimal | null; credit: Prisma.Decimal | null };
function net(movement?: Movement) {
  return (movement?.debit ?? zero).sub(movement?.credit ?? zero);
}

type LedgerLinePosition = { id: string; voucherId: string; lineNo: number; voucher: { voucherDate: Date } };

function earlierLedgerLines(line: LedgerLinePosition): Prisma.VoucherLineWhereInput {
  return { OR: [
    { voucher: { voucherDate: { lt: line.voucher.voucherDate } } },
    { voucher: { voucherDate: line.voucher.voucherDate }, voucherId: { lt: line.voucherId } },
    { voucherId: line.voucherId, lineNo: { lt: line.lineNo } },
    { voucherId: line.voucherId, lineNo: line.lineNo, id: { lt: line.id } }
  ] };
}

async function ledgerBalances(
  db: Prisma.TransactionClient,
  periodScope: Prisma.VoucherLineWhereInput,
  lines: Array<LedgerLinePosition & Movement>,
  openingBalance: Prisma.Decimal,
  searched: boolean,
  laterPage: boolean
) {
  const [first] = lines;
  if (!first) return [];
  const beforeFirst = earlierLedgerLines(first);
  const previous = searched || laterPage
    ? await db.voucherLine.aggregate({ where: { AND: [periodScope, beforeFirst] }, _sum: amounts })
    : undefined;
  let running = openingBalance.add(net(previous?._sum));
  if (!searched || lines.length === 1) {
    return lines.map((line) => {
      running = running.add(net(line));
      return running;
    });
  }

  // Search hides entries from the report table, while all postings still affect its balance.
  const last = lines[lines.length - 1];
  const balances: Prisma.Decimal[] = [];
  const between: Prisma.VoucherLineWhereInput = {
    AND: [periodScope, { NOT: beforeFirst }, { OR: [earlierLedgerLines(last), { id: last.id }] }]
  };
  let cursor: { id: string } | undefined;
  while (balances.length < lines.length) {
    const batch = await db.voucherLine.findMany({
      where: between, orderBy: ledgerSort, cursor, skip: cursor ? 1 : 0, take: 1_000,
      select: { id: true, debit: true, credit: true }
    });
    if (!batch.length) break;
    for (const line of batch) {
      running = running.add(net(line));
      if (line.id === lines[balances.length]?.id) balances.push(running);
    }
    cursor = { id: batch[batch.length - 1].id };
  }
  if (balances.length !== lines.length) throw new Error("Could not reconstruct running balances for the selected ledger entries");
  return balances;
}

function sourceReference(source: Source, period: ReportingPeriod) {
  const { invoice, party, reversals, reversalOfVoucher, ...voucher } = source;
  const original = reversalOfVoucher?.companyId === period.companyId ? reversalOfVoucher : null;
  return {
    ...voucher,
    documentCurrency: original?.documentCurrency ?? voucher.documentCurrency ?? period.currency,
    documentExchangeRate: original?.documentExchangeRate ?? voucher.documentExchangeRate,
    accountingDate: accountingDateLabel(voucher.voucherDate, period.timezone),
    reversalVoucherId: reversals.find((entry) => entry.companyId === period.companyId)?.id ?? null,
    invoiceId: invoice?.companyId === period.companyId ? invoice.id : null,
    invoiceNumber: invoice?.companyId === period.companyId ? invoice.invoiceNo : null,
    originalInvoiceId: invoice?.companyId === period.companyId ? invoice.originalInvoiceId : null,
    partyId: party?.companyId === period.companyId ? party.id : null,
    partyName: party?.companyId === period.companyId ? party.name : null
  };
}

@Injectable()
export class OperationsReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async fixedAssetRegister(companyId: string, query: FixedAssetRegisterQuery) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true, fiscalYearStartMonth: true, country: true } });
    if (!company) throw new NotFoundException("Company not found");
    const asOfLabel = query.asOf ?? accountingDateLabel(new Date(), company.timezone);
    const asOf = new Date(companyDateExclusiveCutoff(new Date(`${asOfLabel}T00:00:00.000Z`), company.timezone).getTime() - 1);
    const chart = await this.prisma.chartOfAccount.findMany({ where: { companyId }, select: { id: true, code: true, name: true, type: true, parentId: true, isGroup: true, isPostable: true, controlPurpose: true } });
    const chartById = new Map(chart.map((account) => [account.id, account]));
    const fixedAssetGroups = chart.filter((account) => account.type === "asset" && account.isGroup &&
      (account.controlPurpose === "fixed_asset" || account.name.trim().toLocaleLowerCase() === "fixed assets" || (account.code === "1200" && account.name.trim().toLocaleLowerCase() !== "non-current assets")));
    const fixedAssetGroupIds = new Set(fixedAssetGroups.map((account) => account.id));
    const isUnderFixedAssets = (accountId: string) => {
      let parentId = chartById.get(accountId)?.parentId ?? null;
      while (parentId) {
        if (fixedAssetGroupIds.has(parentId)) return true;
        parentId = chartById.get(parentId)?.parentId ?? null;
      }
      return false;
    };
    const fixedAssetLedgers = chart.filter((account) => account.type === "asset" && !account.isGroup && account.isPostable &&
      ["fixed_asset", "general_asset", "general"].includes(account.controlPurpose ?? "general") && isUnderFixedAssets(account.id));
    const depreciationAccounts = fixedAssetLedgers.filter((account) => /accumulated depreciation|depreciation reserve/i.test(account.name));
    const assetAccounts = fixedAssetLedgers.filter((account) => !depreciationAccounts.some((depreciation) => depreciation.id === account.id));
    const assetAccountIds = assetAccounts.map((account) => account.id);
    const depreciationAccountIds = depreciationAccounts.map((account) => account.id);
    const assetCategoryByAccountId = new Map(assetAccounts.map((account) => {
      let category = account;
      let parentId = account.parentId;
      while (parentId && !fixedAssetGroupIds.has(parentId)) {
        const parent = chartById.get(parentId);
        if (!parent) break;
        category = parent;
        parentId = parent.parentId;
      }
      return [account.id, category.name] as const;
    }));
    if (!assetAccountIds.length) {
      return { asOf: asOfLabel, rows: [], taxDepreciation: { year: taxYearLabel(taxYearStart(adToBsDate(new Date(`${asOfLabel}T00:00:00.000Z`)))), rows: [], history: [], unmappedCount: 0 }, totals: { grossCost: 0, accumulatedDepreciation: 0, netBookValue: 0, impairment: 0, unregisteredCount: 0, unallocatedDepreciation: 0 }, categories: [], locations: [], accounts: [] };
    }
    const postedThrough = { companyId, status: "posted" as const, voucherDate: { lte: asOf } };
    const assetLines = await this.prisma.voucherLine.findMany({
        where: { companyId, accountId: { in: assetAccountIds }, voucher: postedThrough },
        select: {
          id: true, lineNo: true, accountId: true, description: true, debit: true, credit: true, qty: true, serialNumbers: true,
          item: { select: { id: true, name: true, group: { select: { name: true } } } },
          warehouse: { select: { name: true } },
          account: { select: { id: true, code: true, name: true } },
          voucher: { select: { id: true, voucherNumber: true, voucherDate: true, voucherDateBs: true, voucherType: true, memo: true, party: { select: { name: true } } } }
        },
        orderBy: [{ voucher: { voucherDate: "asc" } }, { voucherId: "asc" }, { lineNo: "asc" }]
      });
    const depreciationLines = depreciationAccountIds.length ? await this.prisma.voucherLine.findMany({
        where: { companyId, accountId: { in: depreciationAccountIds }, voucher: postedThrough },
        select: { id: true, description: true, debit: true, credit: true, serialNumbers: true, account: { select: { name: true } }, voucher: { select: { voucherDate: true } } }
      }) : [];
    const toAmount = (value: Prisma.Decimal | null | undefined) => Number(value ?? 0);
    const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const matchedDepreciationLineIds = new Set<string>();
    // A sales invoice can dispose of an asset, but it must never be treated as an acquisition.
    // In particular, do not let a receivable/control posting create an asset register row.
    const acquisitionVoucherTypes = new Set(["purchase", "payment", "journal", "opening"]);
    const assetRecords = await this.prisma.fixedAsset.findMany({ where: { companyId }, include: { activities: { where: { effectiveDate: { lte: asOf } }, orderBy: { effectiveDate: "asc" } } } });
    const recordBySourceLine = new Map(assetRecords.map((record) => [record.sourceLineId, record]));
    const acquisitions = assetLines.filter((line) => toAmount(line.debit) > 0 && acquisitionVoucherTypes.has(line.voucher.voucherType)).map((line) => {
      const record = recordBySourceLine.get(line.id);
      const assetName = line.item?.name ?? line.description?.trim() ?? "Asset details not recorded";
      const identity = line.item?.id ?? normalize(line.description ?? assetName);
      const disposalLines = assetLines.filter((candidate) => toAmount(candidate.credit) > 0 && candidate.accountId === line.accountId &&
        (line.item?.id ? candidate.item?.id === line.item.id : normalize(candidate.description ?? "") === identity));
      const disposedAmount = disposalLines.reduce((sum, candidate) => sum + toAmount(candidate.credit), 0);
      const depreciationMatches = depreciationLines.filter((candidate) => {
        if (matchedDepreciationLineIds.has(candidate.id)) return false;
        const details = normalize(`${candidate.description ?? ""} ${candidate.serialNumbers.join(" ")}`);
        const tokens = [line.item?.name, line.description, ...(line.serialNumbers ?? [])].filter((value): value is string => Boolean(value)).map(normalize).filter((token) => token.length >= 5);
        return tokens.some((token) => details.includes(token));
      });
      depreciationMatches.forEach((candidate) => matchedDepreciationLineIds.add(candidate.id));
      const lineDepreciation = depreciationMatches.reduce((sum, candidate) => sum + toAmount(candidate.credit) - toAmount(candidate.debit), 0);
      const fiscalStartYear = Number(asOfLabel.slice(0, 4)) - (Number(asOfLabel.slice(5, 7)) < company.fiscalYearStartMonth ? 1 : 0);
      const fiscalStart = new Date(Date.UTC(fiscalStartYear, company.fiscalYearStartMonth - 1, 1));
      const currentYearDepreciation = depreciationMatches.filter((candidate) => candidate.voucher.voucherDate >= fiscalStart && candidate.voucher.voucherDate <= asOf)
        .reduce((sum, candidate) => sum + toAmount(candidate.credit) - toAmount(candidate.debit), 0);
      const cost = Math.max(0, toAmount(line.debit) - disposedAmount);
      const activityDisposal = record?.activities.find((activity) => activity.activityType === "disposal");
      const activityImpairment = record?.activities.filter((activity) => activity.activityType === "impairment").reduce((sum, activity) => sum + toAmount(activity.amount), 0) ?? 0;
      const latestTransfer = [...(record?.activities ?? [])].reverse().find((activity) => activity.activityType === "transfer");
      const availableForUseAt = record?.availableForUseAt ?? line.voucher.voucherDate;
      const lifeMonths = record?.usefulLifeMonths ?? null;
      const elapsedMonths = Math.max(0, (asOf.getUTCFullYear() - availableForUseAt.getUTCFullYear()) * 12 + asOf.getUTCMonth() - availableForUseAt.getUTCMonth() + 1);
      const scheduledDepreciation = lifeMonths ? Math.min(Math.max(0, cost - toAmount(record?.residualValue)), Math.max(0, cost - toAmount(record?.residualValue)) * Math.min(elapsedMonths, lifeMonths) / lifeMonths) : 0;
      let scheduleAccumulated = 0;
      const depreciableBase = Math.max(0, cost - toAmount(record?.residualValue));
      const depreciationSchedule = lifeMonths ? Array.from({ length: lifeMonths }, (_, index) => {
        const periodDate = new Date(availableForUseAt);
        periodDate.setUTCMonth(periodDate.getUTCMonth() + index);
        const remaining = Math.max(0, depreciableBase - scheduleAccumulated);
        const charge = record?.depreciationMethod === "declining_balance"
          ? Math.min(remaining, Math.max(0, cost - scheduleAccumulated) * 2 / lifeMonths)
          : depreciableBase / lifeMonths;
        scheduleAccumulated = Math.min(depreciableBase, scheduleAccumulated + charge);
        return { period: periodDate, charge: Math.min(remaining, charge), accumulated: scheduleAccumulated, closingNetBookValue: Math.max(toAmount(record?.residualValue), cost - scheduleAccumulated) };
      }) : [];
      const totalDepreciation = lineDepreciation;
      return {
        id: line.id, name: record?.assetName ?? assetName, purchaseDate: line.voucher.voucherDate, purchaseDateBs: line.voucher.voucherDateBs,
        assetRecordId: record?.id ?? null, assetCode: record?.assetCode ?? null, assetTag: record?.assetTag ?? null, vin: record?.vin ?? null,
        assetClass: record?.assetClass ?? assetCategoryByAccountId.get(line.account.id) ?? line.account.name,
        taxDepreciationClass: record?.taxDepreciationClass ?? null, taxAccelerated: record?.taxAccelerated ?? false, taxAcquisitionCost: toAmount(line.debit),
        availableForUseAt, usefulLifeMonths: lifeMonths, depreciationMethod: record?.depreciationMethod ?? "straight_line",
        residualValue: toAmount(record?.residualValue), impairment: activityImpairment, scheduledDepreciation, depreciationSchedule,
        activities: record?.activities.map((activity) => ({ id: activity.id, activityType: activity.activityType, effectiveDate: activity.effectiveDate, amount: toAmount(activity.amount), fromLocation: activity.fromLocation, toLocation: activity.toLocation, custodian: activity.custodian, note: activity.note, voucherId: activity.voucherId })) ?? [],
        voucherId: line.voucher.id, voucherNumber: line.voucher.voucherNumber, partyName: line.voucher.party?.name ?? null,
        category: assetCategoryByAccountId.get(line.account.id) ?? line.account.name, accountId: line.account.id, accountCode: line.account.code, accountName: line.account.name,
        location: latestTransfer?.toLocation ?? record?.location ?? line.warehouse?.name ?? null, custodian: latestTransfer?.custodian ?? record?.custodian ?? null,
        status: (activityDisposal || disposedAmount >= toAmount(line.debit) ? "disposed" : "active") as "disposed" | "active",
        disposalDate: activityDisposal?.effectiveDate ?? disposalLines.sort((a, b) => b.voucher.voucherDate.getTime() - a.voucher.voucherDate.getTime())[0]?.voucher.voucherDate ?? null,
        quantity: toAmount(line.qty) || 1, serialNumbers: line.serialNumbers, cost, accumulatedDepreciation: lineDepreciation,
        currentYearDepreciation,
        netBookValue: Math.max(0, cost - totalDepreciation - activityImpairment), depreciationAllocation: depreciationMatches.length ? "matched" as const : "unallocated" as const
      };
    });
    const taxDepreciation = company.country?.trim().toLowerCase() === "nepal"
      ? buildNepalTaxDepreciationSchedule(acquisitions.map((asset) => ({
        id: asset.id, assetCode: asset.assetCode, name: asset.name, cost: asset.taxAcquisitionCost, purchaseDate: asset.purchaseDate,
        accountId: asset.accountId, accountCode: asset.accountCode, accountName: asset.accountName,
        purchaseDateBs: asset.purchaseDateBs, availableForUseAt: asset.availableForUseAt, usefulLifeMonths: asset.usefulLifeMonths,
        taxDepreciationClass: asset.taxDepreciationClass, taxAccelerated: asset.taxAccelerated,
        activities: asset.activities.map((activity) => ({ activityType: activity.activityType, effectiveDate: activity.effectiveDate, amount: activity.amount }))
      })), asOfLabel)
      : { year: taxYearLabel(taxYearStart(adToBsDate(new Date(`${asOfLabel}T00:00:00.000Z`)))), rows: [], history: [], unmappedCount: 0 };
    const search = query.q?.toLocaleLowerCase();
    const rows = acquisitions.filter((row) => {
      if (query.status && query.status !== "all" && row.status !== query.status) return false;
      if (query.category && row.assetClass !== query.category) return false;
      if (query.accountId && row.accountId !== query.accountId) return false;
      if (query.location && (row.location ?? "Not recorded") !== query.location) return false;
      return !search || [row.name, row.assetCode ?? "", row.assetTag ?? "", row.vin ?? "", row.assetClass, row.location ?? "", row.accountCode, row.accountName, row.voucherNumber ?? "", row.partyName ?? "", ...row.serialNumbers]
        .some((value) => value.toLocaleLowerCase().includes(search));
    });
    const grossCost = rows.reduce((sum, row) => sum + row.cost, 0);
    const registerDepreciation = rows.reduce((sum, row) => sum + row.accumulatedDepreciation, 0);
    const registerImpairment = rows.reduce((sum, row) => sum + row.impairment, 0);
    return {
      asOf: asOfLabel, rows, taxDepreciation,
      totals: { grossCost, accumulatedDepreciation: registerDepreciation, netBookValue: rows.reduce((sum, row) => sum + row.netBookValue, 0), impairment: registerImpairment,
        unregisteredCount: rows.filter((row) => !row.assetRecordId).length,
        unallocatedDepreciation: depreciationLines.filter((line) => !matchedDepreciationLineIds.has(line.id)).reduce((sum, line) => sum + toAmount(line.credit) - toAmount(line.debit), 0) },
      categories: [...new Set(acquisitions.map((row) => row.assetClass))].sort((a, b) => a.localeCompare(b)),
      locations: [...new Set(acquisitions.map((row) => row.location ?? "Not recorded"))].sort((a, b) => a.localeCompare(b)),
      accounts: [...new Map(assetAccounts.map((account) => [account.id, { id: account.id, code: account.code, name: account.name }])).values()].sort((a, b) => a.code.localeCompare(b.code))
    };
  }

  async createFixedAsset(companyId: string, input: FixedAssetCreate) {
    const line = await this.prisma.voucherLine.findFirst({
      where: { id: input.sourceLineId, companyId, debit: { gt: zero }, voucher: { companyId, status: "posted", voucherType: { in: ["purchase", "payment", "journal", "opening"] } } },
      include: { account: { select: { id: true, type: true, isGroup: true, isPostable: true, parentId: true } }, voucher: { select: { voucherDate: true } } }
    });
    if (!line || line.account.type !== "asset" || line.account.isGroup || !line.account.isPostable) throw new UnprocessableEntityException("Choose a posted debit acquisition line from an asset ledger.");
    const chart = await this.prisma.chartOfAccount.findMany({ where: { companyId }, select: { id: true, name: true, code: true, type: true, isGroup: true, parentId: true, controlPurpose: true } });
    const byId = new Map(chart.map((account) => [account.id, account]));
    let parentId = line.account.parentId;
    let valid = false;
    while (parentId) {
      const parent = byId.get(parentId);
      if (!parent) break;
      if (parent.type === "asset" && parent.isGroup && (parent.controlPurpose === "fixed_asset" || parent.name.trim().toLowerCase() === "fixed assets" || (parent.code === "1200" && parent.name.trim().toLowerCase() !== "non-current assets"))) { valid = true; break; }
      parentId = parent.parentId;
    }
    if (!valid) throw new UnprocessableEntityException("The acquisition ledger must be under Assets → Fixed Assets.");
    const id = randomUUID();
    return this.prisma.fixedAsset.create({ data: {
      companyId, sourceLineId: line.id, assetCode: input.assetCode ?? `FA-${id.slice(0, 8).toUpperCase()}`, assetName: input.assetName, assetTag: input.assetTag,
      vin: input.vin, assetClass: input.assetClass, availableForUseAt: input.availableForUseAt ? new Date(`${input.availableForUseAt}T00:00:00.000Z`) : line.voucher.voucherDate,
      usefulLifeMonths: input.usefulLifeMonths, depreciationMethod: input.depreciationMethod, residualValue: input.residualValue,
      location: input.location, custodian: input.custodian, taxDepreciationClass: input.taxDepreciationClass, taxAccelerated: input.taxAccelerated
    } });
  }

  async updateFixedAsset(companyId: string, id: string, input: FixedAssetUpdate) {
    const asset = await this.prisma.fixedAsset.findFirst({ where: { id, companyId } });
    if (!asset) throw new NotFoundException("Fixed asset not found");
    const data: Prisma.FixedAssetUpdateInput = {};
    if (input.assetTag !== undefined) data.assetTag = input.assetTag;
    if (input.assetName !== undefined) data.assetName = input.assetName;
    if (input.vin !== undefined) data.vin = input.vin;
    if (input.assetClass !== undefined) data.assetClass = input.assetClass;
    if (input.availableForUseAt !== undefined) data.availableForUseAt = new Date(`${input.availableForUseAt}T00:00:00.000Z`);
    if (input.usefulLifeMonths !== undefined) data.usefulLifeMonths = input.usefulLifeMonths;
    if (input.depreciationMethod !== undefined) data.depreciationMethod = input.depreciationMethod;
    if (input.residualValue !== undefined) data.residualValue = input.residualValue;
    if (input.taxDepreciationClass !== undefined) data.taxDepreciationClass = input.taxDepreciationClass;
    if (input.taxAccelerated !== undefined) data.taxAccelerated = input.taxAccelerated;
    if (input.location !== undefined) data.location = input.location;
    if (input.custodian !== undefined) data.custodian = input.custodian;
    return this.prisma.fixedAsset.update({ where: { id: asset.id }, data });
  }

  async createFixedAssetActivity(companyId: string, id: string, input: FixedAssetActivityInput) {
    const asset = await this.prisma.fixedAsset.findFirst({ where: { id, companyId } });
    if (!asset) throw new NotFoundException("Fixed asset not found");
    if (asset.status === "disposed") throw new UnprocessableEntityException("A disposed asset cannot receive new activity.");
    let voucherId = input.voucherId;
    if (input.voucherNumber) {
      const voucher = await this.prisma.voucher.findFirst({ where: { companyId, status: "posted", voucherNumber: input.voucherNumber }, select: { id: true } });
      if (!voucher) throw new UnprocessableEntityException("Related voucher number must identify a posted voucher in this company.");
      voucherId = voucher.id;
    }
    if (voucherId) {
      const voucher = await this.prisma.voucher.findFirst({ where: { id: voucherId, companyId, status: "posted" }, select: { id: true } });
      if (!voucher) throw new UnprocessableEntityException("Activity voucher must be posted in this company.");
    }
    const effectiveDate = new Date(`${input.effectiveDate}T00:00:00.000Z`);
    return this.prisma.$transaction(async (db) => {
      const activity = await db.fixedAssetActivity.create({ data: {
        companyId, assetId: id, activityType: input.activityType, effectiveDate, amount: input.amount,
        fromLocation: input.activityType === "transfer" ? asset.location : undefined, toLocation: input.toLocation,
        custodian: input.custodian, note: input.note, voucherId
      } });
      const update: Prisma.FixedAssetUpdateInput = {};
      if (input.activityType === "transfer") { update.location = input.toLocation; update.custodian = input.custodian; }
      if (input.activityType === "disposal") { update.status = "disposed"; update.disposedAt = effectiveDate; }
      if (Object.keys(update).length) await db.fixedAsset.update({ where: { id }, data: update });
      return activity;
    });
  }

  async expenseForecast(companyId: string, query: ForecastQuery) {
    return this.prisma.$transaction(async (db) => {
      const company = await db.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
      if (!company) throw new NotFoundException("Company not found");
      const window = forecastWindow(query, company.timezone);
      const period = await resolveReportingPeriod(db, companyId, { from: window.from, to: window.to });
      const expensePostings: Prisma.VoucherWhereInput = {
        ...postedVoucherWhere(companyId),
        NOT: [{ voucherType: "opening" }, { reversalOfVoucher: { voucherType: "opening" } }]
      };
      const actuals = await Promise.all(window.history.map(async ({ month, from, to }) => {
        const subperiod = await resolveReportingPeriod(db, companyId, { from, to });
        const aggregate = await db.voucherLine.aggregate({
          where: {
            companyId, account: { companyId, type: "expense", isGroup: false, isPostable: true },
            voucher: { AND: [expensePostings, accountingDateWhere(subperiod)] }
          },
          _sum: amounts, _count: { _all: true }
        });
        return { month, kind: "actual", netExpense: aggregate._count._all ? net(aggregate._sum) : null };
      }));
      const projected = trailingMean(actuals.map((row) => row.netExpense));
      return {
        metadata: reportingMetadata(period), method: "trailing-monthly-mean", available: projected !== null,
        reason: projected === null ? "Every history month needs a posted expense movement" : null,
        actuals, forecast: projected === null ? [] : window.projected.map((month) => ({
          month, kind: "forecast", netExpense: projected
        }))
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 20_000 });
  }

  async bankReconciliation(companyId: string, statementId: string, query: ReportPageQuery) {
    return this.prisma.$transaction(async (db) => {
      const statement = await db.bankStatement.findFirst({
        where: { id: statementId, companyId, bankAccount: { companyId, account: { companyId } } },
        select: { id: true, periodFrom: true, periodTo: true, openingBalance: true, closingBalance: true,
          bankAccount: { select: { id: true, bankName: true, accountId: true } } }
      });
      if (!statement) throw new NotFoundException("Bank statement not found");
      const dates = await resolveReportingPeriod(db, companyId, {
        from: statement.periodFrom.toISOString().slice(0, 10), to: statement.periodTo.toISOString().slice(0, 10)
      });
      const history = postedVoucherWhere(companyId);
      const lines = { companyId, statementId };
      const ledger = { companyId, accountId: statement.bankAccount.accountId };
      const [total, bankRows, movement, opening, inPeriod] = await Promise.all([
        db.bankStatementLine.count({ where: lines }),
        db.bankStatementLine.findMany({
          where: lines, ...windowFor(query), orderBy: [{ date: "asc" }, { id: "asc" }],
          select: { id: true, date: true, dateBs: true, description: true, debitCredit: true, amount: true,
            reference: true, currency: true, matchedVoucher: { select: { id: true, companyId: true } },
            matchedLine: { select: { id: true, companyId: true } } }
        }),
        db.bankStatementLine.groupBy({
          by: ["debitCredit", "currency"], where: lines, _sum: { amount: true }, _count: { _all: true }
        }),
        db.voucherLine.aggregate({
          where: { ...ledger, voucher: { AND: [history, accountingDateWhere(dates, true)] } }, _sum: amounts
        }),
        db.voucherLine.aggregate({
          where: { ...ledger, voucher: { AND: [history, accountingDateWhere(dates)] } }, _sum: amounts
        })
      ]);
      const comparable = movement.every((row) =>
        row.currency === dates.currency && ["debit", "credit"].includes(row.debitCredit));
      const ledgerOpening = net(opening._sum);
      const ledgerMovement = net(inPeriod._sum);
      const ledgerClosing = ledgerOpening.add(ledgerMovement);
      const bankMovement = comparable ? movement.reduce((sum, row) =>
        row.debitCredit === "credit" ? sum.add(row._sum.amount ?? zero) : sum.sub(row._sum.amount ?? zero), zero) : null;
      return {
        metadata: reportingMetadata(dates), statementId, bankAccount: statement.bankAccount,
        statement: { openingBalance: statement.openingBalance, closingBalance: statement.closingBalance,
          movement: bankMovement, arithmeticDifference: bankMovement === null ? null
            : statement.closingBalance.sub(statement.openingBalance.add(bankMovement)) },
        ledger: { openingBalance: ledgerOpening, movement: ledgerMovement, closingBalance: ledgerClosing },
        closingDifference: comparable && total > 0 ? statement.closingBalance.sub(ledgerClosing) : null,
        rows: bankRows.map(({ matchedVoucher, matchedLine, ...row }) => ({
          ...row, matchedVoucherId: matchedVoucher?.companyId === companyId ? matchedVoucher.id : null,
          matchedLineId: matchedLine?.companyId === companyId ? matchedLine.id : null
        })),
        statementMovementByCurrency: movement.map((row) => ({
          currency: row.currency, side: row.debitCredit, amount: row._sum.amount ?? zero, count: row._count._all
        })).sort((a, b) => a.currency.localeCompare(b.currency) || a.side.localeCompare(b.side)),
        pagination: paginate(query, total)
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async ledgerBook(companyId: string, book: LedgerBook, query: LedgerBookQuery, allRows = false) {
    if (book === "account" && !query.accountId) throw new BadRequestException("accountId is required");
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      const accountScope: Prisma.ChartOfAccountWhereInput = {
        companyId, isGroup: false, isPostable: true,
        ...(book === "cash" ? { controlPurpose: "cash" } : {}),
        ...(book === "bank" ? { OR: [{ controlPurpose: "bank" }, { bankAccounts: { some: { companyId } } }] } : {}),
        ...(book === "expense" ? { type: "expense" } : {})
      };
      if (query.accountId && !await db.chartOfAccount.findFirst({
        where: { ...accountScope, id: query.accountId }, select: { id: true }
      })) throw new NotFoundException("Report account not found");
      if (query.partyId && !await db.party.findFirst({
        where: { id: query.partyId, companyId }, select: { id: true }
      })) throw new NotFoundException("Party not found");

      const scope = { companyId, accountId: query.accountId, partyId: query.partyId, account: accountScope };
      const history = postedVoucherWhere(companyId);
      const where: Prisma.VoucherLineWhereInput = { ...scope, voucher: { AND: [history, accountingDateWhere(period)] } };
      const search = query.q;
      const filters: Prisma.VoucherLineWhereInput[] = [];
      if (query.voucherType) filters.push({ voucher: { voucherType: query.voucherType } });
      if (search) filters.push({ OR: [
        { voucher: voucherReportSearch(companyId, search) }, voucherLineReportSearch(companyId, search)
      ] });
      const matchedWhere: Prisma.VoucherLineWhereInput = filters.length ? { AND: [where, ...filters] } : where;
      const sortDirection = query.sortDirection ?? "asc";
      const displayOrder: Prisma.VoucherLineOrderByWithRelationInput[] = book !== "bank" || !query.sortBy ? ledgerSort
        : query.sortBy === "narration" ? [{ voucher: { memo: sortDirection } }, { description: sortDirection }, { id: "asc" }]
          : query.sortBy === "entry" ? [{ voucherId: sortDirection }, { lineNo: sortDirection }, { id: "asc" }]
            : [{ voucher: { voucherNumber: sortDirection } }, { voucherId: "asc" }, { lineNo: "asc" }, { id: "asc" }];
      const [lines, total, opening, movement, matches] = await Promise.all([
        db.voucherLine.findMany({
          where: matchedWhere, orderBy: displayOrder, ...(allRows ? { take: reportExportRowLimit + 1 } : windowFor(query)),
          include: { account: { select: ledgerAccountSelect }, voucher: { select: sourceSelect },
            party: { select: { companyId: true, id: true, name: true } } }
        }),
        db.voucherLine.count({ where: matchedWhere }),
        period.start && db.voucherLine.aggregate({
          where: { ...scope, voucher: { AND: [history, accountingDateWhere(period, true)] } }, _sum: amounts
        }),
        db.voucherLine.aggregate({ where, _sum: amounts }),
        filters.length ? db.voucherLine.aggregate({ where: matchedWhere, _sum: amounts }) : null
      ]);

      const bankAccounts: Array<{ id: string; code: string; name: string; bankName: string | null; isActive: boolean }> = book === "bank"
        ? (await db.chartOfAccount.findMany({
          where: accountScope, orderBy: [{ code: "asc" }, { id: "asc" }],
          select: { id: true, code: true, name: true, isActive: true, bankAccounts: { where: { companyId }, select: { bankName: true }, take: 1 } }
        })).map(({ bankAccounts: registered, ...account }) => ({ ...account, bankName: registered[0]?.bankName ?? null })) : [];
      const cashAccounts = book === "cash" ? await db.chartOfAccount.findMany({
        where: accountScope, orderBy: [{ code: "asc" }, { id: "asc" }],
        select: { id: true, code: true, name: true, isActive: true }
      }) : [];
      const voucherTypes = book === "bank" || book === "cash" ? await db.voucher.findMany({
        where: { AND: [history, accountingDateWhere(period)], lines: { some: { ...scope } } },
        distinct: ["voucherType"], orderBy: { voucherType: "asc" }, select: { voucherType: true }
      }) : [];
      const fiscalSessions: Array<{ id: string; name: string; startDate: Date; endDate: Date; isLocked: boolean }> = book === "bank" || book === "cash"
        ? await db.fiscalSession.findMany({
          where: { companyId }, orderBy: [{ startDate: "desc" }, { id: "asc" }],
          select: { id: true, name: true, startDate: true, endDate: true, isLocked: true }
        }) : [];

      if (allRows) assertReportExportRowLimit(total);
      const openingBalance = net(opening ? opening._sum : undefined);
      const balances: Prisma.Decimal[] = [];
      if ((book === "bank" || book === "cash") && !query.accountId) {
        const scopedIds = (book === "bank" ? bankAccounts : cashAccounts).map((account) => account.id);
        const openingByAccount = period.start && scopedIds.length ? await db.voucherLine.groupBy({
          by: ["accountId"], where: {
            companyId, accountId: { in: scopedIds }, partyId: query.partyId, account: accountScope,
            voucher: { AND: [history, accountingDateWhere(period, true)] }
          }, _sum: amounts
        }) : [];
        const openingById = new Map(openingByAccount.map((row) => [row.accountId, row._sum]));
        const linesByAccount = new Map<string, typeof lines>();
        for (const line of lines) linesByAccount.set(line.accountId, [...(linesByAccount.get(line.accountId) ?? []), line]);
        const runningById = await Promise.all([...linesByAccount.entries()].map(async ([accountId, accountLines]) => {
          const chronological = [...accountLines].sort(compareLedgerLines);
          const values = await ledgerBalances(db, { ...where, accountId }, chronological,
            net(openingById.get(accountId)), filters.length > 0, query.page > 1);
          return chronological.map((line, index) => [line.id, values[index]] as const);
        }));
        const balanceByLine = new Map(runningById.flat());
        for (const line of lines) balances.push(balanceByLine.get(line.id) ?? zero);
      } else if (book === "general") {
        // General Ledger spans every chart account. Keep each account's running
        // balance independent so entries from unrelated ledgers never offset it.
        const linesByAccount = new Map<string, typeof lines>();
        for (const line of lines) linesByAccount.set(line.accountId, [...(linesByAccount.get(line.accountId) ?? []), line]);
        const accountIds = [...linesByAccount.keys()];
        const openingByAccount = period.start && accountIds.length ? await db.voucherLine.groupBy({
          by: ["accountId"], where: {
            ...scope, accountId: { in: accountIds },
            voucher: { AND: [history, accountingDateWhere(period, true)] }
          }, _sum: amounts
        }) : [];
        const openingById = new Map(openingByAccount.map((row) => [row.accountId, net(row._sum)]));
        const runningById = await Promise.all([...linesByAccount.entries()].map(async ([accountId, accountLines]) => {
          const chronological = [...accountLines].sort(compareLedgerLines);
          const values = await ledgerBalances(db, { ...where, accountId }, chronological,
            openingById.get(accountId) ?? zero, filters.length > 0, query.page > 1);
          return chronological.map((line, index) => [line.id, values[index]] as const);
        }));
        const balanceByLine = new Map(runningById.flat());
        for (const line of lines) balances.push(balanceByLine.get(line.id) ?? zero);
      } else {
        const chronological = [...lines].sort(compareLedgerLines);
        const values = await ledgerBalances(db, where, chronological, openingBalance, filters.length > 0, query.page > 1);
        const balanceById = new Map(chronological.map((line, index) => [line.id, values[index]]));
        balances.push(...lines.map((line) => balanceById.get(line.id) ?? zero));
      }
      const rows = lines.map(({ voucher, party, ...line }, index) => ({
          id: line.id, lineNo: line.lineNo, account: line.account, description: line.description,
          debit: line.debit, credit: line.credit, runningBalance: balances[index],
          party: party?.companyId === companyId ? { id: party.id, name: party.name } : null,
          source: sourceReference(voucher, period)
      }));
      const accountSummaries = book === "bank" || book === "cash" ? await (async () => {
        const selectedAccounts = (book === "bank" ? bankAccounts : cashAccounts).filter((account) => !query.accountId || account.id === query.accountId);
        const ids = selectedAccounts.map((account) => account.id);
        if (!ids.length) return [];
        const [accountOpening, accountMovement] = await Promise.all([
          period.start ? db.voucherLine.groupBy({
            by: ["accountId"], where: {
              companyId, accountId: { in: ids }, partyId: query.partyId, account: accountScope,
              voucher: { AND: [history, accountingDateWhere(period, true)] }
            }, _sum: amounts
          }) : Promise.resolve([]),
          db.voucherLine.groupBy({
            by: ["accountId"], where: {
              companyId, accountId: { in: ids }, partyId: query.partyId, account: accountScope,
              voucher: { AND: [history, accountingDateWhere(period)] }
            }, _sum: amounts
          })
        ]);
        const openingMap = new Map(accountOpening.map((row) => [row.accountId, net(row._sum)]));
        const movementMap = new Map(accountMovement.map((row) => [row.accountId, row._sum]));
        return selectedAccounts.map((account) => {
          const openingValue = openingMap.get(account.id) ?? zero;
          const movements = movementMap.get(account.id);
          const debit = movements?.debit ?? zero;
          const credit = movements?.credit ?? zero;
          return { ...account, openingBalance: openingValue, debit, credit, closingBalance: openingValue.add(debit).sub(credit) };
        });
      })() : undefined;
      return {
        metadata: reportingMetadata(period), book, accountId: query.accountId ?? null, partyId: query.partyId ?? null,
        rows, pagination: paginate(query, total),
        ...(matches ? { matchedTotals: { debit: matches._sum.debit ?? zero, credit: matches._sum.credit ?? zero } } : {}),
        ...(book === "bank" ? { bankAccounts, fiscalSessions, accountSummaries, voucherTypes: voucherTypes.map(({ voucherType }) => voucherType) } : {}),
        ...(book === "cash" ? { cashAccounts, fiscalSessions, accountSummaries, voucherTypes: voucherTypes.map(({ voucherType }) => voucherType) } : {}),
        totals: { openingBalance, debit: movement._sum.debit ?? zero, credit: movement._sum.credit ?? zero,
          closingBalance: openingBalance.add(net(movement._sum)) }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: allRows ? 120_000 : 20_000 });
  }

  async exportLedgerBook(
    companyId: string,
    book: LedgerBook,
    query: Omit<LedgerBookExportQuery, "format">,
    format: ReportExportFormat
  ) {
    const report = await this.ledgerBook(companyId, book, { ...query, page: 1, pageSize: 50 }, true);
    const title = book === "general" ? "General Ledger" : book[0].toUpperCase() + book.slice(1) + " Book";
    const table = [
      ["Report", title], ["Company", report.metadata.companyName], ["Currency", report.metadata.currency],
      ["From", report.metadata.from ?? "Open"], ["To", report.metadata.to ?? "Current"],
      ["Opening balance", report.totals.openingBalance],
      ["Debit", report.totals?.debit ?? zero], ["Credit", report.totals?.credit ?? zero],
      ["Closing balance", report.totals.closingBalance],
      ...("accountSummaries" in report && report.accountSummaries ? report.accountSummaries.flatMap((account) => [
        [book === "cash" ? "Cash account" : "Bank account", `${account.code} ${account.name}`], ["Opening balance", account.openingBalance],
        ["Debit", account.debit], ["Credit", account.credit], ["Closing balance", account.closingBalance]
      ]) : []),
      ...(report.matchedTotals ? [
        ["Filters", [query.q ? `Search: ${query.q}` : "", query.voucherType ? `Voucher type: ${query.voucherType}` : ""].filter(Boolean).join("; ")],
        ["Matched debit", report.matchedTotals.debit], ["Matched credit", report.matchedTotals.credit]
      ] : []),
      ["Accounting date", "Voucher", "Type", "Status", "Account code", "Account", "Party", "Reference", "Memo", "Description", "Debit", "Credit",
        "Running balance", "Voucher ID", "Reversal of", "Reversed by"],
      ...report.rows.map((row) => [
        row.source.accountingDate, row.source.voucherNumber, row.source.voucherType, row.source.status,
        row.account.code, row.account.name, row.party?.name ?? row.source.partyName, row.source.referenceNo, row.source.memo, row.description,
        row.debit, row.credit, row.runningBalance, row.source.id, row.source.reversalOfVoucherId, row.source.reversalVoucherId
      ])
    ];
    return {
      report: "ledger-book", format, fileName: `${book}-ledger-${report.metadata.to ?? "current"}.${format}`,
      metadata: report.metadata, ...(await encodeLargeReport(format, title, table, "Ledger Book"))
    };
  }

  async accountSummary(companyId: string, query: AccountSummaryQuery, mode: "groups" | "opening" | "cash-bank", exportAll = false) {
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      const history = postedVoucherWhere(companyId);
      const where = {
        companyId,
        account: {
          companyId, isGroup: false, isPostable: true,
          ...(mode === "cash-bank" ? { controlPurpose: { in: ["cash", "bank"] as ("cash" | "bank")[] } } : {})
        }
      };
      const [accounts, opening, movements] = await Promise.all([
        db.chartOfAccount.findMany({ where: { companyId }, select: ledgerAccountSelect, orderBy: { code: "asc" } }),
        period.start ? db.voucherLine.groupBy({
          by: ["accountId"], where: { ...where, voucher: { AND: [history, accountingDateWhere(period, true)] } }, _sum: amounts
        }) : [],
        db.voucherLine.groupBy({
          by: ["accountId"], where: { ...where, voucher: { AND: [history, accountingDateWhere(period)] } }, _sum: amounts
        })
      ]);
      const accountById = new Map(accounts.map((account) => [account.id, account]));
      const group = query.groupId ? accountById.get(query.groupId) : undefined;
      if (query.groupId && !group?.isGroup) throw new NotFoundException("Account group not found");
      const openingByAccount = new Map(opening.map((row) => [row.accountId, row._sum]));
      const movementsByAccount = new Map(movements.map((row) => [row.accountId, row._sum]));
      const balances = new Map<string, { openingBalance: Prisma.Decimal; debit: Prisma.Decimal; credit: Prisma.Decimal }>();
      const empty = () => ({ openingBalance: zero, debit: zero, credit: zero });
      const accumulate = (id: string, amount: ReturnType<typeof empty>) => {
        const current = balances.get(id) ?? empty();
        balances.set(id, {
          openingBalance: current.openingBalance.add(amount.openingBalance),
          debit: current.debit.add(amount.debit), credit: current.credit.add(amount.credit)
        });
      };
      for (const account of accounts) {
        if (account.isGroup || !account.isPostable) continue;
        if (mode === "cash-bank" && account.controlPurpose !== "cash" && account.controlPurpose !== "bank") continue;
        const movement = movementsByAccount.get(account.id);
        const amount = { openingBalance: net(openingByAccount.get(account.id)),
          debit: movement?.debit ?? zero, credit: movement?.credit ?? zero };
        accumulate(account.id, amount);
        if (mode !== "groups") continue;
        const seen = new Set([account.id]);
        let parentId = account.parentId;
        while (parentId && !seen.has(parentId) && accountById.has(parentId)) {
          seen.add(parentId);
          accumulate(parentId, amount);
          parentId = accountById.get(parentId)!.parentId;
        }
      }
      const selected = accounts.filter((account) => mode === "groups"
        ? account.parentId === (group?.id ?? null)
        : !account.isGroup && balances.has(account.id));
      const allRows = selected.map((account) => {
        const balance = balances.get(account.id) ?? empty();
        return { account, ...balance, closingBalance: balance.openingBalance.add(balance.debit).sub(balance.credit) };
      });
      const total = allRows.reduce((sum, row) => ({
        // The opening balance report covers both debit and credit ledgers. Summing
        // signed balances across the whole trial balance cancels to zero, so show
        // the balanced debit-side total as the company-wide balance figure.
        openingBalance: sum.openingBalance.add(mode === "opening" ? Prisma.Decimal.max(row.openingBalance, 0) : row.openingBalance),
        debit: sum.debit.add(row.debit), credit: sum.credit.add(row.credit)
      }), empty());
      const balanceTotals = allRows.reduce((sum, row) => ({
        openingDebit: sum.openingDebit.add(Prisma.Decimal.max(row.openingBalance, 0)),
        openingCredit: sum.openingCredit.add(Prisma.Decimal.max(row.openingBalance.neg(), 0)),
        closingDebit: sum.closingDebit.add(Prisma.Decimal.max(row.closingBalance, 0)),
        closingCredit: sum.closingCredit.add(Prisma.Decimal.max(row.closingBalance.neg(), 0))
      }), { openingDebit: zero, openingCredit: zero, closingDebit: zero, closingCredit: zero });
      const { skip, take } = windowFor(query);
      if (exportAll) assertReportExportRowLimit(allRows.length);
      return {
        metadata: reportingMetadata(period), mode, groupId: group?.id ?? null,
        rows: exportAll ? allRows : allRows.slice(skip, skip + take), pagination: paginate(query, allRows.length),
        totals: { ...total, ...balanceTotals, closingBalance: mode === "opening"
          ? allRows.reduce((sum, row) => sum.add(Prisma.Decimal.max(row.closingBalance, 0)), zero)
          : total.openingBalance.add(total.debit).sub(total.credit) }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async exportCashBankMovements(companyId: string, query: Omit<AccountSummaryQuery, "page" | "pageSize">, format: ReportExportFormat) {
    const report = await this.accountSummary(companyId, { ...query, page: 1, pageSize: 200 }, "cash-bank", true);
    const table = [
      ["Report", "Cash And Bank Movement Summary"], ["Company", report.metadata.companyName], ["Currency", report.metadata.currency],
      ["From", report.metadata.from ?? "Open"], ["To", report.metadata.to ?? "Current"],
      ["Opening Balance", report.totals.openingBalance], ["Period Debit", report.totals.debit],
      ["Period Credit", report.totals.credit], ["Closing Balance", report.totals.closingBalance],
      ["Account Code", "Account", "Account Type", "Control Purpose", "Opening Balance", "Debit", "Credit", "Closing Balance"],
      ...report.rows.map((row) => [row.account.code, row.account.name, row.account.type, row.account.controlPurpose,
        row.openingBalance, row.debit, row.credit, row.closingBalance])
    ];
    return {
      report: "cash-bank-movements", format,
      fileName: `cash-bank-movements-${report.metadata.to ?? "current"}.${format}`,
      metadata: report.metadata,
      ...await encodeLargeReport(format, "Cash And Bank Movement Summary", table, "Ledger Book")
    };
  }

  async exportOpeningBalances(companyId: string, query: Omit<AccountSummaryQuery, "page" | "pageSize">, format: ReportExportFormat) {
    const report = await this.accountSummary(companyId, { ...query, page: 1, pageSize: 200 }, "opening", true);
    const table = [
      ["Report", "Opening And Closing Balance Report"], ["Company", report.metadata.companyName], ["Currency", report.metadata.currency],
      ["From", report.metadata.from ?? "Open"], ["To", report.metadata.to ?? "Current"],
      ["Total Opening Balance", report.totals.openingBalance], ["Total Closing Balance", report.totals.closingBalance],
      ["Total Opening Debit", report.totals.openingDebit], ["Total Opening Credit", report.totals.openingCredit],
      ["Total Closing Debit", report.totals.closingDebit], ["Total Closing Credit", report.totals.closingCredit],
      ["Account Code", "Account", "Account Type", "Control Purpose", "Opening Balance", "Closing Balance"],
      ...report.rows.map((row) => [row.account.code, row.account.name, row.account.type, row.account.controlPurpose, row.openingBalance, row.closingBalance])
    ];
    return { report: "opening-balances", format, fileName: `opening-closing-balances-${report.metadata.to ?? "current"}.${format}`, metadata: report.metadata,
      ...await encodeLargeReport(format, "Opening And Closing Balance Report", table, "Ledger Book") };
  }

  async voucherRegister(companyId: string, register: VoucherRegister, query: VoucherRegisterQuery, allRows = false) {
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      if (query.partyId && !await db.party.findFirst({
        where: { companyId, id: query.partyId }, select: { id: true }
      })) throw new NotFoundException("Party not found");
      const typeByRegister: Partial<Record<VoucherRegister, VoucherType>> = {
        journal: "journal", payment: "payment", receipt: "receipt", contra: "contra", reversal: "reversal"
      };
      const voucherType = typeByRegister[register];
      const history: Prisma.VoucherWhereInput = register === "unposted"
        ? { status: { in: ["draft", "pending_post"] }, postedAt: null }
        : postedVoucherWhere(companyId);
      const fixedPostedRegister = ["receipt", "payment", "contra", "journal", "reversal"].includes(register);
      const foreignSource: Prisma.VoucherWhereInput = {
        companyId, voucherType: { not: "reversal" },
        documentCurrency: { not: period.currency }
      };
      const foreign: Prisma.VoucherWhereInput[] = register === "foreign-currency"
        ? [{ OR: [foreignSource, { voucherType: "reversal", reversalOfVoucher: foreignSource }] }]
        : register === "exchange-rate-history" ? [foreignSource] : [];
      const search = query.q ? { OR: [
        voucherReportSearch(companyId, query.q),
        { lines: { some: voucherLineReportSearch(companyId, query.q) } }
      ] } : {};
      let where: Prisma.VoucherWhereInput = {
        companyId, partyId: query.partyId, voucherType,
        status: register === "voided" ? "void" : fixedPostedRegister ? "posted" : register === "unposted" ? query.status : undefined,
        AND: [history, accountingDateWhere(period), search, ...foreign]
      };
      if (query.minAmount !== undefined && query.maxAmount !== undefined && query.minAmount > query.maxAmount) {
        throw new BadRequestException("Minimum amount must not exceed maximum amount");
      }
      if (query.minAmount !== undefined || query.maxAmount !== undefined) {
        const candidateIds: string[] = [];
        const debitByVoucher = new Map<string, Prisma.Decimal>();
        const batchSize = 5_000;
        for (let skip = 0; ; skip += batchSize) {
          const candidates = await db.voucher.findMany({ where, select: { id: true }, orderBy: [{ id: "asc" }], skip, take: batchSize });
          if (!candidates.length) break;
          candidateIds.push(...candidates.map(({ id }) => id));
          const sums = await db.voucherLine.groupBy({
            by: ["voucherId"], where: { companyId, account: { companyId }, voucherId: { in: candidates.map((row) => row.id) } },
            _sum: amounts
          });
          for (const row of sums) debitByVoucher.set(row.voucherId, row._sum.debit ?? zero);
          if (candidates.length < batchSize) break;
        }
        const min = query.minAmount === undefined ? null : new Prisma.Decimal(query.minAmount);
        const max = query.maxAmount === undefined ? null : new Prisma.Decimal(query.maxAmount);
        const ids = candidateIds.filter((id) => {
          const amount = debitByVoucher.get(id) ?? zero;
          return (!min || amount.gte(min)) && (!max || amount.lte(max));
        });
        where = { AND: [where, { id: { in: ids } }] };
      }
      const [vouchers, total, totals] = await Promise.all([
        db.voucher.findMany({
          where, orderBy: [{ voucherDate: "asc" }, { id: "asc" }],
          ...(allRows ? { take: reportExportRowLimit + 1 } : windowFor(query)), select: sourceSelect
        }),
        db.voucher.count({ where }),
        db.voucherLine.aggregate({ where: { companyId, account: { companyId }, voucher: where }, _sum: amounts })
      ]);
      if (allRows) assertReportExportRowLimit(total);
      const sums = vouchers.length ? await db.voucherLine.groupBy({
        by: ["voucherId"],
        where: { companyId, account: { companyId }, voucherId: { in: vouchers.map((voucher) => voucher.id) } },
        _sum: amounts
      }) : [];
      const contextLines = vouchers.length ? await db.voucherLine.findMany({
        where: { companyId, account: { companyId }, voucherId: { in: vouchers.map((voucher) => voucher.id) } },
        select: { voucherId: true, debit: true, credit: true, account: { select: { name: true } }, party: { select: { name: true } } }
      }) : [];
      const sumsByVoucher = new Map(sums.map((summary) => [summary.voucherId, summary._sum]));
      const contextByVoucher = new Map<string, { accounts: Set<string>; parties: Set<string> }>();
      for (const line of contextLines) {
        const context = contextByVoucher.get(line.voucherId) ?? { accounts: new Set<string>(), parties: new Set<string>() };
        if (line.debit.gt(0) || line.credit.gt(0)) context.accounts.add(line.account.name);
        if ((line.debit.gt(0) || line.credit.gt(0)) && line.party?.name) context.parties.add(line.party.name);
        contextByVoucher.set(line.voucherId, context);
      }
      return {
        metadata: reportingMetadata(period), register, pagination: paginate(query, total),
        rows: vouchers.map((voucher) => {
          const source = sourceReference(voucher, period);
          const context = contextByVoucher.get(voucher.id);
          const parties = [...(context?.parties ?? [])];
          const accounts = [...(context?.accounts ?? [])];
          return {
            ...source,
            partyName: source.partyName ?? (parties.length === 1 ? parties[0] : parties.length > 1 ? "Multiple Parties" : accounts.length > 1 ? "Multiple Accounts" : accounts[0] ?? null),
            debit: sumsByVoucher.get(voucher.id)?.debit ?? zero,
            credit: sumsByVoucher.get(voucher.id)?.credit ?? zero
          };
        }),
        totals: register === "unposted" ? null : { debit: totals._sum.debit ?? zero, credit: totals._sum.credit ?? zero }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: allRows ? 120_000 : 20_000 });
  }

  async exportDayBook(
    companyId: string,
    query: Omit<VoucherRegisterExportQuery, "format">,
    format: ReportExportFormat
  ) {
    const report = await this.voucherRegister(companyId, "day-book", { ...query, page: 1, pageSize: 50 }, true);
    const table = [
      ["Report", "Day Book"], ["Company", report.metadata.companyName], ["Currency", report.metadata.currency],
      ["From", report.metadata.from ?? "Open"], ["To", report.metadata.to ?? "Current"],
      ...(query.q ? [["Search", query.q]] : []),
      ["Debit", report.totals?.debit ?? zero], ["Credit", report.totals?.credit ?? zero],
      ["Accounting date", "Voucher", "Type", "Status", "Party", "Reference", "Narration / Short Notes", "Additional Notes", "Terms",
        "Invoice / Credit Note Number", "Vendor Invoice Date", "Due Date", "Payment Method", "Purchase Type", "Return Reason",
        "Customs Declaration", "Debit", "Credit", "Voucher ID", "Reversal of", "Reversed by"],
      ...report.rows.map((row) => [
        row.accountingDate, row.voucherNumber, row.voucherType, row.status, row.partyName ?? "", row.referenceNo ?? "", row.memo ?? "", row.additionalNote ?? "",
        row.termsText ?? "", row.vendorInvoiceNo ?? row.supplierCreditNoteNo ?? row.invoiceNumber ?? "",
        row.vendorInvoiceDate?.toISOString().slice(0, 10) ?? row.supplierCreditNoteDate?.toISOString().slice(0, 10) ?? "",
        row.dueDate?.toISOString().slice(0, 10) ?? "", row.paymentMethod ?? "", row.purchaseType ?? row.purchaseDocumentKind ?? "", row.returnReason ?? "", row.customsDeclarationNo ?? "",
        row.debit, row.credit, row.id, row.reversalOfVoucherId ?? "", row.reversalVoucherId ?? ""
      ])
    ];
    return {
      report: "day-book", format, fileName: `day-book-${report.metadata.to ?? "current"}.${format}`,
      metadata: report.metadata, ...(await encodeLargeReport(format, "Day Book", table))
    };
  }

  async exportVoucherRegister(
    companyId: string,
    register: VoucherRegister,
    query: Omit<VoucherRegisterExportQuery, "format">,
    format: ReportExportFormat
  ) {
    const report = await this.voucherRegister(companyId, register, { ...query, page: 1, pageSize: 50 }, true);
    if (register === "foreign-currency") {
      const title = "Foreign Currency Reports";
      const table = [
        ["Report", title], ["Company", report.metadata.companyName], ["Currency", report.metadata.currency],
        ["From", report.metadata.from ?? "Open"], ["To", report.metadata.to ?? "Current"],
        ...(query.q ? [["Search", query.q]] : []),
        ["Accounting date", "Voucher", "Party", "Document currency", "Recorded rate", `Base debit (${report.metadata.currency})`, `Base credit (${report.metadata.currency})`, "Memo"],
        ...report.rows.map((row) => [row.accountingDate, row.voucherNumber ?? "", row.partyName ?? "", row.documentCurrency ?? "", row.documentExchangeRate ?? "", row.debit, row.credit, row.memo ?? ""])
      ];
      return { report: "voucher-register-foreign-currency", format, fileName: `foreign-currency-report.${format}`,
        metadata: report.metadata, ...(await encodeLargeReport(format, title, table)) };
    }
    const title = register === "voided" ? "Voided Vouchers" : register === "unposted" ? "Unposted Vouchers"
      : `${register[0].toUpperCase()}${register.slice(1)} Register`;
    const table = [
      ["Report", title], ["Company", report.metadata.companyName], ["Currency", report.metadata.currency],
      ["From", report.metadata.from ?? "Open"], ["To", report.metadata.to ?? "Current"],
      ...(query.q ? [["Search", query.q]] : []),
      ...(report.totals ? [["Debit", report.totals.debit], ["Credit", report.totals.credit]] : []),
      ["Accounting date", "Voucher", "Type", "Status", "Party", "Reference", "Narration / Short Notes", "Additional Notes", "Debit", "Credit", "Voucher ID", "Reversal of", "Reversed by"],
      ...report.rows.map((row) => [row.accountingDate, row.voucherNumber, row.voucherType, row.status, row.partyName ?? "", row.referenceNo ?? "", row.memo ?? "", row.additionalNote ?? "", row.debit, row.credit, row.id, row.reversalOfVoucherId ?? "", row.reversalVoucherId ?? ""])
    ];
    return { report: `voucher-register-${register}`, format, fileName: `voucher-register-${register}-${report.metadata.to ?? "current"}.${format}`,
      metadata: report.metadata, ...(await encodeLargeReport(format, title, table)) };
  }

  async orderRegister(companyId: string, register: OrderRegister, query: OrderRegisterQuery, allRows = false) {
    const acceptedStatuses = register === "sales" ? ["draft", "open", "fulfilled", "cancelled"] : ["draft", "open", "received", "cancelled"];
    if (query.status && !acceptedStatuses.includes(query.status)) throw new BadRequestException("Status is not valid for this order register");
    if (query.minAmount !== undefined && query.maxAmount !== undefined && query.minAmount > query.maxAmount) throw new BadRequestException("Minimum amount must not exceed maximum amount");
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      if (query.partyId && !await db.party.findFirst({ where: { id: query.partyId, companyId }, select: { id: true } })) {
        throw new NotFoundException("Party not found");
      }
      const date = reportDateWhere("date", period);
      const search = query.q ? { OR: register === "sales" ? [
        { orderNo: { contains: query.q, mode: "insensitive" as const } },
        { customerPoRef: { contains: query.q, mode: "insensitive" as const } },
        { memo: { contains: query.q, mode: "insensitive" as const } },
        { party: { name: { contains: query.q, mode: "insensitive" as const } } }
      ] : [
        { orderNo: { contains: query.q, mode: "insensitive" as const } },
        { vendorRef: { contains: query.q, mode: "insensitive" as const } },
        { memo: { contains: query.q, mode: "insensitive" as const } },
        { party: { name: { contains: query.q, mode: "insensitive" as const } } }
      ] } : {};
      const where = { companyId, partyId: query.partyId, status: query.status, ...date, ...search };
      const filterByNetAmount = query.minAmount !== undefined || query.maxAmount !== undefined;
      const skip = allRows ? 0 : (query.page - 1) * query.pageSize;
      const take = allRows || filterByNetAmount ? reportExportRowLimit + 1 : query.pageSize;
      const [rows, total, amount, openOrders, completedOrders, cancelledOrders] = register === "sales"
        ? await Promise.all([
          db.salesOrder.findMany({ where: where as Prisma.SalesOrderWhereInput, orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }], skip: filterByNetAmount ? 0 : skip, take,
            include: { party: { select: { id: true, name: true } }, invoice: { select: { id: true, status: true, invoiceNo: true } },
              items: { include: { item: { select: { name: true, unit: true } } } }, sundries: { select: { type: true, amount: true } } } }),
          db.salesOrder.count({ where: where as Prisma.SalesOrderWhereInput }),
          db.salesOrder.aggregate({ where: where as Prisma.SalesOrderWhereInput, _sum: { total: true } }),
          db.salesOrder.count({ where: { ...where as Prisma.SalesOrderWhereInput, status: "open" } }),
          db.salesOrder.count({ where: { ...where as Prisma.SalesOrderWhereInput, status: "fulfilled" } }),
          db.salesOrder.count({ where: { ...where as Prisma.SalesOrderWhereInput, status: "cancelled" } })
        ])
        : await Promise.all([
          db.purchaseOrder.findMany({ where: where as Prisma.PurchaseOrderWhereInput, orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }], skip: filterByNetAmount ? 0 : skip, take,
            include: { party: { select: { id: true, name: true } }, invoice: { select: { id: true, status: true, voucherNumber: true, vendorInvoiceNo: true } },
              items: { include: { item: { select: { name: true, unit: true } } } }, sundries: { select: { type: true, amount: true } } } }),
          db.purchaseOrder.count({ where: where as Prisma.PurchaseOrderWhereInput }),
          db.purchaseOrder.aggregate({ where: where as Prisma.PurchaseOrderWhereInput, _sum: { total: true } }),
          db.purchaseOrder.count({ where: { ...where as Prisma.PurchaseOrderWhereInput, status: "open" } }),
          db.purchaseOrder.count({ where: { ...where as Prisma.PurchaseOrderWhereInput, status: "received" } }),
          db.purchaseOrder.count({ where: { ...where as Prisma.PurchaseOrderWhereInput, status: "cancelled" } })
        ]);
      if (allRows) assertReportExportRowLimit(total);
      if (filterByNetAmount && total > reportExportRowLimit) {
        throw new UnprocessableEntityException("Net amount filtering exceeds 10,000 orders. Select a shorter period.");
      }
      const netAmount = (order: (typeof rows)[number]) => order.sundries.reduce((value, sundry) =>
        sundry.type === "add" ? value.add(sundry.amount) : value.sub(sundry.amount), order.subtotal ?? zero).abs();
      const boundedRows = filterByNetAmount ? rows.filter((order) => {
        const value = netAmount(order);
        return (query.minAmount === undefined || value.gte(query.minAmount)) &&
          (query.maxAmount === undefined || value.lte(query.maxAmount));
      }) : rows;
      const filteredTotal = filterByNetAmount ? boundedRows.length : total;
      const pageRows = filterByNetAmount && !allRows ? boundedRows.slice(skip, skip + query.pageSize) : boundedRows;
      const filteredAmount = filterByNetAmount
        ? boundedRows.reduce((sum, order) => sum.add(order.total ?? zero), zero)
        : amount._sum.total ?? zero;
      const filteredOpen = filterByNetAmount ? boundedRows.filter((order) => order.status === "open").length : openOrders;
      const filteredCompleted = filterByNetAmount ? boundedRows.filter((order) => order.status === (register === "sales" ? "fulfilled" : "received")).length : completedOrders;
      const filteredCancelled = filterByNetAmount ? boundedRows.filter((order) => order.status === "cancelled").length : cancelledOrders;
      const normalized = pageRows.map((order) => ({
        id: order.id, voucherId: order.id, orderNumber: order.orderNo ?? (order.id.slice(0, 8)), voucherNumber: order.orderNo ?? order.id.slice(0, 8),
        date: order.date, accountingDate: order.date, dateBs: order.dateBs,
        status: order.status, party: order.party ? { id: order.party.id, name: order.party.name } : null,
        reference: "customerPoRef" in order ? order.customerPoRef : order.vendorRef,
        expectedDelivery: order.expectedDelivery, total: order.total ?? zero,
        invoiceNumber: order.invoice && "invoiceNo" in order.invoice ? order.invoice.invoiceNo
          : order.invoice && "voucherNumber" in order.invoice ? order.invoice.voucherNumber : null,
        items: order.items.map((line) => {
          const ordered = line.qty;
          const fulfilled = register === "sales" ? ("fulfilledQty" in line ? line.fulfilledQty : zero) : ("receivedQty" in line ? line.receivedQty : zero);
          return { name: line.item?.name ?? line.description ?? "Item", unit: line.item?.unit ?? "", ordered, fulfilled,
            remaining: Prisma.Decimal.max(ordered.sub(fulfilled), zero) };
        })
      }));
      return {
        metadata: reportingMetadata(period), register, rows: normalized,
        pagination: paginate(query, filteredTotal),
        totals: { orders: filteredTotal, orderValue: filteredAmount, openOrders: filteredOpen, completedOrders: filteredCompleted, cancelledOrders: filteredCancelled }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: allRows ? 120_000 : 20_000 });
  }

  async exportOrderRegister(companyId: string, register: OrderRegister, query: Omit<OrderRegisterExportQuery, "format">, format: ReportExportFormat) {
    const report = await this.orderRegister(companyId, register, { ...query, page: 1, pageSize: 50 }, true);
    const title = register === "sales" ? "Sales Order Register" : "Purchase Order Register";
    const table = [
      ["Report", title], ["Company", report.metadata.companyName], ["Currency", report.metadata.currency],
      ["From", report.metadata.from ?? "Open"], ["To", report.metadata.to ?? "Current"],
      ["Order count", String(report.totals.orders)], ["Order value", String(report.totals.orderValue)],
      ["Order number", "Date", "Status", register === "sales" ? "Customer" : "Vendor", "Reference", "Expected delivery", "Order total", "Invoice / Purchase voucher", "Item fulfillment by unit"],
      ...report.rows.map((row) => [row.orderNumber, row.date.toISOString().slice(0, 10), row.status, row.party?.name ?? "", row.reference ?? "", row.expectedDelivery?.toISOString().slice(0, 10) ?? "", String(row.total), row.invoiceNumber ?? "",
        row.items.map((item) => `${item.name}: ${item.ordered} ${item.unit} ordered, ${item.fulfilled} fulfilled/received, ${item.remaining} remaining`).join("; ")])
    ];
    const slug = `${register}-order-register`;
    return { report: slug, format, fileName: `${slug}-${report.metadata.to ?? "current"}.${format}`, metadata: report.metadata,
      ...(await encodeLargeReport(format, title, table)) };
  }
}
