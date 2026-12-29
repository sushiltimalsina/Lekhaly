import { expect, test } from "@playwright/test";

test("profit and loss displays backend net revenue after sales returns and backend profit totals", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "Reports E2E", baseCurrency: "NPR", onboardingCompleted: true },
  }));
  await page.route("**/v1/reports/profit-loss**", (route) => route.fulfill({
    json: {
      companyName: "Reports E2E",
      currency: "NPR",
      period: { from: "2026-07-16T00:00:00.000Z", to: "2027-07-15T23:59:59.999Z" },
      comparisonPeriod: null,
      rows: [
        {
          accountId: "sales-account", accountCode: "4110", name: "Sales",
          type: "income", section: "income", groupName: "Revenue from Operations",
          amount: "210000", label: "4110 Sales",
        },
        {
          accountId: "sales-account", accountCode: "4110", name: "Sales Returns (Sales)",
          type: "income", section: "income", groupName: "Revenue from Operations",
          kind: "sales-return", amount: "-8166", label: "4110 Sales Returns (Sales)",
        },
        {
          accountId: "cogs-account", accountCode: "5110", name: "Cost of Goods Sold",
          type: "expense", section: "cogs", groupName: "Cost of Sales",
          amount: "4557.70", label: "5110 Cost of Goods Sold",
        },
        {
          accountId: "operating-expense", accountCode: "5210", name: "Operating Expenses",
          type: "expense", section: "expense", groupName: "Operating Expenses",
          amount: "18000", label: "5210 Operating Expenses",
        },
        {
          accountId: "finance-cost", accountCode: "5310", name: "Finance Cost",
          type: "expense", section: "finance-costs", groupName: "Finance Costs",
          amount: "120", label: "5310 Finance Cost",
        },
      ],
      totalIncome: "201834",
      totalExpense: "22677.70",
      totalRevenue: "201834",
      costOfSales: "4557.70",
      grossProfit: "197276.30",
      operatingExpenses: "18000",
      operatingProfit: "179276.30",
      otherIncome: "500",
      financeCosts: "120",
      profitBeforeTax: "179656.30",
      incomeTax: "0",
      netProfit: "179656.30",
    },
  }));

  await page.goto("/reports/pl");
  await expect(page.getByRole("heading", { name: "Profit & Loss" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Date: Current Fiscal Year/ })).toBeVisible();
  const backButton = page.getByRole("button", { name: "Back", exact: true });
  await expect(backButton).toBeVisible();
  await page.getByRole("button", { name: "Show Back Options" }).click();
  await expect(page.getByRole("menuitem", { name: "Go to Dashboard" })).toBeVisible();
  await expect(page.getByPlaceholder("Search accounts...")).toBeVisible();
  await expect(page.getByRole("button", { name: /Compare Prev Year/ })).toBeVisible();
  await expect(page.getByText(/2,01,834\.00/).first()).toBeVisible();
  await expect(page.getByText(/1,97,276\.30/).first()).toBeVisible();
  await expect(page.getByText(/1,79,656\.30/).first()).toBeVisible();

  await page.getByRole("button", { name: /Revenue from Operations/ }).click();
  await expect(page.getByText("Less: Sales Returns (Sales)")).toBeVisible();
  await page.getByRole("button", { name: "View Sales in General Ledger" }).click();
  await expect(page).toHaveURL(/\/reports\/ledger\?accountId=sales-account&from=.*&to=.*/, { timeout: 20_000 });
  const ledgerUrl = new URL(page.url());
  expect(ledgerUrl.searchParams.get("from")).toBe("2026-07-16T00:00:00.000Z");
  expect(ledgerUrl.searchParams.get("to")).toBe("2027-07-15T23:59:59.999Z");
});
