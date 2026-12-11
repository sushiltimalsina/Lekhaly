import { expect, test } from "@playwright/test";

for (const scenario of [
  { role: "customer", route: "/customers/new" },
  { role: "supplier", route: "/vendors/new" },
  { role: "both", route: "/customers/new" },
] as const) {
  test(`server duplicate warnings replace advisory candidates for ${scenario.role} creation`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
    await page.route("**/v1/accounts?**", (route) => route.fulfill({ json: [] }));
    await page.route("**/v1/parties?**", (route) => route.fulfill({ json: [{
      id: "advisory-party", name: "New party", type: "customer", panNumber: "111111111", isActive: true
    }] }));
    let submitted: Record<string, unknown> | undefined;
    await page.route("**/v1/parties", async (route) => {
      submitted = route.request().postDataJSON();
      await route.fulfill({ status: 201, json: {
        id: "new-party", name: "New party", type: scenario.role,
        duplicateWarnings: [{
          id: "server-party", name: "Server-authoritative match", type: "both",
          panNumber: "999999999", vatNumber: null, isActive: true, reasons: ["VAT"]
        }]
      } });
    });

    await page.goto(scenario.route);
    await page.getByLabel("Party role").selectOption(scenario.role);
    await page.getByLabel(/Full Name|Company Name/).fill("New party");
    await expect(page.getByText(/New party \(customer\) — matches name/)).toBeVisible();
    await page.getByRole("button", { name: /CREATE (CUSTOMER|VENDOR)/ }).click();
    await expect(page.getByText(/Server-authoritative match/)).toBeVisible();
    await expect(page.getByText(/New party \(customer\) — matches name/)).toHaveCount(0);
    await expect(page.getByText(/no records were blocked or merged/i)).toBeVisible();
    expect(submitted).toMatchObject({ name: "New party", type: scenario.role });
  });
}
