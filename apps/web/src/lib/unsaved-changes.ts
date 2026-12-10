"use client";

import * as React from "react";

type UnsavedChangesController = {
  requestNavigation: (onContinue: () => void) => boolean;
  markDirty: () => void;
  clear: () => void;
  isDirty: () => boolean;
};

declare global {
  interface Window {
    lekhalyUnsavedChanges?: UnsavedChangesController;
    lekhalySaveDraftBeforeLeave?: () => Promise<boolean> | boolean;
  }
}

export function requestUnsavedNavigation(action: () => void) {
  const guard = typeof window === "undefined" ? undefined : window.lekhalyUnsavedChanges;
  if (guard && !guard.requestNavigation(action)) return false;
  action();
  return true;
}

export function useRegisterUnsavedChangesDraft(saveDraft: () => Promise<boolean> | boolean) {
  React.useEffect(() => {
    window.lekhalySaveDraftBeforeLeave = saveDraft;
    return () => {
      if (window.lekhalySaveDraftBeforeLeave === saveDraft) {
        delete window.lekhalySaveDraftBeforeLeave;
      }
    };
  }, [saveDraft]);
}
