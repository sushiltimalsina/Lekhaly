import { expect, test } from "@playwright/test";

test("receipt editor saves a balanced cash plus bank mixed tender", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "E2E Company", onboardingCompleted: true } }));
  await page.route("**/v1/accounts", (route) => route.fulfill({ json: [
    { id: "cash-1", code: "1111", name: "Cash in Hand", type: "asset", isActive: true, isPostable: true },
    { id: "bank-1", code: "1112", name: "Bank", type: "asset", isActive: true, isPostable: true },
    { id: "ar-1", code: "1121", name: "Accounts Receivable", type: "asset", controlPurpose: "trade_receivable", isActive: true, isPostable: true }
  ] }));
  await page.route("**/v1/parties", (route) => route.fulfill({ json: [{ id: "party-1", name: "Acme Customer", type: "customer", receivableAccountId: "ar-1", isActive: true }] }));
  await page.route("**/v1/vouchers?type=receipt**", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/v1/vouchers/next-number**", (route) => route.fulfill({ json: { preview: "RCP-0001" } }));
  await page.goto("/receipts/create?partyId=party-1&amount=100");
  await expect(page.getByText("Acme Customer")).toBeVisible();
  const amountFields = page.locator('input[placeholder="0.00"]:enabled');
  await expect(amountFields.nth(0)).toHaveValue("100");
  await amountFields.nth(0).fill("40");
  await page.getByRole("button", { name: "Add New Row" }).click();
  const ledgers = page.getByRole("button", { name: /Search Ledger/ });
  await ledgers.nth(0).click();
  await page.getByPlaceholder("Type to search…").fill("Cash in Hand");
  await page.getByText("Cash in Hand", { exact: true }).click();
  await ledgers.last().click();
  await page.getByPlaceholder("Type to search…").fill("Bank");
  await page.getByText("Bank", { exact: true }).click({ force: true });
  const activeAmounts = page.locator('input[placeholder="0.00"]:enabled');
  await activeAmounts.nth(2).fill("60");
  await expect(page.getByText("BALANCED", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cash in Hand" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bank" })).toBeVisible();
  await expect(activeAmounts.nth(0)).toHaveValue("40");
  await expect(activeAmounts.nth(1)).toHaveValue("100");
  await expect(activeAmounts.nth(2)).toHaveValue("60");
});
