import { act, cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/extend-expect";
import type ProjectServiceType from "../../Application/Project/ProjectService";

// What the page shows after a reload of the tab. Every load starts the
// application again (new modules), as the browser does; only the storage of
// the tab stays. The network is simulated.

type User = { id: string; roles: string[] };

const userA: User = { id: "user_a", roles: ["user"] };
const userB: User = { id: "user_b", roles: ["user"] };
const guest: User = { id: "guest_1", roles: ["Guest"] };
const otherGuest: User = { id: "guest_2", roles: ["Guest"] };

const pending = () => new Promise<any>(() => undefined);

// The libraries keep no project: only the code of the application is loaded
// again, which is much faster
const libraries: Record<string, unknown> = {};
beforeAll(() => {
  [
    "react",
    "react/jsx-runtime",
    "react/jsx-dev-runtime",
    "react-dom",
    "react-bootstrap",
    "react-router-dom",
    "react-bootstrap/Button",
    "react-bootstrap/Form",
    "react-bootstrap/Modal",
    "react-icons/bs",
    "react-icons/fa",
    "react-icons/fa6",
    "react-icons/fc",
    "react-icons/im",
    "react-icons/io",
    "react-icons/lu",
    "react-icons/md",
    "react-icons/ri",
    "react-icons/ti",
    "react-bootstrap-icons",
    "alertifyjs",
    "prismjs",
    "reactstrap",
    "@monaco-editor/react",
    "@variamosple/variamos-components",
    "axios",
    "reactflow",
    "recharts",
    "yjs",
    "y-websocket",
  ].forEach((name) => {
    libraries[name] = jest.requireActual(name);
    jest.doMock(name, () => libraries[name]);
  });
  // mxgraph is a function that builds the whole library at each call
  const buildMxGraph = jest.requireActual("mxgraph");
  let mxGraph: unknown;
  jest.doMock("mxgraph", () => (options: unknown) => {
    mxGraph = mxGraph ?? buildMxGraph(options);
    return mxGraph;
  });
});

const loadPage = async (user: User) => {
  cleanup();
  jest.resetModules();

  const { PROJECTS_CLIENT } = require("../../Infraestructure/AxiosConfig");
  PROJECTS_CLIENT.defaults.adapter = (config: any) =>
    config.url === "/getUser"
      ? Promise.resolve({ data: { data: { user } }, status: 200, statusText: "OK", headers: {}, config })
      : pending();

  const { SessionProvider } = require("@variamosple/variamos-components");
  const { HashRouter } = require("react-router-dom");
  const { RouterProvider } = require("../../core/context/RouterContext/RouterContext");
  const ProjectService = require("../../Application/Project/ProjectService").default;
  const DashBoard = require("./DashBoard").default;

  // The page keeps its project service to itself: take it from the first listener
  const listeners = jest.spyOn(ProjectService.prototype, "addSelectedModelListener");
  await act(async () => {
    render(
      <SessionProvider loginUrl="/login" getSessionInfo={pending} requestLogout={pending}>
        <HashRouter>
          <RouterProvider>
            <DashBoard />
          </RouterProvider>
        </HashRouter>
      </SessionProvider>
    );
  });
  const service = listeners.mock.instances[0] as unknown as ProjectServiceType;
  listeners.mockRestore();
  return service;
};

// Creates the project that the tab keeps
const work = (service: ProjectServiceType) =>
  act(async () => {
    service.project.name = "Editors";
    service.project.productLines = [];
    service.createLPS(service.project, "My editors line", "System", "Retail");
    service.setProjectLoaded(true);
    service.saveProject();
    service.raiseEventUpdateProject(service.project, null as any);
  });

beforeEach(() => sessionStorage.clear());

afterEach(() => sessionStorage.clear());

describe("After a reload of the page", () => {
  test("a guest finds the project again", async () => {
    const page = await loadPage(guest);
    await work(page);
    expect(screen.getByText("My editors line")).toBeVisible();

    const reloaded = await loadPage(guest);

    expect(reloaded).not.toBe(page);
    expect(screen.getByText("My editors line")).toBeVisible();
  });

  test.each([["account", userA, userB], ["guest", guest, otherGuest]])(
    "another %s is not shown the project, and the tab forgets it", async (_kind, first, second) => {
      await work(await loadPage(first as User));
      expect(sessionStorage.getItem("Project")).toContain("My editors line");

      await loadPage(second as User);

      expect(screen.queryByText("My editors line")).toBeNull();
      expect(sessionStorage.getItem("Project") ?? "").not.toContain("My editors line");
    });

  // Not true yet: the application has to change first
  test.todo("the user of an account finds the project again (the copy is loaded, but the tree says 'No project loaded')");
  test.todo("a project of the server keeps its id (the copy does not hold it: Save would create another project)");
  test.todo("the project leaves the memory of the page when another account opens it (Save would send it)");
  test.todo("an unreadable copy does not stop the page (JSON.parse throws while the page loads)");
});
