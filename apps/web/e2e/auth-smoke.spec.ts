import { expect, test } from "@playwright/test";

test("web login screen renders and exposes the primary sign-in form", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByText("Welcome back")).toBeVisible();
  await expect(page.locator("form")).toBeVisible();
});
