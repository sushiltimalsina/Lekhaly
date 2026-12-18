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
  "sales-register", "purchase-register", "sales-return-register", "purchase-return-register",
  "customer-outstanding", "supplier-outstanding", "party-aging",
  "stock-summary", "stock-ledger", "stock-valuation", "vat-summary"
];

assert.equal(reportDefinitions.filter((report) => required.includes(report.key)).length, 20);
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

const point = buildReportRequest("party-aging", "BS", { to: "2026-01-31" });
assert(point.query.asOfBs);
assert(!("from" in point.query));
assert(!("to" in point.query));

assert.deepEqual(supportedReportFormats("sales-register"), []);
assert(supportedReportFormats("trial-balance").includes("xlsx"));
assert(buildReportExportRequest("trial-balance", "AD", { from: "2026-01-01", to: "2026-01-31" }, "xlsx"));
assert.equal(buildReportExportRequest("sales-register", "AD", {}, "pdf"), null);

console.log("Mobile reporting contract check passed: 20 required reports and AD/BS/export assertions.");
