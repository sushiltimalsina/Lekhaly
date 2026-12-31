import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";

const enabled = process.env.RUN_LIVE_REPORT_E2E === "1";
const apiBaseUrl = process.env.REPORT_LIVE_API_BASE_URL || "http://127.0.0.1:4100/v1";

function base32Bytes(input: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of input.replace(/=+$/g, "").toUpperCase()) {
    const digit = alphabet.indexOf(char);
    if (digit < 0) throw new Error("Invalid Base32 TOTP secret");
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

function totp(secret: string) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", base32Bytes(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24) | ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) | (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

test("live report pages and protected export work against a disposable authenticated tenant", async ({ page }) => {
  test.skip(!enabled, "Requires an isolated local API and disposable PostgreSQL database.");
  test.setTimeout(12 * 60_000);

  const unauthenticated = await page.request.get(`${apiBaseUrl}/reports/trial-balance?asOf=2026-12-30`);
  expect(unauthenticated.status()).toBe(401);

  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const email = `report-live-${suffix}@example.test`;
  const password = "ReportLive!2026";
  const companyName = `Report Live ${suffix}`;
  const registration = await page.request.post(`${apiBaseUrl}/auth/register`, {
    data: { companyName, name: "Report Acceptance", email, password }
  });
  expect(registration.status(), await registration.text()).toBe(201);

  const login = await page.request.post(`${apiBaseUrl}/auth/login`, { data: { email, password } });
  expect(login.ok(), await login.text()).toBeTruthy();
  const session = await login.json() as { accessToken: string; refreshToken: string };
  let headers = { Authorization: `Bearer ${session.accessToken}` };
  const onboarding = await page.request.post(`${apiBaseUrl}/auth/company/complete-onboarding`, {
    headers,
    data: {
      name: companyName,
      email,
      ownerName: "Report Acceptance",
      province: "Bagmati",
      district: "Kathmandu",
      localLevel: "Kathmandu Metropolitan City",
      ward: 1,
      fiscalYearStartMonth: 4,
      fiscalYearStartDateBs: "2083-04-01",
      taxRegistrationStatus: "vat_registered",
      vatNumber: "123456789",
      tdsEnabled: true
    }
  });
  expect(onboarding.ok(), await onboarding.text()).toBeTruthy();

  const totpSetup = await page.request.post(`${apiBaseUrl}/auth/totp/setup`, { headers });
  expect(totpSetup.ok(), await totpSetup.text()).toBeTruthy();
  const { base32 } = await totpSetup.json() as { base32: string };
  const enabledTotp = await page.request.post(`${apiBaseUrl}/auth/totp/enable`, { headers, data: { code: totp(base32) } });
  expect(enabledTotp.ok(), await enabledTotp.text()).toBeTruthy();

  const period = { from: "2026-07-17", to: "2026-12-30" };
  const deniedExport = await page.request.post(`${apiBaseUrl}/reports/ledger-books/cash/export`, {
    headers, data: { ...period, format: "csv" }
  });
  expect(deniedExport.status(), await deniedExport.text()).toBe(403);

  const stepUp = await page.request.post(`${apiBaseUrl}/auth/step-up`, { headers, data: { code: totp(base32) } });
  expect(stepUp.ok(), await stepUp.text()).toBeTruthy();
  const { stepUpToken } = await stepUp.json() as { stepUpToken: string };
  headers = { Authorization: `Bearer ${stepUpToken}` };
  const exportResponse = await page.request.post(`${apiBaseUrl}/reports/ledger-books/cash/export`, {
    headers, data: { ...period, format: "csv" }
  });
  expect(exportResponse.status(), await exportResponse.text()).toBe(201);
  const exported = await exportResponse.json() as { report: string; fileName: string; contentBase64: string };
  expect(exported.report).toBe("ledger-book");
  expect(exported.fileName).toContain("cash");
  const csv = Buffer.from(exported.contentBase64, "base64").toString("utf8");
  expect(csv).toContain("Report");
  expect(csv).toContain("Opening balance");

  await page.addInitScript((tokens) => {
    localStorage.setItem("lekhaly_token", tokens.accessToken);
    localStorage.setItem("lekhaly_refresh_token", tokens.refreshToken);
  }, session);
  const apiFailures: string[] = [];
  const pageErrors: string[] = [];
  page.on("response", (response) => {
    if (response.url().startsWith(apiBaseUrl) && response.status() >= 400) {
      apiFailures.push(`${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`);
    }
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const reportPages = [
    "/reports", "/reports/trial-balance", "/reports/balance-sheet", "/reports/pl", "/reports/trading-account",
    "/reports/cash-flow", "/reports/expenses-details", "/reports/ratios", "/reports/changes-in-equity",
    "/reports/cash-bank-movements", "/reports/opening-balances", "/reports/cash-book", "/reports/bank-book",
    "/reports/general-ledger", "/reports/ledger", "/reports/day-book", "/reports/sales-register",
    "/reports/purchase-register", "/reports/sales-return-register", "/reports/purchase-return-register",
    "/reports/foreign-currency", "/reports/sales-profitability", "/reports/vat-reconciliation", "/reports/vat",
    "/reports/tax-summary", "/reports/tds-register", "/reports/receivable-summary", "/reports/payable-summary",
    "/reports/party-aging", "/reports/stock-aging", "/reports/stock-summary", "/reports/stock-ledger",
    "/reports/stock-valuation", "/reports/fixed-asset-register", "/reports/fixed-asset-register?view=depreciation-schedule",
    "/reports/sales-orders", "/reports/purchase-orders", "/reports/voucher-registers/unposted", "/integrity", "/anomalies"
  ].filter((route) => {
    const filters = process.env.REPORT_LIVE_ROUTE_FILTER?.split(",").map((value) => value.trim()).filter(Boolean);
    return !filters?.length || filters.some((filter) => route.includes(filter));
  });

  for (const route of reportPages) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    if (process.env.REPORT_LIVE_CLIENT === "desktop") {
      const expectedPath = new URL(route, "http://127.0.0.1:3110").pathname;
      await expect(page, `Desktop route should stay at ${route}`).toHaveURL((url) => url.pathname === expectedPath);
      await expect(page.locator("#root"), `Desktop root should render at ${route}`).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 }).first(), `report heading should render at ${route}`).toBeVisible({ timeout: 15_000 });
      await expect(page.locator("body"), `route should not render a Desktop runtime error at ${route}`).not.toContainText("React Runtime Crash!");
    } else {
      await expect(page.locator("main").first(), `main content should render at ${route}`).toBeVisible({ timeout: 15_000 });
      await expect(page.locator("body"), `route should not render a Next error at ${route}`).not.toContainText("Application error");
    }
    await page.waitForTimeout(250);
  }

  expect(pageErrors, "Browser-side exceptions across report routes").toEqual([]);
  expect(apiFailures, "Live report API responses with error status").toEqual([]);
});
