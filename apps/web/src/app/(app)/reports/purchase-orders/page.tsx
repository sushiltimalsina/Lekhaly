"use client";
import { OrderRegisterReport } from "@lekhaly/ui";
import { exportOrderRegister, getOrderRegister } from "@/lib/api/reports";
import { stepUp } from "@/lib/api/auth";
import { RegisterFilterBar, RegisterReportBackButton, useRegisterFormatSettings } from "@/components/app/register-filter-bar";
export default function PurchaseOrderRegisterPage() {
  const { currencySymbol, formatDate, formatSecondaryDate } = useRegisterFormatSettings();
  return <OrderRegisterReport register="purchase" getReport={(query) => getOrderRegister("purchase", query)} exportReport={(query, token) => exportOrderRegister("purchase", query, token)} authorizeExport={stepUp} headerNavigation={<RegisterReportBackButton />} currencySymbol={currencySymbol} formatDate={formatDate} formatSecondaryDate={formatSecondaryDate}
    filterBar={(onChange, columns, defaultColumns) => <RegisterFilterBar searchPlaceholder="Search purchase orders..." amountLabel="Net Purchase Order Amount" columns={columns.map(({ key, title }) => ({ key, label: title }))} defaultColumns={defaultColumns} statusOptions={[{ value: "draft", label: "Draft" }, { value: "open", label: "Open" }, { value: "received", label: "Received" }, { value: "cancelled", label: "Cancelled" }]} onChange={(filters) => onChange(filters, filters.visibleColumns)} />} />;
}
