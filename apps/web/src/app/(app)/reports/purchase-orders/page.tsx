"use client";
import { OrderRegisterReport } from "@lekhaly/ui";
import { exportOrderRegister, getOrderRegister } from "@/lib/api/reports";
import { stepUp } from "@/lib/api/auth";
export default function PurchaseOrderRegisterPage() {
  return <OrderRegisterReport register="purchase" getReport={(query) => getOrderRegister("purchase", query)} exportReport={(query, token) => exportOrderRegister("purchase", query, token)} authorizeExport={stepUp} />;
}
