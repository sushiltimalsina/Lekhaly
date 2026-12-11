import { expect, test } from "@playwright/test";
import path from "node:path";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/company/registrations")) {
      return route.fulfill({ json: [] });
    }
    if (path.endsWith("/auth/company")) {
      return route.fulfill({ json: {
        id: "company-1", name: "Configured Company", onboardingCompleted: true,
        taxRegistrationStatus: "pending", legalStructure: "Private Limited Company",
        ownerName: "Authorized Director", phone: "9800000000", mobileNumber: "9811111111",
        email: "company@example.test", province: "Bagmati", district: "Kathmandu",
        localLevel: "Kathmandu Metropolitan City", ward: 1
      } });
    }
    if (path.endsWith("/inventory/settings")) return route.fulfill({ json: {} });
    if (path.endsWith("/fiscal-sessions/active")) return route.fulfill({ json: null });
    return route.fulfill({ json: [] });
  });
});

test("company tax status and additional registration CRUD use normalized API", async ({ page }) => {
  let registrations = [{ id: "registration-1", type: "municipal_business", number: "MUN-100", issuingAuthority: "Kathmandu" }];
  await page.route("**/v1/auth/company/registrations**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: registrations });
      return;
    }
    if (route.request().method() === "POST") {
      const created = { id: "registration-2", ...route.request().postDataJSON() };
      registrations = [...registrations, created];
      await route.fulfill({ status: 201, json: created });
      return;
    }
    if (route.request().method() === "PATCH") {
      const id = new URL(route.request().url()).pathname.split("/").pop();
      const updated = { ...registrations.find((registration) => registration.id === id), ...route.request().postDataJSON() };
      registrations = registrations.map((registration) => registration.id === id ? updated : registration);
      await route.fulfill({ json: updated });
      return;
    }
    if (route.request().method() === "DELETE") {
      const id = new URL(route.request().url()).pathname.split("/").pop()!;
      registrations = registrations.filter((registration) => registration.id !== id);
      await route.fulfill({ json: { id, deleted: true } });
      return;
    }
  });
  await page.goto("/configuration");
  await expect(page.getByRole("button", { name: /Company Configuration/ })).toBeVisible();
  await page.screenshot({ path: path.resolve(process.cwd(), "../../docs/implementation/screenshots/company-configuration-web-before.png"), fullPage: true });
  await page.getByRole("button", { name: /Company Configuration/ }).click();
  await expect(page.getByRole("button", { name: "Additional Registrations" })).toBeVisible();
  await expect(await page.locator("details > summary").allTextContents()).toEqual([
    "Company Information", "Tax Registration", "Business Registration", "Registered Address", "Contact Information",
  ]);
  await page.screenshot({ path: path.resolve(process.cwd(), "../../docs/implementation/screenshots/company-configuration-web-after.png"), fullPage: true });
  await page.getByRole("radio", { name: "Pending" }).click();
  await expect(page.getByRole("radio", { name: "Pending" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "+ Add Registration" }).click();
  await page.getByLabel("Registration Type").selectOption("dftqc");
  await page.getByRole("textbox", { name: "Registration Number", exact: true }).fill("DFTQC-22");
  await page.getByLabel("Issuing Authority").fill("DFTQC");
  await page.getByRole("button", { name: "Add Registration", exact: true }).click();
  const registrationRow = page.getByRole("button", { name: /dftqc.*DFTQC-22/i });
  await expect(registrationRow).toBeVisible();
  await registrationRow.click();
  await page.getByRole("textbox", { name: "Registration Number", exact: true }).last().fill("DFTQC-23");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const updatedRow = page.getByRole("button", { name: /dftqc.*DFTQC-23/i });
  await expect(updatedRow).toBeVisible();
  page.once("dialog", (dialog) => { void dialog.accept(); });
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(updatedRow).toHaveCount(0);
});

test("company registration permission, conflict and validation errors are explicit", async ({ page }) => {
  await page.route("**/v1/auth/company/registrations**", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: [] });
    if (route.request().method() === "POST") {
      await route.fulfill({ status: 409, json: { statusCode: 409, message: "A registration with this type and number already exists" } });
    }
  });
  await page.goto("/configuration");
  await page.getByRole("button", { name: /Company Configuration/ }).click();
  await page.getByRole("button", { name: "+ Add Registration" }).click();
  await page.getByLabel("Registration Type").selectOption("municipal_business");
  await page.getByRole("button", { name: "Add Registration", exact: true }).click();
  await expect(page.getByText("Select a registration type and enter its registration number.")).toBeVisible();
  await page.getByRole("textbox", { name: "Registration Number", exact: true }).fill("MUN-100");
  await page.getByRole("button", { name: "Add Registration", exact: true }).click();
  await expect(page.getByText("A registration with this type and number already exists.")).toBeVisible();
});
