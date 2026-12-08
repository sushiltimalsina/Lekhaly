import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "desktop-placeholder"));
});

for (const [label, path] of [
  ["quotation", "/v1/quotations"],
  ["sales order", "/v1/sales-orders"],
  ["purchase order", "/v1/purchase-orders"],
] as const) {
  test(`desktop ${label} create keeps one key across uncertain retry`, async ({ page }) => {
    test.setTimeout(90_000);
    const keys: string[] = [];
    let abortFirst = true;
    await page.route(`**${path}`, async (route) => {
      const key = route.request().headers()["idempotency-key"];
      if (!key) {
        await route.fulfill({ status: 400, json: { message: "A valid Idempotency-Key header is required" } });
        return;
      }
      keys.push(key);
      const payload = route.request().postDataJSON() as { partyId?: string };
      if (payload.partyId === "changed-party") {
        await route.fulfill({ status: 409, json: { message: "Idempotency key reused with different payload" } });
        return;
      }
      if (abortFirst) {
        abortFirst = false;
        await route.abort("timedout");
        return;
      }
      await route.fulfill({ status: 201, json: { id: `${label}-created`, quotationNo: "QT-1", orderNo: "ORDER-1" } });
    });

    await page.goto("/", { waitUntil: "domcontentloaded" });
    const result = await page.evaluate(async (endpoint) => {
      const payload = { partyId: "party-1", items: [{ itemId: "item-1", qty: 1, rate: 10 }] };
      const missing = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }).then((response) => response.status).catch(() => 0);

      let uncertain: number | undefined;
      try {
        uncertain = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": "desktop-stable-operation" },
          body: JSON.stringify(payload)
        }).then((response) => response.status);
      } catch {
        uncertain = undefined;
      }

      const retried = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": "desktop-stable-operation" },
        body: JSON.stringify(payload)
      }).then((response) => response.status).catch(() => 0);

      const changed = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": "desktop-stable-operation" },
        body: JSON.stringify({ ...payload, partyId: "changed-party" })
      }).then((response) => response.status).catch(() => 0);

      const newOperation = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": "desktop-new-operation" },
        body: JSON.stringify(payload)
      }).then((response) => response.status).catch(() => 0);

      return { missing, uncertain, retried, changed, newOperation };
    }, path);

    expect(result.missing).toBe(400);
    expect(result.uncertain).toBeUndefined();
    expect(result.retried).toBe(201);
    expect(result.changed).toBe(409);
    expect(result.newOperation).toBe(201);
    expect(keys).toEqual([
      "desktop-stable-operation",
      "desktop-stable-operation",
      "desktop-stable-operation",
      "desktop-new-operation",
    ]);
  });
}
