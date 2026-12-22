import * as React from "react";
import type { BalanceSheetComparisonMode, BalanceSheetReportResponse } from "./balance-sheet-report-types";
import {
  balanceSheetSnapshotScope, clearBalanceSheetSnapshots, matchesBalanceSheetSnapshot, readBalanceSheetSnapshot,
  saveBalanceSheetSnapshot, type BalanceSheetSnapshot
} from "./balance-sheet-snapshot";

type Filters = { asOf?: string; comparison: BalanceSheetComparisonMode; compareAsOf?: string };

function statusOf(reason: unknown) {
  return reason && typeof reason === "object" && "status" in reason ? Number(reason.status) : undefined;
}

export function useBalanceSheetData({ enabled, asOf, comparison, compareAsOf, getToken, subscribeAuth, fetchReport }: Filters & {
  enabled: boolean;
  getToken: () => string | null;
  subscribeAuth: (listener: () => void) => () => void;
  fetchReport: (filters: Filters) => Promise<BalanceSheetReportResponse>;
}) {
  const [snapshot, setSnapshot] = React.useState<BalanceSheetSnapshot | null>(null);
  const [offline, setOffline] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const id = React.useRef(0);
  const key = JSON.stringify([asOf ?? "today", comparison, compareAsOf]);
  const token = getToken();
  const scope = balanceSheetSnapshotScope(token);
  const report = token && matchesBalanceSheetSnapshot(snapshot, scope, key, offline && !asOf) ? snapshot?.report ?? null : null;

  const connectionLost = React.useCallback(() => {
    const currentScope = balanceSheetSnapshotScope(getToken());
    const saved = readBalanceSheetSnapshot(currentScope, key, !asOf);
    setOffline(true);
    setLoading(false);
    setError(null);
    setSnapshot((current) => matchesBalanceSheetSnapshot(current, currentScope, key, !asOf) ? current : saved);
  }, [asOf, getToken, key]);

  const run = React.useCallback(async (background = false) => {
    const request = ++id.current;
    const token = getToken();
    const principal = balanceSheetSnapshotScope(token, -Infinity);
    if (!background) {
      setLoading(true);
      setError(null);
    }
    const isCurrent = () => request === id.current;
    try {
      const result = await fetchReport({ asOf, comparison, compareAsOf });
      if (!isCurrent()) return false;
      const currentToken = getToken();
      const currentScope = balanceSheetSnapshotScope(currentToken);
      if (currentToken !== token && (!currentScope || currentScope !== principal)) return false;
      const latest = { key, scope: currentScope, savedAt: Date.now(), report: result };
      setSnapshot(latest);
      saveBalanceSheetSnapshot(latest);
      setOffline(false);
      setError(null);
      return true;
    } catch (reason) {
      if (!isCurrent()) return false;
      const status = statusOf(reason);
      if (status === 401 || status === 403) clearBalanceSheetSnapshots();
      if (reason instanceof TypeError || status === 408 || (status !== undefined && status >= 500)) {
        connectionLost();
      } else {
        setSnapshot(null);
        setOffline(false);
        setError(reason instanceof Error ? reason.message : "Could not load the Balance Sheet.");
      }
      return false;
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [asOf, compareAsOf, comparison, connectionLost, fetchReport, getToken, key]);

  React.useEffect(() => {
    if (!enabled) return;
    const online = () => { void run(); };
    window.addEventListener("online", online);
    window.addEventListener("offline", connectionLost);
    if (navigator.onLine) void run();
    else connectionLost();
    return () => {
      ++id.current;
      window.removeEventListener("online", online);
      window.removeEventListener("offline", connectionLost);
    };
  }, [connectionLost, enabled, run]);

  React.useEffect(() => {
    let token = getToken();
    return subscribeAuth(() => {
      const next = getToken();
      const previousScope = balanceSheetSnapshotScope(token, -Infinity);
      if (next !== token && (!previousScope || previousScope !== balanceSheetSnapshotScope(next, -Infinity))) {
        ++id.current;
        setSnapshot(null);
        setLoading(false);
        if (enabled && next && navigator.onLine) void run();
      }
      token = next;
    });
  }, [enabled, getToken, run, subscribeAuth]);

  return { report, run, loading, offline, error, lastUpdated: report ? snapshot?.savedAt : undefined };
}
