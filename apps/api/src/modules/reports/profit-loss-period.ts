import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { companyDateExclusiveCutoff } from "../../common/date/company-date-boundary";
import { adToBsDate, bsFiscalYearRange, resolveAdDate } from "../../common/date/nepali-date";

export type ProfitLossFilters = {
  from?: Date;
  fromBs?: string;
  to?: Date;
  toBs?: string;
  fiscalPeriod?: "current" | "previous";
};

type Range = { from?: Date; to?: Date };
type FiscalSession = { startDate: Date; endDate: Date };

const dayMs = 86_400_000;
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const isDateOnly = (date: Date) => date.getTime() % dayMs === 0;

function toBsDate(date: Date) {
  return adToBsDate(new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function reportingDate(ad?: Date, bs?: string) {
  if (!bs) return ad;
  try {
    const converted = resolveAdDate(undefined, bs).date;
    if (toBsDate(converted) === bs && (!ad || dateKey(ad) === dateKey(converted))) return ad ?? converted;
  } catch {
    // Calendar conversion may reject out-of-range Bikram Sambat dates.
  }
  throw new BadRequestException("Enter a valid BS date that matches the AD date if both are supplied");
}

function fiscalRange(session: FiscalSession): Range {
  return {
    from: new Date(dateKey(session.startDate)),
    to: new Date(dateKey(session.endDate))
  };
}

function previousYear(date: Date): Date {
  const previous = new Date(date);
  const month = previous.getUTCMonth();
  previous.setUTCFullYear(previous.getUTCFullYear() - 1);
  if (previous.getUTCMonth() !== month) previous.setUTCDate(0);
  return previous;
}

export async function resolveProfitLossPeriod(
  db: Prisma.TransactionClient,
  company: { id: string; timezone?: string; fiscalYearStartMonth?: number; activeFiscalSessionId?: string | null },
  filters: ProfitLossFilters
) {
  const timezone = company.timezone || "Asia/Kathmandu";
  const fiscalStartMonth = company.fiscalYearStartMonth || 4;
  const hasDates = filters.from || filters.to || filters.fromBs || filters.toBs;
  if (filters.fiscalPeriod && hasDates) {
    throw new BadRequestException("Choose a fiscal year or a custom date range");
  }

  let range: Range;
  let comparison: Range | undefined;
  if (hasDates) {
    const from = reportingDate(filters.from, filters.fromBs);
    const to = reportingDate(filters.to, filters.toBs);
    range = { from, to };
    if (from && to) {
      const session = await db.fiscalSession.findFirst({
        where: {
          companyId: company.id,
          startDate: { gte: new Date(dateKey(from)), lt: new Date(Date.parse(dateKey(from)) + dayMs) },
          endDate: { gte: new Date(dateKey(to)), lt: new Date(Date.parse(dateKey(to)) + dayMs) }
        },
        select: { startDate: true, endDate: true }
      });
      if (session) comparison = await precedingFiscalRange(db, company.id, session);
      comparison ??= { from: previousYear(from), to: previousYear(to) };
    }
  } else {
    const session = company.activeFiscalSessionId ? await db.fiscalSession.findFirst({
      where: { id: company.activeFiscalSessionId, companyId: company.id },
      select: { startDate: true, endDate: true }
    }) : null;
    const [year, month, day] = new Intl.DateTimeFormat("sv-SE", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit"
    }).format(new Date()).split("-").map(Number);
    const currentBs = toBsDate(new Date(Date.UTC(year, month - 1, day)));
    const fiscalRangeAtOffset = (offset: number) =>
      bsFiscalYearRange(`${Number(currentBs.slice(0, 4)) - offset}${currentBs.slice(4)}`, fiscalStartMonth);

    const current = session ? fiscalRange(session) : fiscalRangeAtOffset(0);
    const previous = session
      ? await precedingFiscalRange(db, company.id, session)
      : fiscalRangeAtOffset(1);
    if (filters.fiscalPeriod === "previous") {
      if (!previous) throw new BadRequestException("The previous fiscal year is not configured");
      range = previous;
      comparison = session && previous.from && previous.to
        ? await precedingFiscalRange(db, company.id, { startDate: previous.from, endDate: previous.to })
        : fiscalRangeAtOffset(2);
    } else {
      range = current;
      comparison = previous;
    }
  }

  const voucherDate: Prisma.DateTimeFilter = {};
  if (range.from) {
    voucherDate.gte = isDateOnly(range.from)
      ? companyDateExclusiveCutoff(new Date(range.from.getTime() - dayMs), timezone)
      : range.from;
  }
  if (range.to) {
    if (isDateOnly(range.to)) voucherDate.lt = companyDateExclusiveCutoff(range.to, timezone);
    else voucherDate.lte = range.to;
  }
  if (voucherDate.gte && (voucherDate.lt && voucherDate.gte >= voucherDate.lt ||
      voucherDate.lte && voucherDate.gte > voucherDate.lte)) {
    throw new BadRequestException("The start date must be on or before the end date");
  }

  return { range, comparison, voucherDate };
}

async function precedingFiscalRange(db: Prisma.TransactionClient, companyId: string, session: FiscalSession) {
  const prior = await db.fiscalSession.findFirst({
    where: { companyId, endDate: { lt: session.startDate } },
    orderBy: { endDate: "desc" },
    select: { startDate: true, endDate: true }
  });
  if (prior) return fiscalRange(prior);

  const start = new Date(dateKey(session.startDate));
  const [year, month, day] = toBsDate(start).split("-").map(Number);
  for (let previousDay = day; previousDay > 0; previousDay -= 1) {
    const candidate = `${year - 1}-${String(month).padStart(2, "0")}-${String(previousDay).padStart(2, "0")}`;
    try {
      const from = resolveAdDate(undefined, candidate).date;
      if (toBsDate(from) === candidate) return { from, to: new Date(start.getTime() - dayMs) };
    } catch {
      continue;
    }
  }
  return undefined;
}
