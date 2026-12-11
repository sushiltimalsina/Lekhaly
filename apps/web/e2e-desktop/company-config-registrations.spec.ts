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
  await page.route("**/v1/auth/company/registrations**", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: registrations });
    if (route.request().method() === "POST") {
      const created = { id: "reg-2", ...route.request().postDataJSON() };
      registrations = [...registrations, created];
      return route.fulfill({ status: 201, json: created });
    }
    if (route.request().method() === "PATCH") {
      const id = new URL(route.request().url()).pathname.split("/").pop();
      const updated = { ...registrations.find((registration) => registration.id === id), ...route.request().postDataJSON() };
      registrations = registrations.map((registration) => registration.id === id ? updated : registration);
      return route.fulfill({ json: updated });
    }
    if (route.request().method() === "DELETE") {
      const id = new URL(route.request().url()).pathname.split("/").pop()!;
      registrations = registrations.filter((registration) => registration.id !== id);
      return route.fulfill({ json: { id, deleted: true } });
    }
  });

  await page.goto("/configuration", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: /Company Configuration/ })).toBeVisible();
  await page.screenshot({ path: path.resolve(process.cwd(), "../../docs/implementation/screenshots/company-configuration-desktop-before.png"), fullPage: true });
  await page.getByRole("button", { name: /Company Configuration/ }).click();
  await expect(page.getByText("Company Information", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Additional Registrations" })).toBeVisible();
  await expect(await page.locator("details > summary").allTextContents()).toEqual([
    "Company Information", "Tax Registration", "Business Registration", "Registered Address", "Contact Information",
  ]);
  await page.screenshot({ path: path.resolve(process.cwd(), "../../docs/implementation/screenshots/company-configuration-desktop-after.png"), fullPage: true });
  await page.getByRole("button", { name: "+ Add Registration" }).click();
  await page.getByLabel("Registration Type").selectOption("industry_registration");
  await page.getByRole("textbox", { name: "Registration Number", exact: true }).fill("IND-100");
  await page.getByRole("button", { name: "Add Registration", exact: true }).click();
  const registrationRow = page.getByRole("button", { name: /industry registration.*IND-100/i });
  await expect(registrationRow).toBeVisible();
  await registrationRow.click();
  await page.getByRole("textbox", { name: "Registration Number", exact: true }).last().fill("IND-101");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const updatedRow = page.getByRole("button", { name: /industry registration.*IND-101/i });
  await expect(updatedRow).toBeVisible();
  page.once("dialog", (dialog) => { void dialog.accept(); });
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(updatedRow).toHaveCount(0);
});
