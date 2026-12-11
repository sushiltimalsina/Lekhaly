import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: {
    id: "company-1", name: "Aging E2E Company", baseCurrency: "NPR", onboardingCompleted: true
  } }));
  await page.route("**/v1/reports/party-aging?**", (route) => route.fulfill({ json: {
    asOf: "2026-12-08T00:00:00.000Z",
    receivable: {
      totals: { current: "100.00", "1_30": "20.00", "31_60": "30.00", "61_90": "40.00", over_90: "50.00", undated: "10.00" },
      unagedOpeningBalance: "15.00", controlBalance: "265.00", unappliedCreditTotal: "5.00"
    },
    payable: {
      totals: { current: "80.00", "1_30": "10.00", "31_60": "5.00", "61_90": "0.00", over_90: "25.00", undated: "7.00" },
      unagedOpeningBalance: "12.00", controlBalance: "139.00", unappliedCreditTotal: "3.00"
    },
    rows: [{
      partyId: "party-1", partyName: "Authoritative Party",
      receivable: {
        totals: { current: "100.00", "1_30": "20.00", "31_60": "30.00", "61_90": "40.00", over_90: "50.00", undated: "10.00" },
        unagedOpeningBalance: "15.00", controlBalance: "265.00", unappliedCreditTotal: "5.00"
      },
      payable: {
        totals: { current: "80.00", "1_30": "10.00", "31_60": "5.00", "61_90": "0.00", over_90: "25.00", undated: "7.00" },
        unagedOpeningBalance: "12.00", controlBalance: "139.00", unappliedCreditTotal: "3.00"
      },
      buckets: { "0-30": "120.00", "31-60": "30.00", "61-90": "40.00", "91+": "50.00" },
      total: "126.00"
    }]
  } }));
});

test("web party aging shows server AR/AP sections and undated balances", async ({ page }) => {
  await page.goto("/reports/party-aging");
  await expect(page.getByText("Authoritative Party")).toBeVisible();
  await expect(page.getByText("Receivables").first()).toBeVisible();
  await expect(page.getByText("Undated").first()).toBeVisible();
  await page.getByRole("button", { name: "Payables" }).click();
  await expect(page.getByText("Authoritative Party")).toBeVisible();
  await expect(page.getByText("Aged Payables Report")).toBeHidden();
});

test("web party aging CSV and XLSX export calls use the report export contract", async ({ page }) => {
  await page.route("**/v1/reports/export", async (route) => {
    const body = route.request().postDataJSON();
    await route.fulfill({ json: {
      fileName: `party-aging.${body.format}`,
      contentBase64: Buffer.from(body.format === "xlsx" ? "xlsx-placeholder" : "Party,Undated").toString("base64"),
      contentType: body.format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv"
    } });
  });
  await page.goto("/reports/party-aging");
  const csvDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV" }).click();
  await csvDownload;
  const xlsxDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "XLSX" }).click();
  await xlsxDownload;
});
