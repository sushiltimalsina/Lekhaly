for frontend & backend simuantanusosly

cd c:\Lekhaly
pnpm dev



for backend

cd c:\Lekhaly\apps\api
pnpm dev


for frontend

cd c:\Lekhaly\apps\web
pnpm dev


For DEsktop mode 
backend only
pnpm --filter lekhaly-api dev

frontend 

cd apps/desktop
pnpm run tauri dev

for mobile
 pnpm exec expo start --lan


## Advanced modules

Apply migrations and demo data:

```powershell
cd C:\Lekhaly\apps\api
pnpm exec prisma migrate deploy
pnpm exec prisma db seed
pnpm dev
```

Available API areas:

- `/v1/banking/reconciliation/*`
- `/v1/banking/statements/:id/upload`
- `/v1/integrity/*`
- `/v1/anomalies/*`

Web routes:

- `/banks`
- `/integrity`
- `/anomalies`

Desktop routes:

- `/banks`
- `/integrity`
- `/anomalies`




On mobile, load the workspace while online before working offline. Sales, receipts, and payments saved without a connection are clearly labelled as proformas; they do not update balances or receive final document numbers until the server confirms the sync. Use the sync banner or More to review pending records and retry errors. Stock counts require an active connection. Alert preferences and biometric app lock are available under Alerts and More.

The mobile Sales tab is the transaction hub. It filters sales invoices, purchase bills, quotations, sales orders, purchase orders, and vouchers, and its bottom-sheet action menu creates those documents plus receipts and payments. Quotations, orders, and purchase bills require a connection; only supported sales, receipt, and payment proformas can be queued offline.

When offline, the mobile dashboard shows cached activity from only the last three days and labels it with the time it was last refreshed. The Sales/Transactions screen likewise limits cached invoices to the last three days, while keeping unsynced local proformas visible. Reconnecting refreshes the available server history. Reports must be fetched online; cached report figures are not presented as current.

The mobile Reports sheet exports trial balance, profit and loss, or balance sheet PDFs using current server data. Each export is recorded in the company audit log with the authenticated user; an authenticator step-up may be required by the account security policy.
