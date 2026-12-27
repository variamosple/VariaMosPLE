import { Element } from "../../Domain/ProductLineEngineering/Entities/Element";
import { Model } from "../../Domain/ProductLineEngineering/Entities/Model";
import { Project } from "../../Domain/ProductLineEngineering/Entities/Project";
import { Property } from "../../Domain/ProductLineEngineering/Entities/Property";
import ProjectUseCases from "../../Domain/ProductLineEngineering/UseCases/ProjectUseCases";

const DECIDED_TYPES = ["ConcreteFeature", "RootFeature"];
// Written by the configuration and by "Core features": no verdict depends on them.
const RESULT_PROPERTIES = ["Selected", "Core"];
const LAYOUT_FIELDS = ["x", "y", "width", "height", "points"];

export function applicationModels(project: Project): Model[] {
  return (project?.productLines || []).flatMap((productLine) =>
    (productLine.applicationEngineering?.applications || []).flatMap((application) => application.models || [])
  );
}

export function sourceModelOf(project: Project, appModel: Model): Model | null {
  return ProjectUseCases.findModelById(project, appModel.sourceModelIds?.[0]) || null;
}

function writeSelection(element: Element, value: string) {
  const selected = element.properties.find((property) => property.name === "Selected");
  if (selected) {
    selected.value = value;
  } else if (value !== "Undefined") {
    element.properties.push(
      new Property("Selected", value, "String", null, null, null, false, true, null, null, null, null, null, null, null, null)
    );
  }
}

// The project to send to the solver: a copy, where the features of the domain
// model are selected or not as the application model says. The open project is
// never written, so what the user changes during the check is kept.
export function projectToCheck(project: Project, appModel: Model): Project | null {
  const copy: Project = JSON.parse(JSON.stringify(project));
  const domainModel = sourceModelOf(copy, appModel);
  if (!domainModel) {
    return null;
  }
  const names = new Set(appModel.elements.map((element) => element.name));
  for (const element of domainModel.elements) {
    const decided = DECIDED_TYPES.includes(element.type);
    writeSelection(element, !decided ? "Undefined" : names.has(element.name) ? "Selected" : "Unselected");
  }
  return copy;
}

function contentOf(model: Model | null) {
  return (
    model && {
      name: model.name,
      type: model.type,
      elements: model.elements,
      relationships: model.relationships,
      constraints: model.constraints,
      sourceModelIds: model.sourceModelIds,
    }
  );
}

// What a verdict depends on, as text: the content of the application model and
// of its domain model, without the layout and the results of other actions.
export function checkedContent(project: Project, appModel: Model): string {
  return JSON.stringify([contentOf(appModel), contentOf(sourceModelOf(project, appModel))], (key, value) => {
    if (LAYOUT_FIELDS.includes(key)) {
      return undefined;
    }
    if (key === "properties" && Array.isArray(value)) {
      return value.filter((property) => !RESULT_PROPERTIES.includes(property?.name));
    }
    return value;
  });
}
