// Notifications show text, never HTML (EV-133).
//
// alertify puts any string it gets into innerHTML. Many notifications of the
// PLE show data: the name of a model, the answer of an outside function chosen
// by a language, a message of the semantic translator or of the languages
// service. This module replaces the five notification methods of the alertify
// object by versions that escape a string before showing it. No notification
// of the PLE passes HTML on purpose, so what is shown does not change.
//
// It must be loaded before any other module (first import of src/index.tsx),
// so that every module that imports alertify sees the replaced methods.
import alertify from "alertifyjs";

const NOTIFICATION_METHODS = ["notify", "message", "success", "error", "warning"];

const ESCAPED: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => ESCAPED[character]);
}

const INSTALLED = "__variamosSafeNotifications";

export function installSafeNotifications(target: any = alertify): void {
  if (!target || target[INSTALLED]) {
    return;
  }
  for (const name of NOTIFICATION_METHODS) {
    const original = target[name];
    if (typeof original !== "function") continue;
    target[name] = function (message: unknown, ...rest: unknown[]) {
      const safe = typeof message === "string" ? escapeHtml(message) : message;
      return original.call(this, safe, ...rest);
    };
  }
  target[INSTALLED] = true;
}

installSafeNotifications();
