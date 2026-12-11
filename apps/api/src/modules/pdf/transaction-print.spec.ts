import { Prisma } from "@prisma/client";
import { renderTransactionPrint } from "./transaction-print";

describe("transaction print field coverage", () => {
  it("renders compliance identifiers, addresses, dates, HS codes and transaction totals safely", () => {
    const html = renderTransactionPrint({
      title: "Sales Invoice", number: "INV-1", status: "posted", currency: "NPR",
      date: new Date("2026-12-07T00:00:00.000Z"), dateBs: "2083-08-21",
      dueDate: new Date("2026-12-17T00:00:00.000Z"), dueDateBs: "2083-09-01",
      sellerLabel: "Seller", buyerLabel: "Customer",
      seller: { name: "Company <One>", address: "Kathmandu & Lalitpur", panNumber: "123456789", vatNumber: "VAT-1" },
      buyer: { name: "Customer", address: "Pokhara", panNumber: "987654321", vatNumber: null },
      lines: [{ description: "Imported tea", unit: "kg", hsCode: "0902.10", productType: "Black tea", size: "100 g", model: "Classic", brand: "Example", qty: new Prisma.Decimal(2), rate: new Prisma.Decimal(100), amount: new Prisma.Decimal(200), vat: new Prisma.Decimal(26) }],
      adjustments: [], total: new Prisma.Decimal(226), vat: new Prisma.Decimal(26), authorization: true
    });

    for (const value of ["Seller", "Customer", "Kathmandu &amp; Lalitpur", "PAN", "123456789", "VAT-1", "0902.10", "Black tea · 100 g · Classic · Example", "2083-08-21", "2083-09-01", "226.00"]) {
      expect(html).toContain(value);
    }
    expect(html).not.toContain("Company <One>");
  });
});
