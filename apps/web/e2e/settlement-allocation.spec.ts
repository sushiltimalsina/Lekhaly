import { expect, test } from "@playwright/test";

test("posted sales invoice allocates a receipt against its outstanding balance", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "E2E Company", onboardingCompleted: true } }));
  await page.route("**/v1/accounts", (route) => route.fulfill({ json: [{ id: "cash-1", code: "1111", name: "Cash", type: "asset", isActive: true, isPostable: true }] }));
  await page.route("**/v1/parties", (route) => route.fulfill({ json: [{ id: "party-1", name: "Acme Customer", type: "customer", receivableAccountId: "ar-1", isActive: true }] }));
  await page.route("**/v1/vouchers?type=receipt**", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/v1/invoices/invoice-1", (route) => route.fulfill({ json: {
    id: "invoice-1", type: "sales", status: "posted", invoiceNumber: "INV-1", invoiceNo: "INV-1",
    voucherId: "voucher-invoice-1", partyId: "party-1", partyName: "Acme Customer", documentCurrency: "NPR",
    date: "2026-12-01T00:00:00.000Z", createdAt: "2026-12-01T00:00:00.000Z", subtotal: "100", vatAmount: "0", total: "100",
    items: [], party: { name: "Acme Customer" }
  } }));
  let allocated = false;
  await page.route("**/v1/vouchers/open-balances?**", (route) => route.fulfill({ json: { data: [
    { id: "voucher-invoice-1", voucherNumber: "INV-1", voucherType: "sales_invoice", documentCurrency: "NPR", remainingAmount: allocated ? "40.00" : "100.00", balanceSide: "debit" },
    { id: "voucher-receipt-1", voucherNumber: "RCP-1", voucherType: "receipt", documentCurrency: "NPR", remainingAmount: allocated ? "0.00" : "60.00", balanceSide: "credit" }
  ] } }));
  await page.route("**/v1/vouchers/voucher-receipt-1/allocations", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: [] });
      return;
    }
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toMatchObject({ targetVoucherId: "voucher-invoice-1", amount: 60 });
    allocated = true;
    await route.fulfill({ status: 201, json: { id: "allocation-1", amount: "60.00" } });
  });

  await page.goto("/sales/invoice-1");
  await expect(page.getByText("Settlement allocation")).toBeVisible();
  await page.getByLabel("Settlement or credit document").selectOption("voucher-receipt-1");
  await page.getByLabel("Allocation amount").fill("60");
  await page.getByRole("button", { name: "Allocate" }).click();
  await expect(page.getByText(/Allocation saved\. The posted cash or bank entry is unchanged/)).toBeVisible();
  await page.getByRole("link", { name: /Create a prefilled receipt draft/ }).click();
  await expect(page).toHaveURL(/\/receipts\/create\?partyId=party-1&amount=40/);
  await expect(page.locator('input[placeholder="0.00"]:enabled').nth(0)).toHaveValue("40.00");
  await expect(page.locator('input[placeholder="0.00"]:enabled').nth(1)).toHaveValue("40.00");
});

test("posted purchase allocates a supplier payment against its payable balance", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "E2E Company", onboardingCompleted: true } }));
  await page.route("**/v1/vouchers/purchase-1", (route) => route.fulfill({ json: {
    id: "purchase-1", voucherType: "purchase", status: "posted", voucherNumber: "PUR-1",
    partyId: "supplier-1", partyName: "Acme Supplier", documentCurrency: "NPR", voucherDate: "2026-12-01T00:00:00.000Z",
    total: "100", lines: [], party: { name: "Acme Supplier" }
  } }));
  let allocated = false;
  await page.route("**/v1/vouchers/open-balances?**", (route) => route.fulfill({ json: { data: [
    { id: "purchase-1", voucherNumber: "PUR-1", voucherType: "purchase", documentCurrency: "NPR", remainingAmount: "100.00", balanceSide: "credit" },
    { id: "supplier-payment-1", voucherNumber: "PAY-1", voucherType: "payment", documentCurrency: "NPR", remainingAmount: "100.00", balanceSide: "debit" }
  ] } }));
  await page.route("**/v1/vouchers/supplier-payment-1/allocations", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: [] });
      return;
    }
    expect(route.request().postDataJSON()).toMatchObject({ targetVoucherId: "purchase-1", amount: 100 });
    allocated = true;
    await route.fulfill({ status: 201, json: { id: "allocation-purchase-1", amount: "100.00" } });
  });
  await page.goto("/purchase/purchase-1");
  await expect(page.getByText("Settlement allocation")).toBeVisible();
  await page.getByLabel("Settlement or credit document").selectOption("supplier-payment-1");
  await page.getByLabel("Allocation amount").fill("100");
  await page.getByRole("button", { name: "Allocate" }).click();
  await expect(page.getByText(/Allocation saved/)).toBeVisible();
  expect(allocated).toBeTruthy();
});
