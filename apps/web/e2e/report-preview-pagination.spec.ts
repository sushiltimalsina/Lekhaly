import { expect, test, type Page, type Route } from "@playwright/test";

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET, OPTIONS"
};

async function mockPagedReport(page: Page, path: string, build: (pageNumber: number) => object) {
  const requests: URL[] = [];
  await page.route(`**/v1/${path}*`, async (route: Route) => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: corsHeaders });
    }
    const url = new URL(route.request().url());
    requests.push(url);
    const pageNumber = Number(url.searchParams.get("page") ?? "1");
    return route.fulfill({ json: build(pageNumber), headers: corsHeaders });
  });
  return requests;
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "report-pagination-token"));
});

test("Sales Profitability preview pages through results and retains the search filter", async ({ page }) => {
  const requests = await mockPagedReport(page, "reports/sales/profitability", (pageNumber) => ({
    metadata: { companyName: "Pagination E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: null, to: null },
    report: "profitability",
    incompleteDocuments: 0,
    rows: [{
      voucherId: `sales-voucher-${pageNumber}`, voucherNumber: `SALE-PAGE-${pageNumber}`,
      accountingDate: "2026-07-01", party: { id: "customer-1", name: "Searchable Customer" },
      currency: "NPR", grossSales: "100", returns: "0", postedRevenue: "100",
      postedCostOfSales: "60", grossProfit: "40"
    }],
    pagination: { page: pageNumber, pageSize: 100, total: 101 },
    totalsByCurrency: [{ currency: "NPR", grossProfit: "40", missingCostDocuments: 0 }]
  }));

  await page.goto("/reports/sales-profitability", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("SALE-PAGE-1")).toBeVisible();
  await expect(page.getByLabel("Report pagination")).toContainText("Page 1 of 2");
  await page.getByPlaceholder("Search invoices, vouchers, or customers...").fill("needle");
  await expect.poll(() => requests.some((request) => request.searchParams.get("q") === "needle")).toBe(true);
  await expect(page.getByLabel("Report pagination")).toContainText("Page 1 of 2");
  await page.getByLabel("Report pagination").getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("SALE-PAGE-2")).toBeVisible();
  await expect(page.getByLabel("Report pagination")).toContainText(/Rows 101.*101 of 101/);
  expect(requests.at(-1)?.searchParams.get("page")).toBe("2");
  expect(requests.at(-1)?.searchParams.get("q")).toBe("needle");
  const saleVoucher = page.getByRole("button", { name: "SALE-PAGE-2" });
  await expect(saleVoucher).toBeVisible();
  await Promise.all([page.waitForURL("**/vouchers/sales-voucher-2"), saleVoucher.click()]);
});

test("Foreign Currency preview pages through results and retains the search filter", async ({ page }) => {
  const requests = await mockPagedReport(page, "reports/voucher-registers/foreign-currency", (pageNumber) => ({
    metadata: { companyName: "Pagination E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: null, to: null },
    register: "foreign-currency",
    pagination: { page: pageNumber, pageSize: 100, total: 101 },
    rows: [{
      id: `fx-voucher-${pageNumber}`, voucherNumber: `FX-PAGE-${pageNumber}`,
      voucherType: "receipt", accountingDate: "2026-07-01", status: "posted",
      partyName: "Searchable Customer", documentCurrency: "USD", documentExchangeRate: "133.5",
      debit: "100", credit: "0", memo: "Foreign receipt"
    }],
    totals: { debit: "100", credit: "0" }
  }));

  await page.goto("/reports/foreign-currency", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("FX-PAGE-1")).toBeVisible();
  await expect(page.getByLabel("Report pagination")).toContainText("Page 1 of 2");
  await page.getByPlaceholder("Search voucher, party, or reference...").fill("needle");
  await expect.poll(() => requests.some((request) => request.searchParams.get("q") === "needle")).toBe(true);
  await page.getByLabel("Report pagination").getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("FX-PAGE-2")).toBeVisible();
  await expect(page.getByLabel("Report pagination")).toContainText(/Rows 101.*101 of 101/);
  expect(requests.at(-1)?.searchParams.get("page")).toBe("2");
  expect(requests.at(-1)?.searchParams.get("q")).toBe("needle");
  const fxVoucher = page.getByRole("button", { name: "FX-PAGE-2" });
  await expect(fxVoucher).toBeVisible();
  await Promise.all([page.waitForURL("**/vouchers/fx-voucher-2"), fxVoucher.click()]);
});
