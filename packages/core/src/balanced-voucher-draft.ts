export type BalancedVoucherDraftLine = {
  type: "dr" | "cr";
  accountId?: string;
  partyId?: string;
  amount: string;
};

export function validateBalancedVoucherDraft(
  date: { ad?: string; bs?: string },
  lines: BalancedVoucherDraftLine[],
  label: "Receipt" | "Payment",
): string | null {
  if (!date.ad?.trim() && !date.bs?.trim()) return "Enter a voucher date.";

  let debitCents = 0;
  let creditCents = 0;
  let populatedLines = 0;

  for (const [index, line] of lines.entries()) {
    if (!line.amount.trim()) continue;
    const amount = Number(line.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return `Line ${index + 1}: Amount must be greater than zero.`;
    }
    if (!line.accountId && !line.partyId) {
      return `Line ${index + 1}: Select an account or party.`;
    }

    populatedLines += 1;
    const cents = Math.round(amount * 100);
    if (line.type === "dr") debitCents += cents;
    else creditCents += cents;
  }

  if (populatedLines < 2 || debitCents <= 0 || creditCents <= 0 || debitCents !== creditCents) {
    return `${label} must have balanced debit and credit lines.`;
  }

  return null;
}
