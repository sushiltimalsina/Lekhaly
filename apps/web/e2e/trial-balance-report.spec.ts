import { expect, test } from "@playwright/test";

const report = {
  company: { id: "company-1", name: "Trial Balance E2E", baseCurrency: "NPR" },
  period: { from: "2026-07-16T00:00:00.000Z", to: "2027-07-15T23:59:59.999Z" },
  rows: [
    {
      accountId: "assets",
      accountCode: "1000",
      accountName: "Assets",
      accountType: "asset",
      parentId: null,
      isGroup: true,
      isPostable: false,
      isActive: true,
      level: 0,
      openingDebit: "0",
      openingCredit: "0",
      movementDebit: "0",
      movementCredit: "0",
      closingDebit: "0",
      closingCredit: "0",
      subtotal: {
        openingDebit: "100",
        openingCredit: "0",
        movementDebit: "10",
        movementCredit: "0",
        closingDebit: "110",
        closingCredit: "0"
      },
      debit: "0",
      credit: "0"
    },
    {
      accountId: "cash",
      accountCode: "1010",
      accountName: "Cash",
      accountType: "asset",
      parentId: "assets",
      isGroup: false,
      isPostable: true,
      isActive: true,
      level: 1,
      openingDebit: "100",
      openingCredit: "0",
      movementDebit: "10",
      movementCredit: "0",
      closingDebit: "110",
      closingCredit: "0",
      subtotal: {
        openingDebit: "100",
        openingCredit: "0",
        movementDebit: "10",
        movementCredit: "0",
        closingDebit: "110",
        closingCredit: "0"
      },
      debit: "110",
      credit: "0"
    },
    {
      accountId: "capital",
      accountCode: "3000",
      accountName: "Capital",
      accountType: "equity",
      parentId: null,
      isGroup: false,
      isPostable: true,
      isActive: true,
      level: 0,
      openingDebit: "0",
      openingCredit: "100",
      movementDebit: "0",
      movementCredit: "10",
      closingDebit: "0",
      closingCredit: "110",
      subtotal: {
        openingDebit: "0",
        openingCredit: "100",
        movementDebit: "0",
        movementCredit: "10",
        closingDebit: "0",
        closingCredit: "110"
      },
      debit: "0",
      credit: "110"
    }
  ],
  totals: {
    openingDebit: "100",
    openingCredit: "100",
    movementDebit: "10",
    movementCredit: "10",
    closingDebit: "110",
    closingCredit: "110"
  },
  reconciliation: {
    opening: { difference: "0", balanced: true },
    movement: { difference: "0", balanced: true },
    closing: { difference: "0", balanced: true }
  },
  totalDebit: "110",
  totalCredit: "110",
  balanced: true
};

test("trial balance switches balance panels without refetching and drills into the selected ledger period", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("lekhaly_token", "playwright-placeholder");
    localStorage.removeItem("lekhaly:trial-balance:preferences");
    sessionStorage.removeItem("lekhaly:trial-balance:state");
  });
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "Trial Balance E2E", baseCurrency: "NPR", onboardingCompleted: true }
  }));
  let reportRequests = 0;
  await page.route("**/v1/reports/trial-balance**", (route) => {
    reportRequests += 1;
    return route.fulfill({ json: report });
  });

  await page.goto("/reports/trial-balance");
  await expect(page.getByRole("heading", { name: "Trial Balance" })).toBeVisible();
  await page.getByRole("button", { name: "Show Back Options" }).click();
  await expect(page.getByRole("menuitem", { name: "Go to Dashboard" })).toBeVisible();
  const filtersButton = page.getByRole("button", { name: /^Filters · / });
  const panel = page.getByRole("dialog", { name: "Filter Settings" });
  await expect(filtersButton).toHaveText("Filters · Closing Balance");
  await expect(page.getByRole("button", { name: "Closing Balance", exact: true })).toHaveCount(0);
  const cashRow = page.getByRole("row").filter({ has: page.getByRole("button", { name: "Open General Ledger for Cash" }) });
  await expect(cashRow).toContainText("110.00");
  expect(reportRequests).toBe(1);

  await filtersButton.click();
  await expect(panel.getByRole("button", { name: "Closing Balance", exact: true })).toHaveAttribute("aria-pressed", "true");
  await panel.getByRole("button", { name: "Opening Balance", exact: true }).click();
  await expect(filtersButton).toHaveText("Filters · Opening Balance");
  await expect(cashRow).toContainText("100.00");
  await panel.getByRole("button", { name: "Period Movement", exact: true }).click();
  await expect(filtersButton).toHaveText("Filters · Period Movement");
  await panel.getByRole("button", { name: "All Columns", exact: true }).click();
  await expect(filtersButton).toHaveText("Filters · All Columns");
  await expect(page.getByRole("columnheader", { name: "Opening Balance" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Period Movement" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Closing Balance" })).toBeVisible();
  const zeroToggle = page.getByRole("switch", { name: "Show zero balances" });
  const codesToggle = page.getByRole("switch", { name: "Show account codes" });
  await page.getByText("Show zero balances", { exact: true }).click();
  await expect(zeroToggle).toBeChecked();
  await page.getByText("Show zero balances", { exact: true }).click();
  await expect(zeroToggle).not.toBeChecked();
  await page.getByText("Show account codes", { exact: true }).click();
  await expect(codesToggle).not.toBeChecked();
  await page.getByText("Show account codes", { exact: true }).click();
  await expect(codesToggle).toBeChecked();
  expect(reportRequests).toBe(1);

  await expect(page.getByText("Flat", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).not.toBeVisible();
  await expect(filtersButton).toBeFocused();
  const expandCollapseButton = page.getByRole("button", { name: /^(Expand|Collapse) all account groups$/ });
  const expandCollapseLabel = await expandCollapseButton.getAttribute("aria-label");
  await expandCollapseButton.click();
  await expect(page.getByRole("button", {
    name: expandCollapseLabel === "Expand all account groups" ? "Collapse all account groups" : "Expand all account groups"
  })).toBeVisible();
  if (expandCollapseLabel === "Collapse all account groups") {
    await page.getByRole("button", { name: "Expand all account groups" }).click();
  }
  await page.getByRole("button", { name: /Open General Ledger for Cash/ }).click();
  await expect(page).toHaveURL(/\/reports\/ledger\?accountId=cash&from=.*&to=.*/, { timeout: 15_000 });
  const ledgerUrl = new URL(page.url());
  expect(ledgerUrl.searchParams.get("from")).toBe(report.period.from);
  expect(ledgerUrl.searchParams.get("to")).toBe(report.period.to);
});

test("trial balance renders a group row when its subtotal is omitted", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("lekhaly_token", "playwright-placeholder");
    localStorage.removeItem("lekhaly:trial-balance:preferences");
    sessionStorage.removeItem("lekhaly:trial-balance:state");
  });
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "Trial Balance E2E", baseCurrency: "NPR", onboardingCompleted: true }
  }));
  await page.route("**/v1/reports/trial-balance**", (route) => route.fulfill({ json: {
    ...report,
    rows: [
      { ...report.rows[0], subtotal: null, closingDebit: "110" },
      report.rows[1]
    ]
  } }));

  await page.goto("/reports/trial-balance");
  const assetsRow = page.getByRole("row").filter({ has: page.getByText("Assets", { exact: true }) });
  await expect(page.getByRole("heading", { name: "Trial Balance" })).toBeVisible();
  await expect(assetsRow).toContainText("110.00");
});

test("shows gross revenue movements and makes historical returns searchable in Sales", async ({ page }) => {
  const amounts = (debit: string, credit: string, closeDebit: string, closeCredit: string) => ({
    openingDebit: "0", openingCredit: "0", movementDebit: debit, movementCredit: credit,
    closingDebit: closeDebit, closingCredit: closeCredit
  });
  const ledger = (code: string, name: string, values: ReturnType<typeof amounts>) => ({
    accountId: code, accountCode: code, accountName: name, accountType: "income", parentId: "4100",
    isGroup: false, isPostable: true, isActive: true, level: 1, ...values,
    debit: values.closingDebit, credit: values.closingCredit, subtotal: values
  });
  const sales = ledger("4110", "Sales", amounts("10000", "222134", "0", "212134"));
  const discounts = ledger("4120", "Sales Discount Given", amounts("1000", "0", "1000", "0"));
  const returns = ledger("4130", "Sales Returns", amounts("2000", "0", "2000", "0"));
  const operations = {
    ...ledger("4100", "Revenue from Operations", amounts("0", "0", "0", "0")),
    isGroup: true, isPostable: false, parentId: null, level: 0,
    subtotal: amounts("13000", "222134", "3000", "212134"),
    revenueNet: { opening: "0", movement: "209134", closing: "209134" }
  };

  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { ...report.company, onboardingCompleted: true } }));
  await page.route("**/v1/reports/trial-balance**", (route) => route.fulfill({ json: {
    ...report, rows: [operations, { ...sales, legacySalesReturns: amounts("10000", "0", "10000", "0") }, discounts, returns]
  } }));
  await page.goto("/reports/trial-balance");
  const revenue = page.getByRole("row").filter({ has: page.getByText("Revenue from Operations", { exact: true }) });
  await expect(revenue).toContainText(/Net closing.*2,09,134\.00.*Cr/);
  await page.getByRole("button", { name: "Filters · Closing Balance", exact: true }).click();
  await page.getByRole("dialog", { name: "Filter Settings" }).getByRole("button", { name: "Period Movement", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(revenue.getByRole("cell").nth(1)).toContainText("13,000.00");
  await expect(revenue.getByRole("cell").nth(2)).toContainText("2,22,134.00");
  await expect(page.getByRole("button", { name: "Open General Ledger for Sales Discount Given" })).toBeVisible();

  await page.getByPlaceholder("Search account name or code").fill("Sales Returns");
  const salesRow = page.getByRole("row").filter({ has: page.getByRole("button", { name: "Open General Ledger for Sales", exact: true }) });
  await expect(salesRow).toContainText(/Includes sales returns posted to this ledger.*10,000\.00.*Dr/);
  await expect(page.getByRole("button", { name: "Open General Ledger for Sales Returns", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open General Ledger for Sales Discount Given" })).toHaveCount(0);
});
