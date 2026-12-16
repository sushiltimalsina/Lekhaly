import * as React from "react";
import { getActiveFiscalSession } from "@/lib/api/fiscal-sessions";

export type VoucherDraftNumberPrefixes = Record<string, string>;

const DEFAULT_PREFIXES: VoucherDraftNumberPrefixes = {
  sales_invoice: "SI",
  sales_return: "SR",
  purchase: "PUR",
  purchase_return: "PR",
  receipt: "RV",
  payment: "PV",
  journal: "JV",
  opening: "JV",
  reversal: "REV",
  contra: "CNTR",
  quotation: "QT",
};

function getPrefixes(session: Awaited<ReturnType<typeof getActiveFiscalSession>>): VoucherDraftNumberPrefixes {
  if (!session) return DEFAULT_PREFIXES;

  return {
    sales_invoice: session.invoicePrefix || DEFAULT_PREFIXES.sales_invoice,
    sales_return: session.salesReturnPrefix || DEFAULT_PREFIXES.sales_return,
    purchase: session.purchasePrefix || DEFAULT_PREFIXES.purchase,
    purchase_return: session.purchaseReturnPrefix || DEFAULT_PREFIXES.purchase_return,
    receipt: session.receiptPrefix || DEFAULT_PREFIXES.receipt,
    payment: session.paymentPrefix || DEFAULT_PREFIXES.payment,
    journal: session.journalPrefix || DEFAULT_PREFIXES.journal,
    opening: session.journalPrefix || DEFAULT_PREFIXES.opening,
    reversal: session.reversalPrefix || DEFAULT_PREFIXES.reversal,
    contra: session.contraPrefix || DEFAULT_PREFIXES.contra,
    quotation: session.quotationPrefix || DEFAULT_PREFIXES.quotation,
  };
}

export function useVoucherDraftPrefixes() {
  const [prefixes, setPrefixes] = React.useState(DEFAULT_PREFIXES);

  React.useEffect(() => {
    let active = true;
    getActiveFiscalSession().then((session) => {
      if (active && session) setPrefixes(getPrefixes(session));
    });

    return () => {
      active = false;
    };
  }, []);

  return prefixes;
}

export function getDraftVoucherNumbers(
  vouchers: Array<{
    id: string;
    status?: string;
    voucherType?: string;
    createdAt?: string | Date | null;
    updatedAt?: string | Date | null;
  }>,
  prefixes: VoucherDraftNumberPrefixes
) {
  const sequenceByType = new Map<string, number>();
  const draftNumbers = new Map<string, string>();
  const savedDrafts = vouchers
    .filter((voucher) => String(voucher.status).trim().toLowerCase() === "draft")
    .sort((left, right) => {
      const leftSavedAt = new Date(left.createdAt || left.updatedAt || "").getTime();
      const rightSavedAt = new Date(right.createdAt || right.updatedAt || "").getTime();
      const leftTime = Number.isFinite(leftSavedAt) ? leftSavedAt : Number.MAX_SAFE_INTEGER;
      const rightTime = Number.isFinite(rightSavedAt) ? rightSavedAt : Number.MAX_SAFE_INTEGER;
      return leftTime - rightTime || left.id.localeCompare(right.id);
    });

  for (const voucher of savedDrafts) {
    const type = voucher.voucherType || "voucher";
    const sequence = (sequenceByType.get(type) || 0) + 1;
    const prefix = prefixes[type] || type.toUpperCase();
    const formattedPrefix = prefix.replace(/-+$/, "");

    sequenceByType.set(type, sequence);
    draftNumbers.set(voucher.id, `Draft-${formattedPrefix}#${sequence}`);
  }

  return draftNumbers;
}
