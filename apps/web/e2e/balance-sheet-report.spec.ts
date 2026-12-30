import { expect, test } from "@playwright/test";

const baseReport = {
  company: {
    id: "company-1",
    name: "Balance Sheet E2E",
    baseCurrency: "NPR",
    tradeName: "Example Trading",
    ownerName: "Owner",
    legalStructure: "Private Limited",
    industry: null,
    address: null,
    country: "Nepal",
    panNumber: "123456789",
    vatNumber: null,
    companyRegistrationNumber: null
  },
  reportingFramework: null,
  asOf: "2026-06-30T00:00:00.000Z",
  period: { from: "2026-01-01T00:00:00.000Z", to: "2026-06-30T00:00:00.000Z" },
  fiscalSession: {
    id: "session-1",
    name: "FY 2026",
    startDate: "2026-01-01T00:00:00.000Z",
    endDate: "2026-12-31T00:00:00.000Z",
    previousEndDate: "2025-12-31T00:00:00.000Z"
  },
  datePresets: {
    today: "2026-06-30T00:00:00.000Z",
    thisMonthEnd: "2026-06-30T00:00:00.000Z",
    previousMonthEnd: "2026-05-31T00:00:00.000Z",
    thisFiscalYearEnd: "2026-12-31T00:00:00.000Z",
    previousFiscalYearEnd: "2025-12-31T00:00:00.000Z"
  },
  rows: [
    {
      accountId: "assets",
      accountCode: "1000",
      name: "Assets",
      type: "asset",
      section: "assets",
      parentId: null,
      isGroup: true,
      isPostable: false,
      isActive: true,
      level: 0,
      isContra: false,
      balance: "0",
      subtotal: "1000",
      comparativeBalance: null,
      comparativeSubtotal: null,
      varianceBalance: null,
      varianceSubtotal: null,
      classification: null,
      isCalculated: false
    },
    {
      accountId: "cash",
      accountCode: "1010",
      name: "Cash",
      type: "asset",
      section: "assets",
      parentId: "assets",
      isGroup: false,
      isPostable: true,
      isActive: true,
      level: 1,
      isContra: false,
      balance: "1000",
      subtotal: "1000",
      comparativeBalance: null,
      comparativeSubtotal: null,
      varianceBalance: null,
      varianceSubtotal: null,
      classification: null,
      isCalculated: false
    },
    {
      accountId: "furniture",
      accountCode: "1500",
      name: "Furniture",
      type: "asset",
      section: "assets",
      parentId: "assets",
      isGroup: false,
      isPostable: true,
      isActive: true,
      level: 1,
      isContra: false,
      balance: "0",
      subtotal: "0",
      comparativeBalance: null,
      comparativeSubtotal: null,
      varianceBalance: null,
      varianceSubtotal: null,
      classification: "non-current",
      isCalculated: false
    },
    {
      accountId: "payables",
      accountCode: "2000",
      name: "Payables",
      type: "liability",
      section: "liabilities",
      parentId: null,
      isGroup: false,
      isPostable: true,
      isActive: true,
      level: 0,
      isContra: false,
      balance: "200",
      subtotal: "200",
      comparativeBalance: null,
      comparativeSubtotal: null,
      varianceBalance: null,
      varianceSubtotal: null,
      classification: null,
      isCalculated: false
    },
    {
      accountId: "capital",
      accountCode: "3000",
      name: "Capital",
      type: "equity",
      section: "equity",
      parentId: null,
      isGroup: false,
      isPostable: true,
      isActive: true,
      level: 0,
      isContra: false,
      balance: "720",
      subtotal: "720",
      comparativeBalance: null,
      comparativeSubtotal: null,
      varianceBalance: null,
      varianceSubtotal: null,
      classification: null,
      isCalculated: false
    },
    {
      accountId: null,
      accountCode: null,
      name: "Untransferred current period profit or loss",
      type: "equity",
      section: "equity",
      parentId: null,
      isGroup: false,
      isPostable: false,
      isActive: true,
      level: 0,
      isContra: false,
      balance: "80",
      subtotal: "80",
      comparativeBalance: null,
      comparativeSubtotal: null,
      varianceBalance: null,
      varianceSubtotal: null,
      classification: null,
      isCalculated: true
    }
  ],
  totals: {
    assets: "1000",
    liabilities: "200",
    equity: "720",
    currentPeriodProfit: "80",
    equityIncludingProfit: "800",
    liabilitiesAndEquity: "1000",
    balanceDifference: "0",
    balanced: true
  },
  ratios: {
    workingCapital: null,
    currentRatio: null,
    quickRatio: null,
    liabilitiesToAssetsPercent: "20",
    equityToAssetsPercent: "80"
  },
  classification: {
    configured: false,
    unclassifiedAssetAccounts: 1,
    unclassifiedLiabilityAccounts: 1,
    reason: "Chart of accounts has no explicit current/non-current classification."
  },
  integrity: { pendingVoucherCount: 0 },
  comparison: null
};

test("refreshes an open Balance Sheet when a group is added and a ledger is posted", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", onboardingCompleted: true } }));
  let revision = "0";
  let notify: (() => void) | undefined;
  await page.route("**/v1/reports/balance-sheet/updates**", async (route) => {
    if (new URL(route.request().url()).searchParams.get("since") === revision) {
      await new Promise<void>((resolve) => { notify = resolve; });
    }
    await route.fulfill({ json: { revision } });
  });
  const heading = { ...baseReport.rows[0], accountId: "new-group", accountCode: "1900", name: "New equipment heading", subtotal: "0" };
  const posted = { ...baseReport.rows[1], accountId: "new-ledger", accountCode: "1901", name: "New equipment ledger", parentId: heading.accountId, balance: "250", subtotal: "250" };
  await page.route(/\/v1\/reports\/balance-sheet(?:\?|$)/, (route) => route.fulfill({ json: {
    ...baseReport,
    rows: [...baseReport.rows, ...(revision === "0" ? [] : [{ ...heading, subtotal: revision === "2" ? "250" : "0" }]), ...(revision === "2" ? [posted] : [])],
    totals: { ...baseReport.totals, assets: revision === "2" ? "1250" : "1000" }
  } }));
  const advance = async (next: string) => {
    await expect.poll(() => Boolean(notify)).toBe(true);
    revision = next;
    const wake = notify;
    notify = undefined;
    wake?.();
  };
  await page.goto("/reports/balance-sheet");
  await expect(page.getByTestId("balance-sheet-summary-assets")).toContainText("1,000.00", { timeout: 25_000 });
  await advance("1");
  await expect(page.getByText(heading.name, { exact: true })).toBeVisible();
  await advance("2");
  await expect(page.getByText(posted.name, { exact: true })).toBeVisible();
  await expect(page.getByTestId("balance-sheet-summary-assets")).toContainText("1,250.00");
});

test("balance sheet keeps summary totals independent of filters and displays comparative detail", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    localStorage.setItem("lekhaly_token", "playwright-placeholder");
    localStorage.removeItem("lekhaly:balance-sheet:preferences");
    sessionStorage.setItem("lekhaly:balance-sheet:state", JSON.stringify({
      asOf: "2026-06-30",
      comparison: "none",
      search: ""
    }));
  });
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "Balance Sheet E2E", baseCurrency: "NPR", onboardingCompleted: true }
  }));
  await page.route("**/v1/reports/balance-sheet/updates**", (route) => route.abort());
  await page.route(/\/v1\/reports\/balance-sheet(?:\?|$)/, (route) => {
    const url = new URL(route.request().url());
    const comparison = url.searchParams.get("comparison");
    if (comparison === "same-date-last-year") {
      return route.fulfill({
        json: {
          ...baseReport,
          rows: baseReport.rows.map((row) => ({
            ...row,
            comparativeBalance: row.balance,
            comparativeSubtotal: row.subtotal,
            varianceBalance: "0",
            varianceSubtotal: "0"
          })),
          comparison: {
            mode: "same-date-last-year",
            asOf: "2025-06-30T00:00:00.000Z",
            period: { from: "2025-01-01T00:00:00.000Z", to: "2025-06-30T00:00:00.000Z" },
            totals: baseReport.totals,
            variances: {
              assets: "0",
              liabilities: "0",
              equity: "0",
              currentPeriodProfit: "0",
              equityIncludingProfit: "0",
              liabilitiesAndEquity: "0",
              balanceDifference: "0"
            }
          }
        }
      });
    }
    return route.fulfill({ json: baseReport });
  });
  await page.route("**/v1/reports/export", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      report: "balance-sheet", format: "csv", comparison: "same-date-last-year"
    });
    return route.fulfill({ json: { fileName: "balance-sheet.csv", contentBase64: Buffer.from("Balance Sheet\n").toString("base64") } });
  });

  await page.goto("/reports/balance-sheet", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Balance Sheet", exact: true }).first()).toBeVisible();
  await expect(page.getByText("The balance sheet equation is verified.")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("balance-sheet-summary-assets").getByText("Total assets", { exact: true })).toBeVisible();
  await expect(page.getByText(/1,000\.00/).first()).toBeVisible();
  await expect(page.getByTestId("balance-sheet-summary-assets")).toHaveClass(/border-\[#5F83F1\]\/25/);
  await expect(page.getByTestId("balance-sheet-summary-liabilities")).toHaveClass(/border-\[#E77D36\]\/25/);
  await expect(page.getByTestId("balance-sheet-summary-equity")).toHaveClass(/border-\[#7168E8\]\/25/);
  await expect(page.getByTestId("balance-sheet-section-assets")).toHaveClass(/border-\[#5F83F1\]\/25/);
  await expect(page.getByTestId("balance-sheet-section-liabilities")).toHaveClass(/border-\[#E77D36\]\/25/);
  await expect(page.getByTestId("balance-sheet-section-equity")).toHaveClass(/border-\[#7168E8\]\/25/);

  const sideTotals = page.getByLabel("Balance Sheet side totals");
  for (const layout of ["Horizontal", "Vertical"]) {
    const layoutButton = page.getByRole("button", { name: layout, exact: true });
    await layoutButton.click();
    await expect(layoutButton).toHaveAttribute("aria-pressed", "true");
    await expect(sideTotals).toContainText(/Total assets.*1,000\.00/);
    await expect(sideTotals).toContainText(/Total liabilities and equity.*1,000\.00/);
  }

  const filters = page.getByRole("button", { name: "Filters" });
  await filters.click();
  await page.getByLabel("Account type").selectOption("asset");
  await filters.click();
  await expect(page.getByRole("table").getByText("Payables")).toHaveCount(0);
  await expect(page.getByRole("status").getByText(/2000.*Payables/)).toBeVisible();
  await expect(page.getByText("Summary totals are company-wide; account search and display filters only change the detail rows.").first()).toBeVisible();
  await page.getByPlaceholder("Search account name or code").fill("Cash");
  await expect(page.getByRole("button", { name: "Cash" })).toBeVisible();
  await expect(page.getByText(/1,000\.00/).first()).toBeVisible();
  await expect(sideTotals).toContainText(/Total liabilities and equity.*1,000\.00/);
  await page.getByPlaceholder("Search account name or code").fill("Furniture");
  await expect(page.getByRole("button", { name: "Furniture" })).toBeVisible();
  await expect(page.getByRole("row").filter({ has: page.getByRole("button", { name: "Furniture" }) })).toContainText("0.00");

  await filters.click();
  await page.getByLabel("Compare with").selectOption("same-date-last-year");
  await expect(page.getByRole("columnheader", { name: "Comparative" }).first()).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Variance" }).first()).toBeVisible();
  await expect(page.getByText("Compared with 2025-06-30")).toBeVisible();
  await expect(sideTotals.getByText(/Comparative.*1,000\.00/)).toHaveCount(2);
  await expect(sideTotals.getByText(/Variance.*0\.00/)).toHaveCount(2);
  await page.evaluate(() => { window.print = () => { document.body.dataset.balanceSheetPrinted = "true"; }; });
  await page.getByRole("button", { name: "Print", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-balance-sheet-printed", "true");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15_000 }),
    page.getByText("CSV", { exact: true }).click()
  ]);
  expect(download.suggestedFilename()).toBe("balance-sheet.csv");
});

test("keeps a dated Balance Sheet snapshot through an outage and refreshes on reconnect", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    localStorage.setItem("lekhaly.dateFormat", "bs");
    localStorage.setItem("lekhaly.settings", JSON.stringify({ language: "ne" }));
    const payload = btoa(JSON.stringify({ sub: "snapshot-user", companyId: "company-1", perms: ["reports.view"], exp: Math.floor(Date.now() / 1_000) + 3_600 }));
    if (!localStorage.getItem("lekhaly_token")) localStorage.setItem("lekhaly_token", `fixture.${payload}.test`);
    if (!sessionStorage.getItem("lekhaly:balance-sheet:state")) sessionStorage.setItem("lekhaly:balance-sheet:state", JSON.stringify({
      asOf: "2026-06-30", datePreset: "custom", comparison: "none"
    }));
  });
  let available = true;
  let assets = "1000";
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", onboardingCompleted: true } }));
  await page.route("**/v1/reports/balance-sheet/updates**", (route) => route.fulfill({ status: 404, json: {} }));
  await page.route(/\/v1\/reports\/balance-sheet(?:\?|$)/, (route) => available
    ? route.fulfill({ json: { ...baseReport, totals: { ...baseReport.totals, assets } } })
    : route.abort());

  await page.goto("/reports/balance-sheet");
  const total = page.getByTestId("balance-sheet-summary-assets");
  const offline = page.getByRole("status").filter({ hasText: "Offline · Showing balances last updated" });
  await expect(total).toContainText("1,000.00", { timeout: 25_000 });
  available = false;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(offline).toBeVisible();
  await expect(total).toContainText("1,000.00");
  await page.reload();
  await expect(offline).toBeVisible();
  await expect(total).toContainText("1,000.00");
  await expect(page.locator('header[aria-label="Balance Sheet heading"]')).toHaveText(/^वासलात\s*Balance Sheet E2E\s*मिति १६ असार २०८३ सम्म$/);
  await expect(page.getByRole("button", { name: "Print", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Export", exact: true })).toBeDisabled();

  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByLabel("Compare with").selectOption("same-date-last-year");
  await expect(page.getByRole("alert").filter({ hasText: "Balance Sheet unavailable" })).toBeVisible();
  await expect(total).toHaveCount(0);
  await page.getByLabel("Compare with").selectOption("none");
  await expect(total).toContainText("1,000.00");

  assets = "1250";
  available = true;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(total).toContainText("1,250.00");
  await expect(offline).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Export", exact: true })).toBeEnabled();

  available = false;
  await page.evaluate(() => {
    const payload = btoa(JSON.stringify({ sub: "different-user", companyId: "company-1", perms: ["reports.view"], exp: Math.floor(Date.now() / 1_000) + 3_600 }));
    localStorage.setItem("lekhaly_token", `fixture.${payload}.test`);
  });
  await page.reload();
  await expect(page.getByRole("alert").filter({ hasText: "Balance Sheet unavailable" })).toBeVisible();
  await expect(total).toHaveCount(0);
});

test("configures reporting in settings and keeps the Balance Sheet read-only", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    localStorage.setItem("lekhaly_token", "playwright-placeholder");
    localStorage.setItem("lekhaly.dateFormat", "ad");
  });
  let framework: string | null = null;
  let groupClass: string | null = null;
  let accountClass: string | null = null;
  await page.route("**/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/fiscal-sessions/active")) return route.fulfill({ body: "null", contentType: "application/json" });
    if (path.endsWith("/inventory/settings")) return route.fulfill({ json: {} });
    return route.fulfill({ json: [] });
  });
  await page.route("**/v1/accounts?*", (route) => route.fulfill({ json: [
    { id: "cash", code: "1010", name: "Cash", type: "asset", isGroup: false, isActive: true, isPostable: true },
    { id: "assets", code: "1000", name: "Assets", type: "asset", isGroup: true, isActive: true, isPostable: false }
  ] }));
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "Balance Sheet E2E", baseCurrency: "NPR", onboardingCompleted: true,
      reportingFramework: framework, canConfigureReporting: true }
  }));
  await page.route("**/v1/auth/company/reporting-framework", (route) => {
    expect(route.request().method()).toBe("PATCH");
    expect(route.request().postDataJSON()).toEqual({ framework: "nfrs_sme" });
    framework = "nfrs_sme";
    return route.fulfill({ json: { reportingFramework: framework } });
  });
  await page.route("**/v1/accounts/balance-sheet-classifications", (route) => route.fulfill({
    json: { canConfigure: true, accounts: [
      { id: "assets", code: "1000", name: "Assets", type: "asset", isGroup: true, isActive: true,
        balanceSheetClass: groupClass, classification: groupClass, source: groupClass ? "explicit" : null },
      { id: "cash", code: "1010", name: "Cash", type: "asset", isGroup: false, isActive: true,
        balanceSheetClass: accountClass, classification: accountClass || groupClass, source: accountClass ? "explicit" : groupClass ? "group" : null }
    ] }
  }));
  await page.route("**/v1/reports/balance-sheet/updates**", (route) => route.abort());
  await page.route(/\/v1\/reports\/balance-sheet(?:\?|$)/, async (route) => {
    expect(route.request().method()).toBe("GET");
    const classified = Boolean(groupClass || accountClass);
    return route.fulfill({ json: {
      ...baseReport,
      canConfigure: true,
      canViewChartOfAccounts: true,
      reportingFramework: framework ? "NFRS for SMEs" : null,
      reportingFrameworkCode: framework ? "nfrs_sme" : null,
      rows: baseReport.rows.map((row) => ({ ...row, classification: row.type === "liability" || classified && row.type === "asset" ? "current" : null })),
      classification: {
        ...baseReport.classification,
        configured: classified,
        unclassifiedAssetAccounts: classified ? 0 : 1,
        unclassifiedLiabilityAccounts: 0,
        maturity: {
          assets: { current: classified ? "1000" : "0", nonCurrent: "0", unclassified: classified ? "0" : "1000" },
          liabilities: { current: "200", nonCurrent: "0", unclassified: "0" }
        }
      },
      ratios: { ...baseReport.ratios, workingCapital: classified ? "800" : null },
      integrity: {
        pendingVoucherCount: 1,
        pendingVoucherThrough: "2026-06-30T18:14:59.999Z",
        pendingVouchers: [{ id: "pending-1", voucherNumber: "RV-1", voucherType: "receipt", voucherDate: "2026-06-30T00:00:00.000Z", status: "draft" }]
      }
    } });
  });
  await page.route(/\/v1\/accounts\/(assets|cash)$/, async (route) => {
    expect(route.request().method()).toBe("PUT");
    const { balanceSheetClass } = route.request().postDataJSON();
    if (route.request().url().endsWith("/assets")) groupClass = balanceSheetClass;
    else accountClass = balanceSheetClass;
    return route.fulfill({ json: {} });
  });
  await page.goto("/configuration");
  const accountingSettings = page.getByRole("button", { name: /Company Accounting Settings/ });
  await expect(accountingSettings).toBeVisible({ timeout: 25_000 });
  await accountingSettings.click();
  await page.getByRole("radio", { name: /NFRS for SMEs/ }).click();
  await page.getByRole("button", { name: "Save Framework" }).click();
  await expect(page.getByText("Reporting framework saved.")).toBeVisible();
  await page.goto("/reports/balance-sheet");
  await expect(page.getByText("Reporting framework · NFRS for SMEs")).toBeVisible();
  const heading = page.locator('header[aria-label="Balance Sheet heading"]');
  await expect(heading).toHaveClass(/text-center/);
  await expect(heading).toHaveText(/^Balance Sheet\s*Balance Sheet E2E\s*As of 30th June 2026$/);
  await expect(page.getByLabel("Reporting framework")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save classification" })).toHaveCount(0);
  const classificationWarning = page.getByRole("status").filter({ hasText: "nonzero balance without a maturity classification" });
  await classificationWarning.getByRole("link", { name: "Review maturity override" }).click();
  await expect(page).toHaveURL(/\/reports\/ledger\?accountId=cash&maturityOverride=1/, { timeout: 30_000 });
  await page.getByText("Advanced Balance Sheet maturity classification", { exact: true }).click();
  await expect(page.getByText("Not configured", { exact: true })).toBeVisible();
  await expect(page.getByText("Unclassified", { exact: true })).toBeVisible();
  await page.getByLabel("Override maturity classification").selectOption("non_current");
  await page.getByRole("button", { name: "Save override" }).click();
  await expect(page.getByText("Maturity override saved.")).toBeVisible();
  await expect(page.getByText("Non-current (set directly)", { exact: true })).toBeVisible();
  await page.getByLabel("Override maturity classification").selectOption("");
  await page.getByRole("button", { name: "Save override" }).click();
  await expect(page.getByText("Maturity override saved.")).toBeVisible();
  await expect(page.getByText("Unclassified", { exact: true })).toBeVisible();
  await page.goto("/reports/balance-sheet");
  await expect(page.getByText("Reporting framework · NFRS for SMEs")).toBeVisible();
  await expect(classificationWarning).toBeVisible();
  await expect(page.getByText("Working capital", { exact: true }).locator("..")).toContainText("Not available");
  const totals = page.getByTestId("balance-sheet-summary-assets").locator("..");
  const warning = totals.locator("xpath=following-sibling::*[1]").getByText("1 unposted voucher excluded", { exact: true });
  await warning.click();
  await expect(page.getByText(/RV-1.*Draft/)).toBeVisible();
  const unpostedLink = page.getByRole("link", { name: "View unposted vouchers" });
  if (await unpostedLink.count()) {
    await expect(unpostedLink).toHaveAttribute("href", /\/vouchers\?status=unposted&to=/);
    await unpostedLink.click();
  } else {
    await page.getByRole("button", { name: "View unposted vouchers" }).click();
  }
  await expect(page).toHaveURL(/\/vouchers\?status=unposted&to=/);
});
