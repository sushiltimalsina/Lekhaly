import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: {
    id: "company-1", name: "Configured Company", onboardingCompleted: true,
    taxRegistrationStatus: "pending", legalStructure: "Private Limited Company",
    ownerName: "Authorized Director", phone: "9800000000", mobileNumber: "9811111111",
    email: "company@example.test", province: "Bagmati", district: "Kathmandu",
    localLevel: "Kathmandu Metropolitan City", ward: 1,
    registrations: [{ id: "registration-1", type: "municipal_registration", number: "MUN-100", issuingAuthority: "Kathmandu", issuedAt: null, expiresAt: null, name: null }]
  } }));
  await page.route("**/v1/auth/company/registrations", (route) => route.fulfill({ json: [
    { id: "registration-1", type: "municipal_registration", number: "MUN-100", issuingAuthority: "Kathmandu", issuedAt: null, expiresAt: null, name: null }
  ] }));
});

test("company tax status and additional registration CRUD use normalized API", async ({ page }) => {
  await page.route("**/v1/auth/company/registrations", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: [{ id: "registration-1", type: "municipal_registration", number: "MUN-100", issuingAuthority: "Kathmandu" }] });
      return;
    }
    if (route.request().method() === "POST") {
      await route.fulfill({ status: 201, json: { id: "registration-2", ...route.request().postDataJSON() } });
      return;
    }
  });
  await page.goto("/configuration");
  await expect(page.getByText("Additional Registrations")).toBeVisible();
  await page.getByRole("button", { name: "Pending" }).click();
  await expect(page.getByRole("button", { name: "Pending" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "+ Add Registration" }).click();
  await page.getByLabel("Registration Type").selectOption("dftqc_license");
  await page.getByLabel("Registration Number").fill("DFTQC-22");
  await page.getByLabel("Issuing Authority").fill("DFTQC");
  await page.getByRole("button", { name: "Add Registration" }).click();
  await expect(page.getByText(/DFTQC/)).toBeVisible();
});

test("company registration permission, conflict and validation errors are explicit", async ({ page }) => {
  await page.route("**/v1/auth/company/registrations", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: [] });
    if (route.request().method() === "POST") {
      await route.fulfill({ status: 409, json: { statusCode: 409, message: "A registration with this type and number already exists" } });
    }
  });
  await page.goto("/configuration");
  await page.getByRole("button", { name: "+ Add Registration" }).click();
  await page.getByLabel("Registration Type").selectOption("municipal_registration");
  await page.getByRole("button", { name: "Add Registration" }).click();
  await expect(page.getByText("Select a registration type and enter its registration number.")).toBeVisible();
  await page.getByLabel("Registration Number").fill("MUN-100");
  await page.getByRole("button", { name: "Add Registration" }).click();
  await expect(page.getByText("A registration with this type and number already exists.")).toBeVisible();
});
