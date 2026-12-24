"use client";
import { OrderRegisterReport } from "@lekhaly/ui";
import { exportOrderRegister, getOrderRegister } from "@/lib/api/reports";
import { stepUp } from "@/lib/api/auth";
import { RegisterFilterBar, RegisterReportBackButton, useRegisterFormatSettings } from "@/components/app/register-filter-bar";
export default function SalesOrderRegisterPage() {
  const { currencySymbol, formatDate, formatSecondaryDate } = useRegisterFormatSettings();
  return <OrderRegisterReport register="sales" getReport={(query) => getOrderRegister("sales", query)} exportReport={(query, token) => exportOrderRegister("sales", query, token)} authorizeExport={stepUp} headerNavigation={<RegisterReportBackButton />} currencySymbol={currencySymbol} formatDate={formatDate} formatSecondaryDate={formatSecondaryDate}
    filterBar={(onChange, columns, defaultColumns) => <RegisterFilterBar searchPlaceholder="Search sales orders..." amountLabel="Net Sales Order Amount" columns={columns.map(({ key, title }) => ({ key, label: title }))} defaultColumns={defaultColumns} statusOptions={[{ value: "draft", label: "Draft" }, { value: "open", label: "Open" }, { value: "fulfilled", label: "Fulfilled" }, { value: "cancelled", label: "Cancelled" }]} onChange={(filters) => onChange(filters, filters.visibleColumns)} />} />;
}
