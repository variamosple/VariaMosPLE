import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/extend-expect";
import ProjectService from "../../Application/Project/ProjectService";
import { ProjectInformation } from "../../Domain/ProductLineEngineering/Entities/ProjectInformation";
import { PROJECTS_CLIENT } from "../../Infraestructure/AxiosConfig";
import MxGEditor from "../MxGEditor/MxGEditor";
import NavBar from "./navBar";

// What the editor says about the open project and the server, and how it
// sends it. Only the network is simulated.

interface Send {
  body: any;
  succeed: (id?: string) => Promise<void>;
  fail: (error: unknown) => Promise<void>;
}

let sends: Send[];
let confirmSpy: jest.SpyInstance;

// A project of the server, as getProject gives it
const stored = (id: string, line: string) => ({
  id, owner_id: "user_a", name: `Project ${id}`, template: false, description: "",
  source: "", author: "", date: new Date(), role: "owner", is_collaborative: false,
  collaborators: [],
  project: {
    id, name: `Project ${id}`, enable: false,
    productLines: [{ id: `${id}_line`, name: line, type: "System", domain: "Retail",
      scope: { models: [] }, domainEngineering: { models: [] },
      applicationEngineering: { models: [], applications: [] } }],
  },
});

let roles: string[];

beforeEach(() => {
  sends = [];
  roles = ["user"];
  jest.spyOn(PROJECTS_CLIENT, "post").mockImplementation((_url, body: any) =>
    new Promise((resolve, reject) => {
      sends.push({
        body: JSON.parse(JSON.stringify(body)),
        succeed: (id = body.id ?? "server_id") =>
          act(async () => { resolve({ data: { data: { id } } }); }),
        fail: (error) => act(async () => { reject(error); }),
      });
    }));
  jest.spyOn(PROJECTS_CLIENT, "get").mockImplementation((url, config: any) => {
    if (url === "/getUser") return Promise.resolve({ data: { data: { user: { id: "user_a", roles } } } });
    if (url === "/getProject") {
      const id = config.params.project_id;
      return Promise.resolve({ data: { data: { project: stored(id, `Line of ${id}`) } } });
    }
    if (url === "/getProjects") return Promise.resolve({ data: { owned_projects: [stored("other", "Other")], shared_projects: [] } });
    return Promise.resolve({ data: { data: { projects: [] } } });
  });
  jest.spyOn(window, "alert").mockImplementation(() => undefined);
  jest.spyOn(console, "log").mockImplementation(() => undefined);
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  confirmSpy = jest.spyOn(window, "confirm").mockReturnValue(false);
});

afterEach(() => {
  jest.restoreAllMocks();
  sessionStorage.clear();
  localStorage.clear();
});

const openEditor = async () => {
  const service = new ProjectService();
  await service.initUser();
  render(<NavBar projectService={service} />);
  return service;
};

const openProject = async (id = "a") => {
  const service = await openEditor();
  await act(async () => { service.openProjectInServer(id, false); });
  return service;
};

const newProject = async () => {
  const service = await openEditor();
  await act(async () => {
    const project = service.createNewProject("Editors", "First line", "System", "Retail");
    service.updateProject(project, null as any);
    service.saveProject();
  });
  return service;
};

const status = () => screen.getByRole("status", { name: "Save state" });
const clickSave = () => act(async () => { fireEvent.click(screen.getByTitle("Save project")); });
const change = (service: ProjectService, name = "Second line") =>
  act(async () => {
    service.createLPS(service.project, name, "System", "Retail");
    service.saveProject();
  });
const nameAndSave = (name: string) =>
  act(async () => {
    fireEvent.change(screen.getByPlaceholderText(/enter your project name/i), { target: { value: name } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
  });

describe("The state of the open project", () => {
  test("follows the changes, the save and the undo", async () => {
    const service = await openProject();
    expect(status()).toHaveTextContent("All changes saved");

    await change(service);
    expect(status()).toHaveTextContent("Unsaved changes");

    await clickSave();
    expect(status()).toHaveTextContent("Saving…");
    await sends[0].succeed();
    expect(status()).toHaveTextContent("All changes saved");

    await act(async () => { service.project.name = "Renamed"; service.refreshSaveState(); });
    expect(status()).toHaveTextContent("Unsaved changes");
    await act(async () => { service.project.name = "Project a"; service.refreshSaveState(); });
    expect(status()).toHaveTextContent("All changes saved");
  });

  test("sees a change that raised no event, and keeps it in the copy", async () => {
    const service = await openProject();

    await act(async () => {
      (service.project.productLines[0] as any).name = "Moved";
      service.refreshSaveState();
    });

    expect(status()).toHaveTextContent("Unsaved changes");
    expect(sessionStorage.getItem("Project")).toContain("Moved");
    expect(JSON.parse(sessionStorage.getItem("ProjectOrigin") as string).changedAt).not.toBeNull();
  });

  test("is told of a gesture on the canvas, outside a collaboration", () => {
    const noteChange = jest.fn();
    MxGEditor.prototype.syncModelChanges.call({
      props: { projectService: { noteChange, getProject: () => ({ id: "a" }) } },
      state: { isCollaborative: false },
    });
    expect(noteChange).toHaveBeenCalledTimes(1);
  });

  test("says that a project was never saved", async () => {
    await newProject();
    expect(status()).toHaveTextContent("Not saved yet");
  });

  test("of the open project, deleted from the server, is not saved any more", async () => {
    const service = await openProject();
    jest.spyOn(PROJECTS_CLIENT, "delete").mockResolvedValue({ data: { data: { id: "a" } } });

    await act(async () => {
      service.deleteProjectInServer(
        new ProjectInformation("a", null, null, null, false, null, null, null, null as any, false), null, null);
    });

    expect(status()).toHaveTextContent("Not saved yet");
  });

  test.each([
    ["an error", { response: { status: 500 } }, "the server returned an error (500)."],
    ["no answer", { request: {} }, "the server cannot be reached."],
    ["an ended session", { response: { status: 401 } }, "your session has ended."],
    ["a refusal", { response: { status: 403 } }, "you do not have permission to save this project."],
    ["a deleted project", { response: { status: 404 } }, "this project no longer exists on the server."],
  ])("says that a save failed on %s, until one succeeds", async (_case, error, reason) => {
    const service = await openProject();
    await change(service);

    await clickSave();
    await sends[0].fail(error);

    expect(status()).toHaveTextContent(`Save failed: ${reason} Your changes are kept in this tab.`);
    expect(service.getSaveState()?.holdsUnsaved).toBe(true);

    await clickSave();
    await sends[1].succeed();
    expect(status()).toHaveTextContent("All changes saved");
  });

  test("of a guest says what was not downloaded", async () => {
    roles = ["Guest"];
    const service = await openEditor();
    jest.spyOn((service as any).utils, "downloadFile").mockImplementation(() => undefined);
    await act(async () => {
      service.setProjectLoaded(true);
      service.startGuestProject(false);
    });
    expect(status()).toHaveTextContent("");

    await change(service);
    expect(status()).toHaveTextContent("Changes not downloaded");

    await clickSave();
    expect(status()).toHaveTextContent("");
    expect(sends).toHaveLength(0);
  });
});

describe("Sending the project", () => {
  test("does not send it twice for two clicks", async () => {
    await openProject();

    await clickSave();
    await clickSave();
    await sends[0].succeed();

    expect(sends).toHaveLength(1);
    expect(status()).toHaveTextContent("All changes saved");
  });

  test("sends the changes made during a send, after it", async () => {
    const service = await openProject();
    await clickSave();
    await change(service);
    await clickSave();
    expect(sends).toHaveLength(1);

    await sends[0].succeed();

    expect(sends).toHaveLength(2);
    expect(sends[1].body.project.productLines).toHaveLength(2);
    expect(status()).toHaveTextContent("Saving…");
    await sends[1].succeed();
    expect(status()).toHaveTextContent("All changes saved");
  });

  test("creates a new project once, however often Save is clicked", async () => {
    await newProject();
    await clickSave();
    await nameAndSave("Editors");

    await clickSave();
    expect(screen.queryByRole("dialog")).toBeNull();
    await sends[0].succeed("server_id");

    expect(sends).toHaveLength(1);
    await clickSave();
    expect(sends[1].body.id).toBe("server_id");
  });

  test("does not give a project the id of another one, answered after it was opened", async () => {
    const service = await openProject("a");
    await clickSave();
    await act(async () => { service.openProjectInServer("b", false); });

    await sends[0].succeed();

    expect(service.getProjectInformation().id).toBe("b");
    expect(status()).toHaveTextContent("All changes saved");
    await clickSave();
    expect(sends[1].body.id).toBe("b");
    expect(sends[1].body.project.productLines[0].name).toBe("Line of b");
  });
});

describe("Opening or creating another project", () => {
  const openOther = async () => {
    await act(async () => { fireEvent.click(screen.getByTitle("Open project")); });
    await act(async () => { fireEvent.click(screen.getByRole("link", { name: "Project other" })); });
  };

  test("asks first when the open one has unsaved changes", async () => {
    const service = await openProject("a");
    await change(service);

    await openOther();

    expect(confirmSpy).toHaveBeenCalledWith("This project has unsaved changes. Continue and lose them?");
    expect(service.getProjectInformation().id).toBe("a");
    expect(screen.getByRole("dialog")).toBeVisible();

    confirmSpy.mockReturnValue(true);
    await act(async () => { fireEvent.click(screen.getByRole("link", { name: "Project other" })); });
    expect(service.getProjectInformation().id).toBe("other");
  });

  test("asks nothing when everything is saved", async () => {
    const service = await openProject("a");

    await openOther();

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(service.getProjectInformation().id).toBe("other");
  });

  test("asks before a new project replaces unsaved changes", async () => {
    const service = await openProject("a");
    await change(service);
    await act(async () => { fireEvent.click(screen.getByTitle("New project")); });
    const [name, line] = screen.getAllByRole("textbox");
    fireEvent.change(name, { target: { value: "Fresh" } });
    fireEvent.change(line, { target: { value: "Fresh line" } });

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^(save|create)/i })); });

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(service.project.name).toBe("Project a");
    expect(sends).toHaveLength(0);
  });
});
