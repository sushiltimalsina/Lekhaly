"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import NepaliDate from "nepali-date-converter";
import { TaxSummaryReport } from "@lekhaly/ui";
import type { VatRegisterSummary } from "@lekhaly/ui";
import { getCompany } from "@/lib/api/auth";
import { getProfitLoss } from "@/lib/api/reports";
import { getVatSummary, getWithholdingRegister, getWithholdingSummary } from "@/lib/api/taxes";

type CompanyTaxProfile = { taxRegistrationStatus?: string | null; tdsEnabled?: boolean; incomeTaxMethod?: string | null; incomeTaxCustomRate?: number | string | null; fiscalYearStartMonth?: number; baseCurrency?: string };
const pad2 = (value: number) => String(value).padStart(2, "0");
function fiscalYearRange(fiscalYearStartMonth = 4) {
  const currentBs = new NepaliDate(new Date()).format("YYYY-MM-DD", "en");
  const [year, month] = currentBs.split("-").map(Number);
  const startYear = month >= fiscalYearStartMonth ? year : year - 1;
  const toAd = (bsDate: string) => {
    const ad = new NepaliDate(bsDate).getAD();
    const month = ad.month >= 0 && ad.month <= 11 ? ad.month + 1 : ad.month;
    return `${ad.year}-${pad2(month)}-${pad2(ad.date)}`;
  };
  const from = toAd(`${startYear}-${pad2(fiscalYearStartMonth)}-01`);
  const nextStart = new Date(`${toAd(`${startYear + 1}-${pad2(fiscalYearStartMonth)}-01`)}T00:00:00.000Z`);
  nextStart.setUTCDate(nextStart.getUTCDate() - 1);
  return { from, to: nextStart.toISOString().slice(0, 10) };
}

export default function TaxSummaryPage() {
  const router = useRouter();
  const companyRef = React.useRef<CompanyTaxProfile | null>(null);
  const [company, setCompany] = React.useState<CompanyTaxProfile | null>(null);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [data, setData] = React.useState<VatRegisterSummary | null>(null);
  const [profitBeforeTax, setProfitBeforeTax] = React.useState<string | number | null>(null);
  const [withholding, setWithholding] = React.useState<{ payable: string; receivable: string; netPayable: string; entries: number } | null>(null);
  const [withholdingRows, setWithholdingRows] = React.useState<Awaited<ReturnType<typeof getWithholdingRegister>>>([]);
  const [loading, setLoading] = React.useState(false);
  const [initialized, setInitialized] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async (period: { from?: string; to?: string }) => {
    const profile = companyRef.current;
    if (!profile) return;
    setLoading(true); setError(null);
    try {
      const [vat, tds, tdsRows, profitLoss] = await Promise.all([
        profile.taxRegistrationStatus === "vat_registered" ? getVatSummary(period) : Promise.resolve(null),
        profile.tdsEnabled ? getWithholdingSummary(period) : Promise.resolve(null),
        profile.tdsEnabled ? getWithholdingRegister(period) : Promise.resolve([]),
        getProfitLoss(period),
      ]);
      setData(vat);
      setWithholding(tds);
      setWithholdingRows(tdsRows);
      setProfitBeforeTax(profitLoss.profitBeforeTax ?? 0);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load tax summary.");
    } finally { setLoading(false); }
  }, []);

  React.useEffect(() => {
    let active = true;
    void getCompany().then((profile: CompanyTaxProfile) => {
      if (!active) return;
      companyRef.current = profile;
      setCompany(profile);
      const period = fiscalYearRange(Number(profile.fiscalYearStartMonth || 4));
      setFrom(period.from); setTo(period.to); setInitialized(true);
      void load(period);
    }).catch((cause: any) => { if (active) { setInitialized(true); setError(cause?.message ?? "Could not load company tax settings."); } });
    return () => { active = false; };
  }, [load]);

  return <TaxSummaryReport data={data} withholding={withholding} withholdingRows={withholdingRows} company={company ? { ...company, currency: company.baseCurrency } : null} profitBeforeTax={profitBeforeTax} from={from} to={to} loading={loading || !initialized} error={error} onFromChange={setFrom} onToChange={setTo} onApply={() => void load({ from: from || undefined, to: to || undefined })} onRetry={() => void load({ from: from || undefined, to: to || undefined })} onBack={() => router.back()} onDashboard={() => router.push("/dashboard")} onConfigure={() => router.push("/configuration")} />;
}
