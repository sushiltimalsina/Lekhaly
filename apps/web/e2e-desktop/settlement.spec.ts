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

test("desktop posts a receipt and allocates it to an open sales invoice", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "E2E Company", onboardingCompleted: true } }));
  let posted = false;
  await page.route("**/v1/vouchers/receipt-1", (route) => route.fulfill({ json: {
    id: "receipt-1", voucherType: "receipt", voucherNumber: "RCP-1", status: posted ? "posted" : "draft",
    partyId: "party-1", voucherDate: "2026-12-07T00:00:00.000Z", documentCurrency: "NPR", lines: []
  } }));
  await page.route("**/v1/vouchers/receipt-1/preview", (route) => route.fulfill({ json: { lines: [], totalDebit: 40, totalCredit: 40 } }));
  await page.route("**/v1/vouchers/receipt-1/attachments", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/vouchers/receipt-1/post", async (route) => {
    posted = true;
    await route.fulfill({ json: { id: "receipt-1", status: "posted" } });
  });
  let paymentPosted = false;
  await page.route("**/v1/vouchers/payment-1", (route) => route.fulfill({ json: {
    id: "payment-1", voucherType: "payment", voucherNumber: "PAY-1", status: paymentPosted ? "posted" : "draft",
    partyId: "party-2", voucherDate: "2026-12-07T00:00:00.000Z", documentCurrency: "NPR", lines: []
  } }));
  await page.route("**/v1/vouchers/payment-1/preview", (route) => route.fulfill({ json: { lines: [], totalDebit: 60, totalCredit: 60 } }));
  await page.route("**/v1/vouchers/payment-1/attachments", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/vouchers/payment-1/post", async (route) => {
    paymentPosted = true;
    await route.fulfill({ json: { id: "payment-1", status: "posted" } });
  });

  await page.goto("/vouchers/view/receipt-1", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Post Voucher" }).click();
  await page.getByRole("button", { name: "Confirm & Post" }).click();
  await expect.poll(() => posted).toBeTruthy();
  await expect(page.getByRole("button", { name: "Post Voucher" })).toHaveCount(0);

  await page.route("**/v1/invoices/invoice-1", (route) => route.fulfill({ json: {
    id: "invoice-1", type: "sales", status: "posted", invoiceNumber: "INV-1", voucherId: "sales-voucher-1",
    partyId: "party-1", partyName: "Acme Customer", documentCurrency: "NPR", date: "2026-12-01T00:00:00.000Z",
    subtotal: "100", vatAmount: "0", total: "100", items: [], party: { name: "Acme Customer" }
  } }));
  await page.route("**/v1/vouchers/open-balances?**", (route) => {
    const partyId = new URL(route.request().url()).searchParams.get("partyId");
    const data = partyId === "party-2" ? [
      { id: "purchase-1", voucherNumber: "PUR-1", voucherType: "purchase", documentCurrency: "NPR", remainingAmount: "90.00", balanceSide: "credit" },
      { id: "payment-1", voucherNumber: "PAY-1", voucherType: "payment", documentCurrency: "NPR", remainingAmount: "60.00", balanceSide: "debit" }
    ] : [
      { id: "sales-voucher-1", voucherNumber: "INV-1", voucherType: "sales_invoice", documentCurrency: "NPR", remainingAmount: "100.00", balanceSide: "debit" },
      { id: "receipt-1", voucherNumber: "RCP-1", voucherType: "receipt", documentCurrency: "NPR", remainingAmount: "40.00", balanceSide: "credit" }
    ];
    return route.fulfill({ json: { data } });
  });
  let allocated = false;
  await page.route("**/v1/vouchers/receipt-1/allocations", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ targetVoucherId: "sales-voucher-1", amount: 40 });
    allocated = true;
    await route.fulfill({ status: 201, json: { id: "allocation-1", amount: "40.00" } });
  });

  await page.goto("/sales/view/invoice-1", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Settlement allocation")).toBeVisible();
  await page.getByLabel("Settlement or credit document").selectOption("receipt-1");
  await page.getByLabel("Allocation amount").fill("40");
  await page.getByRole("button", { name: "Allocate" }).click();
  await expect(page.getByText(/Allocation saved/)).toBeVisible();
  expect(allocated).toBeTruthy();

  await page.goto("/vouchers/view/payment-1", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Post Voucher" }).click();
  await page.getByRole("button", { name: "Confirm & Post" }).click();
  await expect.poll(() => paymentPosted).toBeTruthy();
  await expect(page.getByRole("button", { name: "Post Voucher" })).toHaveCount(0);
  await page.route("**/v1/vouchers/purchase-1", (route) => route.fulfill({ json: {
    id: "purchase-1", voucherType: "purchase", voucherNumber: "PUR-1", status: "posted", partyId: "party-2",
    voucherDate: "2026-12-01T00:00:00.000Z", documentCurrency: "NPR", total: "100", lines: []
  } }));
  await page.route("**/v1/vouchers/purchase-1/attachments", (route) => route.fulfill({ json: [] }));
  let supplierAllocated = false;
  await page.route("**/v1/vouchers/payment-1/allocations", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ targetVoucherId: "purchase-1", amount: 60 });
    supplierAllocated = true;
    await route.fulfill({ status: 201, json: { id: "allocation-2", amount: "60.00" } });
  });
  await page.goto("/purchase/view/purchase-1", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Settlement allocation")).toBeVisible();
  await page.getByLabel("Settlement or credit document").selectOption("payment-1");
  await page.getByLabel("Allocation amount").fill("60");
  await page.getByRole("button", { name: "Allocate" }).click();
  await expect(page.getByText(/Allocation saved/)).toBeVisible();
  expect(supplierAllocated).toBeTruthy();
});
