import ProjectService from "./ProjectService";

const file = (name: string) =>
  JSON.stringify({ id: "imported_id", name, productLines: [] });

describe("Importing a project file", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    sessionStorage.clear();
  });

  it("keeps nothing of the project open before", () => {
    const service = new ProjectService();
    (service.project as any).onlyInTheFirst = true;
    service.createLPS(service.project, "Former line", "System", "Retail");

    service.importProject(file("Imported"));

    expect(service.project.name).toBe("Imported");
    expect(service.project.productLines).toEqual([]);
    expect((service.project as any).onlyInTheFirst).toBeUndefined();
    expect(service.getProjectInformation().id).toBeNull();
  });

  it.each(["not JSON", '{"name": "Editors"}', "null"])(
    "refuses %s, and keeps the open project", (content) => {
      const alertSpy = jest.spyOn(window, "alert").mockImplementation(() => undefined);
      const service = new ProjectService();
      service.createLPS(service.project, "Open line", "System", "Retail");

      service.importProject(content);

      expect(service.project.productLines).toHaveLength(1);
      expect(alertSpy).toHaveBeenCalledWith(expect.stringMatching(/VariaMos project/));
    });
});
