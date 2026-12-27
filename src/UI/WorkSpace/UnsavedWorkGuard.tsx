import { useUnsavedInput } from "@variamosple/variamos-components";
import { FC, useEffect } from "react";
import ProjectService from "../../Application/Project/ProjectService";
import useSaveState from "./useSaveState";

// Changes made straight in the objects of the project raise no event
const CHECK_INTERVAL_MS = 2000;

/**
 * Tells the session about work that is not saved: the browser then asks before
 * the page is closed. Keeps the copy of the tab up to date meanwhile. Renders nothing.
 */
const UnsavedWorkGuard: FC<{ projectService: ProjectService }> = ({ projectService }) => {
  const state = useSaveState(projectService);
  useUnsavedInput(Boolean(state?.holdsUnsaved));

  useEffect(() => {
    const keep = () => projectService.keepWorkOnLeave();
    const timer = window.setInterval(() => projectService.refreshSaveState(), CHECK_INTERVAL_MS);
    window.addEventListener("pagehide", keep);
    document.addEventListener("visibilitychange", keep);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", keep);
      document.removeEventListener("visibilitychange", keep);
    };
  }, [projectService]);

  return null;
};

export default UnsavedWorkGuard;
