import { expect, test } from "@playwright/test";

test("customer directory shows live party data and opens a filtered statement", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "E2E Company", onboardingCompleted: true } }));
  await page.route("**/v1/parties?**", (route) => route.fulfill({ json: [{
    id: "party-1", companyId: "company-1", name: "Live Dual Party", type: "both", isActive: true,
    phone: "9800000000", email: "party@example.test", tradeReceivableBalance: "1250.00",
    tradePayableBalance: "450.00", netFinancialExposure: "800.00"
  }] }));
  await page.route("**/v1/parties/party-1", (route) => route.fulfill({ json: {
    id: "party-1", companyId: "company-1", name: "Live Dual Party", type: "both", isActive: true,
    phone: "9800000000", email: "party@example.test", address: "Test address"
  } }));
  await page.route("**/v1/parties/party-1/statement?**", (route) => route.fulfill({ json: {
    partyId: "party-1", partyName: "Live Dual Party", from: null, to: "2026-12-07T00:00:00.000Z",
    receivable: { openingBalance: "0.00", closingBalance: "1250.00" },
    payable: { openingBalance: "0.00", closingBalance: "450.00" }, movements: []
  } }));

  await page.goto("/customers");
  await expect(page.getByText("Live Dual Party")).toBeVisible();
  await expect(page.getByText(/1,250\.00/)).toBeVisible();
  await page.getByRole("button", { name: "View Live Dual Party" }).click();
  await expect(page.getByText("Test address")).toBeVisible();
  await page.getByRole("button", { name: "Statement" }).click();
  await expect(page.getByText(/Trade receivable: opening/)).toBeVisible();
});
