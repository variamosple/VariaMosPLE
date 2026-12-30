//@ts-nocheck
import axios from "axios";
import ProjectService from "./ProjectService";

jest.mock("axios");
jest.mock("yjs", () => ({}));
jest.mock("y-websocket", () => ({}));
jest.mock("../../core/notifications/notifications", () => ({
  notify: { success: jest.fn(), error: jest.fn() },
}));

const LANGUAGE = { id: 1, name: "Feature model", semantics: "rules" };
const feature = (name) => ({
  id: name, name, type: "ConcreteFeature", properties: [{ name: "Selected", value: "Undefined" }],
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// Five application models of one domain model, each with its own feature.
function setup() {
  const names = ["A", "B", "C", "D", "E"];
  const domain = { id: "domain", type: "Feature model", elements: names.map(feature) };
  const models = names.map((name) => ({
    id: `app-${name}`, name: `App ${name}`, sourceModelIds: ["domain"], elements: [feature(name)],
  }));
  const project = {
    id: "project",
    productLines: [{
      scope: { models: [] },
      domainEngineering: { models: [domain] },
      applicationEngineering: { models: [], applications: [{ models, adaptations: [] }] },
    }],
  };
  const service = new ProjectService();
  service._project = project;
  service._languages = [LANGUAGE];
  jest.spyOn(service, "raiseEventUpdateProject").mockImplementation(() => {});

  const requests = [];
  let open = 0;
  const seen = { max: 0 };
  axios.post.mockImplementation((_url, body) => new Promise((resolve) => {
    seen.max = Math.max(seen.max, ++open);
    const marked = JSON.parse(JSON.stringify(body.data.project))
      .productLines[0].domainEngineering.models[0].elements
      .filter((e) => e.properties[0].value === "Selected").map((e) => e.name);
    requests.push({
      marked,
      answer: (content) => { open--; resolve({ data: { data: { content } } }); },
    });
  }));
  return { service, project, domain, models, requests, seen };
}

describe("solveConsistencyForAll", () => {
  beforeEach(() => jest.spyOn(console, "log").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  test("asks for one application model at a time and gives each its own verdict", async () => {
    const { service, domain, models, requests, seen } = setup();
    const done = service.solveConsistencyForAll(domain);
    for (let i = 0; i < 5; i++) {
      await settle();
      expect(requests).toHaveLength(i + 1);
      requests[i].answer(i !== 2);
    }
    await done;
    expect(seen.max).toBe(1);
    expect(requests.map((r) => r.marked)).toEqual([["A"], ["B"], ["C"], ["D"], ["E"]]);
    expect(models.map((m) => m.inconsistent)).toEqual([false, false, true, false, false]);
    expect(models[2].consistencyError).toBe("App C is not consistent with the domain model.");
  });

  test("leaves the domain model alone and keeps what changes meanwhile", async () => {
    const { service, domain, requests } = setup();
    const done = service.solveConsistencyForAll(domain);
    await settle();
    expect(domain.elements.map((e) => e.properties[0].value)).toEqual(Array(5).fill("Undefined"));
    domain.elements.push(feature("Added"));
    for (let i = 0; i < 5; i++) {
      requests[i].answer(true);
      await settle();
    }
    await done;
    expect(domain.elements.map((e) => e.name)).toContain("Added");
  });

  test("stops when another project is opened", async () => {
    const { service, project, domain, requests } = setup();
    const done = service.solveConsistencyForAll(domain);
    await settle();
    const other = JSON.parse(JSON.stringify(project));
    other.productLines[0].domainEngineering.models[0].id = "another";
    service._project = other;
    requests[0].answer(true);
    await done;
    expect(requests).toHaveLength(1);
  });
});
