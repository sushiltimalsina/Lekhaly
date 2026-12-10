import { InvoicesService } from "./invoices.service";

describe("InvoicesService bill sundry display names", () => {
  it("uses the current bill sundry name when loading an invoice", async () => {
    const invoice = {
      id: "invoice-1",
      items: [],
      sundries: [{
        id: "invoice-sundry-1",
        name: "Old saved name",
        billSundry: { name: "Current bill summary" }
      }]
    };
    const prisma = {
      invoice: { findFirst: jest.fn().mockResolvedValue(invoice) }
    };
    const service = new InvoicesService(prisma as any, {} as any);

    const result = await service.getById({ companyId: "company-1" } as any, "invoice-1");

    expect(result.sundries[0].name).toBe("Current bill summary");
    expect(prisma.invoice.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({
        sundries: { include: { billSundry: { select: { name: true } } } }
      })
    }));
  });
});
