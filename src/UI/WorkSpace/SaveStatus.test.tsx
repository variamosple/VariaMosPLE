import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/extend-expect";
import ProjectService from "../../Application/Project/ProjectService";
import { PROJECTS_CLIENT } from "../../Infraestructure/AxiosConfig";
import NavBar from "./navBar";

// How the editor sends the open project. Only the network is simulated.

interface Send {
  body: any;
  succeed: (id?: string) => Promise<void>;
  fail: (error: unknown) => Promise<void>;
}

let sends: Send[];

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

describe("Sending the project", () => {
  test("does not send it twice for two clicks", async () => {
    await openProject();

    await clickSave();
    await clickSave();
    await sends[0].succeed();

    expect(sends).toHaveLength(1);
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
    await sends[1].succeed();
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
    await clickSave();
    expect(sends[1].body.id).toBe("b");
    expect(sends[1].body.project.productLines[0].name).toBe("Line of b");
  });
});
