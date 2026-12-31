import { useEffect, useState } from "react";
import { Button, CloseButton, Modal, Toast, ToastContainer } from "react-bootstrap";
import {
  ConfirmRequest,
  NotificationItem,
  notify,
  resolveConfirm,
  subscribeConfirm,
  subscribeNotifications,
} from "./notifications";

/**
 * Renders application toast notifications and confirmation dialogs using
 * react-bootstrap with plain React text children (never innerHTML).
 */
export default function NotificationHost() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  useEffect(() => subscribeNotifications(setItems), []);
  useEffect(() => subscribeConfirm(setConfirm), []);

  return (
    <>
      <ToastContainer
        position="bottom-end"
        className="p-3 position-fixed ple-toast-container"
        style={{ zIndex: 1090 }}
      >
        {items.map((item) => (
          <Toast
            key={item.id}
            data-testid="ple-toast"
            data-toast-kind={item.kind}
            className={`ple-toast ple-toast-${item.kind}`}
            autohide={item.delayMs > 0}
            delay={item.delayMs > 0 ? item.delayMs : undefined}
            onClose={() => notify.dismiss(item.id)}
          >
            <Toast.Body className="d-flex align-items-start justify-content-between gap-2">
              <span>{item.message}</span>
              <CloseButton
                onClick={() => notify.dismiss(item.id)}
                aria-label="Close notification"
              />
            </Toast.Body>
          </Toast>
        ))}
      </ToastContainer>

      <Modal
        show={confirm !== null}
        onHide={() => resolveConfirm(false)}
        centered
        data-testid="ple-confirm-dialog"
      >
        <Modal.Header closeButton>
          <Modal.Title>{confirm?.title}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="mb-0">{confirm?.message}</p>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => resolveConfirm(false)}>
            {confirm?.cancelLabel}
          </Button>
          <Button
            variant={confirm?.variant ?? "primary"}
            onClick={() => resolveConfirm(true)}
          >
            {confirm?.confirmLabel}
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  );
}
