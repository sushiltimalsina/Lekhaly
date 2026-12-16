import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ForecastQuery } from "./dto/operations-report.schemas";
import { localDateLabel } from "./reporting-period";

export function forecastWindow(query: ForecastQuery, timezone: string, now = new Date()) {
  const current = localDateLabel(now, timezone).slice(0, 7);
  const shift = (month: string, offset: number) => {
    const date = new Date(`${month}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + offset);
    return date;
  };
  const monthLabel = (date: Date) => date.toISOString().slice(0, 7);
  const last = query.throughMonth ?? monthLabel(shift(current, -1));
  if (last >= current) throw new BadRequestException("Forecast history must end in a completed calendar month");
  const history = Array.from({ length: query.historyMonths }, (_, index) => {
    const offset = index + 1 - query.historyMonths;
    const start = shift(last, offset);
    const end = shift(last, offset + 1);
    end.setUTCDate(0);
    return { month: monthLabel(start), from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
  });
  const projected = Array.from({ length: query.forecastMonths }, (_, index) => monthLabel(shift(last, index + 1)));
  return { history, projected, from: history[0].from, to: history[history.length - 1].to };
}

export function trailingMean(observed: (Prisma.Decimal | null)[]) {
  if (!observed.length || observed.some((amount) => amount === null)) return null;
  return observed.reduce<Prisma.Decimal>((total, amount) => total.add(amount ?? 0), new Prisma.Decimal(0))
    .div(observed.length).toDecimalPlaces(2);
}
