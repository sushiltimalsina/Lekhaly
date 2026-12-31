import { expect, test } from "@playwright/test";

const apiBaseUrl = "http://127.0.0.1:4000/v1";
const enabled = process.env.RUN_LIVE_PARTY_E2E === "1";

test("party opening details and settlement reconcile through the live API", async ({ page }) => {
  test.skip(!enabled, "Requires the isolated local API and PostgreSQL test database.");
  test.setTimeout(90_000);
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const email = `party-live-${suffix}@example.test`;
  const password = "PartyLive!2026";
  const companyName = `Party Live ${suffix}`;
  const apiRequest = page.request;

  const registration = await apiRequest.post(`${apiBaseUrl}/auth/register`, {
    data: { companyName, name: "Party Live Tester", email, password }
  });
  expect(registration.status(), await registration.text()).toBe(201);

  const login = await apiRequest.post(`${apiBaseUrl}/auth/login`, { data: { email, password } });
  expect(login.ok(), await login.text()).toBeTruthy();
  const session = await login.json() as { accessToken: string; refreshToken: string };
  const headers = { Authorization: `Bearer ${session.accessToken}` };

  const onboarding = await apiRequest.post(`${apiBaseUrl}/auth/company/complete-onboarding`, {
    headers,
    data: {
      name: companyName,
      email,
      ownerName: "Party Live Tester",
      province: "Bagmati",
      district: "Kathmandu",
      localLevel: "Kathmandu Metropolitan City",
      ward: 1,
      fiscalYearStartMonth: 4,
      fiscalYearStartDateBs: "2083-04-01"
    }
  });
  expect(onboarding.ok(), await onboarding.text()).toBeTruthy();

  const accountsResponse = await apiRequest.get(`${apiBaseUrl}/accounts?isActive=true&take=100`, { headers });
  expect(accountsResponse.ok(), await accountsResponse.text()).toBeTruthy();
  const accounts = await accountsResponse.json() as Array<{
    id: string;
    code: string;
    type: string;
    controlPurpose: string | null;
    isPostable: boolean;
    isGroup: boolean;
  }>;
  const receivable = accounts.find((account) => account.controlPurpose === "trade_receivable");
  const payable = accounts.find((account) => account.controlPurpose === "trade_payable");
  const cash = accounts.find((account) => account.controlPurpose === "cash");
  const counterpart = accounts.find((account) => account.code === "2200" && account.isPostable && !account.isGroup);
  expect(receivable).toBeDefined();
  expect(payable).toBeDefined();
  expect(cash).toBeDefined();
  expect(counterpart).toBeDefined();
  const mappingResponse = await apiRequest.patch(`${apiBaseUrl}/auth/company`, { headers, data: { openingBalanceAdjustmentAccountId: counterpart!.id } });
  expect(mappingResponse.ok(), await mappingResponse.text()).toBeTruthy();

  const partyName = `Live API Party ${suffix}`;
  const partyResponse = await apiRequest.post(`${apiBaseUrl}/parties`, {
    headers,
    data: { name: partyName, type: "both" }
  });
  expect(partyResponse.ok(), await partyResponse.text()).toBeTruthy();
  const party = await partyResponse.json() as {
    id: string;
    receivableAccountId: string;
    payableAccountId: string;
  };
  expect(party.receivableAccountId).toBe(receivable!.id);
  expect(party.payableAccountId).toBe(payable!.id);

  const openingResponse = await apiRequest.post(`${apiBaseUrl}/parties/${party.id}/opening-balance`, {
    headers,
    data: {
      openingDate: "2026-12-06T00:00:00.000Z",
      referenceNo: `OPEN-${suffix}`,
      currency: "NPR",
      exchangeRate: 1,
      receivableAmount: 100,
      payableAmount: 0,
      customerAdvanceAmount: 0,
      supplierAdvanceAmount: 0
    }
  });
  expect(openingResponse.ok(), await openingResponse.text()).toBeTruthy();
  const openingVoucher = await openingResponse.json() as { id: string };

  const receiptDraft = await apiRequest.post(`${apiBaseUrl}/vouchers/draft`, {
    headers,
    data: {
      voucherType: "receipt",
      voucherDate: "2026-12-06T00:00:00.000Z",
      partyId: party.id,
      referenceNo: `RCT-${suffix}`,
      lines: [
        { accountId: cash!.id, debit: 80, credit: 0 },
        { accountId: receivable!.id, partyId: party.id, debit: 0, credit: 80 }
      ]
    }
  });
  expect(receiptDraft.ok(), await receiptDraft.text()).toBeTruthy();
  const receiptVoucher = await receiptDraft.json() as { id: string };
  const receiptPost = await apiRequest.post(`${apiBaseUrl}/vouchers/${receiptVoucher.id}/post`, { headers });
  expect(receiptPost.ok(), await receiptPost.text()).toBeTruthy();

  await page.addInitScript((tokens) => {
    localStorage.setItem("lekhaly_token", tokens.accessToken);
    localStorage.setItem("lekhaly_refresh_token", tokens.refreshToken);
  }, session);
  await page.goto("/customers");
  await expect(page.getByText(partyName, { exact: true })).toBeVisible();
  await page.getByRole("link", { name: `View ${partyName}` }).click();
  await expect(page).toHaveURL(new RegExp(`/parties/${party.id}$`));
  await expect(page.getByRole("heading", { name: partyName })).toBeVisible();
  await expect(page.getByText("Net debit")).toBeVisible();

  await page.getByRole("button", { name: "Opening invoices" }).click();
  await page.getByLabel("Control account").selectOption(receivable!.id);
  await page.getByLabel("Invoice/reference").fill(`INV-${suffix}`);
  await page.getByLabel("Document date").fill("2026-12-06");
  await page.getByLabel("Due date", { exact: true }).fill("2026-12-30");
  await page.getByLabel("Base-currency amount").fill("40");
  const detailPost = page.waitForResponse((response) =>
    response.url().endsWith(`/v1/parties/${party.id}/opening-details`) &&
    response.request().method() === "POST"
  );
  const detailRefresh = page.waitForResponse((response) =>
    response.url().endsWith(`/v1/parties/${party.id}/opening-details`) &&
    response.request().method() === "GET"
  );
  await page.getByRole("button", { name: "Reconcile invoice" }).click();
  expect((await detailPost).status()).toBe(201);
  expect((await detailRefresh).ok()).toBeTruthy();
  await expect(page.getByText(`INV-${suffix}`)).toBeVisible();
  await expect(page.getByText("Opening invoice detail reconciled. No additional GL posting was created.")).toBeVisible();

  await page.getByLabel(`Settlement for ${receivable!.id}`).selectOption(receiptVoucher.id);
  await page.getByLabel(`Settlement amount for ${receivable!.id}`).fill("50");
  const automaticAllocation = page.waitForResponse((response) =>
    response.url().includes(`/v1/vouchers/${receiptVoucher.id}/allocations`) &&
    response.request().method() === "POST" && response.ok()
  );
  await page.getByRole("button", { name: "Allocate settlement" }).click();
  await automaticAllocation;

  await page.getByLabel(`Settlement for ${receivable!.id}`).selectOption(receiptVoucher.id);
  await page.getByLabel(`Settlement amount for ${receivable!.id}`).fill("10");
  await page.getByLabel("Allocation method").selectOption("unaged");
  const unagedAllocation = page.waitForResponse((response) =>
    response.url().includes(`/v1/vouchers/${receiptVoucher.id}/allocations`) &&
    response.request().method() === "POST" && response.ok()
  );
  await page.getByRole("button", { name: "Allocate settlement" }).click();
  await unagedAllocation;

  const detailResponse = await apiRequest.get(`${apiBaseUrl}/parties/${party.id}/opening-details`, { headers });
  expect(detailResponse.ok(), await detailResponse.text()).toBeTruthy();
  const detailResult = await detailResponse.json() as {
    data: Array<{ remainingAmount: string | number }>;
  };
  expect(Number(detailResult.data[0]?.remainingAmount)).toBe(0);

  const agingResponse = await apiRequest.get(
    `${apiBaseUrl}/parties/${party.id}/aging?asOf=2026-12-31T23%3A59%3A59.999Z`,
    { headers }
  );
  expect(agingResponse.ok(), await agingResponse.text()).toBeTruthy();
  const aging = await agingResponse.json() as {
    receivable: { unagedOpeningBalance: string | number };
  };
  expect(Number(aging.receivable.unagedOpeningBalance)).toBe(40);

  const balancesResponse = await apiRequest.get(`${apiBaseUrl}/vouchers/open-balances?partyId=${party.id}`, { headers });
  expect(balancesResponse.ok(), await balancesResponse.text()).toBeTruthy();
  const balances = await balancesResponse.json() as {
    data: Array<{ id: string; remainingAmount: string | number }>;
  };
  expect(Number(balances.data.find((balance) => balance.id === openingVoucher.id)?.remainingAmount)).toBe(40);
  expect(Number(balances.data.find((balance) => balance.id === receiptVoucher.id)?.remainingAmount)).toBe(20);
});
