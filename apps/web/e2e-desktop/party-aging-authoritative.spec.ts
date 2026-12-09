import { expect, test } from "@playwright/test";

test("desktop party aging uses separate server AR/AP and export contracts", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem("lekhaly_token", "playwright-placeholder"));
  await page.route("**/v1/auth/company", (route) => route.fulfill({ json: {
    id: "company-1", name: "Desktop Aging Company", baseCurrency: "NPR", onboardingCompleted: true
  } }));
  await page.route("**/v1/reports/party-aging?**", (route) => route.fulfill({ json: {
    asOf: "2026-12-08T00:00:00.000Z",
    rows: [{
      partyId: "party-1", partyName: "Desktop Authoritative Party",
      receivable: { totals: { current: "100", "1_30": "20", "31_60": "30", "61_90": "40", over_90: "50", undated: "10" }, unagedOpeningBalance: "15", controlBalance: "265", unappliedCreditTotal: "5" },
      payable: { totals: { current: "80", "1_30": "10", "31_60": "5", "61_90": "0", over_90: "25", undated: "7" }, unagedOpeningBalance: "12", controlBalance: "139", unappliedCreditTotal: "3" }
    }]
  } }));
  await page.route("**/v1/reports/export", (route) => route.fulfill({ json: {
    fileName: "party-aging.csv",
    contentBase64: Buffer.from("Party,Undated").toString("base64"),
    contentType: "text/csv"
  } }));

  await page.goto("/reports/party-aging", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Desktop Authoritative Party")).toBeVisible();
  await expect(page.getByText("Receivables").first()).toBeVisible();
  await expect(page.getByText("Undated").first()).toBeVisible();
  await page.getByRole("button", { name: "Payables" }).click();
  await expect(page.getByText("Desktop Authoritative Party")).toBeVisible();
});
