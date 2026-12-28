import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/extend-expect";
import ProjectService from "../../Application/Project/ProjectService";
import { ProjectInformation } from "../../Domain/ProductLineEngineering/Entities/ProjectInformation";
import { PROJECTS_CLIENT } from "../../Infraestructure/AxiosConfig";
import NavBar from "./navBar";

// The button "Save project", from the click to the request to the projects
// service. Only the network is simulated.

interface SentProject {
  url: string;
  body: any;
}

let sent: SentProject[];
let answer: () => Promise<any>;
let alertSpy: jest.SpyInstance;

beforeEach(() => {
  sent = [];
  answer = () => Promise.resolve({ data: { data: { id: "server_id" } } });
  jest.spyOn(PROJECTS_CLIENT, "post").mockImplementation((url, body) => {
    // As sent: the application changes the same object afterwards
    sent.push({ url, body: JSON.parse(JSON.stringify(body)) });
    return answer();
  });
  alertSpy = jest.spyOn(window, "alert").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
  sessionStorage.clear();
  localStorage.clear();
});

const openEditor = async (role: string) => {
  jest
    .spyOn(PROJECTS_CLIENT, "get")
    .mockResolvedValue({ data: { data: { user: { id: "user_a", roles: [role] } } } });
  const service = new ProjectService();
  await service.initUser();
  service.project.name = "Editors";
  service.createLPS(service.project, "Product line name", "System", "Retail");
  render(<NavBar projectService={service} />);
  return service;
};

const openedProject = (role: string | undefined, template = false) =>
  new ProjectInformation(
    "project_id", "user_a", "Editors", null, template, "", "", "", new Date(), false, role
  );

const clickSave = () => fireEvent.click(screen.getByTitle("Save project"));
const dialog = () => screen.queryByRole("dialog");

const saveInDialog = async (name: string) => {
  fireEvent.change(screen.getByPlaceholderText(/enter your project name/i), {
    target: { value: name },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
  });
};

describe("The Save button", () => {
  test.each(["owner", "editor"])("sends the open project once for its %s", async (role) => {
    const service = await openEditor("user");
    service.setProjectInformation(openedProject(role));

    await act(async () => { clickSave(); });

    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("/saveProject");
    expect(sent[0].body.id).toBe("project_id");
    expect(sent[0].body.project.name).toBe("Editors");
    expect(sent[0].body.project.productLines[0].name).toBe("Product line name");
    expect(dialog()).toBeNull();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  test("sends the changes made since the last save", async () => {
    const service = await openEditor("user");
    service.setProjectInformation(openedProject("owner"));
    await act(async () => { clickSave(); });

    service.createLPS(service.project, "Second product line", "System", "Retail");
    await act(async () => { clickSave(); });

    expect(sent.map(({ body }) => body.project.productLines.length)).toEqual([1, 2]);
  });

  test("asks for a name first when the project was never saved", async () => {
    const service = await openEditor("user");

    clickSave();
    expect(dialog()).toBeVisible();
    expect(sent).toHaveLength(0);

    await saveInDialog("My editors");

    expect(sent).toHaveLength(1);
    expect(sent[0].body.id).toBeNull();
    expect(sent[0].body.name).toBe("My editors");
    expect(service.getProjectInformation().id).toBe("server_id");
    await waitFor(() => expect(dialog()).toBeNull());
  });

  test("sends nothing without a name", async () => {
    await openEditor("user");
    clickSave();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(sent).toHaveLength(0);
    expect(dialog()).toBeVisible();
  });

  test("saves a new project again under the id it received", async () => {
    await openEditor("user");
    clickSave();
    await saveInDialog("My editors");
    await waitFor(() => expect(dialog()).toBeNull());

    await act(async () => { clickSave(); });

    expect(alertSpy).not.toHaveBeenCalled();
    expect(sent.map(({ body }) => body.id)).toEqual([null, "server_id"]);
  });

  test.each([
    ["a viewer", "viewer", false, /don't have permission/],
    ["a template", "viewer", true, /is a template/],
  ])("offers a copy, and sends nothing, for %s", async (_case, role, template, message) => {
    const service = await openEditor("user");
    service.setProjectInformation(openedProject(role, template));

    clickSave();

    expect(alertSpy).toHaveBeenCalledWith(expect.stringMatching(message));
    expect(dialog()).toBeVisible();
    expect(sent).toHaveLength(0);

    await saveInDialog("My copy");
    expect(sent).toHaveLength(1);
    expect(sent[0].body.id).toBeNull();
  });

  test("downloads the project of a guest and sends nothing", async () => {
    const service = await openEditor("Guest");
    const download = jest.spyOn(service, "exportProject").mockImplementation(() => undefined);

    clickSave();

    expect(download).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(0);
    expect(dialog()).toBeNull();
  });

  test("keeps the work and its id while the service does not answer, and sends again after", async () => {
    const service = await openEditor("user");
    service.setProjectInformation(openedProject("owner"));
    let giveUp: (error: unknown) => void;
    answer = () => new Promise((_resolve, reject) => { giveUp = reject; });
    await act(async () => { clickSave(); });

    expect(service.getProjectInformation().id).toBe("project_id");
    expect(service.project.productLines).toHaveLength(1);

    // One send at a time: this one waits for the first
    await act(async () => { clickSave(); });
    expect(sent).toHaveLength(1);

    answer = () => Promise.resolve({ data: { data: { id: "project_id" } } });
    await act(async () => { giveUp({ request: {} }); });
    expect(sent.map(({ body }) => body.id)).toEqual(["project_id", "project_id"]);
  });
});
