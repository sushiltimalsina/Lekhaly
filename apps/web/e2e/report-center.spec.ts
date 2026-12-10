import { expect, test } from "@playwright/test";

test.setTimeout(120_000);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "report-center-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({
    json: { id: "company-1", name: "Reports E2E", onboardingCompleted: true },
  }));
  await page.route("**/v1/inventory/settings", (route) => route.fulfill({
    json: { inventoryTrackingEnabled: true },
  }));
});

test("Reports Center searches reports and persists favorites", async ({ page }) => {
  await page.goto("/reports", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Reports Center" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Fixed Assets" })).toBeVisible();

  await page.getByRole("button", { name: "Add Trial Balance to favorites" }).click();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "Favorites" }).click();
  await expect(page.getByRole("heading", { name: "Trial Balance" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Profit & Loss" })).toHaveCount(0);

  await page.getByRole("tab", { name: "All reports" }).click();
  await page.getByRole("searchbox", { name: "Search reports" }).fill("Cash Flow");
  await expect(page.getByRole("heading", { name: "Cash Flow Statement" })).toBeVisible();
  await expect(page.getByText("Incomplete", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open report" })).toHaveCount(0);
});

test("legacy Other Reports URL opens the consolidated center", async ({ page }) => {
  await page.goto("/reports/other", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Reports Center" })).toBeVisible();
});

test("cash-flow route does not show estimated financial values", async ({ page }) => {
  await page.goto("/reports/cash-flow", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "This report is not available yet" })).toBeVisible();
  await expect(page.getByText(/No estimates or sample figures are shown/)).toBeVisible();
  await expect(page.getByText("254000")).toHaveCount(0);
});
