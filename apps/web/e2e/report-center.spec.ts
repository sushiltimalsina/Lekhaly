import { expect, test } from "@playwright/test";

test.setTimeout(120_000);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "report-center-placeholder"));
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
  await expect(page.getByRole("heading", { name: "Fixed Assets" })).toBeVisible();

  await page.getByRole("button", { name: "Add Trial Balance to favorites" }).click();
  await expect(page.getByRole("button", { name: "Remove Trial Balance from favorites" })).toHaveAttribute("aria-pressed", "true");
  await page.reload({ waitUntil: "domcontentloaded" });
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
  let requests = 0;
  await page.route("**/v1/reports/cash-flow**", async (route) => {
    requests += 1;
    if (requests === 1) {
      await route.fulfill({ status: 503, json: { message: "Report service temporarily unavailable." } });
      return;
    }
    await route.fulfill({
      json: {
        method: "direct",
        metadata: { companyName: "Reports E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-07-01", to: "2027-06-30" },
        openingCash: "100", netMovement: "34.75", classifiedNetMovement: "25.75", closingCash: "134.75",
        reconciliationDifference: "0", exceptionCount: 1, internalTransferCount: 1,
        totals: { operating: "41.25", investing: "-15.5", financing: "0", unclassified: "9", openingAdjustment: "0" },
        rows: [{
          voucherId: "voucher-1", voucherNumber: "JV-1", voucherType: "journal", accountingDate: "2026-07-02",
          reversalOfVoucherId: null, netCash: "9", allocations: [{ category: "unclassified", amount: "9" }],
          exception: "One or more counterpart accounts lack an activity classification",
        }],
        pagination: { page: 1, pageSize: 50, total: 1 },
        comparison: null,
      },
    });
  });
  await page.goto("/reports/cash-flow", { waitUntil: "domcontentloaded" });
  await expect(page.locator('section[role="alert"]')).toContainText("Report service temporarily unavailable.");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText(/NPR 134\.75/)).toBeVisible();
  await expect(page.getByText(/classification exception/)).toBeVisible();
  await expect(page.getByText(/lack an activity classification/)).toBeVisible();
  await expect(page.getByText("254000")).toHaveCount(0);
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
  await page.goto("/reports/sales-register", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Sales Register" })).toBeVisible();
  await expect(page.getByText("NPR 100", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("NPR 40", { exact: false }).first()).toBeVisible();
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
        documentExchangeRate: "133", purchases: "1330", returns: "0",
        recoverableVat: "172.9", nonRecoverableVat: "0",
      }],
      pagination: { page: 1, pageSize: 50, total: 1 },
      totals: { purchases: "1330", returns: "0", recoverableVat: "172.9", nonRecoverableVat: "0", netItemCost: "1330" },
    },
  }));
  await page.goto("/reports/purchase-register", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Purchase Register" })).toBeVisible();
  await expect(page.getByText("Example Supplier")).toBeVisible();
  await expect(page.getByText("NPR 1,330", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("NPR 172.9", { exact: false }).first()).toBeVisible();
});

test("sales return register uses the dedicated return report response", async ({ page }) => {
  await page.route("**/v1/reports/sales/returns**", (route) => route.fulfill({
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
  }));
  await page.goto("/reports/sales-return-register", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Sales Return Register" })).toBeVisible();
  await expect(page.getByText("CN-1")).toBeVisible();
  await expect(page.getByText("Sales returns · NPR")).toBeVisible();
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
        documentExchangeRate: "133", purchases: "0", returns: "1330",
        recoverableVat: "172.9", nonRecoverableVat: "0",
      }],
      pagination: { page: 1, pageSize: 50, total: 1 },
      totals: { purchases: "0", returns: "1330", recoverableVat: "172.9", nonRecoverableVat: "0", netItemCost: "-1330" },
    },
  }));
  await page.goto("/reports/purchase-return-register", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Purchase Return Register" })).toBeVisible();
  await expect(page.getByText("SCN-1")).toBeVisible();
  await expect(page.getByText("NPR 1,330", { exact: false }).first()).toBeVisible();
});
