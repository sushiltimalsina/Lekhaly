"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, ClipboardCheck, FileText, Plus, Truck } from "lucide-react";
import { Button } from "@lekhaly/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { MoneyText } from "@/components/app/money";
import PageHeader from "@/components/app/page-header";
import StatusBadge from "@/components/app/status-badge";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";
import { convertToInvoice, deleteSalesOrderDraft, listSalesOrders, type SalesOrderStatus } from "@/lib/api/sales-orders";
import { convertToPurchase, deletePurchaseOrderDraft, listPurchaseOrders, type PurchaseOrderStatus } from "@/lib/api/purchase-orders";
import { getSettings, subscribeSettings } from "@/lib/store/settings";
import { cn } from "@/lib/utils";
import VoucherListActions from "@/components/app/voucher-list-actions";
import RegisterSummaryCards from "@/components/app/register-summary-cards";
import { useVoucherDraftPrefixes } from "@/lib/voucher-draft-numbering";
import DraftBulkActions from "@/components/app/draft-bulk-actions";

type LinkedInvoice = {
    id: string;
    status: string;
    invoiceNo?: string | null;
    voucherNumber?: string | null;
    vendorInvoiceNo?: string | null;
};

type OrderRow = {
    id: string;
    orderNo: string | null;
    date: string;
    dateBs?: string | null;
    expectedDelivery?: string | null;
    expectedDeliveryBs?: string | null;
    customerPoRef?: string | null;
    vendorRef?: string | null;
    status: SalesOrderStatus | PurchaseOrderStatus;
    party?: { name: string; panNumber?: string | null; vatNumber?: string | null };
    memo?: string | null;
    additionalNote?: string | null;
    total: number | string;
    items: {
        id: string;
        description?: string | null;
        item?: { name: string } | null;
        qty: number | string;
        rate: number | string;
        fulfilledQty?: number | string;
        receivedQty?: number | string;
    }[];
    invoice?: LinkedInvoice | null;
};

type OrderFilters = {
    q?: string;
    status?: OrderRow["status"];
    from?: string;
    to?: string;
};

const PAGE_SIZE = 25;

export default function OrderRegistry({
    kind,
    navigate,
    orderPath,
    invoicePath,
}: {
    kind: "sales" | "purchase";
    navigate: (path: string) => void;
    orderPath: (id: string) => string;
    invoicePath: (invoice: LinkedInvoice) => string;
}) {
    const sales = kind === "sales";
    const title = sales ? "Sales Orders" : "Purchase Orders";
    const invoiceLabel = sales ? "Sales Invoice" : "Purchase Invoice";
    const partyLabel = sales ? "Customer" : "Vendor";
    const basePath = sales ? "/sales-orders" : "/purchase-orders";
    const { dateFormat } = useDateFormat();
    const { defaultDateRange } = React.useSyncExternalStore(subscribeSettings, getSettings, getSettings);
    const draftPrefixes = useVoucherDraftPrefixes();
    const [page, setPage] = React.useState(0);
    const [filters, setFilters] = React.useState<OrderFilters>({});
    const [rows, setRows] = React.useState<OrderRow[]>([]);
    const [refreshKey, setRefreshKey] = React.useState(0);
    const [hasNext, setHasNext] = React.useState(false);
    const [loading, setLoading] = React.useState(true);
    const [error, setError] = React.useState<string | null>(null);
    const [actionError, setActionError] = React.useState<string | null>(null);
    const [converting, setConverting] = React.useState<string | null>(null);
    const conversionInFlight = React.useRef(false);
    const [expanded, setExpanded] = React.useState<string | null>(null);

    const columns = [
        { key: "date", label: "Order Date" },
        { key: "order", label: "Order No.", locked: true },
        { key: "reference", label: "Reference No.", defaultVisible: false },
        { key: "party", label: partyLabel },
        { key: "panVat", label: "PAN / VAT", defaultVisible: false },
        { key: "items", label: "Item Details" },
        { key: "quantity", label: "Quantity" },
        { key: "rate", label: "Rate", defaultVisible: false },
        { key: "amount", label: "Amount" },
        { key: "delivery", label: "Expected Delivery" },
        { key: "progress", label: sales ? "Fulfilled Qty" : "Received Qty", defaultVisible: false },
        { key: "memo", label: "Memo", defaultVisible: false },
        { key: "notes", label: "Additional Note", defaultVisible: false },
        { key: "status", label: "Order Status" },
    ];
    const [visible, setVisible] = React.useState(columns.filter(column => column.defaultVisible !== false).map(column => column.key));
    const visibleColumns = columns.filter(column => visible.includes(column.key));

    React.useEffect(() => {
        let active = true;
        setLoading(true);
        setError(null);

        async function load() {
            const query = { ...filters, skip: page * PAGE_SIZE, take: PAGE_SIZE + 1 };
            try {
                const result = sales
                    ? await listSalesOrders({ ...query, status: filters.status as SalesOrderStatus | undefined })
                    : await listPurchaseOrders({ ...query, status: filters.status as PurchaseOrderStatus | undefined });
                if (!active) return;
                const orders: OrderRow[] = Array.isArray(result) ? result : result.data;
                setHasNext(orders.length > PAGE_SIZE);
                setRows(orders.slice(0, PAGE_SIZE));
            } catch (err) {
                if (!active) return;
                setRows([]);
                setHasNext(false);
                setError(err instanceof Error ? err.message : "Unable to load orders.");
            } finally {
                if (active) setLoading(false);
            }
        }

        const timer = window.setTimeout(load, 180);
        return () => { active = false; window.clearTimeout(timer); };
    }, [filters, page, refreshKey, sales]);

    function changeFilters(state: FilterValueState) {
        if (state.visibleColumns) setVisible(state.visibleColumns);
        const rawStatus = state.filters.status;
        const status = Array.isArray(rawStatus) ? rawStatus[0] : rawStatus;
        const next: OrderFilters = {
            q: state.search?.trim() || undefined,
            status: status as OrderRow["status"] | undefined,
            from: state.dateRange?.from?.toISOString(),
            to: state.dateRange?.to?.toISOString(),
        };
        if (next.q !== filters.q || next.status !== filters.status || next.from !== filters.from || next.to !== filters.to) {
            setFilters(next);
            setPage(0);
        }
    }

    async function openInvoice(order: OrderRow) {
        if (order.invoice) {
            navigate(invoicePath(order.invoice));
            return;
        }
        if (conversionInFlight.current) return;
        conversionInFlight.current = true;
        setConverting(order.id);
        setActionError(null);
        try {
            const invoice = sales ? await convertToInvoice(order.id) : await convertToPurchase(order.id);
            if (!invoice?.id) throw new Error("The invoice could not be opened.");
            setRows(current => current.map(row => row.id === order.id ? { ...row, invoice } : row));
            navigate(invoicePath(invoice));
        } catch (err) {
            const message = err instanceof Error ? err.message : "Unable to create invoice.";
            setActionError(`${order.orderNo || "Order"}: ${message}`);
        } finally {
            conversionInFlight.current = false;
            setConverting(null);
        }
    }

    const accent = sales
        ? "text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950"
        : "text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950";
    const numeric = ["quantity", "rate", "amount", "progress"];
    const completedOrderStatus = sales ? "fulfilled" : "received";
    const totalAmount = rows.reduce((sum, order) => {
        const status = String(order.status).toLowerCase();
        return status === "open" || status === completedOrderStatus ? sum + Number(order.total || 0) : sum;
    }, 0);
    const draftCount = rows.filter(order => order.status === "draft").length;
    const headerIcon = sales ? ClipboardCheck : Truck;
    const accentColor = sales ? "blue" : "amber";

    return (
        <div className="space-y-6">
            <PageHeader
                title={title}
                icon={headerIcon}
                iconContainerClassName={sales ? "bg-blue-600 shadow-lg shadow-blue-500/20" : "bg-amber-600 shadow-lg shadow-amber-500/20"}
                description={sales
                    ? "Manage customer orders and track fulfillment."
                    : "Manage supplier orders and track received quantities."}
                actions={
                    <div className="flex flex-col items-end gap-2">
                        <VoucherListActions
                            title={title}
                            draftPrefixes={draftPrefixes}
                            columns={visibleColumns.map(({ key, label }) => ({ key, label }))}
                            loadRows={async () => {
                                const resultRows: OrderRow[] = [];
                                let skip = 0;
                                const take = 100;
                                while (true) {
                                    const query = { ...filters, skip, take };
                                    const result = sales
                                        ? await listSalesOrders({ ...query, status: filters.status as SalesOrderStatus | undefined })
                                        : await listPurchaseOrders({ ...query, status: filters.status as PurchaseOrderStatus | undefined });
                                    const batch: OrderRow[] = Array.isArray(result) ? result : result.data;
                                    if (!Array.isArray(batch)) throw new Error("Order list response was invalid.");
                                    resultRows.push(...batch);
                                    if (batch.length < take) return resultRows;
                                    skip += batch.length;
                                }
                            }}
                            formatRows={(orders) => orders.map((order: OrderRow) => {
                                const firstItem = order.items[0];
                                const quantity = order.items.reduce((sum: number, line: OrderRow["items"][number]) => sum + Number(line.qty), 0);
                                const progress = order.items.reduce((sum: number, line: OrderRow["items"][number]) => sum + Number(line.fulfilledQty ?? line.receivedQty ?? 0), 0);
                                const date = getDateDisplay({ ad: order.date, bs: order.dateBs ?? undefined, format: dateFormat });
                                const delivery = getDateDisplay({ ad: order.expectedDelivery ?? undefined, bs: order.expectedDeliveryBs ?? undefined, format: dateFormat });
                                const values: Record<string, string | number> = {
                                    date: date.primary,
                                    order: order.orderNo || "Draft",
                                    reference: order.customerPoRef || order.vendorRef || "",
                                    party: order.party?.name || "",
                                    panVat: order.party?.panNumber || order.party?.vatNumber || "",
                                    items: order.items.map((line: OrderRow["items"][number]) => line.item?.name || line.description || "").join(", "),
                                    quantity,
                                    rate: order.items.length === 1 ? Number(firstItem.rate) : "",
                                    amount: order.status === "draft" ? "—" : Number(order.total || 0),
                                    delivery: delivery.primary,
                                    progress: `${progress} / ${quantity}`,
                                    memo: order.memo || "",
                                    notes: order.additionalNote || "",
                                    status: order.status,
                                };
                                return Object.fromEntries(visibleColumns.map(({ key, label }) => [label, values[key] ?? ""]));
                            })}
                        />
                        <Button className={cn("h-11 rounded-2xl px-8 text-white", sales ? "bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-500/20" : "bg-amber-600 hover:bg-amber-700 shadow-lg shadow-amber-500/20")} onClick={() => navigate(`${basePath}/create`)}>
                            <Plus className="mr-2 h-4 w-4" />
                            New {sales ? "Sales" : "Purchase"} Order
                        </Button>
                        <span className={cn("flex items-center gap-2 text-xs font-bold", sales ? "text-blue-600 dark:text-blue-300" : "text-amber-600 dark:text-amber-300")}><span className="h-2 w-2 rounded-full bg-emerald-400" />Orders Synced</span>
                    </div>
                }
            />

            <RegisterSummaryCards
                totalLabel="Active Order Value (This Page)" total={totalAmount} recordCount={rows.length} draftCount={draftCount}
                activeStatus={String(filters.status || "all")}
                onSelectAll={() => { setFilters(current => ({ ...current, status: undefined })); setPage(0); }}
                onSelectDrafts={() => { setFilters(current => ({ ...current, status: current.status === "draft" ? undefined : "draft" })); setPage(0); }}
                accent={accentColor} totalIcon={headerIcon}
            />
            <AdvancedFilterBar
                config={{
                    search: { enabled: true, placeholder: `Search by order number, reference or ${partyLabel.toLowerCase()}` },
                    dateRange: { enabled: true, defaultRange: defaultDateRange, allowCustom: true },
                    theme: { accentColor: sales ? "blue" : "amber" },
                    columns,
                    filters: [{
                        key: "status",
                        label: "Order Status",
                        type: "select",
                        options: [
                            { value: "draft", label: "Draft" },
                            { value: "open", label: "Open" },
                            sales ? { value: "fulfilled", label: "Fulfilled" } : { value: "received", label: "Received" },
                            { value: "cancelled", label: "Cancelled" },
                        ],
                    }],
                }}
                onChange={changeFilters}
            />

            {filters.status === "draft" && <DraftBulkActions
                rows={rows}
                onDelete={async ids => {
                    await Promise.all(ids.map(id => sales ? deleteSalesOrderDraft(id) : deletePurchaseOrderDraft(id)));
                    setRefreshKey(current => current + 1);
                }}
            />}

            {actionError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300">{actionError}</p>}

            <div aria-busy={loading} className="overflow-hidden rounded-[28px] border border-border bg-card shadow-sm">
                {loading ? (
                    <p role="status" className="p-16 text-center text-sm text-muted-foreground">Loading orders…</p>
                ) : error ? (
                    <p role="alert" className="p-16 text-center text-sm text-rose-600">{error}</p>
                ) : !rows.length ? (
                    <p className="p-16 text-center text-sm text-muted-foreground">No {title.toLowerCase()} match these filters.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="border-b border-border bg-muted/50">
                                <tr>
                                    {visibleColumns.map(column => (
                                        <th key={column.key} scope="col" className={cn("whitespace-nowrap px-4 py-4 text-[10px] font-bold uppercase tracking-widest text-muted-foreground", numeric.includes(column.key) && "text-right")}>
                                            {column.label}
                                        </th>
                                    ))}
                                    <th scope="col" className="sticky right-0 bg-muted/50 px-4 py-4 text-right text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{invoiceLabel}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                                {rows.map(order => {
                                    const first = order.items[0];
                                    const itemName = first?.item?.name || first?.description || "—";
                                    const quantity = order.items.reduce((sum, line) => sum + Number(line.qty), 0);
                                    const progress = order.items.reduce((sum, line) => sum + Number(line.fulfilledQty ?? line.receivedQty ?? 0), 0);
                                    const invoiceNumber = order.invoice?.invoiceNo || order.invoice?.vendorInvoiceNo || order.invoice?.voucherNumber;
                                    const date = getDateDisplay({ ad: order.date, bs: order.dateBs ?? undefined, format: dateFormat });
                                    const delivery = getDateDisplay({ ad: order.expectedDelivery ?? undefined, bs: order.expectedDeliveryBs ?? undefined, format: dateFormat });
                                    const cells: Record<string, React.ReactNode> = {
                                        date: <><div className="font-medium">{date.primary}</div><div className="text-xs text-muted-foreground">{date.secondary}</div></>,
                                        order: <button type="button" onClick={event => { event.stopPropagation(); navigate(orderPath(order.id)); }} className={cn("rounded font-bold hover:underline", accent)}>{order.orderNo || "Draft"}</button>,
                                        reference: order.customerPoRef || order.vendorRef || "—",
                                        party: order.party?.name || "—",
                                        panVat: order.party?.panNumber || order.party?.vatNumber || "—",
                                        items: order.items.length > 1 ? (
                                            <button type="button" aria-expanded={expanded === order.id} onClick={event => { event.stopPropagation(); setExpanded(expanded === order.id ? null : order.id); }} className="text-left text-sm hover:underline">
                                                {itemName} <span className="text-muted-foreground">+{order.items.length - 1}</span>
                                            </button>
                                        ) : itemName,
                                        quantity: quantity.toLocaleString(),
                                        rate: order.items.length === 1 ? <MoneyText value={Number(first.rate)} /> : "—",
                                        amount: <strong><MoneyText value={Number(order.total)} /></strong>,
                                        delivery: delivery.primary,
                                        progress: `${progress} / ${quantity}`,
                                        memo: order.memo || "—",
                                        notes: order.additionalNote || "—",
                                        status: <StatusBadge status={order.status} />,
                                    };

                                    return (
                                        <React.Fragment key={order.id}>
                                            <tr onClick={() => navigate(orderPath(order.id))} className="group cursor-pointer transition-colors hover:bg-accent/50">
                                                {visibleColumns.map(column => <td key={column.key} className={cn("whitespace-nowrap px-4 py-4", numeric.includes(column.key) && "text-right tabular-nums")}>{cells[column.key]}</td>)}
                                                <td className="sticky right-0 bg-card px-4 py-3 text-right shadow-[-1px_0_0] shadow-border">
                                                    {order.invoice || order.status !== "cancelled" ? (
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            className={cn("whitespace-nowrap rounded-full", accent)}
                                                            disabled={!order.invoice && converting !== null}
                                                            aria-label={`${order.invoice ? "Open" : "Create"} ${invoiceLabel.toLowerCase()} for ${order.orderNo || "order"}`}
                                                            onClick={event => { event.stopPropagation(); void openInvoice(order); }}
                                                        >
                                                            <FileText className="mr-1.5 h-3.5 w-3.5" />
                                                            {converting === order.id ? "Creating…" : invoiceNumber || (order.invoice?.status === "draft" ? "Open Draft" : order.invoice ? "Open Invoice" : "Create Invoice")}
                                                        </Button>
                                                    ) : <span className="text-muted-foreground">—</span>}
                                                </td>
                                            </tr>
                                            {expanded === order.id && (
                                                <tr>
                                                    <td colSpan={visibleColumns.length + 1} className="bg-muted/50 px-6 py-4">
                                                        <ul className="grid gap-1 text-muted-foreground">
                                                            {order.items.map(line => <li key={line.id}>{line.item?.name || line.description || "Item"} · {Number(line.qty).toLocaleString()} × <MoneyText value={Number(line.rate)} /></li>)}
                                                        </ul>
                                                    </td>
                                                </tr>
                                            )}
                                        </React.Fragment>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
                {(page > 0 || hasNext) && (
                    <div className="flex items-center justify-end gap-3 border-t border-slate-100 p-4 text-sm dark:border-slate-800">
                        <Button variant="outline" size="icon" aria-label="Previous page" disabled={page === 0 || loading} onClick={() => setPage(current => current - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                        <span>Page {page + 1}</span>
                        <Button variant="outline" size="icon" aria-label="Next page" disabled={!hasNext || loading} onClick={() => setPage(current => current + 1)}><ChevronRight className="h-4 w-4" /></Button>
                    </div>
                )}
            </div>
        </div>
    );
}
