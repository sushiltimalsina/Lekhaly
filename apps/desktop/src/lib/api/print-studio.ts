import { apiClient } from "./client";

export type PrintStudioSettings = { templates: any[]; assignments: Record<string, string>; prefs: Record<string, any> };
export const getPrintStudioSettings = () => apiClient.get("/print-studio") as Promise<PrintStudioSettings | null>;
const pendingKey = "lekhaly-print-studio-pending-sync";
export async function savePrintStudioSettings(settings: PrintStudioSettings) {
  try {
    const saved = await apiClient.patch("/print-studio", settings) as PrintStudioSettings;
    if (typeof localStorage !== "undefined") localStorage.removeItem(pendingKey);
    return saved;
  } catch (error) {
    if (typeof localStorage !== "undefined") localStorage.setItem(pendingKey, JSON.stringify(settings));
    throw error;
  }
}
export async function syncPendingPrintStudioSettings() {
  if (typeof localStorage === "undefined" || !navigator.onLine) return;
  const value = localStorage.getItem(pendingKey);
  if (!value) return;
  await savePrintStudioSettings(JSON.parse(value) as PrintStudioSettings);
}
