import * as React from "react";
import PageHeader from "@/components/app/page-header";
import { Button, Input } from "@lekhaly/ui";
import { integrityDashboard, verifyIntegrityBatch, verifyIntegrityRecord } from "@/lib/api/advanced";
import { ShieldCheck, Search } from "lucide-react";

export default function IntegrityPage() {
  const [data, setData] = React.useState<any>(null);
  const [voucherId, setVoucherId] = React.useState("");
  const [result, setResult] = React.useState<any>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    integrityDashboard().then(setData).catch(e => setError(e.message));
  }, []);
  async function verifyRecord() {
    setError(null);
    try { setResult(await verifyIntegrityRecord(voucherId)); } catch (e: any) { setError(e.message); }
  }
  async function verifyLatest() {
    if (!data?.latestBatch?.id) return;
    setError(null);
    try { setResult(await verifyIntegrityBatch(data.latestBatch.id)); } catch (e: any) { setError(e.message); }
  }
  return (
    <div className="space-y-6">
      <PageHeader title="Lekhaly Integrity Vault" description="Merkle commitments and journal-entry verification" />
      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      <div className="grid gap-4 md:grid-cols-4">
        {[
          ["Protected records", data?.protectedRecordsCount ?? 0],
          ["Integrity batches", data?.integrityBatchCount ?? 0],
          ["Latest batch", data?.latestBatch?.id ? "Available" : "None"],
          ["Failed verifications", data?.failedVerificationCount ?? 0]
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-2xl border bg-card p-5">
            <div className="text-xs font-bold uppercase text-muted-foreground">{label}</div>
            <div className="mt-2 text-2xl font-black">{String(value)}</div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border bg-card p-6">
        <div className="mb-4 flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" /><h2 className="font-bold">Verify integrity</h2></div>
        <div className="flex gap-3">
          <Input value={voucherId} onChange={e => setVoucherId(e.target.value)} placeholder="Journal voucher ID" />
          <Button onClick={verifyRecord} disabled={!voucherId}>Verify entry</Button>
          <Button variant="outline" onClick={verifyLatest} disabled={!data?.latestBatch?.id}>Verify latest batch</Button>
        </div>
        {result && <pre className="mt-4 overflow-auto rounded-xl bg-muted p-4 text-xs">{JSON.stringify(result, null, 2)}</pre>}
      </div>
    </div>
  );
}
