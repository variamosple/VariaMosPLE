import { FC } from "react";
import ProjectService from "../../Application/Project/ProjectService";
import useSaveState from "./useSaveState";

const TONES = { muted: "text-muted", warning: "text-warning-emphasis fw-semibold", danger: "text-danger fw-semibold" };

/** The line under the icons of the project. */
const SaveStatus: FC<{ projectService: ProjectService }> = ({ projectService }) => {
  const state = useSaveState(projectService);
  return (
    <output aria-label="Save state" className={`d-block px-2 small ${state ? TONES[state.tone] : ""}`}>
      {state?.message}
    </output>
  );
};

export default SaveStatus;
