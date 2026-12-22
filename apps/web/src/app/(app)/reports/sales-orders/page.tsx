"use client";
import { OrderRegisterReport } from "@lekhaly/ui";
import { exportOrderRegister, getOrderRegister } from "@/lib/api/reports";
export default function SalesOrderRegisterPage() {
  return <OrderRegisterReport register="sales" getReport={(query) => getOrderRegister("sales", query)} exportReport={(query) => exportOrderRegister("sales", query)} />;
}
