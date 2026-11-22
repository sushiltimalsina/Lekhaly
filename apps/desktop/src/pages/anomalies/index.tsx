import * as React from "react";
import PageHeader from "@/components/app/page-header";
import { Button } from "@lekhaly/ui";
import { anomalyDashboard, reviewAnomaly } from "@/lib/api/advanced";
import { AlertTriangle } from "lucide-react";

export default function AnomaliesPage() {
  const [data, setData] = React.useState<any>(null);
  const [error, setError] = React.useState<string | null>(null);
  async function load() {
    setError(null);
    try { setData(await anomalyDashboard()); } catch (e: any) { setError(e.message); }
  }
  React.useEffect(() => { void load(); }, []);
  async function review(id: string, status: "legitimate" | "dismissed" | "escalated" | "resolved") {
    await reviewAnomaly(id, status);
    await load();
  }
  return (
    <div className="space-y-6">
      <PageHeader title="Financial Anomaly Review" description="Machine-learning alerts for investigation; alerts never change accounting entries" />
      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      <div className="grid gap-4 md:grid-cols-5">
        {[
          ["Analyzed", data?.totalAnalyzed ?? 0],
          ["Anomalies", data?.anomaliesFlagged ?? 0],
          ["High priority", data?.highPriority ?? 0],
          ["Pending", data?.pendingReviews ?? 0],
          ["Resolved", data?.resolved ?? 0]
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-2xl border bg-card p-5">
            <div className="text-xs font-bold uppercase text-muted-foreground">{label}</div>
            <div className="mt-2 text-2xl font-black">{String(value)}</div>
          </div>
        ))}
      </div>
      <div className="space-y-3">
        {(data?.alerts || []).map((alert: any) => (
          <div key={alert.id} className="flex items-center justify-between rounded-2xl border bg-card p-5">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-1 h-5 w-5 text-amber-500" />
              <div>
                <div className="font-bold">{alert.voucher?.voucherNumber || alert.voucherId}</div>
                <div className="text-sm text-muted-foreground">Score {Number(alert.score).toFixed(4)} · {alert.severity} · {alert.status}</div>
                {(alert.explanations || []).map((text: string, i: number) => <div key={i} className="mt-1 text-xs">{text}</div>)}
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => review(alert.id, "legitimate")}>Legitimate</Button>
              <Button variant="outline" onClick={() => review(alert.id, "dismissed")}>Dismiss</Button>
              <Button onClick={() => review(alert.id, "escalated")}>Escalate</Button>
            </div>
          </div>
        ))}
        {!data?.alerts?.length && <div className="rounded-2xl border bg-card p-8 text-center text-muted-foreground">No anomaly alerts available.</div>}
      </div>
    </div>
  );
}
