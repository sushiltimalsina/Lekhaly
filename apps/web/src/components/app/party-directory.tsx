"use client";

import * as React from "react";
import Link from "next/link";
import { ExternalLink, Loader2, Mail, Phone, Plus, Search } from "lucide-react";
import { Button, Input } from "@lekhaly/ui";
import DataTable, { Column } from "@/components/app/data-table";
import FiltersBar from "@/components/app/filters-bar";
import PageHeader from "@/components/app/page-header";
import { MoneyText } from "@/components/app/money";
import { listParties, PartyRecord } from "@/lib/api/parties";

type Row = PartyRecord & { tradeReceivableBalance?: number | string; tradePayableBalance?: number | string };

export default function PartyDirectory({ kind }: { kind: "customer" | "supplier" }) {
  const [query, setQuery] = React.useState("");
  const [rows, setRows] = React.useState<Row[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [retry, setRetry] = React.useState(0);
  const [financialPosition, setFinancialPosition] = React.useState<"" | "net_debit" | "net_credit" | "net_zero">("");
  const [skip, setSkip] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const pageSize = 50;

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    listParties({ type: kind, q: query.trim() || undefined, skip, take: pageSize + 1, includeBalance: true, financialPosition: financialPosition || undefined })
      .then((data) => { if (active) { setRows(data.slice(0, pageSize) as Row[]); setHasMore(data.length > pageSize); } })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load parties."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [kind, query, skip, retry, financialPosition]);

  const isCustomer = kind === "customer";
  const title = isCustomer ? "Customers" : "Vendors";
  const columns: Column<Row>[] = [
    { key: "name", header: isCustomer ? "Customer" : "Vendor", cell: (row) => <div><div className="font-medium">{row.name}</div><div className="text-xs text-muted-foreground">{row.id}</div></div> },
    { key: "contact", header: "Contact", cell: (row) => <div className="space-y-1 text-xs text-muted-foreground">{row.phone && <div className="flex gap-2"><Phone className="h-3 w-3" />{row.phone}</div>}{row.email && <div className="flex gap-2"><Mail className="h-3 w-3" />{row.email}</div>}</div> },
    { key: "receivable", header: "Trade receivable", align: "right", cell: (row) => <MoneyText value={Number(row.tradeReceivableBalance ?? 0)} /> },
    { key: "payable", header: "Trade payable", align: "right", cell: (row) => <MoneyText value={Number(row.tradePayableBalance ?? 0)} /> },
    { key: "position", header: "Financial position", cell: (row) => <span className="text-xs font-medium capitalize">{row.financialPosition?.replace(/_/g, " ") ?? "Net zero"}</span> },
    { key: "actions", header: "", align: "right", cell: (row) => <a href={`/parties/${row.id}`} aria-label={`View ${row.name}`} className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"><ExternalLink className="h-4 w-4" /></a> },
  ];

  return <div className="space-y-6">
    <PageHeader title={title} description={isCustomer ? "Manage customers and review trade receivables." : "Manage suppliers and review trade payables."} actions={<Link href={`/${isCustomer ? "customers" : "vendors"}/new`}><Button><Plus className="mr-2 h-4 w-4" />New {isCustomer ? "Customer" : "Vendor"}</Button></Link>} />
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <FiltersBar className="mb-4 bg-transparent p-0" left={<div className="flex w-full flex-wrap gap-2"><div className="relative w-full sm:w-[360px]"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={query} onChange={(e) => { setQuery(e.target.value); setSkip(0); }} placeholder="Search name, phone, email or tax ID" className="pl-9" /></div><select aria-label="Financial position" value={financialPosition} onChange={(e) => { setFinancialPosition(e.target.value as "" | "net_debit" | "net_credit" | "net_zero"); setSkip(0); }} className="h-10 rounded-md border bg-background px-3 text-sm"><option value="">All positions</option><option value="net_debit">Net debit</option><option value="net_credit">Net credit</option><option value="net_zero">Net zero</option></select></div>} />
      {error ? <div role="alert" className="py-8 text-center text-destructive">{error}<div><Button variant="outline" className="mt-3" onClick={() => setRetry((value) => value + 1)}>Retry</Button></div></div> : loading ? <div className="flex items-center justify-center gap-2 py-12 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading {title.toLowerCase()}…</div> : rows.length === 0 ? <div className="py-12 text-center text-muted-foreground">No {title.toLowerCase()} found.</div> : <DataTable rows={rows} columns={columns} className="border-0 shadow-none" />}
      <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground"><span>{rows.length ? `${skip + 1}–${skip + rows.length}` : "0"} shown</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={skip === 0 || loading} onClick={() => setSkip(Math.max(0, skip - pageSize))}>Previous</Button><Button variant="outline" size="sm" disabled={!hasMore || loading} onClick={() => setSkip(skip + pageSize)}>Next</Button></div></div>
    </div>
  </div>;
}
