import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const party = {
  id: "party-1",
  name: "Live Dual Party",
  type: "both",
  isActive: true,
  email: "party@example.test",
  phone: "9800000000",
  address: "Test address",
  panNumber: "123456789",
  vatNumber: "987654321",
  tradeReceivableBalance: "1250.00",
  tradePayableBalance: "450.00",
  creditLimit: "1000.00",
  netFinancialExposure: "800.00",
  financialPosition: "net_debit",
  customerAdvanceBalance: "0.00",
  supplierAdvanceBalance: "0.00",
  unagedOpeningReceivableBalance: "125.00",
  unagedOpeningPayableBalance: "75.00",
  overdueReceivable: "0.00",
  overduePayable: "0.00",
};

async function authenticate(page: import("@playwright/test").Page) {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "E2E Company", onboardingCompleted: true }
  }));
}

test("desktop party directory opens a profile, edits it and loads a filtered statement", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await authenticate(page);
  await page.route("**/v1/parties?**", (route) => route.fulfill({ json: [party] }));

  let openingPosted = false;
  let openingPayload: Record<string, unknown> | undefined;
  let savedParty: Record<string, unknown> | undefined;
  await page.route("**/v1/parties/party-1", async (route) => {
    if (route.request().method() === "PUT") {
      savedParty = route.request().postDataJSON();
      await route.fulfill({ json: { ...party, ...savedParty } });
      return;
    }
    await route.fulfill({ json: { ...party, openingVoucherId: openingPosted ? "opening-voucher-1" : null } });
  });
  await page.route("**/v1/parties/party-1/duplicates", (route) => route.fulfill({ json: {
    partyId: "party-1",
    warnings: [{ id: "duplicate-1", name: "Existing Live Party", type: "customer", panNumber: "123456789", vatNumber: null, isActive: true, reasons: ["PAN"] }],
  } }));
  await page.route("**/v1/parties/party-1/opening-balance", async (route) => {
    openingPayload = route.request().postDataJSON();
    openingPosted = true;
    await route.fulfill({ status: 201, json: { id: "opening-voucher-1", status: "posted" } });
  });
  await page.route("**/v1/accounts?**", (route) => route.fulfill({ json: [
    { id: "ar-1", code: "1121", name: "Trade Receivable", type: "asset", controlPurpose: "trade_receivable", isActive: true, isPostable: true, isGroup: false },
    { id: "ap-1", code: "3111", name: "Trade Payable", type: "liability", controlPurpose: "trade_payable", isActive: true, isPostable: true, isGroup: false },
    { id: "equity-1", code: "3900", name: "Opening Equity", type: "equity", controlPurpose: "general", isActive: true, isPostable: true, isGroup: false },
  ] }));
  const openingInvoiceDetails: Array<Record<string, unknown>> = [];
  let detailPayload: Record<string, unknown> | undefined;
  await page.route("**/v1/parties/party-1/opening-details", async (route) => {
    if (route.request().method() === "POST") {
      const payload = route.request().postDataJSON() as Record<string, unknown>;
      detailPayload = payload;
      const detail = (payload.details as Array<Record<string, unknown>>)[0];
      openingInvoiceDetails.push({
        id: "opening-detail-1", ...detail, amount: String(detail.amount), allocatedAmount: "0", remainingAmount: String(detail.amount),
        account: { id: "ar-1", code: "1121", name: "Trade Receivable", controlPurpose: "trade_receivable" }
      });
      await route.fulfill({ status: 201, json: { partyId: "party-1", openingVoucherId: "opening-voucher-1", data: openingInvoiceDetails } });
      return;
    }
    await route.fulfill({ json: {
      partyId: "party-1", openingVoucherId: openingPosted ? "opening-voucher-1" : null,
      unagedOpeningBalance: { receivable: "120.00", payable: "80.00" }, data: openingInvoiceDetails
    } });
  });
  let allocationPayload: Record<string, unknown> | undefined;
  await page.route("**/v1/vouchers/open-balances?**", (route) => route.fulfill({ json: { data: openingPosted ? [
    { id: "opening-voucher-1", voucherNumber: "OPEN-DESKTOP-1", voucherType: "opening", accountId: "ar-1", documentCurrency: "NPR", balanceSide: "debit", remainingAmount: "120.00" },
    { id: "receipt-1", voucherNumber: "RCT-1", voucherType: "receipt", accountId: "ar-1", documentCurrency: "NPR", balanceSide: "credit", remainingAmount: "120.00" }
  ] : [] } }));
  await page.route("**/v1/vouchers/opening-voucher-1/allocations", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/vouchers/receipt-1/allocations", async (route) => {
    if (route.request().method() === "POST") {
      allocationPayload = route.request().postDataJSON();
      await route.fulfill({ status: 201, json: { id: "allocation-1", amount: "25.00" } });
      return;
    }
    await route.fulfill({ json: [] });
  });

  const statementFrom: string[] = [];
  await page.route("**/v1/parties/party-1/statement?**", (route) => {
    statementFrom.push(new URL(route.request().url()).searchParams.get("from") ?? "");
    return route.fulfill({ json: {
      partyId: party.id,
      partyName: party.name,
      from: "2026-01-01",
      to: "2026-12-07",
      receivable: { openingBalance: "0.00", unagedOpeningBalance: "125.00", closingBalance: "1250.00" },
      payable: { openingBalance: "0.00", unagedOpeningBalance: "75.00", closingBalance: "450.00" },
      movements: [{
        date: "2026-03-04T00:00:00.000Z", voucherNumber: "+1234", voucherType: "sales_invoice",
        description: "=SUM(1,2)", type: "receivable", debit: "250.00", credit: "0.00", balance: "-250.00",
      }],
    } });
  });
  await page.route("**/v1/parties/party-1/aging?**", (route) => route.fulfill({ json: {
    partyId: "party-1",
    asOf: "2026-12-07T23:59:59.999Z",
    receivable: { documents: [], totals: { current: "0", "1_30": "0", "31_60": "0", "61_90": "0", over_90: "0" }, unagedOpeningBalance: "125.00" },
    payable: { documents: [], totals: { current: "0", "1_30": "0", "31_60": "0", "61_90": "0", over_90: "0" }, unagedOpeningBalance: "75.00" },
  } }));

  await page.goto("/customers");
  await expect(page.getByText("Live Dual Party")).toBeVisible();
  await page.getByRole("button", { name: "View Live Dual Party" }).click();
  await expect(page.getByRole("heading", { name: "Live Dual Party" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Possible duplicate records" })).toBeVisible();
  await expect(page.getByText("Existing Live Party (customer) — matches PAN")).toBeVisible();
  await expect(page.getByText(/Trade receivable credit limit exceeded by/)).toBeVisible();
  await expect(page.getByText("Unaged opening receivable")).toBeVisible();
  await page.getByRole("button", { name: "Aging" }).click();
  await expect(page.getByText("As-of aging")).toBeVisible();
  await expect(page.getByText(/Unaged opening balance:/).first()).toBeVisible();

  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Email").fill("updated@example.test");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Email: updated@example.test")).toBeVisible();
  expect(savedParty).toMatchObject({ email: "updated@example.test", type: "both" });

  await page.getByRole("button", { name: "Statement" }).click();
  await expect(page.getByText(/Receivable: opening/)).toBeVisible();
  await page.getByLabel("From").fill("2026-01-01");
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect.poll(() => statementFrom[statementFrom.length - 1]).toBe("2026-01-01");
  const statementDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await statementDownload;
  expect(download.suggestedFilename()).toBe("live_dual_party_statement.csv");
  const exportPath = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(exportPath);
  const csv = await readFile(exportPath, "utf8");
  expect(csv).toContain("Trade receivable,0.00,125.00,1250.00");
  expect(csv).toContain("Trade payable,0.00,75.00,450.00");
  expect(csv).toContain("From,2026-01-01");
  expect(csv).toContain("To,2026-12-07");
  expect(csv).toContain(`2026-03-04,'+1234,"'=SUM(1,2)",receivable,250.00,0.00,-250.00`);
  const pdfDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export PDF" }).click();
  const pdf = await pdfDownload;
  expect(pdf.suggestedFilename()).toBe("live_dual_party_statement.pdf");

  await page.getByRole("button", { name: "Opening balance" }).click();
  await page.getByLabel("Opening date").fill("2026-12-06");
  await page.getByLabel("Reference").fill("OPEN-DESKTOP-1");
  await page.getByLabel("Currency").fill("USD");
  await page.getByLabel("Exchange rate").fill("133");
  await page.getByLabel("Opening trial-balance counterpart").selectOption("equity-1");
  await page.getByLabel("Trade receivable amount").fill("120");
  await page.getByLabel("Customer advance amount").fill("30");
  await page.getByLabel("Trade payable amount").fill("80");
  await page.getByLabel("Supplier advance amount").fill("10");
  await page.getByRole("button", { name: "Post opening balance" }).click();
  await expect(page.getByRole("button", { name: "Opening posted" })).toBeDisabled();
  expect(openingPayload).toMatchObject({
    openingDate: "2026-12-06",
    referenceNo: "OPEN-DESKTOP-1",
    currency: "USD",
    exchangeRate: 133,
    counterpartAccountId: "equity-1",
    receivableAmount: 120,
    payableAmount: 80,
    customerAdvanceAmount: 30,
    supplierAdvanceAmount: 10,
  });
  await page.getByRole("button", { name: "Opening invoices" }).click();
  await page.getByLabel("Control account").selectOption("ar-1");
  await page.getByLabel("Invoice/reference").fill("OPEN-INV-01");
  await page.getByLabel("Document date").fill("2026-11-30");
  await page.getByLabel("Due date", { exact: true }).fill("2026-12-30");
  await page.getByLabel("Base-currency amount").fill("50");
  await page.getByRole("button", { name: "Reconcile invoice" }).click();
  await expect(page.getByText("OPEN-INV-01")).toBeVisible();
  expect(detailPayload).toMatchObject({ details: [{
    accountId: "ar-1", referenceNo: "OPEN-INV-01", documentDate: "2026-11-30", dueDate: "2026-12-30", amount: 50,
  }] });
  await page.getByLabel("Settlement for ar-1").selectOption("receipt-1");
  await page.getByLabel("Settlement amount for ar-1").fill("25");
  await page.getByRole("button", { name: "Allocate settlement" }).click();
  await expect.poll(() => allocationPayload).toMatchObject({
    targetVoucherId: "opening-voucher-1", amount: 25, allocationMode: "automatic",
  });
});

test("desktop party directory sends search and pagination to the API", async ({ page }) => {
  await authenticate(page);
  const requests: URL[] = [];
  await page.route("**/v1/parties?**", (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    if (url.searchParams.get("q") === "lookup") {
      return route.fulfill({ json: [{ ...party, id: "search-result", name: "Search Result" }] });
    }
    if (url.searchParams.get("skip") === "50") {
      return route.fulfill({ json: [{ ...party, id: "party-51", name: "Party 51" }] });
    }
    return route.fulfill({ json: Array.from({ length: 51 }, (_, index) => ({
      ...party,
      id: `party-${index + 1}`,
      name: `Party ${index + 1}`,
    })) });
  });

  await page.goto("/customers");
  await expect(page.getByText("Party 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Party 51", { exact: true })).toBeVisible();
  await expect.poll(() => requests[requests.length - 1]?.searchParams.get("skip")).toBe("50");

  await page.getByPlaceholder("Search name, phone, email or tax ID").fill("lookup");
  await expect(page.getByText("Search Result", { exact: true })).toBeVisible();
  await expect.poll(() => requests[requests.length - 1]?.searchParams.get("q")).toBe("lookup");
  expect(requests[requests.length - 1]?.searchParams.get("skip")).toBe("0");
});

test("desktop vendor creation can assign both commercial roles and their control accounts", async ({ page }) => {
  await authenticate(page);
  await page.route("**/v1/accounts?**", (route) => route.fulfill({ json: [
    { id: "ar-1", code: "1121", name: "Trade Receivable", type: "asset", controlPurpose: "trade_receivable", isActive: true, isPostable: true, isGroup: false },
    { id: "ap-1", code: "3111", name: "Trade Payable", type: "liability", controlPurpose: "trade_payable", isActive: true, isPostable: true, isGroup: false },
  ] }));

  let createdParty: Record<string, unknown> | undefined;
  await page.route("**/v1/parties?**", (route) => route.fulfill({ json: [{
    id: "candidate-1",
    name: "Dual Role Supplier",
    type: "supplier",
    panNumber: null,
    vatNumber: null,
    isActive: true,
  }] }));
  await page.route("**/v1/parties", async (route) => {
    createdParty = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: {
      id: "new-party", ...createdParty,
      duplicateWarnings: [{
        id: "server-match", name: "Server-authoritative vendor", type: "supplier",
        panNumber: null, vatNumber: "123456789", isActive: true, reasons: ["VAT"]
      }]
    } });
  });

  await page.goto("/vendors/new");
  await page.getByLabel("Party role").selectOption("both");
  await page.getByLabel("Trade receivable account").selectOption("ar-1");
  await page.getByLabel("Trade payable account").selectOption("ap-1");
  await page.getByPlaceholder("e.g. Reliable Suppliers Ltd.").fill("Dual Role Supplier");
  await expect(page.getByText(/Dual Role Supplier \(supplier\) — matches name/)).toBeVisible();
  await page.getByRole("button", { name: "CREATE VENDOR" }).click();

  await expect(page.getByText("Vendor created successfully.")).toBeVisible();
  await expect(page.getByText(/Server-authoritative vendor/)).toBeVisible();
  await expect(page.getByText(/Dual Role Supplier \(supplier\) — matches name/)).toHaveCount(0);
  await expect(page.getByText(/no records were blocked or merged/i)).toBeVisible();
  expect(createdParty).toMatchObject({
    name: "Dual Role Supplier",
    type: "both",
    receivableAccountId: "ar-1",
    payableAccountId: "ap-1",
  });
});
