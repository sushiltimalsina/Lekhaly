"use client";

import * as React from "react";
import { ChevronDown, Download, FileDown, FileSpreadsheet, LayoutDashboard, Printer, Settings2, X } from "lucide-react";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, ReportsBackButton } from "@lekhaly/ui";
import { useRouter } from "next/navigation";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import type { ColumnOptionDef, FilterOptionDef } from "@/components/app/filters/types";
import { useDateFormat } from "@/lib/date-format";
import { listParties } from "@/lib/api/parties";
import { adToBs } from "@/lib/dates/convert";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";

export function RegisterReportBackButton() {
  const router = useRouter();
  return <ReportsBackButton onBack={() => window.history.length > 1 ? router.back() : router.push("/dashboard")} onDestination={() => router.push("/dashboard")} destinationLabel="Go to Dashboard" destinationIcon={LayoutDashboard} />;
}

export function useRegisterFormatSettings() {
  const { dateFormat } = useDateFormat();
  const [currencySymbol, setCurrencySymbol] = React.useState(() => getCurrencySettings().currencySymbol);
  React.useEffect(() => subscribeUi((settings) => setCurrencySymbol(settings.currencySymbol)), []);
  const formatDate = React.useCallback((value: string, separator: "-" | "/" | "." = "-") => {
    const date = value.slice(0, 10);
    return (dateFormat === "bs" ? adToBs(date) : date).replace(/[-/]/g, separator);
  }, [dateFormat]);
  const formatSecondaryDate = React.useCallback((value: string, separator: "-" | "/" | "." = "-") => {
    const date = value.slice(0, 10);
    return (dateFormat === "bs" ? date : adToBs(date)).replace(/[-/]/g, separator);
  }, [dateFormat]);
  return { currencySymbol, formatDate, formatSecondaryDate };
}

export function RegisterReportActions({ disabled, busy, onPrint, onExport }: {
  disabled: boolean; busy: boolean; onPrint: () => void; onExport: (format: "pdf" | "xlsx" | "csv") => void;
}) {
  return <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
    <Button type="button" variant="outline" disabled={disabled || busy} onClick={onPrint}><Printer className="mr-2 h-4 w-4" />Print</Button>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button type="button" disabled={disabled || busy}>{busy ? "Exporting…" : "Export"}<Download className="ml-2 h-4 w-4" /><ChevronDown className="ml-1 h-4 w-4" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" width={180}>
        <DropdownMenuItem onClick={() => !disabled && !busy && onExport("pdf")}><FileDown className="mr-2 h-4 w-4" />PDF</DropdownMenuItem>
        <DropdownMenuItem onClick={() => !disabled && !busy && onExport("xlsx")}><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</DropdownMenuItem>
        <DropdownMenuItem onClick={() => !disabled && !busy && onExport("csv")}><FileDown className="mr-2 h-4 w-4" />CSV</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}

const isoDate = (value: Date | null | undefined) => value
  ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`
  : undefined;

export function RegisterFilterBar({
  searchPlaceholder, columns, defaultColumns, onChange, statusOptions, amountLabel = "Document Total",
}: {
  searchPlaceholder: string;
  columns: ColumnOptionDef[];
  defaultColumns: string[];
  onChange: (state: { from?: string; to?: string; q?: string; minAmount?: string; maxAmount?: string; status?: string; partyId?: string; visibleColumns: string[]; amountDisplay: "brackets" | "drcr"; dateSeparator: "-" | "/" | "."; showSecondaryDate: boolean }) => void;
  statusOptions?: FilterOptionDef["options"];
  amountLabel?: string;
}) {
  const { currencySymbol } = useRegisterFormatSettings();
  type Settings = { minAmount?: string; maxAmount?: string; status?: string; amountDisplay: "brackets" | "drcr"; dateSeparator: "-" | "/" | "."; showSecondaryDate: boolean; visibleColumns: string[] };
  const initialSettings: Settings = { amountDisplay: "brackets", dateSeparator: "-", showSecondaryDate: false, visibleColumns: defaultColumns };
  const [draft, setDraft] = React.useState<Settings>(initialSettings);
  const [applied, setApplied] = React.useState<Settings>(initialSettings);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const changeRef = React.useRef(onChange);
  const baseRef = React.useRef<{ from?: string; to?: string; q?: string; partyId?: string }>({});
  const [parties, setParties] = React.useState<Array<{ id: string; name: string }>>([]);
  React.useEffect(() => {
    let cancelled = false;
    void listParties({ take: 3, skip: 0 }).then((items) => { if (!cancelled) setParties(items.map(({ id, name }) => ({ id, name }))); }).catch(() => { if (!cancelled) setParties([]); });
    return () => { cancelled = true; };
  }, []);
  changeRef.current = onChange;
  const emit = React.useCallback((settings: Settings, base = baseRef.current) => {
    changeRef.current({ ...base, minAmount: settings.minAmount || undefined, maxAmount: settings.maxAmount || undefined, status: settings.status || undefined, amountDisplay: settings.amountDisplay, dateSeparator: settings.dateSeparator, showSecondaryDate: settings.showSecondaryDate, visibleColumns: settings.visibleColumns });
  }, []);
  const updateDraft = (value: Partial<Settings>) => setDraft((current) => ({ ...current, ...value }));
  const chooseSecondaryDate = (checked: boolean) => updateDraft({ showSecondaryDate: checked, visibleColumns: checked ? [...new Set([...draft.visibleColumns, "secondary-date"])] : draft.visibleColumns.filter((key) => key !== "secondary-date") });
  const setAmount = (key: "minAmount" | "maxAmount", value: string) => updateDraft({ [key]: value || undefined });
  const reset = () => { setDraft(initialSettings); setApplied(initialSettings); emit(initialSettings); };
  const apply = () => { setApplied(draft); emit(draft); };
  const toggleColumn = (key: string) => updateDraft({ visibleColumns: draft.visibleColumns.includes(key) ? draft.visibleColumns.filter((item) => item !== key) : [...draft.visibleColumns, key] });
  return <>
    <AdvancedFilterBar
      config={{
        search: { enabled: true, placeholder: searchPlaceholder },
        dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } },
        filters: [{ key: "partyId", label: "Party", type: "select", searchable: true, options: [{ value: "", label: "All Parties" }, ...parties.map((party) => ({ value: party.id, label: party.name }))], searchOptions: async (query) => [{ value: "", label: "All Parties" }, ...(await listParties({ q: query.trim(), take: 20, skip: 0 })).map((party) => ({ value: party.id, label: party.name }))] }], columns: [],
        theme: { accentColor: "blue", density: "comfortable", variant: "flat" },
      }}
      inlineActions={<Button type="button" variant="outline" size="sm" onClick={() => { setDraft(applied); setSettingsOpen(true); }} className="h-9 gap-2 rounded-xl px-3 text-xs font-bold"><Settings2 className="h-3.5 w-3.5 text-indigo-500" />Filter Settings</Button>}
      onChange={(state: FilterValueState) => { baseRef.current = { from: isoDate(state.dateRange?.from), to: isoDate(state.dateRange?.to), q: state.search, partyId: Array.isArray(state.filters.partyId) ? state.filters.partyId[0] || undefined : state.filters.partyId || undefined }; emit(applied); }}
      className="w-full border-none bg-transparent shadow-none"
    />
    {settingsOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6"><button type="button" aria-label="Close Filter Settings" onClick={() => setSettingsOpen(false)} className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-[2px]" /><div role="dialog" aria-modal="true" aria-label="Register Filter Settings" className="relative z-[101] flex max-h-[min(88vh,820px)] min-h-0 w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"><header className="flex shrink-0 items-start justify-between border-b border-border px-5 py-4"><div><h3 className="font-semibold">Filter Settings</h3><p className="mt-1 text-sm text-muted-foreground">Filter by {amountLabel} and choose which columns appear.</p></div><button type="button" aria-label="Close Filter Settings" onClick={() => setSettingsOpen(false)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button></header><div className="min-h-0 flex-1 touch-pan-y space-y-5 overflow-y-auto overscroll-contain p-4 sm:p-5"><section className="grid gap-3 rounded-xl border border-border bg-muted/20 p-3 sm:grid-cols-2"><label className="text-xs font-medium text-muted-foreground">Minimum {amountLabel}<input aria-label={`Minimum ${amountLabel}`} type="number" min="0" step="0.01" value={draft.minAmount ?? ""} onChange={(event) => setAmount("minAmount", event.target.value)} placeholder="Any" className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground" /></label><label className="text-xs font-medium text-muted-foreground">Maximum {amountLabel}<input aria-label={`Maximum ${amountLabel}`} type="number" min="0" step="0.01" value={draft.maxAmount ?? ""} onChange={(event) => setAmount("maxAmount", event.target.value)} placeholder="Any" className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground" /></label>{statusOptions?.length ? <label className="text-xs font-medium text-muted-foreground">Status<select value={draft.status ?? ""} onChange={(event) => updateDraft({ status: event.target.value || undefined })} className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground"><option value="">Any status</option>{statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label> : null}</section><section className="grid gap-3 rounded-xl border border-border bg-muted/20 p-3 sm:grid-cols-2"><fieldset><legend className="mb-2 text-xs font-semibold text-muted-foreground">Amount Display</legend><div className="flex gap-2">{(["drcr", "brackets"] as const).map((value) => <button key={value} type="button" aria-pressed={draft.amountDisplay === value} onClick={() => updateDraft({ amountDisplay: value })} className={`rounded-lg border px-3 py-2 text-sm ${draft.amountDisplay === value ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>{value === "drcr" ? "Dr / Cr" : "Brackets"}</button>)}</div></fieldset><fieldset><legend className="mb-2 text-xs font-semibold text-muted-foreground">Date Separator</legend><div className="flex gap-2">{(["-", "/", "."] as const).map((value) => <button key={value} type="button" aria-pressed={draft.dateSeparator === value} onClick={() => updateDraft({ dateSeparator: value })} className={`h-9 min-w-9 rounded-lg border px-3 font-semibold ${draft.dateSeparator === value ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>{value}</button>)}</div></fieldset><label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={draft.showSecondaryDate} onChange={(event) => chooseSecondaryDate(event.target.checked)} />Show secondary date format</label></section><section><div className="mb-2 flex items-center justify-between"><h4 className="font-semibold">Visible Columns</h4><span className="text-xs text-muted-foreground">{draft.visibleColumns.length} selected</span></div><div className="grid gap-1 sm:grid-cols-2">{columns.map((column) => <label key={column.key} className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm ${draft.visibleColumns.includes(column.key) ? "border-primary/30 bg-primary/5" : "border-transparent hover:bg-muted/50"}`}><input type="checkbox" checked={draft.visibleColumns.includes(column.key)} onChange={() => toggleColumn(column.key)} />{column.label}</label>)}</div></section></div><footer className="grid shrink-0 gap-2 border-t border-border bg-card p-3 sm:grid-cols-2 sm:px-5"><Button type="button" variant="outline" onClick={reset}>Reset To Default</Button><Button type="button" onClick={() => { apply(); setSettingsOpen(false); }}>Apply Settings</Button></footer></div></div>}
  </>;
}
