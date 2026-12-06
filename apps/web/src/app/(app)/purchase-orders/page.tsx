"use client";

import { useRouter } from "next/navigation";
import OrderRegistry from "@/components/app/order-registry";

export default function PurchaseOrdersListPage() {
    const router = useRouter();
    return (
        <OrderRegistry
            kind="purchase"
            navigate={router.push}
            orderPath={id => `/purchase-orders/${id}`}
            invoicePath={invoice => invoice.status === "draft"
                ? `/purchase/create?id=${invoice.id}&edit=1`
                : `/purchase/${invoice.id}`}
        />
    );
}
