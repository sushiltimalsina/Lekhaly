import { expect, test } from "@playwright/test";

const dayBook = {
  metadata: { companyName: "Desktop Ledger Search E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-07-01", to: "2026-07-31" },
  register: "day-book",
  rows: [
    { id: "voucher-1", voucherNumber: "JV-001", voucherType: "journal", accountingDate: "2026-07-03", status: "posted", partyName: "Alpha Party", reversalOfVoucherId: null, debit: "10", credit: "10" },
    { id: "voucher-2", voucherNumber: "JV-002", voucherType: "journal", accountingDate: "2026-07-04", status: "posted", partyName: "Beta Party", reversalOfVoucherId: null, debit: "20", credit: "20" }
  ],
  pagination: { page: 1, pageSize: 50, total: 2 },
  totals: { debit: "500", credit: "450" }
};

test("desktop day-book search filters the displayed page without changing server totals", async ({ page }) => {
  test.setTimeout(90_000);
  const requestUrls: string[] = [];
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "ledger-search-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "Desktop Ledger Search E2E", baseCurrency: "NPR", onboardingCompleted: true }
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
