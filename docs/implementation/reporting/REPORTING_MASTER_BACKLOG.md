# Reporting Master Backlog

## Environment blockers

- Enable sandbox local-network access for shell, git, local API and emulator work.
- Run authenticated journeys against an authorized disposable database and isolated API service.
- Never access `lekhaly_accounting`.

## Remaining implementation

1. Verify each report response against live or mocked API contracts.
2. Complete server pagination and server-wide search.
3. Verify accounting and inventory totals individually.
4. Add independent customer/supplier, stock valuation and VAT export/live parity where not already provided.
5. Verify PDF, CSV and XLSX document contents and native sharing.
6. Run Android and iOS runtime checks.
7. Run all existing and new regression suites.

## Transaction/register finalization checkpoint

- Implemented: Web/Desktop voucher register views, generic protected voucher-register export, current-period/search/party filters, source links, and Mobile report definitions/API/export mapping for the seven supported register types.
- Verified locally: Web, Desktop and Mobile TypeScript checks; API Nest build; 20 focused API report unit tests; Mobile reporting-contract script with seven new route assertions; one mocked Web browser test for the Unposted Voucher Register.
- Not verified: PostgreSQL integration, authenticated API/browser flows and native Mobile. The PostgreSQL integration suite requires `LEKHALY_REPORTING_TEST_DB=1` and its disposable local test target; it was disabled here. A separate pre-existing Reports Center navigation test failed on the Dashboard menu action.
- Pending by design: Sales and Purchase Order Registers. The current report contract is insufficient to safely claim fulfillment totals/quantities, so the registry keeps them planned and provides no fake report destination.

## Mobile report status

All 20 reports are cataloged and have initial preview/request mapping. Their live API, export, native drill-down and runtime statuses remain unverified unless independently evidenced.
