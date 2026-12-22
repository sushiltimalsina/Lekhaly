import { expect, test } from "@playwright/test";

test("unposted voucher register is read-only and does not show posted totals", async ({ page }) => {
  const requests: URL[] = [];
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "voucher-register-placeholder"));
  await page.route(/\/v1\/auth\/company$/, (route) => route.fulfill({
    json: { id: "company-1", name: "Register E2E", baseCurrency: "NPR", onboardingCompleted: true }
  }));
  await page.route(/\/v1\/reports\/voucher-registers\/unposted(?:\?.*)?$/, (route) => {
    requests.push(new URL(route.request().url()));
    return route.fulfill({ json: {
      metadata: { companyName: "Register E2E", currency: "NPR", timezone: "Asia/Kathmandu", from: "2026-07-01", to: "2027-06-30" },
      register: "unposted",
      rows: [{ id: "draft-1", voucherNumber: "Draft-RV#1", voucherType: "receipt", accountingDate: "2026-07-02", status: "draft", partyName: "Alpha Party", reversalOfVoucherId: null, debit: "100", credit: "100" }],
      pagination: { page: 1, pageSize: 50, total: 1 }, totals: null
    } });
  });

  await page.goto("/reports/voucher-registers/unposted", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Unposted Vouchers" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Draft-RV#1", exact: true })).toHaveAttribute("href", "/vouchers/draft-1");
  await expect(page.getByText("Draft and pending-post vouchers · Excluded from posted financial totals")).toBeVisible();
  await expect(page.getByText("Period Debit", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Period Credit", { exact: true })).toHaveCount(0);
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.at(-1)?.pathname).toBe("/v1/reports/voucher-registers/unposted");
});
