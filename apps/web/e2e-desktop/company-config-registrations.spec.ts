import { expect, test } from "@playwright/test";
import path from "node:path";

test("desktop company configuration retrieves and adds normalized registrations", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "desktop-placeholder"));
  await page.route("**/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/company/registrations")) return route.fulfill({ json: [] });
    if (path.endsWith("/auth/company")) return route.fulfill({ json: {
      id: "company-1", name: "Desktop Config Company", onboardingCompleted: true,
      taxRegistrationStatus: "vat_registered", legalStructure: "Private Limited Company",
      ownerName: "Desktop Director", email: "desktop@example.test", website: "https://example.test",
      province: "Bagmati", district: "Kathmandu", localLevel: "Kathmandu Metropolitan City", ward: 1,
    } });
    if (path.endsWith("/inventory/settings")) return route.fulfill({ json: {} });
    if (path.endsWith("/fiscal-sessions/active")) return route.fulfill({ json: null });
    return route.fulfill({ json: [] });
  });
  let registrations = [{ id: "reg-1", type: "municipal_business", number: "MUN-1", issuingAuthority: "Municipality" }];
  await page.route("**/v1/auth/company/registrations", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: registrations });
    if (route.request().method() === "POST") {
      const created = { id: "reg-2", ...route.request().postDataJSON() };
      registrations = [...registrations, created];
      return route.fulfill({ status: 201, json: created });
    }
  });

  await page.goto("/configuration", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: /Company Configuration/ })).toBeVisible();
  await page.screenshot({ path: path.resolve(process.cwd(), "../../docs/implementation/screenshots/company-configuration-desktop-before.png"), fullPage: true });
  await page.getByRole("button", { name: /Company Configuration/ }).click();
  await expect(page.getByText("Company Information", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Additional Registrations" })).toBeVisible();
  await page.screenshot({ path: path.resolve(process.cwd(), "../../docs/implementation/screenshots/company-configuration-desktop-after.png"), fullPage: true });
  await page.getByRole("button", { name: "+ Add Registration" }).click();
  await page.getByLabel("Registration Type").selectOption("industry_registration");
  await page.getByRole("textbox", { name: "Registration Number", exact: true }).fill("IND-100");
  await page.getByRole("button", { name: "Add Registration", exact: true }).click();
  await expect(page.getByRole("button", { name: /industry registration.*IND-100/i })).toBeVisible();
});
