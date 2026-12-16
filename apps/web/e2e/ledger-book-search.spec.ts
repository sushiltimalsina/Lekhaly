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

test("day-book search filters the displayed page without changing server totals", async ({ page }) => {
  const requestUrls: string[] = [];
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "ledger-search-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "Ledger Search E2E", baseCurrency: "NPR", onboardingCompleted: true }
  }));
  await page.route("**/v1/reports/voucher-registers/day-book**", (route) => {
    requestUrls.push(route.request().url());
    return route.fulfill({ json: dayBook });
  });

  await page.goto("/reports/day-book", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Day Book" })).toBeVisible();
  await expect(page.getByRole("link", { name: "JV-001" })).toBeVisible();
  await expect(page.getByRole("link", { name: "JV-002" })).toBeVisible();
  const initialRequestCount = requestUrls.length;
  await page.getByRole("searchbox", { name: "Search this page" }).fill("Alpha");
  await expect(page.getByRole("link", { name: "JV-001" })).toBeVisible();
  await expect(page.getByRole("link", { name: "JV-002" })).toHaveCount(0);
  await expect(page.getByText("NPR 500")).toBeVisible();
  await expect(page.getByText("NPR 450")).toBeVisible();
  expect(requestUrls.length).toBe(initialRequestCount);
  expect(requestUrls.every((url) => !new URL(url).searchParams.has("search"))).toBe(true);
});

test("day-book export verifies step-up and downloads the server-generated file", async ({ page }) => {
  let exportAttempts = 0;
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "ledger-export-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "Ledger Search E2E", baseCurrency: "NPR", onboardingCompleted: true }
  }));
  await page.route("**/v1/reports/voucher-registers/day-book?*", (route) => route.fulfill({ json: dayBook }));
  await page.route("**/v1/auth/step-up", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ code: "123456" });
    await route.fulfill({ json: { stepUpToken: "step-up-export-token" } });
  });
  await page.route("**/v1/reports/voucher-registers/day-book/export", async (route) => {
    exportAttempts += 1;
    if (exportAttempts === 1) {
      await route.fulfill({ status: 403, json: { message: "Step-up required" } });
      return;
    }
    expect(route.request().headers().authorization).toBe("Bearer step-up-export-token");
    expect(route.request().postDataJSON()).toEqual({ format: "csv" });
    await route.fulfill({
      json: { fileName: "day-book-2026-07-31.csv", contentType: "text/csv", contentBase64: Buffer.from("Day Book").toString("base64") }
    });
  });

  await page.goto("/reports/day-book", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Day Book" })).toBeVisible();
  await page.getByRole("button", { name: "Export CSV" }).click();
  await expect(page.getByRole("heading", { name: "Verify report export" })).toBeVisible();
  await page.getByLabel("Authenticator code").fill("123456");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Verify and download" }).click();
  expect((await download).suggestedFilename()).toBe("day-book-2026-07-31.csv");
  expect(exportAttempts).toBe(2);
});
