import { expect, test } from "@playwright/test";

test("desktop bank book filters and displays separate bank balances", async ({ page }) => {
  test.setTimeout(90_000);
  const requests: string[] = [];
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "bank-book-placeholder"));
  await page.route(/\/v1\/auth\/company$/, (route) => route.fulfill({ json: { id: "company-1", name: "Desktop Bank Book", onboardingCompleted: true } }));
  await page.route(/\/v1\/reports\/ledger-books\/bank(?:\?.*)?$/, (route) => {
    requests.push(route.request().url());
    return route.fulfill({ json: {
      book: "bank", metadata: { companyName: "Desktop Bank Book", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-06-01", to: "2026-06-30" },
      bankAccounts: [{ id: "bank-1", code: "1010", name: "Operating Bank", isActive: true }],
      fiscalSessions: [{ id: "fy-1", name: "FY 2026", startDate: "2026-01-01", endDate: "2026-12-31", isLocked: false }],
      accountSummaries: [{ id: "bank-1", code: "1010", name: "Operating Bank", isActive: true, openingBalance: "100", debit: "50", credit: "20", closingBalance: "130" }],
      rows: [{ id: "line-1", account: { id: "bank-1", code: "1010", name: "Operating Bank" }, debit: "50", credit: "0", runningBalance: "150", party: null, source: { id: "voucher-1", voucherNumber: "RC-1", voucherType: "receipt", accountingDate: "2026-06-12", status: "posted", partyName: null, referenceNo: "REF-1", memo: "Deposit", reversalOfVoucherId: null } }],
      totals: { openingBalance: "100", debit: "50", credit: "20", closingBalance: "130" }, pagination: { page: 1, pageSize: 50, total: 1 }
    } });
  });
  await page.goto("/reports/bank-book", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Bank Book" })).toBeVisible();
  await expect(page.getByText("Desktop Bank Book", { exact: true })).toBeVisible();
  await expect(page.getByText("Total Opening Balance:", { exact: false })).toBeVisible();
  await expect(page.getByText(/100\.00 Dr/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "RC-1" })).toHaveAttribute("href", "/vouchers/view/voucher-1");
  await page.getByRole("button", { name: "Filter Settings" }).click();
  const settings = page.getByRole("dialog", { name: "Bank Book Filter Settings" });
  await settings.getByLabel("Posted Entry Type").selectOption("receipt");
  await settings.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByLabel("Sort by")).toHaveCount(0);
  await expect.poll(() => requests.length).toBeGreaterThan(1);
  expect(new URL(requests.at(-1)!).searchParams.get("voucherType")).toBe("receipt");
  await expect(page.getByRole("button", { name: /Export/ })).toBeVisible();
});
