import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import { identitySnapshot, itemSnapshot } from "../../common/transactions/document-snapshot";
import { renderTransactionPrint } from "./transaction-print";

function textProperty(snapshot: Prisma.JsonValue | undefined, key: string) {
  if (snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)) {
    const value = snapshot[key];
    if (typeof value === "string") return value;
  }
  return null;
}

function printedIdentity(snapshot: Prisma.JsonValue | undefined, current: Parameters<typeof identitySnapshot>[0]) {
  return snapshot ? {
    name: textProperty(snapshot, "name") ?? current.name,
    address: textProperty(snapshot, "address"),
    panNumber: textProperty(snapshot, "panNumber"),
    vatNumber: textProperty(snapshot, "vatNumber")
  } : identitySnapshot(current);
}

@Injectable()
export class PdfService {
  constructor(private prisma: PrismaService) {}

  async createJob(user: AuthUser, type: string, payload: Record<string, unknown>) {
    return this.prisma.pdfJob.create({
      data: {
        companyId: user.companyId,
        type,
        payload: JSON.parse(JSON.stringify(payload))
      }
    });
  }

  async printInvoice(user: AuthUser, id: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, companyId: user.companyId },
      include: {
        company: true, party: true, paymentMethod: true, sundries: true,
        items: { include: { item: true }, orderBy: { createdAt: "asc" } },
        voucher: { select: { postedAt: true } },
        originalInvoice: { select: { invoiceNo: true, date: true } }
      }
    });
    if (!invoice) throw new NotFoundException("Invoice not found");
    if (!invoice.party || invoice.total === null || invoice.vatAmount === null) {
      throw new NotFoundException("Invoice not found");
    }
    const seller = printedIdentity(invoice.issuerSnapshot, invoice.company);
    const isReturn = invoice.type === "sales_return";
    return { html: renderTransactionPrint({
      title: isReturn ? "Credit Note" : seller.vatNumber ? "Tax Invoice" : "Sales Invoice",
      sellerLabel: "Seller",
      buyerLabel: "Customer",
      number: invoice.invoiceNo,
      status: invoice.status,
      currency: invoice.documentCurrency ?? invoice.company.baseCurrency,
      issueDate: invoice.voucher?.postedAt,
      date: invoice.date,
      dateBs: invoice.dateBs,
      dueDate: invoice.dueDate,
      dueDateBs: invoice.dueDateBs,
      invoiceReference: invoice.originalInvoice?.invoiceNo ?? (isReturn ? invoice.referenceNo : null),
      invoiceDate: invoice.originalInvoice?.date,
      reason: invoice.returnReason,
      payment: invoice.paymentMethod?.name,
      seller,
      buyer: printedIdentity(invoice.partySnapshot, invoice.party),
      lines: invoice.items.map((line) => {
        const snapshot = line.itemSnapshot ?? (line.item && itemSnapshot(line.item));
        return {
          description: line.description ?? textProperty(snapshot, "name") ?? "Item",
          unit: textProperty(snapshot, "unit"),
          hsCode: textProperty(snapshot, "hsCode"),
          productType: textProperty(snapshot, "productType"),
          size: textProperty(snapshot, "size"),
          model: textProperty(snapshot, "model"),
          brand: textProperty(snapshot, "brand"),
          qty: line.qty, rate: line.rate, amount: line.amount, vat: line.taxAmount
        };
      }),
      adjustments: invoice.sundries.map((line) => ({ name: line.name, amount: line.type === "less" ? line.amount.neg() : line.amount })),
      total: invoice.total,
      vat: invoice.vatAmount,
      authorization: invoice.status === "posted"
    }) };
  }

  async printPurchase(user: AuthUser, id: string) {
    const voucher = await this.prisma.voucher.findFirst({
      where: { id, companyId: user.companyId, voucherType: { in: ["purchase", "purchase_return"] } },
      include: {
        company: true, party: true,
        lines: { include: { item: true }, orderBy: { lineNo: "asc" } },
        originalPurchase: { select: {
          vendorInvoiceNo: true, vendorInvoiceDate: true, voucherNumber: true, voucherDate: true,
          customsDeclarationNo: true, customsDeclarationDate: true
        } }
      }
    });
    if (!voucher?.party) throw new NotFoundException("Purchase document not found");
    const isReturn = voucher.voucherType === "purchase_return";
    const partyLines = voucher.lines.filter((line) => line.partyId === voucher.partyId && !line.itemId);
    const total = partyLines.reduce((sum, line) => sum.add(isReturn ? line.debit : line.credit), new Prisma.Decimal(0));
    const printedLines = voucher.lines.filter((line) => line.itemId).map((line) => {
      const snapshot = line.itemSnapshot ?? (line.item && itemSnapshot(line.item));
      const amount = isReturn ? line.credit : line.debit;
      return {
        description: line.description ?? textProperty(snapshot, "name") ?? "Item",
        unit: textProperty(snapshot, "unit"), hsCode: textProperty(snapshot, "hsCode"),
        productType: textProperty(snapshot, "productType"), size: textProperty(snapshot, "size"),
        model: textProperty(snapshot, "model"), brand: textProperty(snapshot, "brand"),
        qty: line.qty, rate: line.qty.gt(0) ? amount.div(line.qty) : new Prisma.Decimal(0),
        amount, vat: line.taxAmount
      };
    });
    const adjustments = voucher.lines.filter((line) => !line.itemId && !line.partyId && !line.taxCodeId)
      .map((line) => ({ name: line.description || "Adjustment", amount: isReturn ? line.credit.sub(line.debit) : line.debit.sub(line.credit) }));
    const vat = printedLines.reduce((sum, line) => sum.add(line.vat), new Prisma.Decimal(0));
    return { html: renderTransactionPrint({
      title: isReturn ? "Purchase Return / Debit Note" : "Internal Purchase Voucher",
      sellerLabel: isReturn ? "Supplier (Credit Note Issuer)" : "Supplier",
      buyerLabel: isReturn ? "Purchaser" : "Purchaser",
      number: voucher.voucherNumber,
      status: voucher.status,
      currency: voucher.documentCurrency ?? voucher.company.baseCurrency,
      issueDate: voucher.postedAt,
      date: voucher.voucherDate,
      dateBs: voucher.voucherDateBs,
      dueDate: voucher.dueDate,
      dueDateBs: voucher.dueDateBs,
      invoiceReference: voucher.vendorInvoiceNo ?? voucher.originalPurchase?.voucherNumber ?? voucher.referenceNo,
      invoiceDate: voucher.vendorInvoiceDate ?? voucher.originalPurchase?.voucherDate,
      supplierNoteNo: voucher.supplierCreditNoteNo,
      supplierNoteDate: voucher.supplierCreditNoteDate,
      customsDeclarationNo: voucher.customsDeclarationNo ?? voucher.originalPurchase?.customsDeclarationNo,
      customsDeclarationDate: voucher.customsDeclarationDate ?? voucher.originalPurchase?.customsDeclarationDate,
      reason: voucher.returnReason,
      payment: voucher.paymentMethod,
      seller: printedIdentity(voucher.partySnapshot, voucher.party),
      buyer: printedIdentity(voucher.issuerSnapshot, voucher.company),
      lines: printedLines,
      adjustments,
      total,
      vat,
      authorization: isReturn && voucher.status === "posted"
    }) };
  }

  async getJob(user: AuthUser, id: string) {
    const job = await this.prisma.pdfJob.findFirst({
      where: { id, companyId: user.companyId }
    });
    if (!job) throw new NotFoundException("PDF job not found");
    return job;
  }

  async getJobDownloadUrl(user: AuthUser, id: string) {
    const job = await this.getJob(user, id);
    if (!job.resultKey) throw new NotFoundException("PDF not ready");
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const url = `https://files.local/${job.resultKey}?expires=${encodeURIComponent(
      expiresAt.toISOString()
    )}`;
    return { jobId: job.id, url, expiresAt };
  }
}
