"use client";

import { useRouter } from "next/navigation";
import OrderRegistry from "@/components/app/order-registry";

export default function SalesOrdersListPage() {
    const router = useRouter();
    return (
        <OrderRegistry
            kind="sales"
            navigate={router.push}
            orderPath={id => `/sales-orders/${id}`}
            invoicePath={invoice => invoice.status === "draft"
                ? `/sales/create?id=${invoice.id}&edit=1`
                : `/sales/${invoice.id}`}
        />
    );
}
