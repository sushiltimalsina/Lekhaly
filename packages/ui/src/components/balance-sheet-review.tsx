import { AlertCircle, AlertTriangle } from "lucide-react";
import { Button } from "./ui/button";
import type { BalanceSheetReportResponse } from "../lib/balance-sheet-report-types";

type Props = {
  report: BalanceSheetReportResponse;
  classificationLinkFor?: (accountId: string) => React.ReactNode;
  onReviewVouchers: (voucherId?: string) => void;
  reviewVoucherHref?: (voucherId?: string) => string;
};

export function BalanceSheetReview({ report, classificationLinkFor, onReviewVouchers, reviewVoucherHref }: Props) {
  const { unclassifiedAssetAccounts, unclassifiedLiabilityAccounts } = report.classification;
  const unclassified = unclassifiedAssetAccounts + unclassifiedLiabilityAccounts;
  const unclassifiedRows = report.rows.filter((row) => row.accountId && !row.isGroup && row.type !== "equity" && !row.classification && Number(row.balance) !== 0);
  const { pendingVoucherCount, pendingVouchers } = report.integrity;
  if (!unclassified && !pendingVoucherCount) return null;

  return (
    <div className="space-y-2 print:hidden">
      {pendingVoucherCount > 0 && (
        <details className="rounded-xl bg-amber-500/[0.08]">
          <summary className="flex cursor-pointer items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium marker:content-none [&::-webkit-details-marker]:hidden">
            <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-orange-600 dark:text-orange-500" />
            {pendingVoucherCount} unposted {pendingVoucherCount === 1 ? "voucher" : "vouchers"} excluded
          </summary>
          <div className="px-4 pb-3">
            <p className="text-xs text-muted-foreground">Posted balances exclude drafts and vouchers awaiting posting.</p>
            <ul className="mt-2 divide-y divide-border/60 text-sm">
              {pendingVouchers?.map((voucher) => (
                <li key={voucher.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>{voucher.voucherNumber || voucher.voucherType.replace(/_/g, " ")} · {voucher.voucherDate.slice(0, 10)} · {voucher.status === "draft" ? "Draft" : "Awaiting posting"}</span>
                  {reviewVoucherHref ? <Button asChild variant="outline" size="sm"><a href={reviewVoucherHref(voucher.id)}>Review voucher</a></Button> : <Button type="button" variant="outline" size="sm" onClick={() => onReviewVouchers(voucher.id)}>Review voucher</Button>}
                </li>
              ))}
            </ul>
            {reviewVoucherHref ? <Button asChild variant="outline" size="sm" className="mt-2"><a href={reviewVoucherHref()}>View unposted vouchers</a></Button> : <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => onReviewVouchers()}>View unposted vouchers</Button>}
          </div>
        </details>
      )}
      {unclassified > 0 && (
        <div role="status" className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span>{unclassified} {unclassified === 1 ? "account has" : "accounts have"} a nonzero balance without a maturity classification. Its group hierarchy has no current/non-current classification, so liquidity calculations may be incomplete.</span>
          </div>
          {unclassifiedRows.length > 0 && <ul className="space-y-1 pl-7">
            {unclassifiedRows.map((row) => <li key={row.accountId} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{row.accountCode ? `${row.accountCode} · ` : ""}{row.name}</span>
              {classificationLinkFor?.(row.accountId!)}
            </li>)}
          </ul>}
        </div>
      )}
    </div>
  );
}
