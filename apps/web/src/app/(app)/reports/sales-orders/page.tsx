"use client";
import { OrderRegisterReport } from "@lekhaly/ui";
import { exportOrderRegister, getOrderRegister } from "@/lib/api/reports";
import { stepUp } from "@/lib/api/auth";
export default function SalesOrderRegisterPage() {
  return <OrderRegisterReport register="sales" getReport={(query) => getOrderRegister("sales", query)} exportReport={(query, token) => exportOrderRegister("sales", query, token)} authorizeExport={stepUp} />;
}
