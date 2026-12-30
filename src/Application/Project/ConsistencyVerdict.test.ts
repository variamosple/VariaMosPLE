//@ts-nocheck
import { notify } from "../../core/notifications/notifications";
import axios from "axios";
import ProjectService from "./ProjectService";

jest.mock("axios");
jest.mock("yjs", () => ({}));
jest.mock("y-websocket", () => ({}));
jest.mock("../../core/notifications/notifications", () => ({
  notify: { success: jest.fn(), error: jest.fn() },
}));

const property = (name, value) => ({ id: `${name}-id`, name, value });
const feature = (name, type = "ConcreteFeature") => ({
  id: name, name, type, x: 0, y: 0,
  properties: [property("Accuracy", "high"), property("Selected", "Selected")],
});

// Two domain models; the application model comes from the second one.
function setup() {
  const domain = (id, names) => ({
    id, name: id, type: "Feature model", constraints: "", relationships: [],
    elements: [...names.map((name) => feature(name)), feature("Group", "AbstractFeature")],
  });
  const other = domain("other", ["A", "B"]);
  const source = domain("source", ["A", "B"]);
  const app = {
    id: "app", name: "App", type: "Application feature tree", sourceModelIds: ["source"],
    elements: [feature("A")], relationships: [], inconsistent: false, consistencyError: null,
  };
  const project = {
    id: "project",
    productLines: [{
      scope: { models: [] },
      domainEngineering: { models: [other, source] },
      applicationEngineering: { models: [], applications: [{ models: [app], adaptations: [] }] },
    }],
  };
  const service = new ProjectService();
  service._project = project;
  service._languages = [{ id: 1, name: "Feature model", semantics: "rules" }];
  service.treeIdItemSelected = "source";
  return { service, project, other, source, app };
}

const answer = (data) => axios.post.mockResolvedValue({ data: { data } });
const errors = () => notify.error.mock.calls.map(([text]) => text);
async function inconsistent(s) {
  answer({ content: false });
  await s.service.solveConsistency(s.app);
  expect(s.app.inconsistent).toBe(true);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});

describe("Check consistency of one application model", () => {
  test("sends the selection in a copy of its own domain model and writes nothing in the project", async () => {
    const { service, project, app } = setup();
    const before = JSON.stringify(project);
    answer({ content: true });

    service.checkConsistency(app);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const { data } = axios.post.mock.calls[0][1];
    const [other, source] = data.project.productLines[0].domainEngineering.models;
    const values = (model, name) => model.elements.map((e) => e.properties.find((p) => p.name === name).value);
    expect(data.modelSelectedId).toBe("source");
    expect(values(source, "Selected")).toEqual(["Selected", "Unselected", "Undefined"]);
    expect(values(source, "Accuracy")).toEqual(["high", "high", "high"]);
    expect(values(other, "Selected")).toEqual(["Selected", "Selected", "Selected"]);
    expect(JSON.stringify(project)).toBe(before);
  });

  test("keeps an element added during the check, and records no verdict for the old content", async () => {
    const { service, source, app } = setup();
    let reply;
    axios.post.mockReturnValue(new Promise((resolve) => { reply = resolve; }));
    const done = service.solveConsistency(app);
    source.elements.push(feature("Added"));
    reply({ data: { data: { content: false } } });
    await done;

    expect(source.elements.map((e) => e.name)).toContain("Added");
    expect(app.inconsistent).toBe(false);
    expect(errors()).toEqual(['"App" or its domain model changed during the check. Run it again.']);
  });

  test("says that the domain model is missing", async () => {
    const { service, app } = setup();
    app.sourceModelIds = [];
    await service.solveConsistency(app);
    expect(axios.post).not.toHaveBeenCalled();
    expect(errors()).toEqual(['The consistency of "App" could not be checked: its domain model was not found.']);
  });

  test.each([
    ["an error with an HTTP 200", () => answer({ error: "SWI Missing Variables" }), "SWI Missing Variables"],
    ["a refused request", () => axios.post.mockRejectedValue({ response: { status: 422, data: { data: { error: "too long" } } } }), "too long"],
    ["a network failure", () => axios.post.mockRejectedValue(new Error("Network Error")), "something went wrong ..."],
  ])("gives no verdict on %s", async (_name, fail, cause) => {
    const { service, app } = setup();
    fail();
    await service.solveConsistency(app);
    expect(app.inconsistent).toBe(false);
    expect(app.consistencyError).toBeNull();
    expect(errors()).toEqual([cause, 'The consistency of "App" could not be checked.']);
  });
});

describe("the recorded verdict", () => {
  test.each([
    ["a feature of the application", ({ app }) => app.elements.push(feature("B"))],
    ["a name in the domain model", ({ source }) => { source.elements[1].name = "C"; }],
    ["a property of the domain model", ({ source }) => { source.elements[0].properties[0].value = "low"; }],
    ["a relationship", ({ source }) => source.relationships.push({ id: "r", sourceId: "A", targetId: "B" })],
    ["the constraints", ({ source }) => { source.constraints = "(A)"; }],
  ])("is erased by a change of %s", async (_name, change) => {
    const s = setup();
    await inconsistent(s);
    const redraw = jest.fn();
    s.service.addStaleVerdictListener(redraw);
    change(s);
    s.service.saveProject();
    expect(s.app.inconsistent).toBe(false);
    expect(s.app.consistencyError).toBeNull();
    expect(redraw).toHaveBeenCalledTimes(1);
  });

  test("stays after a move, a selection, a change elsewhere or a failed check", async () => {
    const s = setup();
    await inconsistent(s);
    s.source.elements[0].x = 300;
    s.source.elements[0].properties[1].value = "Unselected";
    s.other.elements[0].name = "Z";
    s.service.saveProject();
    answer({ error: "no answer" });
    await s.service.solveConsistency(s.app);
    expect(s.app.inconsistent).toBe(true);
  });

  test("read from a saved project, is erased by the first change", () => {
    const s = setup();
    s.app.inconsistent = true;
    s.service.raiseEventUpdateProject(s.project, null);
    expect(s.app.inconsistent).toBe(true);
    s.source.elements.pop();
    s.service.raiseEventUpdatedElement(s.source, null);
    expect(s.app.inconsistent).toBe(false);
  });
});

describe("Core features", () => {
  const cores = (element) => element.properties.filter((p) => p.name === "Core").map((p) => p.value);

  test("keeps one Core property per element, whatever the number of runs", async () => {
    const { service, source } = setup();
    source.elements[0].id = "a-1";
    source.elements[0].properties.push(property("Core", false), property("Core", false));
    answer({ content: [["UUID_a_1", false], ["UUID_unknown", false]] });
    await service.drawCoreFeatureTree();
    expect(cores(source.elements[0])).toEqual([true]);
    answer({ content: [["UUID_a_1", true]] });
    await service.drawCoreFeatureTree();
    expect(cores(source.elements[0])).toEqual([false]);
  });

  test("says that they could not be computed when the solver fails", async () => {
    const { service, project } = setup();
    const before = JSON.stringify(project);
    answer({ error: "no answer" });
    await service.drawCoreFeatureTree();
    expect(errors()).toEqual(["no answer", "The core features could not be computed."]);
    expect(JSON.stringify(project)).toBe(before);
  });
});
