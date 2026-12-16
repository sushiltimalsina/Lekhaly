import { expect, test } from "@playwright/test";

const sourceParty = {
  id: "identity-party", name: "Dual Tax Party", address: "42 Test Road",
  panNumber: "111111111", vatNumber: "222222222",
};

async function stubEditorApis(page: import("@playwright/test").Page, type: "customer" | "supplier") {
  const party = { ...sourceParty, type, isActive: true, receivableAccountId: "ar-1", payableAccountId: "ap-1" };
  const importedItem = { id: "imported-item", name: "Portable Computer", type: "goods", unit: "each", sku: "PC-1", hsCode: "8471.30", trackInventory: false, isActive: true, salesPrice: "100", purchasePrice: "80" };
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "E2E Company", onboardingCompleted: true } }));
  await page.route("**/v1/fiscal-sessions/active", (route) => route.fulfill({ status: 404, json: { message: "No active session" } }));
  await page.route("**/v1/inventory/settings", (route) => route.fulfill({ json: { inventoryTrackingEnabled: false } }));
  await page.route("**/v1/warehouses?**", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/inventory/report?**", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/inventory/goods-receipts?**", (route) => route.fulfill({ json: { data: [], meta: { total: 0, page: 1, lastPage: 1 } } }));
  await page.route("**/v1/parties?**", (route) => route.fulfill({ json: [party] }));
  await page.route("**/v1/accounts?**", (route) => route.fulfill({ json: [{ id: type === "customer" ? "ar-1" : "ap-1", code: type === "customer" ? "1121" : "3111", name: "Trade Control", type: type === "customer" ? "asset" : "liability", isActive: true, isPostable: true }] }));
  await page.route("**/v1/items?**", (route) => route.fulfill({ json: [importedItem] }));
  await page.route("**/v1/bill-sundries?**", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/taxes?**", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/payment-methods?**", (route) => route.fulfill({ json: [{ id: "payment-method-1", name: "Credit", isActive: true }] }));
  await page.route("**/v1/sale-types?**", (route) => route.fulfill({ json: [{ id: "sale-type-1", name: "Standard", isActive: true }] }));
  await page.route("**/v1/purchase-types?**", (route) => route.fulfill({ json: [] }));
}

test.beforeEach(async ({ page }) => {
  await stubEditorApis(page, "customer");
});

async function selectParty(page: import("@playwright/test").Page) {
  await page.getByRole("button").filter({ hasText: "Search customer" }).click();
  await page.getByPlaceholder(/Type to search/).fill("Dual Tax Party");
  await page.getByRole("button", { name: "Dual Tax Party" }).click();
  await expect(page.getByText("PAN 111111111")).toBeVisible();
  await expect(page.getByText("VAT 222222222")).toBeVisible();
  await expect(page.getByText("42 Test Road")).toBeVisible();
}

async function expectImportedHsVisible(page: import("@playwright/test").Page) {
  await page.getByRole("button").filter({ hasText: "Search item" }).first().click();
  await page.getByPlaceholder(/Type to search/).fill("8471.30");
  await expect(page.getByText("HS code: 8471.30")).toBeVisible();
}

test("sales return header shows both PAN and VAT from the original customer", async ({ page }) => {
  const source = { id: "sales-source", type: "sales", status: "posted", invoiceNo: "INV-1", partyId: sourceParty.id, party: sourceParty, receivableAccountId: "ar-1", items: [] };
  await page.route("**/v1/invoices?**", (route) => route.fulfill({ json: [source] }));
  await page.route("**/v1/invoices/sales-source", (route) => route.fulfill({ json: source }));

  await page.goto("/sales-return/create");
  await page.getByRole("button").filter({ hasText: "Search customer" }).click();
  await page.getByPlaceholder(/Type to search/).fill("Dual Tax Party");
  await page.getByText("Dual Tax Party", { exact: true }).last().click();
  await page.getByRole("button").filter({ hasText: "Search original invoice" }).click();
  await page.getByPlaceholder(/Type to search/).fill("INV-1");
  await page.getByText("INV-1 · Dual Tax Party").click();
  await expect(page.getByText("PAN 111111111")).toBeVisible();
  await expect(page.getByText("VAT 222222222")).toBeVisible();
  await expect(page.getByText("42 Test Road")).toBeVisible();
});

test("purchase return header shows both PAN and VAT from the original supplier", async ({ page }) => {
  const source = { id: "purchase-source", voucherType: "purchase", status: "posted", voucherNumber: "PUR-1", partyId: sourceParty.id, party: sourceParty, lines: [] };
  await page.route("**/v1/vouchers?**", (route) => route.fulfill({ json: [source] }));
  await page.route("**/v1/vouchers/purchase-source", (route) => route.fulfill({ json: source }));

  await page.goto("/purchase-return/create");
  await page.getByRole("button").filter({ hasText: "Search vendor" }).click();
  await page.getByPlaceholder(/Type to search/).fill("Dual Tax Party");
  await page.getByText("Dual Tax Party", { exact: true }).last().click();
  await page.getByRole("button").filter({ hasText: "Search original invoice" }).click();
  await page.getByPlaceholder(/Type to search/).fill("PUR-1");
  await page.getByText("PUR-1 · Dual Tax Party").click();
  await expect(page.getByText("PAN 111111111")).toBeVisible();
  await expect(page.getByText("VAT 222222222")).toBeVisible();
  await expect(page.getByText("42 Test Road")).toBeVisible();
});

test("sales invoice header shows both PAN and VAT for the selected customer", async ({ page }) => {
  await page.goto("/sales/create");
  await selectParty(page);
  await expectImportedHsVisible(page);
});

test("purchase invoice header shows both PAN and VAT for the selected supplier", async ({ page }) => {
  await stubEditorApis(page, "supplier");
  await page.goto("/purchase/create");
  await page.getByRole("button").filter({ hasText: "Search vendor" }).click();
  await page.getByPlaceholder(/Type to search/).fill("Dual Tax Party");
  await page.getByRole("button", { name: "Dual Tax Party" }).click();
  await expect(page.getByText("PAN 111111111")).toBeVisible();
  await expect(page.getByText("VAT 222222222")).toBeVisible();
  await expect(page.getByText("42 Test Road")).toBeVisible();
  await expectImportedHsVisible(page);
});

test("sales invoice blocks posting imported goods with an incomplete HS code before saving a draft", async ({ page }) => {
  let draftRequests = 0;
  await page.route("**/v1/items?**", (route) => route.fulfill({ json: [{
    id: "imported-item", name: "Portable Computer", type: "goods", origin: "imported", unit: "each", sku: "PC-1",
    hsCode: "847", trackInventory: false, isActive: true, salesPrice: "100", purchasePrice: "80",
  }] }));
  await page.route("**/v1/invoices/draft", async (route) => {
    draftRequests += 1;
    await route.fulfill({ json: { id: "unexpected-draft" } });
  });

  await page.goto("/sales/create");
  await selectParty(page);
  await page.getByRole("button").filter({ hasText: "Select payment method" }).click();
  await page.getByText("Credit", { exact: true }).click();
  await page.getByRole("button").filter({ hasText: "Select sales type" }).click();
  await page.getByText("Standard", { exact: true }).click();
  await page.getByRole("button").filter({ hasText: "Search item" }).first().click();
  await page.getByPlaceholder(/Type to search/).fill("Portable Computer");
  await page.getByRole("button", { name: /Portable Computer \[PC-1\]/ }).last().click();
  await page.getByRole("spinbutton").first().fill("1");
  await page.getByRole("button", { name: "Post & Finalize" }).click();

  await expect(page.getByText(/Imported goods require an HS code with at least four digits before posting/)).toBeVisible();
  expect(draftRequests).toBe(0);
});

test("sales invoice saves a draft without a payment method but requires one before posting", async ({ page }) => {
  let draftRequests = 0;
  let savedPayload: Record<string, any> | undefined;
  await page.route("**/v1/invoices/draft", async (route) => {
    draftRequests += 1;
    savedPayload = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { id: "incomplete-sales-draft", status: "draft" } });
  });

  await page.goto("/sales/create");
  await selectParty(page);
  await page.getByRole("button").filter({ hasText: "Search item" }).first().click();
  await page.getByPlaceholder(/Type to search/).fill("Portable Computer");
  await page.getByRole("button", { name: /Portable Computer \[PC-1\]/ }).last().click();
  await page.getByRole("spinbutton").first().fill("1");
  await page.getByRole("button", { name: "Save Draft" }).click();

  await expect(page.getByText(/Saved draft/i)).toBeVisible();
  expect(draftRequests).toBe(1);
  expect(savedPayload?.paymentMethodId).toBeUndefined();
  await page.getByRole("button", { name: "Post & Finalize" }).click();
  await expect(page.getByText("Please select a payment method before posting.")).toBeVisible();
  expect(draftRequests).toBe(1);
});

test("purchase invoice saves a draft without posting-only payment and alternative evidence", async ({ page }) => {
  await stubEditorApis(page, "supplier");
  await page.route("**/v1/purchase-types?**", (route) => route.fulfill({ json: [{ id: "purchase-type-1", name: "Standard" }] }));
  let draftRequests = 0;
  let savedPayload: Record<string, any> | undefined;
  await page.route("**/v1/vouchers/draft", async (route) => {
    draftRequests += 1;
    savedPayload = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { id: "incomplete-purchase-draft", status: "draft" } });
  });

  await page.goto("/purchase/create");
  await page.getByRole("button").filter({ hasText: "Search vendor" }).click();
  await page.getByPlaceholder(/Type to search/).fill("Dual Tax Party");
  await page.getByRole("button", { name: "Dual Tax Party" }).click();
  await page.getByLabel("Purchase documentation").selectOption("alternative");
  await page.getByRole("button").filter({ hasText: "Select purchase type" }).click();
  await page.getByText("Standard", { exact: true }).click();
  await page.getByRole("button").filter({ hasText: "Search item" }).first().click();
  await page.getByPlaceholder(/Type to search/).fill("Portable Computer");
  await page.getByRole("button", { name: /Portable Computer \[PC-1\]/ }).last().click();
  await page.getByRole("spinbutton").first().fill("1");
  await page.getByRole("button", { name: "Save Draft" }).click();

  await expect(page.getByText(/Saved draft/i)).toBeVisible();
  expect(draftRequests).toBe(1);
  expect(savedPayload?.paymentMethodId).toBeUndefined();
  expect(savedPayload?.purchaseDocumentKind).toBe("alternative");
  expect(savedPayload?.vendorInvoiceNo).toBeUndefined();
  await page.getByRole("button", { name: "Post & Finalize" }).click();
  await expect(page.getByText("Please select a payment method before posting.")).toBeVisible();
  expect(draftRequests).toBe(1);
});

async function expandSalesSidebar(page: import("@playwright/test").Page) {
  const nav = page.getByRole("navigation");
  const transactionsButton = nav.getByRole("button", { name: "Transactions" });
  const salesButton = nav.getByRole("button", { name: "Sales", exact: true });
  const listLink = nav.locator('a[href="/sales"]');
  if (!(await salesButton.isVisible())) await transactionsButton.click();
  if (!(await listLink.isVisible())) await salesButton.click();
  await expect(listLink).toBeVisible();
}

test("sales create page highlights only the create sidebar entry", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly.sidebar.collapsed", "false"));
  await page.goto("/sales/create", { waitUntil: "domcontentloaded" });
  await expandSalesSidebar(page);
  const nav = page.getByRole("navigation");
  const createLink = nav.locator('a[href="/sales/create"]');
  const listLink = nav.locator('a[href="/sales"]');
  await expect(createLink).toHaveClass(/bg-primary\/10/);
  await expect(listLink).not.toHaveClass(/bg-primary\/10/);
});

test("sales list page highlights only the list sidebar entry", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly.sidebar.collapsed", "false"));
  await page.route("**/v1/invoices?**", (route) => route.fulfill({ json: [] }));
  await page.goto("/sales", { waitUntil: "domcontentloaded" });
  await expandSalesSidebar(page);
  const nav = page.getByRole("navigation");
  const createLink = nav.locator('a[href="/sales/create"]');
  const listLink = nav.locator('a[href="/sales"]');
  await expect(createLink).not.toHaveClass(/bg-primary\/10/);
  await expect(listLink).toHaveClass(/bg-primary\/10/);
});

test("quotation register loads both draft and sent quotations by default", async ({ page }) => {
  const quotations = [
    { id: "quotation-draft", status: "draft", date: "2026-12-10T00:00:00.000Z", party: { id: "draft-party", name: "Draft Customer" }, items: [] },
    { id: "quotation-sent", quotationNo: "QT-POSTED-1", status: "sent", date: "2026-12-09T00:00:00.000Z", total: 125, party: { id: "sent-party", name: "Sent Customer" }, items: [] }
  ];
  let requestUrl = "";
  await page.route("**/v1/quotations**", async (route) => {
    requestUrl = route.request().url();
    await route.fulfill({ json: { data: quotations, meta: { total: quotations.length, page: 1, lastPage: 1 } } });
  });

  await page.goto("/quotations", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Draft Customer")).toBeVisible();
  await expect(page.getByText("Sent Customer")).toBeVisible();
  expect(new URL(requestUrl).searchParams.has("status")).toBe(false);
});

test("quotation save draft stays independent from posting", async ({ page }) => {
  let status = "draft";
  let createRequests = 0;
  let draftUpdateRequests = 0;
  let statusUpdateRequests = 0;
  const savedQuotation = () => ({
    id: "quotation-created",
    quotationNo: "QT-1",
    status,
    partyId: sourceParty.id,
    party: sourceParty,
    quotationDate: "2026-12-10T00:00:00.000Z",
    items: [{ itemId: "imported-item", qty: 1, rate: 100, description: "Portable Computer" }],
    sundries: [],
  });
  await page.route("**/v1/quotations**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "GET") {
      await route.fulfill({ json: savedQuotation() });
    } else if (request.method() === "POST" && url.pathname === "/v1/quotations") {
      createRequests += 1;
      await route.fulfill({ status: 201, json: savedQuotation() });
    } else if (request.method() === "POST" && url.pathname.endsWith("/draft")) {
      draftUpdateRequests += 1;
      await route.fulfill({ json: savedQuotation() });
    } else if (request.method() === "PATCH" && url.pathname.endsWith("/status")) {
      statusUpdateRequests += 1;
      expect(request.postDataJSON()).toEqual({ status: "sent" });
      status = "sent";
      await route.fulfill({ json: savedQuotation() });
    } else {
      await route.fulfill({ status: 404, json: { message: "Unexpected quotation request" } });
    }
  });

  await page.goto("/quotations/create");
  await selectParty(page);
  await page.getByRole("button").filter({ hasText: "Search item" }).first().click();
  await page.getByPlaceholder(/Type to search/).fill("Portable Computer");
  await page.getByRole("button", { name: /Portable Computer \[PC-1\]/ }).last().click();
  await page.getByRole("spinbutton").first().fill("1");
  await page.getByRole("button", { name: "Save Draft" }).click();

  await expect(page.getByText(/Saved draft/i)).toBeVisible();
  await expect(page).toHaveURL(/\/quotations\/create\?id=quotation-created/);
  expect(createRequests).toBe(1);
  expect(statusUpdateRequests).toBe(0);

  await page.getByRole("button", { name: "Post & Finalize" }).click();
  await expect(page.getByText(/Quotation posted successfully: QT-1/)).toBeVisible();
  expect(draftUpdateRequests).toBe(1);
  expect(statusUpdateRequests).toBe(1);
});
