import type { BalanceSheetReportResponse } from "./balance-sheet-report-types";

const cacheKey = "lekhaly:balance-sheet:snapshots";

export type BalanceSheetSnapshot = {
  key: string;
  scope: string | null;
  savedAt: number;
  report: BalanceSheetReportResponse;
};

// The API authorizes the report. Token claims only partition snapshots already fetched by that session.
export function balanceSheetSnapshotScope(token: string | null, now = Date.now()) {
  try {
    const payload = token?.split(".")[1];
    if (!payload) return null;
    const { sub, companyId, exp, perms } = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    if (typeof sub !== "string" || typeof companyId !== "string" || typeof exp !== "number" || exp * 1_000 <= now
      || !Array.isArray(perms) || !perms.includes("reports.view")) return null;
    return JSON.stringify([companyId, sub]);
  } catch {
    return null;
  }
}

function readSnapshots(): BalanceSheetSnapshot[] {
  try {
    const snapshots: unknown = JSON.parse(window.sessionStorage.getItem(cacheKey) ?? "[]");
    return Array.isArray(snapshots) ? snapshots : [];
  } catch {
    return [];
  }
}

export function clearBalanceSheetSnapshots() {
  try { window.sessionStorage.removeItem(cacheKey); } catch { /* Storage can be unavailable. */ }
}

export function canResumeOfflineBalanceSheet(token: string | null) {
  const scope = balanceSheetSnapshotScope(token);
  return Boolean(scope && readSnapshots().some((snapshot) => snapshot?.scope === scope) &&
    (!navigator.onLine || document.querySelector("[data-balance-sheet-offline]")));
}

export function matchesBalanceSheetSnapshot(snapshot: BalanceSheetSnapshot | null, scope: string | null, key: string, today: boolean) {
  return snapshot?.scope === scope && snapshot.key === key && (!today || new Date(snapshot.savedAt).toDateString() === new Date().toDateString());
}

export function readBalanceSheetSnapshot(scope: string | null, key: string, today: boolean) {
  if (!scope) return null;
  return readSnapshots().find((snapshot) => matchesBalanceSheetSnapshot(snapshot, scope, key, today)
    && snapshot.report?.company?.id === JSON.parse(scope)[0]) ?? null;
}

export function saveBalanceSheetSnapshot(snapshot: BalanceSheetSnapshot) {
  if (!snapshot.scope || snapshot.report.company.id !== JSON.parse(snapshot.scope)[0]) return;
  const recent = readSnapshots().filter((saved) => saved?.scope === snapshot.scope && saved.key !== snapshot.key).slice(0, 3);
  try { window.sessionStorage.setItem(cacheKey, JSON.stringify([snapshot, ...recent])); } catch { /* Keep the in-memory report. */ }
}
