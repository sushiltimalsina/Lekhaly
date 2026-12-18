# Mobile Reporting Blockers

## External/backend dependencies

1. Live API contract response shapes require authenticated verification for each of the 20 reports.
2. Sales/purchase and return register exports have no discovered export contract.
3. Separate customer/supplier outstanding export contracts are not discovered.
4. Stock ledger export is not discovered.
5. Stock valuation export parity is not verified.
6. VAT summary export is not discovered.
7. Native Android/iOS runtime and export save/share behavior are not verified.

## Database safety

No attempt was made to access or modify `lekhaly_accounting`. Mobile verification must use an authorized isolated API and disposable test database.
