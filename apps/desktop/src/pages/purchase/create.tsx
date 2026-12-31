"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import PageHeader from "@/components/app/page-header";
import { useRegisterSaveDraftBeforeLeave } from "@/components/app/unsaved-changes";
import DualDateInput from "@/components/app/dual-date-input";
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
    ShoppingBag,
    CreditCard
} from "lucide-react";
import { Link } from "react-router-dom";
import { toBs } from "@/lib/dates/bs";
import { useNavigate, useSearchParams } from "react-router-dom";
import { listPaymentMethods } from "@/lib/api/payment-methods";
import { listPurchaseTypes } from "../../lib/api/purchase-types"; // New API
import AddPaymentMethodDialog from "@/components/app/add-payment-method-dialog";
import AddTradeTypeDialog from "../../components/app/add-trade-type-dialog";
import { getInventorySettings, type InventorySettings } from "@/lib/api/inventory";
import { listWarehouses, type Warehouse } from "@/lib/api/warehouses";
import { listTaxes } from "@/lib/api/taxes";
import { getCompany } from "@/lib/api/auth";
import { lineTaxes, type DocumentTaxCode } from "@/lib/transaction-tax";

const PURCHASE_INVOICE_DRAFT_KEY = "lekhaly.purchaseInvoiceSourceDraft";

type Line = {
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
            return labelText.includes(q);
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
            const menuHeight = Math.max(120, Math.min(360, window.innerHeight - 16));
            const menuWidth = Math.max(250, Math.min(rect.width, window.innerWidth - 16));
            const spaceBelow = window.innerHeight - rect.bottom;
            const openAbove = spaceBelow < menuHeight + 8 && rect.top > spaceBelow;
            const top = openAbove
                ? Math.max(8, rect.top - menuHeight - 8)
                : Math.min(rect.bottom + 8, window.innerHeight - menuHeight - 8);
            setMenuStyle({
                position: "fixed",
                top,
                left: Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8)),
                width: menuWidth,
                maxHeight: menuHeight,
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
                        style={menuStyle}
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
                                                active ? "bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300" : "hover:bg-slate-50 dark:hover:bg-slate-800/50",
                                                selected && !active && "bg-slate-50 dark:bg-slate-800/30"
                                            )}
                                        >
                                            <div className="flex flex-1 items-center justify-between gap-2 overflow-hidden">
                                                <span className="truncate font-medium">{labelText}</span>
                                                {getDetail && getDetail(o) && (
                                                    <span className={cn("text-xs whitespace-nowrap", selected ? "text-orange-600/80" : "text-muted-foreground")}>
                                                        {getDetail(o)}
                                                    </span>
                                                )}
                                            </div>
                                            {selected ? <Check className="h-4 w-4 text-orange-600" /> : null}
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
                                            className="mt-3 rounded-full h-8 px-4 text-[10px] bg-orange-600 hover:bg-orange-700 text-white border-none"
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

function assertImportedGoodsHs(lines: Array<{ itemId?: string }>, items: ItemRecord[], supplyType?: "domestic" | "import") {
    const missingIndex = lines.findIndex((line) => {
        const item = items.find((candidate) => candidate.id === line.itemId);
        return item?.type === "goods" && (supplyType === "import" || item.origin === "imported") && (item.hsCode?.replace(/\D/g, "").length ?? 0) < 4;
    });
    if (missingIndex >= 0) throw new Error(`Line ${missingIndex + 1}: Imported goods require an HS code with at least four digits before posting.`);
}

export default function PurchaseCreatePage() {
    const [mounted, setMounted] = React.useState(false);

    const purchaseDateRef = React.useRef<HTMLInputElement>(null);
    const vendorInvoiceDateRef = React.useRef<HTMLInputElement>(null);
    const invoiceNoRef = React.useRef<HTMLInputElement>(null);
    const vendorInvoiceNoRef = React.useRef<HTMLInputElement>(null);
    const payableAccountRef = React.useRef<HTMLButtonElement>(null);
    const purchaseTypeRef = React.useRef<HTMLButtonElement>(null);
    const memoRef = React.useRef<HTMLInputElement>(null);
    const referenceNoRef = React.useRef<HTMLInputElement>(null);
    const vendorSelectRef = React.useRef<HTMLButtonElement>(null);
    const paymentMethodRef = React.useRef<HTMLButtonElement>(null);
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
    const [items, setItems] = React.useState<ItemRecord[]>([]);
    const [sundryOptions, setSundryOptions] = React.useState<BillSundryRecord[]>([]);
    const [paymentMethods, setPaymentMethods] = React.useState<any[]>([]);
    const [purchaseTypes, setPurchaseTypes] = React.useState<any[]>([]);
    const [taxCodes, setTaxCodes] = React.useState<DocumentTaxCode[]>([]);
    const [companyTaxStatus, setCompanyTaxStatus] = React.useState("unknown");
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
        payableAccountId: "",
        purchaseDate: { bs: "", ad: "" },
        vendorInvoiceDate: { bs: "", ad: "" },
        customsDeclarationNo: "",
        customsDeclarationDate: { bs: "", ad: "" },
        referenceNo: "",
        vendorInvoiceNo: "",
        purchaseDocumentKind: "supplier_invoice" as "supplier_invoice" | "alternative",
        purchaseSupplyType: "domestic" as "domestic" | "import",
        purchaseEvidenceRef: "",
        paymentMethod: "" as any,
        paymentMethodId: "",
        purchaseType: "vat_13" as any,
        purchaseTypeId: "",
        inputVatRecoveryPercent: "0",
        memo: "",
        notes: "",
        termsText: "",
    });

    const [lines, setLines] = React.useState<Line[]>([{ itemId: "", qty: "", rate: "" }]);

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

    const defaultPayable = React.useMemo(() => accounts[0]?.id ?? "", [accounts]);

    React.useEffect(() => setMounted(true), []);

    const ui = useUiState();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
  const { preview: nextPurchasePreview } = useNextVoucherNumber("purchase", !!searchParams.get("id"));
    const [isEditMode, setIsEditMode] = React.useState(true); // false when viewing existing voucher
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
            vendorInvoiceDate: { bs, ad },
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
            listAccounts({ type: "liability", take: 200 }),
            listItems({ take: 200 }),
            listBillSundries({ take: 100 }),
            listPaymentMethods({ isActive: true }),
            listPurchaseTypes({ isActive: true }),
            listTaxes({ isActive: true, take: 100 }),
            getCompany(),
            getInventorySettings(),
            listWarehouses({ isActive: true })
        ])
            .then(([p, a, i, s, pm, pt, taxes, company, inv, wh]) => {
                if (!alive) return;
                setParties(normalizeList<PartyRecord>(p));
                setAccounts(normalizeList<AccountRecord>(a));
                setItems(normalizeList<ItemRecord>(i));
                const opts = normalizeList<BillSundryRecord>(s);
                setSundryOptions(opts);
                setPaymentMethods(normalizeList<any>(pm));
                setPurchaseTypes(normalizeList<any>(pt));
                setTaxCodes(normalizeList<DocumentTaxCode>(taxes));
                setCompanyTaxStatus(company?.taxRegistrationStatus ?? "unknown");
                setCompanyVatEffectiveDate(company?.vatEffectiveDate ?? null);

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
                if (!editId && typeof window !== "undefined") {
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
                                    purchaseDocumentKind: draft.purchaseDocumentKind === "alternative" ? "alternative" : "supplier_invoice",
                                    purchaseEvidenceRef: draft.purchaseEvidenceRef || "",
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
                }                if (editId) {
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
                            vendorInvoiceNo: v.vendorInvoiceNo || "",
                            purchaseDocumentKind: v.purchaseDocumentKind === "alternative" ? "alternative" : "supplier_invoice",
                            purchaseSupplyType: v.purchaseSupplyType === "import" ? "import" : "domestic",
                            customsDeclarationNo: v.customsDeclarationNo || "",
                            customsDeclarationDate: {
                                ad: parseDate(v.customsDeclarationDate),
                                bs: v.customsDeclarationDate ? toBs(parseDate(v.customsDeclarationDate)) : ""
                            },
                            purchaseEvidenceRef: v.purchaseDocumentKind === "alternative" ? v.referenceNo || "" : "",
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
                        if (itemLines.length > 0) setLines(itemLines);

                        // Populate Sundries
                        const sundryLines = vLines.filter((l: any) => !l.itemId && l.accountId && (!v.purchaseOrderId || !l.partyId));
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
    }, []);

    const itemsSubtotal = React.useMemo(() => {
        return lines.reduce((sum, l) => sum + Number(l.qty || 0) * Number(l.rate || 0), 0);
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
    }, [billSundries, itemsSubtotal]);

    const totalQty = React.useMemo(() => {
        return lines.reduce((sum, l) => sum + Number(l.qty || 0), 0);
    }, [lines]);

    const totalRate = React.useMemo(() => {
        return lines.reduce((sum, l) => sum + Number(l.rate || 0), 0);
    }, [lines]);

    const taxableAmount = React.useMemo(() => {
        return lines.reduce((sum, l) => {
            const item = items.find((it) => it.id === l.itemId);
            const isTaxable = fromOrder ? Boolean(l.taxCodeId) : !!item?.taxCodeId;
            return isTaxable ? sum + Number(l.qty || 0) * Number(l.rate || 0) : sum;
        }, 0);
    }, [lines, items, fromOrder]);

    const nonTaxableAmount = React.useMemo(() => {
        return lines.reduce((sum, l) => {
            const item = items.find((it) => it.id === l.itemId);
            const isTaxable = !!item?.taxCodeId;
            return !isTaxable ? sum + Number(l.qty || 0) * Number(l.rate || 0) : sum;
        }, 0);
    }, [lines, items, fromOrder]);

    const otherSundryTotal = React.useMemo(() => {
        return billSundryComputed.rows
            .filter((r) => r.id !== "vat" && r.id !== "discount" && !(fromOrder && ["vat", "discount"].includes(r.name.toLowerCase())))
            .reduce((sum, r) => sum + (r.type === "add" ? r.amount : -r.amount), 0);
    }, [billSundryComputed, fromOrder]);

    function selectedTax(line: Line) {
        if (!fromOrder && form.purchaseDocumentKind === "alternative") return undefined;
        const item = items.find((entry) => entry.id === line.itemId);
        const id = line.taxCodeId ?? item?.taxCodeId ?? item?.taxCodeIds?.[0];
        return taxCodes.find((code) => code.id === id);
    }
    function purchaseLineTax(line: Line) {
        if (!line.inputVatCharged) return { vat: 0, added: 0 };
        if (form.purchaseSupplyType === "import") {
            const amount = Math.max(0, Number(line.inputVatDocumentAmount || 0));
            return { vat: amount, added: amount };
        }
        const tax = selectedTax(line);
        return lineTaxes(Number(line.qty || 0) * Number(line.rate || 0), tax ? [tax] : []);
    }
    const selectedSupplier = parties.find((party) => party.id === form.partyId);
    const supplierVatInvoiceAvailable = Boolean(
        selectedSupplier &&
        (selectedSupplier.taxRegistrationStatus === "vat_registered" ||
            (selectedSupplier.taxRegistrationStatus === "unknown" && selectedSupplier.vatNumber?.trim())) &&
        form.purchaseDocumentKind === "supplier_invoice" && form.vendorInvoiceNo.trim() && form.vendorInvoiceDate.ad
    );
    const importVatDocumentAvailable = Boolean(form.purchaseSupplyType === "import" && form.customsDeclarationNo.trim() && form.customsDeclarationDate.ad);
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
    const total = itemsSubtotal + billSundryComputed.net + itemTax;

    const updateLine = (idx: number, patch: Partial<Line>) => {
        window.lekhalyUnsavedChanges?.markDirty();
        if (patch.itemId) {
            const item = items.find(it => it.id === patch.itemId);
            if (item) {
                patch.unit = item.unit || "";
                patch.rate = item.purchasePrice?.toString() || "";
                patch.expenseAccountId = item.expenseAccountId || undefined;
                patch.warehouseId = inventorySettings?.defaultWarehouseId || "";
                patch.binId = "";
                patch.batchNo = "";
                patch.lotNo = "";
                patch.expiryDate = "";
                patch.expiryDateBs = "";
                patch.serialText = "";
                patch.inputVatCharged = false;
                patch.taxCodeId = undefined;
                patch.taxRate = undefined;
            }
        }
        setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
    };

    const [pendingFocusIndex, setPendingFocusIndex] = React.useState<number | null>(null);

    const addLine = () => {
        window.lekhalyUnsavedChanges?.markDirty();
        setLines((prev) => {
            setPendingFocusIndex(prev.length);
            return [...prev, { itemId: "", qty: "", rate: "", unit: "", warehouseId: inventorySettings?.defaultWarehouseId || "" }];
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

    const removeLine = (idx: number) => {
        window.lekhalyUnsavedChanges?.markDirty();
        setLines((prev) => prev.filter((_, i) => i !== idx));
    };

    const updateSundry = (id: string, patch: Partial<BillSundryRow>) => {
        window.lekhalyUnsavedChanges?.markDirty();
        setBillSundries((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    };

    const addSundry = () => {
        window.lekhalyUnsavedChanges?.markDirty();
        setBillSundries((prev) => [
            ...prev,
            { id: crypto.randomUUID(), name: "", type: "add", ratePct: "0" },
        ]);
    };

    const removeSundry = (id: string) => {
        window.lekhalyUnsavedChanges?.markDirty();
        setBillSundries((prev) => prev.filter((r) => r.id !== id));
    };

    const buildPayload = (allowIncompleteDraft = false): VoucherDraftInput => {
        const alternative = form.purchaseDocumentKind === "alternative";
        if (!allowIncompleteDraft && !form.partyId) {
            throw new Error("Vendor is required.");
        }
        if (!allowIncompleteDraft && !form.payableAccountId) {
            throw new Error("Payable account is required. Please ensure liability accounts are set up.");
        }
        // Validate Items lines
        if (!allowIncompleteDraft) lines.forEach((l, idx) => {
            if (!l.itemId) {
                throw new Error(`Line ${idx + 1}: Item is required.`);
            }
            const qty = Number(l.qty);
            const rate = Number(l.rate);
            if (isNaN(qty) || qty <= 0) {
                throw new Error(`Line ${idx + 1}: Quantity must be greater than zero.`);
            }
            if (!l.rate.trim() || !Number.isFinite(rate) || (fromOrder ? rate < 0 : rate <= 0)) {
                throw new Error(`Line ${idx + 1}: Rate is required and must be greater than zero.`);
            }
            const item = items.find(it => it.id === l.itemId);
            const tracked = item && item.type !== "services" && item.trackInventory !== false && inventorySettings?.inventoryTrackingEnabled;
            const serialNumbers = (l.serialText || "")
                .split(/[\n,]+/)
                .map((serial) => serial.trim())
                .filter(Boolean);
            if (tracked && inventorySettings?.requireWarehouseOnMovements && !l.warehouseId && !inventorySettings.defaultWarehouseId) {
                throw new Error(`Line ${idx + 1}: Warehouse is required.`);
            }
            if (tracked && item?.tracksBatch && !l.batchNo?.trim()) {
                throw new Error(`Line ${idx + 1}: Batch number is required.`);
            }
            if (tracked && item?.tracksLot && !l.lotNo?.trim()) {
                throw new Error(`Line ${idx + 1}: Lot number is required.`);
            }
            if (tracked && item?.tracksExpiry && !l.expiryDate && !l.expiryDateBs) {
                throw new Error(`Line ${idx + 1}: Expiry date is required.`);
            }
            if (tracked && item?.isSerialized && serialNumbers.length !== qty) {
                throw new Error(`Line ${idx + 1}: Enter ${qty} serial number(s).`);
            }
        });

        const payloadLines: any[] = allowIncompleteDraft
            ? lines.filter(l => l.itemId || l.description || l.qty.trim() || l.rate.trim()).map((l) => {
                const item = items.find(it => it.id === l.itemId);
                const qty = l.qty.trim() && Number.isFinite(Number(l.qty)) ? Number(l.qty) : undefined;
                const rate = l.rate.trim() && Number.isFinite(Number(l.rate)) ? Number(l.rate) : undefined;
                const accountId = l.expenseAccountId || item?.expenseAccountId;
                const taxAmount = qty != null && rate != null ? purchaseLineTax(l).vat : 0;
                return {
                    ...(l.itemId ? { itemId: l.itemId } : {}),
                    ...(accountId ? { accountId } : {}),
                    ...(qty != null ? { qty } : {}),
                    ...(qty != null && rate != null ? { debit: fromOrder ? Math.round(qty * rate * 100) / 100 : qty * rate } : {}),
                    ...(selectedTax(l) ? { taxCodeId: selectedTax(l)?.id, inputVatCharged: Boolean(l.inputVatCharged) } : {}),
                    ...(taxAmount > 0 ? { taxAmount, inputVatRecoveryPercent: companyVatEligibleForDate ? Number(form.inputVatRecoveryPercent) : 0 } : {}),
                    ...(l.description ? { description: l.description } : {}),
                    ...(l.unit ? { unit: l.unit } : {}),
                    ...(l.warehouseId ? { warehouseId: l.warehouseId } : {}),
                    ...(l.binId ? { binId: l.binId } : {}),
                    ...(l.batchNo?.trim() ? { batchNo: l.batchNo.trim() } : {}),
                    ...(l.lotNo?.trim() ? { lotNo: l.lotNo.trim() } : {}),
                    ...(l.expiryDate ? { expiryDate: l.expiryDate } : {}),
                    ...(l.expiryDateBs ? { expiryDateBs: l.expiryDateBs } : {}),
                    serialNumbers: (l.serialText || "").split(/[\n,]+/).map((serial) => serial.trim()).filter(Boolean),
                };
            })
            : lines.map((l) => {
            const qty = Number(l.qty);
            const rate = Number(l.rate);
            const item = items.find(it => it.id === l.itemId);
            const taxAmount = purchaseLineTax(l).vat;
            return {
                itemId: l.itemId,
                accountId: l.expenseAccountId || item?.expenseAccountId || "",
                debit: fromOrder ? Math.round(qty * rate * 100) / 100 : qty * rate,
                taxCodeId: selectedTax(l)?.id,
                inputVatCharged: Boolean(selectedTax(l) && l.inputVatCharged),
                ...(form.purchaseSupplyType === "import" && l.inputVatCharged ? { inputVatDocumentAmount: Number(l.inputVatDocumentAmount || 0) } : {}),
                inputVatRecoveryPercent: taxAmount > 0 ? (companyVatEligibleForDate ? Number(form.inputVatRecoveryPercent) : 0) : undefined,
                taxAmount: taxAmount || undefined,
                qty,
                description: l.description || "Purchase",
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
                    .filter(Boolean),
            };
        });

        if (!allowIncompleteDraft && !payloadLines.length) throw new Error("Add at least one item line.");

        // Validate and Add Sundry lines
        billSundryComputed.rows.forEach(r => {
            if (Math.abs(r.amount) < 0.01 && !r.isManual) return; // Skip zero amount rows unless manual

            // Validate Sundry Name/Selection
            if (!allowIncompleteDraft && !r.sundryId && !r.accountId) {
                throw new Error(`Bill Sundry '${r.name || "Unknown"}' is not linked to a generic ledger account. Please select a valid sundry from the dropdown.`);
            }
            // Wait, if validation is mandatory "if column is added", we should throw error even if amount is 0?
            // User requirement: "make ... sundry name mandatory if column is added"
            // So if checking sundryId above handles it.

            // Re-check amount for posting
            if (Math.abs(r.amount) < 0.01) return;

            // Find the account for this sundry
            const sundryOpt = sundryOptions.find(o => o.id === r.sundryId);
            const accountId = r.accountId ?? sundryOpt?.accountId;

            if (!accountId && allowIncompleteDraft) {
                payloadLines.push({
                    ...(r.name ? { description: r.name } : {}),
                    debit: r.type === "add" ? r.amount : 0,
                    credit: r.type === "less" ? r.amount : 0,
                });
                return;
            }
            if (!accountId) {
                throw new Error(`Bill Sundry '${r.name}': No linked account found.`);
            }

            payloadLines.push({
                accountId: accountId,
                debit: r.type === "add" ? r.amount : 0,
                credit: r.type === "less" ? r.amount : 0,
                description: r.name,
            } as any);
        });

        // Add Credit line for Payable
        if (!allowIncompleteDraft || (form.payableAccountId && total > 0)) {
            payloadLines.push({
                ...(form.payableAccountId ? { accountId: form.payableAccountId } : {}),
                ...(form.partyId ? { partyId: form.partyId } : {}),
                credit: fromOrder ? Math.round(total * 100) / 100 : total,
                debit: 0,
                description: form.memo || (allowIncompleteDraft ? undefined : "Purchase from vendor"),
            } as any);
        }

        return {
            voucherType: "purchase",
            voucherDate: form.purchaseDate.ad || undefined,
            voucherDateBs: form.purchaseDate.bs || undefined,
            partyId: form.partyId || undefined,
            memo: form.memo || (allowIncompleteDraft ? undefined : "Purchase from vendor"),
            additionalNote: form.notes || undefined,
            termsText: form.termsText,
            referenceNo: alternative ? form.purchaseEvidenceRef.trim() : form.referenceNo || undefined,
            vendorInvoiceNo: alternative ? undefined : form.vendorInvoiceNo.trim() || undefined,
            vendorInvoiceDate: alternative ? undefined : form.vendorInvoiceDate.ad || undefined,
            purchaseDocumentKind: form.purchaseDocumentKind,
            purchaseType: form.purchaseType,
            purchaseTypeId: form.purchaseTypeId || undefined,
            purchaseSupplyType: form.purchaseSupplyType,
            customsDeclarationNo: form.customsDeclarationNo.trim() || undefined,
            customsDeclarationDate: form.customsDeclarationDate.ad || undefined,
            paymentMethodId: form.paymentMethodId || undefined,
            paymentMethod: form.paymentMethod || undefined,
            lines: payloadLines as any,
        };
    };

    const onSave = async (): Promise<boolean> => {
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
                setSuccess(res.message);
                window.lekhalyUnsavedChanges?.clear();
                return true;
            }
            const id = editId ?? res?.id ?? res?.voucherId ?? res?.data?.id;
            setSuccess(id ? `Saved draft successfully.` : "Saved draft.");
            window.lekhalyUnsavedChanges?.clear();
            return true;
        } catch (e: any) {
            setError(e?.message ?? "Something went wrong.");
            return false;
        } finally {
            setLoading(false);
        }
    };

    useRegisterSaveDraftBeforeLeave(onSave);

    const onPost = async () => {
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
            setTimeout(() => navigate("/purchase"), 1500);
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
        <div className="space-y-6" onPaste={handlePaste}>
            <div className="rounded-[28px] border bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950">


                <PageHeader
                    icon={ShoppingBag}
                    title={searchParams.get("id") ? (isEditMode ? "Edit Purchase Invoice" : "View Purchase Invoice") : "New Purchase Invoice"}
                    description={
                        searchParams.get("id")
                            ? `${voucherStatus ? `Status: ${voucherStatus.charAt(0).toUpperCase() + voucherStatus.slice(1)}. ` : ""}${isEditMode ? "Modify the details below." : "Click Edit to modify this invoice."}`
                            : "Fill in the details below to record a new purchase."
                    }
                    actions={
                        !isEditMode && searchParams.get("id") ? (
                            <Button
                                onClick={() => setIsEditMode(true)}
                                className="rounded-full h-10 px-8 bg-white text-slate-900 border border-slate-200 hover:!bg-orange-600 hover:!text-white hover:!border-orange-600 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-800 transition-colors shadow-sm active:scale-95 text-xs font-bold uppercase tracking-widest"
                            >
                                <svg className="mr-2 h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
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
                            label="Purchase Date"
                            value={form.purchaseDate}
                            accentColor="bg-orange-600"
                            onChange={(next) => setForm((f) => ({ ...f, purchaseDate: next }))}
                            onEnterNext={() => safeFocus(vendorInvoiceDateRef.current)}
                            disabled={true} // Purchase date is entry date, non-editable
                        />
                        {form.purchaseDocumentKind === "supplier_invoice" && <DualDateInput
                            ref={vendorInvoiceDateRef}
                            label="Vendor Invoice Date"
                            value={form.vendorInvoiceDate}
                            accentColor="bg-orange-600"
                            onChange={(next) => setForm((f) => ({ ...f, vendorInvoiceDate: next }))}
                            onEnterNext={() => safeFocus(vendorInvoiceNoRef.current)}
                            disabled={!isEditMode}
                        />}
                    </div>

                    <div className="grid gap-6 lg:grid-cols-12 lg:pr-[300px]">
                        <div className="lg:col-span-4 space-y-3">
                            <label className="space-y-1 text-sm">
                                <span className="text-xs text-muted-foreground">Invoice No.</span>
                                <Input
                                    ref={invoiceNoRef}
                                    value={!!searchParams.get("id") ? (form.referenceNo || "System generated") : (form.referenceNo || nextPurchasePreview)}
                                    onChange={(e) => setForm((f) => ({ ...f, referenceNo: e.target.value }))}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                            e.preventDefault();
                                            safeFocus(vendorInvoiceNoRef.current);
                                        }
                                    }}
                                    placeholder="Auto-generated"
                                    className="h-11 rounded-2xl bg-slate-50/60 dark:bg-slate-900/60"
                                    disabled={true} // Auto-generated reference number
                                />
                            </label>

                            <label className="space-y-1 text-sm">
                                <span className="text-xs text-muted-foreground">Purchase documentation</span>
                                <select aria-label="Purchase documentation" className="block h-10 w-full rounded-md border bg-background px-2"
                                    value={form.purchaseDocumentKind} disabled={!isEditMode}
                                    onChange={(event) => setForm((current) => ({
                                        ...current,
                                        purchaseDocumentKind: event.target.value === "alternative" ? "alternative" : "supplier_invoice"
                                    }))}>
                                    <option value="supplier_invoice">Vendor invoice</option>
                                    <option value="alternative">Alternative purchase evidence</option>
                                </select>
                            </label>

                            {form.purchaseDocumentKind === "supplier_invoice" ? <label className="space-y-1 text-sm">
                                <span className="text-xs text-muted-foreground">Vendor Invoice No. <span className="text-red-500">*</span></span>
                                <Input ref={vendorInvoiceNoRef} value={form.vendorInvoiceNo}
                                    onChange={(e) => setForm((f) => ({ ...f, vendorInvoiceNo: e.target.value }))}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                            if (!form.vendorInvoiceNo) return;
                                            e.preventDefault();
                                            safeFocus(memoRef.current);
                                        }
                                    }} placeholder="Enter physical invoice number"
                                    className="h-11 rounded-2xl bg-slate-50/60 dark:bg-slate-900/60" disabled={!isEditMode} />
                            </label> : <label className="space-y-1 text-sm">
                                <span className="text-xs text-muted-foreground">Evidence reference <span className="text-red-500">*</span></span>
                                <Input aria-label="Evidence reference" value={form.purchaseEvidenceRef}
                                    onChange={(e) => setForm((f) => ({ ...f, purchaseEvidenceRef: e.target.value }))}
                                    placeholder="Enter supporting document reference"
                                    className="h-11 rounded-2xl bg-slate-50/60 dark:bg-slate-900/60" disabled={!isEditMode} />
                            </label>}


                        </div>

                        <div className="lg:col-span-8 flex items-start lg:justify-center">
                            <div className="w-full max-w-[520px]">
                                <div className="text-xs text-muted-foreground">Payment method <span className="text-red-500">*</span></div>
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
                                            (!form.paymentMethodId && isEditMode) ? "pr-[80px]" : "pr-4"
                                        )}
                                        disabled={!isEditMode}
                                        onEnterNext={() => safeFocus(memoRef.current)}
                                        onAdd={() => setAddPaymentMethodOpen(true)}
                                    />
                                    {!form.paymentMethodId && isEditMode && (
                                        <Button
                                            type="button"
                                            onClick={() => setAddPaymentMethodOpen(true)}
                                            className="absolute right-2 top-[calc(50%+4px)] -translate-y-1/2 h-7 rounded-full px-3 text-[10px] bg-orange-600 text-white border-none hover:bg-orange-700 shadow-sm transition-all active:scale-95"
                                        >
                                            <Plus className="mr-1.5 h-3 w-3" />
                                            New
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

                                <div className="mt-4">
                                    <div className="text-xs text-muted-foreground">Supply type</div>
                                    <select aria-label="Purchase supply type" value={form.purchaseSupplyType} disabled={!isEditMode}
                                        onChange={(event) => setForm((current) => ({ ...current, purchaseSupplyType: event.target.value as "domestic" | "import" }))}
                                        className="mt-2 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 dark:border-zinc-700 dark:bg-zinc-900">
                                        <option value="domestic">Domestic purchase</option>
                                        <option value="import">Import purchase</option>
                                    </select>
                                    {form.purchaseSupplyType === "import" && <p className="mt-1 text-xs text-muted-foreground">Add the customs declaration reference and date. Import VAT and customs amounts must come from the customs documents.</p>}
                                </div>

                                {form.purchaseSupplyType === "import" && <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                    <label className="space-y-1 text-sm">
                                        <span className="text-xs text-muted-foreground">Customs declaration reference</span>
                                        <Input maxLength={100} value={form.customsDeclarationNo} disabled={!isEditMode}
                                            onChange={(event) => setForm((current) => ({ ...current, customsDeclarationNo: event.target.value }))} />
                                    </label>
                                    <DualDateInput label="Customs declaration date" value={form.customsDeclarationDate} accentColor="bg-orange-600"
                                        disabled={!isEditMode} onChange={(next) => setForm((current) => ({ ...current, customsDeclarationDate: next }))} />
                                </div>}

                                <div className="mt-4">
                                    <div className="text-xs text-muted-foreground">Purchase Type <span className="text-red-500">*</span></div>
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
                                                className="absolute right-2 top-[calc(50%+4px)] -translate-y-1/2 h-7 rounded-full px-3 text-[10px] bg-orange-600 text-white border-none hover:bg-orange-700 shadow-sm transition-all active:scale-95"
                                            >
                                                <Plus className="mr-1.5 h-3 w-3" />
                                                New
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="grid gap-3 lg:hidden sm:grid-cols-2">
                            <DualDateInput
                                label="Purchase Date"
                                value={form.purchaseDate}
                                accentColor="bg-orange-600"
                                onChange={(next) => setForm((f) => ({ ...f, purchaseDate: next }))}
                                onEnterNext={() => safeFocus(vendorInvoiceDateRef.current)}
                                disabled={true}
                            />
                            {form.purchaseDocumentKind === "supplier_invoice" && <DualDateInput
                                label="Vendor Invoice Date"
                                value={form.vendorInvoiceDate}
                                accentColor="bg-orange-600"
                                onChange={(next) => setForm((f) => ({ ...f, vendorInvoiceDate: next }))}
                                onEnterNext={() => safeFocus(vendorInvoiceNoRef.current)}
                                disabled={!isEditMode}
                            />}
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
                            onChange={(id) => setForm((f) => ({ ...f, partyId: id }))}
                            options={parties}
                            getLabel={(p) => p.name}
                            leftIcon={<Search className="h-4 w-4" />}
                            disabled={!isEditMode}
                            onEnterNext={() => safeFocus(rowRefs.current.select[0])}
                            onKeyDownCustom={(e: React.KeyboardEvent<HTMLInputElement>) => {
                                if (e.key === "Enter" && e.shiftKey) {
                                    e.preventDefault();
                                    safeFocus(sundryRefs.current.select[0]);
                                }
                            }}
                            buttonClassName="h-12 rounded-2xl bg-white dark:bg-slate-900 pr-[140px]"
                        />

                        {!form.partyId && isEditMode && (
                            <Button
                                type="button"
                                onClick={() => setAddVendorOpen(true)}
                                className="absolute right-2 top-1/2 -translate-y-1/2 h-10 rounded-full px-4 text-xs bg-orange-600 text-white hover:bg-orange-700 border-none shadow-lg shadow-orange-500/20 transition-all active:scale-95 font-bold uppercase tracking-widest"
                            >
                                <Plus className="mr-2 h-3.5 w-3.5" />
                                New Vendor
                            </Button>
                        )}
                        {parties.find((party) => party.id === form.partyId) && (() => {
                            const party = parties.find((entry) => entry.id === form.partyId)!;
                            return <div className="mt-2 text-xs text-muted-foreground">
                                {party.address || "Address not recorded"} · {party.taxRegistrationStatus?.replace(/_/g, " ") || "registration not classified"}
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
                            onClick={addLine}
                            className="rounded-full bg-orange-600 text-white hover:bg-orange-700 shadow-sm transition-all active:scale-95"
                        >
                            <Plus className="mr-2 h-4 w-4" />
                            Add Column
                        </Button>
                        <div className="text-[10px] text-muted-foreground italic pr-2">
                            Tip: Press <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[9px] not-italic font-sans">Shift + Enter</kbd> to jump sundry column
                        </div>
                    </div>
                )}

                {/* Items Details */}
                <section className="mb-8 rounded-3xl border bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950">
                    <div className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Items Details</div>

                    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/30">
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead className="bg-slate-100/70 dark:bg-slate-900/40">
                                    <tr>
                                        <th className="w-[60px] px-4 py-3 text-left text-xs text-muted-foreground">S.No.</th>
                                        <th className="w-[420px] min-w-[320px] px-4 py-3 text-left text-xs text-muted-foreground font-semibold uppercase tracking-wider">Particulars</th>
                                        <th className="w-[140px] px-4 py-3 text-left text-xs text-muted-foreground">
                                            Qty <span className="text-red-500">*</span>
                                        </th>
                                        <th className="w-[120px] px-4 py-3 text-left text-xs text-muted-foreground font-semibold uppercase tracking-wider">Unit</th>
                                        <th className="w-[180px] px-4 py-3 text-left text-xs text-muted-foreground">
                                            Rate <span className="text-red-500">*</span>
                                        </th>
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
                                            <tr className="border-t border-slate-200/70 dark:border-slate-800/60">
                                                <td className="px-4 py-3 text-muted-foreground font-medium">{idx + 1}</td>
                                                <td className="px-4 py-3">
                                                    <div className="relative">
                                                        <SearchableSelect<ItemRecord>
                                                            buttonRef={(el) => { rowRefs.current.select[idx] = el; }}
                                                            placeholder="Search itemâ€¦"
                                                            valueId={line.itemId}
                                                            onChange={(id, item) => {
                                                                updateLine(idx, {
                                                                    itemId: id,
                                                                    unit: item?.unit || "",
                                                                    rate: item?.purchasePrice?.toString() || "",
                                                                    description: item?.name || "",
                                                                    expenseAccountId: item?.expenseAccountId || undefined
                                                                });
                                                            }}
                                                            options={items}
                                                            getLabel={(it) => {
                                                                const sku = it.sku ? ` [${it.sku}]` : "";
                                                                return `${it.name}${sku}`;
                                                            }}
                                                            getDetail={(it) => {
                                                                const hs = it.hsCode ? `HS code: ${it.hsCode} | ` : "";
                                                                if (it.type === "goods" && it.origin === "imported") return `${hs}Imported goods`;
                                                                if (it.type === "services") return "Service";
                                                                return `${hs}Stock: ${it.stock ?? 0} ${it.unit ?? ""}`;
                                                            }}
                                                            onEnterNext={() => safeFocus(rowRefs.current.qty[idx])}
                                                            onKeyDownCustom={(e) => {
                                                                if (e.key === "Enter" && e.shiftKey) {
                                                                    e.preventDefault();
                                                                    safeFocus(sundryRefs.current.rate[0]);
                                                                    return;
                                                                }
                                                                if (e.key === "ArrowRight") {
                                                                    e.preventDefault();
                                                                    safeFocus(rowRefs.current.qty[idx]);
                                                                }
                                                                if (e.key === "ArrowDown") {
                                                                    e.preventDefault();
                                                                    if (rowRefs.current.select[idx + 1]) {
                                                                        safeFocus(rowRefs.current.select[idx + 1]);
                                                                    } else {
                                                                        safeFocus(sundryRefs.current.rate[0]);
                                                                    }
                                                                }
                                                                if (e.key === "ArrowUp") {
                                                                    e.preventDefault();
                                                                    if (rowRefs.current.select[idx - 1]) {
                                                                        safeFocus(rowRefs.current.select[idx - 1]);
                                                                    } else {
                                                                        safeFocus(vendorSelectRef.current);
                                                                    }
                                                                }
                                                            }}
                                                            leftIcon={<Search className="h-4 w-4" />}
                                                            buttonClassName="h-11 rounded-2xl bg-white dark:bg-slate-900 pr-[100px]"
                                                            emptyText="No items found"
                                                            disabled={!isEditMode}
                                                        />
                                                        {!line.itemId && isEditMode && (
                                                            <Button
                                                                type="button"
                                                                onClick={() => {
                                                                    setActiveLineIdx(idx);
                                                                    setAddItemOpen(true);
                                                                }}
                                                                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 rounded-xl px-3 text-[10px] font-medium bg-orange-600 text-white hover:bg-orange-700 border-none shadow-sm transition-all active:scale-95"
                                                                disabled={!isEditMode}
                                                            >
                                                <Plus className="mr-1 h-3 w-3" />
                                                                Add item
                                                            </Button>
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
                                                        placeholder="0"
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
                                                    {line.itemId && <div className="mt-2 min-w-44 text-left text-xs font-normal text-muted-foreground">
                                                        <label className="block">Item tax treatment
                                                            <select className="mt-1 block w-full rounded border bg-background p-1" aria-label={`Tax treatment for line ${idx + 1}`}
                                                                disabled={!isEditMode || form.purchaseDocumentKind === "alternative"}
                                                                value={selectedTax(line)?.id ?? ""}
                                                                onChange={(event) => updateLine(idx, { taxCodeId: event.target.value, inputVatCharged: false })}>
                                                                <option value="">No tax code</option>
                                                                {taxCodes.map((code) => <option key={code.id} value={code.id}>{code.name} ({code.rate}%)</option>)}
                                                            </select>
                                                        </label>
                                                        {selectedTax(line) && <label className="mt-2 flex items-start gap-2">
                                                            <input type="checkbox" checked={Boolean(line.inputVatCharged)} disabled={!isEditMode || !inputVatEvidenceAvailable}
                                                                onChange={(event) => updateLine(idx, { inputVatCharged: event.target.checked })} />
                                                            <span>{importVatDocumentAvailable && !supplierVatInvoiceAvailable ? "Import VAT shown on customs document" : "VAT shown on vendor invoice"}
                                                                {!inputVatEvidenceAvailable && <span className="block">Add a valid vendor VAT invoice or import customs declaration first. Item treatment remains unchanged; input VAT is zero.</span>}
                                                            </span>
                                                        </label>}
                                                        {importVatDocumentAvailable && line.inputVatCharged && <label className="mt-2 block text-xs">
                                                            VAT amount from customs document
                                                            <input type="number" min="0" step="0.01" value={line.inputVatDocumentAmount ?? ""}
                                                                onChange={(event) => updateLine(idx, { inputVatDocumentAmount: event.target.value })}
                                                                className="mt-1 block h-9 w-full rounded border bg-background px-2" />
                                                        </label>}
                                                    </div>}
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
                                                            {inventorySettings?.expiryTrackingEnabled && <Input type="date" value={line.expiryDate || ""} onChange={(e) => updateLine(idx, { expiryDate: e.target.value })} className="h-10 rounded-xl text-xs" />}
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
                        <Button ref={addSundryButtonRef} type="button" variant="outline" onClick={addSundry} className="rounded-full bg-orange-600 text-white hover:bg-orange-700">
                            <Plus className="mr-2 h-4 w-4" />
                            Add Sundry Column
                        </Button>
                    )}
                </div>

                {/* BILL SUNDRY */}
                <section className="mb-6">
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950">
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
                                                        options={sundryOptions.filter((option) => !/^vat$/i.test(option.name.trim()))}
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
                                                            className="absolute z-10 right-7 top-1/2 -translate-y-1/2 h-7 rounded-lg px-1.5 text-[10px] font-medium bg-orange-600 text-white hover:bg-orange-700 border-none shadow-sm transition-all active:scale-95"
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

                                    <tr className="border-t bg-slate-50/50 font-bold dark:bg-slate-900/50">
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
                    <div className="lg:col-span-6 rounded-3xl border bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950">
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

                            <div className="mt-5 flex items-center justify-between rounded-2xl bg-white px-4 py-3 shadow-sm dark:bg-slate-950">
                                <div className="text-sm font-semibold">Total</div>
                                <div className="text-sm font-semibold text-orange-600 dark:text-orange-400">
                                    <MoneyText value={total} />
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="lg:col-span-6 rounded-3xl border bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950">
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
                            className="h-11 rounded-2xl bg-slate-50/60"
                            disabled={!isEditMode}
                        />

                        <div className="mt-8 flex flex-wrap items-center justify-end gap-3">
                             <Button
                                 type="button"
                                 onClick={onSave}
                                 disabled={loading || sending || !isEditMode}
                                 className="flex-1 md:flex-none rounded-2xl h-12 px-6 font-bold text-xs uppercase tracking-widest transition-all active:scale-95 bg-orange-600 text-white hover:bg-orange-700 border-none shadow-lg shadow-orange-500/20"
                             >
                                 <Save className="mr-2 h-4 w-4" />
                                 {loading ? "Saving..." : "Save Draft"}
                             </Button>

                             <Button
                                 onClick={onPost}
                                 disabled={loading || sending || !isEditMode}
                                 className="flex-1 md:flex-none rounded-2xl h-12 px-10 font-black text-xs uppercase tracking-widest shadow-xl transition-all hover:scale-105 active:scale-95 shadow-orange-500/25 bg-orange-600 text-white hover:bg-orange-700 border-none"
                             >
                                 <Send className="mr-2 h-4 w-4" />
                                 {sending ? "Posting..." : "Post & Finalize"}
                             </Button>

                             <Button type="button" onClick={onPreview} className="flex-1 md:flex-none rounded-2xl h-12 px-6 font-bold text-xs uppercase tracking-widest transition-all active:scale-95 bg-orange-600 text-white hover:bg-orange-700 border-none shadow-md shadow-orange-500/10">
                                 <Eye className="mr-2 h-4 w-4" />
                                 Preview
                             </Button>

                             <Button type="button" onClick={onPrint} className="flex-1 md:flex-none rounded-2xl h-12 px-6 font-bold text-xs uppercase tracking-widest transition-all active:scale-95 bg-orange-600 text-white hover:bg-orange-700 border-none shadow-md shadow-orange-500/10">
                                 <Printer className="mr-2 h-4 w-4" />
                                 Print
                             </Button>

                             <Button type="button" onClick={onPrintPreview} className="flex-1 md:flex-none rounded-2xl h-12 px-6 font-bold text-xs uppercase tracking-widest transition-all active:scale-95 bg-orange-600 text-white hover:bg-orange-700 border-none shadow-md shadow-orange-500/10">
                                 <FileText className="mr-2 h-4 w-4" />
                                 Print Preview
                             </Button>
                        </div>
                    </div>
                </section>
            </div >

            {/* Dialogs */}
            < AddItemDialog
                open={addItemOpen}
                onClose={() => setAddItemOpen(false)
                }
                onSuccess={(newItem) => {
                    setItems(prev => [...prev, newItem]);
                    if (activeLineIdx !== null) {
                        updateLine(activeLineIdx, {
                            itemId: newItem.id,
                            rate: newItem.purchasePrice?.toString() || ""
                        });
                        setTimeout(() => safeFocus(rowRefs.current.qty[activeLineIdx]), 50);
                    }
                }}
            />
            < AddVendorDialog
                open={addVendorOpen}
                onClose={() => setAddVendorOpen(false)}
                onSuccess={(newVendor) => {
                    setParties(prev => [...prev, newVendor]);
                    setForm(f => ({ ...f, partyId: newVendor.id }));
                    setTimeout(() => safeFocus(rowRefs.current.select[0]), 50);
                }}
            />
            < AddBillSundryDialog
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

