import { useSession, useUnsavedInput } from "@variamosple/variamos-components";
import { FC, useEffect } from "react";
import ProjectService from "../../Application/Project/ProjectService";
import { PROJECTS_CLIENT } from "../../Infraestructure/AxiosConfig";
import useSaveState from "./useSaveState";

// Changes made straight in the objects of the project raise no event
const CHECK_INTERVAL_MS = 2000;

/**
 * Tells the session about work that is not saved: the browser then asks before
 * the page is closed, and a session that ends keeps the editor and says so.
 * Keeps the copy of the tab up to date meanwhile. Renders nothing.
 */
const UnsavedWorkGuard: FC<{ projectService: ProjectService }> = ({ projectService }) => {
  const { checkSession } = useSession();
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

  useEffect(() => {
    // The projects service refused the session: it is checked at once, instead
    // of learning at the next periodic check that it has ended. The request
    // fails after the answer, so that its failure can say which it was
    const interceptor = PROJECTS_CLIENT.interceptors.response.use(undefined, async (error) => {
      if (error?.response?.status === 401) {
        error.isSessionOpen = await checkSession();
      }
      return Promise.reject(error);
    });
    return () => PROJECTS_CLIENT.interceptors.response.eject(interceptor);
  }, [checkSession]);

  return null;
};

export default UnsavedWorkGuard;
