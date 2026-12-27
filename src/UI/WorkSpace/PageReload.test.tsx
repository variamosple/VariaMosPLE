import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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

// What the projects service answers besides the user; nothing by default
let server: (config: any) => Promise<any> = pending;
let alertSpy: jest.SpyInstance;

const answer = (config: any, data: unknown) =>
  Promise.resolve({ data, status: 200, statusText: "OK", headers: {}, config });
const refuse = (status: number) => () => Promise.reject({ response: { status } });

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

// "behindSignIn" puts the dashboard behind the sign-in wrapper of the router,
// which is where the session says that it has ended
const loadPage = async (user: User, getSessionInfo: () => Promise<any> = pending, behindSignIn = false) => {
  cleanup();
  jest.resetModules();

  const { PROJECTS_CLIENT } = require("../../Infraestructure/AxiosConfig");
  PROJECTS_CLIENT.defaults.adapter = (config: any) =>
    config.url === "/getUser" ? answer(config, { data: { user } }) : server(config);

  const { AuthWrapper, SessionProvider } = require("@variamosple/variamos-components");
  const { HashRouter } = require("react-router-dom");
  const { RouterProvider } = require("../../core/context/RouterContext/RouterContext");
  const ProjectService = require("../../Application/Project/ProjectService").default;
  const DashBoard = require("./DashBoard").default;

  // The page keeps its project service to itself: take it from the first listener
  const listeners = jest.spyOn(ProjectService.prototype, "addSelectedModelListener");
  await act(async () => {
    render(
      <SessionProvider loginUrl="/login" getSessionInfo={getSessionInfo} requestLogout={pending}>
        <HashRouter>
          <RouterProvider>
            {behindSignIn
              ? <AuthWrapper redirectPath="/login"><DashBoard /></AuthWrapper>
              : <DashBoard />}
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

beforeEach(() => {
  sessionStorage.clear();
  server = pending;
  alertSpy = jest.spyOn(window, "alert").mockImplementation(() => undefined);
});

afterEach(() => {
  sessionStorage.clear();
  alertSpy.mockRestore();
});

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

  test("the project leaves the memory of the page when another account opens it", async () => {
    await work(await loadPage(userA));

    const reloaded = await loadPage(userB);

    expect(JSON.stringify(reloaded.project)).not.toContain("My editors line");
  });

  test("the copy stays loaded for the account that wrote it", async () => {
    await work(await loadPage(userA));

    const reloaded = await loadPage(userA);

    expect(reloaded.project.productLines[0].name).toBe("My editors line");
    expect(sessionStorage.getItem("Project")).toContain("My editors line");
  });

  test("the user of an account finds the project again", async () => {
    await work(await loadPage(userA));

    await loadPage(userA);

    expect(screen.getByText("My editors line")).toBeVisible();
    expect(screen.queryByText("No project loaded")).toBeNull();
  });

  test.each([["not JSON", '{"name": "Edi'], ["not a project", '{"name": "Editors"}']])(
    "a copy that is %s is removed, and the page opens", async (_kind, content) => {
      sessionStorage.setItem("Project", content);
      sessionStorage.setItem("ProjectAuthor", "user_a");

      await loadPage(userA);

      expect(screen.getByTitle("Save project")).toBeVisible();
      expect(screen.getByText("No project loaded")).toBeVisible();
      expect(sessionStorage.getItem("Project")).toBeNull();
      expect(alertSpy).toHaveBeenCalledWith(expect.stringMatching(/could not be read/));
    });

  test("the copy is neither shown nor overwritten while the user is unknown", async () => {
    await work(await loadPage(userA));
    const copy = sessionStorage.getItem("Project");

    const service = await loadPage(undefined as unknown as User);
    await act(async () => { service.saveProject(); });

    expect(screen.queryByText("My editors line")).toBeNull();
    expect(sessionStorage.getItem("Project")).toBe(copy);
    expect(alertSpy).toHaveBeenCalledWith(expect.stringMatching(/Your copy is kept/));
  });
});

// A project opened from the server, its copy in the tab, then a reload
describe("After a reload of a project of the server", () => {
  let content: any;
  let requests: string[];
  let posted: any[];

  const serve = () => (config: any) => {
    requests.push(config.url);
    if (config.url === "/getProject") {
      return answer(config, { message: "Ok", data: { project: {
        id: config.params.project_id, owner_id: "user_a", name: "Editors", template: false,
        description: "", source: "", author: "", date: new Date(),
        role: "owner", is_collaborative: false, collaborators: [],
        project: JSON.parse(JSON.stringify(content)),
      } } });
    }
    if (config.url === "/saveProject") {
      const sent = JSON.parse(config.data);
      posted.push(sent);
      content = sent.project;
      return answer(config, { message: "Ok", data: { id: sent.id ?? "server_id" } });
    }
    return pending();
  };

  beforeEach(() => {
    requests = [];
    posted = [];
    const { Project } = require("../../Domain/ProductLineEngineering/Entities/Project");
    const { ProductLine } = require("../../Domain/ProductLineEngineering/Entities/ProductLine");
    content = new Project("project_id", "Editors");
    content.productLines.push(new ProductLine("line_id", "Saved line", "System", "Retail"));
    content = JSON.parse(JSON.stringify(content));
    server = serve();
  });

  const openPage = async () => {
    const service = await loadPage(userA);
    await act(async () => { service.openProjectInServer("project_id", false); });
    expect(screen.getByText("Saved line")).toBeVisible();
    return service;
  };

  const addLine = (service: ProjectServiceType, name: string) =>
    act(async () => {
      service.createLPS(service.project, name, "System", "Retail");
      service.saveProject();
      service.raiseEventUpdateProject(service.project, null as any);
    });

  const save = () => act(async () => { fireEvent.click(screen.getByTitle("Save project")); });
  const click = (name: string) =>
    act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
  const lines = (project: any) => project.productLines.map((line: any) => line.name);
  const prompt = () => screen.queryByText(/This tab has changes to "Editors"/);

  test("it is read again from the server, and keeps its id", async () => {
    await openPage();

    const service = await loadPage(userA);

    expect(screen.getByText("Saved line")).toBeVisible();
    expect(prompt()).toBeNull();
    await save();
    expect(posted.map((sent) => sent.id)).toEqual(["project_id"]);
    expect(service.getProjectInformation().role).toBe("owner");
  });

  test("changes that were saved are not offered again", async () => {
    await addLine(await openPage(), "Second line");
    await save();

    await loadPage(userA);

    expect(prompt()).toBeNull();
    expect(screen.getByText("Second line")).toBeVisible();
  });

  test("changes that were not saved can be restored, then saved over the project", async () => {
    await addLine(await openPage(), "Unsaved line");

    const service = await loadPage(userA);
    expect(prompt()).toHaveTextContent(/from \d\d:\d\d that were not saved/);
    await click("Restore my changes");

    expect(prompt()).toBeNull();
    expect(lines(service.project)).toEqual(["Saved line", "Unsaved line"]);
    await save();
    expect(posted[0].id).toBe("project_id");
    expect(lines(posted[0].project)).toEqual(["Saved line", "Unsaved line"]);
  });

  test("restored changes are offered again after another reload", async () => {
    await addLine(await openPage(), "Unsaved line");
    await loadPage(userA);
    await click("Restore my changes");

    await loadPage(userA);

    expect(prompt()).toBeVisible();
  });

  test("changes that were not saved can be dropped for the saved version", async () => {
    await addLine(await openPage(), "Unsaved line");

    const service = await loadPage(userA);
    await click("Open the saved version");

    expect(lines(service.project)).toEqual(["Saved line"]);
    expect(sessionStorage.getItem("Project")).not.toContain("Unsaved line");
    await loadPage(userA);
    expect(prompt()).toBeNull();
  });

  test.each([403, 404])(
    "after a %s, the copy is shown as a project the server does not know", async (status) => {
      await addLine(await openPage(), "Unsaved line");
      server = refuse(status);

      const service = await loadPage(userA);

      expect(screen.getByText("Unsaved line")).toBeVisible();
      expect(service.getProjectInformation()).toBeUndefined();
      await save();
      expect(screen.getByRole("dialog")).toBeVisible();
    });

  test("the copy waits while the server does not answer for the project", async () => {
    await addLine(await openPage(), "Unsaved line");
    const copy = sessionStorage.getItem("Project");
    server = refuse(500);

    const service = await loadPage(userA);
    await act(async () => { service.saveProject(); });

    expect(alertSpy).toHaveBeenCalledWith(expect.stringMatching(/Your copy is kept/));
    expect(sessionStorage.getItem("Project")).toBe(copy);
    server = serve();
    await loadPage(userA);
    expect(prompt()).toBeVisible();
  });

  test("a new project that was saved keeps the id it received", async () => {
    const page = await loadPage(userA);
    await work(page);
    await save();
    fireEvent.change(screen.getByPlaceholderText(/enter your project name/i), { target: { value: "Editors" } });
    await click("Save");
    requests = [];

    await loadPage(userA);

    expect(requests).toContain("/getProject");
    await save();
    expect(posted.map((sent) => sent.id)).toEqual([null, "server_id"]);
  });
});

// The session cookie changes under an open page: the account signs in from
// another tab, and the next session check of this one sees it
describe("When another account signs in from another tab", () => {
  let signedIn: User;
  let alertSpy: jest.SpyInstance;

  const getSessionInfo = () => Promise.resolve({ data: { user: signedIn } });
  const nextSessionCheck = async () => {
    await act(async () => { jest.advanceTimersByTime(60_000); });
  };
  const click = (element: HTMLElement) => act(async () => { fireEvent.click(element); });

  beforeEach(() => {
    jest.useFakeTimers();
    signedIn = userA;
    alertSpy = jest.spyOn(window, "alert").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  // The open project of a server, saved by the first account
  const openPage = async () => {
    const service = await loadPage(userA, getSessionInfo);
    const { PROJECTS_CLIENT } = require("../../Infraestructure/AxiosConfig");
    const post = jest.spyOn(PROJECTS_CLIENT, "post").mockImplementation(pending);
    const { ProjectInformation } = require("../../Domain/ProductLineEngineering/Entities/ProjectInformation");
    await work(service);
    service.setProjectInformation(new ProjectInformation(
      "project_id", "user_a", "Editors", null, false, "", "", "", new Date(), false, "owner"
    ));
    return { service, post };
  };

  test.each(["Save project", "Save project as ..."])("'%s' sends nothing, and says why", async (button) => {
    const { service, post } = await openPage();
    const productLineId = service.project.productLines[0].id;
    signedIn = userB;
    await nextSessionCheck();

    await click(screen.getByTitle(button));
    if (screen.queryByRole("dialog")) {
      fireEvent.change(screen.getByPlaceholderText(/enter your project name/i), { target: { value: "Copy" } });
      await click(screen.getByRole("button", { name: "Save" }));
    }

    expect(post).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith(expect.stringMatching(/another account is now signed in/));
    // A refused copy leaves the project as it was
    expect(service.project.productLines[0].id).toBe(productLineId);
  });

  test("a configuration is not sent either", async () => {
    const { service, post } = await openPage();
    signedIn = userB;
    await nextSessionCheck();

    const { ConfigurationInformation } = require("../../Domain/ProductLineEngineering/Entities/ConfigurationInformation");
    await act(async () => {
      service.saveConfigurationInServer(new ConfigurationInformation(null, "Configuration", null, null), null, null);
    });

    expect(post).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  test("saving works again when the first account is back", async () => {
    const { post } = await openPage();
    signedIn = userB;
    await nextSessionCheck();
    signedIn = userA;
    await nextSessionCheck();

    await click(screen.getByTitle("Save project"));

    expect(post).toHaveBeenCalledTimes(1);
    expect(alertSpy).not.toHaveBeenCalled();
  });
});

// The page tells the browser and the session about work that is not saved
describe("With work that is not saved", () => {
  let signedOut: boolean;
  let checks: number;
  const getSessionInfo = () => {
    checks++;
    return Promise.resolve(signedOut ? { errorCode: 401 } : { data: { user: userA } });
  };

  beforeEach(() => {
    signedOut = false;
    checks = 0;
    server = pending;
  });

  afterEach(() => {
    require("../../Application/Project/TabCopy").setTabCopyClosed(false);
    jest.restoreAllMocks();
  });

  const closingAsks = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const rename = (service: ProjectServiceType, name: string) =>
    act(async () => {
      (service.project.productLines[0] as any).name = name;
      service.noteChange();
    });
  const saved = (service: ProjectServiceType) =>
    act(async () => {
      await work(service);
      server = (config: any) => answer(config, { message: "Ok", data: { id: "project_id" } });
      const { ProjectInformation } = require("../../Domain/ProductLineEngineering/Entities/ProjectInformation");
      service.saveProjectInServer(new ProjectInformation(
        null, null, "Editors", null, false, "", "", "", new Date(), false), null, null);
    });

  test("the browser asks before the page is closed, and not once all is saved", async () => {
    const service = await loadPage(userA);
    await saved(service);
    expect(closingAsks()).toBe(false);

    await rename(service, "Changed");

    expect(closingAsks()).toBe(true);
    expect(sessionStorage.getItem("Project")).toContain("Changed");
  });

  test("leaving the page writes the copy", async () => {
    const service = await loadPage(userA);
    await work(service);

    (service.project.productLines[0] as any).name = "Last words";
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });

    expect(sessionStorage.getItem("Project")).toContain("Last words");
  });

  test("signing out leaves no copy, even when the page goes afterwards", async () => {
    const service = await loadPage(userA);
    await work(service);
    const { requestLogout } = require("../../DataProvider/Services/authService");
    const { ADMIN_CLIENT } = require("../../Infraestructure/AxiosConfig");
    jest.spyOn(ADMIN_CLIENT, "post").mockResolvedValue({});

    await act(async () => { await requestLogout(); });
    await rename(service, "After sign out");
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });

    expect(sessionStorage.getItem("Project")).toBeNull();
    expect(closingAsks()).toBe(false);
  });

  test("a refused sign out keeps the copy going", async () => {
    const service = await loadPage(userA);
    await work(service);
    const { requestLogout } = require("../../DataProvider/Services/authService");
    const { ADMIN_CLIENT } = require("../../Infraestructure/AxiosConfig");
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    jest.spyOn(ADMIN_CLIENT, "post").mockRejectedValue(new Error("unreachable"));

    await act(async () => { await requestLogout(); });
    await rename(service, "Still here");

    expect(sessionStorage.getItem("Project")).toContain("Still here");
  });

  test("a refused session is checked at once, and the editor stays", async () => {
    const service = await loadPage(userA, getSessionInfo, true);
    await saved(service);
    await rename(service, "Changed");
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    server = refuse(401);
    signedOut = true;
    const before = checks;

    await act(async () => { fireEvent.click(screen.getByTitle("Save project")); });

    expect(checks).toBeGreaterThan(before);
    expect(screen.getByText(/Your session has ended. Your input is still on this page/)).toBeVisible();
    expect(screen.getByRole("status", { name: "Save state" })).toHaveTextContent(
      "Save failed: your session has ended. Your changes are kept in this tab.");
    expect(screen.getByTitle("Save project")).toBeVisible();
  });

  test("a refusal while the session is open does not say it ended", async () => {
    const service = await loadPage(userA, getSessionInfo, true);
    await saved(service);
    await rename(service, "Changed");
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    server = refuse(401);

    await act(async () => { fireEvent.click(screen.getByTitle("Save project")); });

    expect(screen.getByRole("status", { name: "Save state" })).toHaveTextContent(
      "Save failed: the server did not accept your session, save again.");
    expect(screen.queryByText(/Your session has ended/)).toBeNull();
  });

  test("a guest is still warned after a reload", async () => {
    const page = await loadPage(guest);
    expect(closingAsks()).toBe(false);
    await work(page);
    await rename(page, "Guest line");

    await loadPage(guest);

    expect(screen.getByText("Changes not downloaded")).toBeVisible();
    expect(closingAsks()).toBe(true);
  });
});
