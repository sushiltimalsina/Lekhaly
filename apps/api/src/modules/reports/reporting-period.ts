import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { companyDateExclusiveCutoff } from "../../common/date/company-date-boundary";
import { adToBsDate, bsFiscalYearRange, bsToAdDate } from "../../common/date/nepali-date";
import type { ReportingPeriodQuery } from "./dto/operations-report.schemas";
export { postedVoucherWhere } from "../../common/transactions/reporting-history";

export const dateLabel = (date: Date) => date.toISOString().slice(0, 10);
const parseDateLabel = (label: string) => new Date(`${label}T00:00:00.000Z`);

export function localDateLabel(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  const part = (type: string) => parts.find((value) => value.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function accountingDateLabel(date: Date, timezone: string) {
  // Posting accepts date-only documents at UTC midnight as well as timed reversals.
  return date.getTime() % 86_400_000 === 0 ? dateLabel(date) : localDateLabel(date, timezone);
}

export function parseAccountingDate(ad?: string, bs?: string): string | undefined {
  if (!bs) return ad;
  let converted: Date;
  try {
    converted = bsToAdDate(bs);
    if (adToBsDate(converted) !== bs) throw new Error("Invalid date");
  } catch {
    throw new BadRequestException("Invalid BS accounting date");
  }
  const resolved = dateLabel(converted);
  if (ad && ad !== resolved) throw new BadRequestException("AD and BS accounting dates disagree");
  return resolved;
}

export async function resolveReportingPeriod(
  db: Prisma.TransactionClient,
  companyId: string,
  query: Omit<ReportingPeriodQuery, "from" | "to"> & { from?: string | Date; to?: string | Date },
  now = new Date()
) {
  const company = await db.company.findUnique({
    where: { id: companyId },
    select: { name: true, baseCurrency: true, timezone: true, fiscalYearStartMonth: true }
  });
  if (!company) throw new NotFoundException("Company not found");
  const today = localDateLabel(now, company.timezone);
  const fromInput = parseAccountingDate(query.from instanceof Date ? dateLabel(query.from) : query.from, query.fromBs);
  const toInput = parseAccountingDate(query.to instanceof Date ? dateLabel(query.to) : query.to, query.toBs);
  let from = fromInput;
  let to = toInput;
  let fiscalSessionId: string | null = null;

  if (query.fiscalSessionId) {
    const session = await db.fiscalSession.findFirst({
      where: { id: query.fiscalSessionId, companyId },
      select: { id: true, startDate: true, endDate: true }
    });
    if (!session) throw new NotFoundException("Fiscal session not found");
    const first = dateLabel(session.startDate);
    const last = dateLabel(session.endDate);
    from ??= first;
    to ??= last;
    if (from < first || to > last) throw new BadRequestException("Dates fall outside the fiscal session");
    fiscalSessionId = session.id;
  } else if (!from && !to) {
    const day = parseDateLabel(today);
    const session = await db.fiscalSession.findFirst({
      where: { companyId, startDate: { lte: day }, endDate: { gte: day } },
      select: { id: true, startDate: true, endDate: true },
      orderBy: [{ startDate: "desc" }, { id: "asc" }]
    });
    if (session) {
      from = dateLabel(session.startDate);
      to = dateLabel(session.endDate);
      fiscalSessionId = session.id;
    } else {
      const range = bsFiscalYearRange(adToBsDate(day), company.fiscalYearStartMonth);
      from = dateLabel(range.from);
      to = dateLabel(range.to);
    }
  }
  if (from && to && from > to) throw new BadRequestException("Report start date must be on or before the end date");

  const dayStart = (label: string) =>
    companyDateExclusiveCutoff(new Date(parseDateLabel(label).getTime() - 86_400_000), company.timezone);
  const start = from ? dayStart(from) : undefined;
  const end = to ? companyDateExclusiveCutoff(parseDateLabel(to), company.timezone) : undefined;
  return {
    companyId, companyName: company.name, currency: company.baseCurrency, timezone: company.timezone,
    fiscalSessionId, from: from ?? null, to: to ?? null, start, end
  };
}

export type ReportingPeriod = Awaited<ReturnType<typeof resolveReportingPeriod>>;

export function reportingMetadata({ start, end, ...metadata }: ReportingPeriod) {
  return metadata;
}

type DatePredicate = {
  voucherDate?: Date | Prisma.DateTimeFilter;
  date?: Date | Prisma.DateTimeFilter;
  NOT?: DatePredicate;
  OR?: DatePredicate[];
};

export function reportDateWhere(field: "voucherDate" | "date", period: ReportingPeriod, opening = false): DatePredicate {
  const { from, to, start, end } = period;
  const midnightFrom = from ? parseDateLabel(from) : undefined;
  const midnightAfterTo = to ? new Date(parseDateLabel(to).getTime() + 86_400_000) : undefined;
  const on = (filter: Date | Prisma.DateTimeFilter): DatePredicate => ({ [field]: filter });
  if (opening) {
    if (!start) throw new Error("Opening balance requires a period start");
    return {
      ...on({ lt: start }),
      ...(midnightFrom && midnightFrom < start ? { NOT: on(midnightFrom) } : {})
    };
  }
  const range = {
    ...on({ gte: start, lt: end }),
    ...(midnightAfterTo && end && midnightAfterTo < end ? { NOT: on(midnightAfterTo) } : {})
  };
  return midnightFrom && start && midnightFrom < start ? { OR: [range, on(midnightFrom)] } : range;
}

export function accountingDateWhere(period: ReportingPeriod, opening = false): Prisma.VoucherWhereInput {
  return reportDateWhere("voucherDate", period, opening);
}
