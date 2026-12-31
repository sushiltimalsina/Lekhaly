"use client";

import { listTaxes } from "@/lib/api/taxes";
import { addCreditDays, lineTaxes, roundMoney, type DocumentTaxCode } from "@/lib/transaction-tax";

import * as React from "react";
import { createPortal } from "react-dom";
import PageHeader from "@/components/app/page-header";
import DualDateInput from "@/components/app/dual-date-input";
import { Input } from "@lekhaly/ui";
import { Button } from "@lekhaly/ui";
import { MoneyText } from "@/components/app/money";
import { cn } from "@/lib/utils";

import { createInvoiceDraft, postInvoice } from "@/lib/api/invoices";
import { isOfflineQueuedResponse } from "@/lib/api/client";
import { listParties, type PartyRecord } from "@/lib/api/parties";
import { listAccounts, type AccountRecord } from "@/lib/api/accounts";
import { listItems, type ItemRecord } from "@/lib/api/items";
import AddItemDialog from "@/components/app/add-item-dialog";
import AddCustomerDialog from "@/components/app/add-customer-dialog";
import { listBillSundries, type BillSundryRecord } from "@/lib/api/bill-sundries";
import { listPaymentMethods } from "@/lib/api/payment-methods";
import { listSaleTypes } from "@/lib/api/sale-types";
import { getInventorySettings, getStockReport, type InventorySettings, type StockReportRow } from "@/lib/api/inventory";
import { listWarehouses, type Warehouse } from "@/lib/api/warehouses";
import AddPaymentMethodDialog from "@/components/app/add-payment-method-dialog";
import AddTradeTypeDialog from "@/components/app/add-trade-type-dialog";
import { useUiState } from "@/lib/store/ui";
import { useExcelPaste } from "@/hooks/use-excel-paste";
import { useNextVoucherNumber } from "@/hooks/use-next-voucher-number";
import { getCompany } from "@/lib/api/auth";
import { useRegisterUnsavedChangesDraft } from "@/lib/unsaved-changes";

import {
  Plus,
  Trash2,
  Save,
  Send,
  Search,
  ChevronDown,
  Check,
  Eye,
  Printer,
  FileText,
  ChevronRight,
  ArrowLeft,
  ClipboardCheck,
  ClipboardPenLine,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { toBs } from "@/lib/dates/bs";
import { useRouter, useSearchParams } from "next/navigation";
import { getInvoice, updateInvoiceDraft } from "@/lib/api/invoices";
import AddBillSundryDialog from "@/components/app/add-bill-sundry-dialog";
import { createSalesOrder, updateSalesOrder, getSalesOrder, convertToInvoice, type SalesOrderInput } from "@/lib/api/sales-orders";
import { createQuotation, updateQuotation, updateQuotationStatus, getQuotation, type QuotationInput } from "@/lib/api/quotations";

const SALES_INVOICE_DRAFT_KEY = "lekhaly.salesInvoiceSourceDraft";
const SALES_ORDER_DRAFT_KEY = "lekhaly.salesOrderSourceDraft";
type DocumentMode = "invoice" | "order" | "quotation";

const salesAccent = {
  invoice: {
    "--sales-accent-50": "236 253 245",
    "--sales-accent-400": "52 211 153",
    "--sales-accent-500": "16 185 129",
    "--sales-accent-600": "5 150 105",
    "--sales-accent-700": "4 120 87",
    "--sales-accent-950": "2 44 34",
  } as React.CSSProperties,
  order: {
    "--sales-accent-50": "239 246 255",
    "--sales-accent-400": "96 165 250",
    "--sales-accent-500": "59 130 246",
    "--sales-accent-600": "37 99 235",
    "--sales-accent-700": "29 78 216",
    "--sales-accent-950": "23 37 84",
  } as React.CSSProperties,
  quotation: {
    "--sales-accent-50": "240 253 244",
    "--sales-accent-400": "74 222 128",
    "--sales-accent-500": "34 197 94",
    "--sales-accent-600": "22 163 74",
    "--sales-accent-700": "21 128 61",
    "--sales-accent-950": "5 46 22",
  } as React.CSSProperties,
};
const SalesAccentContext = React.createContext(salesAccent.invoice);

type Line = {
  taxCodeIds?: string[];
  taxRate?: number;
  itemId: string;
  qty: string;
  rate: string;
  unit?: string;
  description?: string;
  warehouseId?: string;
  binId?: string;
  batchNo?: string;
  lotNo?: string;
  expiryDate?: string;
  expiryDateBs?: string;
  serialText?: string;
};
type BillSundryRow = { id: string; sundryId?: string; name: string; type: "add" | "less"; ratePct: string; manualAmount?: string; isManual?: boolean };

function useOutsideClick<T extends HTMLElement>(
  onOutside: () => void,
  extraRefs: Array<React.RefObject<HTMLElement | null>> = []
) {
  const ref = React.useRef<T | null>(null);

  React.useEffect(() => {
    function onDown(e: MouseEvent) {
      const el = ref.current;
      if (!el) return;
      const target = e.target as Node | null;
      if (!target) return;
      const isInsideMain = el.contains(target);
      const isInsideExtra = extraRefs.some((r) => r.current?.contains(target));
      if (!isInsideMain && !isInsideExtra) onOutside();
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onOutside, extraRefs]);

  return ref;
}
function SearchableSelect<T extends { id: string; name?: string }>(props: {
  label?: string;
  placeholder?: string;
  valueId: string;
  onChange: (id: string, opt?: T) => void;
  options: T[];
  getLabel?: (opt: T) => string;
  getDetail?: (opt: T) => string | undefined;
  leftIcon?: React.ReactNode;
  className?: string;
  buttonClassName?: string;
  emptyText?: string;
  onAdd?: () => void;
  buttonRef?: React.Ref<HTMLButtonElement>;
  onEnterNext?: () => void;
  onKeyDownCustom?: (e: React.KeyboardEvent<any>) => void;
  fallbackLabel?: string;
  disabled?: boolean;
}) {
  const {
    label,
    placeholder = "SelectÃ¢â‚¬Â¦",
    valueId,
    onChange,
    options,
    getLabel,
    getDetail,
    leftIcon,
    className,
    buttonClassName,
    emptyText = "No items found",
    fallbackLabel,
    disabled,
  } = props;

  const palette = React.useContext(SalesAccentContext);
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const menuRef = React.useRef<HTMLDivElement>(null);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const setButtonRef = (node: HTMLButtonElement | null) => {
    buttonRef.current = node;
    if (!props.buttonRef) return;
    if (typeof props.buttonRef === "function") props.buttonRef(node);
    else (props.buttonRef as React.MutableRefObject<HTMLButtonElement | null>).current = node;
  };

  const wrapRef = useOutsideClick<HTMLDivElement>(() => setOpen(false), [menuRef]);
  const [menuStyle, setMenuStyle] = React.useState<React.CSSProperties>({
    position: "fixed",
    top: -9999,
    left: -9999,
    opacity: 0,
    pointerEvents: "none",
  });

  const selected = React.useMemo(() => options.find((o) => o.id === valueId), [options, valueId]);
  const selectedLabel = selected
    ? (getLabel ? getLabel(selected) : selected.name ?? selected.id)
    : (fallbackLabel || "");

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const labelText = (getLabel ? getLabel(o) : o.name ?? o.id).toLowerCase();
      // Also search in code/sku if available
      const code = (o as any).code?.toLowerCase() || "";
      const sku = (o as any).sku?.toLowerCase() || "";
      const hsCode = (o as any).hsCode?.toLowerCase() || "";
      return labelText.includes(q) || code.includes(q) || sku.includes(q) || hsCode.includes(q);
    });
  }, [options, query, getLabel]);

  const [activeIndex, setActiveIndex] = React.useState(0);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  React.useEffect(() => {
    if (!open) return;
    const update = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      setMenuStyle({
        position: "fixed",
        top: rect.bottom + 8,
        left: rect.left,
        width: rect.width,
        zIndex: 1000,
        opacity: 1,
        pointerEvents: "auto",
      });
    };
    update();
    const timer = setTimeout(() => {
      inputRef.current?.focus({ preventScroll: true });
    }, 40);

    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  const listRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (open && listRef.current) {
      const container = listRef.current;
      const activeEl = container.children[activeIndex] as HTMLElement;
      if (activeEl) {
        // Use local scroll adjustment to avoid page jumping
        const containerRect = container.getBoundingClientRect();
        const elRect = activeEl.getBoundingClientRect();
        if (elRect.top < containerRect.top) {
          container.scrollTop -= (containerRect.top - elRect.top);
        } else if (elRect.bottom > containerRect.bottom) {
          container.scrollTop += (elRect.bottom - containerRect.bottom);
        }
      }
    }
  }, [activeIndex, open]);

  return (
    <div className={cn("relative space-y-1", className)} ref={wrapRef}>
      {label ? <div className="text-xs text-muted-foreground">{label}</div> : null}

      <button
        type="button"
        data-unsaved-ignore
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (props.onKeyDownCustom) {
            props.onKeyDownCustom(e);
            if (e.defaultPrevented) return;
          }
          if (!disabled && (e.key === "Enter" || e.key === " " || e.key === "ArrowDown")) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        disabled={disabled}
        ref={setButtonRef}
        className={cn(
          "flex w-full items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-left text-sm shadow-sm hover:bg-slate-50",
          "dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800/40",
          disabled && "opacity-60 cursor-not-allowed bg-slate-50 dark:bg-slate-800/20",
          buttonClassName
        )}
      >
        {leftIcon ? <span className="text-muted-foreground">{leftIcon}</span> : null}
        <span className={cn("min-w-0 flex-1 truncate", !selectedLabel && "text-muted-foreground")}>
          {selectedLabel || placeholder}
        </span>
        <ChevronDown className="h-4 w-4 text-muted-foreground -ml-3" />
      </button>

      {open
        ? createPortal(
          <div
            ref={menuRef}
            style={{ ...menuStyle, ...palette }}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-200/40 dark:border-zinc-700 dark:bg-zinc-900 dark:shadow-black/20"
          >
            <div className="border-b border-zinc-200 px-3 py-2 dark:border-zinc-700">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setOpen(false);
                      setQuery("");
                      buttonRef.current?.focus();
                      return;
                    }
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setActiveIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
                    }
                    if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setActiveIndex((prev) => (prev - 1 + filtered.length) % Math.max(1, filtered.length));
                    }
                    if (e.key === "Enter") {
                      if (props.onKeyDownCustom) {
                        props.onKeyDownCustom(e);
                        if (e.defaultPrevented) return;
                      }
                      e.preventDefault();
                      const item = filtered[activeIndex];
                      if (item) {
                        window.lekhalyUnsavedChanges?.markDirty();
                        onChange(item.id, item);
                        setOpen(false);
                        setQuery("");
                        setTimeout(() => {
                          if (props.onEnterNext) props.onEnterNext();
                          else buttonRef.current?.focus({ preventScroll: true });
                        }, 10);
                      }
                    }
                  }}
                  placeholder="Type to searchÃ¢â‚¬Â¦"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-sm outline-none focus:ring-2 focus:ring-[rgb(var(--sales-accent-500)/0.2)] dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            </div>

            <div ref={listRef} className="max-h-64 overflow-auto p-1">
              {filtered.length ? (
                filtered.map((o, idx) => {
                  const labelText = getLabel ? getLabel(o) : o.name ?? o.id;
                  const detailText = getDetail ? getDetail(o) : undefined;
                  const isSelected = o.id === valueId;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onMouseMove={() => setActiveIndex(idx)}
                      onClick={() => {
                        window.lekhalyUnsavedChanges?.markDirty();
                        onChange(o.id, o);
                        setOpen(false);
                        setQuery("");
                        setTimeout(() => {
                          if (props.onEnterNext) props.onEnterNext();
                          else buttonRef.current?.focus({ preventScroll: true });
                        }, 10);
                      }}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition",
                        isActive ? "bg-zinc-100 dark:bg-zinc-800" : "hover:bg-zinc-50 dark:hover:bg-zinc-800/40",
                        isSelected && "text-[color:rgb(var(--sales-accent-600))] font-medium"
                      )}
                    >
                      <div className="flex flex-1 items-center justify-between gap-2 overflow-hidden">
                        <span className="truncate">{labelText}</span>
                        {detailText ? (
                          <span className={cn("text-xs whitespace-nowrap", isSelected ? "text-[color:rgb(var(--sales-accent-600)/0.8)]" : "text-muted-foreground")}>
                            {detailText}
                          </span>
                        ) : null}
                      </div>
                      {isSelected ? <Check className="h-4 w-4 text-[color:rgb(var(--sales-accent-600))]" /> : null}
                    </button>
                  );
                })
              ) : (
                <div className="px-3 py-3 text-center">
                  <div className="text-sm text-muted-foreground mb-3">{emptyText}</div>
                  {props.onAdd && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setOpen(false);
                        props.onAdd?.();
                      }}
                      className="rounded-full h-8 bg-[rgb(var(--sales-accent-600))] text-white hover:bg-[rgb(var(--sales-accent-700))] border-none"
                    >
                      <Plus className="mr-1.5 h-3.5 w-3.5" />
                      Add New
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>,
          document.body
        )
        : null}
    </div>
  );
}

function isoAddDays(iso: string, days: number) {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// Hover-dropdown back button for the sales create page
function SalesBackButton({ router, orderMode, quotationMode }: { router: ReturnType<typeof import("next/navigation").useRouter>; orderMode: boolean; quotationMode: boolean }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const guard = () => typeof window !== "undefined" ? (window as any).lekhalyUnsavedChanges : null;

  const handleBack = () => {
    const go = () => {
      if (typeof window !== "undefined" && window.history.length > 1) {
        router.back();
      } else {
        router.push(quotationMode ? "/quotations" : orderMode ? "/sales-orders" : "/sales");
      }
    };
    const g = guard();
    if (g && !g.requestNavigation(go)) return;
    go();
  };

  const handleRegistry = () => {
    const go = () => router.push(quotationMode ? "/quotations" : orderMode ? "/sales-orders" : "/sales");
    const g = guard();
    if (g && !g.requestNavigation(go)) return;
    go();
  };

  return (
    <div
      ref={ref}
      className="relative -mt-3.5 mb-14 inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        data-unsaved-ignore
        onClick={handleBack}
        className="inline-flex h-9 items-center gap-2 rounded-full border border-slate-200 bg-white pl-3.5 pr-4 text-xs font-bold text-slate-800 shadow-sm transition-all hover:border-[rgb(var(--sales-accent-500))] hover:bg-[rgb(var(--sales-accent-50))] hover:text-[color:rgb(var(--sales-accent-700))] dark:border-zinc-700 dark:bg-zinc-900 dark:text-slate-200 dark:hover:border-[rgb(var(--sales-accent-500))] dark:hover:bg-[rgb(var(--sales-accent-950)/0.4)] dark:hover:text-[color:rgb(var(--sales-accent-400))]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back
      </button>

      {/* Hover dropdown showing single Back to Sales Register shortcut */}
      <div
        className={cn(
          "absolute left-0 top-full z-50 pt-1.5 min-w-[210px] transition-all duration-150 ease-out",
          open ? "pointer-events-auto translate-y-0 opacity-100 scale-100" : "pointer-events-none -translate-y-1 opacity-0 scale-95"
        )}
      >
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-1 shadow-2xl shadow-slate-900/10 dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            data-unsaved-ignore
            onClick={() => { setOpen(false); handleRegistry(); }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-xs font-bold text-slate-700 transition-colors hover:bg-[rgb(var(--sales-accent-50))] hover:text-[color:rgb(var(--sales-accent-700))] dark:text-slate-200 dark:hover:bg-[rgb(var(--sales-accent-950)/0.4)] dark:hover:text-[color:rgb(var(--sales-accent-400))]"
          >
            <FileText className="h-4 w-4 shrink-0 text-[color:rgb(var(--sales-accent-600))] dark:text-[color:rgb(var(--sales-accent-400))]" />
            <span>{quotationMode ? "Back to Sales Quotations" : orderMode ? "Back to Sales Orders" : "Back to Sales Register"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function datePart(value?: string | Date | null) {
  return typeof value === "string" ? value.split("T")[0] : value?.toISOString().slice(0, 10) ?? "";
}

function assertImportedGoodsHs(lines: Array<{ itemId?: string }>, items: ItemRecord[]) {
  const missingIndex = lines.findIndex((line) => {
    const item = items.find((candidate) => candidate.id === line.itemId);
    return item?.type === "goods" && item.origin === "imported" && (item.hsCode?.replace(/\D/g, "").length ?? 0) < 4;
  });
  if (missingIndex >= 0) throw new Error(`Line ${missingIndex + 1}: Imported goods require an HS code with at least four digits before posting.`);
}

export default function SalesDocumentEditor({ mode }: { mode: DocumentMode }) {
  return (
    <React.Suspense fallback={null}>
      <SalesAccentContext.Provider value={salesAccent[mode]}>
        <SalesDocumentContent mode={mode} />
      </SalesAccentContext.Provider>
    </React.Suspense>
  );
}

function SalesDocumentContent({ mode }: { mode: DocumentMode }) {
  const orderMode = mode === "order";
  const quotationMode = mode === "quotation";
  const documentName = quotationMode ? "Sales Quotation" : orderMode ? "Sales Order" : "Sales Invoice";
  const calendarAccent = quotationMode ? "bg-green-700" : orderMode ? "bg-blue-600" : "bg-emerald-600";
  const [mounted, setMounted] = React.useState(false);
  const searchParamsForSkip = useSearchParams();
  const isEditModeFromQuery = !!searchParamsForSkip.get("id");
  const { preview: nextInvoicePreview } = useNextVoucherNumber(orderMode ? "order" : "invoice", isEditModeFromQuery);

  const invoiceDateRef = React.useRef<HTMLInputElement>(null);
  const dueDateRef = React.useRef<HTMLInputElement>(null);
  const invoiceNoRef = React.useRef<HTMLInputElement>(null);
  const paymentMethodRef = React.useRef<HTMLButtonElement>(null);
  const salesTypeRef = React.useRef<HTMLButtonElement>(null);
  const memoRef = React.useRef<HTMLInputElement>(null);
  const referenceNoRef = React.useRef<HTMLInputElement>(null);
  const customerSelectRef = React.useRef<HTMLButtonElement>(null);
  const addLineButtonRef = React.useRef<HTMLButtonElement>(null);
  const addSundryButtonRef = React.useRef<HTMLButtonElement>(null);
  const [lineErrors, setLineErrors] = React.useState<Record<number, { qty?: string; rate?: string }>>({});
  const [addItemOpen, setAddItemOpen] = React.useState(false);
  const [activeLineIdx, setActiveLineIdx] = React.useState<number | null>(null);
  const [addCustomerOpen, setAddCustomerOpen] = React.useState(false);
  const [addPaymentMethodOpen, setAddPaymentMethodOpen] = React.useState(false);
  const [addSaleTypeOpen, setAddSaleTypeOpen] = React.useState(false);
  const [addSundryOpen, setAddSundryOpen] = React.useState(false);
  const [activeSundryIdx, setActiveSundryIdx] = React.useState<number | null>(null);

  // For item table navigation
  const rowRefs = React.useRef<{
    select: (HTMLButtonElement | null)[];
    qty: (HTMLInputElement | null)[];
    rate: (HTMLInputElement | null)[];
  }>({ select: [], qty: [], rate: [] });

  const sundryRefs = React.useRef<{
    select: (HTMLButtonElement | null)[];
    rate: (HTMLInputElement | null)[];
    amount: (HTMLInputElement | null)[];
  }>({ select: [], rate: [], amount: [] });

  const termsRef = React.useRef<HTMLTextAreaElement>(null);
  const notesRef = React.useRef<HTMLTextAreaElement>(null);

  const [parties, setParties] = React.useState<PartyRecord[]>([]);
  const [accounts, setAccounts] = React.useState<AccountRecord[]>([]);
  const [items, setItems] = React.useState<ItemRecord[]>([]);
  const [taxCodes, setTaxCodes] = React.useState<DocumentTaxCode[]>([]);
  React.useEffect(() => {
    let active = true;
    listTaxes({ take: 100 }).then((result) => {
      if (active) setTaxCodes((Array.isArray(result) ? result : result.items ?? []).filter((code: DocumentTaxCode) => code.isActive !== false));
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const [sundryOptions, setSundryOptions] = React.useState<BillSundryRecord[]>([]);
  const [paymentMethods, setPaymentMethods] = React.useState<any[]>([]);
  const [saleTypes, setSaleTypes] = React.useState<any[]>([]);
  const [companyTaxStatus, setCompanyTaxStatus] = React.useState<string>("unknown");
  const [companyVatEffectiveDate, setCompanyVatEffectiveDate] = React.useState<string | null>(null);
  const [inventorySettings, setInventorySettings] = React.useState<InventorySettings | null>(null);
  const [warehouses, setWarehouses] = React.useState<Warehouse[]>([]);

  const safeFocus = (el: HTMLElement | null) => {
    if (!el) return;
    el.focus({ preventScroll: true });
  };

  React.useEffect(() => {
    if (mounted) {
      setTimeout(() => safeFocus(invoiceDateRef.current), 100);
    }
  }, [mounted]);

  const [loading, setLoading] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  const [form, setForm] = React.useState({
    partyId: "",
    receivableAccountId: "",
    invoiceDate: { bs: "", ad: "" },
    dueDate: { bs: "", ad: "" },
    orderDueDate: { bs: "", ad: "" },

    invoiceNoDisplay: "",
    referenceNo: "",
    stockDispatchId: "",

    paymentMethod: "" as any,
    paymentMethodId: "",
    supplyType: "domestic" as "domestic" | "export",
    supplyEvidenceReference: "",
    salesType: "vat_13" as any,
    saleTypeId: "",
    memo: "",
    notes: "",
    termsOverrideEnabled: false,
    termsText: "",
    partyName: "",
    invoiceNo: ""
  });

  const [lines, setLines] = React.useState<Line[]>([{ itemId: "", qty: "", rate: "" }]);
  const [saleLineMode, setSaleLineMode] = React.useState<"inventory" | "service">("inventory");

  const { handlePaste } = useExcelPaste<Line>({
    items,
    onPaste: (newLines) => {
      // If the first line is empty, replace it
      if (lines.length === 1 && !lines[0].itemId && !lines[0].qty) {
        setLines(newLines);
      } else {
        setLines([...lines, ...newLines]);
      }
      setSuccess(`Successfully pasted ${newLines.length} items from Excel.`);
    },
    mapRow: (cols, allItems) => {
      const query = cols[0]?.trim().toLowerCase();
      if (!query) return null;

      // Find item by name, sku, code, or hscode
      const item = allItems.find(it =>
        it.name?.toLowerCase() === query ||
        it.sku?.toLowerCase() === query ||
        it.code?.toLowerCase() === query ||
        it.hsCode?.toLowerCase() === query
      );

      if (!item) return null;

      return {
        itemId: item.id,
        qty: cols[1]?.trim() || "1",
        rate: cols[2]?.trim() || item.salesPrice?.toString() || "0",
        unit: item.unit || "",
        description: `${item.name}${item.sku ? ` [${item.sku}]` : ""}`
      };
    }
  });

  // Clean up refs when lines change
  React.useEffect(() => {
    rowRefs.current.select = rowRefs.current.select.slice(0, lines.length);
    rowRefs.current.qty = rowRefs.current.qty.slice(0, lines.length);
    rowRefs.current.rate = rowRefs.current.rate.slice(0, lines.length);
  }, [lines.length]);

  const [billSundries, setBillSundries] = React.useState<BillSundryRow[]>([
    { id: "discount", name: "Discount", type: "less", ratePct: "0" },

  ]);

  React.useEffect(() => {
    const vatSales = companyTaxStatus === "vat_registered" && Boolean(form.invoiceDate.ad) &&
      (!companyVatEffectiveDate || Date.parse(form.invoiceDate.ad) >= Date.parse(companyVatEffectiveDate)) &&
      /vat(?:\s*13|_13)/i.test(form.salesType);
    setBillSundries((previous) => {
      const vatOption = sundryOptions.find((option) => /vat(?:\s*13|_13)/i.test(option.name));
      const withoutVat = previous.filter((row) => row.id !== "vat");
      if (!vatSales) return withoutVat;
      const existing = previous.find((row) => row.id === "vat");
      const discount = withoutVat.find((row) => row.id === "discount") || { id: "discount", name: "Discount", type: "less" as const, ratePct: "0" };
      const otherRows = withoutVat.filter((row) => row.id !== "discount");
      return existing
        ? [discount, { ...existing, name: vatOption?.name || existing.name || "VAT 13%", sundryId: vatOption?.id || existing.sundryId, type: "add", ratePct: "13", isManual: false }, ...otherRows]
        : [discount, { id: "vat", name: vatOption?.name || "VAT 13%", sundryId: vatOption?.id, type: "add", ratePct: "13", isManual: false }, ...otherRows];
    });
  }, [form.salesType, sundryOptions, companyTaxStatus, companyVatEffectiveDate, form.invoiceDate.ad]);

  const [showTerms, setShowTerms] = React.useState(false);

  const defaultReceivable = React.useMemo(() => accounts[0]?.id ?? "", [accounts]);

  React.useEffect(() => setMounted(true), []);

  const ui = useUiState();
  const router = useRouter();
  const searchParams = useSearchParams();
  const documentId = searchParams.get("id");
  const orderId = orderMode ? documentId : null;
  const [isEditMode, setIsEditMode] = React.useState(!orderId);
  const [orderEditable, setOrderEditable] = React.useState(false);
  const [orderLoaded, setOrderLoaded] = React.useState(false);
  const [linkedInvoice, setLinkedInvoice] = React.useState<{ id: string; status: string } | null>(null);
  const orderRequest = React.useRef(false);
  const orderCreateKey = React.useRef<{ fingerprint: string; key: string } | null>(null);
  const quotationCreateKey = React.useRef<{ fingerprint: string; key: string } | null>(null);
  const [invoiceStatus, setInvoiceStatus] = React.useState<string | null>(null);
  const [fromOrder, setFromOrder] = React.useState(false);

  React.useEffect(() => {
    if (searchParams.get("id")) return;
    const now = new Date();
    const ad = now.toISOString().slice(0, 10);
    const bs = toBs(ad);
    const dueAd = isoAddDays(ad, orderMode ? 7 : 14);
    const dueBs = toBs(dueAd);

    setForm((f) => ({
      ...f,
      invoiceDate: { bs, ad },
      dueDate: { bs: dueBs, ad: dueAd },
    }));
  }, [searchParams]);

  React.useEffect(() => {
    if (!form.receivableAccountId && defaultReceivable) {
      setForm((f) => ({ ...f, receivableAccountId: defaultReceivable }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultReceivable]);

  React.useEffect(() => {
    let alive = true;

    const normalizeList = <T,>(input: unknown): T[] => {
      if (Array.isArray(input)) return input as T[];
      const obj = input as { items?: T[]; data?: T[] } | null;
      return obj?.items ?? obj?.data ?? [];
    };

    Promise.all([
      listParties({ type: "customer", take: 1000 }),
      orderMode ? Promise.resolve([]) : listAccounts({ type: "asset", take: 1000 }),
      listItems({ take: 1000 }),
      listBillSundries({ take: 100 }),
      listPaymentMethods({ isActive: true }),
      listSaleTypes({ isActive: true }),
      getCompany(),
      getInventorySettings(),
      listWarehouses({ isActive: true }),
      getStockReport().catch(() => []),
    ])
      .then(([p, a, i, s, pm, st, companyInfo, inv, wh, stockReport]) => {
        if (!alive) return;
        setParties(normalizeList<PartyRecord>(p));
        setAccounts(normalizeList<AccountRecord>(a));
        const stockByItemId = new Map<string, number>(
          normalizeList<StockReportRow>(stockReport).map((row) => [
            row.id,
            Number(row.availableQty ?? row.onHandQty ?? row.closingQty ?? 0),
          ])
        );
        setItems(normalizeList<ItemRecord>(i).map((item) => ({
          ...item,
          stock: stockByItemId.get(item.id) ?? 0,
        })));
        const opts = normalizeList<BillSundryRecord>(s);
        setSundryOptions(opts);
        setPaymentMethods(normalizeList<any>(pm));
        setSaleTypes(normalizeList<any>(st));
        setCompanyTaxStatus(companyInfo?.taxRegistrationStatus ?? "unknown");
        setCompanyVatEffectiveDate(companyInfo?.vatEffectiveDate ?? null);

        setInventorySettings(inv as InventorySettings);
        setWarehouses(normalizeList<Warehouse>(wh));

        // Auto-link default sundries if they exist in the options
        setBillSundries(prev => prev.map(row => {
          if (row.sundryId) return row;
          const match = opts.find(o => o.name.toLowerCase() === row.name.toLowerCase());
          if (match) {
            return {
              ...row,
              sundryId: match.id,
              type: match.type as any,
              ratePct: row.id === "vat" ? "13" : (row.ratePct || match.rate?.toString() || "0")
            };
          }
          return row;
        }));
        // Load source document draft when coming from a sales order or dispatch.
        const editId = searchParams.get("id");
        if (!editId && typeof window !== "undefined") {
          const draftKey = orderMode ? SALES_ORDER_DRAFT_KEY : SALES_INVOICE_DRAFT_KEY;
          const rawDraft = window.localStorage.getItem(draftKey);
          if (rawDraft) {
            try {
              const draft = JSON.parse(rawDraft);
              const draftLines = Array.isArray(draft?.lines) ? draft.lines : [];
              if (draftLines.length) {
                setForm((f) => ({
                  ...f,
                  partyId: draft.partyId || "",
                  partyName: draft.partyName || "",
                  referenceNo: draft.referenceNo || draft.sourceNo || "",
                  stockDispatchId: draft.sourceType === "dispatch" ? draft.sourceId || "" : "",
                  salesType: draft.salesType || f.salesType || "vat_13",
                  memo: draft.memo || f.memo,
                  notes: draft.notes || f.notes,
                  termsText: draft.termsText || draft.terms || f.termsText,
                  termsOverrideEnabled: Boolean(draft.termsText || draft.terms || f.termsOverrideEnabled)
                }));
                if (orderMode) setShowTerms(Boolean(draft.termsText || draft.terms));
                setLines(draftLines.map((line: any) => ({
                  itemId: line.itemId || "",
                  qty: String(Number(line.qty || 0)),
                  rate: String(Number(line.rate || 0)),
                  unit: line.unit || "",
                  description: line.description || line.itemName || "",
                  warehouseId: line.warehouseId || "",
                  binId: line.binId || "",
                  batchNo: line.batchNo || "",
                  lotNo: line.lotNo || "",
                  expiryDate: line.expiryDate ? String(line.expiryDate).split("T")[0] : "",
                  expiryDateBs: line.expiryDateBs || "",
                  serialText: Array.isArray(line.serialNumbers) ? line.serialNumbers.join("\\n") : ""
                })));
                if (Array.isArray(draft.sundries) && draft.sundries.length) {
                  setBillSundries(draft.sundries.map((sn: any) => ({
                    id: crypto.randomUUID?.() || Math.random().toString(36).slice(2),
                    sundryId: sn.billSundryId || sn.sundryId,
                    name: sn.name || "",
                    type: sn.type || "add",
                    ratePct: String(sn.rate ?? sn.ratePct ?? "0"),
                    manualAmount: sn.amount !== undefined ? String(sn.amount) : undefined,
                    isManual: sn.amount !== undefined
                  })));
                }
                setSuccess(`Loaded ${draftLines.length} item${draftLines.length === 1 ? "" : "s"} from ${draft.sourceNo || "source document"}. Review and save the ${documentName.toLowerCase()}.`);
              }
            } catch (err) {
              console.error("Failed to load sales invoice source draft", err);
            } finally {
              window.localStorage.removeItem(draftKey);
            }
          }
        }
        if (editId && orderMode) {
          setIsEditMode(false);
          setOrderLoaded(false);
          getSalesOrder(editId).then(order => {
            if (!alive) return;
            const editable = !order.invoice && ["draft", "open"].includes(order.status) &&
              !order.items?.some((line: { fulfilledQty?: number | string }) => Number(line.fulfilledQty ?? 0) > 0);
            const saleTypeName = normalizeList<{ id: string; name: string }>(st).find(option => option.id === order.saleTypeId)?.name;
            const paymentName = normalizeList<{ id: string; name: string }>(pm).find(option => option.id === order.paymentMethodId)?.name;
            setInvoiceStatus(order.status);
            setOrderEditable(editable);
            setLinkedInvoice(order.invoice ?? null);
            setIsEditMode(editable && searchParams.get("edit") === "1");
            setForm(current => ({
              ...current,
              partyId: order.partyId,
              partyName: order.party?.name ?? "",
              invoiceDate: { ad: datePart(order.date ?? order.orderDate), bs: order.dateBs ?? order.orderDateBs ?? "" },
              dueDate: { ad: datePart(order.expectedDelivery), bs: order.expectedDeliveryBs ?? "" },
              orderDueDate: { ad: datePart(order.dueDate), bs: order.dueDateBs ?? "" },
              invoiceNoDisplay: order.orderNo ?? "",
              invoiceNo: order.orderNo ?? "",
              referenceNo: order.customerPoRef ?? "",
              paymentMethodId: order.paymentMethodId ?? "",
              paymentMethod: paymentName ?? "",
              saleTypeId: order.saleTypeId ?? "",
              salesType: saleTypeName ?? "vat_13",
              memo: order.memo ?? "",
              notes: order.additionalNote ?? "",
              termsText: order.terms ?? "",
              termsOverrideEnabled: Boolean(order.terms),
            }));
            setShowTerms(Boolean(order.terms));
            setLines(order.items.map((item: any) => ({
              itemId: item.itemId ?? "",
              unit: item.item?.unit ?? "",
              qty: String(item.qty),
              rate: String(item.rate),
              description: item.description ?? item.item?.name ?? "",
              taxCodeIds: item.taxCodeId ? [item.taxCodeId] : [],
              taxRate: Number(item.amount) ? Number(item.taxAmount || 0) / Number(item.amount) : 0,
              warehouseId: item.warehouseId ?? "",
              binId: item.binId ?? "",
              batchNo: item.batchNo ?? "",
              lotNo: item.lotNo ?? "",
              expiryDate: datePart(item.expiryDate),
              expiryDateBs: item.expiryDateBs ?? "",
              serialText: item.serialNumbers?.join("\n") ?? "",
            })));
            const usedDefaults = new Set<string>();
            setBillSundries((order.sundries ?? []).map((sundry: any) => {
              const name = sundry.name.toLowerCase();
              const isDefault = (name === "vat" || name === "discount") && !usedDefaults.has(name);
              if (isDefault) usedDefaults.add(name);
              return {
                id: isDefault ? name : sundry.id,
                sundryId: sundry.billSundryId ?? undefined,
                name: sundry.name,
                type: sundry.type,
                ratePct: String(sundry.rate ?? ""),
                manualAmount: String(sundry.amount),
                isManual: true,
              };
            }));
            setOrderLoaded(true);
          }).catch(err => { if (alive) setError(err.message || "Unable to load the sales order."); });
          return;
        }
        if (editId && quotationMode) {
          setIsEditMode(false);
          getQuotation(editId).then(quote => {
            if (!alive) return;
            setIsEditMode(searchParams.get("edit") === "1");
            setInvoiceStatus(quote.status || null);
            setForm(f => ({ ...f, partyId: quote.partyId || "", partyName: quote.party?.name || quote.partyName || "", invoiceDate: { ad: datePart(quote.quotationDate || quote.date), bs: quote.quotationDateBs || quote.dateBs || "" }, dueDate: { ad: datePart(quote.expiryDate), bs: quote.expiryDateBs || "" }, invoiceNoDisplay: quote.quotationNo || "", referenceNo: quote.referenceNo || "", memo: quote.memo || "", notes: quote.notes || "", termsText: quote.terms || "", termsOverrideEnabled: Boolean(quote.terms) }));
            setLines((quote.items || []).map((item: any) => ({ itemId: item.itemId, qty: String(item.qty || 0), rate: String(item.rate || 0), description: item.description || item.item?.name || "", unit: item.item?.unit || "", taxCodeIds: item.taxCodeId ? [item.taxCodeId] : undefined })));
          }).catch(err => { if (alive) setError(err.message || "Unable to load quotation."); });
          return;
        }
        if (editId) {
          setIsEditMode(false);
          getInvoice(editId).then(inv => {
            if (!alive) return;
            setFromOrder(Boolean(inv.salesOrderId));
            setIsEditMode(inv.status === "draft" && searchParams.get("edit") === "1");
            setInvoiceStatus(inv.status || null);
            const parseDate = (d: any) => {
              if (!d) return "";
              if (typeof d === "string") return d.split("T")[0];
              if (d instanceof Date) return d.toISOString().split("T")[0];
              return String(d).split("T")[0];
            };

            setForm(f => ({
              ...f,
              partyId: inv.partyId || "",
              receivableAccountId: inv.receivableAccountId || "",
              invoiceDate: { ad: parseDate(inv.date), bs: inv.dateBs || "" },
              dueDate: { ad: parseDate(inv.dueDate), bs: inv.dueDateBs || "" },
              invoiceNoDisplay: inv.invoiceNo || "System generated",
              invoiceNo: inv.invoiceNo || "",
              referenceNo: inv.referenceNo || "",
              supplyType: inv.supplyType === "export" ? "export" : "domestic",
              supplyEvidenceReference: inv.supplyEvidenceReference || "",
              stockDispatchId: inv.stockDispatchId || "",
              memo: inv.memo || "",
              notes: inv.additionalNote || "",
              partyName: inv.party?.name || "",
              salesType: inv.salesType || "vat_13",
              termsText: inv.termsText || "",
              termsOverrideEnabled: Boolean(inv.termsText),
              saleTypeId: inv.saleTypeId || "",
              paymentMethodId: inv.paymentMethodId || "",
              paymentMethod: inv.paymentMethod?.name || ""

            }));

            if (inv.items && inv.items.length > 0) {
              setLines(inv.items.map((it: any) => ({
                itemId: it.itemId,
                taxCodeIds: (it.taxBreakdown ?? []).map((tax: { taxCodeId: string }) => tax.taxCodeId),
                taxRate: Number(it.amount) ? Number(it.taxAmount || 0) / Number(it.amount) : 0,
                qty: String(Number(it.qty || 0)),
                rate: String(Number(it.rate || 0)),
                description: it.description || "",
                warehouseId: it.warehouseId || "",
                binId: it.binId || "",
                batchNo: it.batchNo || "",
                lotNo: it.lotNo || "",
                expiryDate: it.expiryDate ? String(it.expiryDate).split("T")[0] : "",
                expiryDateBs: it.expiryDateBs || "",
                serialText: Array.isArray(it.serialNumbers) ? it.serialNumbers.join("\n") : ""
              })));
            }

            if (inv.salesOrderId || inv.sundries?.length) {
              setBillSundries((inv.sundries ?? []).map((sn: any) => ({
                id: Math.random().toString(36).substr(2, 9),
                sundryId: sn.billSundryId,
                name: sn.name,
                type: sn.type,
                ratePct: String(sn.rate || "0"),
                manualAmount: String(sn.amount || "0"),
                isManual: true
              })));
            }
          }).catch(err => { if (alive) setError(err.message || "Unable to load invoice."); });
        }
      })
      .catch((e: any) => {
        if (!alive) return;
        setError(e?.message ?? "Something went wrong.");
      });

    return () => {
      alive = false;
    };
  }, [orderId, orderMode, quotationMode]);

  const itemsSubtotal = React.useMemo(() => {
    return lines.reduce((sum, l) => sum + roundMoney(Number(l.qty || 0) * Number(l.rate || 0)), 0);
  }, [lines]);

  const availableSaleTypes = React.useMemo(() => {
    const vatRegistered = companyTaxStatus === "vat_registered";
    return saleTypes.filter((type) => vatRegistered || !/^\s*vat(?:\s*13|_13)(?:\s*%|\s+percent)?(?:\s+(?:sales|purchase|purchases))?\s*$/i.test(String(type.name ?? "")));
  }, [companyTaxStatus, saleTypes]);

  // If a draft was already open when the company was changed to PAN-only,
  // move it off a now-invalid VAT sales type while keeping item tax assignments.
  React.useEffect(() => {
    if (companyTaxStatus === "vat_registered" || !saleTypes.length) return;
    const isVat13 = (name: string) => /^\s*vat(?:\s*13|_13)(?:\s*%|\s+percent)?(?:\s+(?:sales|purchase|purchases))?\s*$/i.test(name);
    if (!isVat13(String(form.salesType ?? ""))) return;
    const fallback = saleTypes.find((type) => !isVat13(String(type.name ?? "")));
    setForm((current) => ({ ...current, saleTypeId: fallback?.id ?? "", salesType: fallback?.name ?? "PAN Sales" }));
  }, [companyTaxStatus, saleTypes, form.salesType]);

  const billSundryComputed = React.useMemo(() => {
    const rows = billSundries.map((r) => {
      const pct = Number(r.ratePct || 0);
      const amount = (r.isManual || pct === 0) ? Number(r.manualAmount || 0) : (itemsSubtotal * pct) / 100;
      return { ...r, amount };
    });
    const accountingRows = rows.filter((r) => r.id !== "vat");
    const add = accountingRows.filter((r) => r.type === "add").reduce((s, r) => s + r.amount, 0);
    const less = accountingRows.filter((r) => r.type === "less").reduce((s, r) => s + r.amount, 0);
    return { rows, net: add - less };
  }, [billSundries, itemsSubtotal, form.salesType, orderMode]);

  const totalQty = React.useMemo(() => {
    return lines.reduce((sum, l) => sum + Number(l.qty || 0), 0);
  }, [lines]);

  const totalRate = React.useMemo(() => {
    return lines.reduce((sum, l) => sum + Number(l.rate || 0), 0);
  }, [lines]);

  const taxableAmount = React.useMemo(() => {
    return lines.reduce((sum, l) => {
      const item = items.find((it) => it.id === l.itemId);
      const isTaxable = (fromOrder || (orderMode && l.taxCodeIds !== undefined)) ? selectedTaxIds(l).length > 0 : !!item?.taxCodeId;
      return isTaxable ? sum + Number(l.qty || 0) * Number(l.rate || 0) : sum;
    }, 0);
  }, [lines, items, fromOrder, orderMode]);

  const nonTaxableAmount = React.useMemo(() => {
    return lines.reduce((sum, l) => {
      const item = items.find((it) => it.id === l.itemId);
      const isTaxable = !!item?.taxCodeId;
      return !isTaxable ? sum + Number(l.qty || 0) * Number(l.rate || 0) : sum;
    }, 0);
  }, [lines, items, fromOrder, orderMode]);

  const otherSundryTotal = React.useMemo(() => {
    return billSundryComputed.rows
      .filter((r) => r.id !== "vat" && r.id !== "discount" && !(fromOrder && ["vat", "discount"].includes(r.name.toLowerCase())))
      .reduce((sum, r) => sum + (r.type === "add" ? r.amount : -r.amount), 0);
  }, [billSundryComputed, fromOrder]);

  function selectedTaxIds(line: Line) {
    if (/exempt|non.?vat|out.?of.?scope/i.test(form.salesType)) return [];
    const item = items.find((entry) => entry.id === line.itemId);
    const assigned = item?.taxCodeIds?.length ? item.taxCodeIds : item?.taxCodeId ? [item.taxCodeId] : [];
    if (line.taxCodeIds?.length) return line.taxCodeIds.filter((id) => assigned.includes(id) && taxCodes.some((code) => code.id === id));
    if (companyTaxStatus === "vat_registered" && /vat(?:\s*13|_13)/i.test(form.salesType)) {
      const vat13 = taxCodes.find((code) => Math.abs(Number(code.rate) - 13) < 0.01);
      if (vat13) return [vat13.id];
    }
    return assigned.filter((id) => taxCodes.some((code) => code.id === id));
  }
  const vatDateEligible = companyTaxStatus === "vat_registered" && Boolean(form.invoiceDate.ad) &&
    (!companyVatEffectiveDate || Date.parse(form.invoiceDate.ad) >= Date.parse(companyVatEffectiveDate));
  const taxesEmitted = lines.map((line) => vatDateEligible
    ? lineTaxes(Number(line.qty) * Number(line.rate), taxCodes.filter((code) => selectedTaxIds(line).includes(code.id)))
    : { vat: 0, added: 0 });
  const itemTax = taxesEmitted.reduce((sum, line) => sum + line.vat, 0);
  const total = itemsSubtotal + billSundryComputed.net + taxesEmitted.reduce((sum, line) => sum + line.added, 0);

  const updateLine = (idx: number, patch: Partial<Line>) => {
    if (patch.itemId) {
      const item = items.find(it => it.id === patch.itemId);
      if (item) {
        patch.unit = item.unit || "";
        patch.warehouseId = inventorySettings?.defaultWarehouseId || "";
        patch.binId = "";
        patch.batchNo = "";
        patch.lotNo = "";
        patch.expiryDate = "";
        patch.expiryDateBs = "";
        patch.serialText = "";
        patch.taxCodeIds = undefined;
        patch.taxRate = undefined;
      }
    }
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const [pendingFocusIndex, setPendingFocusIndex] = React.useState<number | null>(null);

  const addLine = () => {
    setLines((prev) => {
      setPendingFocusIndex(prev.length);
      return [...prev, { itemId: "", qty: "", rate: "", unit: "", warehouseId: inventorySettings?.defaultWarehouseId || "" }];
    });
  };

  React.useEffect(() => {
    if (pendingFocusIndex !== null && lines[pendingFocusIndex]) {
      // Small timeout to ensure the DOM element is rendered and associated with the ref
      const timer = setTimeout(() => {
        safeFocus(rowRefs.current.select[pendingFocusIndex]);
        setPendingFocusIndex(null);
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [lines, pendingFocusIndex]);

  const removeLine = (idx: number) => setLines((prev) => prev.filter((_, i) => i !== idx));

  const updateSundry = (id: string, patch: Partial<BillSundryRow>) =>
    setBillSundries((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const addSundry = () =>
    setBillSundries((prev) => [
      ...prev,
      { id: crypto.randomUUID(), name: "", type: "add", ratePct: "0" },
    ]);

  const removeSundry = (id: string) => setBillSundries((prev) => prev.filter((r) => r.id !== id));

  const buildPayload = (allowIncomplete = false) => {
    if (quotationMode) {
      if (!allowIncomplete && !form.partyId) throw new Error("Customer is required.");
      if (allowIncomplete && lines.some((line) => (line.itemId || line.qty.trim() || line.rate.trim()) &&
        (!line.itemId || !Number.isFinite(Number(line.qty)) || Number(line.qty) <= 0 ||
          !line.rate.trim() || !Number.isFinite(Number(line.rate)) || Number(line.rate) < 0))) {
        throw new Error("Complete or remove the partially entered quotation line before saving; the current API cannot store incomplete lines.");
      }
      const quotationItems = lines.filter(l => l.itemId).flatMap((l, idx) => {
        const qty = Number(l.qty), rate = Number(l.rate);
        if (allowIncomplete && (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(rate) || rate < 0)) return [];
        if (!Number.isFinite(qty) || qty <= 0) throw new Error(`Line ${idx + 1}: Quantity must be greater than zero.`);
        if (!Number.isFinite(rate) || rate < 0) throw new Error(`Line ${idx + 1}: Rate is required.`);
        return [{ itemId: l.itemId, description: l.description || undefined, qty, rate, taxCodeId: l.taxCodeIds?.[0] }];
      });
      if (!allowIncomplete && !quotationItems.length) throw new Error("Add at least one item line.");
      const payload = {
        ...(form.partyId ? { partyId: form.partyId } : {}),
        quotationDate: form.invoiceDate.ad || undefined,
        quotationDateBs: form.invoiceDate.bs || undefined,
        expiryDate: form.dueDate.ad || undefined,
        expiryDateBs: form.dueDate.bs || undefined,
        referenceNo: form.referenceNo || undefined,
        salesType: form.salesType,
        memo: form.memo || undefined,
        notes: form.notes || undefined,
        terms: form.termsOverrideEnabled ? form.termsText : undefined,
        items: quotationItems,
        sundries: billSundryComputed.rows.filter(r => r.id !== "vat" && Math.abs(r.amount) > 0.01).map(r => ({ billSundryId: r.sundryId, name: r.name, type: r.type, rate: Number(r.ratePct) || null, amount: r.amount })),
      } as unknown as QuotationInput;
      return payload;
    }
    if (!allowIncomplete && (!form.partyId || !form.receivableAccountId)) {
      throw new Error("Customer and receivable account are required.");
    }
    if (allowIncomplete && lines.some((line) => (line.itemId || line.qty.trim() || line.rate.trim()) &&
      (!line.itemId || !Number.isFinite(Number(line.qty)) || Number(line.qty) <= 0 ||
        !line.rate.trim() || !Number.isFinite(Number(line.rate)) || Number(line.rate) < 0))) {
      throw new Error("Complete or remove the partially entered invoice line before saving; the current API cannot store incomplete lines.");
    }
    const payloadItems = lines
      .filter((l) => l.itemId)
      .flatMap((l, idx) => {
        const qty = Number(l.qty);
        const rate = Number(l.rate);

        if (allowIncomplete && (isNaN(qty) || qty <= 0 || !l.rate.trim() || !Number.isFinite(rate) || rate < 0)) return [];
        if (isNaN(qty) || qty <= 0) {
          throw new Error(`Line ${idx + 1}: Quantity must be greater than zero.`);
        }
        if (!l.rate.trim() || !Number.isFinite(rate) || (fromOrder ? rate < 0 : rate <= 0)) {
          throw new Error(`Line ${idx + 1}: Rate is required and must be greater than zero.`);
        }

        const item = items.find(i => i.id === l.itemId);
        const tracksStock = Boolean(
          item && item.type !== "services" && item.trackInventory !== false && inventorySettings?.inventoryTrackingEnabled
        );
        if (!allowIncomplete && tracksStock && !inventorySettings?.allowNegativeStock && qty > Number(item?.stock ?? 0)) {
          throw new Error(`Line ${idx + 1}: Quantity exceeds available stock (${item?.stock ?? 0}).`);
        }
        const tracked = !form.stockDispatchId && item && item.type !== "services" && item.trackInventory !== false && inventorySettings?.inventoryTrackingEnabled;
        const serialNumbers = (l.serialText || "")
          .split(/[\n,]+/)
          .map((serial) => serial.trim())
          .filter(Boolean);
        if (!allowIncomplete && tracked && inventorySettings?.requireWarehouseOnMovements && !l.warehouseId && !inventorySettings.defaultWarehouseId && !form.stockDispatchId) {
          throw new Error(`Line ${idx + 1}: Warehouse is required.`);
        }
        if (!allowIncomplete && tracked && item?.tracksBatch && !l.batchNo?.trim()) {
          throw new Error(`Line ${idx + 1}: Batch number is required.`);
        }
        if (!allowIncomplete && tracked && item?.tracksLot && !l.lotNo?.trim()) {
          throw new Error(`Line ${idx + 1}: Lot number is required.`);
        }
        if (!allowIncomplete && tracked && item?.tracksExpiry && !l.expiryDate && !l.expiryDateBs) {
          throw new Error(`Line ${idx + 1}: Expiry date is required.`);
        }
        if (!allowIncomplete && tracked && item?.isSerialized && serialNumbers.length !== qty) {
          throw new Error(`Line ${idx + 1}: Enter ${qty} serial number(s).`);
        }

        return [{
          itemId: l.itemId,
          taxCodeIds: selectedTaxIds(l),
          qty,
          rate,
          description: l.description || undefined,
          warehouseId: l.warehouseId || undefined,
          binId: l.binId || undefined,
          batchNo: l.batchNo?.trim() || undefined,
          lotNo: l.lotNo?.trim() || undefined,
          expiryDate: l.expiryDate || undefined,
          expiryDateBs: l.expiryDateBs || undefined,
          serialNumbers: serialNumbers.length ? serialNumbers : undefined,
        }];
      });

    if (!allowIncomplete && !payloadItems.length) throw new Error("Add at least one item line.");

    return {
      type: "sales" as const,
      ...(form.partyId ? { partyId: form.partyId } : {}),
      date: form.invoiceDate.ad || undefined,
      dateBs: form.invoiceDate.bs || undefined,
      dueDate: form.dueDate.ad || undefined,
      dueDateBs: form.dueDate.bs || undefined,
      ...(form.receivableAccountId ? { receivableAccountId: form.receivableAccountId } : {}),
      paymentMethodId: form.paymentMethodId || undefined,
      saleTypeId: form.saleTypeId || undefined,
      supplyType: form.supplyType,
      supplyEvidenceReference: form.supplyType === "export" ? form.supplyEvidenceReference.trim() : undefined,
      salesType: form.salesType,
      memo: form.memo || undefined,
      additionalNote: form.notes || undefined,
      termsText: form.termsOverrideEnabled ? form.termsText : undefined,
      referenceNo: form.referenceNo || undefined,
      stockDispatchId: form.stockDispatchId || undefined,
      items: payloadItems,
      sundries: billSundryComputed.rows.filter(r => r.id !== "vat").map(r => ({
        billSundryId: r.sundryId,
        name: r.name,
        type: r.type,
        rate: Number(r.ratePct) || null,
        amount: r.amount
      })).filter(s => Math.abs(s.amount) > 0.01)
    };
  };

  const saveOrder = async (confirm: boolean) => {
    if (orderRequest.current || !isEditMode) return false;
    orderRequest.current = true;
    const setBusy = confirm ? setSending : setLoading;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      if (confirm && !form.partyId) throw new Error("Select a customer.");
      if (!form.invoiceDate.ad && !form.invoiceDate.bs) throw new Error("Enter the order date.");
      if (confirm && lines.some(line => !line.itemId && !line.description && (line.qty.trim() || line.rate.trim()))) {
        throw new Error("Select an item for each line with a quantity or rate.");
      }
      const orderItems = lines.filter(line => confirm
        ? line.itemId || line.description
        : line.itemId && Number(line.qty) > 0 && line.rate.trim() && Number.isFinite(Number(line.rate)) && Number(line.rate) >= 0);
      if (!confirm && lines.some((line) => (line.itemId || line.description || line.qty.trim() || line.rate.trim()) &&
        (!line.itemId || !Number.isFinite(Number(line.qty)) || Number(line.qty) <= 0 ||
          !line.rate.trim() || !Number.isFinite(Number(line.rate)) || Number(line.rate) < 0))) {
        throw new Error("Complete or remove the partially entered order line before saving; the current API cannot store incomplete lines.");
      }
      if (confirm && !orderItems.length) throw new Error("Add at least one item.");
      const items: SalesOrderInput["items"] = orderItems.map((line, index) => {
        const qty = Number(line.qty);
        const rate = Number(line.rate);
        if (!Number.isFinite(qty) || qty <= 0) throw new Error(`Line ${index + 1}: Enter a quantity greater than zero.`);
        if (!line.rate.trim() || !Number.isFinite(rate) || rate < 0) throw new Error(`Line ${index + 1}: Enter a rate of zero or greater.`);
        const serialNumbers = (line.serialText ?? "").split(/[\n,]+/).map(serial => serial.trim()).filter(Boolean);
        if (serialNumbers.length && serialNumbers.length !== qty) throw new Error(`Line ${index + 1}: Enter ${qty} serial numbers.`);
        return {
          itemId: line.itemId || undefined,
          description: line.description || undefined,
          qty,
          rate,
          taxCodeId: selectedTaxIds(line)[0],
          warehouseId: line.warehouseId || undefined,
          binId: line.binId || undefined,
          batchNo: line.batchNo?.trim() || undefined,
          lotNo: line.lotNo?.trim() || undefined,
          expiryDate: line.expiryDate || undefined,
          expiryDateBs: line.expiryDateBs || undefined,
          serialNumbers,
        };
      });
      const payload = {
        status: confirm || invoiceStatus === "open" ? "open" : "draft",
        ...(form.partyId ? { partyId: form.partyId } : {}),
        orderDate: form.invoiceDate.ad || undefined,
        orderDateBs: form.invoiceDate.bs || undefined,
        expectedDelivery: form.dueDate.ad || undefined,
        expectedDeliveryBs: form.dueDate.bs || undefined,
        dueDate: form.orderDueDate.ad || undefined,
        dueDateBs: form.orderDueDate.bs || undefined,
        customerPoRef: form.referenceNo || undefined,
        paymentMethodId: form.paymentMethodId || null,
        saleTypeId: form.saleTypeId || null,
        memo: form.memo || undefined,
        notes: form.notes || undefined,
        terms: form.termsOverrideEnabled ? form.termsText : undefined,
        items,
        sundries: billSundryComputed.rows
          .filter(row => row.id !== "vat" && Math.abs(row.amount) >= 0.01)
          .map(row => ({
            billSundryId: row.sundryId,
            name: row.name.trim(),
            type: row.type,
            rate: Number(row.ratePct) || null,
            amount: row.amount
          })),
      } as SalesOrderInput;
      if (payload.sundries?.some(row => !row.name)) throw new Error("Select a bill sundry for each adjustment.");
      let saved: any;
      if (orderId) {
        saved = await updateSalesOrder(orderId, payload);
      } else {
        const fingerprint = JSON.stringify(payload);
        if (orderCreateKey.current?.fingerprint !== fingerprint) {
          orderCreateKey.current = { fingerprint, key: crypto.randomUUID() };
        }
        try {
          saved = await createSalesOrder(payload, orderCreateKey.current.key);
        } catch (err: any) {
          if (err?.status === 409) throw new Error("Idempotency conflict: this key was reused for a changed sales order. Start a new operation.");
          if (err?.status === 400) throw new Error(err.message || "A valid Idempotency-Key is required.");
          throw err;
        }
        orderCreateKey.current = null;
      }
      const id = saved?.id;
      if (!id) throw new Error("The saved order could not be opened.");
      setInvoiceStatus(saved.status);
      setForm(current => ({ ...current, invoiceNoDisplay: saved.orderNo ?? current.invoiceNoDisplay }));
      setOrderEditable(true);
      setOrderLoaded(true);
      setIsEditMode(false);
      setSuccess(confirm ? `Confirmed ${saved.orderNo || "sales order"}.` : `Saved ${saved.orderNo || "sales order"}.`);
      window.lekhalyUnsavedChanges?.clear();
      if (!orderId) router.replace(`/sales-orders/create?id=${id}`);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save the sales order.");
      return false;
    } finally {
      orderRequest.current = false;
      setBusy(false);
    }
  };

  const openOrderInvoice = async () => {
    if (!orderId || orderRequest.current) return;
    orderRequest.current = true;
    setSending(true);
    setError(null);
    try {
      const invoice = linkedInvoice ?? await convertToInvoice(orderId);
      if (!invoice?.id) throw new Error("The invoice could not be opened.");
      router.push(invoice.status === "draft"
        ? `/sales/create?id=${invoice.id}&edit=1`
        : `/sales/${invoice.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create the invoice.");
    } finally {
      orderRequest.current = false;
      setSending(false);
    }
  };

  const onSave = async () => {
    if (loading) return false;
    if (orderMode) return saveOrder(false);
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const editId = searchParams.get("id");
      let res: any;
      if (quotationMode) {
        if (editId) {
          res = await updateQuotation(editId, buildPayload(true) as QuotationInput);
        } else {
          const payload = buildPayload(true) as QuotationInput;
          const fingerprint = JSON.stringify(payload);
          if (quotationCreateKey.current?.fingerprint !== fingerprint) {
            quotationCreateKey.current = { fingerprint, key: crypto.randomUUID() };
          }
          try {
            res = await createQuotation(payload, quotationCreateKey.current.key);
          } catch (err: any) {
            if (err?.status === 409) throw new Error("Idempotency conflict: this key was reused for a changed quotation. Start a new operation.");
            if (err?.status === 400) throw new Error(err.message || "A valid Idempotency-Key is required.");
            throw err;
          }
          quotationCreateKey.current = null;
        }
      } else if (editId) {
        res = await updateInvoiceDraft(editId, buildPayload(true) as any);
      } else {
        res = await createInvoiceDraft(buildPayload(true) as any);
      }
      if (isOfflineQueuedResponse(res)) {
        throw new Error(res.message);
      }
      const id = res?.id ?? res?.invoiceId ?? res?.data?.id;
      if (!id) throw new Error("The draft could not be saved.");
      setSuccess(id ? `Saved draft: ${id}` : "Saved draft.");
      window.lekhalyUnsavedChanges?.clear();
      if (!editId && id) {
        router.replace(quotationMode ? `/quotations/create?id=${id}` : `/sales/create?id=${id}`);
      }
      return true;
    } catch (e: any) {
      setError(e?.message ?? "Something went wrong.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  useRegisterUnsavedChangesDraft(onSave);

  const onPost = async () => {
    if (orderMode) return saveOrder(true);
    if (quotationMode) {
      const editId = searchParams.get("id");
      let savedId: string | undefined;
      setError(null);
      setSuccess(null);
      setSending(true);
      try {
        const payload = buildPayload(false) as QuotationInput;
        let saved: any;
        if (editId) {
          saved = await updateQuotation(editId, payload);
        } else {
          const fingerprint = JSON.stringify(payload);
          if (quotationCreateKey.current?.fingerprint !== fingerprint) {
            quotationCreateKey.current = { fingerprint, key: crypto.randomUUID() };
          }
          try {
            saved = await createQuotation(payload, quotationCreateKey.current.key);
          } catch (err: any) {
            if (err?.status === 409) throw new Error("Idempotency conflict: this key was reused for a changed quotation. Start a new operation.");
            if (err?.status === 400) throw new Error(err.message || "A valid Idempotency-Key is required.");
            throw err;
          }
          quotationCreateKey.current = null;
        }
        const id = saved?.id ?? saved?.data?.id ?? editId;
        if (!id) throw new Error("The quotation could not be saved before posting.");
        savedId = id;
        const posted = await updateQuotationStatus(id, "sent");
        if (!editId) router.replace(`/quotations/create?id=${id}`);
        setInvoiceStatus(posted?.status ?? "sent");
        setForm(current => ({ ...current, invoiceNoDisplay: posted?.quotationNo ?? saved?.quotationNo ?? current.invoiceNoDisplay }));
        setIsEditMode(false);
        window.lekhalyUnsavedChanges?.clear();
        setSuccess(`Quotation posted successfully: ${posted?.quotationNo ?? saved?.quotationNo ?? id}`);
      } catch (e: any) {
        if (!editId && savedId) router.replace(`/quotations/create?id=${savedId}`);
        setError(e?.message ?? "Unable to post the quotation.");
      } finally {
        setSending(false);
      }
      return;
    }
    setError(null);
    setSuccess(null);
    setSending(true);
    try {
      if (!form.paymentMethodId) throw new Error("Please select a payment method before posting.");
      const editId = searchParams.get("id");
      const payload = buildPayload() as any;
      assertImportedGoodsHs(payload.items ?? [], items);
      let res: any;
      if (editId) {
        res = await updateInvoiceDraft(editId, payload);
      } else {
        res = await createInvoiceDraft(payload);
      }
      if (isOfflineQueuedResponse(res)) {
        setError("Offline mode: draft saved to local storage. Go online to sync it with the server before posting.");
        return;
      }
      const id = res?.id ?? res?.invoiceId ?? res?.data?.id ?? editId;
      if (!id) throw new Error("Failed to save draft before posting.");

      await postInvoice(id);
      setSuccess(`Invoice posted successfully: ${id}`);
      setTimeout(() => router.push("/sales"), 1500);
    } catch (e: any) {
      setError(e?.message ?? "Something went wrong.");
    } finally {
      setSending(false);
    }
  };

  const onPreview = () => window.print();
  const onPrint = () => window.print();
  const onPrintPreview = () => window.print();

  // Ã¢Å“â€¦ Early return AFTER all hooks are declared
  if (!mounted) return <div className="min-h-screen" />;

  return (
    <div className="space-y-6" style={salesAccent[mode]} onPaste={isEditMode ? handlePaste : undefined}>
      <div className="rounded-[28px] border bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        {/* Hover-dropdown back button Ã¢â‚¬â€ same pattern as PageHeader */}
        <SalesBackButton router={router} orderMode={orderMode} quotationMode={quotationMode} />

        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[rgb(var(--sales-accent-600))] text-white shadow-xl shadow-[rgb(var(--sales-accent-500)/0.2)]">
              {quotationMode ? <ClipboardPenLine className="h-6 w-6" /> : orderMode ? <ClipboardCheck className="h-6 w-6" /> : <TrendingUp className="h-6 w-6" />}
            </div>
            <div>
              <h1 className="text-2xl font-bold italic tracking-tight text-slate-900 dark:text-slate-100">
                {documentId ? `${isEditMode ? "Edit" : "View"} ${documentName}` : `Create New ${documentName}`}
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5 font-medium">
                {searchParams.get("id")
                  ? `${invoiceStatus ? `Status: ${invoiceStatus.charAt(0).toUpperCase() + invoiceStatus.slice(1)}. ` : ""}${isEditMode ? "Modify the details below." : orderMode && !orderEditable ? "" : "Click Edit to modify this document."}`
                  : `Fill in the details below to create a new ${documentName.toLowerCase()}.`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {!isEditMode && documentId && (!orderMode || orderEditable) ? (
              <Button
                onClick={() => setIsEditMode(true)}
                className="rounded-2xl bg-[rgb(var(--sales-accent-600))] hover:bg-[rgb(var(--sales-accent-700))] text-white shadow-xl shadow-[rgb(var(--sales-accent-500)/0.2)] h-11 px-8 font-black text-xs uppercase tracking-widest transition-all active:scale-95 border-none"
              >
                <svg className="mr-2 h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 0 002 2h11a2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                Edit
              </Button>
            ) : null}
          </div>
        </div>

        {/* Alerts */}
        <div className="mb-4 grid gap-3">
          {error ? (
            <div className="rounded-xl border border-red-600/30 bg-red-600/10 px-3 py-2 text-sm text-red-700 whitespace-pre-line">
              {error}
            </div>
          ) : null}
          {success ? (
            <div className="rounded-xl border border-[rgb(var(--sales-accent-600)/0.3)] bg-[rgb(var(--sales-accent-600)/0.1)] px-3 py-2 text-sm text-[color:rgb(var(--sales-accent-700))]">
              {success}
            </div>
          ) : null}
        </div>

        {/* Top area */}
        <section className="relative mb-6">
          <div className="absolute right-0 top-0 hidden w-[260px] flex-col gap-3 lg:flex">
            <DualDateInput
              ref={invoiceDateRef}
              label={quotationMode ? "Quotation Date" : orderMode ? "Order Date" : "Invoice Date"}
              value={form.invoiceDate}
              accentColor={calendarAccent}
              onChange={(next) => setForm((f) => {
                const customer = parties.find((party) => party.id === f.partyId);
                const due = !orderMode && !quotationMode ? addCreditDays(next.ad, customer?.creditDays) : "";
                return { ...f, invoiceDate: next, ...(due ? { dueDate: { ad: due, bs: "" } } : {}) };
              })}
              onEnterNext={() => safeFocus(dueDateRef.current)}
              disabled={!isEditMode || (!orderMode && !!invoiceStatus && invoiceStatus !== "draft")}
            />
            <DualDateInput
              ref={dueDateRef}
              label={orderMode ? "Expected Delivery" : "Due Date"}
              value={form.dueDate}
              accentColor={calendarAccent}
              onChange={(next) => setForm((f) => ({ ...f, dueDate: next }))}
              onEnterNext={() => safeFocus(paymentMethodRef.current)}
              disabled={!isEditMode}
            />
            {orderMode && <DualDateInput
              label="Due Date (optional)"
              value={form.orderDueDate}
              accentColor={calendarAccent}
              onChange={(next) => setForm((f) => ({ ...f, orderDueDate: next }))}
              disabled={!isEditMode}
            />}
          </div>

          <div className="grid gap-6 lg:grid-cols-12 lg:pr-[300px]">
            <div className="lg:col-span-4 space-y-3">
              <label className="space-y-1 text-sm">
                <span className="text-xs text-muted-foreground">{quotationMode ? "Quotation No." : orderMode ? "Order No." : "Invoice No."}</span>
                <Input
                  ref={invoiceNoRef}
                  value={isEditModeFromQuery ? (form.invoiceNoDisplay || "System generated") : (form.invoiceNoDisplay || nextInvoicePreview)}
                  onChange={(e) => setForm((f) => ({ ...f, invoiceNoDisplay: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      safeFocus(paymentMethodRef.current);
                    }
                  }}
                  placeholder="Auto-generated"
                  className="h-11 rounded-2xl bg-slate-50/60 dark:bg-slate-900/60"
                  disabled={true}
                />
              </label>

              <label className="space-y-1 text-sm">
                <span className="text-xs text-muted-foreground">Reference No.</span>
                <Input
                  ref={referenceNoRef}
                  value={form.referenceNo}
                  onChange={(e) => setForm((f) => ({ ...f, referenceNo: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      customerSelectRef.current?.focus();
                    }
                  }}
                  placeholder="Enter reference (optional)"
                  className="h-11 rounded-2xl bg-slate-50/60 dark:bg-slate-900/60"
                  disabled={!isEditMode}
                />
              </label>
            </div>

            <div className="lg:col-span-8 flex items-start lg:justify-center">
              <div className="w-full max-w-[520px]">
                <div className="text-xs text-muted-foreground">Payment method {!orderMode && <span className="text-red-500">*</span>}</div>
                <div className="relative">
                  <SearchableSelect
                    buttonRef={paymentMethodRef}
                    placeholder="Select payment methodÃ¢â‚¬Â¦"
                    valueId={form.paymentMethodId}
                    onChange={(id, opt) => setForm((f) => ({ ...f, paymentMethodId: id, paymentMethod: opt?.name }))}
                    options={paymentMethods}
                    className="mt-2"
                    buttonClassName={cn(
                      "h-11 rounded-2xl bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700",
                      isEditMode ? "pr-[160px]" : "pr-4"
                    )}
                    disabled={!isEditMode}
                    onEnterNext={() => safeFocus(memoRef.current)}
                    onAdd={() => setAddPaymentMethodOpen(true)}
                  />
                  {isEditMode && (
                    <Button
                      type="button"
                      onClick={() => setAddPaymentMethodOpen(true)}
                      className="absolute right-2 top-[calc(50%+4px)] -translate-y-1/2 h-7 rounded-full px-3 text-[10px] bg-[rgb(var(--sales-accent-600))] text-white border-none hover:bg-[rgb(var(--sales-accent-700))] shadow-sm transition-all active:scale-95"
                    >
                      <Plus className="mr-1.5 h-3 w-3" />
                      Add Payment Method
                    </Button>
                  )}
                </div>

                <div className="mt-4">
                  <div className="text-xs text-muted-foreground">Memo / Remarks</div>
                  <Input
                    ref={memoRef}
                    value={form.memo}
                    onChange={(e) => setForm((f) => ({ ...f, memo: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        safeFocus(salesTypeRef.current);
                      }
                    }}
                    placeholder="Brief description of sales"
                    className="mt-2 h-11 rounded-2xl bg-white dark:bg-slate-900 border-slate-200 dark:border-zinc-700"
                    disabled={!isEditMode}
                  />
                </div>

                <div className="mt-4">
                  <div className="text-xs text-muted-foreground">{quotationMode ? "Quotation Type" : "Sales Type"} <span className="text-red-500">*</span></div>
                  <div className="relative">
                    <SearchableSelect
                      buttonRef={salesTypeRef}
                      placeholder="Select sales typeÃ¢â‚¬Â¦"
                      valueId={form.saleTypeId}
                      onChange={(id, opt) => setForm((f) => ({ ...f, saleTypeId: id, salesType: opt?.name }))}
                      options={availableSaleTypes}
                      className="mt-2"
                      buttonClassName={cn(
                        "h-11 rounded-2xl bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700",
                        (!form.saleTypeId && isEditMode) ? "pr-[80px]" : "pr-4"
                      )}
                      disabled={!isEditMode}
                      onEnterNext={() => safeFocus(referenceNoRef.current)}
                      onAdd={() => setAddSaleTypeOpen(true)}
                    />
                    {!form.saleTypeId && isEditMode && (
                      <Button
                        type="button"
                        onClick={() => setAddSaleTypeOpen(true)}
                        className="absolute right-2 top-[calc(50%+4px)] -translate-y-1/2 h-7 rounded-full px-3 text-[10px] bg-[rgb(var(--sales-accent-600))] text-white border-none hover:bg-[rgb(var(--sales-accent-700))] shadow-sm transition-all active:scale-95"
                      >
                        <Plus className="mr-1.5 h-3 w-3" />
                        New
                      </Button>
                    )}
                  </div>
                </div>
                {!quotationMode && !orderMode ? <div className="mt-4 space-y-3">
                  <label className="block space-y-1 text-xs text-muted-foreground">Supply type
                    <select value={form.supplyType} disabled={!isEditMode} onChange={(event) => setForm((current) => ({ ...current, supplyType: event.target.value as "domestic" | "export", supplyEvidenceReference: event.target.value === "export" ? current.supplyEvidenceReference : "" }))} className="h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm text-foreground dark:border-zinc-700 dark:bg-zinc-900">
                      <option value="domestic">Domestic supply</option><option value="export" disabled>Export supply (unavailable)</option>
                    </select>
                  </label>
                  {form.supplyType === "export" ? <p className="text-xs text-amber-700 dark:text-amber-300">This saved export draft cannot be edited or posted until an eligibility and evidence workflow is available. A free-text reference does not establish zero-rating eligibility.</p> : null}
                </div> : null}
              </div>
            </div>

            <div className="grid gap-3 lg:hidden sm:grid-cols-2">
              <DualDateInput
                label={quotationMode ? "Quotation Date" : orderMode ? "Order Date" : "Invoice Date"}
                value={form.invoiceDate}
                accentColor={calendarAccent}
                onChange={(next) => setForm((f) => {
                  const customer = parties.find((party) => party.id === f.partyId);
                  const due = !orderMode && !quotationMode ? addCreditDays(next.ad, customer?.creditDays) : "";
                  return { ...f, invoiceDate: next, ...(due ? { dueDate: { ad: due, bs: "" } } : {}) };
                })}
                onEnterNext={() => safeFocus(dueDateRef.current)}
                disabled={!isEditMode}
              />
              <DualDateInput
                label={orderMode ? "Expected Delivery" : "Due Date"}
                value={form.dueDate}
                accentColor={calendarAccent}
                onChange={(next) => setForm((f) => ({ ...f, dueDate: next }))}
                onEnterNext={() => safeFocus(paymentMethodRef.current)}
                disabled={!isEditMode}
              />
              {orderMode && <DualDateInput
                label="Due Date (optional)"
                value={form.orderDueDate}
                accentColor={calendarAccent}
                onChange={(next) => setForm((f) => ({ ...f, orderDueDate: next }))}
                disabled={!isEditMode}
              />}
            </div>
          </div>
        </section>

        {/* Customer */}
        <section className="mb-6">
          <div className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Customer</div>

          <div className="relative max-w-[980px]">
            <SearchableSelect<PartyRecord>
              buttonRef={customerSelectRef}
              placeholder="Search customerÃ¢â‚¬Â¦"
              valueId={form.partyId}
              onChange={(id) => setForm((f) => {
                const customer = parties.find((party) => party.id === id);
                const due = !orderMode && !quotationMode ? addCreditDays(f.invoiceDate.ad, customer?.creditDays) : "";
                return { ...f, partyId: id, ...(due ? { dueDate: { ad: due, bs: "" } } : {}) };
              })}
              options={parties}
              getLabel={(p) => p.name}
              leftIcon={<Search className="h-4 w-4" />}
              onEnterNext={() => safeFocus(rowRefs.current.select[0])}
              onKeyDownCustom={(e) => {
                if (e.key === "Enter" && e.shiftKey) {
                  e.preventDefault();
                  safeFocus(sundryRefs.current.select[0]);
                }
              }}
              buttonClassName={cn("h-12 rounded-2xl bg-white dark:bg-slate-900", isEditMode ? "pr-[160px]" : "pr-4")}
              disabled={!isEditMode}
              fallbackLabel={form.partyName}
              onAdd={() => setAddCustomerOpen(true)}
            />

            {isEditMode && (
              <Button
                type="button"
                onClick={() => setAddCustomerOpen(true)}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-10 rounded-full px-4 text-xs bg-[rgb(var(--sales-accent-600))] text-white hover:bg-[rgb(var(--sales-accent-700))] border-none shadow-lg shadow-[rgb(var(--sales-accent-500)/0.2)] transition-all active:scale-95 font-bold uppercase tracking-widest"
              >
                <Plus className="mr-2 h-3.5 w-3.5" />
                Add Customer
              </Button>
            )}
            {parties.find((party) => party.id === form.partyId) && (() => {
              const party = parties.find((entry) => entry.id === form.partyId)!;
              return <div className="mt-2 text-xs text-muted-foreground">
                {party.address || "Address not recorded"} Â· {party.taxRegistrationStatus?.replaceAll("_", " ") || "registration not classified"}
                {party.panNumber ? ` Â· PAN ${party.panNumber}` : ""}
                {party.vatNumber ? ` Â· VAT ${party.vatNumber}` : ""}
                {!party.panNumber && !party.vatNumber ? " Â· no tax number recorded" : ""}
                {party.creditDays ? ` Â· ${party.creditDays} credit days` : ""}
              </div>;
            })()}
          </div>
        </section>

        {/* Add Column */}
        <div className="mb-3 flex flex-col items-end gap-1.5">
          <Button
            ref={addLineButtonRef}
            type="button"
            onClick={addLine}
            disabled={!isEditMode}
            className="rounded-full bg-[rgb(var(--sales-accent-600))] text-white hover:bg-[rgb(var(--sales-accent-700))] shadow-sm transition-all active:scale-95 border-none"
          >
            <Plus className="mr-2 h-4 w-4" />
            Add Column
          </Button>
          <div className="text-[10px] text-muted-foreground italic pr-2">
            Tip: Press <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[9px] not-italic font-sans">Shift + Enter</kbd> to jump sundry column
          </div>
        </div>

        {/* Items Details */}
        <section className="mb-8 rounded-3xl border bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div><div className="text-sm font-semibold text-slate-800 dark:text-zinc-100">Items Details</div><p className="mt-1 text-xs text-muted-foreground">Choose a line type. Switch to add both inventory and service items to one invoice.</p></div>
            {!orderMode && !quotationMode && <div className="inline-flex rounded-xl border bg-muted/40 p-1" role="group" aria-label="Sales line type">
              <button type="button" aria-pressed={saleLineMode === "inventory"} disabled={!isEditMode} onClick={() => setSaleLineMode("inventory")} className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${saleLineMode === "inventory" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>Inventory item</button>
              <button type="button" aria-pressed={saleLineMode === "service"} disabled={!isEditMode} onClick={() => setSaleLineMode("service")} className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${saleLineMode === "service" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>Service item</button>
            </div>}
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/60 dark:border-zinc-800 dark:bg-zinc-900/30">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-100/70 dark:bg-zinc-900/40">
                  <tr>
                    <th className="w-[60px] px-4 py-3 text-left text-xs text-muted-foreground">S.No.</th>
                    <th className="w-[420px] min-w-[320px] px-4 py-3 text-left text-xs text-muted-foreground">Particulars</th>
                    <th className="w-[140px] px-4 py-3 text-left text-xs text-muted-foreground">Qty <span className="text-red-500">*</span></th>
                    <th className="w-[100px] px-4 py-3 text-left text-xs text-muted-foreground uppercase tracking-widest font-black">Unit</th>
                    <th className="w-[180px] px-4 py-3 text-left text-xs text-muted-foreground">Rate <span className="text-red-500">*</span></th>
                    <th className="w-[180px] px-4 py-3 text-right text-xs text-muted-foreground">Amount</th>
                    <th className="w-[70px] px-4 py-3 text-right text-xs text-muted-foreground" />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, idx) => {
                    const qty = Number(line.qty || 0);
                    const rate = Number(line.rate || 0);
                    const amt = qty * rate;
                    const selectedItem = items.find((it) => it.id === line.itemId);
                    const needsInventoryFields = Boolean(
                      inventorySettings?.inventoryTrackingEnabled &&
                      selectedItem &&
                      selectedItem.type !== "services" &&
                      selectedItem.trackInventory !== false &&
                      (
                        inventorySettings.warehousesEnabled ||
                        inventorySettings.batchTrackingEnabled ||
                        inventorySettings.lotTrackingEnabled ||
                        inventorySettings.expiryTrackingEnabled ||
                        inventorySettings.serialTrackingEnabled
                      )
                    );
                    const selectedWarehouse = warehouses.find((warehouse) => warehouse.id === line.warehouseId);
                    const bins = selectedWarehouse?.bins ?? [];
                    return (
                      <React.Fragment key={idx}>
                      <tr className="border-t border-slate-200/70 dark:border-zinc-800/60">
                        <td className="px-4 py-3 text-muted-foreground font-medium">{idx + 1}</td>
                        <td className="px-4 py-3">
                          <div className="relative">
                            <SearchableSelect<ItemRecord>
                              buttonRef={(el) => { rowRefs.current.select[idx] = el; }}
                              placeholder="Search itemÃ¢â‚¬Â¦"
                              valueId={line.itemId}
                              fallbackLabel={line.description}
                              onChange={(id, item) => {
                                updateLine(idx, {
                                  itemId: id,
                                  unit: item?.unit || "",
                                  rate: item?.salesPrice?.toString() || "",
                                  description: item ? `${item.name}${item.sku ? ` [${item.sku}]` : ""}` : ""
                                });
                              }}
                              options={items.filter((it) => it.id === line.itemId || (saleLineMode === "inventory" ? it.type !== "services" && it.trackInventory !== false : it.type === "services" || it.trackInventory === false))}
                              getLabel={(it) => `${it.name}${it.sku ? ` [${it.sku}]` : ""}`}
                              getDetail={(it) => `${it.sku || it.code ? (it.sku || it.code) + ' | ' : ''}${it.hsCode ? `HS code: ${it.hsCode} | ` : ''}Stock: ${it.stock ?? 0}`}
                              onEnterNext={() => safeFocus(rowRefs.current.qty[idx])}
                              leftIcon={<Search className="h-4 w-4" />}
                              disabled={!isEditMode || (!orderMode && !!invoiceStatus && invoiceStatus !== "draft")}
                              buttonClassName="h-11 rounded-2xl bg-white dark:bg-slate-900 pr-[100px]"
                              onAdd={() => { setActiveLineIdx(idx); setAddItemOpen(true); }}
                            />
                            {isEditMode && (
                              <Button
                                type="button"
                                onClick={() => { setActiveLineIdx(idx); setAddItemOpen(true); }}
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 rounded-xl px-3 text-[10px] font-medium bg-[rgb(var(--sales-accent-600))] text-white border-none hover:bg-[rgb(var(--sales-accent-700))] transition-all active:scale-95"
                              >
                                <Plus className="mr-1 h-3 w-3" /> Add Item
                              </Button>
                            )}
                            {line.description && (
                              <input
                                className="mt-1 w-full bg-transparent text-xs text-slate-500 placeholder:text-slate-300 outline-none"
                                placeholder="Custom description..."
                                value={line.description}
                                onChange={(e) => updateLine(idx, { description: e.target.value })}
                              />
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <Input
                            ref={(el) => { rowRefs.current.qty[idx] = el; }}
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.qty}
                            onChange={(e) => {
                              const val = e.target.value;
                              const currentItem = items.find(i => i.id === line.itemId);
                              const tracksStock = Boolean(
                                currentItem && currentItem.type !== "services" && currentItem.trackInventory !== false && inventorySettings?.inventoryTrackingEnabled
                              );
                              if (tracksStock && !inventorySettings?.allowNegativeStock && Number(val) > Number(currentItem?.stock ?? 0)) {
                                setLineErrors(prev => ({ ...prev, [idx]: { ...prev[idx], qty: "Exceeds stock" } }));
                              } else {
                                setLineErrors(prev => ({ ...prev, [idx]: { ...prev[idx], qty: undefined } }));
                              }
                              updateLine(idx, { qty: val });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "ArrowRight") {
                                e.preventDefault();
                                safeFocus(rowRefs.current.rate[idx]);
                              }
                              if (e.key === "ArrowLeft") {
                                e.preventDefault();
                                safeFocus(rowRefs.current.select[idx]);
                              }
                              if (e.key === "ArrowDown") {
                                e.preventDefault();
                                if (rowRefs.current.qty[idx + 1]) {
                                  safeFocus(rowRefs.current.qty[idx + 1]);
                                } else {
                                  safeFocus(sundryRefs.current.rate[0]);
                                }
                              }
                              if (e.key === "ArrowUp") {
                                e.preventDefault();
                                if (rowRefs.current.qty[idx - 1]) {
                                  safeFocus(rowRefs.current.qty[idx - 1]);
                                } else {
                                  safeFocus(rowRefs.current.select[idx]);
                                }
                              }
                              if (e.key === "Enter") {
                                if (e.shiftKey) {
                                  e.preventDefault();
                                  safeFocus(sundryRefs.current.rate[0]);
                                  return;
                                }
                                if (!line.qty || Number(line.qty) <= 0) {
                                  setLineErrors(prev => ({ ...prev, [idx]: { ...prev[idx], qty: "Required" } }));
                                  return;
                                }
                                e.preventDefault();
                                safeFocus(rowRefs.current.rate[idx]);
                              }
                            }}
                            onBlur={() => {
                              if (line.itemId && (!line.qty || Number(line.qty) <= 0)) {
                                setLineErrors(prev => ({ ...prev, [idx]: { ...prev[idx], qty: "Required" } }));
                              }
                            }}
                            className={cn(
                              "h-11 rounded-2xl bg-white text-center dark:bg-slate-900 transition-colors",
                              lineErrors[idx]?.qty && "border-red-500 focus:ring-red-200"
                            )}
                          />
                          {lineErrors[idx]?.qty && (
                            <div className="mt-1 text-[10px] text-red-500 font-medium text-center">
                              {lineErrors[idx].qty}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3">
                          <Input
                            value={line.unit || ""}
                            readOnly
                            className="h-11 rounded-2xl bg-slate-50 text-center text-xs font-bold text-slate-500 cursor-not-allowed dark:bg-zinc-900/50"
                            placeholder="Ã¢â‚¬â€"
                          />
                        </td>

                        <td className="px-4 py-3 align-top">
                          <Input
                            ref={(el) => { rowRefs.current.rate[idx] = el; }}
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.rate}
                            onChange={(e) => {
                              updateLine(idx, { rate: e.target.value });
                              setLineErrors(prev => ({ ...prev, [idx]: { ...prev[idx], rate: undefined } }));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "ArrowLeft") {
                                e.preventDefault();
                                safeFocus(rowRefs.current.qty[idx]);
                              }
                              if (e.key === "ArrowDown") {
                                e.preventDefault();
                                if (rowRefs.current.rate[idx + 1]) {
                                  safeFocus(rowRefs.current.rate[idx + 1]);
                                } else {
                                  safeFocus(sundryRefs.current.rate[0]);
                                }
                              }
                              if (e.key === "ArrowUp") {
                                e.preventDefault();
                                if (rowRefs.current.rate[idx - 1]) {
                                  safeFocus(rowRefs.current.rate[idx - 1]);
                                } else {
                                  safeFocus(rowRefs.current.qty[idx]);
                                }
                              }
                              if (e.key === "Enter") {
                                if (e.shiftKey) {
                                  e.preventDefault();
                                  safeFocus(sundryRefs.current.rate[0]);
                                  return;
                                }
                                if (!line.rate || Number(line.rate) <= 0) {
                                  setLineErrors(prev => ({ ...prev, [idx]: { ...prev[idx], rate: "Required" } }));
                                  return;
                                }
                                e.preventDefault();
                                if (rowRefs.current.select[idx + 1]) {
                                  safeFocus(rowRefs.current.select[idx + 1]);
                                } else {
                                  safeFocus(addLineButtonRef.current);
                                }
                              }
                            }}
                            onBlur={() => {
                              if (line.itemId && (!line.rate || Number(line.rate) <= 0)) {
                                setLineErrors(prev => ({ ...prev, [idx]: { ...prev[idx], rate: "Required" } }));
                              }
                            }}
                            className={cn(
                              "h-11 rounded-2xl bg-white text-center dark:bg-slate-900 transition-colors",
                              lineErrors[idx]?.rate && "border-red-500 focus:ring-red-200"
                            )}
                            placeholder="Rate"
                          />
                          {lineErrors[idx]?.rate && (
                            <div className="mt-1 text-[10px] text-red-500 font-medium text-center">
                              {lineErrors[idx].rate}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right font-semibold">
                          <MoneyText value={amt} />
                        {!quotationMode && line.itemId && <label className="mt-1 block text-xs text-muted-foreground">
                              Tax code
                              <select className="block w-full rounded border bg-background p-1" aria-label="Line tax code"
                                disabled={!isEditMode} value={selectedTaxIds(line).length > 1 ? "__multiple" : selectedTaxIds(line)[0] ?? ""}
                                onChange={(event) => updateLine(idx, { taxCodeIds: event.target.value ? [event.target.value] : [] })}>
                                <option value="">No VAT</option>
                                {selectedTaxIds(line).length > 1 && <option value="__multiple">Multiple configured codes</option>}
                                {taxCodes.filter((code) => {
                                  const item = items.find((entry) => entry.id === line.itemId);
                                  const assigned = item?.taxCodeIds?.length ? item.taxCodeIds : item?.taxCodeId ? [item.taxCodeId] : [];
                                  return assigned.includes(code.id);
                                }).map((code) => <option key={code.id} value={code.id}>{code.name} ({code.rate}%)</option>)}
                              </select>
                            </label>}
                          </td>

                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => removeLine(idx)}
                            className={cn(
                              "inline-flex h-10 w-10 items-center justify-center rounded-xl border text-red-600 hover:bg-red-50",
                              lines.length === 1 && "pointer-events-none opacity-50"
                            )}
                            title="Remove line"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                      {needsInventoryFields && (
                        <tr className="border-t border-slate-100 bg-slate-50/70 dark:border-zinc-800 dark:bg-zinc-900/40">
                          <td />
                          <td colSpan={6} className="px-4 py-3">
                            <div className="grid gap-3 md:grid-cols-6">
                              {inventorySettings?.warehousesEnabled && (
                                <select
                                  value={line.warehouseId || inventorySettings.defaultWarehouseId || ""}
                                  disabled={!isEditMode || (!orderMode && !!invoiceStatus && invoiceStatus !== "draft")}
                                  onChange={(event) => updateLine(idx, { warehouseId: event.target.value, binId: "" })}
                                  className="h-10 rounded-xl border bg-white px-3 text-xs dark:bg-slate-900"
                                >
                                  <option value="">Warehouse</option>
                                  {warehouses.map((warehouse) => (
                                    <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
                                  ))}
                                </select>
                              )}
                              {inventorySettings?.binsEnabled && (
                                <select
                                  value={line.binId || ""}
                                  disabled={!line.warehouseId || !isEditMode || (!orderMode && !!invoiceStatus && invoiceStatus !== "draft")}
                                  onChange={(event) => updateLine(idx, { binId: event.target.value })}
                                  className="h-10 rounded-xl border bg-white px-3 text-xs dark:bg-slate-900"
                                >
                                  <option value="">Bin</option>
                                  {bins.map((bin) => (
                                    <option key={bin.id} value={bin.id}>{bin.name}</option>
                                  ))}
                                </select>
                              )}
                              {inventorySettings?.batchTrackingEnabled && (
                                <Input disabled={!isEditMode} value={line.batchNo || ""} onChange={(e) => updateLine(idx, { batchNo: e.target.value })} placeholder={selectedItem?.tracksBatch ? "Batch Number *" : "Batch Number"} className="h-10 rounded-xl text-xs" />
                              )}
                              {inventorySettings?.lotTrackingEnabled && (
                                <Input disabled={!isEditMode} value={line.lotNo || ""} onChange={(e) => updateLine(idx, { lotNo: e.target.value })} placeholder={selectedItem?.tracksLot ? "Lot Number *" : "Lot Number"} className="h-10 rounded-xl text-xs" />
                              )}
                              {inventorySettings?.expiryTrackingEnabled && (
                                <Input disabled={!isEditMode} type="date" aria-label="Expiry Date" title="Expiry Date" value={line.expiryDate || ""} onChange={(e) => updateLine(idx, { expiryDate: e.target.value, expiryDateBs: e.target.value ? toBs(e.target.value) : "" })} className="h-10 rounded-xl text-xs" />
                              )}
                              {selectedItem?.isSerialized && inventorySettings?.serialTrackingEnabled && (
                                <textarea
                                  disabled={!isEditMode}
                                  value={line.serialText || ""}
                                  onChange={(event) => updateLine(idx, { serialText: event.target.value })}
                                  placeholder="Serial numbers"
                                  className="min-h-10 rounded-xl border bg-white px-3 py-2 text-xs dark:bg-slate-900 md:col-span-2"
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                      </React.Fragment>
                    );
                  })}

                  <tr className="border-t bg-slate-100/60 font-semibold dark:bg-zinc-900/40">
                    <td />
                    <td className="px-4 py-3 text-right">
                      Total
                    </td>
                    <td className="px-4 py-3 text-center">
                      {totalQty % 1 === 0 ? totalQty : totalQty.toFixed(2)}
                    </td>
                    <td />
                    <td className="px-4 py-3 text-center">
                      <MoneyText value={totalRate} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <MoneyText value={itemsSubtotal} />
                    </td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <div className="mb-4 flex flex-col items-end gap-2 text-right">
          <Button ref={addSundryButtonRef} type="button" onClick={addSundry} disabled={!isEditMode} className="rounded-full bg-[rgb(var(--sales-accent-600))] text-white hover:bg-[rgb(var(--sales-accent-700))] border-none">
            <Plus className="mr-2 h-4 w-4" />
            Add Sundry Column
          </Button>
        </div>

        {/* BILL SUNDRY */}
        <section className="mb-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
            <div className="mr-4 text-sm font-semibold text-slate-700 dark:text-slate-200">Bill Sundry Details</div>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-100/70 dark:bg-zinc-900/40">
                  <tr>
                    <th className="w-[70px] px-3 py-2 text-left text-xs text-muted-foreground">S.N.</th>
                    <th className="px-3 py-2 text-left text-xs text-muted-foreground">Bill Sundry</th>
                    <th className="w-[140px] px-3 py-2 text-right text-xs text-muted-foreground">@</th>
                    <th className="w-[200px] px-3 py-2 text-right text-xs text-muted-foreground">Amount ({ui.currencySymbol})</th>
                    <th className="w-[60px] px-3 py-2 text-right text-xs text-muted-foreground" />
                  </tr>
                </thead>

                <tbody>
                  {billSundryComputed.rows.map((r, i) => (
                    <tr key={r.id} className="border-t border-slate-200/70 dark:border-zinc-800/60">
                      <td className="px-3 py-2 text-muted-foreground">{i + 1}</td>
                      <td className="px-3 py-2">
                        <div className="relative">
                          <SearchableSelect<BillSundryRecord>
                            buttonRef={(el) => { sundryRefs.current.select[i] = el; }}
                            placeholder="Search sundryÃ¢â‚¬Â¦"
                            valueId={r.sundryId || ""}
                            fallbackLabel={r.name}
                            onChange={(id, opt) => {
                              if (opt) {
                                updateSundry(r.id, {
                                  sundryId: opt.id,
                                  name: opt.name,
                                  type: opt.type as any,
                                  ratePct: opt.rate?.toString() || "0"
                                });
                              } else {
                                updateSundry(r.id, { sundryId: id, name: "" });
                              }
                            }}
                            onKeyDownCustom={(e) => {
                              if (e.key === "Enter" && e.shiftKey) {
                                e.preventDefault();
                                safeFocus(termsRef.current);
                                return;
                              }
                              if (e.key === "ArrowRight") {
                                e.preventDefault();
                                safeFocus(sundryRefs.current.rate[i]);
                              }
                              if (e.key === "ArrowDown") {
                                e.preventDefault();
                                if (sundryRefs.current.select[i + 1]) {
                                  safeFocus(sundryRefs.current.select[i + 1]);
                                } else {
                                  safeFocus(termsRef.current);
                                }
                              }
                              if (e.key === "ArrowUp") {
                                e.preventDefault();
                                if (sundryRefs.current.select[i - 1]) {
                                  safeFocus(sundryRefs.current.select[i - 1]);
                                } else {
                                  const lastItemIdx = lines.length - 1;
                                  safeFocus(rowRefs.current.select[lastItemIdx]);
                                }
                              }
                            }}
                            onEnterNext={() => safeFocus(sundryRefs.current.rate[i])}
                            options={sundryOptions}
                            getLabel={(s) => s.name}
                            buttonClassName="h-10 rounded-xl pr-[110px]"
                            emptyText="No sundries found"
                            disabled={r.id === "vat" || r.id === "discount"}
                          />
                          {!r.sundryId && r.id !== "discount" && r.id !== "vat" && (
                            <Button
                              type="button"
                              onClick={() => {
                                setActiveSundryIdx(i);
                                setAddSundryOpen(true);
                              }}
                              className="absolute z-10 right-7 top-1/2 -translate-y-1/2 h-7 rounded-lg px-1.5 text-[10px] font-medium bg-[rgb(var(--sales-accent-600))] text-white hover:bg-[rgb(var(--sales-accent-700))] border-none"
                            >
                              <Plus className="h-3 w-3" />
                              Define New
                            </Button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Input
                            ref={(el) => { sundryRefs.current.rate[i] = el; }}
                            value={r.ratePct}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateSundry(r.id, {
                                ratePct: val,
                                isManual: false
                              });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "ArrowRight") {
                                e.preventDefault();
                                safeFocus(sundryRefs.current.amount[i]);
                              }
                              if (e.key === "ArrowLeft") {
                                e.preventDefault();
                                safeFocus(sundryRefs.current.select[i]);
                              }
                              if (e.key === "ArrowDown") {
                                e.preventDefault();
                                if (sundryRefs.current.rate[i + 1]) {
                                  safeFocus(sundryRefs.current.rate[i + 1]);
                                } else {
                                  safeFocus(termsRef.current);
                                }
                              }
                              if (e.key === "ArrowUp") {
                                e.preventDefault();
                                if (sundryRefs.current.rate[i - 1]) {
                                  safeFocus(sundryRefs.current.rate[i - 1]);
                                } else {
                                  const lastItemIdx = lines.length - 1;
                                  safeFocus(rowRefs.current.rate[lastItemIdx]);
                                }
                              }
                              if (e.key === "Enter") {
                                if (e.shiftKey) {
                                  e.preventDefault();
                                  safeFocus(termsRef.current);
                                  return;
                                }
                                e.preventDefault();
                                if (sundryRefs.current.amount[i]) {
                                  safeFocus(sundryRefs.current.amount[i]);
                                } else if (sundryRefs.current.select[i + 1]) {
                                  safeFocus(sundryRefs.current.select[i + 1]);
                                } else {
                                  // Optionally focus save button
                                }
                              }
                            }}
                            disabled={r.id === "vat"}
                            className="h-10 w-[110px] rounded-xl bg-white text-right dark:bg-slate-900"
                          />
                          <span className="text-muted-foreground">%</span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold">
                        <div className="inline-flex items-center justify-end gap-1">
                          {r.type === "less" ? "(" : null}
                          <div className="flex items-center">
                            <span className="mr-1 text-xs text-muted-foreground font-normal">{ui.currencySymbol}</span>
                            <Input
                              ref={(el) => { sundryRefs.current.amount[i] = el; }}
                              value={r.isManual ? (r.manualAmount || "") : (r.ratePct && Number(r.ratePct) !== 0 ? r.amount.toFixed(2) : "")}
                              onChange={(e) => {
                                const val = e.target.value;
                                const amt = Number(val || 0);
                                const pct = itemsSubtotal > 0 ? (amt / itemsSubtotal) * 100 : 0;
                                updateSundry(r.id, {
                                  manualAmount: val,
                                  ratePct: pct % 1 === 0 ? pct.toString() : pct.toFixed(2),
                                  isManual: true
                                });
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "ArrowLeft") {
                                  e.preventDefault();
                                  safeFocus(sundryRefs.current.rate[i]);
                                }
                                if (e.key === "ArrowDown") {
                                  e.preventDefault();
                                  if (sundryRefs.current.amount[i + 1]) {
                                    safeFocus(sundryRefs.current.amount[i + 1]);
                                  } else {
                                    safeFocus(termsRef.current);
                                  }
                                }
                                if (e.key === "ArrowUp") {
                                  e.preventDefault();
                                  if (sundryRefs.current.amount[i - 1]) {
                                    safeFocus(sundryRefs.current.amount[i - 1]);
                                  } else {
                                    const lastItemIdx = lines.length - 1;
                                    safeFocus(rowRefs.current.rate[lastItemIdx]);
                                  }
                                }
                                if (e.key === "Enter") {
                                  if (e.shiftKey) {
                                    e.preventDefault();
                                    safeFocus(termsRef.current);
                                    return;
                                  }
                                  e.preventDefault();
                                  if (sundryRefs.current.select[i + 1]) {
                                    safeFocus(sundryRefs.current.select[i + 1]);
                                  } else {
                                    safeFocus(addSundryButtonRef.current);
                                  }
                                }
                              }}
                              placeholder="0.00"
                              disabled={r.id === "vat"}
                              className="h-8 w-24 rounded-lg border-slate-200 bg-white px-2 text-right text-sm dark:border-slate-800 dark:bg-slate-900"
                            />
                          </div>
                          {r.type === "less" ? ")" : null}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => removeSundry(r.id)}
                          disabled={r.id === "vat" || r.id === "discount"}
                          className={cn(
                            "inline-flex h-9 w-9 items-center justify-center rounded-xl border text-red-600 hover:bg-red-50",
                            (billSundries.length <= 1 || r.id === "vat" || r.id === "discount") && "pointer-events-none opacity-50"
                          )}
                          title="Remove"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* TERMS */}
        <section className="mb-6 rounded-3xl border bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <button type="button" onClick={() => setShowTerms((v) => !v)} className="flex w-full items-center gap-3">
            <ChevronRight className={cn("h-4 w-4 text-muted-foreground transition-transform", showTerms && "rotate-90")} />
            <div className="text-sm font-semibold">Terms & Conditions</div>
          </button>

          <div className="mt-2 text-sm text-muted-foreground">{form.termsOverrideEnabled ? "Custom terms" : "Using company default"}</div>

          <button
            type="button"
            onClick={() => {
              setShowTerms(true);
              setForm(current => ({ ...current, termsOverrideEnabled: true }));
            }}
            className="mt-3 text-sm font-medium text-slate-700 hover:underline dark:text-slate-200"
            disabled={!isEditMode}
          >
            + Add terms & conditions
          </button>

          {showTerms ? (
            <div className="mt-4 grid gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  disabled={!isEditMode}
                  checked={form.termsOverrideEnabled}
                  onChange={(e) => setForm((f) => ({ ...f, termsOverrideEnabled: e.target.checked }))}
                />
                <span>Override for this {orderMode ? "order" : "invoice"}</span>
              </label>

              <textarea
                ref={termsRef}
                value={form.termsText}
                onChange={(e) => setForm((f) => ({ ...f, termsText: e.target.value }))}
                disabled={!isEditMode || !form.termsOverrideEnabled}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && e.shiftKey) {
                    e.preventDefault();
                    safeFocus(notesRef.current);
                  }
                  if (e.key === "ArrowDown" && !e.shiftKey) {
                    e.preventDefault();
                    safeFocus(notesRef.current);
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    const lastSundryIdx = billSundryComputed.rows.length - 1;
                    safeFocus(sundryRefs.current.rate[lastSundryIdx]);
                  }
                }}
                className={cn(
                  "min-h-[110px] w-full rounded-2xl border border-slate-200 bg-white p-3 text-sm outline-none focus:ring-2 focus:ring-[rgb(var(--sales-accent-600)/0.2)] dark:border-slate-700 dark:bg-slate-950",
                  !form.termsOverrideEnabled && "opacity-70"
                )}
              />
            </div>
          ) : null}
        </section>

        {/* Bottom */}
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 rounded-3xl border bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
            <div className="mb-3 text-sm font-semibold">Summary</div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5 dark:border-zinc-800 dark:bg-zinc-900/30">
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Taxable Total</span>
                  <div className="font-medium">
                    <MoneyText value={taxableAmount} />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Non-Taxable Total</span>
                  <div className="font-medium">
                    <MoneyText value={nonTaxableAmount} />
                  </div>
                </div>

                <div className="h-px bg-slate-200 dark:bg-slate-800 my-1 op-40" />

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <div className="font-medium">
                    <MoneyText value={itemsSubtotal} />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Discount</span>
                  <div className="font-medium">
                    <MoneyText value={billSundryComputed.rows.find((r) => r.id === "discount" || (fromOrder && r.name.toLowerCase() === "discount"))?.amount ?? 0} />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">VAT</span>
                  <div className="font-medium">
                    <MoneyText value={(billSundryComputed.rows.find((r) => r.id === "vat" || (fromOrder && r.name.toLowerCase() === "vat"))?.amount ?? 0) + itemTax} />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Other Sundry</span>
                  <div className="font-medium">
                    <MoneyText value={otherSundryTotal} />
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between rounded-2xl bg-white px-4 py-3 shadow-sm dark:bg-zinc-950">
                <div className="text-sm font-semibold">Total</div>
                <div className="text-sm font-semibold">
                  <MoneyText value={total} />
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-3xl border bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-zinc-950">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">Additional notes</div>
              <div className="text-xs text-muted-foreground">
                BS: <span className="font-medium text-foreground">{form.invoiceDate.bs || "Ã¢â‚¬â€"}</span>{" "}
                <span className="text-muted-foreground">({form.invoiceDate.ad || "Ã¢â‚¬â€"})</span>
              </div>
            </div>

            <textarea
              ref={notesRef}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  safeFocus(termsRef.current);
                }
              }}
              placeholder="Add overall remarks or terms for this sale..."
              className="min-h-[120px] w-full rounded-2xl border-2 border-slate-100 bg-slate-50/30 p-5 text-sm outline-none ring-[rgb(var(--sales-accent-500)/0.1)] focus:border-[rgb(var(--sales-accent-500))] focus:bg-white focus:ring-4 dark:border-slate-800 dark:bg-zinc-950 dark:text-slate-300 transition-all font-medium leading-relaxed"
              disabled={!isEditMode}
            />
          </div>

          <div className="lg:col-span-12">
            {/* Static Action Footer */}
            <div className="mt-8 border-t border-slate-100 dark:border-slate-800 pt-8 pb-12">
              <div className="flex flex-col md:flex-row items-center justify-between gap-6 bg-white dark:bg-slate-900/50 p-6 md:p-8 rounded-[2rem] border border-slate-100 dark:border-slate-800 shadow-sm">
                <div className="flex flex-wrap items-center gap-8">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Items Subtotal</span>
                    <div className="text-xl font-black text-slate-900 dark:text-slate-100">
                      <MoneyText value={itemsSubtotal} />
                    </div>
                  </div>
                  <div className="hidden md:block w-px h-10 bg-slate-100 dark:bg-slate-800" />
                  <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-[color:rgb(var(--sales-accent-600))] dark:text-[color:rgb(var(--sales-accent-400))] uppercase tracking-widest mb-1">Grand Total</span>
                    <div className="text-2xl font-black text-[color:rgb(var(--sales-accent-600))] dark:text-[color:rgb(var(--sales-accent-400))]">
                      <MoneyText value={total} />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                  {(orderMode ? isEditMode : !invoiceStatus || invoiceStatus === "draft") ? (
                    <>
                      {isEditMode ? (
                        <Button
                          onClick={onSave}
                          disabled={loading || sending}
                          className="flex-1 md:flex-none rounded-2xl h-12 px-6 font-bold text-xs uppercase tracking-widest transition-all active:scale-95 bg-[rgb(var(--sales-accent-600))] text-white hover:bg-[rgb(var(--sales-accent-700))] border-none"
                        >
                          <Save className="mr-2 h-4 w-4" />
                          {loading ? "Saving..." : orderMode && invoiceStatus === "open" ? "Save Changes" : "Save Draft"}
                        </Button>
                      ) : null}

                      <Button
                        onClick={onPost}
                        disabled={loading || sending || !isEditMode}
                        className="flex-1 md:flex-none rounded-2xl h-12 px-10 font-black text-xs uppercase tracking-widest shadow-xl transition-all hover:scale-105 active:scale-95 shadow-[rgb(var(--sales-accent-500)/0.25)] bg-[rgb(var(--sales-accent-600))] text-white hover:bg-[rgb(var(--sales-accent-700))] border-none"
                      >
                        <Send className="mr-2 h-4 w-4" />
                        {sending ? (orderMode ? "Confirming..." : "Posting...") : orderMode ? "Confirm Order" : "Post & Finalize"}
                      </Button>
                    </>
                  ) : (
                    <div className="flex items-center gap-3">
                      <Button
                        data-unsaved-ignore
                        onClick={onPrint}
                        className="flex-1 md:flex-none rounded-2xl h-12 px-6 font-bold text-xs uppercase tracking-widest transition-all active:scale-95 bg-[rgb(var(--sales-accent-600))] text-white hover:bg-[rgb(var(--sales-accent-700))] border-none"
                      >
                        <Printer className="mr-2 h-4 w-4" />
                        Print
                      </Button>
                      <Button
                        data-unsaved-ignore
                        onClick={onPreview}
                        className="flex-1 md:flex-none rounded-2xl h-12 px-6 font-bold text-xs uppercase tracking-widest transition-all active:scale-95 bg-[rgb(var(--sales-accent-600))] text-white hover:bg-[rgb(var(--sales-accent-700))] border-none"
                      >
                        <Eye className="mr-2 h-4 w-4" />
                        Preview
                      </Button>
                      {orderMode && orderLoaded && (linkedInvoice || invoiceStatus !== "cancelled") && (
                        <Button
                          data-unsaved-ignore
                          onClick={openOrderInvoice}
                          disabled={sending}
                          className="flex-1 md:flex-none rounded-2xl h-12 px-6 font-bold text-xs uppercase tracking-widest transition-all active:scale-95 bg-[rgb(var(--sales-accent-600))] text-white hover:bg-[rgb(var(--sales-accent-700))] border-none"
                        >
                          <FileText className="mr-2 h-4 w-4" />
                          {sending ? "Opening..." : linkedInvoice ? "Open Invoice" : "Create Invoice"}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
      <AddItemDialog
        open={addItemOpen}
        onClose={() => setAddItemOpen(false)}
        onSuccess={(newItem) => {
          setItems(prev => [...prev, newItem]);
          if (activeLineIdx !== null) {
            updateLine(activeLineIdx, {
              itemId: newItem.id,
              description: newItem.name,
              unit: newItem.unit || "",
              warehouseId: inventorySettings?.defaultWarehouseId || "",
              rate: String(newItem.salesPrice ?? "")
            });
            setTimeout(() => safeFocus(rowRefs.current.qty[activeLineIdx]), 50);
          }
        }}
      />
      <AddCustomerDialog
        open={addCustomerOpen}
        onClose={() => setAddCustomerOpen(false)}
        onSuccess={(newCustomer) => {
          setParties(prev => [...prev, newCustomer]);
          setForm(f => ({ ...f, partyId: newCustomer.id }));
          setTimeout(() => safeFocus(rowRefs.current.select[0]), 50);
        }}
      />
      <AddBillSundryDialog
        open={addSundryOpen}
        onClose={() => setAddSundryOpen(false)}
        onSuccess={(newSundry) => {
          setSundryOptions(prev => [...prev, newSundry]);
          if (activeSundryIdx !== null) {
            const r = billSundries[activeSundryIdx];
            if (r) {
              updateSundry(r.id, {
                sundryId: newSundry.id,
                name: newSundry.name,
                type: newSundry.type as any,
                ratePct: newSundry.rate?.toString() || "0"
              });
            }
          }
        }}
      />

      <AddPaymentMethodDialog
        open={addPaymentMethodOpen}
        onClose={() => setAddPaymentMethodOpen(false)}
        onSuccess={(method) => {
          setPaymentMethods(prev => [...prev, method]);
          setForm(f => ({ ...f, paymentMethodId: method.id, paymentMethod: method.name }));
        }}
      />

      <AddTradeTypeDialog
        open={addSaleTypeOpen}
        onClose={() => setAddSaleTypeOpen(false)}
        onSuccess={(st) => {
          setSaleTypes(prev => [...prev, st]);
          setForm(f => ({ ...f, saleTypeId: st.id, salesType: st.name }));
        }}
      />
    </div>
  );
}
