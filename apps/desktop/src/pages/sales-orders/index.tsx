"use client";

import { useNavigate } from "react-router-dom";
import OrderRegistry from "@/components/app/order-registry";

export default function SalesOrdersListPage() {
    const navigate = useNavigate();
    return (
        <OrderRegistry
            kind="sales"
            navigate={navigate}
            orderPath={id => `/sales-orders/view/${id}`}
            invoicePath={invoice => invoice.status === "draft"
                ? `/sales/create?id=${invoice.id}&edit=1`
                : `/sales/view/${invoice.id}`}
        />
    );
}
