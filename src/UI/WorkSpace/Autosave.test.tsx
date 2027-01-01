import { SessionProvider } from "@variamosple/variamos-components";
import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/extend-expect";
import ProjectService from "../../Application/Project/ProjectService";
import {
  AUTOSAVE_DEBOUNCE_MS,
  AUTOSAVE_MAX_WAIT_MS,
} from "../../Application/Project/SaveState";
import { resetNotificationsForTests } from "../../core/notifications/notifications";
import NotificationHost from "../../core/notifications/NotificationHost";
import * as collaborationService from "../../DataProvider/Services/collab/collaborationService";
import { PROJECTS_CLIENT } from "../../Infraestructure/AxiosConfig";
import NavBar from "./navBar";
import UnsavedWorkGuard from "./UnsavedWorkGuard";

// End-to-end workspace tests for optimistic concurrency (expected_date / 409)
// and automatic saving (30s debounce, 5min max-wait, background trigger, guards).

interface PendingSave {
  body: any;
  succeed: (overrides?: { id?: string; date?: string }) => Promise<void>;
  fail: (error: unknown) => Promise<void>;
}

const DATE_1 = "2027-01-01T10:00:00.123456Z";
const DATE_2 = "2027-01-01T10:01:00.654321Z";
const DATE_3 = "2027-01-01T10:02:00.999999Z";

let saves: PendingSave[];
let roles: string[];
let serverProjectDate: string | null;
let serverProjectRole: string;
let serverProjectCollaborative: boolean;
let serverProjectTemplate: boolean;
let serverLineName: string;
let sessionSignedOut: boolean;
let aloneInRoom: boolean;

const buildStoredProject = (id: string) => ({
  id,
  owner_id: "user_a",
  name: `Project ${id}`,
  template: serverProjectTemplate,
  description: "",
  source: "",
  author: "",
  date: serverProjectDate,
  role: serverProjectRole,
  is_collaborative: serverProjectCollaborative,
  collaborators: [],
  project: {
    id,
    name: `Project ${id}`,
    enable: false,
    productLines: [
      {
        id: `${id}_line`,
        name: serverLineName,
        type: "System",
        domain: "Retail",
        scope: { models: [] },
        domainEngineering: { models: [] },
        applicationEngineering: { models: [], applications: [] },
      },
    ],
  },
});

const conflictError = (currentDate = DATE_2) => ({
  response: {
    status: 409,
    data: {
      detail: {
        code: "PROJECT_CONFLICT",
        message: "The project was modified on the server since you last loaded or saved it.",
        current_date: currentDate,
      },
    },
  },
});

beforeEach(() => {
  jest.useFakeTimers();
  saves = [];
  roles = ["user"];
  serverProjectDate = DATE_1;
  serverProjectRole = "owner";
  serverProjectCollaborative = false;
  serverProjectTemplate = false;
  serverLineName = "Initial line";
  sessionSignedOut = false;
  aloneInRoom = true;
  resetNotificationsForTests();

  jest.spyOn(PROJECTS_CLIENT, "post").mockImplementation((_url, body: any) =>
    new Promise((resolve, reject) => {
      saves.push({
        body: JSON.parse(JSON.stringify(body)),
        succeed: (overrides = {}) =>
          act(async () => {
            resolve({
              data: {
                data: {
                  id: overrides.id ?? body.id ?? "server_id",
                  date: overrides.date ?? DATE_2,
                },
              },
            });
          }),
        fail: (error) =>
          act(async () => {
            reject(error);
          }),
      });
    })
  );

  jest.spyOn(PROJECTS_CLIENT, "get").mockImplementation((url, config: any) => {
    if (url === "/getUser") {
      return Promise.resolve({ data: { data: { user: { id: "user_a", roles } } } });
    }
    if (url === "/getProject") {
      return Promise.resolve({
        data: { data: { project: buildStoredProject(config.params.project_id) } },
      });
    }
    return Promise.resolve({ data: { data: { projects: [] } } });
  });

  jest
    .spyOn(collaborationService, "handleCollaborativeProject")
    .mockResolvedValue(undefined);
  jest
    .spyOn(collaborationService, "isAloneInSyncedProject")
    .mockImplementation(() => aloneInRoom);
  jest.spyOn(window, "alert").mockImplementation(() => undefined);
  jest.spyOn(console, "log").mockImplementation(() => undefined);
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  resetNotificationsForTests();
  sessionStorage.clear();
  localStorage.clear();
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: "visible",
  });
});

const getSessionInfo = (): Promise<any> =>
  Promise.resolve(
    sessionSignedOut
      ? { errorCode: 401 }
      : { data: { user: { id: "user_a", roles } } }
  );

const mountWorkspace = async (options?: { openServerId?: string; template?: boolean }) => {
  const service = new ProjectService();
  await service.initUser();
  render(
    <SessionProvider
      loginUrl="/login"
      getSessionInfo={getSessionInfo}
      requestLogout={() => Promise.resolve({} as any)}
    >
      <UnsavedWorkGuard projectService={service} />
      <NavBar projectService={service} />
      <NotificationHost />
    </SessionProvider>
  );
  // Let initial session check settle
  await act(async () => {
    await Promise.resolve();
  });
  if (options?.openServerId) {
    await act(async () => {
      service.openProjectInServer(options.openServerId!, Boolean(options.template));
    });
  }
  return service;
};

const status = () => screen.getByRole("status", { name: "Save state" });
const clickSave = () => act(async () => { fireEvent.click(screen.getByTitle("Save project")); });
const editProject = (service: ProjectService, lineName: string) =>
  act(async () => {
    service.createLPS(service.project, lineName, "System", "Retail");
    service.saveProject();
    jest.advanceTimersByTime(0);
    await Promise.resolve();
  });
const advance = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
    await Promise.resolve();
  });

describe("Optimistic concurrency (expected_date)", () => {
  test("tracks canonical UTC date across getProject -> saveProject -> saveProject", async () => {
    const service = await mountWorkspace({ openServerId: "proj_1" });
    await editProject(service, "Edit 1");

    await clickSave();
    expect(saves).toHaveLength(1);
    expect(saves[0].body.expected_date).toBe(DATE_1);
    await saves[0].succeed({ id: "proj_1", date: DATE_2 });

    await editProject(service, "Edit 2");
    await clickSave();
    expect(saves).toHaveLength(2);
    expect(saves[1].body.expected_date).toBe(DATE_2);
    await saves[1].succeed({ id: "proj_1", date: DATE_3 });

    expect(status()).toHaveTextContent("All changes saved");
  });

  test("omits expected_date on initial creation and uses returned date afterwards", async () => {
    const service = await mountWorkspace();
    await act(async () => {
      const project = service.createNewProject("Fresh", "Line 1", "System", "Retail");
      service.updateProject(project, null as any);
      service.saveProject();
    });

    await clickSave();
    fireEvent.change(screen.getByPlaceholderText(/enter your project name/i), {
      target: { value: "Fresh" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });

    expect(saves).toHaveLength(1);
    expect(saves[0].body.id).toBeNull();
    expect(saves[0].body.expected_date).toBeUndefined();
    await saves[0].succeed({ id: "created_1", date: DATE_1 });

    await editProject(service, "Line 2");
    await clickSave();
    expect(saves).toHaveLength(2);
    expect(saves[1].body.id).toBe("created_1");
    expect(saves[1].body.expected_date).toBe(DATE_1);
  });

  test("omits expected_date for a legacy project with null date until first save returns one", async () => {
    serverProjectDate = null;
    const service = await mountWorkspace({ openServerId: "legacy_1" });
    await editProject(service, "Updated legacy");

    await clickSave();
    expect(saves[0].body.expected_date).toBeUndefined();
    await saves[0].succeed({ id: "legacy_1", date: DATE_2 });

    await editProject(service, "Second update");
    await clickSave();
    expect(saves[1].body.expected_date).toBe(DATE_2);
  });
});

describe("Automatic saving triggers", () => {
  test("triggers 30s after the last change, shows Auto-saved without toast spam", async () => {
    const service = await mountWorkspace({ openServerId: "proj_1" });
    await editProject(service, "First edit");
    expect(status()).toHaveTextContent("Unsaved changes");

    await advance(AUTOSAVE_DEBOUNCE_MS - 1000);
    expect(saves).toHaveLength(0);

    await advance(1000);
    expect(saves).toHaveLength(1);
    expect(saves[0].body.expected_date).toBe(DATE_1);
    expect(status()).toHaveTextContent("Saving…");

    await saves[0].succeed({ id: "proj_1", date: DATE_2 });
    expect(status()).toHaveTextContent("Auto-saved");
    expect(screen.queryByTestId("ple-toast")).toBeNull();

    // Subsequent autosave uses the updated canonical date
    await editProject(service, "Second edit");
    await advance(AUTOSAVE_DEBOUNCE_MS);
    expect(saves).toHaveLength(2);
    expect(saves[1].body.expected_date).toBe(DATE_2);
  });

  test("resets the 30s debounce on new edits and flushes at the 5-minute max-wait cap", async () => {
    const service = await mountWorkspace({ openServerId: "proj_1" });

    // Continuous editing every 20 seconds: debounce never reaches 30s,
    // so the 5-minute (300s) max-wait timer must trigger the save.
    for (let elapsed = 0; elapsed < AUTOSAVE_MAX_WAIT_MS; elapsed += 20_000) {
      await editProject(service, `Step ${elapsed}`);
      if (elapsed + 20_000 < AUTOSAVE_MAX_WAIT_MS) {
        await advance(20_000);
        expect(saves).toHaveLength(0);
      }
    }

    await advance(20_000);
    expect(saves).toHaveLength(1);
    expect(saves[0].body.expected_date).toBe(DATE_1);
    await saves[0].succeed({ id: "proj_1", date: DATE_2 });
    expect(status()).toHaveTextContent("Auto-saved");
  });

  test("saves immediately when the tab goes hidden and avoids duplicate sends on pagehide", async () => {
    const service = await mountWorkspace({ openServerId: "proj_1" });
    await editProject(service, "Before tab switch");

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("pagehide"));
    });

    expect(saves).toHaveLength(1);
    expect(saves[0].body.expected_date).toBe(DATE_1);
    await saves[0].succeed({ id: "proj_1", date: DATE_2 });
    expect(status()).toHaveTextContent("Auto-saved");
  });

  test("cancels scheduled autosave if changes are undone back to server state", async () => {
    const service = await mountWorkspace({ openServerId: "proj_1" });
    await act(async () => {
      service.project.name = "Temporary";
      service.refreshSaveState();
    });
    await advance(15_000);

    await act(async () => {
      service.project.name = "Project proj_1";
      service.refreshSaveState();
    });
    await advance(AUTOSAVE_DEBOUNCE_MS);
    expect(saves).toHaveLength(0);
    expect(status()).toHaveTextContent("All changes saved");
  });
});

describe("Autosave guards", () => {
  test("never autosaves for a guest user", async () => {
    roles = ["Guest"];
    const service = await mountWorkspace();
    await act(async () => {
      service.setProjectLoaded(true);
      service.startGuestProject(false);
    });
    await editProject(service, "Guest work");

    await advance(AUTOSAVE_MAX_WAIT_MS);
    expect(saves).toHaveLength(0);
  });

  test("never autosaves for a viewer role, but does for an editor role", async () => {
    serverProjectRole = "viewer";
    const viewerService = await mountWorkspace({ openServerId: "proj_v" });
    await editProject(viewerService, "Viewer edit");
    await advance(AUTOSAVE_MAX_WAIT_MS);
    expect(saves).toHaveLength(0);

    serverProjectRole = "editor";
    const editorService = await mountWorkspace({ openServerId: "proj_e" });
    await editProject(editorService, "Editor edit");
    await advance(AUTOSAVE_DEBOUNCE_MS);
    expect(saves).toHaveLength(1);
  });

  test("never autosaves an unmodified project or an unsaved new project", async () => {
    await mountWorkspace({ openServerId: "proj_clean" });
    await advance(AUTOSAVE_MAX_WAIT_MS);
    expect(saves).toHaveLength(0);

    const newService = await mountWorkspace();
    await act(async () => {
      const project = newService.createNewProject("New", "Line", "System", "Retail");
      newService.updateProject(project, null as any);
      newService.saveProject();
    });
    await editProject(newService, "More work");
    await advance(AUTOSAVE_MAX_WAIT_MS);
    expect(saves).toHaveLength(0);
  });

  test("never autosaves while a save is already in flight", async () => {
    const service = await mountWorkspace({ openServerId: "proj_1" });
    await editProject(service, "Edit 1");
    await clickSave();
    expect(saves).toHaveLength(1);

    await editProject(service, "Edit 2 while saving");
    await advance(AUTOSAVE_MAX_WAIT_MS);
    // Still only the single in-flight save
    expect(saves).toHaveLength(1);

    await saves[0].succeed({ id: "proj_1", date: DATE_2 });
    // Now that the first save finished and Edit 2 is still dirty, autosave arms
    await advance(AUTOSAVE_DEBOUNCE_MS);
    expect(saves).toHaveLength(2);
    expect(saves[1].body.expected_date).toBe(DATE_2);
  });

  test("pauses autosave in collaborative projects when other users are connected and resumes when alone", async () => {
    serverProjectCollaborative = true;
    aloneInRoom = false;

    const service = await mountWorkspace({ openServerId: "collab_1" });
    await editProject(service, "Collab edit");
    await advance(AUTOSAVE_MAX_WAIT_MS);
    expect(saves).toHaveLength(0);

    // Background trigger is also blocked while collaborators are present
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(saves).toHaveLength(0);

    // Other participants leave: next periodic check arms autosave
    aloneInRoom = true;
    await advance(2_000);
    await advance(AUTOSAVE_DEBOUNCE_MS);
    expect(saves).toHaveLength(1);
  });

  test("stops autosave after a 401 session expiration until the session recovers", async () => {
    const service = await mountWorkspace({ openServerId: "proj_1" });
    await editProject(service, "Before expiry");
    await advance(AUTOSAVE_DEBOUNCE_MS);
    expect(saves).toHaveLength(1);

    sessionSignedOut = true;
    await saves[0].fail({ response: { status: 401 } });
    expect(status()).toHaveTextContent("Save failed: your session has ended.");

    // Further edits, timers, or hiding the tab must not send while expired
    await editProject(service, "During expiry");
    await advance(AUTOSAVE_MAX_WAIT_MS);
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(saves).toHaveLength(1);

    // Session is restored in another tab
    sessionSignedOut = false;
    await act(async () => {
      service.setSessionUnavailable(false);
    });
    await advance(AUTOSAVE_DEBOUNCE_MS);
    expect(saves).toHaveLength(2);
  });

  test("shows transient server failures cleanly without looping, and retries when back online", async () => {
    const service = await mountWorkspace({ openServerId: "proj_1" });
    await editProject(service, "Offline work");
    await advance(AUTOSAVE_DEBOUNCE_MS);
    expect(saves).toHaveLength(1);

    await saves[0].fail({ request: {} });
    expect(status()).toHaveTextContent(
      "Save failed: the server cannot be reached. Your changes are kept in this tab."
    );
    expect(service.project.productLines).toHaveLength(2);

    // Does not loop endlessly on unchanged content
    await advance(AUTOSAVE_MAX_WAIT_MS);
    expect(saves).toHaveLength(1);

    // Connectivity returns -> re-arms and saves
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await advance(AUTOSAVE_DEBOUNCE_MS);
    expect(saves).toHaveLength(2);
    await saves[1].succeed({ id: "proj_1", date: DATE_2 });
    expect(status()).toHaveTextContent("Auto-saved");
  });
});

describe("409 PROJECT_CONFLICT handling", () => {
  test("preserves local work, stops autosave, cancels queued saves, and supports Download JSON", async () => {
    const service = await mountWorkspace({ openServerId: "proj_1" });
    const exportSpy = jest.spyOn(service, "exportProject").mockImplementation(() => undefined);
    await editProject(service, "Local work");

    await advance(AUTOSAVE_DEBOUNCE_MS);
    expect(saves).toHaveLength(1);

    // Queue another edit/save while the first is in flight
    await editProject(service, "Queued edit");
    await clickSave();

    await saves[0].fail(conflictError(DATE_2));

    // Queued save was purged; no second 409 sent
    expect(saves).toHaveLength(1);
    // Local project and tab copy preserved intact
    expect(service.project.productLines.map((pl) => pl.name)).toEqual([
      "Initial line",
      "Local work",
      "Queued edit",
    ]);
    expect(sessionStorage.getItem("Project")).toContain("Queued edit");

    // Clear danger status + inline conflict alert + persistent error toast
    expect(status()).toHaveTextContent(
      "Save failed: this project was modified elsewhere. Reload or save a copy to keep your changes."
    );
    expect(screen.getByTestId("save-conflict-alert")).toBeVisible();
    expect(screen.getByTestId("ple-toast")).toHaveTextContent(/modified elsewhere/i);

    // Autosave stays stopped even after edits, timers, or backgrounding
    await editProject(service, "After conflict");
    await advance(AUTOSAVE_MAX_WAIT_MS);
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(saves).toHaveLength(1);

    // Download JSON action works without losing state
    fireEvent.click(screen.getByRole("button", { name: "Download JSON" }));
    expect(exportSpy).toHaveBeenCalledTimes(1);
  });

  test("resolves a 409 conflict by reloading the latest server version after confirmation", async () => {
    const service = await mountWorkspace({ openServerId: "proj_1" });
    await editProject(service, "Conflicting edit");
    await advance(AUTOSAVE_DEBOUNCE_MS);
    await saves[0].fail(conflictError(DATE_2));

    // Update what server returns on reload
    serverLineName = "Fresh server line";
    serverProjectDate = DATE_2;

    // Cancel confirmation first -> keeps local changes and conflict state
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reload server version" }));
    });
    expect(screen.getByTestId("ple-confirm-dialog")).toBeVisible();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    });
    expect(service.project.productLines.map((pl) => pl.name)).toContain("Conflicting edit");
    expect(screen.getByTestId("save-conflict-alert")).toBeVisible();

    // Confirm reload -> loads server version, clears conflict, updates expected_date
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reload server version" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    });

    expect(service.project.productLines.map((pl) => pl.name)).toEqual(["Fresh server line"]);
    expect(screen.queryByTestId("save-conflict-alert")).toBeNull();
    expect(screen.queryByTestId("ple-toast")).toBeNull();
    expect(status()).toHaveTextContent("All changes saved");

    // Next edit autosaves cleanly with the reloaded canonical date
    await editProject(service, "Post-reload edit");
    await advance(AUTOSAVE_DEBOUNCE_MS);
    expect(saves).toHaveLength(2);
    expect(saves[1].body.expected_date).toBe(DATE_2);
  });

  test("resolves a 409 conflict by saving a new copy without expected_date", async () => {
    const service = await mountWorkspace({ openServerId: "proj_1" });
    await editProject(service, "Work to preserve");
    await advance(AUTOSAVE_DEBOUNCE_MS);
    await saves[0].fail(conflictError(DATE_2));

    fireEvent.click(screen.getByRole("button", { name: "Save as copy" }));
    fireEvent.change(screen.getByPlaceholderText(/enter your project name/i), {
      target: { value: "Project 1 copy" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });

    expect(saves).toHaveLength(2);
    expect(saves[1].body.id).toBeNull();
    expect(saves[1].body.expected_date).toBeUndefined();
    expect(saves[1].body.project.productLines.map((pl: any) => pl.name)).toEqual([
      "Initial line",
      "Work to preserve",
    ]);

    await saves[1].succeed({ id: "copy_1", date: DATE_3 });
    expect(service.getProjectInformation().id).toBe("copy_1");
    expect(screen.queryByTestId("save-conflict-alert")).toBeNull();
    expect(screen.queryByTestId("ple-toast")).toBeNull();
    expect(status()).toHaveTextContent("All changes saved");
  });
});
