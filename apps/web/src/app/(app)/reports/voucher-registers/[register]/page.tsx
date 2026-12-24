"use client";

import * as React from "react";
import { LayoutDashboard } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { LedgerBookReportPage, ReportsBackButton, type LedgerReportKind } from "@lekhaly/ui";
import { stepUp } from "@/lib/api/auth";
import { exportLedgerBookReport, getLedgerBookReport } from "@/lib/api/reports";
import { adToBs } from "@/lib/dates/convert";
import { useDateFormat } from "@/lib/date-format";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { listParties } from "@/lib/api/parties";

const kinds = new Set<LedgerReportKind>(["receipt", "payment", "contra", "journal", "reversal", "voided", "unposted"]);
const filterDate = (value: Date | null | undefined) => value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}` : undefined;

export default function VoucherRegisterPage() {
  const router = useRouter();
  const params = useParams<{ register: string }>();
  const kind = kinds.has(params.register as LedgerReportKind) ? params.register as LedgerReportKind : "receipt";
  const { dateFormat } = useDateFormat();
  const [currencySymbol, setCurrencySymbol] = React.useState(() => getCurrencySettings().currencySymbol);
  const [parties, setParties] = React.useState<Array<{ id: string; name: string }>>([]);
  React.useEffect(() => subscribeUi((settings) => setCurrencySymbol(settings.currencySymbol)), []);
  React.useEffect(() => {
    let active = true;
    void (async () => {
      const all: Array<{ id: string; name: string }> = [];
      for (let skip = 0; ; skip += 100) {
        const batch = await listParties({ take: 100, skip });
        all.push(...batch.map(({ id, name }) => ({ id, name })));
        if (batch.length < 100) break;
      }
      if (active) setParties(all);
    })().catch(() => { if (active) setParties([]); });
    return () => { active = false; };
  }, []);
  const formatDate = React.useCallback((value: string) => dateFormat === "bs" ? adToBs(value.slice(0, 10)).replace(/-/g, "/") : new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }), [dateFormat]);

  return <LedgerBookReportPage kind={kind} getReport={getLedgerBookReport} exportReport={exportLedgerBookReport} authorizeExport={stepUp}
    formatDate={formatDate} currencySymbol={currencySymbol}
    bankBookFilterBar={(onChange, inlineActions) => <AdvancedFilterBar config={{ search: { enabled: true, placeholder: "Search vouchers..." }, dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } }, filters: [{ key: "partyId", label: "Party", type: "select", searchable: true, options: [{ value: "", label: "All Parties" }, ...parties.map((party) => ({ value: party.id, label: party.name }))] }, ...(kind === "unposted" ? [{ key: "status", label: "Status", type: "select" as const, options: [{ value: "draft", label: "Draft" }, { value: "pending_post", label: "Pending Post" }] }] : [])], columns: [], theme: { accentColor: "blue", density: "comfortable", variant: "flat" } }} inlineActions={inlineActions} onChange={(state: FilterValueState) => onChange({ from: filterDate(state.dateRange?.from), to: filterDate(state.dateRange?.to), q: state.search, partyId: Array.isArray(state.filters.partyId) ? state.filters.partyId[0] || undefined : state.filters.partyId || undefined, status: kind === "unposted" ? (Array.isArray(state.filters.status) ? state.filters.status[0] || undefined : state.filters.status || undefined) : undefined })} className="w-full border-none bg-transparent shadow-none" />}
    headerNavigation={<ReportsBackButton onBack={() => window.history.length > 1 ? router.back() : router.push("/dashboard")} onDestination={() => router.push("/dashboard")} destinationLabel="Go to Dashboard" destinationIcon={LayoutDashboard} reportCategory="Voucher Registers" />}
    voucherPath={(id) => `/vouchers/${encodeURIComponent(id)}`} onVoucherNavigate={(id) => router.push(`/vouchers/${encodeURIComponent(id)}`)} />;
}
