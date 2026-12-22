"use client";
import { OrderRegisterReport } from "@lekhaly/ui";
import { exportOrderRegister, getOrderRegister } from "@/lib/api/reports";
export default function PurchaseOrderRegisterPage() {
  return <OrderRegisterReport register="purchase" getReport={(query) => getOrderRegister("purchase", query)} exportReport={(query) => exportOrderRegister("purchase", query)} />;
}
