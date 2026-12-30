import { expect, test } from "@playwright/test";

test.setTimeout(90_000);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "report-acceptance-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "Report Acceptance", onboardingCompleted: true, taxRegistrationStatus: "vat_registered", tdsEnabled: true },
  }));
});
test("Changes in Equity renders account roll-forward and its selected period", async ({ page }) => {
  const urls: string[] = [];
  await page.route("**/v1/reports/changes-in-equity**", (route) => {
    urls.push(route.request().url());
    return route.fulfill({ json: {
      metadata: { companyName: "Report Acceptance", currency: "NPR", from: "2026-07-01", to: "2027-06-30" },
      totals: { opening: "1000", movement: "250", closing: "1250" },
      rows: [{ accountCode: "2100", name: "Share Capital", opening: "1000", movement: "250", closing: "1250" }],
      basis: "Posted equity account movements.",
    } });
  });
  await page.goto("/reports/changes-in-equity", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Changes in Equity" })).toBeVisible();
  await expect(page.getByText("Share Capital")).toBeVisible();
  await expect(page.getByText(/1,250/).first()).toBeVisible();
  expect(new URL(urls[0]).searchParams.get("from")).toBe("2026-04-01");
  expect(new URL(urls[0]).searchParams.get("to")).toBe("2027-03-31");
});

test("Income and Expense Details separates income from expenses and links account rows", async ({ page }) => {
  await page.route("**/v1/reports/profit-loss**", (route) => route.fulfill({ json: {
    companyName: "Report Acceptance", currency: "NPR", totalRevenue: "500", grossProfit: "300", operatingExpenses: "120", netProfit: "180",
    rows: [
      { accountId: "sales-1", accountCode: "4110", name: "Sales", amount: "500", type: "income", section: "income", groupName: "Revenue from Operations" },
      { accountId: "rent-1", accountCode: "5201", name: "Rent", amount: "120", type: "expense", section: "operating-expenses", groupName: "Operating Expenses" },
    ],
  } }));
  await page.goto("/reports/expenses-details", { waitUntil: "domcontentloaded" });
  await expect(page.locator("h1", { hasText: "Income & Expense Details" })).toBeVisible();
  await expect(page.getByRole("link", { name: /4110.*Sales/ })).toHaveAttribute("href", /\/reports\/ledger\?accountId=sales-1/);
  await expect(page.getByRole("link", { name: /5201.*Rent/ })).toHaveAttribute("href", /\/reports\/ledger\?accountId=rent-1/);
  await page.getByRole("group", { name: "Show income or expenses" }).getByRole("button", { name: "Expenses" }).click();
  await expect(page.locator("h1", { hasText: "Expense Details" })).toBeVisible();
  await expect(page.getByRole("link", { name: /5201.*Rent/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /4110.*Sales/ })).toHaveCount(0);
});

test("TDS Register renders withheld amounts and groups the entry by party", async ({ page }) => {
  await page.route("**/v1/taxes/reports/withholding/register**", (route) => route.fulfill({ json: [{
    id: "tds-1", voucherId: "voucher-tds-1", voucherNumber: "PV-TDS-1", voucherType: "payment", date: "2026-07-05", dateBs: null,
    party: { id: "supplier-tds-1", name: "TDS Supplier" }, account: { id: "tds-ledger-1", code: "3130", name: "TDS Payable" },
    rule: { id: "rule-1", code: "TDS-1", name: "Withholding", rate: "1.5", direction: "withheld_by_company" },
    base: "1000", amount: "15", outstandingAmount: "15", direction: "withheld_by_company",
  }] }));
  await page.goto("/reports/tds-register", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "TDS Register" })).toBeVisible();
  await expect(page.getByText("PV-TDS-1", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "TDS period totals" })).toContainText("15.00");
  await page.getByRole("button", { name: "Filter Settings" }).click();
  await page.getByRole("dialog", { name: "TDS register filter settings" }).getByRole("button", { name: "Parties" }).click();
  await page.getByRole("dialog", { name: "TDS register filter settings" }).getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("region", { name: "TDS register details" })).toContainText("TDS by Party");
  await page.getByRole("region", { name: "TDS register details" }).getByRole("button", { name: "TDS Supplier" }).click();
  await expect(page).toHaveURL(/\/parties\/supplier-tds-1$/);
});

test("Performance Ratios combines the period profit and period-end Balance Sheet", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/v1/reports/profit-loss**", (route) => {
    requests.push(route.request().url());
    return route.fulfill({ json: { totalRevenue: "1000", grossProfit: "400", operatingExpenses: "200", netProfit: "100", rows: [] } });
  });
  await page.route("**/v1/reports/balance-sheet**", (route) => {
    requests.push(route.request().url());
    return route.fulfill({ json: { totals: { assets: "500", liabilities: "200", equityIncludingProfit: "300" }, ratios: { currentRatio: "2.5" }, classification: { configured: true } } });
  });
  await page.goto("/reports/ratios", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Performance Ratios" })).toBeVisible();
  await expect(page.getByText("40.00 %")).toBeVisible();
  await expect(page.getByText("2.50 x")).toBeVisible();
  expect(requests.some((url) => new URL(url).pathname === "/v1/reports/profit-loss")).toBe(true);
  expect(requests.some((url) => new URL(url).searchParams.has("asOf"))).toBe(true);
});

test("Depreciation Schedule honors the selected as-of date", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/v1/reports/fixed-asset-register**", (route) => {
    requests.push(route.request().url());
    return route.fulfill({ json: {
      asOf: "2026-12-29", rows: [], categories: [], locations: [], accounts: [],
      totals: { grossCost: 0, accumulatedDepreciation: 0, netBookValue: 0, unallocatedDepreciation: 0 },
      taxDepreciation: { year: "2083/84", rows: [], history: [], unmappedCount: 0 },
    } });
  });
  await page.goto("/reports/fixed-asset-register?view=depreciation-schedule&asOf=2026-12-29", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Depreciation Schedule", exact: true })).toBeVisible();
  await expect(page.getByText("Figures are based on the selected as-of date.")).toBeVisible();
  await expect.poll(() => requests.some((url) => new URL(url).searchParams.get("asOf") === "2026-12-29")).toBe(true);
});

test("Stock Aging loads an as-of snapshot, filters visible rows, and shows report totals", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/v1/inventory/settings", (route) => route.fulfill({ json: { inventoryTrackingEnabled: true } }));
  await page.route("**/v1/inventory/stock-aging**", (route) => {
    requests.push(route.request().url());
    const buckets = Object.fromEntries(["0-30", "31-60", "61-90", "91-180", "181-365", "365+"].map((key) => [key, { qty: key === "0-30" ? 5 : 0, value: key === "0-30" ? 250 : 0 }]));
    return route.fulfill({ json: { meta: { asOf: "2026-12-29", valuationMethod: "fifo", buckets: Object.keys(buckets) }, rows: [{
      itemId: "item-1", name: "Widget", sku: "W-1", group: "Parts", unit: "ea", totalQty: 5, totalValue: 250, avgAgeDays: 10, oldestAgeDays: 10,
      buckets, layers: [],
    }] } });
  });
  await page.goto("/reports/stock-aging", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Stock Aging Report" })).toBeVisible();
  await expect.poll(() => requests.length, { timeout: 15_000 }).toBeGreaterThan(0);
  await expect(page.getByText("Widget", { exact: true })).toBeVisible();
  await expect(page.getByText("Stock Aging by Item")).toBeVisible();
  expect(new URL(requests[0]).searchParams.get("includeZero")).toBe("true");
  const requestedAsOf = Date.parse(new URL(requests[0]).searchParams.get("asOf") ?? "");
  const browserNow = await page.evaluate(() => Date.now());
  expect(Number.isFinite(requestedAsOf)).toBe(true);
  expect(Math.abs(requestedAsOf - browserNow)).toBeLessThan(60_000);
  await page.getByPlaceholder("Search items or SKU...").fill("not found");
  await expect(page.getByText("No stock aging records found")).toBeVisible();
});

test("Fixed Asset Register opens an asset detail and links its source voucher and ledger", async ({ page }) => {
  let requestedUrl = "";
  await page.route("**/v1/reports/fixed-asset-register**", (route) => {
    requestedUrl = route.request().url();
    return route.fulfill({ json: {
      asOf: "2026-12-29", categories: ["Vehicle"], locations: ["Main"], accounts: [{ id: "asset-ledger-1", code: "1211", name: "Vehicles" }],
      totals: { grossCost: 1200, accumulatedDepreciation: 200, netBookValue: 1000, impairment: 0, unallocatedDepreciation: 0 },
      rows: [{
        id: "acquisition-line-1", name: "Delivery Van", purchaseDate: "2026-07-01", voucherId: "voucher-asset-1", voucherNumber: "PV-FA-1", assetRecordId: "asset-1", assetCode: "FA-001",
        category: "Vehicle", assetClass: "Vehicle", accountId: "asset-ledger-1", accountCode: "1211", accountName: "Vehicles", location: "Main", status: "active", quantity: 1, serialNumbers: ["VIN-1"],
        cost: 1200, accumulatedDepreciation: 200, netBookValue: 1000, depreciationAllocation: "matched", usefulLifeMonths: 60, depreciationMethod: "straight_line", residualValue: 0,
        currentYearDepreciation: 200, scheduledDepreciation: 200, impairment: 0, depreciationSchedule: [], activities: [],
      }],
    } });
  });
  await page.goto("/reports/fixed-asset-register", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Fixed Asset Register" })).toBeVisible();
  await expect(page.getByText("Delivery Van", { exact: true }).first()).toBeVisible();
  await page.getByText("Delivery Van", { exact: true }).first().click();
  const details = page.getByRole("dialog", { name: "Fixed asset details" });
  await expect(details).toBeVisible();
  await expect(details).toContainText("Net book value");
  await details.getByRole("button", { name: "PV-FA-1" }).click();
  await expect(page).toHaveURL(/\/vouchers\/voucher-asset-1$/);
  expect(new URL(requestedUrl).pathname).toBe("/v1/reports/fixed-asset-register");
  expect(new URL(requestedUrl).searchParams.has("asOf")).toBe(true);
});

test("Integrity Vault loads verification summary and submits a voucher verification", async ({ page }) => {
  let verifyBody: unknown;
  await page.route("**/v1/integrity/dashboard", (route) => route.fulfill({ json: {
    protectedRecordsCount: 12, integrityBatchCount: 2, latestMerkleRoot: "root-1", failedVerificationCount: 0, latestBatch: { id: "batch-1" },
  } }));
  await page.route("**/v1/integrity/records/voucher-integrity-1/verify", async (route) => {
    verifyBody = route.request().postDataJSON();
    await route.fulfill({ json: { voucherId: "voucher-integrity-1", valid: true } });
  });
  await page.goto("/integrity", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Lekhaly Integrity Vault" })).toBeVisible();
  await expect(page.getByText("Protected records").locator(".." )).toContainText("12");
  await page.getByPlaceholder("Journal voucher ID").fill("voucher-integrity-1");
  await page.getByRole("button", { name: "Verify entry" }).click();
  await expect(page.locator("pre")).toContainText('"valid": true');
  expect(verifyBody).toBeNull();
});

test("Anomaly Review renders alerts and sends the selected human review status", async ({ page }) => {
  let reviewBody: unknown;
  await page.route("**/anomalies/dashboard**", (route) => route.fulfill({ json: {
    totalAnalyzed: 12, anomaliesFlagged: 1, highPriority: 1, pendingReviews: 1, resolved: 0,
    alerts: [{ id: "alert-1", voucherId: "voucher-anomaly-1", voucher: { voucherNumber: "JV-AN-1" }, score: 0.9123, severity: "high", status: "pending", explanations: ["Unusual amount"] }],
  } }));
  await page.route("**/anomalies/alerts/alert-1/review**", async (route) => {
    reviewBody = route.request().postDataJSON();
    await route.fulfill({ json: { id: "alert-1", status: "dismissed" } });
  });
  await page.goto("/anomalies", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Financial Anomaly Review" })).toBeVisible();
  await expect(page.getByText("JV-AN-1")).toBeVisible();
  await expect(page.getByText("Unusual amount")).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect.poll(() => reviewBody).toEqual({ status: "dismissed" });
});
