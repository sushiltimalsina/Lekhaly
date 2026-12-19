import { assertReportExportRowLimit, encodeLargeReport } from "./report-table-export";

describe("Large report exports", () => {
  it("renders more than 3,000 rows as a multipage PDF", async () => {
    const rows = Array.from({ length: 3_101 }, (_, index) => [`Voucher ${index + 1}`, "posted", 123]);
    const file = await encodeLargeReport("pdf", "Day Book", rows);
    const pdf = Buffer.from(file.contentBase64, "base64").toString("latin1");
    expect(pdf.startsWith("%PDF-")).toBe(true);
    expect(pdf.match(/\/Type \/Page\b/g)?.length).toBeGreaterThan(30);
  }, 30_000);

  it("rejects oversized exports instead of returning only part of the dataset", () => {
    expect(() => assertReportExportRowLimit(20_000)).not.toThrow();
    expect(() => assertReportExportRowLimit(20_001)).toThrow("exceeds 20,000 rows");
  });
});
