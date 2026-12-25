"use client";
import * as React from "react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@lekhaly/ui";
import { cn } from "@/lib/utils";
import { SortableList } from "@/components/app/sortable-list";
import { ChevronDown, ChevronRight, Pencil, Plus, Search, Tag, Trash2 } from "lucide-react";
import type { TradeTypeRecord } from "@/lib/api/trade-types";

export function TradeTypesPanel({ types, loading, busy, expanded, onToggle, onAdd, onEdit, onRemove, onReorder, focus }: {
  types: TradeTypeRecord[]; loading: boolean; busy: boolean; expanded: boolean; onToggle: () => void;
  onAdd: () => void; onEdit: (type: TradeTypeRecord) => void; onRemove: (id: string) => void;
  onReorder: (types: TradeTypeRecord[]) => void; focus?: boolean;
}) {
  const [query, setQuery] = React.useState("");
  const filtered = types.filter((type) => type.name.toLowerCase().includes(query.trim().toLowerCase()));
  const scopeLabel = (scope: TradeTypeRecord["appliesTo"]) => scope === "both" ? "Sales and purchases" : scope === "sales" ? "Sales only" : "Purchases only";
  return <Card className={cn("glass-card overflow-hidden", focus && "ring-2 ring-indigo-500/50")}>
    <CardHeader onClick={onToggle} className={cn("flex flex-row items-center justify-between cursor-pointer hover:bg-accent/10 transition-colors select-none", expanded ? "pb-2" : "pb-4")}>
      <div className="flex items-center gap-3"><div className="h-8 w-8 rounded-lg flex items-center justify-center">{expanded ? <ChevronDown className="h-5 w-5 text-muted-foreground" /> : <ChevronRight className="h-5 w-5 text-muted-foreground" />}</div><div><CardTitle className="text-lg flex items-center gap-2"><Tag className="h-5 w-5 text-indigo-500" />Trade Types</CardTitle><CardDescription>One shared list for sales, purchases, or both</CardDescription></div></div>
    </CardHeader>
    {expanded && <CardContent className="animate-in fade-in slide-in-from-top-1 duration-200 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">A type marked Both appears in both invoice selectors.</p><Button size="sm" onClick={onAdd} disabled={busy} className="h-9 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700"><Plus className="mr-1 h-4 w-4" />Add trade type</Button></div>
      <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Search trade types..." value={query} onChange={(event) => setQuery(event.target.value)} className="pl-9 h-10 rounded-xl" /></div>
      {loading ? <div className="py-8 text-center text-sm text-muted-foreground">Loading...</div> : filtered.length ? <SortableList items={filtered} getId={(type) => type.id} onReorder={onReorder} renderItem={(type) => <div className="flex w-full items-center justify-between gap-3 rounded-xl border bg-white px-3 py-2.5 text-sm dark:bg-slate-900 dark:border-slate-800"><div className="min-w-0"><div className="truncate font-medium">{type.name}</div><div className="mt-1 flex gap-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"><span>{scopeLabel(type.appliesTo)}</span>{!type.isActive && <span className="text-amber-600">Inactive</span>}</div></div><div className="flex shrink-0 items-center gap-1"><Button variant="ghost" size="icon" onClick={() => onEdit(type)} disabled={busy} aria-label={`Edit ${type.name}`}><Pencil className="h-3.5 w-3.5" /></Button><Button variant="ghost" size="icon" onClick={() => onRemove(type.id)} disabled={busy} aria-label={`Delete ${type.name}`} className="text-red-500"><Trash2 className="h-3.5 w-3.5" /></Button></div></div>} /> : <div className="rounded-xl border-2 border-dashed py-8 text-center text-sm text-muted-foreground">{query ? "No matching trade types." : "No trade types added yet."}</div>}
    </CardContent>}
  </Card>;
}
