import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (["/v1/units", "/v1/item-groups", "/v1/bill-sundries", "/v1/payment-methods", "/v1/sale-types", "/v1/purchase-types", "/v1/fiscal-sessions", "/v1/warehouses"].includes(path)) {
      return route.fulfill({ json: [] });
    }
    if (path === "/v1/fiscal-sessions/active") return route.fulfill({ json: null });
    if (path === "/v1/inventory/settings") return route.fulfill({ json: { inventoryTrackingEnabled: false } });
    return route.continue();
  });
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: {
    id: "company-1", name: "Configured Company", onboardingCompleted: true,
    taxRegistrationStatus: "pending", legalStructure: "Private Limited Company",
    ownerName: "Authorized Director", phone: "9800000000", mobileNumber: "9811111111",
    email: "company@example.test", province: "Bagmati", district: "Kathmandu",
    localLevel: "Kathmandu Metropolitan City", ward: 1,
    registrations: [{ id: "registration-1", type: "municipal_business", number: "MUN-100", issuingAuthority: "Kathmandu", issuedAt: null, expiresAt: null, name: null }]
  } }));
  await page.route("**/v1/auth/company/registrations", (route) => route.fulfill({ json: [
    { id: "registration-1", type: "municipal_business", number: "MUN-100", issuingAuthority: "Kathmandu", issuedAt: null, expiresAt: null, name: null }
  ] }));
});

test("company tax status and additional registration CRUD use normalized API", async ({ page }) => {
  let addedRegistrationPayload: Record<string, unknown> = {};
  await page.route("**/v1/auth/company/registrations", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: [
        { id: "registration-1", type: "municipal_business", number: "MUN-100", issuingAuthority: "Kathmandu" },
        ...(Object.keys(addedRegistrationPayload).length ? [addedRegistrationPayload] : [])
      ] });
      return;
    }
    if (route.request().method() === "POST") {
      addedRegistrationPayload = { id: "registration-2", ...route.request().postDataJSON() };
      await route.fulfill({ status: 201, json: addedRegistrationPayload });
      return;
    }
  });
  const companyLoaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/v1/auth/company");
  await page.goto("/configuration");
  await companyLoaded;
  await page.getByRole("button", { name: /Company Information/ }).click();
  await page.getByRole("button", { name: /Contact Information/ }).click();
  await expect(page.getByLabel("Company Email")).toHaveCount(0);
  await page.getByRole("button", { name: /Contact Information/ }).click();
  await page.getByRole("button", { name: /^Tax Registration$/ }).click();
  await expect(page.getByRole("radio", { name: "Pending" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Tax Registration$/ }).click();
  await page.getByRole("button", { name: /Business Registration/ }).click();
  await expect(page.getByLabel("Company / Business Registration Number")).toHaveCount(0);
  await page.getByRole("button", { name: /Business Registration/ }).click();
  await expect(page.getByText("Additional Registrations")).toBeVisible();
  await page.getByRole("radio", { name: "VAT Registered" }).click();
  await page.getByRole("radio", { name: "Pending" }).click();
  await expect(page.getByRole("radio", { name: "Pending" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "+ Add Registration" }).click();
  await page.getByLabel("Registration Type").selectOption("dftqc");
  await page.getByLabel("Registration Number", { exact: true }).fill("DFTQC-22");
  await page.getByLabel("Issuing Authority").fill("DFTQC");
  await page.getByLabel("Issue Date").fill("2026-01-15");
  await page.getByRole("button", { name: "Add Registration", exact: true }).click();
  await expect(page.getByRole("button", { name: /DFTQC-22/ })).toBeVisible();
  expect(addedRegistrationPayload.issuedAt).toBe("2026-01-15T00:00:00.000Z");
  expect(addedRegistrationPayload.type).toBe("dftqc");
  await expect(page.getByLabel("Company / Business Registration Number")).toBeVisible();
  await page.getByLabel("Legal Structure *").selectOption({ label: "Foreign Company / Branch" });
  await expect(page.getByLabel("Country of Incorporation")).toBeVisible();
  await expect(page.getByLabel("Foreign Registration Number")).toBeVisible();
});

test("company registration permission, conflict and validation errors are explicit", async ({ page }) => {
  await page.route("**/v1/auth/company/registrations", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: [] });
    if (route.request().method() === "POST") {
      await route.fulfill({ status: 409, json: { statusCode: 409, message: "A registration with this type and number already exists" } });
    }
  });
  const companyLoaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/v1/auth/company");
  await page.goto("/configuration");
  await companyLoaded;
  await page.getByRole("button", { name: /Company Information/ }).click();
  await page.getByRole("button", { name: "+ Add Registration" }).click();
  await expect(page.getByText("No additional registrations added.")).toBeVisible();
  await page.getByLabel("Registration Type").selectOption("municipal_business");
  await page.getByRole("button", { name: "Add Registration", exact: true }).click();
  await expect(page.getByText("Select a registration type and enter its registration number.")).toBeVisible();
  await page.getByLabel("Registration Number", { exact: true }).fill("MUN-100");
  await page.getByRole("button", { name: "Add Registration", exact: true }).click();
  await expect(page.getByText("A registration with this type and number already exists.")).toBeVisible();
});

test("company registration can be edited and removed through the normalized API", async ({ page }) => {
  let registrations = [{ id: "registration-edit-1", type: "municipal_business", number: "MUN-100", issuingAuthority: "Kathmandu" }];
  await page.route("**/v1/auth/company/registrations**", async (route) => {
    const method = route.request().method();
    if (method === "GET") return route.fulfill({ json: registrations });
    if (method === "PATCH") {
      const updated = { ...registrations[0], ...route.request().postDataJSON() };
      registrations = [updated];
      return route.fulfill({ json: updated });
    }
    if (method === "DELETE") {
      registrations = [];
      return route.fulfill({ json: { id: "registration-edit-1", deleted: true } });
    }
    return route.fulfill({ status: 405, json: { message: "Unsupported method" } });
  });
  const companyLoaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/v1/auth/company");
  await page.goto("/configuration");
  await companyLoaded;
  await page.getByRole("button", { name: /Company Information/ }).click();
  await page.getByRole("button", { name: "+ Add Registration" }).click();
  await page.getByRole("button", { name: /MUN-100/ }).click();
  await page.getByLabel("Registration Number", { exact: true }).last().fill("MUN-101");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: /MUN-101/ })).toBeVisible();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("Remove company registration")).toBeVisible();
  await page.getByRole("button", { name: "Remove", exact: true }).last().click();
  await expect(page.getByRole("button", { name: /MUN-101/ })).toHaveCount(0);
});
