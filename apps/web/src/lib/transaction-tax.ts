export type DocumentTaxCode = { id: string; name: string; rate: string | number; isInclusive: boolean; isActive?: boolean };

export function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function addCreditDays(date: string, days?: number | null) {
  if (!date || days == null || !Number.isInteger(days) || days <= 0) return "";
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return "";
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function lineTaxes(price: number, codes: DocumentTaxCode[]) {
  const gross = roundMoney(price);
  const inclusiveRate = codes.reduce((sum, code) => sum + (code.isInclusive ? Number(code.rate) : 0), 0);
  const taxable = gross * 100 / (100 + inclusiveRate);
  return codes.reduce((summary, code) => {
    const vat = roundMoney(taxable * Number(code.rate) / 100);
    return { vat: roundMoney(summary.vat + vat), added: roundMoney(summary.added + (code.isInclusive ? 0 : vat)) };
  }, { vat: 0, added: 0 });
}
