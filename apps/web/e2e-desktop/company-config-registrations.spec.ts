import { expect, test } from "@playwright/test";

test("desktop company configuration retrieves and adds normalized registrations", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "desktop-placeholder"));
  let addedRegistrationPayload: Record<string, unknown> = {};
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
    id: "company-1", name: "Desktop Config Company", onboardingCompleted: true,
    taxRegistrationStatus: "vat_registered", legalStructure: "Private Limited Company",
    ownerName: "Desktop Director", email: "desktop@example.test", website: "https://example.test",
    province: "Bagmati", district: "Kathmandu", localLevel: "Kathmandu Metropolitan City", ward: 1,
  } }));
  await page.route("**/v1/auth/company/registrations", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: [
      { id: "reg-1", type: "municipal_business", number: "MUN-1", issuingAuthority: "Municipality" },
      ...(Object.keys(addedRegistrationPayload).length ? [addedRegistrationPayload] : [])
    ] });
    if (route.request().method() === "POST") {
      addedRegistrationPayload = { id: "reg-2", ...route.request().postDataJSON() };
      return route.fulfill({ status: 201, json: addedRegistrationPayload });
    }
  });

  const companyLoaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/v1/auth/company");
  await page.goto("/configuration", { waitUntil: "domcontentloaded" });
  await companyLoaded;
  await expect(page.getByText("Company Information")).toBeVisible();
  await page.getByRole("button", { name: /Company Information/ }).click();
  await page.getByRole("button", { name: /Contact Information/ }).click();
  await expect(page.getByLabel("Company Email")).toHaveCount(0);
  await page.getByRole("button", { name: /Contact Information/ }).click();
  await page.getByRole("button", { name: /Registered Address/ }).click();
  await expect(page.getByLabel("Province")).toHaveCount(0);
  await page.getByRole("button", { name: /Registered Address/ }).click();
  await expect(page.getByText("Additional Registrations")).toBeVisible();
  await page.getByRole("button", { name: "+ Add Registration" }).click();
  await page.getByLabel("Registration Type").selectOption("industry_registration");
  await page.getByLabel("Registration Number", { exact: true }).fill("IND-100");
  await page.getByLabel("Issue Date").fill("2026-01-15");
  await page.getByRole("button", { name: "Add Registration", exact: true }).click();
  await expect(page.getByText(/IND-100/)).toBeVisible();
  expect(addedRegistrationPayload.issuedAt).toBe("2026-01-15T00:00:00.000Z");
  await expect(page.getByLabel("Company / Business Registration Number")).toBeVisible();
});

test("desktop normalized company registration can be edited and removed", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "desktop-placeholder"));
  let registrations = [{ id: "desktop-registration-1", type: "municipal_business", number: "MUN-D-1", issuingAuthority: "Municipality" }];
  await page.route("**/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (["/v1/units", "/v1/item-groups", "/v1/bill-sundries", "/v1/payment-methods", "/v1/sale-types", "/v1/purchase-types", "/v1/fiscal-sessions", "/v1/warehouses"].includes(path)) return route.fulfill({ json: [] });
    if (path === "/v1/fiscal-sessions/active") return route.fulfill({ json: null });
    if (path === "/v1/inventory/settings") return route.fulfill({ json: { inventoryTrackingEnabled: false } });
    return route.continue();
  });
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: {
    id: "desktop-company-edit", name: "Desktop Config Company", onboardingCompleted: true,
    taxRegistrationStatus: "pan_registered", legalStructure: "Private Limited Company", ownerName: "Director",
    email: "desktop@example.test", province: "Bagmati", district: "Kathmandu", localLevel: "Kathmandu Metropolitan City", ward: 1
  } }));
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
      return route.fulfill({ json: { id: "desktop-registration-1", deleted: true } });
    }
    return route.fulfill({ status: 405, json: { message: "Unsupported method" } });
  });
  const companyLoaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/v1/auth/company");
  await page.goto("/configuration", { waitUntil: "domcontentloaded" });
  await companyLoaded;
  await page.getByRole("button", { name: /Company Information/ }).click();
  await page.getByRole("button", { name: "+ Add Registration" }).click();
  await page.getByRole("button", { name: /MUN-D-1/ }).click();
  await page.getByLabel("Registration Number", { exact: true }).last().fill("MUN-D-2");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: /MUN-D-2/ })).toBeVisible();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("Remove company registration")).toBeVisible();
  await page.getByRole("button", { name: "Remove", exact: true }).last().click();
  await expect(page.getByRole("button", { name: /MUN-D-2/ })).toHaveCount(0);
});
