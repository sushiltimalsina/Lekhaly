import { expect, test } from "@playwright/test";

const company = { id: "company-1", name: "Lekhaly Print Co", address: "Kathmandu", panNumber: "123456789", vatNumber: null };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("lekhaly_token", "playwright-placeholder");
  });
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: { ...company, onboardingCompleted: true } }));
});

for (const [kind, path, id, heading, party] of [
  ["sales", "/sales-orders", "sales-order-1", "SO-E2E-1", "E2E Customer"],
  ["purchase", "/purchase-orders", "purchase-order-1", "PO-E2E-1", "E2E Supplier"],
] as const) {
  test(`${kind} order detail prints its persisted document`, async ({ page }) => {
    await page.route(`**/v1${path}/${id}`, (route) => route.fulfill({ json: {
      id, orderNo: heading, status: "draft", createdAt: "2026-12-07T00:00:00.000Z",
      date: "2026-12-07T00:00:00.000Z", dueDate: "2026-12-21T00:00:00.000Z",
      party: { name: party, address: "Party address", panNumber: "987654321", vatNumber: null },
      company, items: [], sundries: [], total: "100.00", fulfilledAmount: "0.00",
    } }));

    await page.goto(`${path}/${id}`);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByText("2026-12-21")).toBeVisible();
    await page.evaluate(() => {
      window.print = () => { document.documentElement.dataset.printTriggered = "true"; };
    });
    await page.getByRole("button", { name: "Print Order" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-print-triggered", "true");
  });
}
