import { useEffect, useRef } from "react";

export type SaveDraftBeforeLeave = () => Promise<boolean | void> | boolean | void;

declare global {
  interface Window {
    lekhalyUnsavedChanges?: {
      requestNavigation: (onContinue: () => void) => boolean;
      markDirty: () => void;
      clear: () => void;
      isDirty: () => boolean;
    };
    lekhalySaveDraftBeforeLeave?: SaveDraftBeforeLeave;
  }
}

export function useRegisterSaveDraftBeforeLeave(saveDraft: SaveDraftBeforeLeave) {
  const saveDraftRef = useRef(saveDraft);
  saveDraftRef.current = saveDraft;

  useEffect(() => {
    const handler = () => saveDraftRef.current();
    window.lekhalySaveDraftBeforeLeave = handler;
    return () => {
      if (window.lekhalySaveDraftBeforeLeave === handler) {
        delete window.lekhalySaveDraftBeforeLeave;
      }
    };
  }, []);
}

export function navigateWithUnsavedChangesGuard(action: () => void) {
  const guard = typeof window !== "undefined" ? window.lekhalyUnsavedChanges : undefined;
  if (guard && !guard.requestNavigation(action)) return;
  action();
}
