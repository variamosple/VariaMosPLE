import { Model } from "../../../Domain/ProductLineEngineering/Entities/Model";
import { ProductLine } from "../../../Domain/ProductLineEngineering/Entities/ProductLine";
import { Project } from "../../../Domain/ProductLineEngineering/Entities/Project";

type ModelContent = { elements?: any[]; relationships?: any[] } | undefined;

const SECTIONS = ["scope", "domainEngineering", "applicationEngineering"];

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/**
 * Merges the shared tree of a room into the project loaded from the server.
 * The loaded project is the base: the shared tree adds what it lacks and
 * renames product lines and models, and never removes anything. Models keep
 * their object, so every field and those of the applications and
 * adaptations, which the shared tree does not list, stay as loaded.
 */
export const mergeTreeState = (
  project: Project,
  treeState: any,
  getModelContent: (modelId: string) => ModelContent = () => undefined
): void => {
  (treeState?.productLines || []).forEach((shared: any) => {
    let productLine: any = project.productLines.find(
      (pl) => pl.id === shared.id
    );
    if (!productLine) {
      productLine = new ProductLine(
        shared.id,
        shared.name,
        shared.type,
        shared.domain
      );
      project.productLines.push(productLine);
    }
    productLine.name = shared.name ?? productLine.name;
    productLine.type = shared.type ?? productLine.type;
    productLine.domain = shared.domain ?? productLine.domain;

    mergeApplications(productLine, shared.applications || []);

    const localModels = new Map<string, Model>();
    SECTIONS.forEach((section) =>
      (productLine[section]?.models || []).forEach((model: Model) =>
        localModels.set(model.id, model)
      )
    );

    (shared.models || []).forEach((sharedModel: any) => {
      const localModel = localModels.get(sharedModel.id);
      if (localModel) {
        localModel.name = sharedModel.name ?? localModel.name;
        return;
      }
      const section = productLine[sharedModel.type];
      if (!SECTIONS.includes(sharedModel.type) || !section) {
        return;
      }
      const content = getModelContent(sharedModel.id);
      section.models = section.models || [];
      section.models.push(
        new Model(
          sharedModel.id,
          sharedModel.name,
          sharedModel.languageName,
          sharedModel.languageId,
          "",
          "",
          "",
          copy(content?.elements || []),
          copy(content?.relationships || [])
        )
      );
    });
  });
};

// Applications and adaptations are only added: a rename of theirs is not
// shared, so the name of the server is the right one.
const mergeApplications = (productLine: any, sharedApplications: any[]) => {
  const engineering = productLine.applicationEngineering;
  if (!engineering) {
    return;
  }
  engineering.applications = engineering.applications || [];
  sharedApplications.forEach((shared) => {
    let application = engineering.applications.find(
      (app: any) => app.id === shared.id
    );
    if (!application) {
      application = { id: shared.id, name: shared.name, models: [], adaptations: [] };
      engineering.applications.push(application);
    }
    application.adaptations = application.adaptations || [];
    (shared.adaptations || []).forEach((sharedAdaptation: any) => {
      if (
        !application.adaptations.some((a: any) => a.id === sharedAdaptation.id)
      ) {
        application.adaptations.push({
          id: sharedAdaptation.id,
          name: sharedAdaptation.name,
          models: [],
        });
      }
    });
  });
};
