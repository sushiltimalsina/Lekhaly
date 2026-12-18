# Mobile Reporting Backlog

## Remaining implementation

| Area | Status | Next action |
|---|---|---|
| All 20 report previews | Partial | Verify each response shape against the live contract and complete row mappings |
| Report filters | Partial | Verify account, party, item and warehouse IDs on live endpoints |
| Export formats | Partial | Verify server envelopes and native save/share on Android and iOS |
| Native runtime | Blocked locally | Run Expo Android/iOS and interact with the Reports sheet |
| Live API regression | Blocked by credentials/service | Run only against an authorized isolated API/test database |
| Dark/light verification | Pending | Capture native screens in both modes |
| Automated UI tests | Pending | Add a React Native test runner or Expo-compatible focused UI tests |
| Customer/Supplier Outstanding route | Implemented | Uses `/reports/party-aging` and client-side side selection |

## Report inventory

| Report | Preview | Export |
|---|---|---|
| Trading Account | Implemented | PDF/CSV/XLSX |
| Profit & Loss | Implemented | PDF/CSV/XLSX legacy contract |
| Balance Sheet | Implemented | PDF/CSV/XLSX |
| Trial Balance | Implemented | PDF/CSV/XLSX |
| Cash Flow Statement | Implemented | PDF (dedicated route) |
| General Ledger | Implemented | PDF/CSV/XLSX |
| Cash Book | Implemented | PDF/CSV/XLSX |
| Bank Book | Implemented | PDF/CSV/XLSX |
| Day Book | Implemented | PDF/CSV/XLSX |
| Sales Register | Implemented | No export contract |
| Purchase Register | Implemented | No export contract |
| Sales Return Register | Implemented | No export contract |
| Purchase Return Register | Implemented | No export contract |
| Customer Outstanding | Implemented | No separate export contract |
| Supplier Outstanding | Implemented | No separate export contract |
| Party Aging | Implemented | PDF/CSV/XLSX |
| Stock Summary | Implemented | PDF via inventory export contract |
| Stock Ledger | Implemented | No export contract |
| Stock Valuation | Implemented preview/empty state | No verified export contract |
| VAT Summary | Implemented | No export contract |
