import { FC } from "react";
import { Button, Modal } from "react-bootstrap";
import { TabCopyChoice } from "../../Application/Project/TabCopy";

// The time alone for a change of today, with the day before it otherwise
const timeOf = (date: Date): string =>
  date.toLocaleString("en-GB", {
    ...(date.toDateString() === new Date().toDateString()
      ? {}
      : { day: "numeric", month: "short" }),
    hour: "2-digit",
    minute: "2-digit",
  });

interface Props {
  choice: TabCopyChoice;
  onDone: () => void;
}

// Shown after a reload, when the tab holds changes that were never saved.
// It cannot be closed: one of the two versions has to be picked.
const RestorePrompt: FC<Props> = ({ choice, onDone }) => (
  <Modal show backdrop="static" keyboard={false} centered aria-labelledby="restore-prompt-text">
    <Modal.Body id="restore-prompt-text">
      This tab has changes to "{choice.projectName}" from {timeOf(new Date(choice.changedAt))} that
      were not saved.
    </Modal.Body>
    <Modal.Footer>
      <Button variant="secondary" onClick={() => { choice.openSaved(); onDone(); }}>
        Open the saved version
      </Button>
      <Button variant="primary" onClick={() => { choice.restore(); onDone(); }}>
        Restore my changes
      </Button>
    </Modal.Footer>
  </Modal>
);

export default RestorePrompt;
