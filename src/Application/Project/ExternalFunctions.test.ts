//@ts-nocheck
import axios from "axios";
import ProjectService from "./ProjectService";

jest.mock("axios");
jest.mock("yjs", () => ({}));
jest.mock("y-websocket", () => ({}));

const LANGUAGES = [{ id: 1, name: "KAOS" }, { id: 2, name: "Feature tree" }];
const label = (service) => service.externalFunctions.map((f) => f.label);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// Each request to the languages service waits for the answer given by the test.
function setup() {
  const answers = {};
  axios.create.mockReturnValue({
    get: (url) => new Promise((resolve, reject) => { answers[url] = { resolve, reject }; }),
  });
  const service = new ProjectService();
  service._languages = LANGUAGES;
  const answer = (id) => answers[`/languages/${id}/externalfunctions`];
  return { service, answer };
}

describe("loadExternalFunctions", () => {
  beforeEach(() => jest.spyOn(console, "log").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  test("offers the functions of the language of the selected model", async () => {
    const { service, answer } = setup();
    service.loadExternalFunctions("KAOS");
    answer(1).resolve({ data: { data: [{ label: "of KAOS" }] } });
    await settle();
    expect(label(service)).toEqual(["of KAOS"]);
  });

  test("tells the open menu that the functions arrived", async () => {
    const { service, answer } = setup();
    const seen = [];
    service.addUpdateSelectedListener(() => seen.push(label(service)));
    service.loadExternalFunctions("KAOS");
    expect(seen).toEqual([]);
    answer(1).resolve({ data: { data: [{ label: "of KAOS" }] } });
    await settle();
    expect(seen).toEqual([["of KAOS"]]);
  });

  test("offers none when the languages service refuses", async () => {
    const { service, answer } = setup();
    service.loadExternalFunctions("KAOS");
    answer(1).resolve({ data: { data: [{ label: "of KAOS" }] } });
    await settle();

    service.loadExternalFunctions("KAOS");
    answer(1).reject(new Error("Request failed with status code 404"));
    await settle();
    expect(service.externalFunctions).toEqual([]);
  });

  test("offers none for a model whose language is not loaded", async () => {
    const { service, answer } = setup();
    service.loadExternalFunctions("KAOS");
    answer(1).resolve({ data: { data: [{ label: "of KAOS" }] } });
    await settle();

    service.loadExternalFunctions("Unknown");
    expect(service.externalFunctions).toEqual([]);
  });

  test("ignores a late answer for the model selected before", async () => {
    const { service, answer } = setup();
    service.loadExternalFunctions("KAOS");
    service.loadExternalFunctions("Feature tree");
    answer(2).resolve({ data: { data: [{ label: "of the feature tree" }] } });
    await settle();
    answer(1).resolve({ data: { data: [{ label: "of KAOS" }] } });
    await settle();
    expect(label(service)).toEqual(["of the feature tree"]);
  });
});
