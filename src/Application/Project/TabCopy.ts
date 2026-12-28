// The copy of the open project kept in the storage of the browser tab, the id
// of the user who wrote it, and the project of the server it comes from.
// Without the author, the copy of one user was given to the next person who
// entered the same tab (guest or account). Without the origin, a reload lost
// the id of the project, and Save created a second one.

export const TAB_COPY_KEY = "Project";
export const TAB_COPY_AUTHOR_KEY = "ProjectAuthor";
export const TAB_COPY_ORIGIN_KEY = "ProjectOrigin";
export const TAB_COPY_UNSAVED_KEY = "ProjectUnsaved";

// Set while the user signs out or drops the project: the copy was removed and
// nothing may write it again.
let isClosed = false;
const closingListeners = new Set<() => void>();

export function isTabCopyClosed(): boolean {
  return isClosed;
}

export function setTabCopyClosed(closed: boolean): void {
  isClosed = closed;
  closingListeners.forEach((listener) => listener());
}

/** Calls back when the copy is closed or opened again. */
export function onTabCopyClosing(listener: () => void): () => void {
  closingListeners.add(listener);
  return () => {
    closingListeners.delete(listener);
  };
}

/**
 * Whether the copy, of a project the server does not know, holds work that was
 * not downloaded. A copy that does not say holds some.
 */
export function writeTabCopyUnsaved(unsaved: boolean): void {
  sessionStorage.setItem(TAB_COPY_UNSAVED_KEY, String(unsaved));
}

export function isTabCopyUnsaved(): boolean {
  return (
    sessionStorage.getItem(TAB_COPY_KEY) !== null &&
    sessionStorage.getItem(TAB_COPY_UNSAVED_KEY) !== "false"
  );
}

export interface TabCopyOrigin {
  projectId: string;
  /** When the copy stopped matching what the server holds, or null. */
  changedAt: string | null;
}

/** What to do with a copy that holds changes the server does not. */
export interface TabCopyChoice {
  projectName: string;
  changedAt: string;
  restore: () => void;
  openSaved: () => void;
}

export function writeTabCopyOrigin(origin: TabCopyOrigin | null): void {
  if (origin) {
    sessionStorage.setItem(TAB_COPY_ORIGIN_KEY, JSON.stringify(origin));
  } else {
    sessionStorage.removeItem(TAB_COPY_ORIGIN_KEY);
  }
}

export function readTabCopyOrigin(): TabCopyOrigin | null {
  try {
    const origin = JSON.parse(sessionStorage.getItem(TAB_COPY_ORIGIN_KEY));
    return origin?.projectId ? origin : null;
  } catch {
    return null;
  }
}

/** The copy of the tab, or null. Throws when it cannot be read. */
export function readTabCopy(): { project: any; origin: TabCopyOrigin | null } | null {
  const content = sessionStorage.getItem(TAB_COPY_KEY);
  if (!content) {
    return null;
  }
  const project = JSON.parse(content);
  if (!Array.isArray(project?.productLines)) {
    throw new Error("The copy of the tab is not a project.");
  }
  return { project, origin: readTabCopyOrigin() };
}

export function writeTabCopyAuthor(userId: string | undefined): void {
  sessionStorage.setItem(TAB_COPY_AUTHOR_KEY, userId ?? "");
}

export function clearTabCopy(): void {
  sessionStorage.removeItem(TAB_COPY_KEY);
  sessionStorage.removeItem(TAB_COPY_AUTHOR_KEY);
  sessionStorage.removeItem(TAB_COPY_ORIGIN_KEY);
  sessionStorage.removeItem(TAB_COPY_UNSAVED_KEY);
}

/**
 * Removes the copy unless the current user wrote it. A copy without author
 * (written before the author was stored) or with no known user is removed.
 */
export function dropTabCopyOfAnotherUser(userId: string | undefined): void {
  const author = sessionStorage.getItem(TAB_COPY_AUTHOR_KEY);
  if (!userId || author !== userId) {
    clearTabCopy();
  }
}
