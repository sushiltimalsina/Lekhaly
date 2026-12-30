import { expect, test } from "@playwright/test";

const dayBook = {
  metadata: { companyName: "Ledger Search E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-07-01", to: "2026-07-31" },
  register: "day-book",
  rows: [
    { id: "voucher-1", voucherNumber: "JV-001", voucherType: "journal", accountingDate: "2026-07-03", status: "posted", partyName: "Alpha Party", reversalOfVoucherId: null, debit: "10", credit: "10" },
    { id: "voucher-2", voucherNumber: "JV-002", voucherType: "journal", accountingDate: "2026-07-04", status: "posted", partyName: "Beta Party", reversalOfVoucherId: null, debit: "20", credit: "20" }
  ],
  pagination: { page: 1, pageSize: 50, total: 2 },
  totals: { debit: "500", credit: "450" }
};

test("day-book searches all pages and displays the totals returned for the search", async ({ page }) => {
  const requestUrls: string[] = [];
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "ledger-search-placeholder"));
  await page.route(/\/v1\/auth\/company$/, (route) => route.fulfill({
    json: { id: "company-1", name: "Ledger Search E2E", baseCurrency: "NPR", onboardingCompleted: true }
  }));
  await page.route(/\/v1\/reports\/voucher-registers\/day-book(?:\?.*)?$/, (route) => {
    requestUrls.push(route.request().url());
    const matched = new URL(route.request().url()).searchParams.get("q") === "Beta";
    return route.fulfill({ json: {
      ...dayBook,
      rows: [dayBook.rows[matched ? 1 : 0]],
      pagination: { page: 1, pageSize: 1, total: matched ? 1 : 2 },
      totals: matched ? { debit: "20", credit: "20" } : dayBook.totals
    } });
  });

  const initialResponse = page.waitForResponse((response) =>
    response.url().includes("/v1/reports/voucher-registers/day-book") && response.status() === 200,
  );
  await page.goto("/reports/day-book", { waitUntil: "domcontentloaded" });
  await initialResponse;
  await expect(page.getByRole("heading", { name: "Day Book" })).toBeVisible();
  await expect.poll(() => requestUrls.length).toBeGreaterThan(0);
  await expect(page.getByRole("link", { name: "JV-001", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "JV-002", exact: true })).toHaveCount(0);
  const initialRequestCount = requestUrls.length;
  const searched = page.waitForResponse((response) => new URL(response.url()).searchParams.get("q") === "Beta");
  await page.getByPlaceholder("Search vouchers...").fill("Beta");
  await searched;
  await expect(page.getByRole("link", { name: "JV-002", exact: true })).toHaveAttribute("href", "/vouchers/voucher-2");
  await expect(page.getByRole("link", { name: "JV-001", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open JV-002" })).toContainText("20");
  expect(requestUrls).toHaveLength(initialRequestCount + 1);
  const searchQuery = new URL(requestUrls.at(-1)!).searchParams;
  expect(searchQuery.get("q")).toBe("Beta");
  expect(searchQuery.get("page")).toBe("1");
});

test("day-book export verifies step-up and downloads the server-generated file", async ({ page }) => {
  let exportAttempts = 0;
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "ledger-export-placeholder"));
  await page.route(/\/v1\/auth\/company$/, (route) => route.fulfill({
    json: { id: "company-1", name: "Ledger Search E2E", baseCurrency: "NPR", onboardingCompleted: true }
  }));
  await page.route(/\/v1\/reports\/voucher-registers\/day-book(?:\?.*)?$/, (route) => route.fulfill({ json: dayBook }));
  await page.route(/\/v1\/auth\/step-up$/, async (route) => {
    expect(route.request().postDataJSON()).toEqual({ code: "123456" });
    await route.fulfill({ json: { stepUpToken: "step-up-export-token" } });
  });
  await page.route(/\/v1\/reports\/voucher-registers\/day-book\/export$/, async (route) => {
    exportAttempts += 1;
    if (exportAttempts === 1) {
      await route.fulfill({ status: 403, json: { message: "Step-up required" } });
      return;
    }
    expect(route.request().headers().authorization).toBe("Bearer step-up-export-token");
    expect(route.request().postDataJSON()).toMatchObject({ format: "csv", q: "Alpha" });
    expect(route.request().postDataJSON()).not.toHaveProperty("page");
    expect(route.request().postDataJSON()).not.toHaveProperty("pageSize");
    await route.fulfill({
      json: { fileName: "day-book-2026-07-31.csv", contentType: "text/csv", contentBase64: Buffer.from("Day Book").toString("base64") }
    });
  });

  const initialResponse = page.waitForResponse((response) =>
    response.url().includes("/v1/reports/voucher-registers/day-book") && response.status() === 200,
  );
  await page.goto("/reports/day-book", { waitUntil: "domcontentloaded" });
  await initialResponse;
  await expect(page.getByRole("heading", { name: "Day Book" })).toBeVisible();
  await expect(page.getByRole("link", { name: "JV-001", exact: true })).toBeVisible();
  const applied = page.waitForResponse((response) => new URL(response.url()).searchParams.get("q") === "Alpha");
  await page.getByPlaceholder("Search vouchers...").fill("Alpha");
  await applied;
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByText("CSV", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Verify report export" })).toBeVisible();
  await page.getByLabel("Authenticator code").fill("123456");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Verify and download" }).click();
  expect((await download).suggestedFilename()).toBe("day-book-2026-07-31.csv");
  expect(exportAttempts).toBe(2);
});
