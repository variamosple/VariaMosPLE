import alertify from "alertifyjs";
import { escapeHtml, installSafeNotifications } from "./SafeNotifications";

describe("notifications show text, never HTML", () => {
  test("escapeHtml", () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&`)).toBe(
      "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;"
    );
  });

  test("every notification method escapes a string and passes other values", () => {
    const calls: unknown[][] = [];
    const target: any = {};
    for (const name of ["notify", "message", "success", "error", "warning"]) {
      target[name] = (...args: unknown[]) => calls.push([name, ...args]);
    }
    installSafeNotifications(target);
    installSafeNotifications(target);
    target.error("<b>x</b>", 5);
    target.notify("<i>", "custom", 3);
    const element = document.createElement("span");
    target.success(element);
    expect(calls).toEqual([
      ["error", "&lt;b&gt;x&lt;/b&gt;", 5],
      ["notify", "&lt;i&gt;", "custom", 3],
      ["success", element],
    ]);
  });

  test("a model named with a tag is shown as text in a real notification", () => {
    (window as any).notificationScriptRan = false;
    const name = `<img src="x" onerror="window.notificationScriptRan = true">Model`;
    alertify.error(`The model ${name} is not consistent`);
    const messages = document.querySelectorAll(".ajs-message");
    const last = messages[messages.length - 1];
    expect(last.textContent).toBe(`The model ${name} is not consistent`);
    expect(last.querySelector("img")).toBeNull();
    expect((window as any).notificationScriptRan).toBe(false);
  });
});
