import { expect, test, type Page } from "@playwright/test";

const partyId = "advance-party";
const customerAdvanceId = "customer-advance-account";
const supplierAdvanceId = "supplier-advance-account";
const openingVoucherId = "opening-voucher";
const salesInvoiceId = "sales-invoice";
const purchaseInvoiceId = "purchase-invoice";
const openingDetailId = "opening-detail";

async function openPartyProfile(page: Page, options: { includeForeignInvoice?: boolean } = {}) {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: {
    id: "company-1", name: "Advance Test Company", baseCurrency: "NPR", onboardingCompleted: true
  } }));
  await page.route(`**/v1/parties/${partyId}`, (route) => route.fulfill({ json: {
    id: partyId, name: "Dual-role Advance Party", type: "both", isActive: true, openingVoucherId,
    customerAdvanceBalance: "120.00", supplierAdvanceBalance: "90.00",
    unagedOpeningReceivableBalance: "40.00", unagedOpeningPayableBalance: "25.00",
  } }));
  await page.route(`**/v1/parties/${partyId}/duplicates`, (route) => route.fulfill({ json: { partyId, warnings: [] } }));
  await page.route(`**/v1/accounts?**`, (route) => {
    const type = new URL(route.request().url()).searchParams.get("type");
    const accounts = [
    { id: "ar-account", code: "1100", name: "Trade receivable", type: "asset", controlPurpose: "trade_receivable", isActive: true, isPostable: true },
    { id: "ap-account", code: "2100", name: "Trade payable", type: "liability", controlPurpose: "trade_payable", isActive: true, isPostable: true },
    { id: customerAdvanceId, code: "1150", name: "Customer advances", type: "liability", controlPurpose: "customer_advance", isActive: true, isPostable: true },
    { id: supplierAdvanceId, code: "1151", name: "Supplier advances", type: "asset", controlPurpose: "supplier_advance", isActive: true, isPostable: true },
    ];
    return route.fulfill({ json: accounts.filter((account) => account.type === type) });
  });
  await page.route(`**/v1/parties/${partyId}/opening-details`, (route) => route.fulfill({ json: {
    partyId, openingVoucherId,
    unagedOpeningBalance: { receivable: "40.00", payable: "25.00" },
    data: [{
      id: openingDetailId, accountId: "ar-account", referenceNo: "OPEN-INV-01", documentDate: "2026-01-01",
      dueDate: "2026-01-31", amount: "60.00", allocatedAmount: "0.00", remainingAmount: "60.00",
      account: { id: "ar-account", code: "1100", name: "Trade receivable", controlPurpose: "trade_receivable" }
    }]
  } }));
  await page.route("**/v1/vouchers/open-balances?**", (route) => {
    const balances = [
    { id: salesInvoiceId, voucherNumber: "SI-001", voucherType: "sales_invoice", voucherDate: "2026-01-10", accountId: "ar-account", documentCurrency: "NPR", balanceSide: "debit", remainingAmount: "300.00" },
    { id: purchaseInvoiceId, voucherNumber: "PI-001", voucherType: "purchase", voucherDate: "2026-01-11", accountId: "ap-account", documentCurrency: "NPR", balanceSide: "credit", remainingAmount: "250.00" },
    { id: openingVoucherId, voucherNumber: "OPEN-001", voucherType: "opening", voucherDate: "2025-12-31", accountId: "ar-account", documentCurrency: "NPR", balanceSide: "debit", remainingAmount: "100.00" },
    ];
    if (options.includeForeignInvoice) balances.push({
      id: "foreign-invoice", voucherNumber: "USD-001", voucherType: "sales_invoice", voucherDate: "2026-01-12",
      accountId: "ar-account", documentCurrency: "USD", balanceSide: "debit", remainingAmount: "40.00"
    });
    return route.fulfill({ json: { data: balances } });
  });
  await page.goto(`/parties/${partyId}`);
  await expect(page.getByRole("heading", { name: "Advance applications" })).toBeVisible();
}

test("both-role customer advance applies partially to an invoice and opening detail, then reverses", async ({ page }) => {
  let applicationRows: Array<Record<string, any>> = [];
  let applicationPayload: Record<string, any> | undefined;
  let applicationKey = "";
  let reversalPayload: Record<string, any> | undefined;
  let reversalKey = "";
  await page.route("**/v1/vouchers/advance-applications**", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      await route.fulfill({ json: applicationRows });
      return;
    }
    const payload = request.postDataJSON() as Record<string, any>;
    applicationPayload = payload;
    applicationKey = request.headers()["idempotency-key"] || "";
    applicationRows = [
      {
        id: "allocation-1", applicationVoucherId: "application-voucher", targetVoucherId: salesInvoiceId, amount: "75.00",
        openingDetailId: null, reversedAt: null, reversalReason: null, reversalVoucherId: null,
        applicationVoucher: { id: "application-voucher", voucherNumber: "AA-001", voucherDate: payload.voucherDate, status: "posted" },
        targetVoucher: { id: salesInvoiceId, voucherNumber: "SI-001", voucherType: "sales_invoice", voucherDate: "2026-01-10" }, openingDetail: null
      },
      {
        id: "allocation-2", applicationVoucherId: "application-voucher", targetVoucherId: openingVoucherId, amount: "25.00",
        openingDetailId, reversedAt: null, reversalReason: null, reversalVoucherId: null,
        applicationVoucher: { id: "application-voucher", voucherNumber: "AA-001", voucherDate: payload.voucherDate, status: "posted" },
        targetVoucher: { id: openingVoucherId, voucherNumber: "OPEN-001", voucherType: "opening", voucherDate: "2025-12-31" },
        openingDetail: { id: openingDetailId, referenceNo: "OPEN-INV-01", documentDate: "2026-01-01", dueDate: "2026-01-31" }
      }
    ];
    await route.fulfill({ status: 201, json: {
      id: "application-voucher", applicationVoucher: { id: "application-voucher", voucherNumber: "AA-001", voucherDate: payload.voucherDate },
      allocations: payload.allocations, availableAdvanceAfter: "20.00"
    } });
  });
  await openPartyProfile(page);
  await page.getByLabel("Apply role").selectOption("customer");
  await expect(page.getByText("Available customer advances")).toBeVisible();
  await expect(page.getByText("Unaged opening balance", { exact: true })).toBeVisible();
  await page.getByLabel(/Apply amount to SI-001/).fill("75");
  await page.getByLabel(/Apply amount to Opening invoice · OPEN-INV-01/).fill("25");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect.poll(() => applicationPayload).toBeDefined();
  expect(applicationKey).toBeTruthy();
  expect(applicationPayload).toMatchObject({
    partyId,
    partyRole: "customer",
    advanceAccountId: customerAdvanceId,
    allocations: [
      { targetVoucherId: salesInvoiceId, amount: 75 },
      { targetVoucherId: openingVoucherId, openingDetailId, amount: 25 }
    ]
  });
  await expect(page.getByText("Advance application posted. No cash or bank transaction was created.")).toBeVisible();
  await expect(page.getByText("AA-001")).toBeVisible();
  await page.getByLabel("Reversal reason (8–500 characters)").fill("Correct allocation entry");
  await page.route("**/v1/vouchers/advance-applications/application-voucher/reverse", async (route) => {
    const payload = route.request().postDataJSON() as Record<string, string>;
    reversalPayload = payload;
    reversalKey = route.request().headers()["idempotency-key"] || "";
    applicationRows = applicationRows.map((row) => ({
      ...row, reversedAt: "2026-02-01T00:00:00.000Z", reversalReason: payload.reason, reversalVoucherId: "reversal-voucher"
    }));
    await route.fulfill({ status: 201, json: { applicationVoucherId: "application-voucher", reversalVoucherId: "reversal-voucher", reason: payload.reason } });
  });
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Reverse application" }).click();
  await expect.poll(() => reversalPayload).toMatchObject({ reason: "Correct allocation entry" });
  expect(reversalKey).toBeTruthy();
  await expect(page.getByText("Reversed: Correct allocation entry")).toBeVisible();
});

test("both-role supplier selection applies to an eligible purchase invoice", async ({ page }) => {
  let applicationPayload: Record<string, any> | undefined;
  await page.route("**/v1/vouchers/advance-applications**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: [] });
      return;
    }
    const payload = route.request().postDataJSON() as Record<string, any>;
    applicationPayload = payload;
    await route.fulfill({ status: 201, json: {
      id: "supplier-app", applicationVoucher: { id: "supplier-app", voucherNumber: "AA-002", voucherDate: payload.voucherDate },
      allocations: payload.allocations, availableAdvanceAfter: "65.00"
    } });
  });
  await openPartyProfile(page);
  await page.getByLabel("Apply role").selectOption("supplier");
  await expect(page.getByLabel(/Apply amount to PI-001/)).toBeVisible();
  await expect(page.getByLabel(/Apply amount to SI-001/)).toHaveCount(0);
  await page.getByLabel(/Apply amount to PI-001/).fill("25");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect.poll(() => applicationPayload).toMatchObject({
    partyId, partyRole: "supplier", advanceAccountId: supplierAdvanceId,
    allocations: [{ targetVoucherId: purchaseInvoiceId, amount: 25 }]
  });
});

test("foreign-currency invoices are visibly unsupported and cannot be selected", async ({ page }) => {
  await page.route("**/v1/vouchers/advance-applications**", (route) => route.fulfill({ json: [] }));
  await openPartyProfile(page, { includeForeignInvoice: true });
  await page.getByLabel("Apply role").selectOption("customer");
  await expect(page.getByText(/Applications in USD are disabled/)).toBeVisible();
  await expect(page.getByLabel(/Apply amount to USD-001/)).toHaveCount(0);
});

test("an in-flight application cannot be submitted twice", async ({ page }) => {
  let releaseRequest: (() => void) | undefined;
  let requestStarted: (() => void) | undefined;
  const started = new Promise<void>((resolve) => { requestStarted = resolve; });
  let postCount = 0;
  await page.route("**/v1/vouchers/advance-applications**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: [] });
      return;
    }
    postCount += 1;
    requestStarted?.();
    await new Promise<void>((resolve) => { releaseRequest = resolve; });
    const payload = route.request().postDataJSON() as Record<string, any>;
    await route.fulfill({ status: 201, json: {
      id: "deduped-application",
      applicationVoucher: { id: "deduped-application", voucherNumber: "AA-003", voucherDate: payload.voucherDate },
      allocations: payload.allocations, availableAdvanceAfter: "95.00"
    } });
  });
  await openPartyProfile(page);
  await page.getByLabel("Apply role").selectOption("customer");
  await page.getByLabel(/Apply amount to SI-001/).fill("25");
  page.once("dialog", (dialog) => dialog.accept());
  const submit = page.getByRole("button", { name: "Confirm advance application" });
  await submit.click();
  await started;
  await expect(page.getByRole("button", { name: "Applying…" })).toBeDisabled();
  expect(postCount).toBe(1);
  releaseRequest?.();
  await expect(page.getByText("Advance application posted. No cash or bank transaction was created.")).toBeVisible();
  expect(postCount).toBe(1);
});

test("over-allocation is blocked locally and fiscal-lock API errors are surfaced", async ({ page }) => {
  let postCount = 0;
  await page.route("**/v1/vouchers/advance-applications**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: [] });
      return;
    }
    postCount += 1;
    await route.fulfill({ status: 400, json: { statusCode: 400, message: "Fiscal period is locked for the selected date." } });
  });
  await openPartyProfile(page);
  await page.getByLabel("Apply role").selectOption("customer");
  const amount = page.getByLabel(/Apply amount to SI-001/);
  await amount.fill("301");
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect(page.getByText(/cannot exceed an invoice's remaining outstanding balance/)).toBeVisible();
  expect(postCount).toBe(0);
  await amount.fill("25");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect(page.getByText("Fiscal period is locked for the selected date.")).toBeVisible();
  expect(postCount).toBe(1);
});

test("permission denial is surfaced for posting and application history", async ({ page }) => {
  await page.route("**/v1/vouchers/advance-applications**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ status: 403, json: { statusCode: 403, message: "Forbidden resource" } });
      return;
    }
    await route.fulfill({ status: 403, json: { statusCode: 403, message: "Forbidden resource" } });
  });
  await openPartyProfile(page);
  await expect(page.getByText(/Application history requires voucher.preview permission/)).toBeVisible();
  await page.getByLabel("Apply role").selectOption("customer");
  await page.getByLabel(/Apply amount to SI-001/).fill("25");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect(page.getByText(/Posting this application requires voucher.post permission/)).toBeVisible();
});
