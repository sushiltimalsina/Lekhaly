import { expect, test, type Page } from "@playwright/test";

async function stubVoucherEditor(page: Page) {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { id: "company-1", name: "E2E Company", onboardingCompleted: true } }));
  await page.route("**/v1/fiscal-sessions/active", (route) => route.fulfill({ status: 404, json: { message: "No active session" } }));
  await page.route("**/v1/accounts**", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/parties**", (route) => route.fulfill({ json: [] }));
  await page.route("**/v1/vouchers?**", (route) => route.fulfill({ json: { items: [] } }));
}

for (const kind of ["receipt", "payment"] as const) {
  const label = kind === "receipt" ? "Receipt" : "Payment";
  test(`${kind} draft requires a date and a ledger for every entered amount`, async ({ page }) => {
    await stubVoucherEditor(page);
    let draftRequests = 0;
    await page.route("**/v1/vouchers/draft", async (route) => {
      draftRequests += 1;
      await route.fulfill({ status: 201, json: { id: `${kind}-draft`, status: "draft" } });
    });

    await page.goto(`/${kind}s/create`);
    const debitRow = page.getByRole("row").filter({
      has: page.getByRole("button", { name: "DR", exact: true })
    });
    const creditRow = page.getByRole("row").filter({
      has: page.getByRole("button", { name: "CR", exact: true })
    });
    await debitRow.locator('input[type="number"]:enabled').fill("100");
    await creditRow.locator('input[type="number"]:enabled').fill("100");
    await expect(page.getByText("BALANCED")).toBeVisible();
    await page.getByRole("button", { name: `Save ${label}` }).click();
    await expect(page.getByText("Enter a voucher date.")).toBeVisible();

    await page.getByPlaceholder("YYYY-MM-DD").first().fill("2026-12-07");
    await page.getByRole("button", { name: `Save ${label}` }).click();
    await expect(page.getByText(/Line 1: Select an account or party\./)).toBeVisible();
    expect(draftRequests).toBe(0);
  });
}
