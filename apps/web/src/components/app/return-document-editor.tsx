"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Input } from "@lekhaly/ui";
import DualDateInput from "@/components/app/dual-date-input";
import PageHeader from "@/components/app/page-header";
import { MoneyText } from "@/components/app/money";
import { useNextVoucherNumber } from "@/hooks/use-next-voucher-number";
import { toBs } from "@/lib/dates/bs";
import { createInvoiceDraft, getInvoice, listInvoices, postInvoice, updateInvoiceDraft } from "@/lib/api/invoices";
import { createVoucherDraft, getVoucher, listVouchers, postVoucher, updateVoucherDraft } from "@/lib/api/vouchers";
import { listWarehouses, type Warehouse } from "@/lib/api/warehouses";
import { getInventorySettings, type InventorySettings } from "@/lib/api/inventory";

type DateValue = { ad: string; bs: string };
type StockMode = "physical" | "financial_only" | "no_restock";
type SourceLine = {
  id: string;
  itemId: string;
  item?: { name: string; unit?: string; hsCode?: string; type: string; trackInventory: boolean; isSerialized: boolean };
  accountId?: string;
  description?: string;
  qty: string;
  returnedQty?: string;
  returnableQty?: string;
  rate?: string;
  amount?: string;
  debit?: string;
  taxAmount?: string;
  warehouseId?: string;
  binId?: string;
  batchNo?: string;
  lotNo?: string;
  expiryDate?: string;
  serialNumbers?: string[];
};
type DraftLine = SourceLine & { originalLineId?: string };
type SourceDocument = {
  id: string;
  partyId: string;
  party?: { name: string; address?: string; panNumber?: string; vatNumber?: string };
  invoiceNo?: string;
  voucherNumber?: string;
  vendorInvoiceNo?: string;
  date?: string;
  voucherDate?: string;
  vendorInvoiceDate?: string;
  receivableAccountId?: string;
  items?: SourceLine[];
  lines?: SourceLine[];
};
type Selection = { qty: string; warehouseId?: string; binId?: string; serials: string[] };

const emptyDate = { ad: "", bs: "" };
const selectClass = "mt-1 block min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm";
const fieldClass = "grid gap-1 text-sm font-medium";

function dateValue(raw?: string, bs?: string): DateValue {
  const ad = raw?.slice(0, 10) || "";
  return { ad, bs: bs || (ad ? toBs(ad) : "") };
}

function sourceNumber(source: SourceDocument) {
  return source.vendorInvoiceNo || source.invoiceNo || source.voucherNumber || source.id;
}

function lineName(line: SourceLine) {
  return line.description || line.item?.name || "Item";
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "The transaction could not be loaded or saved.";
}

export default function ReturnDocumentEditor({
  kind, editId, navigate, detailPath
}: {
  kind: "sales" | "purchase";
  editId?: string | null;
  navigate: (path: string) => void;
  detailPath: (id: string) => string;
}) {
  const sales = kind === "sales";
  const title = sales ? "Sales return" : "Purchase return";
  const { preview } = useNextVoucherNumber(sales ? "salesReturn" : "purchaseReturn", Boolean(editId));
  const [draftId, setDraftId] = useState(editId ?? "");
  const [date, setDate] = useState(() => dateValue(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" })));
  const [creditDate, setCreditDate] = useState(emptyDate);
  const [creditNo, setCreditNo] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [mode, setMode] = useState<StockMode>("financial_only");
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<SourceDocument[]>([]);
  const [source, setSource] = useState<SourceDocument | null>(null);
  const [selection, setSelection] = useState<Record<string, Selection>>({});
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [inventory, setInventory] = useState<InventorySettings | null>(null);
  const [error, setError] = useState("");
  const [sourceError, setSourceError] = useState("");
  const [loading, setLoading] = useState(Boolean(editId));
  const [loadingSource, setLoadingSource] = useState(false);
  const [saving, setSaving] = useState(false);
  const loadSequence = useRef(0);
  const submission = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      const request = sales
        ? listInvoices({ type: "sales", status: "posted", q: query.trim(), take: 100 })
        : listVouchers({ type: "purchase", status: "posted", q: query.trim(), take: 100 });
      request.then((data) => {
        if (!active) return;
        setOptions(Array.isArray(data) ? data : data.items ?? []);
        setSourceError("");
      }).catch((err: unknown) => { if (active) setSourceError(message(err)); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [sales, query]);

  useEffect(() => {
    let active = true;
    Promise.all([getInventorySettings(), listWarehouses({ isActive: true })]).then(([settings, locations]) => {
      if (active) {
        setInventory(settings);
        setWarehouses(locations);
      }
    }).catch(() => { /* Financial adjustments can proceed without stock settings. */ });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!editId) return;
    let active = true;
    const get = sales ? getInvoice : getVoucher;
    void (async () => {
      try {
        const record = await get(editId);
        if (!active) return;
        if (record.status !== "draft" || (sales ? record.type !== "sales_return" : record.voucherType !== "purchase_return")) {
          throw new Error("Only return drafts can be edited here.");
        }
        setDate(dateValue(record.date ?? record.voucherDate, record.dateBs ?? record.voucherDateBs));
        setCreditNo(record.supplierCreditNoteNo ?? "");
        setCreditDate(dateValue(record.supplierCreditNoteDate));
        setReason(record.returnReason ?? "");
        setNotes(record.additionalNote ?? "");
        setMode(record.returnStockMode ?? "financial_only");
        const originalId = sales ? record.originalInvoiceId : record.originalPurchaseId;
        if (originalId) {
          const original = await get(originalId);
          if (!active) return;
          setSource(original);
          const draftLines: DraftLine[] = sales ? record.items : record.lines;
          setSelection(Object.fromEntries(draftLines.flatMap((line) => line.originalLineId && line.itemId
            ? [[line.originalLineId, { qty: String(line.qty), warehouseId: line.warehouseId, binId: line.binId, serials: line.serialNumbers ?? [] }]]
            : [])));
        }
      } catch (err) {
        if (active) setError(message(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [editId, sales]);

  async function chooseSource(id: string) {
    const sequence = ++loadSequence.current;
    setSource(null);
    setSelection({});
    setError("");
    setLoadingSource(Boolean(id));
    if (!id) return;
    try {
      const document = await (sales ? getInvoice(id) : getVoucher(id));
      if (sequence === loadSequence.current) setSource(document);
    } catch (err) {
      if (sequence === loadSequence.current) setError(message(err));
    } finally {
      if (sequence === loadSequence.current) setLoadingSource(false);
    }
  }

  const lines = (sales ? source?.items : source?.lines)?.filter((line) => line.itemId && Number(line.qty) > 0) ?? [];
  const physical = mode === "physical";
  const needsCreditNote = !sales && lines.some((line) => Number(selection[line.id]?.qty) > 0 && Number(line.taxAmount) > 0);
  const sourceOptions = source && !options.some((option) => option.id === source.id) ? [source, ...options] : options;
  const estimate = lines.reduce((totals, line) => {
    const qty = Number(selection[line.id]?.qty || 0);
    const rate = line.rate == null ? Number(line.debit || 0) / Number(line.qty) : Number(line.rate);
    return { net: totals.net + qty * rate, tax: totals.tax + qty * Number(line.taxAmount || 0) / Number(line.qty) };
  }, { net: 0, tax: 0 });

  function changeLine(line: SourceLine, change: Partial<Selection>) {
    setSelection((previous) => ({
      ...previous,
      [line.id]: {
        ...(previous[line.id] ?? {
          qty: "",
          warehouseId: line.warehouseId || inventory?.defaultWarehouseId || (warehouses.length === 1 ? warehouses[0].id : ""),
          binId: line.binId,
          serials: []
        }),
        ...change
      }
    }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loading || loadingSource) return;
    setError("");
    setSaving(true);
    const post = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "post";
    try {
      if (!source) throw new Error("Select a posted original invoice.");
      if (!reason.trim() || /^other[\s.:,-]*$/i.test(reason.trim())) throw new Error("Explain the reason for the return.");
      if (physical && !inventory?.inventoryTrackingEnabled) throw new Error("Stock movements require inventory tracking.");
      const selected = lines.flatMap((line) => {
        const choice = selection[line.id];
        const qty = Number(choice?.qty || 0);
        if (!qty) return [];
        if (!Number.isFinite(qty) || qty <= 0 || qty > Number(line.returnableQty ?? line.qty)) {
          throw new Error(`Enter a valid return quantity for ${lineName(line)}.`);
        }
        const tracked = physical && line.item?.type !== "services" && line.item?.trackInventory;
        if (tracked && inventory?.requireWarehouseOnMovements && !choice.warehouseId) throw new Error(`Select a warehouse for ${lineName(line)}.`);
        if (tracked && line.item?.isSerialized && choice.serials.length !== qty) throw new Error(`Select ${qty} serial numbers for ${lineName(line)}.`);
        return [{
          originalLineId: line.id,
          itemId: line.itemId,
          qty,
          rate: Number(line.rate ?? Number(line.debit || 0) / Number(line.qty)),
          accountId: line.accountId,
          warehouseId: tracked ? choice.warehouseId || undefined : undefined,
          binId: tracked ? choice.binId || undefined : undefined,
          serialNumbers: tracked ? choice.serials : undefined
        }];
      });
      if (!selected.length) throw new Error("Enter a quantity on at least one original invoice line.");
      const common = { partyId: source.partyId, returnReason: reason, additionalNote: notes };
      let saved: { id: string };
      if (sales) {
        if (!source.receivableAccountId) throw new Error("The original invoice has no receivable account.");
        const payload = {
          ...common,
          type: "sales_return" as const,
          originalInvoiceId: source.id,
          returnStockMode: mode,
          date: date.ad || undefined,
          dateBs: date.bs || undefined,
          receivableAccountId: source.receivableAccountId,
          items: selected
        };
        saved = draftId ? await updateInvoiceDraft(draftId, payload) : await createInvoiceDraft(payload, requestKey(payload));
      } else {
        const payload = {
          ...common,
          voucherType: "purchase_return" as const,
          originalPurchaseId: source.id,
          returnStockMode: physical ? "physical" as const : "financial_only" as const,
          supplierCreditNoteNo: creditNo.trim() || undefined,
          supplierCreditNoteDate: creditDate.ad || undefined,
          voucherDate: date.ad || undefined,
          voucherDateBs: date.bs || undefined,
          lines: selected
        };
        saved = draftId ? await updateVoucherDraft(draftId, payload) : await createVoucherDraft(payload, requestKey(payload));
      }
      setDraftId(saved.id);
      if (post) await (sales ? postInvoice(saved.id) : postVoucher(saved.id, saved.id));
      navigate(detailPath(saved.id));
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  }

  function requestKey(payload: unknown) {
    const body = JSON.stringify(payload);
    if (submission.current?.body !== body) submission.current = { body, key: crypto.randomUUID() };
    return submission.current.key;
  }

  return (
    <div className="space-y-6">
      <PageHeader title={draftId ? `Edit ${title.toLowerCase()} draft` : title} showBack onBack={() => navigate(`/${kind}-return`)} />
      <form onSubmit={save} className="space-y-5">
        {error && <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <fieldset disabled={loading || saving} className="grid gap-4 rounded-xl border bg-card p-5 md:grid-cols-3">
          <div>
            <p className="text-sm font-medium">Return number</p>
            <p className="mt-2 text-sm text-muted-foreground">{draftId ? "Assigned when posted" : `${preview} (preview)`}</p>
          </div>
          <DualDateInput label="Return date" value={date} onChange={setDate} required />
          <label className={fieldClass}>
            Stock treatment
            <select className={selectClass} value={mode} onChange={(event) => setMode(event.target.value as StockMode)}>
              <option value="financial_only">Financial adjustment only</option>
              <option value="physical" disabled={!inventory?.inventoryTrackingEnabled}>{sales ? "Return to saleable stock" : "Send goods back to supplier"}</option>
              {sales && <option value="no_restock">Goods received without restocking</option>}
            </select>
          </label>
          <label className={fieldClass}>
            Find original invoice
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Invoice number or reference" />
          </label>
          <label className={`${fieldClass} md:col-span-2`}>
            Original {sales ? "sales" : "purchase"} invoice
            <select className={selectClass} value={source?.id || ""} onChange={(event) => void chooseSource(event.target.value)}>
              <option value="">{loadingSource ? "Loading invoice…" : "Select a posted invoice"}</option>
              {sourceOptions.map((entry) => <option key={entry.id} value={entry.id}>{sourceNumber(entry)} {entry.party?.name}</option>)}
            </select>
          </label>
          {sourceError && <p role="status" className="text-sm text-red-700 md:col-span-3">{sourceError}</p>}
          {source && <div className="text-sm md:col-span-3">
            <strong>{source.party?.name}</strong>
            {source.party?.address && <span className="ml-3">{source.party.address}</span>}
            {source.party?.panNumber && <span className="ml-3">PAN {source.party.panNumber}</span>}
            {source.party?.vatNumber && <span className="ml-3">VAT {source.party.vatNumber}</span>}
            <span className="ml-3 text-muted-foreground">Invoice date {dateValue(source.vendorInvoiceDate || source.date || source.voucherDate).ad}</span>
          </div>}
          <label className={`${fieldClass} md:col-span-3`}>
            Return reason
            <Input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required />
          </label>
          {!sales && (needsCreditNote || Boolean(creditNo) || Boolean(creditDate.ad)) && <>
            <label className={fieldClass}>
              Supplier credit note number
              <Input value={creditNo} onChange={(event) => setCreditNo(event.target.value)} maxLength={100} required={needsCreditNote} />
            </label>
            <DualDateInput label="Supplier credit note date" value={creditDate} onChange={setCreditDate} required={needsCreditNote} />
          </>}
          <label className={`${fieldClass} md:col-span-3`}>
            Remarks
            <textarea className={selectClass} rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} />
          </label>
        </fieldset>
        {source && <fieldset disabled={saving || loadingSource} className="overflow-x-auto rounded-xl border bg-card p-5">
          <table className="w-full min-w-[680px] text-sm">
            <thead><tr className="border-b text-left text-muted-foreground">
              <th className="p-2">Original line</th><th className="p-2">Original quantity</th>
              <th className="p-2">Returned</th><th className="p-2">Available</th><th className="p-2">Return quantity</th><th className="p-2">Unit price</th>
            </tr></thead>
            <tbody>{lines.map((line, index) => {
              const choice = selection[line.id];
              const available = Number(line.returnableQty ?? line.qty);
              const rate = Number(line.rate ?? Number(line.debit || 0) / Number(line.qty));
              const warehouse = warehouses.find((entry) => entry.id === choice?.warehouseId);
              const tracked = physical && line.item?.type !== "services" && line.item?.trackInventory && Number(choice?.qty) > 0;
              return <ReturnLine key={line.id} {...{ line, index, choice, available, rate, warehouse, tracked, warehouses, inventory }}
                onChange={(change) => changeLine(line, change)} />;
            })}</tbody>
          </table>
          {!lines.length && <p className="p-3 text-sm text-muted-foreground">This invoice has no item lines available for a return.</p>}
          <div className="mt-4 flex flex-wrap justify-end gap-x-6 gap-y-2 text-sm">
            <span>Estimated item value <MoneyText value={estimate.net} /></span>
            <span>Estimated VAT adjustment <MoneyText value={estimate.tax} /></span>
          </div>
          <p className="mt-2 text-right text-xs text-muted-foreground">The saved draft shows the final total with original discounts, charges, and rounding.</p>
        </fieldset>}
        <div className="flex justify-end gap-2">
          <Button type="submit" value="draft" variant="outline" disabled={saving || loading || loadingSource || !source}>Save draft</Button>
          <Button type="submit" value="post" disabled={saving || loading || loadingSource || !source}>{saving ? "Saving…" : "Post return"}</Button>
        </div>
      </form>
    </div>
  );
}

function ReturnLine({ line, index, choice, available, rate, warehouse, tracked, warehouses, inventory, onChange }: {
  line: SourceLine; index: number; choice?: Selection; available: number; rate: number; warehouse?: Warehouse;
  tracked?: boolean; warehouses: Warehouse[]; inventory: InventorySettings | null; onChange: (change: Partial<Selection>) => void;
}) {
  return <>
    <tr className="border-b">
      <td className="p-2">{index + 1}. {lineName(line)}<span className="block text-xs text-muted-foreground">{[line.item?.unit, line.item?.hsCode].filter(Boolean).join(" · ")}</span></td>
      <td className="p-2">{Number(line.qty)}</td><td className="p-2">{Number(line.returnedQty || 0)}</td><td className="p-2">{available}</td>
      <td className="p-2"><Input className="w-28" type="number" min="0" max={available} step={trackingStep(line, tracked)} disabled={!available}
        value={choice?.qty ?? ""} aria-label={`Return quantity for line ${index + 1}`} onChange={(event) => onChange({ qty: event.target.value })} /></td>
      <td className="p-2"><MoneyText value={rate} /></td>
    </tr>
    {tracked && <tr className="border-b"><td colSpan={6} className="p-2">
      <div className="grid gap-3 md:grid-cols-3">
        {inventory?.warehousesEnabled && <label className={fieldClass}>
          Warehouse
          <select className={selectClass} value={choice?.warehouseId ?? ""} onChange={(event) => onChange({ warehouseId: event.target.value, binId: "" })}>
            <option value="">Select warehouse</option>
            {warehouses.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>}
        {inventory?.binsEnabled && warehouse && <label className={fieldClass}>
          Bin
          <select className={selectClass} value={choice?.binId ?? ""} onChange={(event) => onChange({ binId: event.target.value })}>
            <option value="">Select bin</option>
            {warehouse.bins.filter((bin) => bin.isActive).map((bin) => <option key={bin.id} value={bin.id}>{bin.name}</option>)}
          </select>
        </label>}
        {line.item?.isSerialized && !!line.serialNumbers?.length && <fieldset className="text-sm">
          <legend className="font-medium">Original serial numbers</legend>
          {line.serialNumbers.map((serial) => <label key={serial} className="mr-3 inline-flex items-center gap-1">
            <input type="checkbox" checked={choice?.serials.includes(serial) ?? false} onChange={(event) => onChange({
              serials: event.target.checked ? [...(choice?.serials ?? []), serial] : choice?.serials.filter((value) => value !== serial) ?? []
            })} />
            {serial}
          </label>)}
        </fieldset>}
      </div>
      {(line.batchNo || line.lotNo || line.expiryDate) && <p className="mt-2 text-xs text-muted-foreground">
        {[line.batchNo && `Batch ${line.batchNo}`, line.lotNo && `Lot ${line.lotNo}`, line.expiryDate && `Expiry ${line.expiryDate.slice(0, 10)}`].filter(Boolean).join(" · ")}
      </p>}
    </td></tr>}
  </>;
}

function trackingStep(line: SourceLine, tracked?: boolean) {
  return tracked && line.item?.isSerialized ? 1 : 0.01;
}
