import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import NotificationHost from "./NotificationHost";
import { confirmAction, notify, resetNotificationsForTests } from "./notifications";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("NotificationHost and notifications store", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    resetNotificationsForTests();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(<NotificationHost />);
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    resetNotificationsForTests();
    jest.useRealTimers();
  });

  test("displays success, info, warning, and error toasts and supports dismissAll", async () => {
    await act(async () => {
      notify.info("Checking consistency...");
      notify.success("Model is consistent with the domain model.");
      notify.warning("Solver reached time limit");
      notify.error("Project name is required");
    });

    const toasts = Array.from(container.querySelectorAll('[data-testid="ple-toast"]'));
    expect(toasts).toHaveLength(4);
    expect(toasts.map((el) => el.getAttribute("data-toast-kind"))).toEqual([
      "info",
      "success",
      "warning",
      "error",
    ]);
    expect(toasts[0].getAttribute("role")).toBe("alert");
    expect(toasts[0].className).toContain("ple-toast-info");
    expect(toasts[3].className).toContain("ple-toast-error");
    expect(toasts[1].textContent).toContain("Model is consistent with the domain model.");

    await act(async () => {
      notify.dismissAll();
    });
    expect(container.querySelectorAll('[data-testid="ple-toast"]')).toHaveLength(0);
  });

  test("escapes HTML payloads as plain text without injecting DOM nodes", async () => {
    (window as any).__xss = undefined;
    const name = `<img src="x" onerror="window.__xss=1"><script>window.__xss=2</script>Model`;
    await act(async () => {
      notify.error(`The model ${name} is not consistent`);
    });

    const toast = container.querySelector('[data-testid="ple-toast"]');
    expect(toast).not.toBeNull();
    expect(toast?.textContent).toContain(`The model ${name} is not consistent`);
    expect(toast?.querySelector("img")).toBeNull();
    expect(toast?.querySelector("script")).toBeNull();
    expect((window as any).__xss).toBeUndefined();
  });

  test("dismisses a toast when its close button is clicked", async () => {
    await act(async () => {
      notify.success("Property created successfully");
    });
    expect(container.querySelectorAll('[data-testid="ple-toast"]')).toHaveLength(1);

    const closeButton = container.querySelector(
      'button[aria-label="Close notification"]'
    ) as HTMLButtonElement;
    expect(closeButton).not.toBeNull();
    await act(async () => {
      closeButton.click();
    });
    expect(container.querySelectorAll('[data-testid="ple-toast"]')).toHaveLength(0);
  });

  test("auto-hides toasts after their delay and keeps delay=0 toasts persistent", async () => {
    jest.useFakeTimers();
    await act(async () => {
      notify.success("request sent ...", 3000);
      notify.error("App is not consistent with the domain model.", 0);
    });
    expect(container.querySelectorAll('[data-testid="ple-toast"]')).toHaveLength(2);

    await act(async () => {
      jest.advanceTimersByTime(10000);
    });
    const remaining = Array.from(container.querySelectorAll('[data-testid="ple-toast"]'));
    expect(remaining).toHaveLength(1);
    expect(remaining[0].textContent).toContain("App is not consistent with the domain model.");
  });

  test("confirmAction renders plain text modal and resolves user choice", async () => {
    const htmlMessage = 'Delete <b>Model</b> <img src="x" onerror="window.__xss=3">?';
    let confirmedResult: boolean | undefined;

    await act(async () => {
      confirmAction({
        title: "Delete model",
        message: htmlMessage,
        confirmLabel: "Delete",
        variant: "danger",
      }).then((value) => {
        confirmedResult = value;
      });
    });

    const dialog = document.body.querySelector('[data-testid="ple-confirm-dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain(htmlMessage);
    expect(dialog?.querySelector("img")).toBeNull();
    expect(dialog?.querySelector("b")).toBeNull();

    const confirmBtn = Array.from(dialog!.querySelectorAll("button")).find(
      (btn) => btn.textContent === "Delete"
    );
    expect(confirmBtn).toBeDefined();
    await act(async () => {
      confirmBtn!.click();
    });
    expect(confirmedResult).toBe(true);

    let cancelledResult: boolean | undefined;
    await act(async () => {
      confirmAction({
        title: "Discard changes",
        message: "Discard?",
      }).then((value) => {
        cancelledResult = value;
      });
    });

    const cancelBtn = Array.from(
      document.body.querySelectorAll('[data-testid="ple-confirm-dialog"] button')
    ).find((btn) => btn.textContent === "Cancel");
    expect(cancelBtn).toBeDefined();
    await act(async () => {
      (cancelBtn as HTMLButtonElement).click();
    });
    expect(cancelledResult).toBe(false);
  });
});
