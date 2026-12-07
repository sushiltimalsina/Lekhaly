"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, Mail, Phone, Plus, Search } from "lucide-react";
import { Button, Input } from "@lekhaly/ui";
import DataTable, { Column } from "@/components/app/data-table";
import FiltersBar from "@/components/app/filters-bar";
import PageHeader from "@/components/app/page-header";
import { MoneyText } from "@/components/app/money";
import { listParties, PartyRecord } from "@/lib/api/parties";

type Row = PartyRecord & { tradeReceivableBalance?: number | string; tradePayableBalance?: number | string };

export default function PartyDirectory({ kind }: { kind: "customer" | "supplier" }) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [rows, setRows] = React.useState<Row[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [skip, setSkip] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const pageSize = 50;

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    listParties({ type: kind, q: query.trim() || undefined, skip, take: pageSize, includeBalance: true })
      .then((data) => { if (active) { setRows(data as Row[]); setHasMore(data.length === pageSize); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load parties."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [kind, query, skip]);

  const isCustomer = kind === "customer";
  const title = isCustomer ? "Customers" : "Vendors";
  const balance = (row: Row) => Number(isCustomer ? row.tradeReceivableBalance ?? 0 : row.tradePayableBalance ?? 0);
  const columns: Column<Row>[] = [
    { key: "name", header: isCustomer ? "Customer" : "Vendor", cell: (row) => <div><div className="font-medium">{row.name}</div><div className="text-xs text-muted-foreground">{row.id}</div></div> },
    { key: "contact", header: "Contact", cell: (row) => <div className="space-y-1 text-xs text-muted-foreground">{row.phone && <div className="flex gap-2"><Phone className="h-3 w-3" />{row.phone}</div>}{row.email && <div className="flex gap-2"><Mail className="h-3 w-3" />{row.email}</div>}</div> },
    { key: "balance", header: isCustomer ? "Receivable" : "Payable", align: "right", cell: (row) => <MoneyText value={balance(row)} /> },
    { key: "actions", header: "", align: "right", cell: (row) => <Button variant="ghost" size="icon" aria-label={`View ${row.name}`} onClick={() => router.push(`/parties/${row.id}`)}><ExternalLink className="h-4 w-4" /></Button> },
  ];

  return <div className="space-y-6">
    <PageHeader title={title} description={isCustomer ? "Manage customers and review trade receivables." : "Manage suppliers and review trade payables."} actions={<Link href={`/${isCustomer ? "customers" : "vendors"}/new`}><Button><Plus className="mr-2 h-4 w-4" />New {isCustomer ? "Customer" : "Vendor"}</Button></Link>} />
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <FiltersBar className="mb-4 bg-transparent p-0" left={<div className="relative w-full sm:w-[360px]"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={query} onChange={(e) => { setQuery(e.target.value); setSkip(0); }} placeholder="Search name, phone, email or tax ID" className="pl-9" /></div>} />
      {error ? <div role="alert" className="py-8 text-center text-destructive">{error}<div><Button variant="outline" className="mt-3" onClick={() => setSkip((value) => value)}>Retry</Button></div></div> : loading ? <div className="flex items-center justify-center gap-2 py-12 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading {title.toLowerCase()}…</div> : rows.length === 0 ? <div className="py-12 text-center text-muted-foreground">No {title.toLowerCase()} found.</div> : <DataTable rows={rows} columns={columns} className="border-0 shadow-none" />}
      <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground"><span>{rows.length ? `${skip + 1}–${skip + rows.length}` : "0"} shown</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={skip === 0 || loading} onClick={() => setSkip(Math.max(0, skip - pageSize))}>Previous</Button><Button variant="outline" size="sm" disabled={!hasMore || loading} onClick={() => setSkip(skip + pageSize)}>Next</Button></div></div>
    </div>
  </div>;
}
