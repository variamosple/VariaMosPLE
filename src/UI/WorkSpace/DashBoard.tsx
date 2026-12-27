import { useSession } from "@variamosple/variamos-components";
import { FC, useEffect } from "react";
import { Pane, ResizablePanes } from "resizable-panes-react";
import ProjectService from "../../Application/Project/ProjectService";
import { dropTabCopyOfAnotherUser } from "../../Application/Project/TabCopy";
import Layout from "../../core/components/Layout";
import useWindowDimensions from "../../core/hooks/useWindowDimensions ";
import DiagramEditor from "../DiagramEditor/DiagramEditor";
import ElementsPannel from "../DiagramEditor/ElementsPannel";
import ProjectManagement from "../ProjectManagement/ProjectManagement";
import TreeExplorer from "../TreeExplorer/TreeExplorer";
import "./DashBoard.css";
import ModelRenderer from "./ModelRenderer";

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
        // The copy of the tab belongs to the user who wrote it
        dropTabCopyOfAnotherUser(projectService.getSessionUserId());
        // Si es Guest, crear proyecto por defecto
        if (projectService.isGuessUser()) {
          let project = projectService.createProject("My project");
          if (project.productLines.length == 0) {
            projectService.createLPS(project, "My product line", "System", "Retail");
          }
          projectService.updateProject(project, null);
          // Cambiar estado a cargado
          projectService.setProjectLoaded(true);
        } else {
          // The copy left in the tab is now known to be this user's
          projectService.loadProject(projectService.project);
          // Si no es guest, mantener estado de no cargado (Por Defecto)
          projectService.setProjectLoaded(false);
        }
      }catch(error){
        console.error("Error initializing project service", error);
      }
    }
    init();
  }, [projectService]);


  return (
    <Layout>
      <ProjectManagement projectService={projectService}/>
      {/* <NavBar projectService={projectService} /> */}
      <div className="w-100 h-100">
      <ModelRenderer projectService={projectService} />
      </div>
    </Layout>
  );
};

export default DashBoard;