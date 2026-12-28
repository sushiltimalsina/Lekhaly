import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { Printer, Download, ChevronDown, FileDown } from "lucide-react";
import { ReportsBackButton } from "../reports-back-button";
import { ReportPageIcon } from "../report-page-icon";
import type { ReportCategory } from "../../lib/report-registry";
import { Button } from "./button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";

export type ReportFormat = "pdf" | "xlsx" | "csv";
export type ReportPagination = { page: number; pageSize: number; total: number; onPageChange: (page: number) => void; disabled?: boolean };
export function AnalysisReportFrame({ title, description, icon, category, reportId, filterBar, onBack, onDashboard, onExport, children, exportBusy = false, pagination }: {
  title: string; description: string; icon: LucideIcon; category: ReportCategory; reportId: string; filterBar?: React.ReactNode;
  onBack: () => void; onDashboard: () => void; onExport: (format: ReportFormat) => void; exportBusy?: boolean; children: React.ReactNode; pagination?: ReportPagination;
}) {
  return <main className="space-y-5 pb-10 text-foreground">
    <div className="print:hidden"><ReportsBackButton onBack={onBack} onDestination={onDashboard} reportCategory={category} /></div>
    <header className="flex flex-wrap items-center justify-between gap-4 print:hidden">
      <div className="flex min-w-0 items-center gap-3"><ReportPageIcon icon={icon} reportId={reportId} /><div><h1 className="text-2xl font-bold tracking-tight">{title}</h1><p className="mt-1 text-sm text-muted-foreground">{description}</p></div></div>
      <div className="flex items-center gap-2"><Button type="button" variant="outline" onClick={() => window.print()}><Printer className="mr-2 h-4 w-4"/>Print</Button><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" disabled={exportBusy}>{exportBusy ? "Exporting…" : "Export"}<Download className="ml-2 h-4 w-4"/><ChevronDown className="ml-1 h-4 w-4"/></Button></DropdownMenuTrigger><DropdownMenuContent align="end">{(["pdf", "xlsx", "csv"] as const).map((format) => <DropdownMenuItem key={format} onClick={() => onExport(format)}><FileDown className="mr-2 h-4 w-4"/>{format.toUpperCase()}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu></div>
    </header>
    {filterBar}
    {children}
    {pagination ? <nav aria-label="Report pagination" className="print:hidden flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm">
      <p className="text-muted-foreground">{pagination.total === 0 ? "No rows" : `Rows ${(pagination.page - 1) * pagination.pageSize + 1}–${Math.min(pagination.page * pagination.pageSize, pagination.total)} of ${pagination.total}`} · Page {pagination.page} of {Math.max(1, Math.ceil(pagination.total / pagination.pageSize))}</p>
      <div className="flex gap-2"><Button type="button" variant="outline" disabled={pagination.disabled || pagination.page <= 1} onClick={() => pagination.onPageChange(pagination.page - 1)}>Previous</Button><Button type="button" variant="outline" disabled={pagination.disabled || pagination.page >= Math.ceil(pagination.total / pagination.pageSize)} onClick={() => pagination.onPageChange(pagination.page + 1)}>Next</Button></div>
    </nav> : null}
  </main>;
}

export function ReportMetric({ label, value, detail }: { label: string; value: React.ReactNode; detail?: React.ReactNode }) {
  return <section className="rounded-xl border border-border/70 bg-card p-4 shadow-sm"><div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</div><div className="mt-2 text-2xl font-bold tabular-nums">{value}</div>{detail ? <div className="mt-1 text-xs text-muted-foreground">{detail}</div> : null}</section>;
}

export function ReportTable({ columns, rows, empty = "No rows match this period." }: { columns: string[]; rows: Array<Array<React.ReactNode>>; empty?: string }) {
  return <section className="overflow-hidden rounded-xl border border-border bg-card"><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-muted/50 text-xs uppercase text-muted-foreground"><tr>{columns.map((column) => <th key={column} className="whitespace-nowrap px-4 py-3">{column}</th>)}</tr></thead><tbody>{rows.length ? rows.map((row, index) => <tr key={index} className="border-t border-border">{row.map((cell, cellIndex) => <td key={cellIndex} className="px-4 py-3 align-top">{cell}</td>)}</tr>) : <tr><td colSpan={columns.length} className="p-8 text-center text-muted-foreground">{empty}</td></tr>}</tbody></table></div></section>;
}

export async function exportRowsLocally(title: string, columns: string[], rows: Array<Array<string | number | null>>, format: ReportFormat) {
  const data = [[title], columns, ...rows.map((row) => row.map((value) => value ?? ""))];
  const filename = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  if (format === "csv") { const csv = data.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n"); const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = `${filename}.csv`; link.click(); URL.revokeObjectURL(url); return; }
  if (format === "xlsx") { const html = `<table>${data.map((row) => `<tr>${row.map((cell) => `<td>${String(cell ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}</td>`).join("")}</tr>`).join("")}</table>`; const url = URL.createObjectURL(new Blob([html], { type: "application/vnd.ms-excel;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = `${filename}.xls`; link.click(); URL.revokeObjectURL(url); return; }
  window.print();
}
