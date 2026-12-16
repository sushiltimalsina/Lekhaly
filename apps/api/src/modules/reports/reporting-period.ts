import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { companyDateExclusiveCutoff } from "../../common/date/company-date-boundary";
import { adToBsDate, bsFiscalYearRange, bsToAdDate } from "../../common/date/nepali-date";

export { postedVoucherWhere } from "../../common/transactions/reporting-history";

export const dateLabel = (date: Date) => date.toISOString().slice(0, 10);

export function localDateLabel(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const part = (type: string) => parts.find((value) => value.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function accountingDateLabel(date: Date, timezone: string) {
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
  query: {
    from?: string | Date;
    to?: string | Date;
    fromBs?: string;
    toBs?: string;
    fiscalSessionId?: string;
  },
  now = new Date()
) {
  const company = await db.company.findUnique({
    where: { id: companyId },
    select: { name: true, baseCurrency: true, timezone: true, fiscalYearStartMonth: true }
  });
  if (!company) throw new NotFoundException("Company not found");
  const normalizeDate = (value: string | Date | undefined) =>
    value instanceof Date ? value.toISOString().slice(0, 10) : value;
  const today = localDateLabel(now, company.timezone);
  const fromInput = parseAccountingDate(normalizeDate(query.from), query.fromBs);
  const toInput = parseAccountingDate(normalizeDate(query.to), query.toBs);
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
    const day = new Date(`${today}T00:00:00.000Z`);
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
    companyDateExclusiveCutoff(
      new Date(new Date(`${label}T00:00:00.000Z`).getTime() - 86_400_000),
      company.timezone
    );
  const start = from ? dayStart(from) : undefined;
  const end = to ? companyDateExclusiveCutoff(new Date(`${to}T00:00:00.000Z`), company.timezone) : undefined;
  return {
    companyId,
    companyName: company.name,
    currency: company.baseCurrency,
    timezone: company.timezone,
    fiscalSessionId,
    from: from ?? null,
    to: to ?? null,
    start,
    end
  };
}

export type ReportingPeriod = Awaited<ReturnType<typeof resolveReportingPeriod>>;

export function reportingMetadata({ start, end, ...metadata }: ReportingPeriod) {
  return metadata;
}

export function accountingDateWhere(period: ReportingPeriod, opening = false): Prisma.VoucherWhereInput {
  if (opening) {
    if (!period.start) throw new Error("Opening balance requires a period start");
    return { voucherDate: { lt: period.start } };
  }
  return { voucherDate: { gte: period.start, lt: period.end } };
}
