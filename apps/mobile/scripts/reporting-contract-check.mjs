import assert from "node:assert/strict";
import {
  buildReportRequest,
  buildReportExportRequest,
  reportDefinitions,
  supportedReportFormats
} from "../src/reporting.ts";

const required = [
  "trading-account", "profit-loss", "balance-sheet", "trial-balance", "cash-flow",
  "general-ledger", "cash-book", "bank-book", "day-book",
  "receipt-register", "payment-register", "contra-register", "journal-register", "reversal-register", "voided-vouchers", "unposted-vouchers",
  "sales-register", "purchase-register", "sales-return-register", "purchase-return-register",
  "sales-order-register", "purchase-order-register",
  "customer-outstanding", "supplier-outstanding", "party-aging",
  "stock-summary", "stock-ledger", "stock-valuation", "vat-summary",
  "tds-register", "tds-reconciliation", "ledger", "vat"
];

assert.equal(reportDefinitions.filter((report) => required.includes(report.key)).length, 33);
for (const key of required) assert(reportDefinitions.some((report) => report.key === key), `Missing report ${key}`);

const ad = buildReportRequest("profit-loss", "AD", { from: "2026-01-01", to: "2026-01-31" });
assert.equal(ad.query.from, "2026-01-01");
assert.equal(ad.query.to, "2026-01-31");
assert(!("fromBs" in ad.query));
assert(!("toBs" in ad.query));

const bs = buildReportRequest("profit-loss", "BS", { from: "2026-01-01", to: "2026-01-31" });
assert(bs.query.fromBs);
assert(bs.query.toBs);
assert(!("from" in bs.query));
assert(!("to" in bs.query));

const currentTrading = buildReportRequest("trading-account", "AD", { fiscalPeriod: "current" });
assert.equal(currentTrading.query.fiscalPeriod, "current");
assert.equal(currentTrading.query.compare, "true");
const customTrading = buildReportRequest("trading-account", "AD", {
  fiscalPeriod: "current", from: "2026-01-01", to: "2026-01-31"
});
assert.equal(customTrading.query.from, "2026-01-01");
assert.equal(customTrading.query.to, "2026-01-31");
assert(!("fiscalPeriod" in customTrading.query));
const customTradingExport = buildReportExportRequest("trading-account", "AD", {
  fiscalPeriod: "current", from: "2026-01-01", to: "2026-01-31"
}, "csv");
assert.equal(customTradingExport?.body.from, "2026-01-01");
assert(!("fiscalPeriod" in (customTradingExport?.body ?? {})));

const point = buildReportRequest("party-aging", "BS", { to: "2026-01-31" });
assert(point.query.asOfBs);
assert(!("from" in point.query));
assert(!("to" in point.query));

const bankBook = buildReportRequest("bank-book", "AD", {
  from: "2026-06-01", to: "2026-06-30", accountId: "bank-1", fiscalSessionId: "fy-1",
  voucherType: "contra", sortBy: "voucher", sortDirection: "desc", q: "transfer", page: 2, pageSize: 25
});
assert.equal(bankBook.path, "/reports/ledger-books/bank");
assert.deepEqual(bankBook.query, {
  from: "2026-06-01", to: "2026-06-30", page: "2", pageSize: "25", q: "transfer",
  fiscalSessionId: "fy-1", voucherType: "contra", accountId: "bank-1", sortBy: "voucher", sortDirection: "desc"
});

const receiptRegister = buildReportRequest("receipt-register", "AD", {
  from: "2026-06-01", to: "2026-06-30", partyId: "party-1", q: "receipt", page: 2, pageSize: 100
});
const salesOrders = buildReportRequest("sales-order-register", "AD", { from: "2026-06-01", to: "2026-06-30", status: "open", q: "SO-1" });
assert.equal(salesOrders.path, "/reports/orders/sales");
assert.equal(salesOrders.query.status, "open");
const purchaseOrders = buildReportRequest("purchase-order-register", "AD", { partyId: "party-1" });
assert.equal(purchaseOrders.path, "/reports/orders/purchase");
assert.equal(purchaseOrders.query.partyId, "party-1");
const amountFilteredSales = buildReportRequest("sales-register", "AD", { minAmount: "100000", maxAmount: "1000000" });
assert.equal(amountFilteredSales.query.minAmount, "100000");
assert.equal(amountFilteredSales.query.maxAmount, "1000000");
const amountFilteredExport = buildReportExportRequest("purchase-return-register", "AD", { minAmount: "500", maxAmount: "2500" }, "csv");
assert.equal(amountFilteredExport?.body.minAmount, "500");
assert.equal(amountFilteredExport?.body.maxAmount, "2500");
assert.equal(buildReportExportRequest("sales-order-register", "AD", { status: "open" }, "xlsx")?.path, "/reports/orders/sales/export");
assert.equal(receiptRegister.path, "/reports/voucher-registers/receipt");
assert.equal(receiptRegister.query.partyId, "party-1");
assert.equal(receiptRegister.query.from, "2026-06-01");
const unpostedExport = buildReportExportRequest("unposted-vouchers", "AD", { partyId: "party-1" }, "csv");
assert.equal(unpostedExport?.path, "/reports/voucher-registers/unposted/export");
assert.equal(unpostedExport?.body.partyId, "party-1");
const statusFilteredVoucherRegister = buildReportRequest("unposted-vouchers", "AD", { status: "pending_post" });
assert.equal(statusFilteredVoucherRegister.query.status, "pending_post");

for (const report of ["customer-outstanding", "supplier-outstanding"]) {
  const outstanding = buildReportRequest(report, "AD", { to: "2026-01-31" });
  assert.equal(outstanding.path, "/reports/party-aging");
  assert.equal(outstanding.query.asOf, "2026-01-31");
}

const routeExpectations = {
  "trading-account": "/reports/trading-account",
  "profit-loss": "/reports/profit-loss",
  "balance-sheet": "/reports/balance-sheet",
  "trial-balance": "/reports/trial-balance",
  "cash-flow": "/reports/cash-flow",
  "general-ledger": "/reports/ledger-books/general",
  "cash-book": "/reports/ledger-books/cash",
  "bank-book": "/reports/ledger-books/bank",
  "day-book": "/reports/voucher-registers/day-book",
  "receipt-register": "/reports/voucher-registers/receipt",
  "payment-register": "/reports/voucher-registers/payment",
  "contra-register": "/reports/voucher-registers/contra",
  "journal-register": "/reports/voucher-registers/journal",
  "reversal-register": "/reports/voucher-registers/reversal",
  "voided-vouchers": "/reports/voucher-registers/voided",
  "unposted-vouchers": "/reports/voucher-registers/unposted",
  "sales-register": "/reports/sales/register",
  "sales-return-register": "/reports/sales/returns",
  "purchase-register": "/reports/purchases/register",
  "purchase-return-register": "/reports/purchases/returns",
  "sales-order-register": "/reports/orders/sales",
  "purchase-order-register": "/reports/orders/purchase",
  "party-aging": "/reports/party-aging",
  "stock-summary": "/reports/stock/summary",
  "stock-ledger": "/reports/stock/ledger",
  "stock-valuation": "/inventory/valuation",
  "vat-summary": "/taxes/reports/vat/summary",
  "tds-register": "/taxes/reports/withholding/register",
  "tds-reconciliation": "/taxes/reports/withholding/reconciliation",
  "ledger": "/reports/ledger",
  "vat": "/taxes/reports/vat"
};
for (const [report, path] of Object.entries(routeExpectations)) {
  assert.equal(buildReportRequest(report, "AD").path, path, `Unexpected route for ${report}`);
}

assert(supportedReportFormats("sales-register").includes("xlsx"));
assert(supportedReportFormats("trial-balance").includes("xlsx"));
assert(buildReportExportRequest("trial-balance", "AD", { from: "2026-01-01", to: "2026-01-31" }, "xlsx"));
assert.equal(buildReportExportRequest("sales-register", "AD", {}, "pdf")?.path, "/reports/sales/register/export");
assert.equal(buildReportExportRequest("stock-valuation", "AD", {}, "pdf")?.path, "/inventory/valuation/export");
const stockSummary = buildReportExportRequest("stock-summary", "BS", {
  from: "2026-01-01", to: "2026-01-31", itemId: "item-1", warehouseId: "warehouse-1"
}, "xlsx");
assert.equal(stockSummary?.path, "/reports/stock/summary/export");
assert.equal(stockSummary?.body.toBs, buildReportRequest("stock-summary", "BS", { to: "2026-01-31" }).query.toBs);
assert.equal(stockSummary?.body.itemId, "item-1");
assert.equal(stockSummary?.body.warehouseId, "warehouse-1");
assert(supportedReportFormats("stock-summary", "BS").includes("pdf"));
assert.deepEqual(supportedReportFormats("vat-summary"), []);
assert.equal(buildReportExportRequest("vat-summary", "AD", {}, "csv"), null);
assert.deepEqual(supportedReportFormats("tds-reconciliation"), []);
assert.equal(buildReportExportRequest("tds-reconciliation", "AD", {}, "csv"), null);
for (const report of ["vat-summary", "tds-reconciliation"]) {
  const adRequest = buildReportRequest(report, "AD", { from: "2026-07-01", to: "2027-06-30" });
  assert.equal(adRequest.query.from, "2026-07-01");
  assert.equal(adRequest.query.to, "2027-06-30");
  const bsRequest = buildReportRequest(report, "BS", { from: "2026-07-01", to: "2027-06-30" });
  assert(bsRequest.query.fromBs);
  assert(bsRequest.query.toBs);
}

const stockValuation = buildReportRequest("stock-valuation", "BS", {
  to: "2026-01-31", itemId: "item-1", warehouseId: "warehouse-1", q: "laptop"
});
assert.equal(stockValuation.path, "/inventory/valuation");
assert(stockValuation.query.asOfBs);
assert.equal(stockValuation.query.itemId, "item-1");
assert.equal(stockValuation.query.warehouseId, "warehouse-1");
assert.equal(stockValuation.query.q, "laptop");
const valuationExport = buildReportExportRequest("stock-valuation", "BS", {
  to: "2026-01-31", itemId: "item-1", warehouseId: "warehouse-1", q: "laptop"
}, "csv");
assert.equal(valuationExport?.path, "/inventory/valuation/export");
assert(valuationExport?.body.asOfBs);
assert.equal(valuationExport?.body.itemId, "item-1");
assert.equal(valuationExport?.body.q, "laptop");

console.log("Mobile reporting contract check passed: all 33 catalogued reports and AD/BS/export assertions.");
