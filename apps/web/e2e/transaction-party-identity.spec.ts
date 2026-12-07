import { expect, test } from "@playwright/test";

const sourceParty = {
  id: "identity-party", name: "Dual Tax Party", address: "42 Test Road",
  panNumber: "111111111", vatNumber: "222222222",
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "E2E Company", onboardingCompleted: true } }));
  await page.route("**/v1/fiscal-sessions/active", (route) => route.fulfill({ status: 404, json: { message: "No active session" } }));
  await page.route("**/v1/inventory/settings", (route) => route.fulfill({ json: { inventoryTrackingEnabled: false } }));
  await page.route("**/v1/warehouses?**", (route) => route.fulfill({ json: [] }));
});

test("sales return header shows both PAN and VAT from the original customer", async ({ page }) => {
  const source = { id: "sales-source", type: "sales", status: "posted", invoiceNo: "INV-1", party: sourceParty, items: [] };
  await page.route("**/v1/invoices?**", (route) => route.fulfill({ json: [source] }));
  await page.route("**/v1/invoices/sales-source", (route) => route.fulfill({ json: source }));

  await page.goto("/sales-return/create");
  await page.getByLabel("Original sales invoice").selectOption("sales-source");
  await expect(page.getByText("PAN 111111111")).toBeVisible();
  await expect(page.getByText("VAT 222222222")).toBeVisible();
  await expect(page.getByText("42 Test Road")).toBeVisible();
});

test("purchase return header shows both PAN and VAT from the original supplier", async ({ page }) => {
  const source = { id: "purchase-source", voucherType: "purchase", status: "posted", voucherNumber: "PUR-1", party: sourceParty, lines: [] };
  await page.route("**/v1/vouchers?**", (route) => route.fulfill({ json: [source] }));
  await page.route("**/v1/vouchers/purchase-source", (route) => route.fulfill({ json: source }));

  await page.goto("/purchase-return/create");
  await page.getByLabel("Original purchase invoice").selectOption("purchase-source");
  await expect(page.getByText("PAN 111111111")).toBeVisible();
  await expect(page.getByText("VAT 222222222")).toBeVisible();
  await expect(page.getByText("42 Test Road")).toBeVisible();
});
