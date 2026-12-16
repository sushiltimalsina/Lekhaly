import { expect, test } from "@playwright/test";

test("cash flow renders authoritative totals and reconciliation exceptions", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("lekhaly_token", "playwright-placeholder");
  });

  const exportRequests: Array<{ authorization?: string; from?: string }> = [];
  await page.route("**/v1/reports/cash-flow/export", async (route) => {
    const authorization = route.request().headers().authorization;
    exportRequests.push({ authorization, from: route.request().postDataJSON().from });
    if (authorization !== "Bearer verified-export-token") {
      return route.fulfill({ status: 403, json: { message: "Step-up required" } });
    }
    return route.fulfill({
      json: {
        contentBase64: Buffer.from("cash-flow").toString("base64"),
        contentType: "text/csv; charset=utf-8",
        fileName: "cash-flow.csv"
      }
    });
  });
  await page.route(/\/v1\/reports\/cash-flow(?:\?|$)/, async (route) => {
    return route.fulfill({
      json: {
        method: "direct",
        metadata: {
          companyName: "Cash Flow E2E",
          currency: "NPR",
          timezone: "Asia/Kathmandu",
          fiscalSessionId: null,
          from: "2026-06-01",
          to: "2026-06-30"
        },
        openingCash: "100",
        netMovement: "34.75",
        classifiedNetMovement: "34.75",
        closingCash: "134.75",
        reconciliationDifference: "0",
        exceptionCount: 1,
        internalTransferCount: 1,
        totals: {
          operating: "41.25",
          investing: "-15.5",
          financing: "0",
          unclassified: "9",
          openingAdjustment: "0"
        },
        rows: [{
          voucherId: "voucher-1",
          voucherNumber: "=TEST",
          voucherType: "journal",
          accountingDate: "2026-06-30",
          reversalOfVoucherId: null,
          netCash: "9",
          allocations: [{ category: "unclassified", amount: "9" }],
          exception: "One or more counterpart accounts lack an activity classification"
        }],
        pagination: { page: 1, pageSize: 50, total: 1 },
        comparison: null
      }
    });
  });

  await page.goto("/reports/cash-flow", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Cash Flow Statement" })).toBeVisible();
  await expect(page.getByText("41.25").first()).toBeVisible();
  await expect(page.getByText("1 classification exception(s) · 1 internal transfer(s)")).toBeVisible();
  await expect(page.getByText("=TEST")).toBeVisible();

  const from = page.getByLabel("Period from");
  await from.fill("2026-06-01");
  const applied = page.waitForResponse((response) => response.url().includes("cash-flow?") &&
    new URL(response.url()).searchParams.get("from") === "2026-06-01");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await applied;
  await from.fill("2026-07-01");

  await page.route("**/v1/auth/step-up", (route) => {
    if (route.request().postDataJSON().code !== "123456") {
      return route.fulfill({ status: 401, json: { message: "Invalid code" } });
    }
    return route.fulfill({ json: { stepUpToken: "verified-export-token" } });
  });
  await page.getByRole("button", { name: "csv" }).click();
  const challenge = page.getByRole("dialog", { name: "Verify report export" });
  await challenge.getByLabel("Authenticator code").fill("999999");
  await challenge.getByRole("button", { name: "Verify and download" }).click();
  await expect(challenge.getByRole("alert")).toHaveText("Invalid code");
  await challenge.getByLabel("Authenticator code").fill("123456");
  const download = page.waitForEvent("download");
  await challenge.getByRole("button", { name: "Verify and download" }).click();
  expect((await download).suggestedFilename()).toBe("cash-flow.csv");
  await expect(challenge).toBeHidden();
  expect(exportRequests).toEqual([
    { authorization: "Bearer playwright-placeholder", from: "2026-06-01" },
    { authorization: "Bearer verified-export-token", from: "2026-06-01" }
  ]);
  expect(await page.evaluate(() => localStorage.getItem("lekhaly_token"))).toBe("playwright-placeholder");
});
