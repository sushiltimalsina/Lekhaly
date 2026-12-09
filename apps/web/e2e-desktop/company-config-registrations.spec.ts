import { expect, test } from "@playwright/test";

test("desktop company configuration retrieves and adds normalized registrations", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "desktop-placeholder"));
  let addedRegistration: Record<string, unknown> | null = null;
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
      { id: "reg-1", type: "municipal_registration", number: "MUN-1", issuingAuthority: "Municipality" },
      ...(addedRegistration ? [addedRegistration] : [])
    ] });
    if (route.request().method() === "POST") {
      addedRegistration = { id: "reg-2", ...route.request().postDataJSON() };
      return route.fulfill({ status: 201, json: addedRegistration });
    }
  });

  const companyLoaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/v1/auth/company");
  await page.goto("/configuration", { waitUntil: "domcontentloaded" });
  await companyLoaded;
  await expect(page.getByText("Company Information")).toBeVisible();
  await page.getByRole("button", { name: /Company Information/ }).click();
  await expect(page.getByText("Additional Registrations")).toBeVisible();
  await page.getByRole("button", { name: "+ Add Registration" }).click();
  await page.getByLabel("Registration Type").selectOption("industry_registration");
  await page.getByLabel("Registration Number").fill("IND-100");
  await page.getByRole("button", { name: "Add Registration", exact: true }).click();
  await expect(page.getByText(/IND-100/)).toBeVisible();
});
