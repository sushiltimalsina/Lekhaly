import { expect, test } from "@playwright/test";

test("desktop company configuration retrieves and adds normalized registrations", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "desktop-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: {
    id: "company-1", name: "Desktop Config Company", onboardingCompleted: true,
    taxRegistrationStatus: "vat_registered", legalStructure: "Private Limited Company",
    ownerName: "Desktop Director", email: "desktop@example.test", website: "https://example.test",
    province: "Bagmati", district: "Kathmandu", localLevel: "Kathmandu Metropolitan City", ward: 1,
  } }));
  await page.route("**/v1/auth/company/registrations", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: [
      { id: "reg-1", type: "municipal_registration", number: "MUN-1", issuingAuthority: "Municipality" }
    ] });
    if (route.request().method() === "POST") return route.fulfill({ status: 201, json: {
      id: "reg-2", ...route.request().postDataJSON()
    } });
  });

  await page.goto("/configuration", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Company Information")).toBeVisible();
  await expect(page.getByText("Additional Registrations")).toBeVisible();
  await page.getByRole("button", { name: "+ Add Registration" }).click();
  await page.getByLabel("Registration Type").selectOption("industry_registration");
  await page.getByLabel("Registration Number").fill("IND-100");
  await page.getByRole("button", { name: "Add Registration" }).click();
  await expect(page.getByText(/IND-100/)).toBeVisible();
});
