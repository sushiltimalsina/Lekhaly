import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Search } from "lucide-react";
import { Button, Input } from "@lekhaly/ui";
import PageHeader from "@/components/app/page-header";
import DataTable, { Column } from "@/components/app/data-table";
import { MoneyText } from "@/components/app/money";
import { PartyRecord, listParties } from "@/lib/api/parties";

type Row = PartyRecord & { tradeReceivableBalance?: number | string; tradePayableBalance?: number | string };
const pageSize = 50;

export default function PartyDirectory({ kind }: { kind: "customer" | "supplier" }) {
  const navigate = useNavigate();
  const [query, setQuery] = React.useState("");
  const [rows, setRows] = React.useState<Row[]>([]);
  const [skip, setSkip] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [retry, setRetry] = React.useState(0);
  React.useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    listParties({ type: kind, q: query.trim() || undefined, skip, take: pageSize, includeBalance: true })
      .then((items) => { if (active) { setRows(items as Row[]); setHasMore(items.length === pageSize); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load parties."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [kind, query, skip, retry]);
  const customer = kind === "customer";
  const balance = (row: Row) => Number(customer ? row.tradeReceivableBalance ?? 0 : row.tradePayableBalance ?? 0);
  const columns: Column<Row>[] = [
    { key: "name", header: customer ? "Customer" : "Vendor", cell: (row) => <div><div className="font-medium">{row.name}</div><div className="text-xs text-muted-foreground">{row.id}</div></div> },
    { key: "contact", header: "Contact", cell: (row) => <div className="text-sm">{row.phone ?? "—"}<br /><span className="text-muted-foreground">{row.email ?? ""}</span></div> },
    { key: "balance", header: customer ? "Receivable" : "Payable", align: "right", cell: (row) => <MoneyText value={balance(row)} /> },
  ];
  const title = customer ? "Customers" : "Vendors";
  return <div className="space-y-5">
    <PageHeader title={title} description={customer ? "Manage customers and review trade receivables." : "Manage suppliers and review trade payables."} actions={<Button onClick={() => navigate(`/${customer ? "customers" : "vendors"}/new`)}>New {customer ? "Customer" : "Vendor"}</Button>} />
    <div className="rounded-xl border bg-card p-4">
      <div className="relative mb-4 max-w-md"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={query} onChange={(e) => { setQuery(e.target.value); setSkip(0); }} placeholder="Search name, phone, email or tax ID" className="pl-9" /></div>
      {error ? <div role="alert" className="py-8 text-center text-destructive">{error}<div><Button variant="outline" className="mt-3" onClick={() => setRetry((n) => n + 1)}>Retry</Button></div></div> : loading ? <div className="flex justify-center gap-2 py-12 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading…</div> : rows.length === 0 ? <div className="py-12 text-center text-muted-foreground">No {title.toLowerCase()} found.</div> : <DataTable rows={rows} columns={columns} className="border-0 shadow-none" />}
      <div className="mt-4 flex justify-between text-sm text-muted-foreground"><span>{rows.length ? `${skip + 1}–${skip + rows.length}` : "0"} shown</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={skip === 0 || loading} onClick={() => setSkip(Math.max(0, skip - pageSize))}>Previous</Button><Button variant="outline" size="sm" disabled={!hasMore || loading} onClick={() => setSkip(skip + pageSize)}>Next</Button></div></div>
    </div>
  </div>;
}
