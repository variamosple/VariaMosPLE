// What the editor says about the open project and the server: whether it holds
// changes that would be lost, and why the last save did not go through.

export interface SaveState {
  message: string;
  tone: "muted" | "warning" | "danger";
  /** True while closing the page would lose work. */
  holdsUnsaved: boolean;
}

export const SAVED = "All changes saved";
export const UNSAVED = "Unsaved changes";
export const NEVER_SAVED = "Not saved yet";
export const SAVING = "Saving…";
export const NOT_DOWNLOADED = "Changes not downloaded";
export const CONFIRM_REPLACE = "This project has unsaved changes. Continue and lose them?";

const KEPT = " Your changes are kept in this tab.";

/** Why a save failed, in words for the person who saved. */
export function failureReason(error: any): string {
  const status = error?.response?.status;
  if (status === 401) {
    return error.isSessionOpen
      ? "the server did not accept your session, save again."
      : "your session has ended.";
  }
  if (status === 403) return "you do not have permission to save this project.";
  if (status === 404) return "this project no longer exists on the server.";
  if (status) return `the server returned an error (${status}).`;
  // A request that left and got no answer
  if (error?.request) return "the server cannot be reached.";
  return "the server returned an error.";
}

export function failureMessage(reason: string, changed: boolean): string {
  return `Save failed: ${reason}${changed ? KEPT : ""}`;
}
