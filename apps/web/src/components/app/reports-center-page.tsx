"use client";

import * as React from "react";
import { ReportsCenter } from "@lekhaly/ui";
import { useRouter } from "next/navigation";
import { getInventorySettings } from "@/lib/api/inventory";

export default function ReportsCenterPage() {
  const router = useRouter();
  const [inventoryEnabled, setInventoryEnabled] = React.useState<boolean | null>(null);
  const [inventoryError, setInventoryError] = React.useState<string>();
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

  return (
    <ReportsCenter
      navigate={(path) => router.push(path)}
      onBack={handleBack}
      inventoryEnabled={inventoryEnabled}
      inventoryError={inventoryError}
    />
  );
}
