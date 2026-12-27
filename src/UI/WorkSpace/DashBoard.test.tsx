import {act, render, screen} from "@testing-library/react";
import '@testing-library/jest-dom/extend-expect';
import {ResponseModel, SessionInfoResponse, SessionProvider} from "@variamosple/variamos-components";
import {HashRouter} from "react-router-dom";
import ProjectService from "../../Application/Project/ProjectService";
import {Model} from "../../Domain/ProductLineEngineering/Entities/Model";
import {RouterProvider} from "../../core/context/RouterContext/RouterContext";
import DashBoard from "./DashBoard";

const pending = () => new Promise<ResponseModel<SessionInfoResponse>>(() => undefined);

const renderDashBoard = () => render(
  <SessionProvider
    loginUrl="/login"
    getSessionInfo={pending}
    requestLogout={() => new Promise<ResponseModel<void>>(() => undefined)}
  >
    <HashRouter>
      <RouterProvider>
        <DashBoard />
      </RouterProvider>
    </HashRouter>
  </SessionProvider>
);

// The page keeps its project service to itself: take it from the first listener
const renderWithSelectedModel = () => {
  const addListener = jest.spyOn(ProjectService.prototype, "addSelectedModelListener");
  renderDashBoard();
  const projectService = addListener.mock.instances[0] as unknown as ProjectService;
  act(() => projectService.raiseEventSelectedModel(new Model("model_id", "Model name", "Language", "1")));
};

afterEach(()=>{
  jest.restoreAllMocks();
});

describe('On initial render, the dashboard should contains the required elements', ()=>{
  test('The tree panel should be visible, without a project', ()=>{
    renderDashBoard();
    expect(document.querySelector('#TreePannel')).toBeVisible();
    expect(screen.getByText("No project loaded")).toBeVisible();
  });

  test('The ProjectManagement panel should be visible', ()=>{
    renderDashBoard();
    expect(screen.getByRole('heading', {name: /project management/i})).toBeVisible()
  });

  test('The NavBar should be visible', ()=>{
    renderDashBoard();
    expect(screen.getByTitle("Save project")).toBeVisible()
  });
})

describe('The editor should appear with the selected model', ()=>{
  test('The DiagramEditor should be visible', ()=>{
    renderWithSelectedModel();
    expect(document.querySelector('#EditorPannel')).toBeVisible()
  });

  test('The ElementsPannel should be visible', ()=>{
    renderWithSelectedModel();
    expect(screen.getByTitle('Elements')).toBeVisible()
  });
})
