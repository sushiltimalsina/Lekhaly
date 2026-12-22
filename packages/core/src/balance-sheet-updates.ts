export async function watchBalanceSheet(
  readRevision: (since: string | undefined, signal: AbortSignal) => Promise<{ revision: string }>,
  refresh: () => Promise<boolean>,
  signal: AbortSignal
) {
  let revision: string | undefined;
  while (!signal.aborted) {
    try {
      const next = await readRevision(revision, signal);
      if (signal.aborted) return;
      if (typeof next.revision !== "string") throw new Error("Missing Balance Sheet revision");
      if (next.revision !== revision) {
        if (!await refresh()) throw new Error("Balance Sheet refresh failed");
        revision = next.revision;
      }
    } catch {
      if (signal.aborted) return;
      revision = undefined;
      await new Promise<void>((resolve) => setTimeout(resolve, 2_500));
    }
  }
}
