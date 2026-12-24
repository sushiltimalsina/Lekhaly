# Accounting policy decisions required

These are the only policy-dependent blocks identified in the current backend closeout. No accounting treatment is inferred in code.

## 1. Supplier return carrying cost and supplier-credit difference

Please approve:

- The carrying-cost basis and valuation layer used when physically dispatching returned goods to a supplier.
- How to account when supplier credit is higher or lower than that carrying cost: name the permitted difference account(s), whether gains/losses are recognized immediately, and whether tax/VAT follows the supplier credit document or inventory carrying amount.
- Required source documentation and authorization for an amount mismatch.

Until approved, physical purchase returns fail safely if the requested supplier credit does not reconcile to current carrying value. Financial-only supplier credit does not move stock.

## 2. Non-saleable inventory custody, recoverable value and write-down

Please approve:

- Whether damaged/expired/quarantined goods remain at original carrying value pending inspection, and the event that triggers a write-down.
- The recoverable-value method, evidence, approval authority, and any salvage/residual value treatment.
- The write-down/disposal accounts and whether physical dispatch/disposal requires a separate voucher or stock movement.
- Which custody states are unavailable for sale and how/when stock can be released back to saleable inventory.

No zero-value assumption or saleable-stock movement is made for historical `no_restock` returns. Physical custody can be implemented independently once the required stock-state and release transitions are approved; valuation/write-down remains blocked pending this decision.

## 3. Foreign-currency transaction rates and realized differences

Please approve:

- Authoritative rate source/provider and effective date/time for each supported transaction type.
- Whether rate is transaction date, document date, settlement date, or another policy-defined date, and any allowed override/approval.
- Realized gain/loss method at settlement, including treatment of partial settlements and multiple settlement rates.
- Permitted realized gain/loss account mappings and rounding rules.

Foreign-currency document amounts and explicit transaction rates are stored and converted to base-currency GL. Advance settlement remains base-currency-only until the realized-difference policy is approved.

## 4. Period-end revaluation and unrealized differences

Please approve:

- Which monetary balances are revalued and the required close dates.
- Authoritative closing-rate source and rate date.
- Revaluation method, treatment of reversals/opening balances, and reversal timing in the next period.
- Unrealized gain/loss accounts, rounding, and required audit/approval evidence.

No period-end revaluation posting is implemented without this method and account mapping.

## 5. Withholding tax point and duplicate-prevention policy

- The application can currently calculate configured withholding on payment/receipt settlement lines. This is an implementation capability, not a statement that a particular payment event is the legally required Nepal tax point.
- Credit-event rules are rejected by the settlement posting path because there is no approved invoice-credit tax workflow or company-approved legal reference in this repository. No invoice-side withholding has been added, so a withholding rule cannot be posted both at invoice and settlement through the supported workflow.
- Before enabling credit-event withholding, an authorized policy owner must provide the applicable statutory reference, eligible party/transaction categories, tax point, calculation base, threshold aggregation period, rounding, return treatment, and correction/reversal rules. The resulting workflow must reserve a single tax obligation across invoice and payment so it cannot be withheld twice.
- TDS remittance reduces configured payable balances; certificate records and matches are informational and do not create GL postings.
