# F32 reporting backend backlog

| Group | Scope | Current status |
| --- | --- | --- |
| B00 | Source and contract inventory | VERIFIED |
| B01 | Shared period, tenant, permissions and historical ledger rules | IN_PROGRESS with core verification |
| B02 | Ledger, vouchers and bank reconciliation | IN_PROGRESS with ledger, group, register and reconciliation acceptance |
| B03 | Sales | IN_PROGRESS with posted sales and costing reports |
| B04 | Purchases | IN_PROGRESS with posted purchases, price and landed costs |
| B05 | Party and settlement | IN_PROGRESS with historical settlement, aging and control acceptance |
| B06 | Inventory | IN_PROGRESS with quantities and current layer-to-GL acceptance |
| B07 | Tax and compliance | IN_PROGRESS with VAT-to-GL acceptance |
| B08 | Trading Account | IMPLEMENTED_UNVERIFIED across all acceptance gates. The posted P&L projection and protected exports are present. |
| B09 | Cash flow | IN_PROGRESS with direct report and all three export formats verified |
| B10 | Audit and controls | IN_PROGRESS with audit, numbering, anomaly and reconciliation checks |
| B11 | Business analytics | IN_PROGRESS with source revenue, expense and cost reporting |
| B12 | Professional financial reporting | BLOCKED_POLICY_DECISION on framework and disclosure inputs |
| B13 | Fixed assets | BLOCKED_DEPENDENCY on asset-level master and event history |
| B14 | Foreign currency | IN_PROGRESS with recorded transaction rates and base-ledger movements |
| B15 | Export infrastructure | IN_PROGRESS with cash flow PDF, XLSX and CSV |
| B16 | Verification | IN_PROGRESS for outstanding atomic tasks |
| User financial statements | Profit & Loss, Balance Sheet and Trial Balance | RESERVED_PARALLEL_AGENT |

The master backlog retains its 53 parent groups. [BACKEND_STATE.json](BACKEND_STATE.json) records the status of all 237 requested atomic IDs. [API_CONTRACTS.md](API_CONTRACTS.md) links implemented reporting surfaces and existing routes.
