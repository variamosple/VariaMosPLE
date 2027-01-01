// What the editor says about the open project and the server: whether it holds
// changes that would be lost, and why the last save did not go through.

export interface SaveState {
  message: string;
  tone: "muted" | "warning" | "danger";
  /** True while closing the page would lose work. */
  holdsUnsaved: boolean;
  /** True when the server rejected a save because the project changed elsewhere. */
  isConflict?: boolean;
}

export interface SaveConflict {
  currentDate: string | null;
  message: string;
}

export const SAVED = "All changes saved";
export const AUTO_SAVED = "Auto-saved";
export const UNSAVED = "Unsaved changes";
export const NEVER_SAVED = "Not saved yet";
export const SAVING = "Saving…";
export const NOT_DOWNLOADED = "Changes not downloaded";
export const CONFIRM_REPLACE = "This project has unsaved changes. Continue and lose them?";
export const CONFLICT_REASON =
  "this project was modified elsewhere. Reload or save a copy to keep your changes.";

export const AUTOSAVE_DEBOUNCE_MS = 30_000;
export const AUTOSAVE_MAX_WAIT_MS = 300_000;

const KEPT = " Your changes are kept in this tab.";

/** Preserves the raw ISO-8601 UTC timestamp string returned by the server. */
export function normalizeServerDate(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Extracts optimistic-concurrency conflict details from a 409 error response. */
export function extractConflict(error: any): SaveConflict | null {
  if (error?.response?.status !== 409) {
    return null;
  }
  const detail = error?.response?.data?.detail;
  const isCanonical =
    detail && typeof detail === "object" && detail.code === "PROJECT_CONFLICT";
  const currentDate = isCanonical ? normalizeServerDate(detail.current_date) : null;
  const message =
    isCanonical && typeof detail.message === "string" && detail.message.trim().length > 0
      ? detail.message.trim()
      : CONFLICT_REASON;
  return { currentDate, message };
}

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
  if (status === 409) return CONFLICT_REASON;
  if (status) return `the server returned an error (${status}).`;
  // A request that left and got no answer
  if (error?.request) return "the server cannot be reached.";
  return "the server returned an error.";
}

export function failureMessage(reason: string, changed: boolean): string {
  if (reason === CONFLICT_REASON) {
    return `Save failed: ${reason}`;
  }
  return `Save failed: ${reason}${changed ? KEPT : ""}`;
}
