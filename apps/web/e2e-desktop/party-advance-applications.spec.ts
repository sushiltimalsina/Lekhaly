import { expect, test, type Page, type Route } from "@playwright/test";

const partyId = "desktop-advance-party";
const customerAdvanceId = "customer-advance-account";
const supplierAdvanceId = "supplier-advance-account";
const openingVoucherId = "opening-voucher";
const salesInvoiceId = "sales-invoice";
const secondSalesInvoiceId = "sales-invoice-2";
const purchaseInvoiceId = "purchase-invoice";
const openingCustomerDetailId = "opening-customer-detail";
const openingSupplierDetailId = "opening-supplier-detail";

type ApplyRequest = {
  partyId: string;
  partyRole: "customer" | "supplier";
  advanceAccountId?: string;
  voucherDate: string;
  allocations: Array<{ targetVoucherId: string; openingDetailId?: string; amount: number }>;
};
type HistoryRow = {
  id: string;
  applicationVoucherId: string;
  targetVoucherId: string;
  amount: string;
  openingDetailId: string | null;
  reversedAt: string | null;
  reversalReason: string | null;
  reversalVoucherId: string | null;
  applicationVoucher: { id: string; voucherNumber: string; voucherDate: string; status: string };
  targetVoucher: {
    id: string; voucherNumber: string; voucherType: "sales_invoice" | "purchase" | "opening";
    voucherDate: string; dueDate: string | null;
  };
  openingDetail: { id: string; referenceNo: string; documentDate: string; dueDate: string } | null;
};
type MockOptions = {
  foreignInvoice?: boolean;
  multipleCustomerAccounts?: boolean;
  applicationHandler: (route: Route) => Promise<void>;
};

const invoices = {
  [salesInvoiceId]: { voucherNumber: "DSI-001", voucherType: "sales_invoice" as const, voucherDate: "2026-01-10", dueDate: null },
  [secondSalesInvoiceId]: { voucherNumber: "DSI-002", voucherType: "sales_invoice" as const, voucherDate: "2026-01-11", dueDate: null },
  [purchaseInvoiceId]: { voucherNumber: "DPI-001", voucherType: "purchase" as const, voucherDate: "2026-01-12", dueDate: null },
  [openingVoucherId]: { voucherNumber: "DOPEN-001", voucherType: "opening" as const, voucherDate: "2025-12-31", dueDate: null },
};

async function openPartyProfile(page: Page, options: MockOptions) {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: {
    id: "company-1", name: "Desktop E2E Company", baseCurrency: "NPR", onboardingCompleted: true
  } }));
  await page.route(`**/v1/parties/${partyId}`, (route) => route.fulfill({ json: {
    id: partyId, name: "Desktop Dual Party", type: "both", isActive: true, openingVoucherId,
    customerAdvanceBalance: "120.00", supplierAdvanceBalance: "90.00",
    baseCurrency: "NPR",
    advanceAccountBalances: options.multipleCustomerAccounts
      ? [
        { accountId: customerAdvanceId, accountCode: "1150", accountName: "Customer advances", partyRole: "customer", controlPurpose: "customer_advance", ledgerBalance: "100.00", availableBalance: "40.00" },
        { accountId: "customer-advance-account-2", accountCode: "1152", accountName: "Customer advances alternate", partyRole: "customer", controlPurpose: "customer_advance", ledgerBalance: "80.00", availableBalance: "15.00" },
      ]
      : [
        { accountId: customerAdvanceId, accountCode: "1150", accountName: "Customer advances", partyRole: "customer", controlPurpose: "customer_advance", ledgerBalance: "120.00", availableBalance: "120.00" },
        { accountId: supplierAdvanceId, accountCode: "1151", accountName: "Supplier advances", partyRole: "supplier", controlPurpose: "supplier_advance", ledgerBalance: "90.00", availableBalance: "90.00" },
      ],
    unagedOpeningReceivableBalance: "20.00", unagedOpeningPayableBalance: "30.00",
  } }));
  await page.route(`**/v1/parties/${partyId}/duplicates`, (route) => route.fulfill({ json: { partyId, warnings: [] } }));
  await page.route("**/v1/accounts?**", (route) => {
    const type = new URL(route.request().url()).searchParams.get("type");
    const accounts = [
      { id: "ar-account", code: "1100", name: "Trade receivable", type: "asset", controlPurpose: "trade_receivable", isActive: true, isPostable: true },
      { id: "ap-account", code: "2100", name: "Trade payable", type: "liability", controlPurpose: "trade_payable", isActive: true, isPostable: true },
      { id: customerAdvanceId, code: "1150", name: "Customer advances", type: "liability", controlPurpose: "customer_advance", isActive: true, isPostable: true },
      { id: supplierAdvanceId, code: "1151", name: "Supplier advances", type: "asset", controlPurpose: "supplier_advance", isActive: true, isPostable: true },
      ...(options.multipleCustomerAccounts ? [
        { id: "customer-advance-account-2", code: "1152", name: "Customer advances alternate", type: "liability", controlPurpose: "customer_advance", isActive: true, isPostable: true },
      ] : []),
    ];
    return route.fulfill({ json: accounts.filter((account) => account.type === type) });
  });
  await page.route(`**/v1/parties/${partyId}/opening-details`, (route) => route.fulfill({ json: {
    partyId, openingVoucherId,
    unagedOpeningBalance: { receivable: "20.00", payable: "30.00" },
    data: [
      {
        id: openingCustomerDetailId, accountId: "ar-account", referenceNo: "OPEN-C-01",
        documentDate: "2025-12-01", dueDate: "2026-01-01", amount: "50.00",
        allocatedAmount: "0.00", remainingAmount: "50.00",
        account: { id: "ar-account", code: "1100", name: "Trade receivable", controlPurpose: "trade_receivable" }
      },
      {
        id: openingSupplierDetailId, accountId: "ap-account", referenceNo: "OPEN-S-01",
        documentDate: "2025-12-01", dueDate: "2026-01-02", amount: "50.00",
        allocatedAmount: "0.00", remainingAmount: "50.00",
        account: { id: "ap-account", code: "2100", name: "Trade payable", controlPurpose: "trade_payable" }
      }
    ]
  } }));
  await page.route("**/v1/vouchers/open-balances?**", (route) => {
    const data = [
      { id: salesInvoiceId, voucherNumber: "DSI-001", voucherType: "sales_invoice", voucherDate: "2026-01-10", accountId: "ar-account", documentCurrency: "NPR", balanceSide: "debit", remainingAmount: "200.00" },
      { id: secondSalesInvoiceId, voucherNumber: "DSI-002", voucherType: "sales_invoice", voucherDate: "2026-01-11", accountId: "ar-account", documentCurrency: "NPR", balanceSide: "debit", remainingAmount: "100.00" },
      { id: purchaseInvoiceId, voucherNumber: "DPI-001", voucherType: "purchase", voucherDate: "2026-01-12", accountId: "ap-account", documentCurrency: "NPR", balanceSide: "credit", remainingAmount: "150.00" },
      { id: openingVoucherId, voucherNumber: "DOPEN-001", voucherType: "opening", voucherDate: "2025-12-31", accountId: "ar-account", documentCurrency: "NPR", balanceSide: "debit", remainingAmount: "70.00" },
      { id: openingVoucherId, voucherNumber: "DOPEN-001", voucherType: "opening", voucherDate: "2025-12-31", accountId: "ap-account", documentCurrency: "NPR", balanceSide: "credit", remainingAmount: "80.00" },
    ];
    if (options.foreignInvoice) data.push({
      id: "foreign-invoice", voucherNumber: "USD-001", voucherType: "sales_invoice", voucherDate: "2026-01-13",
      accountId: "ar-account", documentCurrency: "USD", balanceSide: "debit", remainingAmount: "40.00"
    });
    return route.fulfill({ json: { data } });
  });
  await page.route("**/v1/vouchers/advance-applications**", options.applicationHandler);
  await page.goto(`/parties/${partyId}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Advance applications" })).toBeVisible();
}

function applicationRows(request: ApplyRequest, voucherNumber = "DAA-001"): HistoryRow[] {
  return request.allocations.map((allocation, index) => {
    const invoice = invoices[allocation.targetVoucherId as keyof typeof invoices];
    const detail = allocation.openingDetailId === openingCustomerDetailId
      ? { id: openingCustomerDetailId, referenceNo: "OPEN-C-01", documentDate: "2025-12-01", dueDate: "2026-01-01" }
      : allocation.openingDetailId === openingSupplierDetailId
        ? { id: openingSupplierDetailId, referenceNo: "OPEN-S-01", documentDate: "2025-12-01", dueDate: "2026-01-02" }
        : null;
    return {
      id: `application-allocation-${index + 1}`,
      applicationVoucherId: "application-voucher",
      targetVoucherId: allocation.targetVoucherId,
      amount: String(allocation.amount.toFixed(2)),
      openingDetailId: allocation.openingDetailId ?? null,
      reversedAt: null, reversalReason: null, reversalVoucherId: null,
      applicationVoucher: { id: "application-voucher", voucherNumber, voucherDate: request.voucherDate, status: "posted" },
      targetVoucher: { id: allocation.targetVoucherId, ...invoice },
      openingDetail: detail,
    };
  });
}

test("desktop Both-role customer applies to multiple invoices, opening details and unaged balance, then reverses", async ({ page }) => {
  test.setTimeout(90_000);
  let rows: HistoryRow[] = [];
  let posted: ApplyRequest | undefined;
  let applicationKey = "";
  let reversalReason = "";
  let reversalKey = "";
  await openPartyProfile(page, {
    applicationHandler: async (route) => {
      const request = route.request();
      if (request.method() === "GET") {
        await route.fulfill({ json: rows });
        return;
      }
      if (request.url().endsWith("/reverse")) {
        const body = request.postDataJSON() as { reason: string };
        reversalReason = body.reason;
        reversalKey = request.headers()["idempotency-key"] || "";
        rows = rows.map((row) => ({
          ...row, reversedAt: "2026-02-01T00:00:00.000Z",
          reversalReason: body.reason, reversalVoucherId: "reversal-voucher"
        }));
        await route.fulfill({ status: 201, json: {
          applicationVoucherId: "application-voucher", reversalVoucherId: "reversal-voucher", reason: body.reason
        } });
        return;
      }
      posted = request.postDataJSON() as ApplyRequest;
      applicationKey = request.headers()["idempotency-key"] || "";
      rows = applicationRows(posted);
      await route.fulfill({ status: 201, json: {
        id: "application-voucher",
        applicationVoucher: { id: "application-voucher", voucherNumber: "DAA-001", voucherDate: posted.voucherDate },
        allocations: posted.allocations, availableAdvanceAfter: "70.00"
      } });
    }
  });

  await page.getByLabel("Apply role").selectOption("customer");
  await page.getByLabel(/Apply amount to DSI-001/).fill("20");
  await page.getByLabel(/Apply amount to DSI-002/).fill("10");
  await page.getByLabel(/Apply amount to Opening invoice · OPEN-C-01/).fill("15");
  await page.getByLabel(/Apply amount to Unaged opening balance/).fill("5");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect.poll(() => posted).toBeDefined();
  expect(applicationKey).toBeTruthy();
  expect(posted).toMatchObject({
    partyId, partyRole: "customer", advanceAccountId: customerAdvanceId,
    allocations: [
      { targetVoucherId: salesInvoiceId, amount: 20 },
      { targetVoucherId: secondSalesInvoiceId, amount: 10 },
      { targetVoucherId: openingVoucherId, openingDetailId: openingCustomerDetailId, amount: 15 },
      { targetVoucherId: openingVoucherId, amount: 5 }
    ]
  });
  await expect(page.getByText("DAA-001")).toBeVisible();
  await page.getByLabel("Reversal reason (8–500 characters)").fill("Correct customer allocation");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Reverse application" }).click();
  await expect.poll(() => reversalReason).toBe("Correct customer allocation");
  expect(reversalKey).toBeTruthy();
  await expect(page.getByText("Reversed: Correct customer allocation")).toBeVisible();
});

test("desktop Both-role supplier selection applies to a supplier invoice", async ({ page }) => {
  let posted: ApplyRequest | undefined;
  await openPartyProfile(page, {
    applicationHandler: async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: [] });
      posted = route.request().postDataJSON() as ApplyRequest;
      return route.fulfill({ status: 201, json: {
        id: "supplier-application",
        applicationVoucher: { id: "supplier-application", voucherNumber: "DAA-002", voucherDate: posted.voucherDate },
        allocations: posted.allocations, availableAdvanceAfter: "65.00"
      } });
    }
  });
  await page.getByLabel("Apply role").selectOption("supplier");
  await page.getByLabel(/Apply amount to DPI-001/).fill("25");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect.poll(() => posted).toMatchObject({
    partyId, partyRole: "supplier", advanceAccountId: supplierAdvanceId,
    allocations: [{ targetVoucherId: purchaseInvoiceId, amount: 25 }]
  });
  await expect(page.getByLabel(/Apply amount to DSI-001/)).toHaveCount(0);
});

test("desktop selected account uses its authoritative available balance", async ({ page }) => {
  let posted: ApplyRequest | undefined;
  await openPartyProfile(page, {
    multipleCustomerAccounts: true,
    applicationHandler: async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: [] });
      posted = route.request().postDataJSON() as ApplyRequest;
      return route.fulfill({ status: 201, json: {
        id: "account-application",
        applicationVoucher: { id: "account-application", voucherNumber: "DAA-ACCOUNT", voucherDate: posted.voucherDate },
        allocations: posted.allocations,
        availableAdvanceAfter: "5.00"
      } });
    }
  });

  await page.getByLabel("Apply role").selectOption("customer");
  await page.getByLabel("Advance account").selectOption(customerAdvanceId);
  await expect(page.getByText("1150 — Customer advances (account-specific)")).toBeVisible();
  await expect(page.getByText(/Account-specific available balance: 40.00 NPR/)).toBeVisible();
  await page.getByLabel("Advance account").selectOption("customer-advance-account-2");
  await expect(page.getByText("1152 — Customer advances alternate (account-specific)")).toBeVisible();
  await expect(page.getByText(/Account-specific available balance: 15.00 NPR/)).toBeVisible();
  await page.getByLabel(/Apply amount to DSI-001/).fill("15");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect.poll(() => posted).toMatchObject({
    partyRole: "customer",
    advanceAccountId: "customer-advance-account-2",
    allocations: [{ targetVoucherId: salesInvoiceId, amount: 15 }]
  });
});

test("desktop retry uses the same key after an uncertain result and a new key for a new operation", async ({ page }) => {
  const keys: string[] = [];
  const processedRequests = new Map<string, { id: string }>();
  let postCount = 0;
  await openPartyProfile(page, {
    applicationHandler: async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: [] });
      postCount += 1;
      const key = route.request().headers()["idempotency-key"] || "";
      keys.push(key);
      const response = processedRequests.get(key) ?? { id: `application-${processedRequests.size + 1}` };
      processedRequests.set(key, response);
      const body = route.request().postDataJSON() as ApplyRequest;
      if (postCount === 1) {
        await route.abort("timedout");
        return;
      }
      await route.fulfill({ status: 201, json: {
        id: response.id,
        applicationVoucher: { id: response.id, voucherNumber: `DAA-${processedRequests.size}`, voucherDate: body.voucherDate },
        allocations: body.allocations, availableAdvanceAfter: "95.00"
      } });
    }
  });
  await page.getByLabel("Apply role").selectOption("customer");
  const amount = page.getByLabel(/Apply amount to DSI-001/);
  await amount.fill("25");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect(page.locator("div[role='alert']").filter({ hasText: /fetch|network|timeout/i })).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect(page.getByText(/Advance application posted/)).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  expect(processedRequests.size).toBe(1);

  await amount.fill("10");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect.poll(() => postCount).toBe(3);
  expect(keys[2]).toBeTruthy();
  expect(keys[2]).not.toBe(keys[0]);
  expect(processedRequests.size).toBe(2);
});

test("desktop application submit is disabled while its request is pending", async ({ page }) => {
  let releaseRequest: (() => void) | undefined;
  let requestStarted: (() => void) | undefined;
  const started = new Promise<void>((resolve) => { requestStarted = resolve; });
  let postCount = 0;
  await openPartyProfile(page, {
    applicationHandler: async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: [] });
      postCount += 1;
      requestStarted?.();
      await new Promise<void>((resolve) => { releaseRequest = resolve; });
      const body = route.request().postDataJSON() as ApplyRequest;
      await route.fulfill({ status: 201, json: {
        id: "pending-application",
        applicationVoucher: { id: "pending-application", voucherNumber: "DAA-003", voucherDate: body.voucherDate },
        allocations: body.allocations, availableAdvanceAfter: "95.00"
      } });
    }
  });
  await page.getByLabel("Apply role").selectOption("customer");
  await page.getByLabel(/Apply amount to DSI-001/).fill("25");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await started;
  await expect(page.getByRole("button", { name: "Applying…" })).toBeDisabled();
  expect(postCount).toBe(1);
  releaseRequest?.();
  await expect(page.getByText(/Advance application posted/)).toBeVisible();
  expect(postCount).toBe(1);
});

test("desktop currency restrictions, permission denial, server allocation errors and fiscal locks are clear", async ({ page }) => {
  let postResponse = { status: 403, message: "Forbidden resource" };
  await openPartyProfile(page, {
    foreignInvoice: true,
    applicationHandler: async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ status: 403, json: { statusCode: 403, message: "Forbidden resource" } });
      await route.fulfill({ status: postResponse.status, json: { statusCode: postResponse.status, message: postResponse.message } });
    }
  });
  await page.getByLabel("Apply role").selectOption("customer");
  await expect(page.getByText(/Applications in USD are disabled/)).toBeVisible();
  await expect(page.getByLabel(/Apply amount to USD-001/)).toHaveCount(0);
  await expect(page.getByText(/Application history requires voucher.preview permission/)).toBeVisible();
  await page.getByLabel(/Apply amount to DSI-001/).fill("25");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect(page.locator("div[role='alert']").filter({ hasText: "Posting this application requires voucher.post permission." })).toBeVisible();

  postResponse = { status: 409, message: "The invoice balance is no longer available for allocation." };
  await page.getByLabel(/Apply amount to DSI-001/).fill("10");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect(page.locator("div[role='alert']").filter({ hasText: "The invoice balance is no longer available for allocation." })).toBeVisible();

  postResponse = { status: 400, message: "The active fiscal session is locked." };
  await page.getByLabel(/Apply amount to DSI-001/).fill("10");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Confirm advance application" }).click();
  await expect(page.getByText("The active fiscal session is locked.")).toBeVisible();
});
