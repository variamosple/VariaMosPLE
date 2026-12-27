import {
  clearTabCopy,
  dropTabCopyOfAnotherUser,
  TAB_COPY_AUTHOR_KEY,
  TAB_COPY_KEY,
  TAB_COPY_ORIGIN_KEY,
  writeTabCopyAuthor,
  writeTabCopyOrigin,
} from "./TabCopy";

describe("TabCopy", () => {
  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem(TAB_COPY_KEY, '{"name":"Project of A"}');
  });

  it("keeps the copy of the current user", () => {
    writeTabCopyAuthor("user-a");
    dropTabCopyOfAnotherUser("user-a");
    expect(sessionStorage.getItem(TAB_COPY_KEY)).toBe('{"name":"Project of A"}');
    expect(sessionStorage.getItem(TAB_COPY_AUTHOR_KEY)).toBe("user-a");
  });

  it("removes the copy of another user", () => {
    writeTabCopyAuthor("user-a");
    dropTabCopyOfAnotherUser("user-b");
    expect(sessionStorage.getItem(TAB_COPY_KEY)).toBeNull();
    expect(sessionStorage.getItem(TAB_COPY_AUTHOR_KEY)).toBeNull();
  });

  it("removes a copy without author (written before this change)", () => {
    dropTabCopyOfAnotherUser("user-a");
    expect(sessionStorage.getItem(TAB_COPY_KEY)).toBeNull();
  });

  it("removes the copy when no user is known", () => {
    writeTabCopyAuthor(undefined);
    dropTabCopyOfAnotherUser(undefined);
    expect(sessionStorage.getItem(TAB_COPY_KEY)).toBeNull();
  });

  it("clearTabCopy removes the copy, its author and its origin", () => {
    writeTabCopyAuthor("user-a");
    writeTabCopyOrigin({ projectId: "project-id", changedAt: null });
    clearTabCopy();
    expect(sessionStorage.getItem(TAB_COPY_ORIGIN_KEY)).toBeNull();
    expect(sessionStorage.getItem(TAB_COPY_KEY)).toBeNull();
    expect(sessionStorage.getItem(TAB_COPY_AUTHOR_KEY)).toBeNull();
  });
});
