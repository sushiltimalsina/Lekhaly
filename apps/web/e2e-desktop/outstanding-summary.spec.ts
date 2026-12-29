import { expect, test } from "@playwright/test";

const agingReport = {
  asOf: "2026-12-08T00:00:00.000Z",
  receivable: {
    totals: { current: "100", "1_30": "20", "31_60": "30", "61_90": "40", over_90: "15", undated: "10" },
    grossOutstanding: "215", overdue: "105", unagedOpeningBalance: "0", controlBalance: "210", unappliedCreditTotal: "5"
  },
  payable: {
    totals: { current: "40", "1_30": "10", "31_60": "5", "61_90": "0", over_90: "20", undated: "5" },
    grossOutstanding: "80", overdue: "35", unagedOpeningBalance: "0", controlBalance: "77", unappliedCreditTotal: "3"
  },
  advances: { customer: "40", supplier: "12" },
  rows: [{
    partyId: "party-1",
    partyName: "Dual-role Party",
    total: "1000",
    customerAdvanceBalance: "40",
    supplierAdvanceBalance: "12",
    receivable: {
      totals: { current: "100", "1_30": "20", "31_60": "30", "61_90": "40", over_90: "15", undated: "10" },
      grossOutstanding: "215", overdue: "105", unagedOpeningBalance: "0", controlBalance: "210", unappliedCreditTotal: "5"
    },
    payable: {
      totals: { current: "40", "1_30": "10", "31_60": "5", "61_90": "0", over_90: "20", undated: "5" },
      grossOutstanding: "80", overdue: "35", unagedOpeningBalance: "0", controlBalance: "77", unappliedCreditTotal: "3"
    }
  }]
};

test("desktop customer and supplier summaries use separate server balances", async ({ page }) => {
  test.setTimeout(90_000);
  const requestedUrls: string[] = [];
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "outstanding-summary-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "Desktop Outstanding E2E", baseCurrency: "NPR", onboardingCompleted: true }
  }));
  await page.route("**/v1/reports/party-aging**", (route) => {
    requestedUrls.push(route.request().url());
    return route.fulfill({ json: agingReport });
  });

  await page.goto("/reports/receivable-summary", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Receivable Summary" })).toBeVisible();
  await expect(page.getByText("Dual-role Party")).toBeVisible();
  await expect(page.getByText("रु. 215.00").first()).toBeVisible();
  await expect(page.getByText("Customer Advance")).toBeVisible();
  await expect(page.getByText("Total Receivable", { exact: true }).first()).toBeVisible();
  expect(new URL(requestedUrls[0]).searchParams.get("type")).toBeNull();

  await page.goto("/reports/payable-summary", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Payable Summary" })).toBeVisible();
  await expect(page.getByText("Dual-role Party")).toBeVisible();
  await expect(page.getByText("रु. 80.00").first()).toBeVisible();
  await expect(page.getByText("Vendor Advance")).toBeVisible();
  await expect(page.getByText("Total Payable", { exact: true }).first()).toBeVisible();
  expect(new URL(requestedUrls[1]).searchParams.get("type")).toBeNull();
});
