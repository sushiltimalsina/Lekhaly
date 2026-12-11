import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: {
    id: "company-1", name: "Idempotency E2E", onboardingCompleted: true
  } }));
});

for (const [name, path] of [
  ["quotation", "/v1/quotations"],
  ["sales order", "/v1/sales-orders"],
  ["purchase order", "/v1/purchase-orders"],
] as const) {
  test(`${name} create requires and reuses Idempotency-Key`, async ({ page }) => {
    const keys: string[] = [];
    const payloads: any[] = [];
    await page.route(`**${path}`, async (route) => {
      const key = route.request().headers()["idempotency-key"];
      if (!key) {
        await route.fulfill({ status: 400, json: { message: "A valid Idempotency-Key header is required" } });
        return;
      }
      keys.push(key);
      const payload = route.request().postDataJSON();
      payloads.push(payload);
      if (payload.partyId === "changed") {
        await route.fulfill({ status: 409, json: { message: "Idempotency key reused with different payload" } });
        return;
      }
      await route.fulfill({ status: 201, json: { id: `${name}-1`, orderNo: "ORDER-1", quotationNo: "QT-1" } });
    });

    await page.goto("/reports");
    const missing = await page.evaluate(async (url) => {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ partyId: "party-1" }) });
      return response.status;
    }, path);
    expect(missing).toBe(400);

    const first = await page.evaluate(async (url) => {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": "stable-operation-key" }, body: JSON.stringify({ partyId: "party-1" }) });
      return response.status;
    }, path);
    expect(first).toBe(201);

    const retry = await page.evaluate(async (url) => {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": "stable-operation-key" }, body: JSON.stringify({ partyId: "party-1" }) });
      return response.status;
    }, path);
    expect(retry).toBe(201);

    const changed = await page.evaluate(async (url) => {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": "stable-operation-key" }, body: JSON.stringify({ partyId: "changed" }) });
      return response.status;
    }, path);
    expect(changed).toBe(409);
    expect(keys).toEqual(["stable-operation-key", "stable-operation-key", "stable-operation-key"]);
    expect(payloads).toHaveLength(3);
  });
}
