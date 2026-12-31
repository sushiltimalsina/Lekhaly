type TaxSummaryExportRowsArgs = {
  searchQuery: string;
  vatApplicable: boolean;
  tdsApplicable: boolean;
  currency: string;
  amountDisplay: "brackets" | "dr-cr";
  numberFormat: "en-IN" | "en-US";
  showCurrencySymbol: boolean;
  totalSalesVat: number;
  totalPurchaseVat: number;
  netVat: number;
  withholdingPayable?: number;
  withholdingReceivable?: number;
  netTds?: number;
  incomeTaxEstimate: number | null;
};

function formatBalance(value: number, currency: string, style: "brackets" | "dr-cr", numberFormat: "en-IN" | "en-US", showCurrencySymbol: boolean) {
  const amount = new Intl.NumberFormat(numberFormat, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(value));
  const displayed = showCurrencySymbol && currency ? `${currency} ${amount}` : amount;
  return style === "brackets" ? (value < 0 ? `(${displayed})` : displayed) : `${displayed} ${value < 0 ? "Cr" : "Dr"}`;
}

export function buildTaxSummaryExportRows(args: TaxSummaryExportRowsArgs): string[][] {
  const rows: string[][] = [["Tax Summary", "Balance"]];
  const query = args.searchQuery.trim().toLocaleLowerCase();
  const matches = (...labels: string[]) => !query || labels.some((label) => label.toLocaleLowerCase().includes(query));
  const money = (value: number) => formatBalance(value, args.currency, args.amountDisplay, args.numberFormat, args.showCurrencySymbol);
  if (args.vatApplicable) {
    if (matches("vat payable")) rows.push(["VAT Payable", money(-args.totalSalesVat)]);
    if (matches("vat receivable")) rows.push(["VAT Receivable", money(args.totalPurchaseVat)]);
    if (matches("net vat payable", "net vat receivable")) rows.push([args.netVat >= 0 ? "Net VAT Payable" : "Net VAT Receivable", money(-args.netVat)]);
  }
  if (args.tdsApplicable) {
    const payable = -(args.withholdingPayable ?? 0);
    const receivable = args.withholdingReceivable ?? 0;
    const net = args.netTds ?? 0;
    if (matches("tds payable")) rows.push(["TDS Payable", money(payable)]);
    if (matches("tds receivable")) rows.push(["TDS Receivable", money(receivable)]);
    if (matches("net tds payable", "net tds receivable")) rows.push([net >= 0 ? "Net TDS Payable" : "Net TDS Receivable", money(-net)]);
  }
  if (matches("income tax", "estimated tax")) rows.push([
    "Income Tax Payable (P&L Estimate)", args.incomeTaxEstimate === null ? "Configure an income tax method" : money(-args.incomeTaxEstimate)
  ]);
  return rows;
}
