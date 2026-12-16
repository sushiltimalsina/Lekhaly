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

test("balance sheet keeps summary totals independent of filters and displays comparative detail", async ({ page }) => {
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
  await page.route("**/v1/reports/balance-sheet**", (route) => {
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

  await page.goto("/reports/balance-sheet", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Balance Sheet", exact: true }).first()).toBeVisible();
  await expect(page.getByText("The balance sheet equation is verified.")).toBeVisible();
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
  await expect(page.getByText("Payables")).toHaveCount(0);
  await expect(page.getByText("Summary totals are company-wide; account search and display filters only change the detail rows.").first()).toBeVisible();
  await page.getByPlaceholder("Search account name or code").fill("Cash");
  await expect(page.getByRole("button", { name: "Cash" })).toBeVisible();
  await expect(page.getByText(/1,000\.00/).first()).toBeVisible();
  await expect(sideTotals).toContainText(/Total liabilities and equity.*1,000\.00/);

  await filters.click();
  await page.getByLabel("Compare with").selectOption("same-date-last-year");
  await expect(page.getByRole("columnheader", { name: "Comparative" }).first()).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Variance" }).first()).toBeVisible();
  await expect(page.getByText("Compared with 2025-06-30")).toBeVisible();
  await expect(sideTotals.getByText(/Comparative.*1,000\.00/)).toHaveCount(2);
  await expect(sideTotals.getByText(/Variance.*0\.00/)).toHaveCount(2);
});

test("saves reporting setup, shows working capital, and opens the unposted voucher review", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "Balance Sheet E2E", baseCurrency: "NPR", onboardingCompleted: true }
  }));
  let framework = false;
  let classified = false;
  await page.route("**/v1/reports/balance-sheet**", async (route) => {
    if (route.request().method() === "PATCH") {
      expect(route.request().postDataJSON()).toEqual({ framework: "nfrs_sme" });
      framework = true;
      return route.fulfill({ json: { reportingFramework: "nfrs_sme" } });
    }
    return route.fulfill({ json: {
      ...baseReport,
      canConfigure: true,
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
  await page.route("**/v1/accounts/*", async (route) => {
    expect(route.request().method()).toBe("PUT");
    expect(route.request().postDataJSON()).toEqual({ balanceSheetClass: "current_quick" });
    classified = true;
    return route.fulfill({ json: {} });
  });
  await page.goto("/reports/balance-sheet");
  await page.getByText("Reporting setup", { exact: false }).first().click();
  await page.getByLabel("Reporting framework").selectOption("nfrs_sme");
  await page.getByRole("button", { name: "Save framework" }).click();
  await expect(page.getByText(/As of .*NFRS for SMEs/)).toBeVisible();
  await page.getByLabel("Account classification").selectOption("current_quick");
  await page.getByRole("button", { name: "Save classification" }).click();
  await expect(page.getByText("Current assets less current liabilities", { exact: true })).toBeVisible();
  await page.getByText("1 unposted voucher", { exact: true }).click();
  await expect(page.getByText(/RV-1.*Draft/)).toBeVisible();
  await page.getByRole("button", { name: "View unposted vouchers" }).click();
  await expect(page).toHaveURL(/\/vouchers\?status=unposted&to=/, { timeout: 20_000 });
});
