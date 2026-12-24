import { BadRequestException, Injectable, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { ForecastQuery, SalesReport, SalesReportQuery, TransactionRegister, VoucherRegisterExportQuery } from "./dto/operations-report.schemas";
import { encodeLargeReport, type ReportExportFormat } from "./report-table-export";
import { transactionRegisterSearch } from "./voucher-report-search";
import { forecastWindow, trailingMean } from "./reporting-forecast";
import {
  accountingDateLabel, accountingDateWhere, postedVoucherWhere, reportingMetadata, resolveReportingPeriod
} from "./reporting-period";

const zero = new Prisma.Decimal(0);
const invoiceSelect = {
  id: true, companyId: true, invoiceNo: true, originalInvoiceId: true, subtotal: true, vatAmount: true, total: true,
  documentCurrency: true, returnStockMode: true,
  originalInvoice: { select: { companyId: true, invoiceNo: true, subtotal: true, vatAmount: true, total: true, sundries: { select: { amount: true } } } },
  sundries: { select: {
    type: true, amount: true, account: { select: { companyId: true, isContra: true, type: true } }
  } },
  items: { select: {
    id: true, itemId: true, description: true, amount: true, qty: true, taxAmount: true,
    item: { select: {
      companyId: true, name: true, type: true, trackInventory: true,
      group: { select: { id: true, companyId: true, name: true } }
    } }
  } }
} satisfies Prisma.InvoiceSelect;

type Totals = ReturnType<typeof emptyTotals>;
function emptyTotals() {
  return {
    grossSales: zero, returns: zero, discounts: zero, otherDeductions: zero, additions: zero,
    netSales: zero, tax: zero, billed: zero, postedRevenue: zero, postedCostOfSales: zero, missingCostDocuments: 0
  };
}

function addAmounts(total: Totals, current: Totals) {
  return {
    grossSales: total.grossSales.add(current.grossSales), returns: total.returns.add(current.returns),
    discounts: total.discounts.add(current.discounts), otherDeductions: total.otherDeductions.add(current.otherDeductions),
    additions: total.additions.add(current.additions), netSales: total.netSales.add(current.netSales),
    tax: total.tax.add(current.tax), billed: total.billed.add(current.billed),
    postedRevenue: total.postedRevenue.add(current.postedRevenue),
    postedCostOfSales: total.postedCostOfSales.add(current.postedCostOfSales),
    missingCostDocuments: total.missingCostDocuments + current.missingCostDocuments
  };
}

function withProfit(amount: Totals) {
  return {
    ...amount,
    grossProfit: amount.missingCostDocuments ? null : amount.postedRevenue.sub(amount.postedCostOfSales)
  };
}

@Injectable()
export class SalesReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async forecast(companyId: string, query: ForecastQuery) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId }, select: { timezone: true, baseCurrency: true }
    });
    if (!company) throw new NotFoundException("Company not found");
    const window = forecastWindow(query, company.timezone);
    const { from, to } = window;
    const history = await this.run(companyId, "monthly", { from, to, page: 1, pageSize: 200 });
    const netSalesByMonth = new Map(history.rows.flatMap((row) =>
      "netSales" in row && "id" in row && row.id && row.currency === company.baseCurrency ? [[row.id, row.netSales] as const] : []));
    const actuals = window.history.map(({ month }) => ({ month, kind: "actual", netSales: netSalesByMonth.get(month) ?? null }));
    const reason = history.incompleteDocuments ? "The selected history contains incomplete posted documents"
      : history.pagination.total > history.rows.length ? "The selected history could not be read in full"
        : actuals.some((row) => row.netSales === null) ? "Every history month needs recorded base-currency sales activity" : null;
    const monthlyMean = reason ? null : trailingMean(actuals.map((row) => row.netSales));
    return {
      metadata: history.metadata, method: "trailing-monthly-mean", available: monthlyMean !== null, reason, actuals,
      forecast: monthlyMean === null ? [] : window.projected.map((month) => ({
        month, kind: "forecast", netSales: monthlyMean
      }))
    };
  }

  async run(companyId: string, report: SalesReport, query: SalesReportQuery, allRows = false) {
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      if (query.partyId && !await db.party.findFirst({
        where: { companyId, id: query.partyId }, select: { id: true }
      })) throw new NotFoundException("Party not found");

      const types: ("sales_invoice" | "sales_return")[] = report === "register" ? ["sales_invoice"]
        : report === "returns" ? ["sales_return"] : ["sales_invoice", "sales_return"];
      if (query.minAmount !== undefined && query.maxAmount !== undefined && query.minAmount > query.maxAmount) {
        throw new BadRequestException("Minimum amount must not exceed maximum amount");
      }
      const document: Prisma.VoucherWhereInput = {
        companyId, voucherType: { in: types }, partyId: query.partyId, invoice: { companyId }
      };
      const where: Prisma.VoucherWhereInput = { AND: [
        postedVoucherWhere(companyId), accountingDateWhere(period), transactionRegisterSearch(companyId, query.q),
        { OR: [document, { voucherType: "reversal", reversalOfVoucher: document }] }
      ] };
      const eventCount = await db.voucher.count({ where });
      if (eventCount > 10_000) throw new UnprocessableEntityException("Sales report exceeds 10,000 vouchers. Select a shorter period.");
      const events = await db.voucher.findMany({
        where, orderBy: [{ voucherDate: "asc" }, { id: "asc" }],
        select: {
          id: true, voucherDate: true, voucherNumber: true, voucherType: true, status: true,
          reversalOfVoucherId: true, invoice: { select: invoiceSelect },
          party: { select: { id: true, companyId: true, name: true } },
          reversalOfVoucher: {
            select: { voucherType: true, invoice: { select: invoiceSelect },
              party: { select: { id: true, companyId: true, name: true } } }
          },
          lines: {
            where: { companyId, account: { companyId }, OR: [
              { account: { type: "income" } }, { description: "Cost of goods sold", account: { type: "expense" } }
            ] },
            select: { debit: true, credit: true, account: { select: { type: true } } }
          }
        }
      });
      const documents = [];
      const grouped = new Map<string, { id: string | null; name: string; currency: string; totals: Totals }>();
      const products = new Map<string, { id: string | null; name: string; currency: string;
        soldQuantity: Prisma.Decimal; returnedQuantity: Prisma.Decimal; grossSales: Prisma.Decimal; returns: Prisma.Decimal; tax: Prisma.Decimal }>();
      const totals = new Map<string, Totals>();
      let incompleteDocuments = 0;
      for (const event of events) {
        const source = event.reversalOfVoucher ?? event;
        const invoice = source.invoice;
        if (!invoice || invoice.companyId !== companyId || invoice.total == null || invoice.vatAmount == null || invoice.subtotal == null) {
          incompleteDocuments++;
          continue;
        }
        const returned = source.voucherType === "sales_return";
        const sign = event.voucherType === "reversal" ? -1 : 1;
        const direction = returned ? -sign : sign;
        const currency = invoice.documentCurrency ?? period.currency;
        const day = accountingDateLabel(event.voucherDate, period.timezone);
        const party = source.party?.companyId === companyId ? { id: source.party.id, name: source.party.name } : null;
        const amount = emptyTotals();
        if (returned) amount.returns = invoice.subtotal.mul(sign);
        else amount.grossSales = invoice.subtotal.mul(sign);
        for (const sundry of invoice.sundries) {
          if (sundry.type === "add") amount.additions = amount.additions.add(sundry.amount.mul(direction));
          else if (sundry.type === "less") {
            const isDiscount = sundry.account?.companyId === companyId && sundry.account.type === "income" && sundry.account.isContra;
            const key = isDiscount ? "discounts" : "otherDeductions";
            amount[key] = amount[key].add(sundry.amount.mul(direction));
          }
        }
        amount.netSales = invoice.total.sub(invoice.vatAmount).mul(direction);
        amount.tax = invoice.vatAmount.mul(direction);
        amount.billed = invoice.total.mul(direction);
        const netAmountForFilter = invoice.subtotal.mul(direction)
          .sub(amount.discounts).sub(amount.otherDeductions).add(amount.additions).abs();
        if ((query.minAmount !== undefined && netAmountForFilter.lt(query.minAmount)) ||
            (query.maxAmount !== undefined && netAmountForFilter.gt(query.maxAmount))) continue;
        for (const line of event.lines) {
          if (line.account.type === "income") amount.postedRevenue = amount.postedRevenue.add(line.credit).sub(line.debit);
          else amount.postedCostOfSales = amount.postedCostOfSales.add(line.debit).sub(line.credit);
        }
        if (!returned && !event.lines.some((line) => line.account.type === "expense") &&
            invoice.items.some((line) => line.item?.companyId === companyId && line.item.type === "goods" && line.item.trackInventory !== false)) {
          amount.missingCostDocuments = 1;
        }
        totals.set(currency, addAmounts(totals.get(currency) ?? emptyTotals(), amount));

        if (report === "by-product" || report === "by-category") {
          for (const line of invoice.items) {
            const item = line.item?.companyId === companyId ? line.item : null;
            const group = item?.group?.companyId === companyId ? item.group : null;
            const id = report === "by-product" ? (item ? line.itemId : null) : group?.id ?? null;
            const name = report === "by-product" ? item?.name ?? line.description ?? "Unassigned item" : group?.name ?? "Unassigned category";
            const key = JSON.stringify([id, id ? null : name, currency]);
            const row = products.get(key) ?? {
              id, name, currency, soldQuantity: zero, returnedQuantity: zero, grossSales: zero, returns: zero, tax: zero
            };
            if (returned) {
              row.returns = row.returns.add(line.amount.mul(sign));
              row.returnedQuantity = row.returnedQuantity.add(line.qty.mul(sign));
            } else {
              row.grossSales = row.grossSales.add(line.amount.mul(sign));
              row.soldQuantity = row.soldQuantity.add(line.qty.mul(sign));
            }
            row.tax = row.tax.add(line.taxAmount.mul(direction));
            products.set(key, row);
          }
        } else if (report === "monthly" || report === "by-customer") {
          const id = report === "monthly" ? day.slice(0, 7) : party?.id ?? null;
          const name = report === "monthly" ? day.slice(0, 7) : party?.name ?? "Unassigned customer";
          const key = JSON.stringify([id, currency]);
          grouped.set(key, { id, name, currency, totals: addAmounts(grouped.get(key)?.totals ?? emptyTotals(), amount) });
        } else {
          const originalInvoice = invoice.originalInvoice?.companyId === companyId ? invoice.originalInvoice : null;
          documents.push({
            voucherId: event.id, voucherNumber: event.voucherNumber, invoiceId: invoice.id, invoiceNumber: invoice.invoiceNo,
            reversalOfVoucherId: event.reversalOfVoucherId, originalInvoiceId: invoice.originalInvoiceId,
            originalInvoiceNumber: originalInvoice?.invoiceNo ?? null,
            originalInvoiceAmount: originalInvoice?.total?.toString() ?? null,
            originalInvoiceTaxableAmount: originalInvoice?.subtotal?.toString() ?? null,
            originalInvoiceTaxAmount: originalInvoice?.vatAmount?.toString() ?? null,
            originalInvoiceSundries: originalInvoice?.sundries.reduce((sum, line) => sum.add(line.amount), zero).toString() ?? null,
            accountingDate: day, status: event.status, kind: source.voucherType, party, currency, ...withProfit(amount)
          });
        }
      }
      const sortGroups = <T extends { name: string; id: string | null; currency: string }>(rows: T[]) =>
        rows.sort((a, b) => a.name.localeCompare(b.name, "en") || (a.id ?? "").localeCompare(b.id ?? "") || a.currency.localeCompare(b.currency));
      const rows = products.size ? sortGroups([...products.values()]).map((row) => ({
        id: row.id, name: row.name, currency: row.currency, grossSales: row.grossSales, returns: row.returns, tax: row.tax,
        ...(report === "by-product" ? { soldQuantity: row.soldQuantity, returnedQuantity: row.returnedQuantity } : {}),
        itemRevenueBeforeDocumentAdjustments: row.grossSales.sub(row.returns)
      })) : grouped.size ? sortGroups([...grouped.values()]).map(({ totals, ...row }) => ({
        ...row, ...withProfit(totals)
      })) : documents;
      const offset = (query.page - 1) * query.pageSize;
      return {
        metadata: reportingMetadata(period), report, incompleteDocuments,
        rows: allRows ? rows : rows.slice(offset, offset + query.pageSize),
        pagination: { page: query.page, pageSize: query.pageSize, total: rows.length },
        totalsByCurrency: Array.from(totals, ([currency, amount]) => ({ currency, ...withProfit(amount) }))
          .sort((a, b) => a.currency.localeCompare(b.currency))
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 20_000 });
  }

  async exportRegister(
    companyId: string,
    register: TransactionRegister,
    query: Omit<VoucherRegisterExportQuery, "format">,
    format: ReportExportFormat
  ) {
    const report = await this.run(companyId, register, { ...query, page: 1, pageSize: 50 }, true);
    const title = register === "register" ? "Sales Register" : "Sales Return Register";
    const table = [
      ["Report", title], ["Company", report.metadata.companyName],
      ["From", report.metadata.from], ["To", report.metadata.to],
      ...(query.q ? [["Search", query.q]] : []),
      ["Incomplete source documents", report.incompleteDocuments],
      ["Currency", "Gross sales", "Returns", "Discounts", "Other deductions", "Additions", "Net before VAT", "VAT", "Billed total",
        "Posted income (base)", "Posted cost (base)", "Gross profit (base)"],
      ...report.totalsByCurrency.map((total) => [
        total.currency, total.grossSales, total.returns, total.discounts, total.otherDeductions, total.additions, total.netSales,
        total.tax, total.billed, total.postedRevenue, total.postedCostOfSales, total.grossProfit
      ]),
      [],
      ["Accounting date", "Invoice", "Voucher", "Status", "Customer", "Currency", "Gross sales", "Returns", "Discounts",
        "Other deductions", "Additions", "Net before VAT", "VAT", "Billed total", "Posted income (base)", "Posted cost (base)",
        "Gross profit (base)", "Invoice ID", "Voucher ID", "Reversal of"],
      ...report.rows.flatMap((row) => "voucherId" in row ? [[
        row.accountingDate, row.invoiceNumber, row.voucherNumber, row.status, row.party?.name ?? null,
        row.currency, row.grossSales, row.returns, row.discounts, row.otherDeductions, row.additions, row.netSales,
        row.tax, row.billed, row.postedRevenue, row.postedCostOfSales, row.grossProfit, row.invoiceId, row.voucherId, row.reversalOfVoucherId
      ]] : [])
    ];
    return {
      report: register === "register" ? "sales-register" : "sales-return-register",
      format, fileName: `sales-${register}-${report.metadata.to ?? "current"}.${format}`, metadata: report.metadata,
      ...(await encodeLargeReport(format, title, table))
    };
  }
}
