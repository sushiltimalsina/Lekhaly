import { Prisma } from "@prisma/client";

type PrintIdentity = { name: string; address: string | null; panNumber: string | null; vatNumber: string | null };
type PrintLine = {
  description: string;
  unit?: string | null;
  hsCode?: string | null;
  productType?: string | null;
  size?: string | null;
  model?: string | null;
  brand?: string | null;
  qty: Prisma.Decimal;
  rate: Prisma.Decimal;
  amount: Prisma.Decimal;
  vat: Prisma.Decimal;
};

export type PrintTransaction = {
  title: string;
  number?: string | null;
  status: string;
  currency: string;
  issueDate?: Date | null;
  date: Date;
  dateBs?: string | null;
  dueDate?: Date | null;
  dueDateBs?: string | null;
  invoiceReference?: string | null;
  invoiceDate?: Date | null;
  supplierNoteNo?: string | null;
  supplierNoteDate?: Date | null;
  customsDeclarationNo?: string | null;
  customsDeclarationDate?: Date | null;
  reason?: string | null;
  payment?: string | null;
  seller: PrintIdentity;
  buyer: PrintIdentity;
  lines: PrintLine[];
  adjustments: { name: string; amount: Prisma.Decimal }[];
  total: Prisma.Decimal;
  vat: Prisma.Decimal;
  authorization: boolean;
  sellerLabel?: string;
  buyerLabel?: string;
};

const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (character) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
const day = (value?: Date | null) => value?.toISOString().slice(0, 10);
const money = (value: Prisma.Decimal) => value.toFixed(2);

function field(label: string, value?: string | null) {
  return value ? `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>` : "";
}

function identity(role: string, party: PrintIdentity) {
  return `<section><h2>${role}</h2><strong>${escapeHtml(party.name)}</strong>
    <div>${escapeHtml(party.address)}</div><dl>${field("PAN", party.panNumber)}${field("VAT", party.vatNumber)}</dl></section>`;
}

export function renderTransactionPrint(document: PrintTransaction) {
  const status = document.status === "posted" ? "" : document.status === "draft" ? "Draft" : "Void";
  const title = [status, document.title].filter(Boolean).join(" · ");
  const subtotal = document.lines.reduce((sum, line) => sum.add(line.amount), new Prisma.Decimal(0));
  const taxable = document.lines.filter((line) => line.vat.gt(0)).reduce((sum, line) => sum.add(line.amount), new Prisma.Decimal(0));
  const showHsCode = document.lines.some((line) => line.hsCode);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
    <title>${escapeHtml(title)} ${escapeHtml(document.number)}</title>
    <style>
      @page { size: A4; margin: 15mm; }
      * { box-sizing: border-box; }
      body { margin: 0; color: #182337; background: #f0f3f7; font: 14px/1.5 system-ui, sans-serif; }
      main { margin: 24px auto; padding: 32px; background: white; max-width: 850px; }
      h1 { margin: 0 0 12px; font-size: 25px; }
      h2 { margin: 0 0 5px; font-size: 14px; }
      dl { margin: 7px 0; display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; }
      dt { color: #42516a; } dd { margin: 0; }
      .parties { display: grid; grid-template-columns: repeat(2, 1fr); gap: 20px; margin: 20px 0; }
      table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
      th, td { padding: 7px; border-bottom: 1px solid #d8e0eb; text-align: left; }
      th { background: #f0f3f7; } thead { display: table-header-group; } tr { break-inside: avoid; }
      .number { text-align: right; white-space: nowrap; }
      .totals { width: min(100%, 340px); margin: 16px 0 0 auto; break-inside: avoid; }
      .authorization { margin-top: 40px; break-inside: avoid; }
      .toolbar { display: flex; justify-content: end; margin: 0 auto; max-width: 850px; padding: 12px; }
      .toolbar button { padding: 8px 16px; }
      @media print { body { background: white; } main { max-width: none; margin: 0; padding: 0; } .toolbar { display: none; } }
    </style></head><body><div class="toolbar"><button type="button" onclick="window.print()">Print / Save PDF</button></div><main>
    <h1>${escapeHtml(title)}</h1>
    <dl>${field("Document number", document.number)}${field("Transaction date (AD)", day(document.date))}
      ${field("Transaction date (BS)", document.dateBs)}${field("Issue date (AD)", day(document.issueDate))}
      ${field("Due date (AD)", day(document.dueDate))}${field("Due date (BS)", document.dueDateBs)}
      ${field("Original invoice", document.invoiceReference)}${field("Original invoice date (AD)", day(document.invoiceDate))}
      ${field("Supplier credit note", document.supplierNoteNo)}${field("Supplier credit note date (AD)", day(document.supplierNoteDate))}
      ${field("Customs declaration", document.customsDeclarationNo)}${field("Customs declaration date (AD)", day(document.customsDeclarationDate))}
      ${field("Reason", document.reason)}${field("Payment classification", document.payment)}${field("Currency", document.currency)}</dl>
    <div class="parties">${identity(document.sellerLabel ?? "Supplier", document.seller)}${identity(document.buyerLabel ?? "Buyer", document.buyer)}</div>
    <table><thead><tr><th>No.</th><th>Description</th>${showHsCode ? "<th>HS code</th>" : ""}<th>Unit</th>
      <th class="number">Quantity</th><th class="number">Unit price</th><th class="number">Value</th><th class="number">VAT</th></tr></thead>
      <tbody>${document.lines.map((line, index) => `<tr><td>${index + 1}</td><td>${escapeHtml(line.description)}${[line.productType, line.size, line.model, line.brand].some(Boolean) ? `<small class="product-details">${[line.productType, line.size, line.model, line.brand].filter(Boolean).map(escapeHtml).join(" · ")}</small>` : ""}</td>
        ${showHsCode ? `<td>${escapeHtml(line.hsCode)}</td>` : ""}<td>${escapeHtml(line.unit)}</td>
        <td class="number">${line.qty}</td><td class="number">${money(line.rate)}</td><td class="number">${money(line.amount)}</td>
        <td class="number">${money(line.vat)}</td></tr>`).join("")}</tbody></table>
    <table class="totals"><tbody><tr><td>Subtotal</td><td class="number">${money(subtotal)}</td></tr>
      ${document.vat.gt(0) ? `<tr><td>Value subject to VAT</td><td class="number">${money(taxable)}</td></tr>` : ""}
      ${document.adjustments.map((line) => `<tr><td>${escapeHtml(line.name)}</td><td class="number">${money(line.amount)}</td></tr>`).join("")}
      <tr><td>VAT</td><td class="number">${money(document.vat)}</td></tr>
      <tr><th>Total (${escapeHtml(document.currency)})</th><th class="number">${money(document.total)}</th></tr></tbody></table>
    ${document.authorization ? '<p class="authorization">Authorized signature _________________________</p>' : ""}
    </main></body></html>`;
}
