export type NotificationKind = "success" | "error" | "warning" | "info";

export interface NotificationItem {
  id: number;
  kind: NotificationKind;
  message: string;
  delayMs: number;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "primary" | "danger";
}

export interface ConfirmRequest {
  id: number;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  variant: "primary" | "danger";
  resolve: (confirmed: boolean) => void;
}

type NotificationListener = (items: NotificationItem[]) => void;
type ConfirmListener = (request: ConfirmRequest | null) => void;

const DEFAULT_DELAY_MS: Record<NotificationKind, number> = {
  info: 5000,
  success: 5000,
  warning: 6000,
  error: 7000,
};

let nextId = 1;
let items: NotificationItem[] = [];
let confirmQueue: ConfirmRequest[] = [];

const notificationListeners = new Set<NotificationListener>();
const confirmListeners = new Set<ConfirmListener>();

function emitNotifications(): void {
  const snapshot = [...items];
  notificationListeners.forEach((listener) => listener(snapshot));
}

function emitConfirm(): void {
  const active = confirmQueue[0] ?? null;
  confirmListeners.forEach((listener) => listener(active));
}

function push(kind: NotificationKind, message: unknown, delayMs?: number): number {
  const id = nextId++;
  items = [
    ...items,
    {
      id,
      kind,
      message: String(message ?? ""),
      delayMs: delayMs ?? DEFAULT_DELAY_MS[kind],
    },
  ];
  emitNotifications();
  return id;
}

export const notify = {
  success: (message: unknown, delayMs?: number): number => push("success", message, delayMs),
  error: (message: unknown, delayMs?: number): number => push("error", message, delayMs),
  warning: (message: unknown, delayMs?: number): number => push("warning", message, delayMs),
  info: (message: unknown, delayMs?: number): number => push("info", message, delayMs),
  dismiss: (id: number): void => {
    const next = items.filter((item) => item.id !== id);
    if (next.length !== items.length) {
      items = next;
      emitNotifications();
    }
  },
  dismissAll: (): void => {
    if (items.length > 0) {
      items = [];
      emitNotifications();
    }
  },
};

export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    confirmQueue = [
      ...confirmQueue,
      {
        id: nextId++,
        title: String(options.title ?? ""),
        message: String(options.message ?? ""),
        confirmLabel: options.confirmLabel ?? "Confirm",
        cancelLabel: options.cancelLabel ?? "Cancel",
        variant: options.variant ?? "primary",
        resolve,
      },
    ];
    emitConfirm();
  });
}

export function resolveConfirm(confirmed: boolean): void {
  const current = confirmQueue[0];
  if (!current) return;
  confirmQueue = confirmQueue.slice(1);
  emitConfirm();
  current.resolve(confirmed);
}

export function subscribeNotifications(listener: NotificationListener): () => void {
  notificationListeners.add(listener);
  listener([...items]);
  return () => {
    notificationListeners.delete(listener);
  };
}

export function subscribeConfirm(listener: ConfirmListener): () => void {
  confirmListeners.add(listener);
  listener(confirmQueue[0] ?? null);
  return () => {
    confirmListeners.delete(listener);
  };
}

export function resetNotificationsForTests(): void {
  items = [];
  while (confirmQueue.length > 0) {
    const pending = confirmQueue.shift();
    pending?.resolve(false);
  }
  emitNotifications();
  emitConfirm();
}
