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
 * Keeps the copy of the tab up to date and coordinates automatic saving.
 * Renders nothing.
 */
const UnsavedWorkGuard: FC<{ projectService: ProjectService }> = ({ projectService }) => {
  const { checkSession, isSessionClosed, isReadOnly } = useSession();
  const state = useSaveState(projectService);
  useUnsavedInput(Boolean(state?.holdsUnsaved));

  useEffect(() => {
    projectService.setSessionUnavailable(Boolean(isSessionClosed || isReadOnly));
  }, [projectService, isSessionClosed, isReadOnly]);

  useEffect(() => {
    projectService.setAutosaveEnabled(true);
    const onPageHide = () => {
      projectService.keepWorkOnLeave();
      projectService.autosaveOnBackground();
    };
    const onVisibilityChange = () => {
      projectService.keepWorkOnLeave();
      if (document.visibilityState === "hidden") {
        projectService.autosaveOnBackground();
      }
    };
    const onOnline = () => projectService.retryAutosaveWhenOnline();
    const timer = window.setInterval(() => projectService.refreshSaveState(), CHECK_INTERVAL_MS);
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("online", onOnline);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", onOnline);
      projectService.setAutosaveEnabled(false);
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
