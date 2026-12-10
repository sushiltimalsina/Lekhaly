import { CreateInvoiceDraftSchema, SaveInvoiceDraftSchema } from "./invoices/dto/invoice.schemas";
import { SaveVoucherDraftSchema, CreateVoucherDraftSchema } from "./vouchers/dto/voucher.schemas";
import { CreateSalesOrderSchema, SaveSalesOrderSchema } from "./sales-orders/dto/sales-order.schemas";
import { CreatePurchaseOrderSchema, SavePurchaseOrderSchema } from "./purchase-orders/dto/purchase-order.schemas";
import { CreateQuotationSchema, SaveQuotationDraftSchema } from "./quotations/dto/quotation.schemas";

const date = "2026-12-10T00:00:00.000Z";

describe("transaction document draft schemas", () => {
  it("accepts date-only drafts across the supported document families", () => {
    expect(SaveInvoiceDraftSchema.safeParse({ type: "sales", date }).success).toBe(true);
    for (const voucherType of [
      "sales_invoice", "sales_return", "purchase", "purchase_return",
      "receipt", "payment", "journal", "contra"
    ]) {
      expect(SaveVoucherDraftSchema.safeParse({ voucherType, voucherDate: date }).success).toBe(true);
    }
    expect(SaveSalesOrderSchema.safeParse({ orderDate: date }).success).toBe(true);
    expect(SavePurchaseOrderSchema.safeParse({ orderDate: date }).success).toBe(true);
    expect(SaveQuotationDraftSchema.safeParse({ quotationDate: date }).success).toBe(true);
  });

  it("keeps complete-form validation strict for previews and opening/posting", () => {
    expect(CreateInvoiceDraftSchema.safeParse({ type: "sales", date }).success).toBe(false);
    expect(CreateVoucherDraftSchema.safeParse({ voucherType: "receipt", voucherDate: date }).success).toBe(false);
    expect(CreateSalesOrderSchema.safeParse({ orderDate: date }).success).toBe(false);
    expect(CreatePurchaseOrderSchema.safeParse({ orderDate: date }).success).toBe(false);
    expect(CreateQuotationSchema.safeParse({ quotationDate: date }).success).toBe(false);
  });

  it("allows party-linked payment and receipt lines to resolve their control account on the API", () => {
    const partyId = "11111111-1111-4111-8111-111111111111";
    for (const voucherType of ["payment", "receipt"]) {
      expect(CreateVoucherDraftSchema.safeParse({
        voucherType,
        voucherDate: date,
        lines: [{ partyId, debit: 100 }]
      }).success).toBe(true);
    }
    expect(CreateVoucherDraftSchema.safeParse({
      voucherType: "payment",
      voucherDate: date,
      lines: [{ debit: 100 }]
    }).success).toBe(false);
  });

  it("preserves partial line entry without manufacturing line data", () => {
    const invoice = SaveInvoiceDraftSchema.parse({
      type: "sales",
      date,
      items: [{ description: "partially entered" }]
    });
    expect(invoice.items).toEqual([{ description: "partially entered" }]);
    expect(SaveInvoiceDraftSchema.safeParse({
      type: "sales",
      date,
      partyId: "",
      items: [{ qty: "" }]
    }).success).toBe(true);
    const voucher = SaveVoucherDraftSchema.parse({
      voucherType: "journal",
      voucherDate: date,
      lines: [{ description: "partial line" }]
    });
    expect(voucher.lines).toEqual([{ description: "partial line" }]);
  });
});
