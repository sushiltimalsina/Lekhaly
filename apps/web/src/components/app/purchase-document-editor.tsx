"use client";

import { listTaxes } from "@/lib/api/taxes";
import { addCreditDays, lineTaxes, roundMoney, type DocumentTaxCode } from "@/lib/transaction-tax";

import { listGoodsReceipts, type GoodsReceiptRecord } from "@/lib/api/inventory";

import * as React from "react";
import { createPortal } from "react-dom";
import DualDateInput from "@/components/app/dual-date-input";
import PageHeader from "@/components/app/page-header";
import { Input } from "@lekhaly/ui";
import { Button } from "@lekhaly/ui";
import { MoneyText } from "@/components/app/money";
import { cn } from "@/lib/utils";

import { createVoucherDraft, postVoucher, getVoucher, updateVoucherDraft, type VoucherDraftInput } from "@/lib/api/vouchers";
import { isOfflineQueuedResponse } from "@/lib/api/client";
import { listParties, type PartyRecord } from "@/lib/api/parties";
import { listAccounts, type AccountRecord } from "@/lib/api/accounts";
import { listItems, type ItemRecord } from "@/lib/api/items";
import AddItemDialog from "@/components/app/add-item-dialog";
import AddVendorDialog from "@/components/app/add-vendor-dialog";
import AddBillSundryDialog from "@/components/app/add-bill-sundry-dialog";
import { listBillSundries, type BillSundryRecord } from "@/lib/api/bill-sundries";
import { useUiState } from "@/lib/store/ui";
import { useExcelPaste } from "@/hooks/use-excel-paste";
import { useNextVoucherNumber } from "@/hooks/use-next-voucher-number";
import { getCompany } from "@/lib/api/auth";
import { useRegisterUnsavedChangesDraft } from "@/lib/unsaved-changes";
import { createPurchaseOrder, updatePurchaseOrder, getPurchaseOrder, convertToPurchase, type PurchaseOrderInput } from "@/lib/api/purchase-orders";

import {
    Plus,
    Trash2,
    Save,
    Send,
    ChevronDown,
    Check,
    Eye,
    Printer,
    FileText,
    ChevronRight,
    ArrowLeft,
    ShoppingBag,
    Truck,
    History,
    Search,
    CreditCard
} from "lucide-react";
import Link from "next/link";
import { toBs } from "@/lib/dates/bs";
import { useRouter, useSearchParams } from "next/navigation";
import { listPaymentMethods } from "@/lib/api/payment-methods";
import { listPurchaseTypes } from "@/lib/api/purchase-types";
import AddPaymentMethodDialog from "@/components/app/add-payment-method-dialog";
import AddTradeTypeDialog from "@/components/app/add-trade-type-dialog";
import { getInventorySettings, type InventorySettings } from "@/lib/api/inventory";
import { listWarehouses, type Warehouse } from "@/lib/api/warehouses";

const PURCHASE_INVOICE_DRAFT_KEY = "lekhaly.purchaseInvoiceSourceDraft";

type PurchaseDocumentMode = "invoice" | "order";
const REORDER_PO_DRAFT_KEY = "lekhaly.reorderPurchaseOrderDraft";
const purchaseAccent = {
    invoice: {
        "--purchase-accent-50": "255 247 237",
        "--purchase-accent-300": "253 186 116",
        "--purchase-accent-400": "251 146 60",
        "--purchase-accent-500": "249 115 22",
        "--purchase-accent-600": "234 88 12",
        "--purchase-accent-700": "194 65 12",
        "--purchase-accent-900": "124 45 18",
    } as React.CSSProperties,
    order: {
        "--purchase-accent-50": "255 251 235",
        "--purchase-accent-300": "252 211 77",
        "--purchase-accent-400": "251 191 36",
        "--purchase-accent-500": "245 158 11",
        "--purchase-accent-600": "217 119 6",
        "--purchase-accent-700": "180 83 9",
        "--purchase-accent-900": "120 53 15",
    } as React.CSSProperties,
};
const PurchaseAccentContext = React.createContext(purchaseAccent.invoice);

function datePart(value?: string | Date | null) {
    return typeof value === "string" ? value.split("T")[0] : value?.toISOString().slice(0, 10) ?? "";
}
function assertImportedGoodsHs(lines: Array<{ itemId?: string }>, items: ItemRecord[], supplyType?: "domestic" | "import") {
    const missingIndex = lines.findIndex((line) => {
        const item = items.find((candidate) => candidate.id === line.itemId);
        return item?.type === "goods" && (supplyType === "import" || item.origin === "imported") && (item.hsCode?.replace(/\D/g, "").length ?? 0) < 4;
    });
    if (missingIndex >= 0) throw new Error(`Line ${missingIndex + 1}: Imported goods require an HS code with at least four digits before posting.`);
}

type Line = {
  lineType?: "stock" | "service" | "expense";
  taxCodeId?: string;
  taxRate?: number;
  inputVatCharged?: boolean;
  inputVatDocumentAmount?: string;
    itemId: string;
    qty: string;
    rate: string;
    unit?: string;
    description?: string;
    expenseAccountId?: string;
    warehouseId?: string;
    binId?: string;
    batchNo?: string;
    lotNo?: string;
    expiryDate?: string;
    expiryDateBs?: string;
    serialText?: string;
};
type BillSundryRow = { id: string; accountId?: string; sundryId?: string; name: string; type: "add" | "less"; ratePct: string; manualAmount?: string; isManual?: boolean };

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
    buttonRef?: React.Ref<HTMLButtonElement>;
    onEnterNext?: () => void;
    onKeyDownCustom?: (e: React.KeyboardEvent<any>) => void;
    fallbackLabel?: string;
    disabled?: boolean;
    onAdd?: () => void;
}) {
    const {
        label,
        placeholder = "Selectâ€¦",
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
        onAdd,
    } = props;

    const palette = React.useContext(PurchaseAccentContext);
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
            {label ? <div className="text-xs text-muted-foreground ml-1">{label}</div> : null}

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
                    "dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800/40",
                    disabled && "opacity-60 cursor-not-allowed bg-slate-50 dark:bg-slate-800/20",
                    buttonClassName
                )}
            >
                {leftIcon ? <span className="text-muted-foreground">{leftIcon}</span> : null}
                <span className={cn("min-w-0 flex-1 truncate", !selectedLabel && "text-muted-foreground")}>
                    {selectedLabel || placeholder}
                </span>
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
            </button>

            {open
                ? createPortal(
                    <div
                        ref={menuRef}
                        style={{ ...menuStyle, ...palette }}
                        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-200/40 dark:border-slate-700 dark:bg-slate-900 dark:shadow-black/40"
                    >
                        <div className="border-b border-slate-100 p-2 dark:border-slate-800">
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <input
                                    ref={inputRef}
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === "ArrowDown") {
                                            e.preventDefault();
                                            setActiveIndex((v) => (v + 1) % filtered.length);
                                        } else if (e.key === "ArrowUp") {
                                            e.preventDefault();
                                            setActiveIndex((v) => (v - 1 + filtered.length) % filtered.length);
                                        } else if (e.key === "Enter") {
                                            e.preventDefault();
                                            const opt = filtered[activeIndex];
                                            if (opt) {
                                                onChange(opt.id, opt);
                                                setOpen(false);
                                                setQuery("");
                                                props.onEnterNext?.();
                                            }
                                        } else if (e.key === "Escape") {
                                            setOpen(false);
                                        }
                                        props.onKeyDownCustom?.(e);
                                    }}
                                    placeholder="Type to searchâ€¦"
                                    className="w-full rounded-xl border-none bg-slate-50/50 py-2.5 pl-9 pr-3 text-sm outline-none focus:ring-0 dark:bg-slate-800/50"
                                />
                            </div>
                        </div>

                        <div ref={listRef} className="max-h-[300px] overflow-auto p-1 scroll-smooth">
                            {filtered.length ? (
                                filtered.map((o, i) => {
                                    const labelText = getLabel ? getLabel(o) : o.name ?? o.id;
                                    const selected = o.id === valueId;
                                    const active = i === activeIndex;

                                    return (
                                        <button
                                            key={o.id}
                                            type="button"
                                            onClick={() => {
                                                onChange(o.id, o);
                                                setOpen(false);
                                                setQuery("");
                                                props.onEnterNext?.();
                                            }}
                                            onMouseEnter={() => setActiveIndex(i)}
                                            className={cn(
                                                "flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition-colors",
                                                active ? "bg-[rgb(var(--purchase-accent-50))] text-[color:rgb(var(--purchase-accent-700))] dark:bg-[rgb(var(--purchase-accent-900)/0.3)] dark:text-[color:rgb(var(--purchase-accent-300))]" : "hover:bg-slate-50 dark:hover:bg-slate-800/50",
                                                selected && !active && "bg-slate-50 dark:bg-slate-800/30"
                                            )}
                                        >
                                            <div className="flex flex-1 items-center justify-between gap-2 overflow-hidden">
                                                <span className="truncate font-medium">{labelText}</span>
                                                {getDetail && getDetail(o) && (
                                                    <span className={cn("text-xs whitespace-nowrap", selected ? "text-[color:rgb(var(--purchase-accent-600)/0.8)]" : "text-muted-foreground")}>
                                                        {getDetail(o)}
                                                    </span>
                                                )}
                                            </div>
                                            {selected ? <Check className="h-4 w-4 text-[color:rgb(var(--purchase-accent-600))]" /> : null}
                                        </button>
                                    );
                                })
                            ) : (
                                <div className="px-4 py-8 text-center">
                                    <div className="text-sm text-muted-foreground">{emptyText}</div>
                                    {onAdd && (
                                        <Button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onAdd();
                                                setOpen(false);
                                            }}
                                            className="mt-3 rounded-full h-8 px-4 text-[10px] bg-[rgb(var(--purchase-accent-600))] hover:bg-[rgb(var(--purchase-accent-700))] text-white border-none"
                                        >
                                            <Plus className="mr-1.5 h-3 w-3" />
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

const isoAddDays = (iso: string, days: number) => {
    const d = new Date(iso);
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
};

export default function PurchaseDocumentEditor({ mode }: { mode: PurchaseDocumentMode }) {
    return (
        <React.Suspense fallback={null}>
            <PurchaseAccentContext.Provider value={purchaseAccent[mode]}>
                <PurchaseDocumentContent mode={mode} />
            </PurchaseAccentContext.Provider>
        </React.Suspense>
    );
}

function PurchaseDocumentContent({ mode }: { mode: PurchaseDocumentMode }) {
    const orderMode = mode === "order";
    const documentName = orderMode ? "Purchase Order" : "Purchase Invoice";
    const calendarAccent = orderMode ? "bg-amber-600" : "bg-orange-600";
    const [mounted, setMounted] = React.useState(false);
    const searchParamsForSkip = useSearchParams();
    const isEditModeForSkip = !!searchParamsForSkip.get("id");
    const { preview: nextPurchasePreview } = useNextVoucherNumber(orderMode ? "purchaseOrder" : "purchase", isEditModeForSkip);

    const purchaseDateRef = React.useRef<HTMLInputElement>(null);
    const vendorInvoiceDateRef = React.useRef<HTMLInputElement>(null);
    const invoiceNoRef = React.useRef<HTMLInputElement>(null);
    const vendorInvoiceNoRef = React.useRef<HTMLInputElement>(null);
    const payableAccountRef = React.useRef<HTMLButtonElement>(null);
    const purchaseTypeRef = React.useRef<HTMLButtonElement>(null);
    const paymentMethodRef = React.useRef<HTMLButtonElement>(null);
    const memoRef = React.useRef<HTMLInputElement>(null);
    const referenceNoRef = React.useRef<HTMLInputElement>(null);
    const vendorSelectRef = React.useRef<HTMLButtonElement>(null);
    const addLineButtonRef = React.useRef<HTMLButtonElement>(null);
    const addSundryButtonRef = React.useRef<HTMLButtonElement>(null);
    const [lineErrors, setLineErrors] = React.useState<Record<number, { qty?: string; rate?: string }>>({});
    const [addItemOpen, setAddItemOpen] = React.useState(false);
    const [activeLineIdx, setActiveLineIdx] = React.useState<number | null>(null);
    const [addVendorOpen, setAddVendorOpen] = React.useState(false);
    const [addPaymentMethodOpen, setAddPaymentMethodOpen] = React.useState(false);
    const [addPurchaseTypeOpen, setAddPurchaseTypeOpen] = React.useState(false);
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
    const notesRef = React.useRef<HTMLInputElement>(null);

    const [parties, setParties] = React.useState<PartyRecord[]>([]);
    const [accounts, setAccounts] = React.useState<AccountRecord[]>([]);
    const [expenseAccounts, setExpenseAccounts] = React.useState<AccountRecord[]>([]);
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
    const [purchaseTypes, setPurchaseTypes] = React.useState<any[]>([]);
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
            setTimeout(() => safeFocus(vendorInvoiceDateRef.current), 100);
        }
    }, [mounted]);

    const [loading, setLoading] = React.useState(false);
    const [sending, setSending] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    const [success, setSuccess] = React.useState<string | null>(null);

    const [form, setForm] = React.useState({
        partyId: "",
        partyName: "",
        payableAccountId: "",
        purchaseDate: { bs: "", ad: "" },
        dueDate: { bs: "", ad: "" },
        orderDueDate: { bs: "", ad: "" },
        vendorInvoiceDate: { bs: "", ad: "" },
        referenceNo: "",
        vendorInvoiceNo: "",
        customsDeclarationNo: "",
        customsDeclarationDate: "",
        purchaseDocumentKind: "supplier_invoice" as "supplier_invoice" | "alternative",
        purchaseSupplyType: "domestic" as "domestic" | "import",
        purchaseEvidenceRef: "",
        inputVatRecoveryPercent: "0",
        goodsReceiptId: "",

        paymentMethod: "" as any,
        paymentMethodId: "",
        purchaseType: "vat_13" as any,
        purchaseTypeId: "",
        memo: "",
        notes: "",
        termsText: "",
    });

    const [defaultLineType, setDefaultLineType] = React.useState<"stock" | "service" | "expense">("stock");
    const [lines, setLines] = React.useState<Line[]>([{ lineType: "stock", itemId: "", qty: "", rate: "" }]);

    const { handlePaste } = useExcelPaste<Line>({
        items,
        onPaste: (newLines) => {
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
                rate: cols[2]?.trim() || item.purchasePrice?.toString() || "0",
                unit: item.unit || "",
                description: `${item.name}${item.sku ? ` [${item.sku}]` : ""}`,
                expenseAccountId: item.expenseAccountId || undefined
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

    const defaultPayable = React.useMemo(() => accounts[0]?.id ?? "", [accounts]);

    React.useEffect(() => setMounted(true), []);

    const ui = useUiState();
    const router = useRouter();
    const searchParams = useSearchParams();
    const orderId = orderMode ? searchParams.get("id") : null;
    const [isEditMode, setIsEditMode] = React.useState(!orderId);
    const [orderEditable, setOrderEditable] = React.useState(false);
    const [orderLoaded, setOrderLoaded] = React.useState(false);
    const [linkedInvoice, setLinkedInvoice] = React.useState<{ id: string; status: string } | null>(null);
    const [converting, setConverting] = React.useState(false);
    const orderRequest = React.useRef(false);
    const orderCreateKey = React.useRef<{ fingerprint: string; key: string } | null>(null);
    const [voucherStatus, setVoucherStatus] = React.useState<string | null>(null);
    const [fromOrder, setFromOrder] = React.useState(false);

    React.useEffect(() => {
        if (searchParams.get("id")) return; // Don't set default dates if editing/viewing existing
        const now = new Date();
        const ad = now.toISOString().slice(0, 10);
        const bs = toBs(ad);

        setForm((f) => ({
            ...f,
            purchaseDate: { bs, ad },
            vendorInvoiceDate: orderMode ? { ad: isoAddDays(ad, 7), bs: toBs(isoAddDays(ad, 7)) } : { bs, ad },
        }));
    }, [searchParams]);

    React.useEffect(() => {
        if (!form.payableAccountId && defaultPayable) {
            setForm((f) => ({ ...f, payableAccountId: defaultPayable }));
        }
    }, [defaultPayable]);

    React.useEffect(() => {
        let alive = true;

        const normalizeList = <T,>(input: unknown): T[] => {
            if (Array.isArray(input)) return input as T[];
            const obj = input as { items?: T[]; data?: T[] } | null;
            return obj?.items ?? obj?.data ?? [];
        };

        Promise.all([
            listParties({ type: "supplier", take: 200 }),
            orderMode ? Promise.resolve([]) : listAccounts({ type: "liability", take: 200 }),
            orderMode ? Promise.resolve([]) : listAccounts({ type: "expense", take: 500 }),
            listItems({ take: 200 }),
            listBillSundries({ take: 100 }),
            listPaymentMethods({ isActive: true }),
            listPurchaseTypes({ isActive: true }),
            getCompany(),
            getInventorySettings(),
            listWarehouses({ isActive: true })
        ])
            .then(([p, a, expenseRows, i, s, pm, pt, companyInfo, inv, wh]) => {
                if (!alive) return;
                setParties(normalizeList<PartyRecord>(p));
                setAccounts(normalizeList<AccountRecord>(a));
                setExpenseAccounts(normalizeList<AccountRecord>(expenseRows));
                setItems(normalizeList<ItemRecord>(i));
                const opts = normalizeList<BillSundryRecord>(s);
                setSundryOptions(opts);
                setPaymentMethods(normalizeList<any>(pm));
                setPurchaseTypes(normalizeList<any>(pt));
                setCompanyTaxStatus(companyInfo?.taxRegistrationStatus ?? "unknown");
                setCompanyVatEffectiveDate(companyInfo?.vatEffectiveDate ?? null);

                setInventorySettings(inv as InventorySettings);
                setWarehouses(normalizeList<Warehouse>(wh));

                // Auto-link default sundries if they exist in the options
                setBillSundries(prev => prev.map(row => {
                    if (row.sundryId) return row;
                    // Try exact match first, then partial match
                    let match = opts.find(o => o.name.toLowerCase() === row.name.toLowerCase());
                    if (!match && row.id === "vat") {
                        match = opts.find(o => o.name.toLowerCase().includes("vat") || o.name.toLowerCase().includes("tax"));
                    }
                    if (!match && row.id === "discount") {
                        match = opts.find(o => o.name.toLowerCase().includes("discount"));
                    }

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
                // Load source document draft when coming from a purchase order.
                const editId = searchParams.get("id");
                if (orderMode && !editId && searchParams.get("source") === "reorder") {
                    try {
                        const raw = window.localStorage.getItem(REORDER_PO_DRAFT_KEY);
                        const draft = raw ? JSON.parse(raw) : null;
                        const draftLines = Array.isArray(draft?.lines) ? draft.lines : [];
                        if (draftLines.length) {
                            setLines(draftLines.map((line: any) => {
                                const item = normalizeList<ItemRecord>(i).find((candidate) => candidate.id === line.itemId);
                                return {
                                    itemId: line.itemId,
                                    qty: String(Number(line.qty || 0)),
                                    rate: String(Number(line.rate || item?.purchasePrice || 0)),
                                    unit: line.unit || item?.unit || "",
                                    description: line.name || item?.name || ""
                                };
                            }));
                            setForm((f) => ({
                                ...f,
                                memo: f.memo || "Created from inventory reorder suggestions."
                            }));
                            setSuccess(`Loaded ${draftLines.length} reorder item${draftLines.length === 1 ? "" : "s"}. Select a vendor and save the purchase order.`);
                            window.localStorage.removeItem(REORDER_PO_DRAFT_KEY);
                        }
                    } catch {
                        setError("Unable to load reorder suggestions into purchase order.");
                    }
                }
                if (!orderMode && !editId && typeof window !== "undefined") {
                    const rawDraft = window.localStorage.getItem(PURCHASE_INVOICE_DRAFT_KEY);
                    if (rawDraft) {
                        try {
                            const draft = JSON.parse(rawDraft);
                            const draftLines = Array.isArray(draft?.lines) ? draft.lines : [];
                            if (draftLines.length) {
                                setForm((f) => ({
                                    ...f,
                                    partyId: draft.partyId || "",
                                    referenceNo: draft.referenceNo || draft.sourceNo || f.referenceNo,
                                    vendorInvoiceNo: draft.vendorInvoiceNo || "",
                                    purchaseType: draft.purchaseType || f.purchaseType || "vat_13",
                                    memo: draft.memo || f.memo,
                                    notes: draft.notes || f.notes,
                                    partyName: draft.partyName || ""
                                }));
                                setLines(draftLines.map((line: any) => ({
                                    itemId: line.itemId || "",
                                    qty: String(Number(line.qty || 0)),
                                    rate: String(Number(line.rate || 0)),
                                    unit: line.unit || "",
                                    description: line.description || line.itemName || "",
                                    expenseAccountId: line.expenseAccountId || undefined,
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
                                setSuccess(`Loaded ${draftLines.length} item${draftLines.length === 1 ? "" : "s"} from ${draft.sourceNo || "purchase order"}. Review and save the purchase invoice.`);
                            }
                        } catch (err) {
                            console.error("Failed to load purchase invoice source draft", err);
                        } finally {
                            window.localStorage.removeItem(PURCHASE_INVOICE_DRAFT_KEY);
                        }
                    }
                }

                if (editId && orderMode) {
                    setIsEditMode(false);
                    setOrderLoaded(false);
                    getPurchaseOrder(editId).then(order => {
                        if (!alive) return;
                        const editable = !order.invoice && ["draft", "open"].includes(order.status) &&
                            !order.items?.some((line: { receivedQty?: string | number }) => Number(line.receivedQty || 0) > 0);
                        const purchaseType = normalizeList<{ id: string; name: string }>(pt).find(option => option.id === order.purchaseTypeId);
                        const payment = normalizeList<{ id: string; name: string }>(pm).find(option => option.id === order.paymentMethodId);
                        setVoucherStatus(order.status);
                        setOrderEditable(editable);
                        setLinkedInvoice(order.invoice ?? null);
                        setIsEditMode(editable && searchParams.get("edit") === "1");
                        setForm(current => ({
                            ...current,
                            partyId: order.partyId,
                            partyName: order.party?.name ?? "",
                            referenceNo: order.orderNo ?? "",
                            vendorInvoiceNo: order.vendorRef ?? "",
                            purchaseDate: { ad: datePart(order.date ?? order.orderDate), bs: order.dateBs ?? order.orderDateBs ?? "" },
                            vendorInvoiceDate: { ad: datePart(order.expectedDelivery), bs: order.expectedDeliveryBs ?? "" },
                            orderDueDate: { ad: datePart(order.dueDate), bs: order.dueDateBs ?? "" },
                            paymentMethodId: order.paymentMethodId ?? "",
                            paymentMethod: payment?.name ?? "",
                            purchaseTypeId: order.purchaseTypeId ?? "",
                            purchaseType: purchaseType?.name ?? "vat_13",
                            memo: order.memo ?? "",
                            notes: order.additionalNote ?? "",
                            termsText: order.terms ?? "",
                        }));
                        setLines(order.items.map((line: any) => ({
                            itemId: line.itemId ?? "",
                            qty: String(line.qty),
                            rate: String(line.rate),
                            unit: line.item?.unit ?? "",
                            description: line.description ?? line.item?.name ?? "",
                            taxCodeId: line.taxCodeId ?? undefined,
                            taxRate: Number(line.amount) ? Number(line.taxAmount || 0) / Number(line.amount) : 0,
                            warehouseId: line.warehouseId ?? "",
                            binId: line.binId ?? "",
                            batchNo: line.batchNo ?? "",
                            lotNo: line.lotNo ?? "",
                            expiryDate: datePart(line.expiryDate),
                            expiryDateBs: line.expiryDateBs ?? "",
                            serialText: line.serialNumbers?.join("\n") ?? "",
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
                    }).catch(err => { if (alive) setError(err.message || "Unable to load the purchase order."); });
                    return;
                }
                if (editId) {
                    setIsEditMode(false); // Start in view mode for existing vouchers
                    getVoucher(editId).then(v => {
                        if (!alive) return;
                        setFromOrder(Boolean(v.purchaseOrderId));
                        setIsEditMode(v.status === "draft" && searchParams.get("edit") === "1");
                        setVoucherStatus(v.status || null);
                        // Populate Form
                        const parseDate = (d: any) => {
                            if (!d) return "";
                            if (typeof d === "string") return d.split("T")[0];
                            if (d instanceof Date) return d.toISOString().split("T")[0];
                            return String(d).split("T")[0];
                        };

                        setForm(f => ({
                            ...f,
                            partyId: v.partyId || "",
                            payableAccountId: v.lines?.find((line: { partyId?: string; itemId?: string }) => !line.itemId && line.partyId === v.partyId)?.accountId || f.payableAccountId,
                            voucherNumber: v.voucherNumber,
                            referenceNo: v.referenceNo || "",
                            purchaseDate: { ad: parseDate(v.voucherDate), bs: v.voucherDateBs || "" },
                            dueDate: { ad: parseDate(v.dueDate), bs: v.dueDateBs || "" },
                            vendorInvoiceNo: v.vendorInvoiceNo || "",
                            customsDeclarationNo: v.customsDeclarationNo || "",
                            customsDeclarationDate: parseDate(v.customsDeclarationDate),
                            purchaseDocumentKind: v.purchaseDocumentKind === "alternative" ? "alternative" : "supplier_invoice",
                            purchaseSupplyType: v.purchaseSupplyType === "import" ? "import" : "domestic",
                            inputVatRecoveryPercent: String((v.lines ?? []).find((line: any) => line.inputVatRecoveryPercent != null)?.inputVatRecoveryPercent ?? 0),
                            purchaseEvidenceRef: v.purchaseDocumentKind === "alternative" ? v.referenceNo || "" : "",
                            goodsReceiptId: v.goodsReceiptId || "",

                            vendorInvoiceDate: {
                                ad: parseDate(v.vendorInvoiceDate),
                                bs: v.vendorInvoiceDate ? toBs(parseDate(v.vendorInvoiceDate)) : ""
                            },
                            memo: v.memo || "",
                            notes: v.additionalNote || "",
                            termsText: v.termsText || "",
                            partyName: v.party?.name || "",
                            purchaseType: v.purchaseType || "vat_13",
                            purchaseTypeId: v.purchaseTypeId || "",
                            paymentMethod: v.paymentMethod || "",
                            paymentMethodId: v.paymentMethodId || ""
                        }));

                        // Populate Lines (Items)
                        const vLines = v.lines || [];
                        const itemLines = vLines.filter((l: any) => l.itemId).map((l: any) => ({
                            lineType: l.item?.type === "services" || l.item?.trackInventory === false ? "service" as const : "stock" as const,
                            itemId: l.itemId,
                            qty: String(Number(l.qty || 0)),
                            rate: l.qty && Number(l.qty) !== 0 ? String(Number(l.debit) / Number(l.qty)) : "0",
                            description: l.description,
                            expenseAccountId: l.accountId,
                            taxCodeId: v.purchaseOrderId ? l.taxCodeId ?? undefined : undefined,
                            taxRate: Number(l.debit) ? Number(l.taxAmount || 0) / Number(l.debit) : 0,
                            inputVatCharged: l.inputVatCharged ?? Number(l.taxAmount || 0) > 0,
                            warehouseId: l.warehouseId || "",
                            binId: l.binId || "",
                            batchNo: l.batchNo || "",
                            lotNo: l.lotNo || "",
                            expiryDate: l.expiryDate ? String(l.expiryDate).split("T")[0] : "",
                            expiryDateBs: l.expiryDateBs || "",
                            serialText: Array.isArray(l.serialNumbers) ? l.serialNumbers.join("\n") : ""
                        }));
                        const expenseLines = vLines.filter((l: any) => !l.itemId && !l.partyId && l.account?.type === "expense" && Number(l.debit) > 0)
                            .map((l: any) => ({ lineType: "expense" as const, itemId: "", expenseAccountId: l.accountId,
                                qty: String(Number(l.qty || 1)), rate: String(Number(l.debit) / Number(l.qty || 1)), unit: "each",
                                description: l.description || l.account?.name || "Expense / service", taxCodeId: l.taxCodeId ?? undefined,
                                inputVatCharged: l.inputVatCharged ?? Number(l.taxAmount || 0) > 0 }));
                        if (itemLines.length > 0 || expenseLines.length > 0) setLines([...itemLines, ...expenseLines]);

                        // Populate Sundries
                        const sundryLines = vLines.filter((l: any) => !l.itemId && l.accountId && l.account?.type !== "expense" && (!v.purchaseOrderId || !l.partyId));
                        const mappedSundries: BillSundryRow[] = [];
                        sundryLines.forEach((l: any) => {
                            const matchingOpt = opts.find(o => o.accountId === l.accountId);
                            if (matchingOpt || v.purchaseOrderId) {
                                mappedSundries.push({
                                    id: Math.random().toString(36).substr(2, 9),
                                    sundryId: matchingOpt?.id,
                                    accountId: v.purchaseOrderId ? l.accountId : undefined,
                                    name: v.purchaseOrderId ? l.description || matchingOpt?.name || "Bill sundry" : matchingOpt?.name || "Bill sundry",
                                    type: l.debit > 0 ? "add" : "less",
                                    ratePct: "",
                                    manualAmount: String(Number(l.debit || l.credit || 0)),
                                    isManual: true
                                });
                            }
                        });
                        if (v.purchaseOrderId || mappedSundries.length > 0) setBillSundries(mappedSundries);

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
    }, [orderId, orderMode]);

    const itemsSubtotal = React.useMemo(() => {
        return lines.reduce((sum, l) => sum + roundMoney(Number(l.qty || 0) * Number(l.rate || 0)), 0);
    }, [lines]);

    const billSundryComputed = React.useMemo(() => {
        const filteredRows = billSundries.filter(r => {
            if (r.id === "vat" || /^vat$/i.test(r.name.trim())) return false;
            return true;
        });

        const rows = filteredRows.map((r) => {
            const pct = Number(r.ratePct || 0);
            const amount = (r.isManual || pct === 0) ? Number(r.manualAmount || 0) : (itemsSubtotal * pct) / 100;
            return { ...r, amount };
        });
        const add = rows.filter((r) => r.type === "add").reduce((s, r) => s + r.amount, 0);
        const less = rows.filter((r) => r.type === "less").reduce((s, r) => s + r.amount, 0);
        return { rows, net: add - less };
    }, [billSundries, itemsSubtotal, form.purchaseType, orderMode]);

    const totalQty = React.useMemo(() => {
        return lines.reduce((sum, l) => sum + Number(l.qty || 0), 0);
    }, [lines]);

    const totalRate = React.useMemo(() => {
        return lines.reduce((sum, l) => sum + Number(l.rate || 0), 0);
    }, [lines]);

    const taxableAmount = React.useMemo(() => {
        return lines.reduce((sum, l) => {
            const item = items.find((it) => it.id === l.itemId);
            const isTaxable = Boolean(l.taxCodeId || item?.taxCodeId);
            return isTaxable ? sum + Number(l.qty || 0) * Number(l.rate || 0) : sum;
        }, 0);
    }, [lines, items, fromOrder, orderMode]);

    const nonTaxableAmount = React.useMemo(() => {
        return lines.reduce((sum, l) => {
            const item = items.find((it) => it.id === l.itemId);
            const isTaxable = Boolean(l.taxCodeId || item?.taxCodeId);
            return !isTaxable ? sum + Number(l.qty || 0) * Number(l.rate || 0) : sum;
        }, 0);
    }, [lines, items, fromOrder, orderMode]);

    const otherSundryTotal = React.useMemo(() => {
        return billSundryComputed.rows
            .filter((r) => r.id !== "vat" && r.id !== "discount" && !(fromOrder && ["vat", "discount"].includes(r.name.toLowerCase())))
            .reduce((sum, r) => sum + (r.type === "add" ? r.amount : -r.amount), 0);
    }, [billSundryComputed, fromOrder]);

    function selectedTax(line: Line) {
        if (!orderMode && form.purchaseDocumentKind === "alternative") return undefined;
        const item = items.find((entry) => entry.id === line.itemId);
        const id = line.taxCodeId ?? item?.taxCodeId ?? item?.taxCodeIds?.[0];
        return taxCodes.find((code) => code.id === id);
    }
    function purchaseLineTax(line: Line) {
        if (!orderMode && !line.inputVatCharged) return { vat: 0, added: 0 };
        if (!orderMode && form.purchaseSupplyType === "import") {
            const amount = Math.max(0, Number(line.inputVatDocumentAmount || 0));
            return { vat: amount, added: amount };
        }
        const tax = selectedTax(line);
        return lineTaxes(Number(line.qty) * Number(line.rate), tax ? [tax] : []);
    }
    const selectedSupplier = parties.find((party) => party.id === form.partyId);
    const supplierVatInvoiceAvailable = Boolean(
        selectedSupplier &&
        (selectedSupplier.taxRegistrationStatus === "vat_registered" ||
            (selectedSupplier.taxRegistrationStatus === "unknown" && selectedSupplier.vatNumber?.trim())) &&
        form.purchaseDocumentKind === "supplier_invoice" && form.vendorInvoiceNo.trim() && form.vendorInvoiceDate.ad
    );
    const importVatDocumentAvailable = Boolean(form.purchaseSupplyType === "import" && form.customsDeclarationNo.trim() && form.customsDeclarationDate);
    const inputVatEvidenceAvailable = supplierVatInvoiceAvailable || importVatDocumentAvailable;
    const companyVatEligibleForDate = companyTaxStatus === "vat_registered" && Boolean(form.purchaseDate.ad) &&
        (!companyVatEffectiveDate || Date.parse(form.purchaseDate.ad) >= Date.parse(companyVatEffectiveDate));
    React.useEffect(() => {
        if (companyTaxStatus === "vat_registered" || !purchaseTypes.length) return;
        const isVat13 = (name: string) => /^\s*vat(?:\s*13|_13)(?:\s*%|\s+percent)?(?:\s+(?:sales|purchase|purchases))?\s*$/i.test(name);
        const selectedType = purchaseTypes.find((type) => type.id === form.purchaseTypeId);
        const selectedTypeName = String(selectedType?.name ?? form.purchaseType ?? "");
        if (isVat13(selectedTypeName)) {
            const fallback = purchaseTypes.find((type) => !isVat13(String(type.name ?? "")));
            setForm((current) => ({ ...current, purchaseTypeId: fallback?.id ?? "", purchaseType: fallback?.name ?? "Domestic Purchase" }));
        }
        setLines((current) => current.map((line) => ({
            ...line,
            taxCodeId: line.taxCodeId && taxCodes.some((code) => code.id === line.taxCodeId) ? line.taxCodeId : undefined,
        })));
    }, [companyTaxStatus, purchaseTypes, form.purchaseTypeId, form.purchaseType, taxCodes]);    const itemTax = lines.reduce((sum, line) => sum + purchaseLineTax(line).vat, 0);
    const total = itemsSubtotal + billSundryComputed.net + lines.reduce((sum, line) => sum + purchaseLineTax(line).added, 0);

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
                patch.taxCodeId = undefined;
                patch.taxRate = undefined;
            }
        }
        setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
    };

    const [pendingFocusIndex, setPendingFocusIndex] = React.useState<number | null>(null);

    const addLine = () => {
        setLines((prev) => {
            setPendingFocusIndex(prev.length);
            return [...prev, { lineType: defaultLineType, itemId: "", qty: defaultLineType === "expense" ? "1" : "", rate: "", warehouseId: inventorySettings?.defaultWarehouseId || "" }];
        });
    };

    React.useEffect(() => {
        if (pendingFocusIndex !== null && lines[pendingFocusIndex]) {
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

    const [goodsReceipts, setGoodsReceipts] = React.useState<GoodsReceiptRecord[]>([]);
    React.useEffect(() => {
        if (orderMode || fromOrder || !form.partyId) {
            setGoodsReceipts([]);
            return;
        }
        let active = true;
        listGoodsReceipts({ supplierId: form.partyId, status: "posted", take: 100 }).then((result) => {
            if (active) setGoodsReceipts((result.data ?? []).filter((receipt) => !receipt.purchaseOrderId));
        }).catch(() => { if (active) setGoodsReceipts([]); });
        return () => { active = false; };
    }, [form.partyId, fromOrder, orderMode]);

    const buildPayload = (allowIncomplete = false): VoucherDraftInput => {
        const alternative = form.purchaseDocumentKind === "alternative";
        if (!allowIncomplete && !form.partyId) {
            throw new Error("Vendor is required.");
        }
        if (!allowIncomplete && !form.payableAccountId) {
            throw new Error("Payable account is required. Please ensure liability accounts are set up.");
        }
        if (allowIncomplete && lines.some((line) => (line.itemId || line.expenseAccountId || line.description || line.qty.trim() || line.rate.trim()) &&
            (!(line.lineType === "expense" ? line.expenseAccountId : line.itemId) || !Number.isFinite(Number(line.qty)) || Number(line.qty) <= 0 ||
                !line.rate.trim() || !Number.isFinite(Number(line.rate)) || Number(line.rate) < 0))) {
            throw new Error("Complete or remove the partially entered purchase line before saving; the current API cannot store incomplete lines.");
        }
        const documentLines = allowIncomplete
            ? lines.filter((line) => {
                const qty = Number(line.qty);
                const rate = Number(line.rate);
                return Boolean((line.lineType === "expense" ? line.expenseAccountId : line.itemId) && Number.isFinite(qty) && qty > 0 && line.rate.trim() && Number.isFinite(rate) && rate >= 0);
            })
            : lines;
        // Validate stock and expense/service lines.
        documentLines.forEach((l, idx) => {
            const isExpenseLine = l.lineType === "expense";
            if (isExpenseLine && !l.expenseAccountId) throw new Error(`Line ${idx + 1}: Choose an expense account.`);
            if (!isExpenseLine && !l.itemId) throw new Error(`Line ${idx + 1}: Choose a stock item.`);
            const qty = Number(l.qty);
            const rate = Number(l.rate);
            if (isNaN(qty) || qty <= 0) {
                throw new Error(`Line ${idx + 1}: Quantity must be greater than zero.`);
            }
            if (!l.rate.trim() || !Number.isFinite(rate) || (fromOrder ? rate < 0 : rate <= 0)) {
                throw new Error(`Line ${idx + 1}: Rate is required and must be greater than zero.`);
            }
            const item = items.find(it => it.id === l.itemId);
            const tracked = !isExpenseLine && !form.goodsReceiptId && !fromOrder && item && item.type !== "services" && item.trackInventory !== false && inventorySettings?.inventoryTrackingEnabled;
            const serialNumbers = (l.serialText || "")
                .split(/[\n,]+/)
                .map((serial) => serial.trim())
                .filter(Boolean);
            if (!allowIncomplete && tracked && inventorySettings?.requireWarehouseOnMovements && !l.warehouseId && !inventorySettings.defaultWarehouseId) {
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
        });

        const payloadLines = documentLines.map((l) => {
            const qty = Number(l.qty);
            const rate = Number(l.rate);
            const item = items.find(it => it.id === l.itemId);
            const code = selectedTax(l);
            const taxAmount = purchaseLineTax(l).vat;
            return {
                itemId: l.lineType === "expense" ? undefined : l.itemId,
                accountId: l.expenseAccountId || item?.expenseAccountId || "",
                debit: roundMoney(qty * rate),
                taxCodeId: code?.id,
                inputVatCharged: Boolean(code && l.inputVatCharged),
                ...(form.purchaseSupplyType === "import" && l.inputVatCharged ? { inputVatDocumentAmount: Number(l.inputVatDocumentAmount || 0) } : {}),
                  inputVatRecoveryPercent: taxAmount > 0 ? (companyVatEligibleForDate ? Number(form.inputVatRecoveryPercent) : 0) : undefined,
                taxAmount: taxAmount || undefined,
                qty,
                description: l.description || item?.name || (l.lineType === "expense" ? "Expense / service" : "Purchase"),
                unit: l.unit,
                warehouseId: l.warehouseId || undefined,
                binId: l.binId || undefined,
                batchNo: l.batchNo?.trim() || undefined,
                lotNo: l.lotNo?.trim() || undefined,
                expiryDate: l.expiryDate || undefined,
                expiryDateBs: l.expiryDateBs || undefined,
                serialNumbers: (l.serialText || "")
                    .split(/[\n,]+/)
                    .map((serial) => serial.trim())
                    .filter(Boolean)
            };
        });

        if (!allowIncomplete && !payloadLines.length) throw new Error("Add at least one purchase line.");
        if (allowIncomplete && payloadLines.some((line: any) => !line.accountId)) {
            throw new Error("Each purchase line needs an expense account before it can be saved.");
        }

        // Validate and Add Sundry lines
        billSundryComputed.rows.forEach(r => {
            if (Math.abs(r.amount) < 0.01 && !r.isManual) return; // Skip zero amount rows unless manual

            // Validate Sundry Name/Selection
            if (!allowIncomplete && !r.sundryId && !r.accountId) {
                throw new Error(`Bill Sundry '${r.name || "Unknown"}' is not linked to a generic ledger account. Please select a valid sundry from the dropdown.`);
            }

            // Re-check amount for posting
            if (Math.abs(r.amount) < 0.01) return;

            // Find the account for this sundry
            const sundryOpt = sundryOptions.find(o => o.id === r.sundryId);
            const accountId = r.accountId ?? sundryOpt?.accountId;

            if (allowIncomplete && !accountId) {
                throw new Error(`Bill sundry '${r.name || "Unknown"}' needs a linked account before it can be saved.`);
            }
            if (!accountId && !allowIncomplete) {
                throw new Error(`Bill Sundry '${r.name}': No linked account found.`);
            }

            if (accountId) {
                payloadLines.push({
                    accountId: accountId,
                    debit: r.type === "add" ? r.amount : 0,
                    credit: r.type === "less" ? r.amount : 0,
                    description: r.name,
                } as any);
            }
        });

        // Add Credit line for Payable
        if (form.payableAccountId && form.partyId) {
            payloadLines.push({
                accountId: form.payableAccountId,
                partyId: form.partyId,
                credit: roundMoney(total),
                debit: 0,
                description: form.memo || "Purchase from vendor",
            } as any);
        }

        const editId = searchParams.get("id");
        return {
            voucherType: "purchase",
            voucherDate: form.purchaseDate.ad || undefined,
            voucherDateBs: form.purchaseDate.bs || undefined,
            dueDate: form.dueDate.ad || undefined,
            dueDateBs: form.dueDate.bs || undefined,
            ...(form.partyId ? { partyId: form.partyId } : {}),
            memo: form.memo || "Purchase from vendor",
            additionalNote: form.notes || undefined,
            termsText: form.termsText,
            referenceNo: alternative ? form.purchaseEvidenceRef.trim() : form.referenceNo || undefined,
            purchaseDocumentKind: form.purchaseDocumentKind,
            goodsReceiptId: form.goodsReceiptId || null,
            vendorInvoiceNo: alternative ? undefined : form.vendorInvoiceNo.trim(),
            vendorInvoiceDate: alternative ? undefined : form.vendorInvoiceDate.ad || undefined,
            customsDeclarationNo: form.customsDeclarationNo.trim() || undefined,
            customsDeclarationDate: form.customsDeclarationDate || undefined,
            purchaseType: form.purchaseType,
            purchaseTypeId: form.purchaseTypeId || undefined,
            purchaseSupplyType: form.purchaseSupplyType,
            paymentMethodId: form.paymentMethodId || undefined,
            paymentMethod: form.paymentMethod || undefined,
            ...(allowIncomplete && editId && payloadLines.length === 0 ? {} : { lines: payloadLines as any }),
        } as VoucherDraftInput;
    };

    const saveOrder = async (confirm: boolean) => {
        if (!isEditMode || orderRequest.current) return false;
        orderRequest.current = true;
        const setBusy = confirm ? setSending : setLoading;
        setBusy(true);
        setError(null);
        setSuccess(null);
        try {
            if (confirm && !form.partyId) throw new Error("Select a vendor.");
            if (!form.purchaseDate.ad && !form.purchaseDate.bs) throw new Error("Enter the order date.");
            if (confirm && lines.some(line => !line.itemId && !line.description && (line.qty.trim() || line.rate.trim()))) {
                throw new Error("Select an item for each line with a quantity or rate.");
            }
            const orderItems = lines.filter(line => confirm
                ? line.itemId || line.description
                : line.itemId && Number(line.qty) > 0 && Number.isFinite(Number(line.rate)) && Number(line.rate) >= 0);
            if (confirm && !orderItems.length) throw new Error("Add at least one item.");
            const items: PurchaseOrderInput["items"] = orderItems.map((line, index) => {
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
                    taxCodeId: selectedTax(line)?.id,
                    warehouseId: line.warehouseId || undefined,
                    binId: line.binId || undefined,
                    batchNo: line.batchNo?.trim() || undefined,
                    lotNo: line.lotNo?.trim() || undefined,
                    expiryDate: line.expiryDate || undefined,
                    expiryDateBs: line.expiryDateBs || undefined,
                    serialNumbers,
                };
            });
            const sundries = billSundryComputed.rows.filter(row => Math.abs(row.amount) >= 0.01).map(row => ({
                billSundryId: row.sundryId,
                name: row.name.trim(),
                type: row.type,
                rate: Number(row.ratePct) || null,
                amount: row.amount,
            }));
            if (sundries.some(row => !row.name)) throw new Error("Select a bill sundry for each adjustment.");
            const payload = {
                status: confirm || voucherStatus === "open" ? "open" : "draft",
                ...(form.partyId ? { partyId: form.partyId } : {}),
                orderDate: form.purchaseDate.ad || undefined,
                orderDateBs: form.purchaseDate.bs || undefined,
                expectedDelivery: form.vendorInvoiceDate.ad || undefined,
                expectedDeliveryBs: form.vendorInvoiceDate.bs || undefined,
                dueDate: form.orderDueDate.ad || undefined,
                dueDateBs: form.orderDueDate.bs || undefined,
                vendorRef: form.vendorInvoiceNo || undefined,
                paymentMethodId: form.paymentMethodId || null,
                purchaseTypeId: form.purchaseTypeId || null,
                memo: form.memo || undefined,
                notes: form.notes || undefined,
                terms: form.termsText || undefined,
                items,
                sundries,
            } as PurchaseOrderInput;
            let saved: any;
            if (orderId) {
                saved = await updatePurchaseOrder(orderId, payload);
            } else {
                const fingerprint = JSON.stringify(payload);
                if (orderCreateKey.current?.fingerprint !== fingerprint) {
                    orderCreateKey.current = { fingerprint, key: crypto.randomUUID() };
                }
                try {
                    saved = await createPurchaseOrder(payload, orderCreateKey.current.key);
                } catch (err: any) {
                    if (err?.status === 409) throw new Error("Idempotency conflict: this key was reused for a changed purchase order. Start a new operation.");
                    if (err?.status === 400) throw new Error(err.message || "A valid Idempotency-Key is required.");
                    throw err;
                }
                orderCreateKey.current = null;
            }
            if (!saved?.id) throw new Error("The saved order could not be opened.");
            setVoucherStatus(saved.status);
            setForm(current => ({ ...current, referenceNo: saved.orderNo ?? current.referenceNo }));
            setOrderEditable(true);
            setOrderLoaded(true);
            setIsEditMode(false);
            setSuccess(confirm ? `Confirmed ${saved.orderNo || "purchase order"}.` : `Saved ${saved.orderNo || "purchase order"}.`);
            window.lekhalyUnsavedChanges?.clear();
            if (!orderId) router.replace(`/purchase-orders/create?id=${saved.id}`);
            return true;
        } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to save the purchase order.");
            return false;
        } finally {
            orderRequest.current = false;
            setBusy(false);
        }
    };

    const openInvoice = async () => {
        if (!orderId || orderRequest.current) return;
        orderRequest.current = true;
        setConverting(true);
        setError(null);
        try {
            const invoice = linkedInvoice ?? await convertToPurchase(orderId);
            if (!invoice?.id) throw new Error("The invoice could not be opened.");
            router.push(invoice.status === "draft"
                ? `/purchase/create?id=${invoice.id}&edit=1`
                : `/purchase/${invoice.id}`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to create the purchase invoice.");
        } finally {
            orderRequest.current = false;
            setConverting(false);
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
            if (editId) {
                res = await updateVoucherDraft(editId, buildPayload(true));
            } else {
                res = await createVoucherDraft(buildPayload(true));
            }
            if (isOfflineQueuedResponse(res)) {
                throw new Error(res.message);
            }
            const id = editId ?? res?.id ?? res?.voucherId ?? res?.data?.id;
            if (!id) throw new Error("The draft could not be saved.");
            setSuccess(id ? `Saved draft successfully.` : "Saved draft.");
            window.lekhalyUnsavedChanges?.clear();
            if (!editId) router.replace(`/purchase/create?id=${id}`);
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
        setError(null);
        setSuccess(null);
        setSending(true);
        try {
            const alternative = form.purchaseDocumentKind === "alternative";
            if (!form.paymentMethodId) throw new Error("Please select a payment method before posting.");
            if (alternative && !form.purchaseEvidenceRef.trim()) throw new Error("Enter the purchase evidence reference.");
            if (!alternative && (!form.vendorInvoiceNo.trim() || !form.vendorInvoiceDate.ad)) {
                throw new Error("Enter the vendor invoice number and date.");
            }
            const editId = searchParams.get("id");
            const payload = buildPayload();
            assertImportedGoodsHs(payload.lines, items, form.purchaseSupplyType);
            let id = editId;

            if (editId) {
                const res = await updateVoucherDraft(editId, payload);
                if (isOfflineQueuedResponse(res)) {
                    setError("Offline mode: draft saved to local storage. Go online to sync it with the server before posting.");
                    return;
                }
            } else {
                const res = await createVoucherDraft(payload);
                if (isOfflineQueuedResponse(res)) {
                    setError("Offline mode: draft saved to local storage. Go online to sync it with the server before posting.");
                    return;
                }
                id = res?.id ?? res?.voucherId ?? res?.data?.id;
            }

            if (!id) throw new Error("Failed to identify draft ID.");

            await postVoucher(id);
            setSuccess(`Purchase posted successfully.`);
            setTimeout(() => router.push("/purchase"), 1500);
        } catch (e: any) {
            setError(e?.message ?? "Something went wrong.");
        } finally {
            setSending(false);
        }
    };

    const onPreview = () => window.print();
    const onPrint = () => window.print();
    const onPrintPreview = () => window.print();

    if (!mounted) return <div className="min-h-screen" />;

    return (
        <div className="space-y-6" style={purchaseAccent[mode]} onPaste={isEditMode ? handlePaste : undefined}>
            <div className="rounded-[28px] border bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
                <PageHeader
                    headerClassName="mt-14"
                    icon={orderMode ? Truck : ShoppingBag}
                    title={searchParams.get("id") ? `${isEditMode ? "Edit" : "View"} ${documentName}` : `Create New ${documentName}`}
                    description={
                        searchParams.get("id")
                            ? `${voucherStatus ? `Status: ${voucherStatus.charAt(0).toUpperCase() + voucherStatus.slice(1)}. ` : ""}${isEditMode ? "Modify the details below." : "Click Edit to modify this document."}`
                            : "Fill in the details below to record a new purchase."
                    }
                    actions={
                        !isEditMode && searchParams.get("id") && (!orderMode || orderEditable) ? (
                            <Button
                                onClick={() => setIsEditMode(true)}
                                className="rounded-full h-10 px-8 bg-white text-slate-900 border border-slate-200 hover:!bg-[rgb(var(--purchase-accent-600))] hover:!text-white hover:!border-[rgb(var(--purchase-accent-600))] dark:bg-slate-900 dark:text-slate-100 dark:border-slate-800 transition-colors shadow-sm active:scale-95"
                            >
                                <svg className="mr-2 h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 0 002 2h11a2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                </svg>
                                Edit
                            </Button>
                        ) : undefined
                    }
                />

                {/* Alerts */}
                <div className="mb-4 grid gap-3">
                    {error ? (
                        <div className="rounded-xl border border-red-600/30 bg-red-600/10 px-3 py-2 text-sm text-red-700 whitespace-pre-line">
                            {error}
                        </div>
                    ) : null}
                    {success ? (
                        <div className="rounded-xl border border-emerald-600/30 bg-emerald-600/10 px-3 py-2 text-sm text-emerald-700">
                            {success}
                        </div>
                    ) : null}
                </div>

                {/* Top area */}
                <section className="relative mb-6">
                    <div className="absolute right-0 top-0 hidden w-[260px] flex-col gap-3 lg:flex">
                        <DualDateInput
                            ref={purchaseDateRef}
                            label={orderMode ? "Order Date" : "Purchase Date"}
                            value={form.purchaseDate}
                            accentColor={calendarAccent}
                            onChange={(next) => setForm((f) => {
                                const supplier = parties.find((party) => party.id === f.partyId);
                                const due = !orderMode ? addCreditDays(next.ad, supplier?.creditDays) : "";
                                return { ...f, purchaseDate: next, ...(due ? { dueDate: { ad: due, bs: "" } } : {}) };
                            })}
                            onEnterNext={() => safeFocus(vendorInvoiceDateRef.current)}
                            disabled={!orderMode || !isEditMode}
                        />
                        <DualDateInput
                            ref={vendorInvoiceDateRef}
                            label={orderMode ? "Expected Delivery" : "Vendor Invoice Date"}
                            value={form.vendorInvoiceDate}
                            accentColor={calendarAccent}
                            onChange={(next) => setForm((f) => ({ ...f, vendorInvoiceDate: next }))}
                            onEnterNext={() => safeFocus(vendorInvoiceNoRef.current)}
                            disabled={!isEditMode}
                        />
                        {orderMode && <DualDateInput
                            label="Due Date (optional)"
                            value={form.orderDueDate}
                            accentColor={calendarAccent}
                            onChange={(next) => setForm((current) => ({ ...current, orderDueDate: next }))}
                            disabled={!isEditMode}
                        />}
                        {!orderMode && (parties.find((party) => party.id === form.partyId)?.creditDays || form.dueDate.ad) ? <DualDateInput
                            label="Due Date"
                            value={form.dueDate}
                            accentColor={calendarAccent}
                            onChange={(next) => setForm((current) => ({ ...current, dueDate: next }))}
                            disabled={!isEditMode}
                        /> : null}
                    </div>

                    <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:hidden">
                        <DualDateInput
                            label={orderMode ? "Order Date" : "Purchase Date"}
                            value={form.purchaseDate}
                            onChange={purchaseDate => setForm(current => ({ ...current, purchaseDate }))}
                            accentColor={calendarAccent}
                            disabled={!orderMode || !isEditMode}
                        />
                        {(orderMode || form.purchaseDocumentKind === "supplier_invoice") && <DualDateInput
                            label={orderMode ? "Expected Delivery" : "Vendor Invoice Date"}
                            value={form.vendorInvoiceDate}
                            onChange={vendorInvoiceDate => setForm(current => ({ ...current, vendorInvoiceDate }))}
                            accentColor={calendarAccent}
                            disabled={!isEditMode}
                            required={!orderMode}
                        />}
                        {orderMode && <DualDateInput
                            label="Due Date (optional)"
                            value={form.orderDueDate}
                            onChange={(orderDueDate) => setForm((current) => ({ ...current, orderDueDate }))}
                            accentColor={calendarAccent}
                            disabled={!isEditMode}
                        />}
                    </div>
                    <div className="grid gap-6 lg:grid-cols-12 lg:pr-[300px]">
                        <div className="lg:col-span-4 space-y-3">
                            <label className="space-y-1 text-sm">
                                <span className="text-xs text-muted-foreground">{orderMode ? "Order No." : "Invoice No."}</span>
                                <Input
                                    ref={invoiceNoRef}
                                    value={isEditModeForSkip ? (form.referenceNo || "System generated") : (form.referenceNo || nextPurchasePreview)}
                                    onChange={(e) => setForm((f) => ({ ...f, referenceNo: e.target.value }))}
                                    placeholder="Auto-generated"
                                    className="h-11 rounded-2xl bg-slate-50/60 dark:bg-slate-900/60 font-semibold text-slate-700 dark:text-slate-200"
                                    disabled={true}
                                />
                            </label>

                            {!orderMode && <label className="block space-y-1 text-sm">
                                <span className="text-xs text-muted-foreground">Purchase documentation</span>
                                <select className="block h-10 w-full rounded-md border bg-background px-2" value={form.purchaseDocumentKind}
                                    disabled={!isEditMode} onChange={(event) => setForm((current) => ({
                                        ...current, purchaseDocumentKind: event.target.value === "alternative" ? "alternative" : "supplier_invoice"
                                    }))}>
                                    <option value="supplier_invoice">Vendor invoice</option>
                                    <option value="alternative">Alternative purchase evidence</option>
                                </select>
                            </label>}
                            {!orderMode && !fromOrder && (goodsReceipts.length > 0 || form.goodsReceiptId) && <label className="block space-y-1 text-sm">
                                <span className="text-xs text-muted-foreground">Posted goods receipt</span>
                                <select className="block h-10 w-full rounded-md border bg-background px-2" value={form.goodsReceiptId}
                                    disabled={!isEditMode} onChange={(event) => setForm((current) => ({ ...current, goodsReceiptId: event.target.value }))}>
                                    <option value="">No linked receipt</option>
                                    {goodsReceipts.map((receipt) => <option key={receipt.id} value={receipt.id}>{receipt.receiptNo || receipt.id}</option>)}
                                </select>
                            </label>}
                            {!orderMode && form.purchaseDocumentKind === "supplier_invoice" && itemTax > 0 && <label className="block space-y-1 text-sm">
                                <span className="text-xs text-muted-foreground">Eligible input VAT recovery %</span>
                                <Input type="number" min="0" max="100" step="0.01" value={form.inputVatRecoveryPercent} disabled={!isEditMode || !companyVatEligibleForDate}
                                    onChange={(event) => setForm((current) => ({ ...current, inputVatRecoveryPercent: event.target.value }))} />
                                {!companyVatEligibleForDate ? <span className="text-xs text-muted-foreground">VAT remains part of purchase cost until the company is VAT registered for this purchase date.</span> : null}
                            </label>}
                            {!orderMode && form.purchaseDocumentKind === "alternative" && <label className="block space-y-1 text-sm">
                                <span className="text-xs text-muted-foreground">Evidence reference</span>
                                <Input value={form.purchaseEvidenceRef} disabled={!isEditMode} onChange={(event) =>
                                    setForm((current) => ({ ...current, purchaseEvidenceRef: event.target.value }))} />
                            </label>}
                            {!orderMode && <>
                                <label className="block space-y-1 text-sm">
                                    <span className="text-xs text-muted-foreground">Customs declaration reference (optional)</span>
                                    <Input maxLength={100} value={form.customsDeclarationNo} disabled={!isEditMode}
                                        onChange={(event) => setForm((current) => ({ ...current, customsDeclarationNo: event.target.value }))} />
                                </label>
                                <label className="block space-y-1 text-sm">
                                    <span className="text-xs text-muted-foreground">Customs declaration date (optional)</span>
                                    <Input type="date" value={form.customsDeclarationDate} disabled={!isEditMode}
                                        onChange={(event) => setForm((current) => ({ ...current, customsDeclarationDate: event.target.value }))} />
                                </label>
                            </>}
                            {(orderMode || form.purchaseDocumentKind === "supplier_invoice") && <label className="space-y-1 text-sm">
                                <span className="text-xs text-muted-foreground">{orderMode ? "Vendor Quote Reference" : <>Vendor Invoice No. <span className="text-red-500">*</span></>}</span>
                                <Input
                                    ref={vendorInvoiceNoRef}
                                    value={form.vendorInvoiceNo}
                                    onChange={(e) => setForm((f) => ({ ...f, vendorInvoiceNo: e.target.value }))}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                            e.preventDefault();
                                            safeFocus(paymentMethodRef.current);
                                        }
                                    }}
                                    placeholder={orderMode ? "Enter vendor quote reference" : "Enter physical invoice number"}
                                    className="h-11 rounded-2xl bg-slate-50/60 dark:bg-slate-900/60"
                                    disabled={!isEditMode}
                                />
                            </label>}

                        </div>

                        <div className="lg:col-span-8 flex items-start lg:justify-center">
                            <div className="w-full max-w-[520px]">
                                <div className="text-xs text-muted-foreground">Payment method {!orderMode && <span className="text-red-500">*</span>}</div>
                                <div className="relative">
                                    <SearchableSelect
                                        buttonRef={paymentMethodRef}
                                        placeholder="Select payment methodâ€¦"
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
                                            className="absolute right-2 top-[calc(50%+4px)] -translate-y-1/2 h-7 rounded-full px-3 text-[10px] bg-[rgb(var(--purchase-accent-600))] text-white border-none hover:bg-[rgb(var(--purchase-accent-700))] shadow-sm transition-all active:scale-95"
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
                                                safeFocus(purchaseTypeRef.current);
                                            }
                                        }}
                                        placeholder="Brief description of purchase"
                                        className="mt-2 h-11 rounded-2xl bg-white dark:bg-slate-900 border-slate-200 dark:border-zinc-700"
                                        disabled={!isEditMode}
                                    />
                                </div>

                                {!orderMode && <div className="mt-4">
                                    <div className="text-xs text-muted-foreground">Supply type</div>
                                    <select aria-label="Purchase supply type" value={form.purchaseSupplyType} disabled={!isEditMode}
                                        onChange={(event) => setForm((current) => ({ ...current, purchaseSupplyType: event.target.value as "domestic" | "import" }))}
                                        className="mt-2 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 dark:border-zinc-700 dark:bg-zinc-900">
                                        <option value="domestic">Domestic purchase</option>
                                        <option value="import">Import purchase</option>
                                    </select>
                                    {form.purchaseSupplyType === "import" && <p className="mt-1 text-xs text-muted-foreground">Add the customs declaration reference and date. Import VAT and customs amounts must come from the customs documents.</p>}
                                </div>}

                                <div className="mt-4">
                                    <div className="text-xs text-muted-foreground">Purchase Type {!orderMode && <span className="text-red-500">*</span>}</div>
                                    <div className="relative">
                                        <SearchableSelect
                                            buttonRef={purchaseTypeRef}
                                            placeholder="Select purchase typeâ€¦"
                                            valueId={form.purchaseTypeId}
                                            onChange={(id, opt) => setForm((f) => ({ ...f, purchaseTypeId: id, purchaseType: opt?.name }))}
                                            options={purchaseTypes.filter((type) => companyTaxStatus === "vat_registered" || !/^\s*vat(?:\s*13|_13)(?:\s*%|\s+percent)?(?:\s+(?:sales|purchase|purchases))?\s*$/i.test(String(type.name ?? "")))}
                                            className="mt-2"
                                            buttonClassName={cn(
                                                "h-11 rounded-2xl bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-700",
                                                (!form.purchaseTypeId && isEditMode) ? "pr-[80px]" : "pr-4"
                                            )}
                                            disabled={!isEditMode}
                                            onEnterNext={() => safeFocus(vendorSelectRef.current)}
                                            onAdd={() => setAddPurchaseTypeOpen(true)}
                                        />
                                        {!form.purchaseTypeId && isEditMode && (
                                            <Button
                                                type="button"
                                                onClick={() => setAddPurchaseTypeOpen(true)}
                                                className="absolute right-2 top-[calc(50%+4px)] -translate-y-1/2 h-7 rounded-full px-3 text-[10px] bg-[rgb(var(--purchase-accent-600))] text-white border-none hover:bg-[rgb(var(--purchase-accent-700))] shadow-sm transition-all active:scale-95"
                                            >
                                                <Plus className="mr-1.5 h-3 w-3" />
                                                New
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Vendor */}
                <section className="mb-6">
                    <div className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Vendor</div>
                    <div className="relative max-w-[980px]">
                        <SearchableSelect<PartyRecord>
                            buttonRef={vendorSelectRef}
                            placeholder="Search vendorâ€¦"
                            valueId={form.partyId}
                            fallbackLabel={(form as any).partyName}
                            onChange={(id) => setForm((f) => {
                                const supplier = parties.find((party) => party.id === id);
                                const due = !orderMode ? addCreditDays(f.purchaseDate.ad, supplier?.creditDays) : "";
                                return { ...f, partyId: id, ...(due ? { dueDate: { ad: due, bs: "" } } : {}) };
                            })}
                            options={parties}
                            getLabel={(p) => p.name}
                            leftIcon={<Search className="h-4 w-4" />}
                            disabled={!isEditMode}
                            buttonClassName="h-12 rounded-2xl bg-white dark:bg-slate-900 pr-[140px]"
                        />

                        {isEditMode && (
                            <Button
                                type="button"
                                onClick={() => setAddVendorOpen(true)}
                                className="absolute right-2 top-1/2 -translate-y-1/2 h-10 rounded-full px-4 text-xs bg-[rgb(var(--purchase-accent-600))] text-white hover:bg-[rgb(var(--purchase-accent-700))] border-none shadow-lg shadow-[rgb(var(--purchase-accent-500)/0.2)] transition-all active:scale-95 font-bold uppercase tracking-widest"
                                disabled={!isEditMode}
                            >
                                <Plus className="mr-2 h-3.5 w-3.5" />
                                Add Vendor
                            </Button>
                        )}
                        {parties.find((party) => party.id === form.partyId) && (() => {
                            const party = parties.find((entry) => entry.id === form.partyId)!;
                            return <div className="mt-2 text-xs text-muted-foreground">
                                {party.address || "Address not recorded"} · {party.taxRegistrationStatus?.replaceAll("_", " ") || "registration not classified"}
                                {party.panNumber ? ` · PAN ${party.panNumber}` : ""}
                                {party.vatNumber ? ` · VAT ${party.vatNumber}` : ""}
                                {!party.panNumber && !party.vatNumber ? " · no tax number recorded" : ""}
                                {party.creditDays ? ` · ${party.creditDays} credit days` : ""}
                            </div>;
                        })()}
                    </div>
                </section>

                {/* Add Column */}
                {isEditMode && (
                    <div className="mb-3 flex flex-col items-end gap-1.5">
                        <Button
                            ref={addLineButtonRef}
                            type="button"
                            onClick={addLine} disabled={!isEditMode}
                            className="rounded-full bg-[rgb(var(--purchase-accent-600))] text-white hover:bg-[rgb(var(--purchase-accent-700))] shadow-sm transition-all active:scale-95 border-none h-10 px-6 text-xs font-bold uppercase tracking-widest"
                        >
                            <Plus className="mr-2 h-4 w-4" />
                            Add Column
                        </Button>
                    </div>
                )}

                {/* Items Details */}
                <section className="mb-8 rounded-3xl border bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                        <div><div className="text-sm font-semibold text-slate-800 dark:text-slate-100">Vendor bill lines</div><p className="mt-1 text-xs text-muted-foreground">Use stock items for tracked inventory and expense accounts for services or operating costs. You can mix both on one bill.</p></div>
                        {!orderMode && <div className="flex flex-col gap-2">
                            <span className="text-xs font-semibold text-muted-foreground">Line type · default for new lines</span>
                            <div className="inline-flex rounded-xl border bg-muted/40 p-1" role="group" aria-label="Purchase line type">
                                <button type="button" aria-pressed={defaultLineType !== "expense"} disabled={!isEditMode} onClick={() => { setDefaultLineType("stock"); setLines((current) => current.map((line, index) => index === 0 && !line.itemId && !line.expenseAccountId ? { ...line, lineType: "stock", qty: "" } : line)); }} className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${defaultLineType !== "expense" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>Inventory item</button>
                                <button type="button" aria-pressed={defaultLineType === "expense"} disabled={!isEditMode} onClick={() => { setDefaultLineType("expense"); setLines((current) => current.map((line, index) => index === 0 && !line.itemId && !line.expenseAccountId ? { ...line, lineType: "expense", qty: "1" } : line)); }} className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${defaultLineType === "expense" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>Expense account</button>
                            </div>
                        </div>}
                    </div>

                    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/30">
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead className="bg-slate-100/70 dark:bg-slate-900/40">
                                    <tr>
                                        <th className="w-[60px] px-4 py-3 text-left text-xs text-muted-foreground">S.No.</th>
                                        <th className="w-[400px] min-w-[300px] px-4 py-3 text-left text-xs text-muted-foreground">Particulars</th>
                                        <th className="w-[120px] px-4 py-3 text-left text-xs text-muted-foreground">Qty <span className="text-red-500">*</span></th>
                                        <th className="w-[100px] px-4 py-3 text-left text-xs text-muted-foreground">Unit</th>
                                        <th className="w-[140px] px-4 py-3 text-left text-xs text-muted-foreground">Rate <span className="text-red-500">*</span></th>
                                        <th className="w-[140px] px-4 py-3 text-right text-xs text-muted-foreground">Amount</th>
                                        <th className="w-[60px] px-4 py-3 text-right text-xs text-muted-foreground" />
                                    </tr>
                                </thead>

                                <tbody>
                                    {lines.map((line, idx) => {
                                        const qty = Number(line.qty || 0);
                                        const rate = Number(line.rate || 0);
                                        const amt = qty * rate;
                                        const selectedItem = items.find((it) => it.id === line.itemId);
                                        const expenseLine = line.lineType === "expense";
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
                                            <tr className="border-t border-slate-200/70 dark:border-slate-800/60">
                                                <td className="px-4 py-3 text-muted-foreground font-medium">{idx + 1}</td>
                                                <td className="px-4 py-3">
                                                    <div className="space-y-2">
                                                        {!orderMode && <select aria-label={`Line ${idx + 1} type`} value={line.lineType || "stock"} disabled={!isEditMode} onChange={(event) => updateLine(idx, { lineType: event.target.value as "stock" | "service" | "expense", itemId: "", expenseAccountId: undefined, taxCodeId: undefined, inputVatCharged: false, qty: event.target.value === "expense" ? "1" : "", unit: event.target.value === "expense" ? "each" : "", description: "", warehouseId: "", binId: "", batchNo: "", lotNo: "", expiryDate: "", serialText: "" })} className="h-8 rounded-lg border bg-background px-2 text-xs"><option value="stock">Stock item</option><option value="service">Service item</option><option value="expense">Expense account</option></select>}
                                                    {expenseLine ? <SearchableSelect<AccountRecord>
                                                        placeholder="Search expense account..."
                                                        valueId={line.expenseAccountId || ""}
                                                        onChange={(id, account) => updateLine(idx, { expenseAccountId: id, description: account?.name || "" })}
                                                        options={expenseAccounts}
                                                        getLabel={(account) => `${account.code} · ${account.name}`}
                                                        getDetail={(account) => account.name}
                                                        leftIcon={<Search className="h-4 w-4" />}
                                                        buttonClassName="h-11 rounded-2xl bg-white dark:bg-slate-900"
                                                        disabled={!isEditMode}
                                                    /> : <div className="relative">
                                                        <SearchableSelect<ItemRecord>
                                                            buttonRef={(el) => { rowRefs.current.select[idx] = el; }}
                                                            placeholder="Search itemâ€¦"
                                                            valueId={line.itemId}
                                                            onChange={(id, item) => {
                                                                updateLine(idx, {
                                                                    itemId: id,
                                                                    rate: item?.purchasePrice?.toString() || "",
                                                                    expenseAccountId: item?.expenseAccountId || undefined,
                                                                    unit: item?.unit || "",
                                                                    description: item ? `${item.name}${item.sku ? ` [${item.sku}]` : ""}` : ""
                                                                });
                                                            }}
                                                            options={items.filter((item) => expenseLine ? false : line.lineType === "service" ? item.type === "services" || item.trackInventory === false : item.type !== "services" && item.trackInventory !== false)}
                                                            getLabel={(it) => `${it.name}${it.sku ? ` [${it.sku}]` : ""}`}
                                                            getDetail={(it) => `${it.sku || it.code ? (it.sku || it.code) + ' | ' : ''}${it.hsCode ? `HS code: ${it.hsCode} | ` : ''}Stock: ${it.stock ?? 0}`}
                                                            onEnterNext={() => safeFocus(rowRefs.current.qty[idx])}
                                                            leftIcon={<Search className="h-4 w-4" />}
                                                            buttonClassName="h-11 rounded-2xl bg-white dark:bg-slate-900 pr-[100px]"
                                                            disabled={!isEditMode}
                                                        />
                                                        {isEditMode && (
                                                            <Button
                                                                type="button"
                                                                onClick={() => {
                                                                    setActiveLineIdx(idx);
                                                                    setAddItemOpen(true);
                                                                }}
                                                                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 rounded-xl px-3 text-[10px] font-medium bg-[rgb(var(--purchase-accent-600))] text-white hover:bg-[rgb(var(--purchase-accent-700))] border-none shadow-sm transition-all active:scale-95"
                                                                disabled={!isEditMode}
                                                            >
                                                                <Plus className="mr-1 h-3 w-3" />
                                                                Add Item
                                                            </Button>
                                                        )}
                                                    </div>}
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
                                                            updateLine(idx, { qty: e.target.value });
                                                            setLineErrors(prev => ({ ...prev, [idx]: { ...prev[idx], qty: undefined } }));
                                                        }}
                                                        disabled={!isEditMode}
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
                                                                }
                                                            }
                                                            if (e.key === "Enter") {
                                                                e.preventDefault();
                                                                safeFocus(rowRefs.current.rate[idx]);
                                                            }
                                                        }}
                                                        className={cn(
                                                            "h-11 rounded-2xl bg-white text-center dark:bg-slate-900",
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
                                                        placeholder="Unit"
                                                        className="h-11 rounded-2xl bg-slate-50/40 text-center dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-muted-foreground cursor-not-allowed"
                                                        disabled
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
                                                        disabled={!isEditMode}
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
                                                                }
                                                            }
                                                            if (e.key === "Enter") {
                                                                e.preventDefault();
                                                                if (rowRefs.current.select[idx + 1]) {
                                                                    safeFocus(rowRefs.current.select[idx + 1]);
                                                                } else {
                                                                    safeFocus(addLineButtonRef.current);
                                                                }
                                                            }
                                                        }}
                                                        className={cn(
                                                            "h-11 rounded-2xl bg-white text-center dark:bg-slate-900",
                                                            lineErrors[idx]?.rate && "border-red-500 focus:ring-red-200"
                                                        )}
                                                    />
                                                    {lineErrors[idx]?.rate && (
                                                        <div className="mt-1 text-[10px] text-red-500 font-medium text-center">
                                                            {lineErrors[idx].rate}
                                                        </div>
                                                    )}
                                                </td>

                                                <td className="px-4 py-3 text-right font-semibold">
                                                    <MoneyText value={amt} />
                                                {(line.itemId || expenseLine) && (orderMode || form.purchaseDocumentKind === "supplier_invoice") && <label className="mt-1 block text-xs text-muted-foreground">
                                                        Tax code
                                                        <select className="block w-full rounded border bg-background p-1" aria-label="Line tax code"
                                                            disabled={!isEditMode} value={selectedTax(line)?.id ?? ""}
                                                            onChange={(event) => updateLine(idx, { taxCodeId: event.target.value })}>
                                                            <option value="">No VAT</option>
                                                            {taxCodes.map((code) => <option key={code.id} value={code.id}>{code.name} ({code.rate}%)</option>)}
                                                        </select>
                                                        {!orderMode && selectedTax(line) && <span className="mt-2 flex items-start gap-2 text-xs normal-case">
                                                            <input type="checkbox" checked={Boolean(line.inputVatCharged)} disabled={!isEditMode || !inputVatEvidenceAvailable}
                                                                onChange={(event) => updateLine(idx, { inputVatCharged: event.target.checked })} />
                                                            <span>
                                                                {importVatDocumentAvailable && !supplierVatInvoiceAvailable ? "Import VAT shown on customs document" : "VAT shown on vendor invoice"}
                                                                {!inputVatEvidenceAvailable && <span className="block text-muted-foreground">Add a valid vendor VAT invoice or import customs declaration first. The item's tax treatment remains unchanged; input VAT is zero.</span>}
                                                            </span>
                                                        </span>}
                                                        {!orderMode && importVatDocumentAvailable && line.inputVatCharged && <label className="mt-2 block text-xs normal-case">
                                                            VAT amount from customs document
                                                            <input type="number" min="0" step="0.01" value={line.inputVatDocumentAmount ?? ""}
                                                                onChange={(event) => updateLine(idx, { inputVatDocumentAmount: event.target.value })}
                                                                className="mt-1 block h-9 w-full rounded border bg-background px-2" />
                                                        </label>}
                                                    </label>}
                                                </td>

                                                <td className="px-4 py-3 text-right">
                                                    {isEditMode && (
                                                        <button
                                                            type="button"
                                                            onClick={() => removeLine(idx)}
                                                            disabled={!isEditMode}
                                                            className={cn(
                                                                "inline-flex h-10 w-10 items-center justify-center rounded-xl border text-red-600 hover:bg-red-50",
                                                                (lines.length === 1 || !isEditMode) && "pointer-events-none opacity-50"
                                                            )}
                                                            title="Remove line"
                                                        >
                                                            <Trash2 className="h-4 w-4" />
                                                        </button>
                                                    )}
                                                </td>
                                            </tr>
                                            {needsInventoryFields && (
                                                <tr className="border-t border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40">
                                                    <td />
                                                    <td colSpan={6} className="px-4 py-3">
                                                        <div className="grid gap-3 md:grid-cols-6">
                                                            {inventorySettings?.warehousesEnabled && (
                                                                <select value={line.warehouseId || inventorySettings.defaultWarehouseId || ""} disabled={!isEditMode} onChange={(event) => updateLine(idx, { warehouseId: event.target.value, binId: "" })} className="h-10 rounded-xl border bg-white px-3 text-xs dark:bg-slate-900">
                                                                    <option value="">Warehouse</option>
                                                                    {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
                                                                </select>
                                                            )}
                                                            {inventorySettings?.binsEnabled && (
                                                                <select value={line.binId || ""} disabled={!line.warehouseId || !isEditMode} onChange={(event) => updateLine(idx, { binId: event.target.value })} className="h-10 rounded-xl border bg-white px-3 text-xs dark:bg-slate-900">
                                                                    <option value="">Bin</option>
                                                                    {bins.map((bin) => <option key={bin.id} value={bin.id}>{bin.name}</option>)}
                                                                </select>
                                                            )}
                                                            {inventorySettings?.batchTrackingEnabled && <Input value={line.batchNo || ""} onChange={(e) => updateLine(idx, { batchNo: e.target.value })} placeholder={selectedItem?.tracksBatch ? "Batch Number *" : "Batch Number"} className="h-10 rounded-xl text-xs" />}
                                                            {inventorySettings?.lotTrackingEnabled && <Input value={line.lotNo || ""} onChange={(e) => updateLine(idx, { lotNo: e.target.value })} placeholder={selectedItem?.tracksLot ? "Lot Number *" : "Lot Number"} className="h-10 rounded-xl text-xs" />}
                                                            {inventorySettings?.expiryTrackingEnabled && <Input type="date" aria-label="Expiry Date" title="Expiry Date" value={line.expiryDate || ""} onChange={(e) => updateLine(idx, { expiryDate: e.target.value })} className="h-10 rounded-xl text-xs" />}
                                                            {selectedItem?.isSerialized && inventorySettings?.serialTrackingEnabled && (
                                                                <textarea value={line.serialText || ""} onChange={(event) => updateLine(idx, { serialText: event.target.value })} placeholder="Serial numbers" className="min-h-10 rounded-xl border bg-white px-3 py-2 text-xs dark:bg-slate-900 md:col-span-2" />
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                            </React.Fragment>
                                        );
                                    })}

                                    <tr className="border-t bg-slate-100/60 font-semibold dark:bg-slate-900/40">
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
                    {isEditMode && (
                        <Button
                            ref={addSundryButtonRef}
                            type="button"
                            onClick={addSundry} disabled={!isEditMode}
                            className="rounded-full h-10 px-4 bg-[rgb(var(--purchase-accent-600))] hover:bg-[rgb(var(--purchase-accent-700))] text-white border-none hover:!bg-[rgb(var(--purchase-accent-600))] hover:!text-white hover:!border-[rgb(var(--purchase-accent-600))] dark:bg-slate-900 dark:text-slate-100 dark:border-slate-800 transition-colors shadow-sm active:scale-95"
                        >
                            <Plus className="mr-2 h-4 w-4" />
                            Add Sundry Column
                        </Button>
                    )}
                </div>

                {/* BILL SUNDRY */}
                <section className="mb-6">
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
                        <div className="mr-4 text-sm font-semibold text-slate-700 dark:text-slate-200">Bill Sundry Details</div>
                        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                            <table className="min-w-full text-sm">
                                <thead className="bg-slate-100/70 dark:bg-slate-900/40">
                                    <tr>
                                        <th className="w-[70px] px-3 py-2 text-left text-xs text-muted-foreground">S.N.</th>
                                        <th className="px-3 py-2 text-left text-xs text-muted-foreground">Bill Sundry</th>
                                        <th className="w-[140px] px-3 py-2 text-right text-xs text-muted-foreground">@</th>
                                        <th className="w-[200px] px-3 py-2 text-right text-xs text-muted-foreground">Amount (Rs.)</th>
                                        <th className="w-[60px] px-3 py-2 text-right text-xs text-muted-foreground" />
                                    </tr>
                                </thead>

                                <tbody>
                                    {billSundryComputed.rows.map((r, i) => (
                                        <tr key={r.id} className="border-t border-slate-200/70 dark:border-slate-800/60">
                                            <td className="px-3 py-2 text-muted-foreground">{i + 1}</td>
                                            <td className="px-3 py-2">
                                                <div className="relative">
                                                    <SearchableSelect<BillSundryRecord>
                                                        buttonRef={(el) => { sundryRefs.current.select[i] = el; }}
                                                        placeholder="Search sundryâ€¦"
                                                        valueId={r.sundryId || ""}
                                                        fallbackLabel={r.name}
                                                        onChange={(id, opt) => {
                                                            if (opt) {
                                                                updateSundry(r.id, {
                                                                    sundryId: opt.id,
                                                                    accountId: undefined,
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
                                                                safeFocus(notesRef.current);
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
                                                                    safeFocus(notesRef.current);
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
                                                    />
                                                    {!r.sundryId && r.id !== "discount" && r.id !== "vat" && !r.accountId && (
                                                        <Button
                                                            type="button"
                                                            onClick={() => {
                                                                setActiveSundryIdx(i);
                                                                setAddSundryOpen(true);
                                                            }}
                                                            className="absolute z-10 right-7 top-1/2 -translate-y-1/2 h-7 rounded-lg px-1.5 text-[10px] font-medium bg-[rgb(var(--purchase-accent-600))] text-white hover:bg-[rgb(var(--purchase-accent-700))] border-none shadow-sm transition-all active:scale-95"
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
                                                        ref={(el) => { if (el) sundryRefs.current.rate[i] = el; }}
                                                        type="number"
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
                                                                    safeFocus(notesRef.current);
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
                                                                    safeFocus(notesRef.current);
                                                                    return;
                                                                }
                                                                e.preventDefault();
                                                                if (sundryRefs.current.amount[i]) {
                                                                    safeFocus(sundryRefs.current.amount[i]);
                                                                } else if (sundryRefs.current.select[i + 1]) {
                                                                    safeFocus(sundryRefs.current.select[i + 1]);
                                                                }
                                                            }
                                                        }}
                                                        disabled={r.id === "vat" || !isEditMode}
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
                                                                        safeFocus(notesRef.current);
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
                                                                        safeFocus(notesRef.current);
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
                                                            disabled={!isEditMode || r.id === "vat"}
                                                            className="h-8 w-24 rounded-lg border-slate-200 bg-white px-2 text-right text-sm dark:border-zinc-800 dark:bg-zinc-900/40"
                                                        />
                                                    </div>
                                                    {r.type === "less" ? ")" : null}
                                                </div>
                                            </td>
                                            <td className="px-3 py-2 text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => removeSundry(r.id)}
                                                    disabled={r.id === "vat" || r.id === "discount" || !isEditMode}
                                                    className={cn(
                                                        "inline-flex h-9 w-9 items-center justify-center rounded-xl border text-red-600 hover:bg-red-50",
                                                        (billSundries.length <= 1 || r.id === "vat" || r.id === "discount" || !isEditMode) && "pointer-events-none opacity-50"
                                                    )}
                                                    title="Remove"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </td>
                                        </tr>
                                    ))}

                                    <tr className="border-t bg-slate-50/50 font-bold dark:bg-zinc-900/50">
                                        <td colSpan={3} className="px-3 py-3 text-right text-slate-500">Net Bill Sundry</td>
                                        <td className="px-3 py-3 text-right">
                                            <span className={cn(billSundryComputed.net >= 0 ? "text-emerald-600" : "text-red-600")}>
                                                {billSundryComputed.net < 0 ? "-" : "+"} <MoneyText value={Math.abs(billSundryComputed.net)} />
                                            </span>
                                        </td>
                                        <td />
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>

                {/* BOTTOM SUMMARY ACTIONS */}
                <section className="grid gap-6 lg:grid-cols-12">
                    <div className="lg:col-span-6 rounded-3xl border bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
                        <div className="mb-3 text-sm font-semibold">Summary</div>

                        <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5 dark:border-slate-800 dark:bg-slate-900/30">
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
                                <div className="text-sm font-semibold text-[color:rgb(var(--purchase-accent-600))] dark:text-[color:rgb(var(--purchase-accent-400))]">
                                    <MoneyText value={total} />
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="lg:col-span-6 rounded-3xl border bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
                        <div className="mb-2 flex items-center justify-between">
                            <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">Additional notes</div>
                            <div className="text-xs text-muted-foreground">
                                BS: <span className="font-medium text-foreground">{form.purchaseDate.bs || "â€”"}</span>{" "}
                                <span className="text-muted-foreground">({form.purchaseDate.ad || "â€”"})</span>
                            </div>
                        </div>
                        <label className="mb-4 block space-y-2">
                            <span className="text-sm font-semibold">Terms &amp; Conditions</span>
                            <textarea
                                ref={termsRef}
                                value={form.termsText}
                                onChange={event => setForm(current => ({ ...current, termsText: event.target.value }))}
                                disabled={!isEditMode}
                                className="min-h-24 w-full rounded-2xl border bg-slate-50/60 p-3 text-sm dark:border-zinc-800 dark:bg-zinc-900"
                            />
                        </label>


                        <Input
                            ref={notesRef}
                            value={form.notes}
                            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                            onKeyDown={(e) => {
                                if (e.key === "ArrowUp") {
                                    e.preventDefault();
                                    const lastSundryIdx = billSundryComputed.rows.length - 1;
                                    safeFocus(sundryRefs.current.rate[lastSundryIdx]);
                                }
                            }}
                            placeholder="Internal record notes..."
                            className="h-11 rounded-2xl bg-slate-50/60 dark:bg-zinc-900 dark:border-zinc-800"
                            disabled={!isEditMode}
                        />

                        <div className="mt-8 flex flex-wrap items-center justify-end gap-2">
                            <Button
                                type="button"
                                onClick={onSave}
                                disabled={loading || sending || !isEditMode}
                                className="flex-1 md:flex-none rounded-2xl h-12 px-6 font-bold text-xs uppercase tracking-widest transition-all active:scale-95 bg-[rgb(var(--purchase-accent-600))] text-white hover:bg-[rgb(var(--purchase-accent-700))] border-none shadow-lg shadow-[rgb(var(--purchase-accent-500)/0.2)]"
                            >
                                <Save className="mr-2 h-4 w-4" />
                                {loading ? "Saving..." : orderMode && voucherStatus === "open" ? "Save Changes" : "Save Draft"}
                            </Button>

                            <Button
                                onClick={onPost}
                                disabled={loading || sending || !isEditMode}
                                className="flex-1 md:flex-none rounded-2xl h-12 px-10 font-black text-xs uppercase tracking-widest shadow-xl transition-all hover:scale-105 active:scale-95 shadow-[rgb(var(--purchase-accent-500)/0.25)] bg-[rgb(var(--purchase-accent-600))] text-white hover:bg-[rgb(var(--purchase-accent-700))] border-none"
                            >
                                <Send className="mr-2 h-4 w-4" />
                                {sending ? (orderMode ? "Confirming..." : "Posting...") : orderMode ? "Confirm Order" : "Post & Finalize"}
                            </Button>

                            <Button
                                type="button"
                                data-unsaved-ignore
                                onClick={onPreview}
                                className="flex-1 md:flex-none rounded-2xl h-12 px-6 font-bold text-xs uppercase tracking-widest transition-all active:scale-95 bg-[rgb(var(--purchase-accent-600))] text-white hover:bg-[rgb(var(--purchase-accent-700))] border-none shadow-md shadow-[rgb(var(--purchase-accent-500)/0.1)]"
                            >
                                <Eye className="mr-2 h-4 w-4" />
                                Preview
                            </Button>

                            <Button
                                type="button"
                                data-unsaved-ignore
                                onClick={onPrint}
                                className="flex-1 md:flex-none rounded-2xl h-12 px-6 font-bold text-xs uppercase tracking-widest transition-all active:scale-95 bg-[rgb(var(--purchase-accent-600))] text-white hover:bg-[rgb(var(--purchase-accent-700))] border-none shadow-md shadow-[rgb(var(--purchase-accent-500)/0.1)]"
                            >
                                <Printer className="mr-2 h-4 w-4" />
                                Print
                            </Button>

                            <Button
                                type="button"
                                onClick={onPrintPreview}
                                className="flex-1 md:flex-none rounded-2xl h-12 px-6 font-bold text-xs uppercase tracking-widest transition-all active:scale-95 bg-[rgb(var(--purchase-accent-600))] text-white hover:bg-[rgb(var(--purchase-accent-700))] border-none shadow-md shadow-[rgb(var(--purchase-accent-500)/0.1)]"
                            >
                                <FileText className="mr-2 h-4 w-4" />
                                Print Preview
                            </Button>
                            {orderMode && orderLoaded && !isEditMode && (linkedInvoice || voucherStatus !== "cancelled") && (
                                <Button type="button" onClick={openInvoice} disabled={converting} className="flex-1 md:flex-none rounded-2xl h-12 px-6 font-bold text-xs uppercase tracking-widest bg-[rgb(var(--purchase-accent-600))] text-white hover:bg-[rgb(var(--purchase-accent-700))] border-none">
                                    <FileText className="mr-2 h-4 w-4" />
                                    {converting ? "Opening..." : linkedInvoice ? "Open Invoice" : "Create Invoice"}
                                </Button>
                            )}
                        </div>
                    </div>
                </section>
            </div>

            {/* Dialogs */}
            <AddItemDialog
                open={addItemOpen}
                onClose={() => setAddItemOpen(false)}
                onSuccess={(newItem) => {
                    setItems(prev => [...prev, newItem]);
                    if (activeLineIdx !== null) {
                        updateLine(activeLineIdx, {
                            lineType: newItem.type === "services" || newItem.trackInventory === false ? "service" : "stock",
                            itemId: newItem.id,
                            rate: newItem.purchasePrice?.toString() || ""
                        });
                        setTimeout(() => safeFocus(rowRefs.current.qty[activeLineIdx]), 50);
                    }
                }}
            />
            <AddVendorDialog
                open={addVendorOpen}
                onClose={() => setAddVendorOpen(false)}
                onSuccess={(newVendor) => {
                    setParties(prev => [...prev, newVendor]);
                    setForm(f => ({ ...f, partyId: newVendor.id }));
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
            <AddTradeTypeDialog
                open={addPurchaseTypeOpen}
                onClose={() => setAddPurchaseTypeOpen(false)}
                onSuccess={(st) => {
                    setPurchaseTypes(prev => [...prev, st]);
                    setForm(f => ({ ...f, purchaseTypeId: st.id, purchaseType: st.name }));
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
        </div>
    );
}
