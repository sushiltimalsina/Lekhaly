import { expect, test } from "@playwright/test";

test.setTimeout(120_000);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("lekhaly_token", "report-center-placeholder");
    localStorage.setItem("lekhaly-currency", "NPR");
  });
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "Reports E2E", onboardingCompleted: true },
  }));
  await page.route("**/v1/inventory/settings", (route) => route.fulfill({
    json: { inventoryTrackingEnabled: true },
  }));
});

test("Reports Center searches reports and persists favorites", async ({ page }) => {
  await page.goto("/reports", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Reports Center" })).toBeVisible({ timeout: 20_000 });
  const backButton = page.getByRole("button", { name: "Back", exact: true });
  await expect(backButton).toBeVisible();
  await page.getByRole("button", { name: "Show Back Options" }).click();
  const dashboardItem = page.getByRole("menuitem", { name: "Go to Dashboard" });
  await expect(dashboardItem).toBeVisible();
  await dashboardItem.click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(dashboardItem).toBeHidden();
  await page.goto("/reports", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Reports Center" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Fixed Assets" })).toBeVisible();

  await page.getByRole("button", { name: "Add Trial Balance to favorites" }).click();
  await expect(page.getByRole("button", { name: "Remove Trial Balance from favorites" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem("lekhaly.reports-center.v1") ?? ""), { timeout: 30_000 }).toContain("trial-balance");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: /(?:Add|Remove) Trial Balance (?:to|from) favorites/ })).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Remove Trial Balance from favorites" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("tab", { name: "Favorites" }).click();
  await expect(page.getByRole("tab", { name: "Favorites" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Trial Balance" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Profit & Loss" })).toHaveCount(0);

  await page.getByRole("tab", { name: "All reports" }).click();
  await page.getByRole("searchbox", { name: "Search reports" }).fill("Cash Flow");
  await expect(page.getByRole("heading", { name: "Cash Flow Statement" })).toBeVisible();
  await expect(page.getByText("Existing route", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open report" })).toBeVisible();
});

test("legacy Other Reports URL opens the consolidated center", async ({ page }) => {
  await page.goto("/reports/other", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Reports Center" })).toBeVisible();
});

test("cash-flow route renders only server-returned figures and supports retry", async ({ page }) => {
  let retryRequested = false;
  await page.route("**/v1/reports/cash-flow**", async (route) => {
    await route.fulfill(retryRequested ? {
      json: {
        method: "direct",
        metadata: { companyName: "Reports E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-07-01", to: "2027-06-30" },
        openingCash: "100", netMovement: "34.75", classifiedNetMovement: "25.75", closingCash: "134.75",
        reconciliationDifference: "0", exceptionCount: 1, internalTransferCount: 1,
        totals: { operating: "41.25", investing: "-15.5", financing: "0", unclassified: "9", openingAdjustment: "0" },
        activityLines: [],
        indirect: {
          totals: { operating: "41.25", investing: "-15.5", financing: "0", unclassified: "9", openingAdjustment: "0" },
          profitAfterTax: "0", depreciation: "0", adjustments: {}, netMovement: "34.75",
          reconciliationDifference: "0", lines: [],
        },
        rows: [{
          voucherId: "voucher-1", voucherNumber: "JV-1", voucherType: "journal", accountingDate: "2026-07-02",
          reversalOfVoucherId: null, netCash: "9", allocations: [{ category: "unclassified", amount: "9" }],
          exception: "One or more counterpart accounts lack an activity classification",
        }],
        pagination: { page: 1, pageSize: 50, total: 1 },
        comparison: null,
      },
    } : { status: 503, json: { message: "Report service temporarily unavailable." } });
  });
  const initialFailure = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/v1/reports/cash-flow",
    { timeout: 30_000 },
  );
  await page.goto("/reports/cash-flow", { waitUntil: "domcontentloaded" });
  expect((await initialFailure).status()).toBe(503);
  await expect(page.locator('section[role="alert"]')).toContainText("Report service temporarily unavailable.");
  retryRequested = true;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText(/134\.75/).first()).toBeVisible();
  await expect(page.getByText("Unclassified cash movements")).toBeVisible();
  await expect(page.getByRole("button", { name: "JV-1" })).toHaveCount(0);
});

test("cash and bank movement report displays backend totals and sends period filters", async ({ page }) => {
  const requestedUrls: string[] = [];
  await page.route("**/v1/reports/cash-bank-movements**", (route) => {
    requestedUrls.push(route.request().url());
    return route.fulfill({
      json: {
        metadata: { companyName: "Reports E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-07-01", to: "2027-06-30" },
        mode: "cash-bank",
        groupId: null,
        rows: [{
          account: {
            id: "cash-account-1", code: "1010", name: "Main Cash", type: "asset",
            parentId: null, controlPurpose: "cash", isGroup: false, isPostable: true,
          },
          openingBalance: "1000", debit: "500", credit: "200", closingBalance: "1300",
        }],
        pagination: { page: 1, pageSize: 50, total: 1 },
        totals: { openingBalance: "1000", debit: "500", credit: "200", closingBalance: "1300" },
      },
    });
  });
  const reportResponse = page.waitForResponse((response) =>
    response.url().includes("/v1/reports/cash-bank-movements") && response.status() === 200,
  );
  await page.goto("/reports/cash-bank-movements", { waitUntil: "domcontentloaded" });
  await reportResponse;
  await expect(page.getByRole("heading", { name: "Cash & Bank Movement Summary", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: /Main Cash/ })).toBeVisible();
  await expect(page.getByText(/NPR 1,300/).first()).toBeVisible();

  await page.getByRole("button", { name: /Current Fiscal Year/ }).click();
  await page.getByRole("button", { name: "Custom Range" }).click();
  await page.getByLabel("From Date").fill("2026-07-01");
  await page.getByLabel("From Date").press("Enter");
  await page.getByLabel("To Date").fill("2027-06-30");
  await page.getByLabel("To Date").press("Enter");
  await page.getByRole("button", { name: "Apply Range" }).click();
  await expect.poll(() => requestedUrls.length).toBeGreaterThan(1);
  const appliedPeriod = new URL(requestedUrls.at(-1)!);
  expect(appliedPeriod.searchParams.get("from")).toBe("2026-07-01");
  expect(appliedPeriod.searchParams.get("to")).toBe("2027-06-30");
});

test("opening balance report displays the backend opening value without inventing period movements", async ({ page }) => {
  await page.route("**/v1/reports/opening-balances**", (route) => route.fulfill({
    json: {
      metadata: { companyName: "Reports E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-07-01", to: "2027-06-30" },
      mode: "opening",
      groupId: null,
      rows: [{
        account: {
          id: "receivable-account-1", code: "1100", name: "Accounts Receivable", type: "asset",
          parentId: null, controlPurpose: null, isGroup: false, isPostable: true,
        },
        openingBalance: "2800", debit: "0", credit: "0", closingBalance: "2800",
      }],
      pagination: { page: 1, pageSize: 50, total: 1 },
      totals: { openingBalance: "2800", debit: "0", credit: "0", closingBalance: "2800", openingDebit: "2800", openingCredit: "0", closingDebit: "2800", closingCredit: "0" },
    },
  }));
  await page.goto("/reports/opening-balances", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Opening & Closing Balance Report" })).toBeVisible();
  await expect(page.getByRole("cell", { name: /Accounts Receivable/ })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Opening balance" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Debit" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Opening And Closing Balance Totals", exact: true })).toContainText("NPR 2,800.00");
});

test("sales register displays server totals instead of re-summing voucher rows", async ({ page }) => {
  await page.route("**/v1/reports/sales/register**", (route) => route.fulfill({
    json: {
      metadata: { companyName: "Reports E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-07-01", to: "2027-06-30" },
      incompleteDocuments: 0,
      rows: [{
        voucherId: "sales-voucher-1", voucherNumber: "SV-1", invoiceId: "invoice-1", invoiceNumber: "INV-1",
        reversalOfVoucherId: null, accountingDate: "2026-07-02", status: "posted", kind: "sales_invoice",
        party: { id: "party-1", name: "Example Customer" }, currency: "NPR",
        grossSales: "100", returns: "0", netSales: "100", tax: "13", billed: "113",
        postedRevenue: "100", postedCostOfSales: "60", grossProfit: "40",
      }],
      pagination: { page: 1, pageSize: 50, total: 1 },
      totalsByCurrency: [{
        currency: "NPR", grossSales: "100", returns: "0", discounts: "0", otherDeductions: "0",
        additions: "0", netSales: "100", tax: "13", billed: "113", postedRevenue: "100",
        postedCostOfSales: "60", grossProfit: "40", missingCostDocuments: 0,
      }],
    },
  }));
  const reportResponse = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/v1/reports/sales/register",
    { timeout: 30_000 },
  );
  await page.goto("/reports/sales-register", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Sales Register" })).toBeVisible();
  expect((await reportResponse).status()).toBe(200);
  await expect(page.getByText("NPR 100", { exact: false }).first()).toBeVisible();
  await expect(page.getByLabel("Sales Register totals")).toContainText("NPR 100");
  await expect(page.getByText("Example Customer")).toBeVisible();
});

test("purchase register keeps server totals and base-currency VAT values", async ({ page }) => {
  await page.route("**/v1/reports/purchases/register**", (route) => route.fulfill({
    json: {
      metadata: { companyName: "Reports E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-07-01", to: "2027-06-30" },
      incompleteDocuments: 0,
      rows: [{
        voucherId: "purchase-voucher-1", voucherNumber: "PV-1", status: "posted",
        party: { id: "party-2", name: "Example Supplier" }, sourceVoucherId: "purchase-source-1",
        sourceVoucherNumber: "PV-1", kind: "purchase", vendorInvoiceNo: "BILL-1",
        accountingDate: "2026-07-03", reversalOfVoucherId: null, documentCurrency: "USD",
        documentExchangeRate: "133", purchases: "1330", returns: "0", documentTotal: "1502.9",
        recoverableVat: "172.9", nonRecoverableVat: "0",
      }],
      pagination: { page: 1, pageSize: 50, total: 1 },
      totals: { purchases: "1330", returns: "0", recoverableVat: "172.9", nonRecoverableVat: "0", documentTotal: "1502.9", netItemCost: "1330" },
    },
  }));
  await page.goto("/reports/purchase-register", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Purchase Register" })).toBeVisible();
  await expect(page.getByText("Example Supplier")).toBeVisible();
  await expect(page.getByText("NPR 1,330", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("NPR 172.9", { exact: false }).first()).toBeVisible();
});

test("sales return register uses the dedicated return report response", async ({ page }) => {
  let reportRequests = 0;
  await page.route("**/v1/reports/sales/returns**", async (route) => {
    reportRequests += 1;
    await route.fulfill({
      json: {
      metadata: { companyName: "Reports E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-07-01", to: "2027-06-30" },
      incompleteDocuments: 0,
      rows: [{
        voucherId: "sales-return-1", voucherNumber: "SRV-1", invoiceId: "invoice-2", invoiceNumber: "CN-1",
        reversalOfVoucherId: null, accountingDate: "2026-07-05", status: "posted", kind: "sales_return",
        party: { id: "party-1", name: "Example Customer" }, currency: "NPR",
        grossSales: "0", returns: "100", netSales: "-100", tax: "-13", billed: "-113",
        postedRevenue: "-100", postedCostOfSales: "-60", grossProfit: "-40",
      }],
      pagination: { page: 1, pageSize: 50, total: 1 },
      totalsByCurrency: [{
        currency: "NPR", grossSales: "0", returns: "100", discounts: "0", otherDeductions: "0",
        additions: "0", netSales: "-100", tax: "-13", billed: "-113", postedRevenue: "-100",
        postedCostOfSales: "-60", grossProfit: "-40", missingCostDocuments: 0,
      }],
      },
    });
  });
  await page.goto("/reports/sales-return-register", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Sales Return Register" })).toBeVisible();
  await expect.poll(() => reportRequests, { timeout: 30_000 }).toBeGreaterThan(0);
  await expect(page.getByText("CN-1")).toBeVisible();
  await expect(page.getByText("Gross returns")).toBeVisible();
});

test("purchase return register displays the server-returned credit total", async ({ page }) => {
  await page.route("**/v1/reports/purchases/returns**", (route) => route.fulfill({
    json: {
      metadata: { companyName: "Reports E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-07-01", to: "2027-06-30" },
      incompleteDocuments: 0,
      rows: [{
        voucherId: "purchase-return-1", voucherNumber: "PRV-1", status: "posted",
        party: { id: "party-2", name: "Example Supplier" }, sourceVoucherId: "purchase-source-1",
        sourceVoucherNumber: "PV-1", kind: "purchase_return", vendorInvoiceNo: "SCN-1",
        accountingDate: "2026-07-06", reversalOfVoucherId: null, documentCurrency: "USD",
        documentExchangeRate: "133", purchases: "0", returns: "1330", amount: "1502.9",
        recoverableVat: "172.9", nonRecoverableVat: "0",
      }],
      pagination: { page: 1, pageSize: 50, total: 1 },
      totals: { purchases: "0", returns: "1330", recoverableVat: "172.9", nonRecoverableVat: "0", documentTotal: "1502.9", netItemCost: "-1330" },
    },
  }));
  await page.goto("/reports/purchase-return-register", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Purchase Return Register" })).toBeVisible();
  await expect(page.getByText("PRV-1")).toBeVisible();
  await expect(page.getByText("NPR 1,330", { exact: false }).first()).toBeVisible();
});

test("VAT reconciliation shows internal register-to-ledger differences", async ({ page }) => {
  await page.route("**/v1/reports/vat-reconciliation**", (route) => route.fulfill({
    json: {
      metadata: { companyName: "Reports E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-07-01", to: "2027-06-30" },
      basis: "activity_during_period",
      comparisons: {
        output: { registerTotal: "13", glMovement: "12", difference: "-1", status: "exceptions", entryCount: 1, exceptionCount: 1 },
        input: { registerTotal: "6.5", glMovement: "6.5", difference: "0", status: "matched", entryCount: 1, exceptionCount: 0 },
      },
      accounts: [{ id: "tax-account-1", code: "3112", name: "Output VAT" }],
      entries: [
        { id: "entry-1", side: "output", account: { id: "tax-account-1", code: "3112", name: "Output VAT" }, voucherId: "voucher-1", voucherNumber: "JV-1", date: "2026-07-02", partyName: null, registerAmount: "13", glMovement: "12", difference: "-1", status: "mismatched" },
        { id: "entry-2", side: "input", account: { id: "tax-account-2", code: "1140", name: "Input VAT" }, voucherId: "voucher-2", voucherNumber: "JV-2", date: "2026-07-02", partyName: null, registerAmount: "6.5", glMovement: "6.5", difference: "0", status: "matched" },
      ],
      reconciled: false,
      ambiguousAccountCount: 0,
    },
  }));
  await page.goto("/reports/vat-reconciliation", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "VAT Reconciliation" })).toBeVisible();
  await expect(page.getByText(/does not file or submit a VAT return/i)).toBeVisible();
  await expect(page.getByText("1 exception", { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Mismatched", exact: true })).toBeVisible();
  await expect(page.getByText(/-1\.00/).first()).toBeVisible();
  await expect(page.getByRole("cell", { name: /Output VAT/ })).toBeVisible();
});

test("VAT register presents backend totals without claiming statutory filing support", async ({ page }) => {
  await page.route("**/v1/taxes/reports/vat**", (route) => route.fulfill({
    json: {
      rows: [{
        id: "vat-row-1", voucherId: "voucher-1", documentNumber: "INV-1", date: "2026-07-02T00:00:00.000Z",
        partyId: "party-1", partyName: "Example Customer", taxableAmount: "100", vatAmount: "13", type: "sales", source: "sales", taxCodeId: "tax-code-1", taxCodeName: "Standard VAT", treatment: "Taxable", rate: "13", mappedVatAccount: { id: "vat-account-1", code: "3112", name: "Output VAT" },
      }],
    },
  }));
  const registerResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/v1/taxes/reports/vat", { timeout: 30_000 });
  await page.goto("/reports/vat", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "VAT Report" })).toBeVisible();
  expect((await registerResponse).ok()).toBe(true);
  await expect(page.getByLabel("VAT period totals")).toContainText("13.00");
  await expect(page.getByText("INV-1")).toBeVisible();
  await expect(page.getByText(/not an official IRD filing/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Download Annexure" })).toHaveCount(0);
});

test("tax summary displays the published aggregate response without claiming verification", async ({ page }) => {
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "Reports E2E", onboardingCompleted: true, taxRegistrationStatus: "vat_registered", tdsEnabled: false } }));
  await page.route("**/v1/reports/profit-loss**", (route) => route.fulfill({ json: { profitBeforeTax: "0" } }));
  await page.route("**/v1/taxes/reports/vat/summary**", (route) => route.fulfill({
    json: { totalSalesVat: "13", totalPurchaseVat: "6.5", netVat: "6.5" },
  }));
  await page.goto("/reports/tax-summary", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Tax Summary" })).toBeVisible();
  await expect(page.getByLabel("VAT balances")).toContainText("13.00");
  await expect(page.getByLabel("VAT balances")).toContainText("6.50");
  await expect(page.getByText(/official IRD filing|statutory return|compliance verification/i)).toHaveCount(0);
  await expect(page.getByText("Verified", { exact: true })).toHaveCount(0);
});

test("tax summary exposes API errors and retries successfully", async ({ page }) => {
  await page.unroute("**/v1/auth/company");
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "Reports E2E", onboardingCompleted: true, taxRegistrationStatus: "vat_registered", tdsEnabled: false } }));
  await page.route("**/v1/reports/profit-loss**", (route) => route.fulfill({ json: { profitBeforeTax: "0" } }));
  let retryRequested = false;
  await page.route("**/v1/taxes/reports/vat/summary**", (route) => {
    return route.fulfill({
      status: retryRequested ? 200 : 500,
      json: retryRequested
        ? { totalSalesVat: "9", totalPurchaseVat: "4", netVat: "5" }
        : { message: "Tax summary unavailable" },
    });
  });
  const vatRequest = page.waitForRequest((request) => request.url().includes("/v1/taxes/reports/vat/summary"));
  await page.goto("/reports/tax-summary", { waitUntil: "domcontentloaded" });
  await vatRequest;
  const taxError = page.getByRole("alert").filter({ hasText: "Tax summary unavailable" });
  await expect(taxError).toBeVisible();
  await page.waitForLoadState("networkidle");
  retryRequested = true;
  await taxError.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("VAT Payable", { exact: true })).toBeVisible();
  await expect(page.getByLabel("VAT balances")).toContainText("9.00");
  await expect(taxError).toHaveCount(0);
});

test("trading account shows server totals and applies comparison filters", async ({ page }) => {
  const requestedUrls: string[] = [];
  await page.route("**/v1/reports/trading-account**", (route) => {
    requestedUrls.push(route.request().url());
    const compare = new URL(route.request().url()).searchParams.get("compare") === "true";
    return route.fulfill({
      json: {
        companyName: "Reports E2E",
        currency: "NPR",
        reportingFramework: "NFRS",
        period: { from: "2026-07-01", to: "2026-07-31" },
        totals: {
          grossSales: "100.00", salesReturns: "10.00", salesAdjustments: "5.00",
          netSales: "85.00", costOfSales: "40.00", grossProfit: "45.00", grossMarginPercent: "52.94",
        },
        rows: [{
          accountId: "sales-account", accountCode: "4000", name: "Sales",
          group: "grossSales", amount: "100.00",
        }],
        comparison: compare ? {
          period: { from: "2026-06-01", to: "2026-06-30" },
          totals: {
            grossSales: "80.00", salesReturns: "0.00", salesAdjustments: "0.00",
            netSales: "80.00", costOfSales: "30.00", grossProfit: "50.00", grossMarginPercent: "62.50",
          },
          rows: [{
            accountId: "sales-account", accountCode: "4000", name: "Sales",
            group: "grossSales", amount: "80.00",
          }],
        } : null,
      },
    });
  });
  const initialReportResponse = page.waitForResponse((response) => response.url().includes("/v1/reports/trading-account"), { timeout: 30_000 });
  await page.goto("/reports/trading-account", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Trading Account" })).toBeVisible();
  expect((await initialReportResponse).ok()).toBe(true);
  await expect.poll(() => requestedUrls.length).toBeGreaterThan(0);
  await expect(page.getByText("NPR 45.00").first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("52.94%").first()).toBeVisible({ timeout: 15000 });

  await expect(page.getByText("NFRS", { exact: true })).toBeVisible();
  await expect.poll(() => new URL(requestedUrls[0]).searchParams.get("fiscalPeriod")).toBe("current");
  await page.getByRole("button", { name: "Compare Prev Year" }).click();
  await page.getByRole("button", { name: /Date: Current Fiscal Year/ }).click();
  await page.getByRole("button", { name: "Custom Range" }).click();
  await page.getByLabel("From Date").fill("2026-07-01");
  await page.getByLabel("From Date").press("Enter");
  await page.getByLabel("To Date").fill("2026-07-31");
  await page.getByLabel("To Date").press("Enter");
  await page.getByRole("button", { name: "Apply Range" }).click();
  await expect.poll(() => requestedUrls.length).toBeGreaterThan(1);
  const query = new URL(requestedUrls.at(-1)!).searchParams;
  expect(query.get("from")).toBe("2026-07-01");
  expect(query.get("to")).toBe("2026-07-31");
  expect(query.get("compare")).toBe("true");
  await expect(page.getByText(/Compared with/)).toBeVisible();
  await page.getByRole("button", { name: "Gross sales", exact: true }).click();
  await expect(page.getByRole("button", { name: /4000\s*Sales/ })).toBeVisible();
  await expect(page.getByText(/NPR 80\.00\s*NPR 100\.00/).first()).toBeVisible();
});

test("general ledger displays server-returned running balances", async ({ page }) => {
  const requestedUrls: string[] = [];
  await page.route("**/v1/reports/ledger-books/general**", (route) => {
    requestedUrls.push(route.request().url());
    return route.fulfill({
      json: {
        book: "general",
        metadata: { companyName: "Reports E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: null, to: null },
        rows: [{
          id: "ledger-line-1",
          account: { id: "account-1010", code: "1010", name: "Main Cash" },
          debit: "100.00",
          credit: "25.00",
          runningBalance: "75.00",
          party: { name: "Example Customer" },
          source: {
            id: "voucher-1", voucherNumber: "JV-2026-1", voucherType: "journal",
            accountingDate: "2026-07-02", status: "posted", partyName: "Example Customer",
            reversalOfVoucherId: null,
          },
        }],
        totals: { openingBalance: "0.00", debit: "100.00", credit: "25.00", closingBalance: "75.00" },
        pagination: { page: 1, pageSize: 50, total: 1 },
      },
    });
  });
  const initialReportResponse = page.waitForResponse((response) => response.url().includes("/v1/reports/ledger-books/general"), { timeout: 30_000 });
  await page.goto("/reports/general-ledger", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "General Ledger" })).toBeVisible();
  expect((await initialReportResponse).ok()).toBe(true);
  await expect(page.getByRole("link", { name: "JV-2026-1" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Main Cash/ })).toHaveAttribute("href", "/reports/ledger?accountId=account-1010");
  await expect(page.getByText("75.00").first()).toBeVisible();
  expect(new URL(requestedUrls[0]).searchParams.get("page")).toBe("1");
});

test("bank book groups independent balances and sends bank and voucher filters", async ({ page }) => {
  const urls: string[] = [];
  await page.route("**/v1/reports/ledger-books/bank**", (route) => {
    urls.push(route.request().url());
    return route.fulfill({ json: {
      book: "bank",
      metadata: { companyName: "Reports E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-06-01", to: "2026-06-30" },
      bankAccounts: [{ id: "bank-1", code: "1010", name: "Operating Bank", isActive: true }, { id: "bank-2", code: "1020", name: "Reserve Bank", isActive: true }],
      fiscalSessions: [{ id: "fy-1", name: "FY 2026", startDate: "2026-01-01", endDate: "2026-12-31", isLocked: false }],
      accountSummaries: [
        { id: "bank-1", code: "1010", name: "Operating Bank", isActive: true, openingBalance: "100", debit: "50", credit: "20", closingBalance: "130" },
        { id: "bank-2", code: "1020", name: "Reserve Bank", isActive: true, openingBalance: "200", debit: "0", credit: "10", closingBalance: "190" },
      ],
      rows: [{ id: "line-1", account: { id: "bank-1", code: "1010", name: "Operating Bank" }, debit: "50", credit: "0", runningBalance: "150", party: null, source: { id: "voucher-1", voucherNumber: "RC-1", voucherType: "receipt", accountingDate: "2026-06-12", status: "posted", partyName: null, referenceNo: "REF-1", memo: "Customer receipt", reversalOfVoucherId: null } }],
      totals: { openingBalance: "300", debit: "50", credit: "30", closingBalance: "320" },
      pagination: { page: 1, pageSize: 50, total: 1 },
    } });
  });
  await page.goto("/reports/bank-book", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Bank Book" })).toBeVisible();
  await expect(page.getByText("Reports E2E", { exact: true })).toBeVisible();
  await expect(page.getByText(/For the period of/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Date: Current Fiscal Year/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Operating Bank/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Reserve Bank/ })).toBeVisible();
  await page.getByRole("button", { name: "Filter Settings" }).click();
  const filterDialog = page.getByRole("dialog", { name: "Bank Book Filter Settings" });
  await filterDialog.getByRole("button", { name: /1010.*Operating Bank/ }).click();
  await filterDialog.getByLabel("Posted Entry Type").selectOption("receipt");
  await filterDialog.getByRole("button", { name: "Apply", exact: true }).click();
  await expect.poll(() => urls.length).toBeGreaterThan(1);
  const requested = new URL(urls.at(-1)!);
  expect(requested.searchParams.get("accountId")).toBe("bank-1");
  expect(requested.searchParams.get("voucherType")).toBe("receipt");
  await expect(page.getByRole("link", { name: "RC-1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Apply filters" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reset" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Export/ })).toBeVisible();
});
