import { expect, test } from "@playwright/test";

test("cash flow renders authoritative totals and reconciliation exceptions", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("lekhaly_token", "playwright-placeholder");
  });

  await page.route("**/v1/reports/cash-flow**", async (route) => {
    if (route.request().method() === "POST") {
      return route.fulfill({
        json: {
          contentBase64: Buffer.from("cash-flow").toString("base64"),
          contentType: "text/csv; charset=utf-8",
          fileName: "cash-flow.csv"
        }
      });
    }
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
});
