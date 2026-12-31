"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BadgePercent,
  BookOpen,
  BookPlus,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Clock3,
  ContactRound,
  FileCheck2,
  Handshake,
  IdCard,
  Loader2,
  Link as LinkIcon,
  Mail,
  MapPin,
  Phone,
  Search,
  Scale,
  Truck,
  UserPlus,
  UserRound,
  WalletCards,
} from "lucide-react";
import { Button, Input, ReportsBackButton } from "@lekhaly/ui";
import PageHeader from "@/components/app/page-header";
import { MoneyText } from "@/components/app/money";
import { getPartyRole, listParties, PartyRecord } from "@/lib/api/parties";

type Row = PartyRecord & { tradeReceivableBalance?: number | string; tradePayableBalance?: number | string };
type PartyFilter = "all" | "customer" | "supplier" | "both";
const pageSize = 50;

export default function PartyDirectory({ kind }: { kind: PartyFilter }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedKind = searchParams.get("type");
  const initialFilter = requestedKind === "both" && kind === "all" ? "both" : kind;
  const [filter, setFilter] = React.useState<PartyFilter>(initialFilter);
  const [query, setQuery] = React.useState("");
  const [rows, setRows] = React.useState<Row[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [retry, setRetry] = React.useState(0);
  const [financialPosition, setFinancialPosition] = React.useState<"" | "net_debit" | "net_credit" | "net_zero">("");
  const [skip, setSkip] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const [expandedId, setExpandedId] = React.useState<string | null>(null);

  React.useEffect(() => {
    setFilter(requestedKind === "both" && kind === "all" ? "both" : kind);
  }, [kind, requestedKind]);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    listParties({
      type: filter === "all" ? undefined : filter,
      q: query.trim() || undefined,
      skip,
      take: pageSize + 1,
      includeBalance: true,
      includeInactive: true,
      financialPosition: financialPosition || undefined,
    })
      .then((data) => {
        if (active) {
          setRows(data.slice(0, pageSize) as Row[]);
          setHasMore(data.length > pageSize);
          setExpandedId(null);
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load parties.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filter, query, skip, retry, financialPosition]);

  const customerCount = rows.filter((row) => row.type === "customer").length;
  const vendorCount = rows.filter((row) => getPartyRole(row) === "supplier").length;
  const bothCount = rows.filter((row) => row.type === "both").length;
  const receivables = rows.reduce((total, row) => total + Number(row.tradeReceivableBalance ?? 0), 0);
  const payables = rows.reduce((total, row) => total + Number(row.tradePayableBalance ?? 0), 0);
  const overdue = rows.reduce((total, row) => total + Number(row.overdueReceivable ?? 0) + Number(row.overduePayable ?? 0), 0);
  const tabs: Array<{ id: PartyFilter; label: string; icon: typeof ContactRound; foreground: string; background: string }> = [
    { id: "all", label: "All Parties", icon: ContactRound, foreground: "#0891B2", background: "#ECFEFF" },
    { id: "customer", label: "Customers", icon: UserRound, foreground: "#059669", background: "#ECFDF5" },
    { id: "supplier", label: "Vendors", icon: Truck, foreground: "#EA580C", background: "#FFF7ED" },
    { id: "both", label: "Customer & Vendor", icon: Handshake, foreground: "#7C3AED", background: "#F5F3FF" },
  ];

  return (
    <div className="space-y-6">
      <ReportsBackButton
        onBack={() => window.history.length > 1 ? router.back() : router.push("/dashboard")}
        onDestination={() => router.push("/dashboard")}
        transparent
      />
      <PageHeader
        title="Parties"
        description="Manage customers and vendors together, and review their balances."
        icon={ContactRound}
        iconContainerClassName="bg-[#0891B2] shadow-lg shadow-cyan-500/20"
        actions={<div className="flex flex-wrap justify-end gap-2">
          <Button onClick={() => router.push("/coa")} className="h-12 rounded-2xl bg-emerald-600 px-5 font-bold text-white shadow-2xl shadow-emerald-600/20 hover:bg-emerald-700"><BookPlus className="mr-2 h-5 w-5" />Add Ledger Account</Button>
          <Link href={`/customers/new?type=${filter === "supplier" ? "supplier" : filter === "both" ? "both" : "customer"}`}><Button className="h-12 rounded-2xl bg-gradient-to-r from-cyan-600 to-blue-600 px-5 font-bold text-white shadow-xl shadow-cyan-600/20 transition-all hover:-translate-y-0.5 hover:from-cyan-700 hover:to-blue-700"><UserPlus className="mr-2 h-5 w-5" />Add New Party</Button></Link>
        </div>}
      />
      <section aria-label="Visible Party Summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Total Parties" value={loading ? "—" : String(rows.length)} detail={`${customerCount} Customers · ${vendorCount} Vendors · ${bothCount} Dual-Role`} icon={ContactRound} foreground="#0891B2" iconColor="#0891B2" iconBackground="#ECFEFF" />
        <SummaryCard label="Total Receivables" value={<MoneyText value={receivables} />} detail="Visible Page · Trade Receivables" icon={ArrowDownLeft} foreground="#059669" iconColor="#059669" iconBackground="#ECFDF5" />
        <SummaryCard label="Total Payables" value={<MoneyText value={payables} />} detail="Visible Page · Trade Payables" icon={ArrowUpRight} foreground="#DC2626" iconColor="#DC2626" iconBackground="#FEF2F2" />
        <SummaryCard label="Overdue Amount" value={<MoneyText value={overdue} />} detail="Visible Page · Overdue Receivables and Payables" icon={Clock3} foreground="#D97706" iconColor="#D97706" iconBackground="#FFFBEB" />
      </section>

      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-col gap-4 border-b p-4 sm:p-5">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Party type">
            {tabs.map(({ id, label, icon: Icon, foreground, background }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={filter === id}
                onClick={() => { setFilter(id); setSkip(0); }}
                style={filter === id ? { color: foreground, backgroundColor: background } : undefined}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors ${filter === id ? "shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
              >
                <Icon className="h-4 w-4" />{label}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative min-w-0 flex-1 sm:max-w-md">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={(event) => { setQuery(event.target.value); setSkip(0); }} placeholder="Search Name, Phone, Email, or Tax ID" className="pl-9" />
            </div>
            <select aria-label="Financial Position" value={financialPosition} onChange={(event) => { setFinancialPosition(event.target.value as typeof financialPosition); setSkip(0); }} className="h-10 rounded-md border bg-background px-3 text-sm">
              <option value="">All Positions</option>
              <option value="net_debit">Net Debit</option>
              <option value="net_credit">Net Credit</option>
              <option value="net_zero">Net Zero</option>
            </select>
          </div>
        </div>

        {error ? (
          <div role="alert" className="py-12 text-center text-destructive">{error}<div><Button variant="outline" className="mt-3" onClick={() => setRetry((value) => value + 1)}>Retry</Button></div></div>
        ) : loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading parties…</div>
        ) : rows.length === 0 ? (
          <div className="py-14 text-center"><ContactRound className="mx-auto mb-3 h-8 w-8 text-muted-foreground/60" /><p className="font-medium">No parties found</p><p className="mt-1 text-sm text-muted-foreground">Try changing the filters or add a party to get started.</p></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead><tr className="border-b bg-muted/30 text-left text-xs uppercase tracking-wide text-muted-foreground"><th className="w-10 px-4 py-3" /><th className="px-4 py-3">Party Name</th><th className="px-4 py-3">Type</th><th className="px-4 py-3 text-right">Receivable</th><th className="px-4 py-3 text-right">Payable</th><th className="px-4 py-3 text-right">Open Ledger</th></tr></thead>
              <tbody>
                {rows.map((row) => {
                  const expanded = expandedId === row.id;
                  const partyRole = getPartyRole(row);
                  const roleLabel = partyRole === "both" ? "Customer & Vendor" : partyRole === "supplier" ? "Vendor" : "Customer";
                  const roleClass = partyRole === "both" ? "bg-blue-500/10 text-blue-600 dark:text-blue-400" : partyRole === "supplier" ? "bg-orange-500/10 text-orange-600 dark:text-orange-400" : "bg-green-500/10 text-green-600 dark:text-green-400";
                  return <React.Fragment key={row.id}>
                    <tr
                      tabIndex={0}
                      aria-expanded={expanded}
                      onClick={() => setExpandedId(expanded ? null : row.id)}
                      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setExpandedId(expanded ? null : row.id); } }}
                      className="cursor-pointer border-b transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                    >
                      <td className="px-4 py-4 text-muted-foreground">{expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                      <td className="px-4 py-4"><div className="font-semibold text-foreground">{row.name}</div></td>
                      <td className="px-4 py-4"><div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-3 py-1 text-xs font-semibold ${roleClass}`}>{roleLabel}</span>{row.isActive === false && <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">Inactive</span>}</div></td>
                      <td className="px-4 py-4 text-right font-medium text-green-600 dark:text-green-400"><MoneyText value={Number(row.tradeReceivableBalance ?? 0)} /></td>
                      <td className="px-4 py-4 text-right font-medium text-red-600 dark:text-red-400"><MoneyText value={Number(row.tradePayableBalance ?? 0)} /></td>
                      <td className="px-4 py-4 text-right"><Link href={`/reports/ledger?partyId=${encodeURIComponent(row.id)}`} aria-label={`Open ledger for ${row.name}`} onClick={(event) => event.stopPropagation()} className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"><BookOpen className="h-3.5 w-3.5" />Open Ledger</Link></td>
                    </tr>
                    {expanded && <tr className="border-b bg-muted/20"><td colSpan={6} className="px-6 py-5">
                      <div className="mb-4 flex justify-end">
                        <Link href={`/parties/${row.id}`} onClick={(event) => event.stopPropagation()}>
                          <Button size="sm">Open full profile<ChevronRight className="ml-2 h-4 w-4" /></Button>
                        </Link>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <Detail label="Phone" value={row.phone || row.mobile || "—"} icon={Phone} />
                        <Detail label="Email" value={row.email || "—"} icon={Mail} />
                        <Detail label="Address" value={row.address || "—"} icon={MapPin} />
                        <Detail label="PAN" value={row.panNumber ?? row.pan ?? "—"} icon={IdCard} />
                        <Detail label="VAT" value={row.vatNumber || "—"} icon={BadgePercent} />
                        <Detail label="Tax registration" value={row.taxRegistrationStatus?.replace(/_/g, " ") ?? "Unknown"} icon={FileCheck2} />
                        <Detail label="Credit days" value={row.creditDays == null ? "—" : String(row.creditDays)} icon={CalendarClock} />
                        <Detail label="Credit limit" value={row.creditLimit == null ? "—" : String(row.creditLimit)} icon={WalletCards} />
                        <Detail label="Related party" value={row.relatedPartyType?.replace(/_/g, " ") ?? "None"} icon={LinkIcon} />
                        <Detail label="Financial position" value={row.financialPosition?.replace(/_/g, " ") ?? "Net zero"} icon={Scale} />
                      </div>
                    </td></tr>}
                  </React.Fragment>;
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
          <span>{rows.length ? `${skip + 1}–${skip + rows.length}` : "0"} shown</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={skip === 0 || loading} onClick={() => setSkip(Math.max(0, skip - pageSize))}>Previous</Button>
            <Button variant="outline" size="sm" disabled={!hasMore || loading} onClick={() => setSkip(skip + pageSize)}>Next</Button>
          </div>
        </div>
      </section>
    </div>
  );
}

function SummaryCard({ label, value, detail, icon: Icon, foreground, iconColor, iconBackground }: {
  label: string;
  value: React.ReactNode;
  detail: string;
  icon: typeof ContactRound;
  foreground: string;
  iconColor: string;
  iconBackground: string;
}) {
  return <div className="rounded-2xl border bg-card p-5 shadow-sm">
    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl" style={{ color: iconColor, backgroundColor: iconBackground }}><Icon className="h-5 w-5" /></div>
    <div className="text-sm font-medium text-muted-foreground">{label}</div>
    <div className="mt-2 text-2xl font-bold tracking-tight" style={{ color: foreground }}>{value}</div>
    <div className="mt-1 text-xs text-muted-foreground">{detail}</div>
  </div>;
}

function Detail({ label, value, icon: Icon }: { label: string; value: string; icon: typeof Phone }) {
  return <div className="min-w-0"><div className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground"><Icon className="h-3.5 w-3.5" />{label}</div><div className="break-words text-sm">{value}</div></div>;
}
