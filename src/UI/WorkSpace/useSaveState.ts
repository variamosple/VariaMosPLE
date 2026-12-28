import { useEffect, useState } from "react";
import ProjectService from "../../Application/Project/ProjectService";
import { SaveState } from "../../Application/Project/SaveState";

/** The save state of the open project, kept up to date. */
export default function useSaveState(projectService: ProjectService): SaveState | null {
  const [state, setState] = useState<SaveState | null>(null);

  useEffect(() => {
    const stop = projectService.addSaveStateListener(setState);
    setState(projectService.getSaveState());
    return stop;
  }, [projectService]);

  return state;
}
