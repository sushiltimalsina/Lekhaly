import * as React from "react";
import { Button } from "./ui/button";
import type { BalanceSheetClass, BalanceSheetReportResponse, ReportingFramework } from "../lib/balance-sheet-report-types";

type Props = {
  report: BalanceSheetReportResponse;
  onSetFramework: (framework: ReportingFramework) => Promise<void>;
  onClassifyAccount: (accountId: string, classification: BalanceSheetClass | null) => Promise<void>;
  onReviewVouchers: (voucherId?: string) => void;
};

const frameworks: Record<ReportingFramework, string> = {
  nfrs: "NFRS",
  nfrs_sme: "NFRS for SMEs",
  nas_me: "NAS for Micro Entities",
  nas_npo: "NAS for Not-for-Profit Organizations"
};

export function BalanceSheetReview({ report, onSetFramework, onClassifyAccount, onReviewVouchers }: Props) {
  const [accountId, setAccountId] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const accounts = report.rows.filter((row) => row.accountId && row.type !== "equity");
  const needsClassification = report.classification.unclassifiedAssetAccounts + report.classification.unclassifiedLiabilityAccounts;
  const account = accounts.find((row) => row.accountId === accountId)
    ?? accounts.find((row) => !row.classification && Number(row.balance) !== 0)
    ?? accounts.find((row) => !row.isGroup);
  const needsSetup = !report.reportingFramework || needsClassification > 0;
  const { pendingVoucherCount, pendingVouchers } = report.integrity;
  const selectClass = "min-h-9 w-full rounded-lg border border-input bg-background px-2 text-sm";

  const save = async (change: () => Promise<void>) => {
    setSaving(true);
    setError(null);
    try {
      await change();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the reporting setup.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2 print:hidden">
      {(needsSetup || report.canConfigure) && (
        <details className="rounded-xl border border-border bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold">
            Reporting setup {needsSetup && <span className="ml-2 font-normal text-amber-700 dark:text-amber-300">Review needed</span>}
          </summary>
          <div className="mt-3 grid gap-4 text-sm lg:grid-cols-2">
            <div className="space-y-2">
              <p className="font-medium">Reporting framework</p>
              <p className="text-xs text-muted-foreground">{report.reportingFramework || "Select the framework applicable to this company. Nepal’s requirements depend on the entity’s eligibility and public accountability."}</p>
              {report.canConfigure && (
                <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
                  event.preventDefault();
                  const framework = new FormData(event.currentTarget).get("framework") as ReportingFramework;
                  if (framework) void save(() => onSetFramework(framework));
                }}>
                  <select key={report.reportingFrameworkCode ?? "unset"} name="framework" aria-label="Reporting framework" required defaultValue={report.reportingFrameworkCode ?? ""} className={`${selectClass} flex-1`}>
                    <option value="" disabled>Select a framework</option>
                    {Object.entries(frameworks).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                  </select>
                  <Button type="submit" size="sm" disabled={saving}>Save framework</Button>
                </form>
              )}
            </div>
            <div className="space-y-2">
              <p className="font-medium">Current and non-current accounts</p>
              {needsClassification > 0 && <p className="text-xs text-muted-foreground">{needsClassification} {needsClassification === 1 ? "account needs" : "accounts need"} classification before liquidity can be calculated.</p>}
              {report.canConfigure && account?.accountId && (
                <form className="space-y-2" onSubmit={(event) => {
                  event.preventDefault();
                  const value = new FormData(event.currentTarget).get("classification") as BalanceSheetClass | "";
                  void save(() => onClassifyAccount(account.accountId!, value || null));
                }}>
                  <p className="text-xs text-muted-foreground">Use the operating cycle and due dates. For loans, consider the right to defer settlement at the reporting date and classify the current portion separately. Child accounts inherit their group’s setting unless overridden.</p>
                  <select aria-label="Account to classify" value={account.accountId} onChange={(event) => setAccountId(event.target.value)} className={selectClass}>
                    {accounts.map((row) => (
                      <option key={row.accountId} value={row.accountId!}>{row.accountCode} {row.name}{row.classification ? ` · ${row.classification === "current" ? "Current" : "Non-current"}` : ""}</option>
                    ))}
                  </select>
                  <div className="flex flex-wrap items-end gap-2">
                    <select key={`${account.accountId}:${account.accountClassification}`} name="classification" aria-label="Account classification" defaultValue={account.accountClassification ?? ""} className={`${selectClass} flex-1`}>
                      <option value="">Inherit from parent</option>
                      <option value="current">Current</option>
                      {account.type === "asset" && <option value="current_quick">Current · Include in quick ratio</option>}
                      <option value="non_current">Non-current</option>
                    </select>
                    <Button type="submit" size="sm" disabled={saving}>Save classification</Button>
                  </div>
                </form>
              )}
            </div>
            {error && <p role="alert" className="text-sm text-destructive lg:col-span-2">{error}</p>}
          </div>
        </details>
      )}

      {pendingVoucherCount > 0 && (
        <details className="rounded-xl border border-border bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold">{pendingVoucherCount} unposted {pendingVoucherCount === 1 ? "voucher" : "vouchers"}</summary>
          <p className="mt-2 text-xs text-muted-foreground">Posted balances exclude drafts and vouchers awaiting posting.</p>
          <ul className="mt-2 divide-y divide-border/60 text-sm">
            {pendingVouchers?.map((voucher) => (
              <li key={voucher.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{voucher.voucherNumber || voucher.voucherType.replace(/_/g, " ")} · {voucher.voucherDate.slice(0, 10)} · {voucher.status === "draft" ? "Draft" : "Awaiting posting"}</span>
                <Button variant="outline" size="sm" onClick={() => onReviewVouchers(voucher.id)}>Review voucher</Button>
              </li>
            ))}
          </ul>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => onReviewVouchers()}>View unposted vouchers</Button>
        </details>
      )}
    </div>
  );
}
