// The copy of the open project kept in the storage of the browser tab, and
// the id of the user who wrote it. Without the author, the copy of one user
// was given to the next person who entered the same tab (guest or account).

export const TAB_COPY_KEY = "Project";
export const TAB_COPY_AUTHOR_KEY = "ProjectAuthor";

export function writeTabCopyAuthor(userId: string | undefined): void {
  sessionStorage.setItem(TAB_COPY_AUTHOR_KEY, userId ?? "");
}

export function clearTabCopy(): void {
  sessionStorage.removeItem(TAB_COPY_KEY);
  sessionStorage.removeItem(TAB_COPY_AUTHOR_KEY);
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
