import { useSession } from "@variamosple/variamos-components";
import { FC, useEffect, useState } from "react";
import { Pane, ResizablePanes } from "resizable-panes-react";
import ProjectService from "../../Application/Project/ProjectService";
import { dropTabCopyOfAnotherUser, isTabCopyUnsaved, TabCopyChoice } from "../../Application/Project/TabCopy";
import Layout from "../../core/components/Layout";
import useWindowDimensions from "../../core/hooks/useWindowDimensions ";
import DiagramEditor from "../DiagramEditor/DiagramEditor";
import ElementsPannel from "../DiagramEditor/ElementsPannel";
import ProjectManagement from "../ProjectManagement/ProjectManagement";
import TreeExplorer from "../TreeExplorer/TreeExplorer";
import "./DashBoard.css";
import ModelRenderer from "./ModelRenderer";
import RestorePrompt from "./RestorePrompt";
import UnsavedWorkGuard from "./UnsavedWorkGuard";

// One service for the page, outside the component: when the session check
// unmounts the editor for a moment, the project in memory is kept. Created
// on the first render, as before, once the session is known.
let sharedProjectService: ProjectService | undefined;
let projectServiceInitialized = false;

const getProjectService = (): ProjectService => {
  if (!sharedProjectService) {
    sharedProjectService = new ProjectService();
  }
  return sharedProjectService;
};

const DashBoard: FC<unknown> = () => {
  const projectService: ProjectService = getProjectService();
  const { width } = useWindowDimensions();
  const { isAccountChanged } = useSession();
  const [copyChoice, setCopyChoice] = useState<TabCopyChoice>();

  useEffect(() => {
    projectService.setAccountChanged(isAccountChanged);
  }, [projectService, isAccountChanged]);

  useEffect(() => {
    if (projectServiceInitialized) {
      return;
    }
    projectServiceInitialized = true;
    const init = async () => {
      try{
        await projectService.initUser();
        const userId = projectService.getSessionUserId();
        // Without a known user, the copy of the tab cannot be checked
        if (!userId) {
          projectService.keepTabCopy();
          return;
        }
        // The copy of the tab belongs to the user who wrote it
        dropTabCopyOfAnotherUser(userId);
        projectService.dropUnreadableTabCopy();
        // Si es Guest, crear proyecto por defecto
        if (projectService.isGuessUser()) {
          // Read before the copy is written again
          const unsaved = isTabCopyUnsaved();
          let project = projectService.createProject("My project");
          if (project.productLines.length == 0) {
            projectService.createLPS(project, "My product line", "System", "Retail");
          }
          projectService.updateProject(project, null);
          // Cambiar estado a cargado
          projectService.setProjectLoaded(true);
          projectService.startGuestProject(unsaved);
        } else {
          // Si no es guest, mantener estado de no cargado (Por Defecto)
          projectService.setProjectLoaded(false);
          // The copy left in the tab is now known to be this user's
          setCopyChoice(await projectService.restoreTabCopy());
        }
      }catch(error){
        console.error("Error initializing project service", error);
      }
    }
    init();
  }, [projectService]);


  return (
    <Layout>
      <UnsavedWorkGuard projectService={projectService}/>
      <ProjectManagement projectService={projectService}/>
      {/* <NavBar projectService={projectService} /> */}
      <div className="w-100 h-100">
      <ModelRenderer projectService={projectService} />
      </div>
      {copyChoice && (
        <RestorePrompt choice={copyChoice} onDone={() => setCopyChoice(undefined)} />
      )}
    </Layout>
  );
};

export default DashBoard;