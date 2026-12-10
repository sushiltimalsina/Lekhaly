"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Button, Input } from "@lekhaly/ui";
import DualDateInput from "@/components/app/dual-date-input";
import { MoneyText } from "@/components/app/money";
import SearchableSelect from "@/components/app/searchable-select";
import { useNextVoucherNumber } from "@/hooks/use-next-voucher-number";
import { toBs } from "@/lib/dates/bs";
import { createInvoiceDraft, getInvoice, listInvoices, postInvoice, updateInvoiceDraft } from "@/lib/api/invoices";
import { createVoucherDraft, getVoucher, listVouchers, postVoucher, updateVoucherDraft } from "@/lib/api/vouchers";
import { isOfflineQueuedResponse } from "@/lib/api/client";
import { listWarehouses, type Warehouse } from "@/lib/api/warehouses";
import { getInventorySettings, type InventorySettings } from "@/lib/api/inventory";
import { listParties, type PartyRecord } from "@/lib/api/parties";
import AddCustomerDialog from "@/components/app/add-customer-dialog";
import { ArrowLeft, FileText, PackageCheck, PackageMinus, PackageX, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useDateFormat } from "@/lib/date-format";
import { requestUnsavedNavigation, useRegisterUnsavedChangesDraft } from "@/lib/unsaved-changes";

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
  returnedAmount?: string;
  returnableAmount?: string;
  credit?: string;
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
  party?: { id?: string; name: string; address?: string; panNumber?: string; vatNumber?: string; receivableAccountId?: string | null };
  invoiceNo?: string;
  voucherNumber?: string;
  vendorInvoiceNo?: string;
  date?: string;
  voucherDate?: string;
  vendorInvoiceDate?: string;
  referenceNo?: string;
  memo?: string;
  remarks?: string;
  receivableAccountId?: string;
  items?: SourceLine[];
  lines?: SourceLine[];
  total?: number | string;
  sundries?: Array<{ id?: string; billSundryId?: string; name: string; type: "add" | "less"; rate?: number | string | null; amount: number | string }>;
};
type Selection = { qty: string; adjustmentAmount?: string; warehouseId?: string; binId?: string; serials: string[] };

const emptyDate = { ad: "", bs: "" };
const selectClass = "h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900";
const fieldClass = "space-y-1 text-sm";

function dateValue(raw?: string, bs?: string): DateValue {
  const ad = raw?.slice(0, 10) || "";
  return { ad, bs: bs || (ad ? toBs(ad) : "") };
}

function sourceNumber(source: SourceDocument) {
  return source.vendorInvoiceNo || source.invoiceNo || source.voucherNumber || source.id;
}

function displaySourceDate(source: SourceDocument, format: "ad" | "bs") {
  return format === "ad" ? dateValue(source.vendorInvoiceDate || source.date || source.voucherDate).ad : dateValue(source.vendorInvoiceDate || source.date || source.voucherDate).bs;
}

function lineName(line: SourceLine) {
  return line.description || line.item?.name || "Item";
}

function sourceSundries(source: SourceDocument) {
  return (source.sundries ?? []).map((row) => ({
    name: row.name,
    type: row.type,
    rate: String(row.rate ?? ""),
    amount: String(row.amount ?? ""),
  }));
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "The transaction could not be loaded or saved.";
}

function ReturnBackButton({ sales, onBack }: { sales: boolean; onBack: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const hoverTheme = sales
    ? "hover:border-rose-500 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
    : "hover:border-sky-500 hover:bg-sky-50 hover:text-sky-700 dark:hover:bg-sky-950/40";
  const dropdownTheme = sales
    ? "hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
    : "hover:bg-sky-50 hover:text-sky-700 dark:hover:bg-sky-950/40 dark:hover:text-sky-300";

  return (
    <div
      ref={ref}
      className="relative inline-flex"
      onMouseEnter={() => { if (!sales) setOpen(true); }}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        data-unsaved-ignore
        aria-haspopup={sales ? undefined : "menu"}
        aria-expanded={sales ? undefined : open}
        onClick={onBack}
        className={`inline-flex h-9 items-center gap-2 rounded-full border border-slate-200 bg-white pl-3.5 pr-4 text-xs font-bold text-slate-800 shadow-sm transition-all dark:border-zinc-700 dark:bg-zinc-900 dark:text-slate-200 ${hoverTheme}`}
      >
        <ArrowLeft className="h-3.5 w-3.5" />Back
      </button>
      {!sales && (
        <div
          className={`absolute left-0 top-full z-50 min-w-[260px] pt-1.5 transition-all duration-150 ease-out ${open ? "pointer-events-auto translate-y-0 opacity-100" : "pointer-events-none -translate-y-1 opacity-0"}`}
        >
          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-1 shadow-2xl shadow-slate-900/10 dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              data-unsaved-ignore
              role="menuitem"
              onClick={() => { setOpen(false); onBack(); }}
              className={`flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-left text-xs font-bold text-slate-700 transition-colors dark:text-slate-200 ${dropdownTheme}`}
            >
              <FileText className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
              <span>Back to Purchase Returns</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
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
  const { dateFormat } = useDateFormat();
  const title = sales ? "Sales return" : "Purchase return";
  const { preview } = useNextVoucherNumber(sales ? "salesReturn" : "purchaseReturn", Boolean(editId));
  const [draftId, setDraftId] = useState(editId ?? "");
  const [date, setDate] = useState(() => dateValue(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" })));
  const [creditDate, setCreditDate] = useState(emptyDate);
  const [creditNo, setCreditNo] = useState("");
  const [reason, setReason] = useState("");
  const [memo, setMemo] = useState("");
  const [notes, setNotes] = useState("");
  const [mode, setMode] = useState<StockMode>("physical");
  const [returnNumber, setReturnNumber] = useState("");
  const [partyId, setPartyId] = useState("");
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [options, setOptions] = useState<SourceDocument[]>([]);
  const [partyMaster, setPartyMaster] = useState<PartyRecord[]>([]);
  const [source, setSource] = useState<SourceDocument | null>(null);
  const [selection, setSelection] = useState<Record<string, Selection>>({});
  const [sundries, setSundries] = useState<Array<{ name: string; type: "add" | "less"; rate: string; amount: string }>>([]);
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
    const request = sales
      ? listInvoices({ type: "sales", status: "posted", take: 100 })
      : listVouchers({ type: "purchase", status: "posted", take: 100 });
    request.then((data) => {
        if (!active) return;
        setOptions(Array.isArray(data) ? data : data.items ?? []);
        setSourceError("");
      }).catch((err: unknown) => { if (active) setSourceError(message(err)); });
    return () => { active = false; };
  }, [sales]);

  useEffect(() => {
    let active = true;
    void listParties({ type: sales ? "customer" : "supplier", take: 500 }).then((result) => {
      if (active) setPartyMaster(Array.isArray(result) ? result : []);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [sales]);

  useEffect(() => {
    let active = true;
    Promise.all([getInventorySettings(), listWarehouses({ isActive: true })]).then(([settings, locations]) => {
      if (active) {
        setInventory(settings);
        setWarehouses(locations);
      }
    }).catch((err: unknown) => { if (active) setError(message(err)); });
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
        setReturnNumber(record.invoiceNo || record.voucherNumber || record.returnNo || "");
        setCreditNo(record.supplierCreditNoteNo ?? "");
        setCreditDate(dateValue(record.supplierCreditNoteDate));
        setReason(record.returnReason ?? "");
        setMemo(record.memo ?? "");
        setNotes(record.additionalNote ?? "");
        const editMode = record.returnStockMode ?? "physical";
        setMode(editMode);
        const originalId = sales ? record.originalInvoiceId : record.originalPurchaseId;
        if (originalId) {
          const original = await get(originalId);
          if (!active) return;
          setSource(original);
          setPartyId(original.partyId || original.party?.id || "");
          setSundries(sourceSundries(original));
          const draftLines: DraftLine[] = sales ? record.items : record.lines;
          setSelection(Object.fromEntries(draftLines.flatMap((line) => line.originalLineId && line.itemId
            ? [[line.originalLineId, { qty: String(line.qty), adjustmentAmount: editMode === "financial_only" ? String(line.amount ?? line.credit ?? "") : "", warehouseId: line.warehouseId, binId: line.binId, serials: line.serialNumbers ?? [] }]]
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
    setSundries([]);
    if (sales) setMemo("");
    setError("");
    setLoadingSource(Boolean(id));
    if (!id) return;
    try {
      const document = await (sales ? getInvoice(id) : getVoucher(id));
      if (sequence === loadSequence.current) {
        setSource(document);
        setPartyId(document.partyId || document.party?.id || "");
        if (sales) setMemo(document.memo?.trim() || document.remarks?.trim() || "");
        setSundries(sourceSundries(document));
      }
    } catch (err) {
      if (sequence === loadSequence.current) setError(message(err));
    } finally {
      if (sequence === loadSequence.current) setLoadingSource(false);
    }
  }

  const lines = (sales ? source?.items : source?.lines)?.filter((line) => line.itemId && Number(line.qty) > 0) ?? [];
  const physical = mode === "physical";
  const needsCreditNote = !sales && lines.some((line) => Number(selection[line.id]?.qty) > 0 && Number(line.taxAmount) > 0);
  const sourceOptions = useMemo(() => source && !options.some((option) => option.id === source.id) ? [source, ...options] : options, [options, source]);
  const partyOptions = useMemo(() => {
    const byId = new Map<string, PartyRecord>();
    for (const document of sourceOptions) {
      const id = document.partyId || document.party?.id;
      if (id && document.party?.name) {
        byId.set(id, {
          id,
          name: document.party.name,
          address: document.party.address,
          panNumber: document.party.panNumber,
          vatNumber: document.party.vatNumber,
          type: sales ? "customer" : "supplier",
        });
      }
    }
    for (const party of partyMaster) byId.set(party.id, party);
    return Array.from(byId.values());
  }, [sales, sourceOptions, partyMaster]);
  const eligibleSourceOptions = useMemo(() => sourceOptions.filter((document) => {
    const documentPartyId = document.partyId || document.party?.id;
    return !partyId || documentPartyId === partyId;
  }), [partyId, sourceOptions]);
  const estimate = lines.reduce((totals, line) => {
    const qty = mode === "financial_only" ? 0 : Number(selection[line.id]?.qty || 0);
    const adjustment = mode === "financial_only" ? Number(selection[line.id]?.adjustmentAmount || 0) : 0;
    const rate = line.rate == null ? Number(line.debit || 0) / Number(line.qty) : Number(line.rate);
    return { net: totals.net + (mode === "financial_only" ? adjustment : qty * rate), tax: totals.tax + (mode === "financial_only" ? adjustment * Number(line.taxAmount || 0) / Math.max(Number(line.amount || 0), 1) : qty * Number(line.taxAmount || 0) / Number(line.qty)) };
  }, { net: 0, tax: 0 });

  function changeLine(line: SourceLine, change: Partial<Selection>) {
    setSelection((previous) => ({
      ...previous,
      [line.id]: {
        ...(previous[line.id] ?? {
          qty: "",
          adjustmentAmount: "",
          warehouseId: line.warehouseId || inventory?.defaultWarehouseId || (warehouses.length === 1 ? warehouses[0].id : ""),
          binId: line.binId,
          serials: []
        }),
        ...change
      }
    }));
  }

  async function persistDraft(post = false): Promise<string | null> {
    if (saving || loading || loadingSource) return null;
    setError("");
    setSaving(true);
    try {
      if (post && !source) throw new Error("Select a posted original invoice.");
      const originalPartyId = source?.partyId || source?.party?.id;
      if (post && !originalPartyId) throw new Error("The original invoice has no customer or supplier.");
      if (post && (!reason.trim() || /^other[\s.:,-]*$/i.test(reason.trim()))) throw new Error("Explain the reason for the return.");
      if (post && physical && !inventory?.inventoryTrackingEnabled) throw new Error("Stock movements require inventory tracking.");
      if (post && mode === "no_restock") throw new Error("Non-Saleable Return posting is unavailable until non-saleable inventory disposition is supported.");
      if (!post && source && lines.some((line) => {
        const choice = selection[line.id];
        if (!choice || (!choice.qty.trim() && !choice.adjustmentAmount?.trim())) return false;
        if (mode === "financial_only") {
          const amount = Number(choice.adjustmentAmount);
          return !Number.isFinite(amount) || amount <= 0 ||
            amount > Number(line.returnableAmount ?? line.amount ?? line.debit ?? 0);
        }
        const qty = Number(choice.qty);
        return !Number.isFinite(qty) || qty <= 0 || qty > Number(line.returnableQty ?? line.qty);
      })) {
        throw new Error("Correct the partially entered return quantity or amount before saving; the current API requires valid return lines.");
      }
      const selected = source ? lines.flatMap((line) => {
        const choice = selection[line.id];
        const adjustmentAmount = Number(choice?.adjustmentAmount || 0);
        const qty = Number(choice?.qty || 0);
        if (mode === "financial_only" && !adjustmentAmount) return [];
        if (mode !== "financial_only" && !qty) return [];
        if (!post && mode === "financial_only" && (!Number.isFinite(adjustmentAmount) || adjustmentAmount <= 0 ||
          adjustmentAmount > Number(line.returnableAmount ?? line.amount ?? line.debit ?? 0))) return [];
        if (!post && mode !== "financial_only" && (!Number.isFinite(qty) || qty <= 0 ||
          qty > Number(line.returnableQty ?? line.qty))) return [];
        if (!sales && mode === "financial_only" && line.item?.type !== "services") {
          throw new Error(`Purchase value adjustments are currently supported for service lines only. Inventory valuation treatment for ${lineName(line)} requires an approved accounting policy.`);
        }
        if (post && mode === "financial_only" && adjustmentAmount > Number(line.returnableAmount ?? line.amount ?? line.debit ?? 0)) throw new Error(`Adjustment amount cannot exceed the remaining eligible value for ${lineName(line)}.`);
        if (post && mode !== "financial_only" && (!Number.isFinite(qty) || qty <= 0 || qty > Number(line.returnableQty ?? line.qty))) {
          throw new Error(`Enter a valid return quantity for ${lineName(line)}.`);
        }
        const tracked = physical && line.item?.type !== "services" && line.item?.trackInventory;
        if (post && tracked && inventory?.requireWarehouseOnMovements && !choice.warehouseId) throw new Error(`Select a warehouse for ${lineName(line)}.`);
        if (post && tracked && line.item?.isSerialized && choice.serials.length !== qty) throw new Error(`Select ${qty} serial numbers for ${lineName(line)}.`);
        return [{
          originalLineId: line.id,
          itemId: line.itemId,
          qty,
          adjustmentAmount: mode === "financial_only" ? adjustmentAmount : undefined,
          rate: Number(line.rate ?? Number(line.debit || 0) / Number(line.qty)),
          accountId: line.accountId,
          warehouseId: tracked ? choice.warehouseId || undefined : undefined,
          binId: tracked ? choice.binId || undefined : undefined,
          serialNumbers: tracked ? choice.serials : undefined
        }];
      }) : [];
      if (post && !selected.length) throw new Error("Enter a quantity on at least one original invoice line.");
      const common = {
        ...(originalPartyId ? { partyId: originalPartyId } : {}),
        ...(reason.trim() ? { returnReason: reason.trim() } : {}),
        memo: memo.trim() || undefined,
        additionalNote: notes
      };
      let saved: any;
      if (sales) {
        const receivableAccountId = source?.receivableAccountId || source?.party?.receivableAccountId || (originalPartyId ? partyOptions.find((party) => party.id === originalPartyId)?.receivableAccountId : undefined);
        if (post && !receivableAccountId) throw new Error("Customer is not linked to an Accounts Receivable account.");
        const payload = {
          ...common,
          type: "sales_return" as const,
          ...(source ? { originalInvoiceId: source.id } : {}),
          returnStockMode: mode,
          date: date.ad || undefined,
          dateBs: date.bs || undefined,
          ...(receivableAccountId ? { receivableAccountId } : {}),
          items: selected
        };
        saved = draftId ? await updateInvoiceDraft(draftId, payload as any) : await createInvoiceDraft(payload as any, requestKey(payload));
      } else {
        const payload = {
          ...common,
          voucherType: "purchase_return" as const,
          ...(source ? { originalPurchaseId: source.id } : {}),
          returnStockMode: physical ? "physical" as const : "financial_only" as const,
          supplierCreditNoteNo: creditNo.trim() || undefined,
          supplierCreditNoteDate: creditDate.ad || undefined,
          voucherDate: date.ad || undefined,
          voucherDateBs: date.bs || undefined,
          ...(draftId && !selected.length && !post ? {} : { lines: selected })
        };
        saved = draftId ? await updateVoucherDraft(draftId, payload as any) : await createVoucherDraft(payload as any, requestKey(payload));
      }
      if (isOfflineQueuedResponse(saved)) throw new Error(saved.message);
      if (!saved?.id) throw new Error("The return draft could not be saved.");
      setDraftId(saved.id);
      if (post) await (sales ? postInvoice(saved.id) : postVoucher(saved.id, saved.id));
      return saved.id;
    } catch (err) {
      setError(message(err));
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const post = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "post";
    const savedId = await persistDraft(post);
    if (savedId) navigate(detailPath(savedId));
  }

  useRegisterUnsavedChangesDraft(async () => Boolean(await persistDraft(false)));

  function requestKey(payload: unknown) {
    const body = JSON.stringify(payload);
    if (submission.current?.body !== body) submission.current = { body, key: crypto.randomUUID() };
    return submission.current.key;
  }

  return (
    <>
    <form onSubmit={save} className="space-y-6">
      <div className={`rounded-[28px] border bg-white p-6 shadow-sm dark:bg-slate-950 ${sales ? "dark:border-zinc-800" : "dark:border-slate-800"}`}>
        <div className="mb-14">
          <ReturnBackButton sales={sales} onBack={() => requestUnsavedNavigation(() => navigate(`/${kind}-return`))} />
        </div>

        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className={`flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-xl ${sales ? "bg-rose-600 shadow-rose-500/20" : "bg-sky-600 shadow-sky-600/20"}`}>
              {sales ? <RotateCcw className="h-6 w-6" /> : <PackageMinus className="h-6 w-6" />}
            </div>
            <div>
              <h1 className="text-2xl font-bold italic tracking-tight text-slate-900 dark:text-slate-100">
                {draftId ? `Edit ${title} draft` : `Create New ${sales ? "Sales" : "Purchase"} Return`}
              </h1>
              <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                {sales ? "Create a customer credit note from a posted sales invoice." : "Create a supplier debit note from a posted purchase invoice."}
              </p>
            </div>
          </div>
        </div>

        <div className="mb-4 grid gap-3">
          {error && <div role="alert" className={`rounded-xl border px-3 py-2 text-sm whitespace-pre-line ${sales ? "border-rose-600/30 bg-rose-600/10 text-rose-700" : "border-sky-600/30 bg-sky-600/10 text-sky-700"}`}>{error}</div>}
          {sourceError && <div role="status" className="rounded-xl border border-red-600/30 bg-red-600/10 px-3 py-2 text-sm text-red-700">{sourceError}</div>}
          {loading && <div role="status" className="text-sm text-muted-foreground">Loading return draft…</div>}
        </div>

        <section className="relative mb-6">
          <div className="absolute right-0 top-0 hidden w-[260px] flex-col gap-3 lg:flex">
            <DualDateInput label="Return Date" value={date} accentColor={sales ? "bg-rose-600" : "bg-sky-600"} onChange={setDate} required disabled />
          </div>
          <div className="grid gap-6 lg:grid-cols-12 lg:pr-[300px]">
            <div className="space-y-3 lg:col-span-4">
              <label className="space-y-1 text-sm">
                <span className="text-xs text-muted-foreground">{sales ? "Sales Return No." : "Return No."}</span>
                <Input value={returnNumber || preview} readOnly disabled
                  className="h-11 rounded-2xl bg-slate-50/60 dark:bg-slate-900/60" />
              </label>
            </div>
            <div className="flex items-start lg:col-span-8 lg:justify-center">
              <div className="w-full max-w-[520px] space-y-4">
                <div className="space-y-1 text-sm">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Return Type</span>
                  <div className="mt-2 grid grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-900 sm:grid-cols-3">
                    {([
                      ["physical", PackageCheck, "Stock Return"],
                      ["financial_only", FileText, "Value Adjustment"],
                      ["no_restock", PackageX, "Non-Saleable Return"],
                    ] as const).map(([value, Icon, label]) => {
                      const selected = mode === value;
                      const unsupported = value === "no_restock" && !sales;
                      const disabled = loading || saving || unsupported || (value === "physical" && !inventory?.inventoryTrackingEnabled);
                      return <button key={value} type="button" onClick={() => setMode(value)} disabled={disabled}
                        className={`flex min-h-16 items-center justify-center gap-2 rounded-xl px-3 py-3 text-center text-sm font-semibold transition ${selected ? (sales ? "bg-rose-600 text-white shadow-md shadow-rose-600/20" : "bg-sky-600 text-white shadow-md shadow-sky-600/20") : "text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800"} ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
                        <Icon className={`h-5 w-5 shrink-0 ${selected ? "text-white" : sales ? "text-rose-500" : "text-sky-500"}`} /> <span>{label}</span>
                      </button>;
                    })}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">{mode === "physical" ? (sales ? "Return goods to saleable inventory." : "Return saleable goods to the supplier.") : mode === "financial_only" ? (sales ? "Adjust invoice value without stock movement." : "Adjust purchase value without stock movement.") : "Non-saleable inventory disposition requires additional backend support."}</p>
                  {mode === "no_restock" && <p className="text-[11px] text-amber-700 dark:text-amber-300">Drafts can be saved, but posting is disabled until non-saleable inventory custody and valuation are supported.</p>}
                </div>
                {!sales && (needsCreditNote || Boolean(creditNo) || Boolean(creditDate.ad)) && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-sm">
                      <span className="text-xs text-muted-foreground">Supplier Credit Note No.</span>
                      <Input value={creditNo} onChange={(event) => setCreditNo(event.target.value)} maxLength={100} required={needsCreditNote}
                        className="h-11 rounded-2xl bg-white dark:bg-slate-900" />
                    </label>
                    <DualDateInput label="Supplier Credit Note Date" value={creditDate} accentColor="bg-sky-600"
                      onChange={setCreditDate} required={needsCreditNote} disabled={loading || saving} />
                  </div>
                )}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
            <DualDateInput label="Return Date" value={date} accentColor={sales ? "bg-rose-600" : "bg-sky-600"} onChange={setDate} required disabled />
            </div>
          </div>
        </section>

        <section className="mb-6">
          <div className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{sales ? "Customer" : "Vendor"}</div>
          <div className="relative max-w-[980px]">
            <SearchableSelect<PartyRecord>
              placeholder={sales ? "Search customer…" : "Search vendor…"}
              valueId={partyId}
              fallbackLabel={source?.party?.name}
              onChange={(id) => {
                loadSequence.current += 1;
                setLoadingSource(false);
                setPartyId(id);
                setSource(null);
                setSelection({});
                setSundries([]);
                if (sales) setMemo("");
                setError("");
              }}
              options={partyOptions}
              getLabel={(party) => party.name}
              buttonClassName={`h-12 rounded-2xl bg-white dark:bg-slate-900 ${sales ? "pr-[160px]" : "pr-[140px]"}`}
              disabled={loading || saving || !partyOptions.length}
            />
            {sales && <Button type="button" disabled={loading || saving} onClick={() => setAddCustomerOpen(true)}
              className="absolute right-1.5 top-1/2 h-8 -translate-y-1/2 rounded-xl bg-rose-600 px-3 text-[10px] font-medium text-white transition-all hover:bg-rose-700 active:scale-95">
              <Plus className="mr-1 h-3 w-3" />Add Customer
            </Button>}
          </div>
        </section>

        <section className="mb-6">
          <div className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            Search Original {sales ? "Sales" : "Purchase"} Invoice of {source?.party?.name || partyOptions.find((party) => party.id === partyId)?.name || (sales ? "Customer" : "Vendor")}<span className="ml-1 text-rose-600">*</span>
          </div>
          <div className="relative max-w-[640px]">
            <SearchableSelect<SourceDocument>
              placeholder={partyId ? "Search original invoice…" : `Select ${sales ? "customer" : "vendor"} first`}
              valueId={source?.id || ""}
              onChange={(id) => void chooseSource(id)}
              options={eligibleSourceOptions}
              getLabel={(document) => `${sourceNumber(document)}${document.party?.name ? ` · ${document.party.name}` : ""}`}
              getDetail={(document) => `${displaySourceDate(document, dateFormat) || "—"} · Total ${Number(document.total || 0).toLocaleString()}`}
              buttonClassName={`h-12 rounded-2xl bg-white dark:bg-slate-900 ${source ? "pr-4" : "pr-[120px]"}`}
              disabled={!partyId || loading || saving || loadingSource}
              emptyText={loadingSource ? "Loading original invoice…" : "No posted invoices available for this party"}
            />
          </div>
        </section>

        {source && <div className="mb-6 grid gap-3 sm:grid-cols-12">
          <label className="space-y-1 text-sm sm:col-span-3"><span className="text-xs text-muted-foreground">Original {sales ? "Sales" : "Purchase"} Invoice Number</span><Input value={sourceNumber(source)} readOnly disabled className="h-11 rounded-2xl bg-slate-50/60 dark:bg-slate-900/60" /></label>
          {source.referenceNo?.trim() ? <label className="space-y-1 text-sm sm:col-start-5 sm:col-span-2"><span className="text-xs text-muted-foreground">Original {sales ? "Sales" : "Purchase"} Invoice Reference Number</span><Input value={source.referenceNo} readOnly disabled className="h-11 rounded-2xl bg-slate-50/60 dark:bg-slate-900/60" /></label> : null}
          <label className={`space-y-1 text-sm ${source.referenceNo?.trim() ? "sm:col-start-7 sm:col-span-2" : "sm:col-start-5 sm:col-span-4"}`}><span className="text-xs text-muted-foreground">Memo / Remarks</span><Input value={memo} onChange={(event) => setMemo(event.target.value)} maxLength={500} placeholder="Memo / remarks" disabled={loading || saving} className="h-11 rounded-2xl bg-slate-50/60 dark:bg-slate-900/60" /></label>
          <label className="w-fit min-w-[180px] justify-self-end space-y-1 text-sm sm:col-start-10 sm:col-span-3"><span className="text-xs text-muted-foreground">Original {sales ? "Sales" : "Purchase"} Invoice Date</span><Input value={displaySourceDate(source, dateFormat)} readOnly disabled className="h-11 w-[180px] rounded-2xl bg-slate-50/60 dark:bg-slate-900/60" /></label>
        </div>}

        <section className="mb-6">
          <label className="block max-w-[640px] space-y-1 text-sm">
            <span className="text-xs text-muted-foreground">Return Reason <span className="text-red-500">*</span></span>
            <Input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required disabled={loading || saving}
              className="h-11 rounded-2xl bg-white dark:bg-slate-900" />
          </label>
        </section>

        <section className="mb-8 rounded-3xl border bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950">
          <div className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">{mode === "financial_only" ? "Adjustment Details" : "Items Details"}</div>
          {mode === "financial_only" && <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200">No stock movement will be posted. Select an eligible line and enter the monetary credit adjustment.</p>}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/30">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-100/70 dark:bg-slate-900/40">
                  <tr>
                    <th className="w-[60px] px-4 py-3 text-left text-xs text-muted-foreground">S.No.</th>
                    <th className="min-w-[320px] px-4 py-3 text-left text-xs text-muted-foreground">Particulars</th>
                    <th className="w-[140px] px-4 py-3 text-center text-xs text-muted-foreground">{mode === "financial_only" ? "Adjustment Amount" : "Return Qty"} <span className="text-red-500">*</span></th>
                    <th className="w-[100px] px-4 py-3 text-center text-xs text-muted-foreground">Unit</th>
                    <th className="w-[180px] px-4 py-3 text-right text-xs text-muted-foreground">Rate</th>
                    <th className="w-[180px] px-4 py-3 text-right text-xs text-muted-foreground">Amount</th>
                    <th className="w-[70px] px-4 py-3 text-right text-xs text-muted-foreground" />
                  </tr>
                </thead>
                {source && <tbody>
                  {lines.map((line, index) => {
                    const choice = selection[line.id];
                    const available = Number(line.returnableQty ?? line.qty);
                    const rate = Number(line.rate ?? Number(line.debit || 0) / Number(line.qty));
                    const warehouse = warehouses.find((entry) => entry.id === choice?.warehouseId);
                    const tracked = physical && line.item?.type !== "services" && line.item?.trackInventory && Number(choice?.qty) > 0;
                    return <ReturnLine key={line.id} {...{ line, index, choice, available, rate, warehouse, tracked, warehouses, inventory, mode }}
                      onChange={(change) => changeLine(line, change)} />;
                  })}
                </tbody>}
              </table>
            </div>
          </div>
          {source && !lines.length && <p className="p-3 text-sm text-muted-foreground">This invoice has no item lines available for a return.</p>}
          {source && <div className="mt-4 flex flex-wrap justify-end gap-x-6 gap-y-2 text-sm">
            <span>Estimated item value <MoneyText value={estimate.net} /></span>
            <span>Estimated VAT adjustment <MoneyText value={estimate.tax} /></span>
          </div>}
          <p className="mt-2 text-right text-xs text-muted-foreground">The saved draft shows the final total with original discounts, charges, and rounding.</p>
        </section>

        <section className="mb-8 rounded-3xl border bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950">
          <div className="mb-3 flex items-center justify-between"><div className="text-sm font-semibold">Bill Sundries</div><Button type="button" variant="outline" size="sm" onClick={() => setSundries((rows) => [...rows, { name: "", type: "add", rate: "0", amount: "0" }])}>{sales ? "Add New Line" : "Add Row"}</Button></div>
          <div className="space-y-2">{sundries.map((row, index) => <div key={index} className="grid gap-2 sm:grid-cols-[1fr_120px_140px_auto]"><Input value={row.name} placeholder="Sundry" onChange={(e) => setSundries((rows) => rows.map((item, i) => i === index ? { ...item, name: e.target.value } : item))} /><select className={selectClass} value={row.type} onChange={(e) => setSundries((rows) => rows.map((item, i) => i === index ? { ...item, type: e.target.value as "add" | "less" } : item))}><option value="add">Add</option><option value="less">Less</option></select><Input type="number" value={row.amount} onChange={(e) => setSundries((rows) => rows.map((item, i) => i === index ? { ...item, amount: e.target.value } : item))} /><Button type="button" variant="ghost" size="icon" aria-label="Remove sundry" title="Remove sundry" onClick={() => setSundries((rows) => rows.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4" /></Button></div>)}</div>
        </section>
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-3xl border bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950 lg:col-span-6">
            <div className="mb-3 text-sm font-semibold">Summary</div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5 dark:border-slate-800 dark:bg-slate-900/30">
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between"><span className="text-muted-foreground">Estimated item value</span><MoneyText value={estimate.net} /></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground">Estimated VAT adjustment</span><MoneyText value={estimate.tax} /></div>
              </div>
              <p className="mt-4 text-xs text-muted-foreground">Final discount, tax and total values are confirmed by the saved server draft.</p>
            </div>
          </div>
          <div className="rounded-3xl border bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950 lg:col-span-6">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">Additional notes</div>
              {date.bs && <div className="text-xs text-muted-foreground">BS: <span className="font-medium text-foreground">{date.bs}</span></div>}
            </div>
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} rows={4} disabled={loading || saving}
              placeholder="Add overall remarks for this return..."
              className={`min-h-[120px] w-full rounded-2xl border-2 border-slate-100 bg-slate-50/30 p-5 text-sm outline-none transition-all dark:border-slate-800 dark:bg-slate-950 ${sales ? "focus:border-rose-500" : "focus:border-sky-500"}`} />
          </div>
          <div className="lg:col-span-12">
            <div className="mt-2 border-t border-slate-100 pb-8 pt-8 dark:border-slate-800">
              <div className="flex flex-col items-center justify-between gap-6 rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/50 md:flex-row md:p-8">
                <div className="flex flex-wrap items-center gap-8">
                  <div className="flex flex-col">
                    <span className="mb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">Items Subtotal</span>
                    <div className="text-xl font-black text-slate-900 dark:text-slate-100"><MoneyText value={estimate.net} /></div>
                  </div>
                  <div className="hidden h-10 w-px bg-slate-100 dark:bg-slate-800 md:block" />
                  <div className="flex flex-col">
                    <span className={`mb-1 text-[10px] font-bold uppercase tracking-widest ${sales ? "text-rose-600 dark:text-rose-400" : "text-sky-600 dark:text-sky-400"}`}>Estimated Return Total</span>
                    <div className={`text-2xl font-black ${sales ? "text-rose-600 dark:text-rose-400" : "text-sky-600 dark:text-sky-400"}`}><MoneyText value={estimate.net + estimate.tax} /></div>
                  </div>
                </div>
                <div className="flex w-full flex-wrap items-center gap-3 md:w-auto">
                  <Button type="submit" value="draft" disabled={saving || loading || loadingSource || !source}
                    className={`h-12 flex-1 rounded-2xl px-6 text-xs font-bold uppercase tracking-widest transition-all active:scale-95 md:flex-none ${sales ? "bg-rose-100 text-rose-700 hover:bg-rose-200" : "bg-sky-100 text-sky-700 hover:bg-sky-200"}`}>
                    {saving ? "Saving..." : "Save Draft"}
                  </Button>
                  <Button type="submit" value="post" disabled={saving || loading || loadingSource || !source || mode === "no_restock"}
                    className={`h-12 flex-1 rounded-2xl px-10 text-xs font-black uppercase tracking-widest shadow-xl transition-all active:scale-95 md:flex-none ${sales ? "bg-rose-600 text-white shadow-rose-500/25 hover:scale-105 hover:bg-rose-700" : "bg-sky-600 text-white shadow-sky-500/25 hover:scale-105 hover:bg-sky-700"}`}>
                    {saving ? "Posting..." : "Post Return"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </form>
    {sales && <AddCustomerDialog
        open={addCustomerOpen}
        onClose={() => setAddCustomerOpen(false)}
        onSuccess={(customer) => {
          loadSequence.current += 1;
          setLoadingSource(false);
          setPartyMaster((parties) => [...parties.filter((party) => party.id !== customer.id), customer]);
          setPartyId(customer.id);
          setSource(null);
          setSelection({});
          setSundries([]);
          setMemo("");
          setError("");
        }}
      />}
    </>
  );
}

function ReturnLine({ line, index, choice, available, rate, warehouse, tracked, warehouses, inventory, mode, onChange }: {
  line: SourceLine; index: number; choice?: Selection; available: number; rate: number; warehouse?: Warehouse; mode: StockMode;
  tracked?: boolean; warehouses: Warehouse[]; inventory: InventorySettings | null; onChange: (change: Partial<Selection>) => void;
}) {
  return <>
    <tr className="border-t border-slate-200/70 dark:border-slate-800/60">
      <td className="px-4 py-3 font-medium text-muted-foreground">{index + 1}</td>
      <td className="px-4 py-3">
        <div className="font-medium text-slate-800 dark:text-slate-100">{lineName(line)}</div>
        <div className="mt-1 text-xs text-muted-foreground">{[
          line.item?.unit,
          line.item?.hsCode && `HS ${line.item.hsCode}`,
          `Original ${Number(line.qty)}`,
          `Returned ${Number(line.returnedQty || 0)}`,
          `Available ${available}`,
        ].filter(Boolean).join(" · ")}</div>
        {mode === "financial_only" && <div className="mt-1 text-xs font-medium text-amber-600 dark:text-amber-300">Available adjustment: <MoneyText value={Number(line.returnableAmount ?? line.amount ?? line.debit ?? 0)} /></div>}
      </td>
      <td className="px-4 py-3 align-top text-center">
        <Input className="h-11 rounded-2xl bg-white text-center dark:bg-slate-900" type="number" min="0" max={mode === "financial_only" ? Number(line.returnableAmount ?? line.amount ?? line.debit ?? 0) : available} step={mode === "financial_only" ? "0.01" : trackingStep(line, tracked)} disabled={mode === "financial_only" ? Number(line.returnableAmount ?? line.amount ?? line.debit ?? 0) <= 0 : !available}
          value={mode === "financial_only" ? (choice?.adjustmentAmount ?? "") : (choice?.qty ?? "")} aria-label={`${mode === "financial_only" ? "Adjustment amount" : "Return quantity"} for line ${index + 1}`} onChange={(event) => onChange(mode === "financial_only" ? { adjustmentAmount: event.target.value } : { qty: event.target.value })} />
      </td>
      <td className="px-4 py-3 text-center text-xs font-bold text-slate-500">{line.item?.unit || "—"}</td>
      <td className="px-4 py-3 text-right font-medium"><MoneyText value={rate} /></td>
      <td className="px-4 py-3 text-right font-semibold"><MoneyText value={mode === "financial_only" ? Number(choice?.adjustmentAmount || 0) : Number(choice?.qty || 0) * rate} /></td>
      <td className="px-4 py-3" />
    </tr>
    {tracked && <tr className="border-t border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40"><td /><td colSpan={6} className="px-4 py-3">
      <div className="grid gap-3 md:grid-cols-3">
        {inventory?.warehousesEnabled && <label className={fieldClass}>
          <span className="text-xs text-muted-foreground">Warehouse</span>
          <select className={selectClass} value={choice?.warehouseId ?? ""} onChange={(event) => onChange({ warehouseId: event.target.value, binId: "" })}>
            <option value="">Select warehouse</option>
            {warehouses.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>}
        {inventory?.binsEnabled && warehouse && <label className={fieldClass}>
          <span className="text-xs text-muted-foreground">Bin</span>
          <select className={selectClass} value={choice?.binId ?? ""} onChange={(event) => onChange({ binId: event.target.value })}>
            <option value="">Select bin</option>
            {warehouse.bins.filter((bin) => bin.isActive).map((bin) => <option key={bin.id} value={bin.id}>{bin.name}</option>)}
          </select>
        </label>}
        {line.item?.isSerialized && !!line.serialNumbers?.length && <fieldset className="text-sm">
          <legend className="text-xs font-medium text-muted-foreground">Original serial numbers</legend>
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
