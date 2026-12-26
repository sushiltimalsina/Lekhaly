"use client";

import * as React from "react";
import { ReportsCenter } from "@lekhaly/ui";
import { useRouter } from "next/navigation";
import { getInventorySettings } from "@/lib/api/inventory";
import { getCompany } from "@/lib/api/auth";
import { getReportableTaxCodes } from "@/lib/api/taxes";
import type { TaxCodeReportListItem } from "@lekhaly/ui";

export default function ReportsCenterPage() {
  const router = useRouter();
  const [inventoryEnabled, setInventoryEnabled] = React.useState<boolean | null>(null);
  const [inventoryError, setInventoryError] = React.useState<string>();
  const [tdsEnabled, setTdsEnabled] = React.useState<boolean | null>(null);
  const [vatRegistered, setVatRegistered] = React.useState<boolean | null>(null);
  const [taxCodes, setTaxCodes] = React.useState<TaxCodeReportListItem[]>([]);
  const handleBack = React.useCallback(() => {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push("/dashboard");
  }, [router]);

  React.useEffect(() => {
    let active = true;
    getInventorySettings()
      .then((settings) => {
        if (active) setInventoryEnabled(Boolean(settings.inventoryTrackingEnabled));
      })
      .catch((error: unknown) => {
        if (!active) return;
        setInventoryError(error instanceof Error ? error.message : "The settings request failed.");
      });
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    let active = true;
    getCompany().then((company) => {
      if (!active) return;
      setTdsEnabled(company?.tdsEnabled === true);
      setVatRegistered(company?.taxRegistrationStatus === "vat_registered");
    }).catch(() => { if (active) { setTdsEnabled(false); setVatRegistered(false); } });
    getReportableTaxCodes().then((codes) => { if (active) setTaxCodes(codes); }).catch(() => { if (active) setTaxCodes([]); });
    return () => { active = false; };
  }, []);

  return (
    <ReportsCenter
      navigate={(path) => router.push(path)}
      onBack={handleBack}
      inventoryEnabled={inventoryEnabled}
      inventoryError={inventoryError}
      tdsEnabled={tdsEnabled}
      vatRegistered={vatRegistered}
      taxCodes={taxCodes}
    />
  );
}
