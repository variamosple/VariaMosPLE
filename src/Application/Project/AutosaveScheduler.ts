// Schedules automatic saves: 30 seconds after the last observed change
// (debounce), and at most 5 minutes after the first unsaved change during
// continuous editing (max-wait).

import { AUTOSAVE_DEBOUNCE_MS, AUTOSAVE_MAX_WAIT_MS } from "./SaveState";

export class AutosaveScheduler {
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private maxWaitTimer: ReturnType<typeof setTimeout> | null = null;
  private lastObservedContent: string | undefined;
  private readonly onTrigger: () => void;
  private readonly debounceMs: number;
  private readonly maxWaitMs: number;

  constructor(
    onTrigger: () => void,
    debounceMs = AUTOSAVE_DEBOUNCE_MS,
    maxWaitMs = AUTOSAVE_MAX_WAIT_MS
  ) {
    this.onTrigger = onTrigger;
    this.debounceMs = debounceMs;
    this.maxWaitMs = maxWaitMs;
  }

  /**
   * Called while the open project is eligible for autosave and holds unsaved
   * changes. Resets the debounce timer only when the serialized project
   * changed since the last check, and starts the max-wait timer once per
   * dirty cycle so continuous edits still flush within the cap.
   */
  public observeDirty(content: string): void {
    const contentChanged = content !== this.lastObservedContent;
    this.lastObservedContent = content;

    if (contentChanged || this.debounceTimer === null) {
      this.clearDebounce();
      this.debounceTimer = setTimeout(() => {
        this.fire();
      }, this.debounceMs);
    }

    if (this.maxWaitTimer === null) {
      this.maxWaitTimer = setTimeout(() => {
        this.fire();
      }, this.maxWaitMs);
    }
  }

  /** Cancels pending timers and forgets the last observed content. */
  public clear(): void {
    this.clearDebounce();
    this.clearMaxWait();
    this.lastObservedContent = undefined;
  }

  /** True when at least one timer is currently armed. */
  public isArmed(): boolean {
    return this.debounceTimer !== null || this.maxWaitTimer !== null;
  }

  private fire(): void {
    this.clear();
    this.onTrigger();
  }

  private clearDebounce(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  private clearMaxWait(): void {
    if (this.maxWaitTimer !== null) {
      clearTimeout(this.maxWaitTimer);
      this.maxWaitTimer = null;
    }
  }
}
