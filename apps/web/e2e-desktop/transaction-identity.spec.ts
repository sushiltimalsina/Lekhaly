import { expect, test } from "@playwright/test";

const party = {
  id: "identity-party", name: "Dual Tax Party", address: "42 Test Road",
  panNumber: "111111111", vatNumber: "222222222",
};

async function stubEditorApis(page: import("@playwright/test").Page, type: "customer" | "supplier") {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "E2E Company", onboardingCompleted: true } }));
  await page.route("**/v1/fiscal-sessions/active", (route) => route.fulfill({ status: 404, json: { message: "No active session" } }));
  await page.route("**/v1/inventory/settings", (route) => route.fulfill({ json: { inventoryTrackingEnabled: false } }));
  await page.route("**/v1/warehouses?**", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/inventory/report?**", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/inventory/goods-receipts?**", (route) => route.fulfill({ json: { data: [], meta: { total: 0, page: 1, lastPage: 1 } } }));
  await page.route("**/v1/parties?**", (route) => route.fulfill({ json: [{
    ...party, type, isActive: true, receivableAccountId: "ar-1", payableAccountId: "ap-1"
  }] }));
  await page.route("**/v1/accounts?**", (route) => route.fulfill({ json: [
    { id: "ar-1", code: "1121", name: "Trade Receivable", type: "asset", isActive: true, isPostable: true },
    { id: "ap-1", code: "3111", name: "Trade Payable", type: "liability", isActive: true, isPostable: true },
  ] }));
  await page.route("**/v1/items?**", (route) => route.fulfill({ json: [{
    id: "imported-item", name: "Portable Computer", type: "goods", origin: "imported", unit: "each", sku: "PC-1",
    hsCode: "8471.30", trackInventory: false, isActive: true, salesPrice: "100", purchasePrice: "80"
  }] }));
  await page.route("**/v1/bill-sundries?**", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/taxes?**", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/payment-methods?**", (route) => route.fulfill({ json: [{ id: "payment-method-1", name: "Credit", isActive: true }] }));
  await page.route("**/v1/sale-types?**", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/purchase-types?**", (route) => route.fulfill({ json: [] }));
}

async function expectPartyIdentity(page: import("@playwright/test").Page) {
  await expect(page.getByText("PAN 111111111")).toBeVisible();
  await expect(page.getByText("VAT 222222222")).toBeVisible();
  await expect(page.getByText("42 Test Road")).toBeVisible();
}

async function selectSearchResult(page: import("@playwright/test").Page, name: string) {
  const search = page.getByPlaceholder(/Type to search/);
  await search.fill(name);
  await page.getByText(name, { exact: false }).last().click();
}

test("desktop sales invoice shows customer PAN, VAT and address", async ({ page }) => {
  await stubEditorApis(page, "customer");
  await page.goto("/sales/create", { waitUntil: "domcontentloaded" });
  await page.getByRole("button").filter({ hasText: "Search customer" }).click();
  await selectSearchResult(page, "Dual Tax Party");
  await expectPartyIdentity(page);
});

test("desktop sales invoice saves a draft without a payment method but requires one before posting", async ({ page }) => {
  await stubEditorApis(page, "customer");
  await page.route("**/v1/sale-types?**", (route) => route.fulfill({ json: [{ id: "sale-type-1", name: "Standard" }] }));
  let draftRequests = 0;
  let savedPayload: Record<string, any> | undefined;
  await page.route("**/v1/invoices/draft", async (route) => {
    draftRequests += 1;
    savedPayload = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { id: "incomplete-sales-draft", status: "draft" } });
  });

  await page.goto("/sales/create", { waitUntil: "domcontentloaded" });
  await page.getByRole("button").filter({ hasText: "Search customer" }).click();
  await selectSearchResult(page, "Dual Tax Party");
  await page.getByRole("button").filter({ hasText: "Select sales type" }).click();
  await page.getByText("Standard", { exact: true }).click();
  await page.getByRole("button").filter({ hasText: "Search item" }).first().click();
  await page.getByPlaceholder(/Type to search/).fill("Portable Computer");
  await page.getByText("Portable Computer [PC-1]", { exact: true }).last().click();
  await page.getByRole("spinbutton").first().fill("1");
  await page.getByRole("button", { name: "Save Draft" }).click();

  await expect(page.getByText(/Saved draft/i)).toBeVisible();
  expect(draftRequests).toBe(1);
  expect(savedPayload?.paymentMethodId).toBeUndefined();
  await page.getByRole("button", { name: "Post & Finalize" }).click();
  await expect(page.getByText("Please select a payment method before posting.")).toBeVisible();
  expect(draftRequests).toBe(1);
});

test("desktop purchase invoice shows supplier PAN, VAT and address", async ({ page }) => {
  await stubEditorApis(page, "supplier");
  await page.goto("/purchase/create", { waitUntil: "domcontentloaded" });
  await page.getByRole("button").filter({ hasText: "Search vendor" }).click();
  await selectSearchResult(page, "Dual Tax Party");
  await expectPartyIdentity(page);
});

test("desktop purchase documentation type switches supplier invoice fields to alternative evidence", async ({ page }) => {
  await stubEditorApis(page, "supplier");
  await page.goto("/purchase/create", { waitUntil: "domcontentloaded" });
  await expect(page.getByLabel(/Vendor Invoice No/)).toBeVisible();
  await expect(page.getByText("Vendor Invoice Date").first()).toBeVisible();

  await page.getByLabel("Purchase documentation").selectOption("alternative");

  await expect(page.getByLabel("Evidence reference")).toBeVisible();
  await expect(page.getByLabel(/Vendor Invoice No/)).toHaveCount(0);
  await expect(page.getByText("Vendor Invoice Date")).toHaveCount(0);
});

test("desktop purchase invoice blocks posting imported goods with an incomplete HS code before saving a draft", async ({ page }) => {
  await stubEditorApis(page, "supplier");
  await page.route("**/v1/items?**", (route) => route.fulfill({ json: [{
    id: "imported-item", name: "Portable Computer", type: "goods", origin: "imported", unit: "each", sku: "PC-1",
    hsCode: "847", trackInventory: false, isActive: true, salesPrice: "100", purchasePrice: "80"
  }] }));
  await page.route("**/v1/purchase-types?**", (route) => route.fulfill({ json: [{ id: "purchase-type-1", name: "Standard", isActive: true }] }));
  let draftRequests = 0;
  await page.route("**/v1/vouchers/draft", async (route) => {
    draftRequests += 1;
    await route.fulfill({ json: { id: "unexpected-draft" } });
  });

  await page.goto("/purchase/create", { waitUntil: "domcontentloaded" });
  await page.getByRole("button").filter({ hasText: "Search vendor" }).click();
  await selectSearchResult(page, "Dual Tax Party");
  await page.getByLabel(/Vendor Invoice No/).fill("SUP-INV-1");
  await page.getByRole("button").filter({ hasText: "Select payment method" }).click();
  await page.getByText("Credit", { exact: true }).click();
  await page.getByRole("button").filter({ hasText: "Select purchase type" }).click();
  await page.getByText("Standard", { exact: true }).click();
  await page.getByRole("button").filter({ hasText: "Search item" }).first().click();
  const itemSearch = page.getByPlaceholder(/Type to search/);
  await itemSearch.fill("Portable Computer");
  await expect(page.getByText("HS code: 847 | Imported goods")).toBeVisible();
  await page.getByText("Portable Computer [PC-1]", { exact: true }).last().click();
  await page.getByRole("spinbutton").first().fill("1");
  await page.getByRole("button", { name: "Post & Finalize" }).click();

  await expect(page.getByText(/Imported goods require an HS code with at least four digits before posting/)).toBeVisible();
  expect(draftRequests).toBe(0);
});

test("desktop purchase invoice saves a draft without posting-only payment and supplier evidence", async ({ page }) => {
  await stubEditorApis(page, "supplier");
  await page.route("**/v1/purchase-types?**", (route) => route.fulfill({ json: [{ id: "purchase-type-1", name: "Standard" }] }));
  let draftRequests = 0;
  let savedPayload: Record<string, any> | undefined;
  await page.route("**/v1/vouchers/draft", async (route) => {
    draftRequests += 1;
    savedPayload = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { id: "incomplete-purchase-draft", status: "draft" } });
  });

  await page.goto("/purchase/create", { waitUntil: "domcontentloaded" });
  await page.getByRole("button").filter({ hasText: "Search vendor" }).click();
  await selectSearchResult(page, "Dual Tax Party");
  await page.getByLabel("Purchase documentation").selectOption("alternative");
  await page.getByRole("button").filter({ hasText: "Select purchase type" }).click();
  await page.getByText("Standard", { exact: true }).click();
  await page.getByRole("button").filter({ hasText: "Search item" }).first().click();
  await page.getByPlaceholder(/Type to search/).fill("Portable Computer");
  await page.getByText("Portable Computer [PC-1]", { exact: true }).last().click();
  await page.getByRole("spinbutton").first().fill("1");
  await page.getByRole("button", { name: "Save Draft" }).click();

  await expect(page.getByText(/Saved draft/i)).toBeVisible();
  expect(draftRequests).toBe(1);
  expect(savedPayload?.paymentMethodId).toBeUndefined();
  expect(savedPayload?.vendorInvoiceNo).toBeUndefined();
  expect(savedPayload?.vendorInvoiceDate).toBeUndefined();
  expect(savedPayload?.purchaseDocumentKind).toBe("alternative");

  await page.getByRole("button", { name: "Post & Finalize" }).click();
  await expect(page.getByText("Please select a payment method before posting.")).toBeVisible();
  await page.getByRole("button").filter({ hasText: "Select payment method" }).click();
  await page.getByText("Credit", { exact: true }).click();
  await page.getByRole("button", { name: "Post & Finalize" }).click();
  await expect(page.getByText("Enter the purchase evidence reference.")).toBeVisible();
  expect(draftRequests).toBe(1);
});

test("desktop sales return shows source customer PAN, VAT and address", async ({ page }) => {
  await stubEditorApis(page, "customer");
  const source = { id: "sales-source", type: "sales", status: "posted", invoiceNo: "INV-1", partyId: party.id, party, receivableAccountId: "ar-1", items: [] };
  await page.route("**/v1/invoices?**", (route) => route.fulfill({ json: [source] }));
  await page.route("**/v1/invoices/sales-source", (route) => route.fulfill({ json: source }));
  await page.goto("/sales-return/create", { waitUntil: "domcontentloaded" });
  await page.getByRole("button").filter({ hasText: "Search customer" }).click();
  await selectSearchResult(page, "Dual Tax Party");
  await page.getByRole("button").filter({ hasText: "Search original invoice" }).click();
  await selectSearchResult(page, "INV-1");
  await expectPartyIdentity(page);
});

test("desktop purchase return shows source supplier PAN, VAT and address", async ({ page }) => {
  await stubEditorApis(page, "supplier");
  const source = { id: "purchase-source", voucherType: "purchase", status: "posted", voucherNumber: "PUR-1", partyId: party.id, party, lines: [] };
  await page.route("**/v1/vouchers?**", (route) => route.fulfill({ json: [source] }));
  await page.route("**/v1/vouchers/purchase-source", (route) => route.fulfill({ json: source }));
  await page.goto("/purchase-return/create", { waitUntil: "domcontentloaded" });
  await page.getByRole("button").filter({ hasText: "Search vendor" }).click();
  await selectSearchResult(page, "Dual Tax Party");
  await page.getByRole("button").filter({ hasText: "Search original invoice" }).click();
  await selectSearchResult(page, "PUR-1");
  await expectPartyIdentity(page);
});

async function expandDesktopSalesSidebar(page: import("@playwright/test").Page) {
  const nav = page.getByRole("navigation");
  await nav.getByRole("button", { name: "Transactions" }).click();
  await nav.getByRole("button", { name: "Sales", exact: true }).click();
}

test("desktop sales create page highlights only the create sidebar entry", async ({ page }) => {
  await stubEditorApis(page, "customer");
  await page.addInitScript(() => localStorage.setItem("lekhaly.sidebar.collapsed", "false"));
  await page.goto("/sales/create", { waitUntil: "domcontentloaded" });
  await expandDesktopSalesSidebar(page);
  const nav = page.getByRole("navigation");
  const createLink = nav.locator('a[href="/sales/create"]');
  const listLink = nav.locator('a[href="/sales"]');
  await expect(createLink).toHaveClass(/bg-primary\/10/);
  await expect(listLink).not.toHaveClass(/bg-primary\/10/);
});

test("desktop sales list page highlights only the list sidebar entry", async ({ page }) => {
  await stubEditorApis(page, "customer");
  await page.addInitScript(() => localStorage.setItem("lekhaly.sidebar.collapsed", "false"));
  await page.route("**/v1/invoices?**", (route) => route.fulfill({ json: [] }));
  await page.goto("/sales", { waitUntil: "domcontentloaded" });
  await expandDesktopSalesSidebar(page);
  const nav = page.getByRole("navigation");
  const createLink = nav.locator('a[href="/sales/create"]');
  const listLink = nav.locator('a[href="/sales"]');
  await expect(createLink).not.toHaveClass(/bg-primary\/10/);
  await expect(listLink).toHaveClass(/bg-primary\/10/);
});

test("desktop quotation register loads both draft and sent quotations by default", async ({ page }) => {
  await stubEditorApis(page, "customer");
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
