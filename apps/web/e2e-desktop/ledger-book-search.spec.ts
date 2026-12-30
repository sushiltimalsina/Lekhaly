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

test("desktop day-book searches all pages and displays the totals returned for the search", async ({ page }) => {
  test.setTimeout(90_000);
  const requestUrls: string[] = [];
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "ledger-search-placeholder"));
  await page.route(/\/v1\/auth\/company$/, (route) => route.fulfill({
    json: { id: "company-1", name: "Desktop Ledger Search E2E", baseCurrency: "NPR", onboardingCompleted: true }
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
  await expect(page.getByRole("link", { name: "JV-001", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "JV-002", exact: true })).toHaveCount(0);
  const initialRequestCount = requestUrls.length;
  const searchResponse = page.waitForResponse((response) => new URL(response.url()).searchParams.get("q") === "Beta");
  await page.getByPlaceholder("Search vouchers...").fill("Beta");
  await searchResponse;
  await expect(page.getByRole("link", { name: "JV-002", exact: true })).toHaveAttribute("href", "/vouchers/view/voucher-2");
  await expect(page.getByRole("link", { name: "JV-001", exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Day Book totals" }).getByText(/20/).first()).toBeVisible();
  expect(requestUrls).toHaveLength(initialRequestCount + 1);
  const searchQuery = new URL(requestUrls.at(-1)!).searchParams;
  expect(searchQuery.get("q")).toBe("Beta");
  expect(searchQuery.get("page")).toBe("1");
});
