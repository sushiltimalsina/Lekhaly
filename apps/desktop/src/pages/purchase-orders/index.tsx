"use client";

import { useNavigate } from "react-router-dom";
import OrderRegistry from "@/components/app/order-registry";

export default function PurchaseOrdersListPage() {
    const navigate = useNavigate();
    return (
        <OrderRegistry
            kind="purchase"
            navigate={navigate}
            orderPath={id => `/purchase-orders/view/${id}`}
            invoicePath={invoice => invoice.status === "draft"
                ? `/purchase/create?id=${invoice.id}&edit=1`
                : `/purchase/view/${invoice.id}`}
        />
    );
}
