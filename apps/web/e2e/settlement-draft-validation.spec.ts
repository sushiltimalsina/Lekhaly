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
      const payload = route.request().postDataJSON();
      if (!payload.lines?.length) {
        await route.fulfill({ status: 400, json: { message: "lines must contain at least 1 element" } });
        return;
      }
      await route.fulfill({ status: 201, json: { id: `${kind}-draft`, status: "draft" } });
    });

    await page.goto(`/${kind}s/create`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Boolean((window as any).lekhalyUnsavedChanges));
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

    await debitRow.locator('input[type="number"]:enabled').fill("");
    await creditRow.locator('input[type="number"]:enabled').fill("");
    await page.getByRole("button", { name: `Save ${label}` }).click();
    await expect(page.getByText("lines must contain at least 1 element")).toBeVisible();
    expect(draftRequests).toBe(1);
    await expect(page).toHaveURL(new RegExp(`/${kind}s/create$`));
  });

  test(`${kind} Save as Draft leaves the form open when the API rejects a date-only draft`, async ({ page }) => {
    await stubVoucherEditor(page);
    await page.route("**/v1/vouchers/draft", (route) =>
      route.fulfill({ status: 400, json: { message: "lines must contain at least 1 element" } })
    );

    await page.goto(`/${kind}s/create`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Boolean((window as any).lekhalyUnsavedChanges));
    await page.getByPlaceholder("YYYY-MM-DD").first().fill("2026-12-07");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Discard unsaved changes?" })).toBeVisible();
    await page.getByRole("button", { name: "Save as Draft" }).click();
    await expect(page.getByRole("heading", { name: "Discard unsaved changes?" })).toBeVisible();
    await expect(page.getByText("The draft could not be saved. Correct the form errors and try again.")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/${kind}s/create$`));
  });

  test(`${kind} edits an existing draft in place before leaving`, async ({ page }) => {
    await stubVoucherEditor(page);
    const id = "existing-draft";
    let updateRequests = 0;
    let createRequests = 0;
    let rejectUpdate = true;
    await page.route(`**/v1/vouchers/${id}`, (route) =>
      route.fulfill({
        json: {
          id,
          status: "draft",
          voucherType: kind,
          voucherDate: "2026-12-01",
          voucherDateBs: "2083-08-16",
          lines: [
            { accountId: "11111111-1111-4111-8111-111111111111", debit: 100, credit: 0 },
            { accountId: "22222222-2222-4222-8222-222222222222", debit: 0, credit: 100 },
          ],
        },
      })
    );
    await page.route(`**/v1/vouchers/${id}/draft`, async (route) => {
      updateRequests += 1;
      if (rejectUpdate) {
        await route.fulfill({ status: 400, json: { message: "update failed" } });
        return;
      }
      await route.fulfill({ status: 200, json: { id, status: "draft" } });
    });
    await page.route("**/v1/vouchers/draft", async (route) => {
      createRequests += 1;
      await route.fulfill({ status: 201, json: { id: "duplicate", status: "draft" } });
    });

    await page.goto(`/${kind}s/create?id=${id}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Boolean((window as any).lekhalyUnsavedChanges));
    await page.waitForResponse((response) =>
      response.url().includes(`/v1/vouchers/${id}`) && response.request().method() === "GET"
    );
    await page.getByPlaceholder("YYYY-MM-DD").first().fill("2026-12-07");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Discard unsaved changes?" })).toBeVisible();
    await page.getByRole("button", { name: "Save as Draft" }).click();
    await expect(page.getByRole("heading", { name: "Discard unsaved changes?" })).toBeVisible();
    await expect(page.getByText("update failed")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/${kind}s/create\\?id=${id}$`));

    rejectUpdate = false;
    await page.getByRole("button", { name: "Save as Draft" }).click();
    await expect(page).not.toHaveURL(new RegExp(`/${kind}s/create\\?id=${id}$`));
    expect(updateRequests).toBe(2);
    expect(createRequests).toBe(0);
  });

  test(`${kind} Keep Editing preserves changes and Discard leaves without saving`, async ({ page }) => {
    await stubVoucherEditor(page);
    let draftRequests = 0;
    await page.route("**/v1/vouchers/draft", async (route) => {
      draftRequests += 1;
      await route.fulfill({ status: 201, json: { id: "unexpected", status: "draft" } });
    });

    await page.goto(`/${kind}s/create`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Boolean((window as any).lekhalyUnsavedChanges));
    await page.getByPlaceholder("YYYY-MM-DD").first().fill("2026-12-07");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Discard unsaved changes?" })).toBeVisible();
    await page.getByRole("button", { name: "Keep Editing" }).click();
    await expect(page.getByRole("heading", { name: "Discard unsaved changes?" })).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/${kind}s/create$`));

    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.getByRole("button", { name: "Discard Changes" }).click();
    await expect(page).not.toHaveURL(new RegExp(`/${kind}s/create$`));
    expect(draftRequests).toBe(0);
  });
}
