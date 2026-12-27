// What a failed save says to the person who saved.

const KEPT = " Your changes are kept in this tab.";

/** Why a save failed, in words for the person who saved. */
export function failureReason(error: any): string {
  const status = error?.response?.status;
  if (status === 401) return "your session has ended.";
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
