import { expect, test } from "@playwright/test";

test("desktop receipt editor sends a balanced customer settlement draft", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "E2E Company", onboardingCompleted: true } }));
  await page.route("**/v1/accounts", (route) => route.fulfill({ json: [
    { id: "cash-1", code: "1111", name: "Cash in Hand", type: "asset", isActive: true, isPostable: true },
    { id: "ar-1", code: "1121", name: "Accounts Receivable", type: "asset", controlPurpose: "trade_receivable", isActive: true, isPostable: true }
  ] }));
  await page.route("**/v1/parties", (route) => route.fulfill({ json: [
    { id: "party-1", name: "Acme Customer", type: "customer", receivableAccountId: "ar-1", isActive: true }
  ] }));
  await page.route("**/v1/vouchers?**", (route) => route.fulfill({ json: { items: [] } }));

  let savedDraft: Record<string, any> | undefined;
  await page.route("**/v1/vouchers/draft", async (route) => {
    savedDraft = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { id: "receipt-draft-1", voucherNumber: "RCP-1", status: "draft" } });
  });
  await page.route("**/v1/vouchers/receipt-draft-1", (route) => route.fulfill({ json: {
    id: "receipt-draft-1", voucherType: "receipt", voucherNumber: "RCP-1", status: "draft", voucherDate: "2026-12-07",
    memo: "", lines: []
  } }));

  await page.goto("/receipts/create", { waitUntil: "domcontentloaded" });
  const accountSelectors = page.getByRole("button", { name: "Search Ledger..." });
  await accountSelectors.nth(0).click();
  await page.getByPlaceholder("Type to search…").fill("Cash in Hand");
  await page.getByText("Cash in Hand", { exact: true }).click();
  await accountSelectors.first().click();
  await page.getByPlaceholder("Type to search…").fill("Acme Customer");
  await page.getByText("Acme Customer", { exact: true }).click();
  const amounts = page.locator("tbody input[type=number]:enabled");
  await amounts.nth(0).fill("100");
  await amounts.nth(1).fill("100");

  await page.getByRole("button", { name: "Save Draft" }).click();
  await expect(page).toHaveURL(/\/receipts\/create\?id=receipt-draft-1$/);
  expect(savedDraft).toMatchObject({
    voucherType: "receipt",
    lines: expect.arrayContaining([
      expect.objectContaining({ accountId: "cash-1", debit: 100 }),
      expect.objectContaining({ partyId: "party-1", accountId: "ar-1", credit: 100 })
    ])
  });
});

test("desktop payment editor sends a balanced supplier settlement draft", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "E2E Company", onboardingCompleted: true } }));
  await page.route("**/v1/accounts", (route) => route.fulfill({ json: [
    { id: "cash-1", code: "1111", name: "Cash in Hand", type: "asset", isActive: true, isPostable: true },
    { id: "ap-1", code: "3111", name: "Accounts Payable", type: "liability", controlPurpose: "trade_payable", isActive: true, isPostable: true }
  ] }));
  await page.route("**/v1/parties", (route) => route.fulfill({ json: [
    { id: "party-2", name: "Acme Supplier", type: "supplier", payableAccountId: "ap-1", isActive: true }
  ] }));
  await page.route("**/v1/vouchers?**", (route) => route.fulfill({ json: { items: [] } }));

  let savedDraft: Record<string, any> | undefined;
  await page.route("**/v1/vouchers/draft", async (route) => {
    savedDraft = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { id: "payment-draft-1", voucherNumber: "PAY-1", status: "draft" } });
  });

  await page.goto("/payments/create", { waitUntil: "domcontentloaded" });
  const ledgerSelectors = page.getByRole("button", { name: "Search Ledger..." });
  await ledgerSelectors.first().click();
  await page.getByPlaceholder("Type to search…").fill("Acme Supplier");
  await page.getByText("Acme Supplier", { exact: true }).click();
  await ledgerSelectors.first().click();
  await page.getByPlaceholder("Type to search…").fill("Cash in Hand");
  await page.getByText("Cash in Hand", { exact: true }).click();
  const amounts = page.locator("tbody input[type=number]:enabled");
  await amounts.nth(0).fill("80");
  await amounts.nth(1).fill("80");

  await page.getByRole("button", { name: "Save Draft" }).click();
  await expect(page).toHaveURL(/\/payments\/create\?id=payment-draft-1$/);
  expect(savedDraft).toMatchObject({
    voucherType: "payment",
    lines: expect.arrayContaining([
      expect.objectContaining({ partyId: "party-2", accountId: "ap-1", debit: 80 }),
      expect.objectContaining({ accountId: "cash-1", credit: 80 })
    ])
  });
});
