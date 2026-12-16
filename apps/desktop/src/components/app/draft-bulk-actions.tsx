import * as React from "react";
import { Button } from "@lekhaly/ui";

type DraftRow = { id: string; status?: string; voucherNumber?: string | null; invoiceNo?: string | null; orderNo?: string | null };

export default function DraftBulkActions({ rows, onDelete, label = "Delete Drafts" }: { rows: DraftRow[]; onDelete: (ids: string[]) => Promise<void>; label?: string }) {
  const [open, setOpen] = React.useState(false);
  const [selected, setSelected] = React.useState<string[]>([]);
  const drafts = rows.filter((row) => row.status === "draft");
  const submit = async () => { if (!selected.length || !window.confirm(`Delete ${selected.length} selected draft(s)?`)) return; await onDelete(selected); setSelected([]); setOpen(false); };
  return <>
    <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 text-sm">
      <div>
        <p className="font-medium text-foreground">Draft actions</p>
        <p className="text-xs text-muted-foreground">{drafts.length} draft{drafts.length === 1 ? "" : "s"} on this page</p>
      </div>
      <Button type="button" variant="outline" className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900 dark:hover:bg-red-950" onClick={() => setOpen(true)}>{label}</Button>
    </div>
    {open && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg rounded-2xl border bg-card p-5 shadow-xl">
        <h2 className="font-semibold">Select drafts to delete</h2>
        <div className="mt-4 max-h-80 space-y-2 overflow-auto">{drafts.length ? drafts.map((row) => <label key={row.id} className="flex items-center gap-3 rounded-lg border p-3"><input type="checkbox" checked={selected.includes(row.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, row.id] : current.filter((id) => id !== row.id))} /><span>{row.voucherNumber || row.invoiceNo || row.orderNo || row.id}</span></label>) : <p className="text-sm text-muted-foreground">No drafts on this page.</p>}</div>
        <div className="mt-5 flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="button" variant="outline" disabled={!selected.length} className="text-red-600" onClick={() => void submit()}>Delete Selected Drafts</Button></div>
      </div>
    </div>}
  </>;
}
