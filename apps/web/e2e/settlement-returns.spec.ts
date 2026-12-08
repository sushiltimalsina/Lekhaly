import { expect, Page, test } from "@playwright/test";

async function stubSession(page: Page) {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "E2E Company", onboardingCompleted: true } }));
}

async function stubAllocation(page: Page, targetId: string, targetType: string, sourceId: string, sourceType: string) {
  let allocated = false;
  await page.route("**/v1/vouchers/open-balances?**", (route) => route.fulfill({ json: { data: [
    { id: targetId, voucherNumber: "RET-1", voucherType: targetType, documentCurrency: "NPR", remainingAmount: "75.00", balanceSide: targetType === "sales_return" ? "credit" : "debit" },
    { id: sourceId, voucherNumber: sourceType === "payment" ? "PAY-1" : "RCP-1", voucherType: sourceType, documentCurrency: "NPR", remainingAmount: "75.00", balanceSide: "debit" }
  ] } }));
  await page.route(`**/v1/vouchers/${sourceId}/allocations`, async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: [] });
      return;
    }
    expect(route.request().postDataJSON()).toMatchObject({ targetVoucherId: targetId, amount: 75 });
    allocated = true;
    await route.fulfill({ status: 201, json: { id: "allocation-return-1", amount: "75.00" } });
  });
  return () => allocated;
}

test("sales return credit allocates to a supplier refund payment", async ({ page }) => {
  await stubSession(page);
  await page.route("**/v1/invoices/sales-return-1", (route) => route.fulfill({ json: {
    id: "sales-return-1", type: "sales_return", status: "posted", invoiceNumber: "SR-1", voucherId: "sales-return-1",
    partyId: "party-1", partyName: "Acme Customer", documentCurrency: "NPR", createdAt: "2026-12-01T00:00:00.000Z",
    subtotal: "75", vatAmount: "0", total: "75", items: [], party: { name: "Acme Customer" }
  } }));
  const allocated = await stubAllocation(page, "sales-return-1", "sales_return", "refund-payment-1", "payment");
  await page.goto("/sales-return/sales-return-1");
  await expect(page.getByText("Settlement allocation")).toBeVisible();
  await page.getByLabel("Settlement or credit document").selectOption("refund-payment-1");
  await page.getByLabel("Allocation amount").fill("75");
  await page.getByRole("button", { name: "Allocate" }).click();
  await expect(page.getByText(/Allocation saved/)).toBeVisible();
  expect(allocated()).toBeTruthy();
});

test("purchase return debit allocates to a customer refund receipt", async ({ page }) => {
  await stubSession(page);
  await page.route("**/v1/vouchers/purchase-return-1", (route) => route.fulfill({ json: {
    id: "purchase-return-1", voucherType: "purchase_return", status: "posted", voucherNumber: "PR-1",
    partyId: "party-1", partyName: "Acme Supplier", documentCurrency: "NPR", voucherDate: "2026-12-01T00:00:00.000Z",
    total: "75", lines: [], party: { name: "Acme Supplier" }
  } }));
  const allocated = await stubAllocation(page, "purchase-return-1", "purchase_return", "refund-receipt-1", "receipt");
  await page.goto("/purchase-return/purchase-return-1");
  await expect(page.getByText("Settlement allocation")).toBeVisible();
  await page.getByLabel("Settlement or credit document").selectOption("refund-receipt-1");
  await page.getByLabel("Allocation amount").fill("75");
  await page.getByRole("button", { name: "Allocate" }).click();
  await expect(page.getByText(/Allocation saved/)).toBeVisible();
  expect(allocated()).toBeTruthy();
});

test("customer sales credit allocates against an open sales invoice", async ({ page }) => {
  await stubSession(page);
  await page.route("**/v1/invoices/customer-credit-invoice", (route) => route.fulfill({ json: {
    id: "customer-credit-invoice", type: "sales", status: "posted", invoiceNumber: "INV-2", voucherId: "customer-credit-invoice",
    partyId: "party-1", partyName: "Acme Customer", documentCurrency: "NPR", createdAt: "2026-12-01T00:00:00.000Z",
    subtotal: "125", vatAmount: "0", total: "125", items: [], party: { name: "Acme Customer" }
  } }));
  const allocated = await stubAllocation(page, "customer-credit-invoice", "sales_invoice", "customer-credit-note", "sales_return");
  await page.goto("/sales/customer-credit-invoice");
  await expect(page.getByText("Settlement allocation")).toBeVisible();
  await page.getByLabel("Settlement or credit document").selectOption("customer-credit-note");
  await page.getByLabel("Allocation amount").fill("75");
  await page.getByRole("button", { name: "Allocate" }).click();
  await expect(page.getByText(/Allocation saved/)).toBeVisible();
  expect(allocated()).toBeTruthy();
});

test("supplier purchase credit allocates against an open purchase", async ({ page }) => {
  await stubSession(page);
  await page.route("**/v1/vouchers/supplier-credit-purchase", (route) => route.fulfill({ json: {
    id: "supplier-credit-purchase", voucherType: "purchase", status: "posted", voucherNumber: "PUR-2",
    partyId: "party-1", partyName: "Acme Supplier", documentCurrency: "NPR", voucherDate: "2026-12-01T00:00:00.000Z",
    total: "125", lines: [], party: { name: "Acme Supplier" }
  } }));
  const allocated = await stubAllocation(page, "supplier-credit-purchase", "purchase", "supplier-credit-note", "purchase_return");
  await page.goto("/purchase/supplier-credit-purchase");
  await expect(page.getByText("Settlement allocation")).toBeVisible();
  await page.getByLabel("Settlement or credit document").selectOption("supplier-credit-note");
  await page.getByLabel("Allocation amount").fill("75");
  await page.getByRole("button", { name: "Allocate" }).click();
  await expect(page.getByText(/Allocation saved/)).toBeVisible();
  expect(allocated()).toBeTruthy();
});
