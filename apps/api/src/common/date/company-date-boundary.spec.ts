import { companyDateExclusiveCutoff } from "./company-date-boundary";

describe("companyDateExclusiveCutoff", () => {
  it("uses the next midnight in the company's accounting timezone", () => {
    expect(companyDateExclusiveCutoff(new Date("2026-06-10T00:00:00.000Z"), "Asia/Kathmandu").toISOString())
      .toBe("2026-06-10T18:15:00.000Z");
    expect(companyDateExclusiveCutoff(new Date("2026-06-10T00:00:00.000Z"), "UTC").toISOString())
      .toBe("2026-06-11T00:00:00.000Z");
  });

  it("preserves a date-only accounting date when UTC midnight is the previous local day", () => {
    expect(companyDateExclusiveCutoff(new Date("2026-06-10T00:00:00.000Z"), "America/Los_Angeles").toISOString())
      .toBe("2026-06-11T07:00:00.000Z");
  });
});
