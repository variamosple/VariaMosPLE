import { FC, useState } from "react";
import { Alert, Button } from "react-bootstrap";
import ProjectService from "../../Application/Project/ProjectService";
import { confirmAction } from "../../core/notifications/notifications";
import useSaveState from "./useSaveState";

const TONES = {
  muted: "text-muted",
  warning: "text-warning-emphasis fw-semibold",
  danger: "text-danger fw-semibold",
};

interface SaveStatusProps {
  projectService: ProjectService;
  onSaveAsCopy?: () => void;
  onDownloadCopy?: () => void;
}

/** The line under the icons of the project, plus explicit conflict actions. */
const SaveStatus: FC<SaveStatusProps> = ({
  projectService,
  onSaveAsCopy,
  onDownloadCopy,
}) => {
  const state = useSaveState(projectService);
  const [isReloading, setIsReloading] = useState(false);

  const handleReload = async () => {
    if (isReloading) {
      return;
    }
    const confirmed = await confirmAction({
      title: "Reload server version",
      message:
        "Reloading will discard your unsaved local changes and open the latest version from the server. Continue?",
      confirmLabel: "Reload",
      cancelLabel: "Cancel",
      variant: "danger",
    });
    if (!confirmed) {
      return;
    }
    setIsReloading(true);
    try {
      await projectService.reloadProjectFromServer();
    } finally {
      setIsReloading(false);
    }
  };

  const handleDownload = () => {
    if (onDownloadCopy) {
      onDownloadCopy();
    } else {
      projectService.exportProject();
    }
  };

  return (
    <>
      <output
        aria-label="Save state"
        className={`d-block px-2 small ${state ? TONES[state.tone] : ""}`}
      >
        {state?.message}
      </output>
      {state?.isConflict && (
        <Alert
          variant="danger"
          className="mx-2 mt-1 mb-1 py-2 px-2 small"
          data-testid="save-conflict-alert"
        >
          <div className="mb-2">
            This project was modified elsewhere. Automatic saving is paused to
            protect your changes.
          </div>
          <div className="d-flex flex-wrap gap-1">
            <Button
              variant="outline-danger"
              size="sm"
              disabled={isReloading}
              onClick={handleReload}
            >
              Reload server version
            </Button>
            {onSaveAsCopy && (
              <Button variant="primary" size="sm" onClick={onSaveAsCopy}>
                Save as copy
              </Button>
            )}
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={handleDownload}
            >
              Download JSON
            </Button>
          </div>
        </Alert>
      )}
    </>
  );
};

export default SaveStatus;
