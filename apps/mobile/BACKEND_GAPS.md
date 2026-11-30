# Mobile backend gaps

The mobile client uses the existing REST routes. These items still need server or shared business logic before the mobile app can meet the full brief:

- Mobile PDF export currently covers Trial Balance, Profit & Loss, Balance Sheet, Receivable Aging, filtered Ledger, and Stock Summary. Export and share are separate actions; reports are not previewed in the mobile report picker. General Ledger can be viewed from a customer/vendor and opened in the report picker for PDF export/share. The other requested financial, sales, inventory, and banking reports still need backend report/export support. Payables aging is not yet available as a distinct mobile report.
- Low-stock alerts use local device notifications when a stock refresh first detects a newly low item. True remote push while the app is closed needs a server push-token registration and notification delivery service, which the existing REST API does not expose.
- Sales invoice and sales return, purchase bill, receipt, payment, quotation, sales order, purchase order, journal, contra, stock count, stock adjustment, and stock transfer use existing routes. Purchase return can use the voucher API but still needs its item and original-bill workflow on mobile. Credit/debit notes and some conversion/reversal actions need their own web-to-API parity audit.
- Idempotency is enforced for invoices, vouchers, and offline proformas. Quotation/order and inventory movement routes do not currently expose a verified idempotency contract.
- The existing API supports voucher attachments, but mobile transaction forms do not yet upload and associate camera, gallery, or document attachments.
- Offline proforma conversion supports sales invoices, receipts, and payments. The local queue must continue to reconcile by its stable client ID; other document types remain online-only.
- The REST API does not provide an XLSX/PDF export contract for all report families, report preview pagination/filtering for every report, or a uniform cross-report date-range schema.

No unsupported endpoint is called by the client as a substitute for these gaps.
