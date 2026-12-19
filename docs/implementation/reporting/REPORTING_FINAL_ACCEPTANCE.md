# Reporting Final Acceptance

## Current status

The reporting implementation is not fully release-accepted. Historical verification is not proof of the current integrated checkout.

## Mobile

Initial implementation exists for all 20 reports. Customer/Supplier Outstanding routing was corrected to use the documented party-aging endpoint. Server export and stock valuation mappings were added. Mobile typecheck and the route contract helper pass; live API, native runtime and reconciliation remain pending.

## Backend, database and other clients

Current-turn evidence includes API build, 216 passed Jest tests, Web build, Desktop build, 23/23 serial Web report Playwright tests, 1/1 Desktop ledger browser test, 22/22 reporting PostgreSQL tests, 26/26 posting/settlement PostgreSQL tests, 20/20 report export unit tests, 22/22 disposable export PostgreSQL tests, 3/3 PDF/transaction document unit tests and a live authenticated party/settlement browser journey. Native runtime verification remains open. Android is blocked by NDK C++ runtime linking; iOS is unavailable on Windows.

## Safety

No `lekhaly_accounting` access was attempted or permitted.
