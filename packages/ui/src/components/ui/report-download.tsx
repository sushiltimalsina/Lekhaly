import * as React from "react";
import { Button } from "./button";
import { Input } from "./input";

type ExportFile = { contentBase64: string; contentType: string; fileName: string };
type Authorize = (body: { code: string }) => Promise<{ stepUpToken: string }>;

export function useReportDownload<Query>(
  fetchFile: (query: Query, stepUpToken?: string) => Promise<ExportFile>,
  authorize: Authorize
) {
  const [busy, setBusy] = React.useState(false);
  const [pending, setPending] = React.useState<{ query: Query } | null>(null);
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const dialog = React.useRef<HTMLDialogElement>(null);
  const titleId = React.useId();

  React.useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (pending && !element.open) element.showModal();
    if (!pending && element.open) element.close();
  }, [pending]);

  function close() {
    setPending(null);
    setCode("");
    setError(null);
  }

  async function download(query: Query, authenticate = false) {
    setBusy(true);
    setError(null);
    try {
      const token = authenticate ? (await authorize({ code })).stepUpToken : undefined;
      const file = await fetchFile(query, token);
      const bytes = Uint8Array.from(atob(file.contentBase64), (character) => character.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: file.contentType }));
      const link = document.createElement("a");
      link.href = url;
      link.download = file.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      close();
    } catch (failure) {
      if (!authenticate && failure instanceof Error && "status" in failure &&
          failure.status === 403 && failure.message === "Step-up required") {
        setPending({ query });
        return;
      }
      if (authenticate) setCode("");
      setError(failure instanceof Error ? failure.message : "Could not export the report.");
    } finally {
      setBusy(false);
    }
  }

  const feedback = (
    <>
      {error && !pending && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <dialog ref={dialog} aria-labelledby={titleId}
        className="w-full max-w-sm rounded-xl border border-border bg-card p-6 text-card-foreground shadow-xl backdrop:bg-black/50"
        onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}>
        <form className="space-y-4" onSubmit={(event) => {
          event.preventDefault();
          if (pending && !busy) void download(pending.query, true);
        }}>
          <h2 id={titleId} className="text-lg font-semibold">Verify report export</h2>
          <label className="block text-sm">
            Authenticator code
            <Input autoFocus inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}"
              className="mt-1" value={code} onChange={(event) => setCode(event.target.value)} />
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button>
            <Button type="submit" disabled={busy}>Verify and download</Button>
          </div>
        </form>
      </dialog>
    </>
  );

  return { download, busy, feedback };
}
