import { parseAccountingDate, accountingDateLabel, accountingDateWhere, resolveReportingPeriod } from "./reporting-period";
import type { Prisma } from "@prisma/client";

const company = { name: "Reporting", baseCurrency: "NPR", timezone: "Asia/Kathmandu", fiscalYearStartMonth: 4 };
const dbFor = (timezone: string) => ({
  company: { findUnique: jest.fn().mockResolvedValue({ ...company, timezone }) },
  fiscalSession: { findFirst: jest.fn().mockResolvedValue(null) }
});

describe("Reporting calendar", () => {
  it("converts matching BS dates and rejects conflicting or impossible BS dates", () => {
    expect(parseAccountingDate("2025-04-14", "2082-01-01")).toBe("2025-04-14");
    expect(() => parseAccountingDate("2025-04-15", "2082-01-01")).toThrow("disagree");
    expect(() => parseAccountingDate(undefined, "2082-01-32")).toThrow("Invalid BS");
  });

  it("uses company-local day boundaries and retains a date-only UTC marker", async () => {
    const db = dbFor("Asia/Kathmandu");
    const period = await resolveReportingPeriod(db as unknown as Prisma.TransactionClient, "a", { from: "2026-06-01", to: "2026-06-30" });
    expect(period.start?.toISOString()).toBe("2026-05-31T18:15:00.000Z");
    expect(period.end?.toISOString()).toBe("2026-06-30T18:15:00.000Z");
    expect(accountingDateLabel(new Date("2026-06-30T18:15:00.000Z"), period.timezone)).toBe("2026-07-01");
  });

  it("preserves date-only UTC markers when local dates are behind UTC", async () => {
    const db = dbFor("America/New_York");
    const period = await resolveReportingPeriod(db as unknown as Prisma.TransactionClient, "a", { from: "2026-06-01", to: "2026-06-30" });
    expect(period.start?.toISOString()).toBe("2026-06-01T04:00:00.000Z");
    expect(period.end?.toISOString()).toBe("2026-07-01T04:00:00.000Z");
    expect(accountingDateLabel(new Date("2026-06-01T00:00:00.000Z"), period.timezone)).toBe("2026-06-01");
    expect(accountingDateWhere(period)).toEqual({ OR: [
      { voucherDate: { gte: period.start, lt: period.end }, NOT: { voucherDate: new Date("2026-07-01") } },
      { voucherDate: new Date("2026-06-01") }
    ] });
    expect(accountingDateWhere(period, true)).toEqual({
      voucherDate: { lt: period.start }, NOT: { voucherDate: new Date("2026-06-01") }
    });
  });

  it("selects a company fiscal session when a fiscal ID is supplied", async () => {
    const db = dbFor("Asia/Kathmandu");
    db.fiscalSession.findFirst.mockResolvedValue({ id: "fiscal", startDate: new Date("2026-07-17"), endDate: new Date("2027-07-16") });
    const period = await resolveReportingPeriod(db as unknown as Prisma.TransactionClient, "a", { fiscalSessionId: "fiscal", to: "2026-11-01" });
    expect(db.fiscalSession.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { companyId: "a", id: "fiscal" } }));
    expect(period).toMatchObject({ from: "2026-07-17", to: "2026-11-01", fiscalSessionId: "fiscal" });
  });
});
