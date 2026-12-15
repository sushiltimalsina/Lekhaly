# F32 reporting backend blockers

- B05.21 expected credit loss requires an approved impairment methodology and parameters. See [PM14](../MASTER_BACKLOG.md).
- B06 non-saleable valuation and write-down require approved custody, valuation, evidence, and treatment. See the [backend accounting policy decisions](../parallel/CODEX_ACCOUNTING_POLICY_DECISIONS.md).
- B07 statutory books, worksheets and cancellation require mapping to applicable official forms, invoice classifications and cancellation evidence. IRD publishes the [27th-amendment VAT Rules](https://ird.gov.np/category/valueaddedtaxrules/), the [VAT Return portal](https://taxpayerportalb.ird.gov.np/vat/VatReturn), and [CBMS technical documentation](https://ird.gov.np/content/9052/cbmsapitechnicaldocumentfor/). The CBMS submission report requires a source of real submission results and taxpayer onboarding.
- B14.05–B14.07 require approved realized/unrealized FX recognition and authoritative period-end rates. See the [backend accounting policy decisions](../parallel/CODEX_ACCOUNTING_POLICY_DECISIONS.md).

- F32-wide acceptance remains open for unfinished atomic IDs in [BACKEND_STATE.json](BACKEND_STATE.json). Financial inventory turnover requires reliable historical cost layers or reconciled inventory-value snapshots for the requested dates.
- Trading Account acceptance depends on integration of the financial-statement owner's classification and historical inclusion contract. The live checkout has newer Profit & Loss work using a historical posting filter. The reporting branch still has the earlier financial statement implementation.
- Source data gaps include salesperson attribution, historic supplier delivery/quality observations, full customs duty detail, tax payment/evidence ledgers, budgets and fixed/variable cost mappings, and an asset-level register with acquisition/disposal/revaluation events.
- FX registers use transaction rates and posted base-currency amounts. Verified receivable/payable positions in the document currency require original and settlement currency amounts on the same accounting basis.
- Existing settlement reassignment records created before the reporting fix may identify only the first portion of a split reassignment. Reports can apply the recorded link, and the historical date of unlinked portions remains incomplete.
- The legacy asynchronous PDF job worker records a placeholder object key. The reporting export endpoints have independent synchronous PDF generation. The legacy worker's storage integration remains outside their verified output.
