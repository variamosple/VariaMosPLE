import { ConfigurationInformation } from "../../Domain/ProductLineEngineering/Entities/ConfigurationInformation";
import { ProjectInformation } from "../../Domain/ProductLineEngineering/Entities/ProjectInformation";
import { ProjectHistory } from "../../Domain/ProductLineEngineering/Entities/ProjectHistory";
import { ProjectAnnotation } from "../../Domain/ProductLineEngineering/Entities/ProjectAnnotation";
import { PROJECTS_CLIENT } from "../../Infraestructure/AxiosConfig";

export type ChatRole = "system" | "user" | "assistant";
export type ChatMessage = { role: ChatRole; content: string };

export type AIChatRequest = {
  primaryModelId: string;
  fallbackModelIds?: string[];
  messages: ChatMessage[];
};

export type AIChatResult = {
  content: string;
  usedModelId: string;
};

export default class ProjectPersistenceService {
  getProjectsByUser(user: string, successCallback: any, errorCallback: any) {
    try {
      PROJECTS_CLIENT.get("/getProjects").then((res) => {
        const { owned_projects, shared_projects } = res.data;
        if (!owned_projects && !shared_projects) {
          throw new Error("Invalid server response: Missing owned_projects or shared_projects");
        }
        successCallback({
          owned_projects: owned_projects,
          shared_projects: shared_projects
        });
      });
    } catch (error) {
      console.log("Something wrong in getProjectsByUser Service: " + error);
      if (errorCallback) {
        errorCallback(error);
      }
    }
  }

  getTemplateProjectsByUser(
    user: string,
    successCallback: any,
    errorCallback: any
  ) {
    try {
      PROJECTS_CLIENT.get("/getTemplateProjects").then((res) => {
        let responseAPISuccess: ResponseAPISuccess = new ResponseAPISuccess();
        responseAPISuccess = Object.assign(responseAPISuccess, res.data);
        if (responseAPISuccess.message?.includes("Error")) {
          throw new Error(JSON.stringify(res.data));
        }
        let records: ProjectInformation[] = [];
        records = Object.assign(records, responseAPISuccess.data["projects"]);
        successCallback(records);
      });
    } catch (error) {
      console.log(
        "Something wrong in getTemplateProjectsByUser Service: " + error
      );
    }
  }

  saveProject(
    user: string,
    projectInformation: ProjectInformation,
    successCallback: any,
    errorCallback: any,
    expectedDate?: string | null
  ): void {
    const trimmedExpected =
      typeof expectedDate === "string" ? expectedDate.trim() : "";
    const payload =
      projectInformation.id && trimmedExpected.length > 0
        ? { ...projectInformation, expected_date: trimmedExpected }
        : projectInformation;
    PROJECTS_CLIENT.post("/saveProject", payload)
      .then((res) => {
        let responseAPISuccess: ResponseAPISuccess = new ResponseAPISuccess();
        responseAPISuccess = Object.assign(responseAPISuccess, res.data);
        if (responseAPISuccess.message?.includes("Error")) {
          throw new Error(JSON.stringify(res.data));
        }
        const data = responseAPISuccess.data as any;
        const serverDate =
          typeof data?.["date"] === "string" && data["date"].trim().length > 0
            ? data["date"].trim()
            : undefined;
        return { id: data?.["id"], date: serverDate };
      })
      // Two handlers, not a catch: an error of the caller is not a failed save
      .then(
        ({ id, date }) => {
          if (successCallback) {
            projectInformation.id = id;
            if (date !== undefined) {
              projectInformation.date = date;
            }
            successCallback(projectInformation, date);
          }
        },
        (error) => {
          console.error("Something wrong in saveProject Service: " + error?.message);
          if (errorCallback) {
            errorCallback(error);
          }
        }
      );
  }

  deleteProject(
    user: string,
    projectInformation: ProjectInformation,
    successCallback: any,
    errorCallback: any
  ): void {
    try {
      PROJECTS_CLIENT.delete("/deleteProject", {
        data: projectInformation,
      }).then((res) => {
        let responseAPISuccess: ResponseAPISuccess = new ResponseAPISuccess();
        responseAPISuccess = Object.assign(responseAPISuccess, res.data);
        if (responseAPISuccess.message?.includes("Error")) {
          throw new Error(JSON.stringify(res.data));
        }
        if (successCallback) {
          projectInformation.id = responseAPISuccess.data["id"];
          successCallback(projectInformation);
        }
      });
    } catch (error) {
      console.log("Something wrong in deleteProject Service: " + error);
    }
  }

  openProject(
    user: string,
    projectId: string,
    successCallback: any,
    errorCallback: any
  ): void {
    try {
      PROJECTS_CLIENT.get("/getProject", {
        params: { project_id: projectId },
      }).then((res) => {
        let responseAPISuccess: ResponseAPISuccess = new ResponseAPISuccess();
        responseAPISuccess = Object.assign(responseAPISuccess, res.data);
        if (responseAPISuccess.message?.includes("Error")) {
          throw new Error(JSON.stringify(res.data));
        }
        let record = responseAPISuccess.data["project"];
        successCallback(record);
      });
    } catch (error) {
      console.log("Something wrong in openProject Service: " + error);
    }
  }

  /** The project, for a caller that must know why it could not be read. */
  async fetchProject(projectId: string): Promise<ProjectInformation> {
    const res = await PROJECTS_CLIENT.get("/getProject", {
      params: { project_id: projectId },
    });
    if (res.data?.message?.includes("Error") || !res.data?.data?.project) {
      throw new Error(JSON.stringify(res.data));
    }
    return res.data.data.project;
  }

  addConfiguration(
    user: string,
    projectInformation: ProjectInformation,
    configurationInformation: ConfigurationInformation,
    successCallback: any,
    errorCallback: any
  ): void {
    try {
      PROJECTS_CLIENT.post("/addConfiguration", configurationInformation, {
        params: { project_id: projectInformation.id },
      })
        .then((res) => {
          let responseAPISuccess: ResponseAPISuccess = new ResponseAPISuccess();
          responseAPISuccess = Object.assign(responseAPISuccess, res.data);
          if (responseAPISuccess.message?.includes("Error")) {
            throw new Error(JSON.stringify(res.data));
          }
          if (successCallback) {
            successCallback(configurationInformation);
          }
        })
        .catch((error) => {
          console.error("Error:", error);
          if (errorCallback) {
            errorCallback(error);
          }
        });
    } catch (error) {
      console.log("Something wrong in addConfiguration Service: " + error);
    }
  }

  deleteConfiguration(
    user: string,
    projectInformation: ProjectInformation,
    configurationInformation: ConfigurationInformation,
    successCallback: any,
    errorCallback: any
  ): void {
    try {
      PROJECTS_CLIENT.delete("/deleteConfiguration", {
        params: {
          project_id: projectInformation.id,
          model_id: configurationInformation.id_feature_model,
          configuration_id: configurationInformation.id,
        },
      })
        .then((res) => {
          let responseAPISuccess: ResponseAPISuccess = new ResponseAPISuccess();
          responseAPISuccess = Object.assign(responseAPISuccess, res.data);
          if (responseAPISuccess.message?.includes("Error")) {
            throw new Error(JSON.stringify(res.data));
          }
          if (successCallback) {
            successCallback(responseAPISuccess.data);
          }
        })
        .catch((error) => {
          console.error("Error:", error);
          if (errorCallback) {
            errorCallback(error);
          }
        });
    } catch (error) {
      console.log("Something wrong in deleteConfiguration Service: " + error);
    }
  }

  applyConfiguration(
    user: string,
    projectInformation: ProjectInformation,
    configurationInformation: ConfigurationInformation,
    successCallback: any,
    errorCallback: any
  ): void {
    try {
      PROJECTS_CLIENT.post("/applyConfiguration", configurationInformation, {
        params: { project_id: projectInformation.id },
      })
        .then((res) => {
          let responseAPISuccess: ResponseAPISuccess = new ResponseAPISuccess();
          responseAPISuccess = Object.assign(responseAPISuccess, res.data);
          if (responseAPISuccess.message?.includes("Error")) {
            throw new Error(JSON.stringify(res.data));
          }
          if (successCallback) {
            successCallback(responseAPISuccess.data);
          }
        })
        .catch((error) => {
          console.error("Error:", error);
          if (errorCallback) {
            errorCallback(error);
          }
        });
    } catch (error) {
      console.log("Something wrong in applyConfiguration Service: " + error);
    }
  }

  getAllConfigurations(
    user: string,
    projectInformation: ProjectInformation,
    configurationInformation: ConfigurationInformation,
    successCallback: any,
    errorCallback: any
  ): void {
    try {
      let project_id = projectInformation.id;
      let model_id = configurationInformation.id_feature_model;

      PROJECTS_CLIENT.get("/getAllConfigurations", {
        params: { project_id, model_id },
      }).then((res) => {
        let responseAPISuccess: ResponseAPISuccess = new ResponseAPISuccess();
        responseAPISuccess = Object.assign(responseAPISuccess, res.data);
        if (responseAPISuccess.message?.includes("Error")) {
          throw new Error(JSON.stringify(res.data));
        }
        let records: ConfigurationInformation[] = [];
        records = Object.assign(records, responseAPISuccess.data);
        successCallback(records);
      });
    } catch (error) {
      console.log("Something wrong in getAllConfigurations Service: " + error);
    }
  }
  // ADDED SHARE FUNCTIONS
  async shareProject(projectId: string, toUserEmail: string, role: string): Promise<any> {
    if (!projectId || !toUserEmail || !role) {
      throw new Error("Invalid input parameters");
    }


    let project_id = projectId;
    let user_email = toUserEmail;
    let user_role = role;

    try {
      const res = await PROJECTS_CLIENT.post("/shareProject", {
        user_email,
        project_id,
        user_role,
      });

      const responseAPISuccess: ResponseAPISuccess = Object.assign(new ResponseAPISuccess(), res.data);
      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }
      return responseAPISuccess.data;
    } catch (error) {
      console.error("Error in shareProject Service:", error);
      throw error;
    }
  }

  changeProjectCollaborationState(
    projectId: string,
    successCallback: any,
    errorCallback: any
  ): void {
    try {
      PROJECTS_CLIENT.post("/changeProjectCollaborative", {
        project_id: projectId,
      }).then((res) => {
        let responseAPISuccess: ResponseAPISuccess = new ResponseAPISuccess();
        responseAPISuccess = Object.assign(responseAPISuccess, res.data);
        if (responseAPISuccess.message?.includes("Error")) {
          throw new Error(JSON.stringify(res.data));
        }
        if (successCallback) {
          successCallback(responseAPISuccess.data);
        }
      })
        .catch((error) => {
          console.error("Error:", error);
          if (errorCallback) {
            errorCallback(error);
          }
        });
    } catch (error) {
      console.error("Something wrong in changeProjectCollaborationState Service:", error);
      if (errorCallback) {
        errorCallback(error);
      }
    }
  }

  async getProjectCollaborators(projectId: string): Promise<any> {
    try {
      const res = await PROJECTS_CLIENT.get("/usersProject", {
        params: { project_id: projectId },
      });

      let responseAPISuccess: ResponseAPISuccess = new ResponseAPISuccess();
      responseAPISuccess = Object.assign(responseAPISuccess, res.data);
      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }
      return responseAPISuccess.data?.["users"];

    } catch (error) {
      console.error("Error in getProjectCollaborators Service:", error);
      throw error;
    }
  }

  async removeCollaborator(projectId: string, collaboratorId: string): Promise<any> {
    try {
      const res = await PROJECTS_CLIENT.delete("/removeCollaborator", {
        params: { project_id: projectId, collaborator_id: collaboratorId },
      });

      let responseAPISuccess: ResponseAPISuccess = Object.assign(new ResponseAPISuccess(), res.data);
      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }

      console.log("Response from removeCollaborator Service:", responseAPISuccess);
      return responseAPISuccess;
    } catch (error) {
      console.error("Something wrong in removeCollaborator Service:", error);
      throw error;
    }
  }

  async changeCollaboratorRole(projectId: string, collaboratorId: string, role: string): Promise<any> {
    try {

      const res = await PROJECTS_CLIENT.post("/changeUserRole", {
        project_id: projectId,
        collaborator_id: collaboratorId,
        role: role,
      });
      let responseAPISuccess: ResponseAPISuccess = Object.assign(new ResponseAPISuccess(), res.data);
      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }

      return responseAPISuccess;
    } catch (error) {
      console.log("Something wrong in changeCollaboratorRole Service: " + error);
      throw error;
    }
  }

  async initUser(): Promise<any> {
    try {
      const res = await PROJECTS_CLIENT.get("/getUser");
      const responseAPISuccess: ResponseAPISuccess = Object.assign(new ResponseAPISuccess(), res.data);

      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }

      return responseAPISuccess.data?.["user"];

    } catch (error) {
      console.error("Error in getActualUser Service:", error);
      throw error;
    }
  }


  async getUserRole(projectId: string): Promise<any> {
    try {
      const res = await PROJECTS_CLIENT.get("/getUserRole", {
        params: { project_id: projectId },
      });

      let responseAPISuccess: ResponseAPISuccess = new ResponseAPISuccess();
      responseAPISuccess = Object.assign(responseAPISuccess, res.data);
      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }
      return responseAPISuccess.data?.["role"];

    } catch (error) {
      console.error("Error in getUserRole Service:", error);
      throw error;

    }
  }

  async createHistoryEvent(historyEvent: ProjectHistory): Promise<any> {
    try {
      const res = await PROJECTS_CLIENT.post("/projectHistory", historyEvent);

      let responseAPISuccess: ResponseAPISuccess = new ResponseAPISuccess();
      responseAPISuccess = Object.assign(responseAPISuccess, res.data);

      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }

      return responseAPISuccess;
    } catch (error) {
      console.error("Error in createHistoryEvent Service:", error);
      throw error;
    }
  }

  async getProjectHistory(projectId: string): Promise<any> {
    try {
      const res = await PROJECTS_CLIENT.get("/projectHistory", {
        params: { project_id: projectId },
      });

      let responseAPISuccess: ResponseAPISuccess = new ResponseAPISuccess();
      responseAPISuccess = Object.assign(responseAPISuccess, res.data);

      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }

      return responseAPISuccess;
    } catch (error) {
      console.error("Error in getProjectHistory Service:", error);
      throw error;
    }
  }

  async createProjectAnnotation(annotation: ProjectAnnotation): Promise<any> {
    try {
      const res = await PROJECTS_CLIENT.post("/projectAnnotation", annotation);

      const responseAPISuccess: ResponseAPISuccess = Object.assign(
        new ResponseAPISuccess(),
        res.data
      );

      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }

      return responseAPISuccess;
    } catch (error) {
      console.error("Error in createProjectAnnotation Service:", error);
      throw error;
    }
  }

  async getProjectAnnotations(modelId: string): Promise<any> {
    try {
      const res = await PROJECTS_CLIENT.get("/projectAnnotation", {
        params: { model_id: modelId },
      });

      const responseAPISuccess: ResponseAPISuccess = Object.assign(
        new ResponseAPISuccess(),
        res.data
      );

      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }

      return responseAPISuccess;
    } catch (error) {
      console.error("Error in getProjectAnnotations Service:", error);
      throw error;
    }
  }

  async updateProjectAnnotation(annotationId: string, annotation: ProjectAnnotation): Promise<any> {
    try {
      const res = await PROJECTS_CLIENT.put("/projectAnnotation", annotation, {
        params: { annotation_id: annotationId },
      });

      const responseAPISuccess: ResponseAPISuccess = Object.assign(
        new ResponseAPISuccess(),
        res.data
      );

      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }

      return responseAPISuccess;
    } catch (error) {
      console.error("Error in updateProjectAnnotation Service:", error);
      throw error;
    }
  }

  async deleteProjectAnnotation(annotationId: string): Promise<any> {
    try {
      const res = await PROJECTS_CLIENT.delete("/projectAnnotation", {
        params: { annotation_id: annotationId },
      });

      const responseAPISuccess: ResponseAPISuccess = Object.assign(
        new ResponseAPISuccess(),
        res.data
      );

      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }

      return responseAPISuccess;
    } catch (error) {
      console.error("Error in deleteProjectAnnotation Service:", error);
      throw error;
    }
  }

  async resolveProjectAnnotation(annotationId: string): Promise<any> {
    try {
      const res = await PROJECTS_CLIENT.put("/projectAnnotation/resolve", null, {
        params: { annotation_id: annotationId },
      });

      const responseAPISuccess: ResponseAPISuccess = Object.assign(
        new ResponseAPISuccess(),
        res.data
      );

      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }

      return responseAPISuccess;
    } catch (error) {
      console.error("Error in resolveProjectAnnotation Service:", error);
      throw error;
    }
  }

  async unresolveProjectAnnotation(annotationId: string): Promise<any> {
    try {
      const res = await PROJECTS_CLIENT.put("/projectAnnotation/unresolve", null, {
        params: { annotation_id: annotationId },
      });

      const responseAPISuccess: ResponseAPISuccess = Object.assign(
        new ResponseAPISuccess(),
        res.data
      );

      if (responseAPISuccess.message?.includes("Error")) {
        throw new Error(JSON.stringify(res.data));
      }

      return responseAPISuccess;
    } catch (error) {
      console.error("Error in unresolveProjectAnnotation Service:", error);
      throw error;
    }
  }
}
export class ResponseAPISuccess {
  transactionId?: string;
  message?: string;
  data?: JSON;
  constructor(transactionId?: string, message?: string, data?: JSON) {
    this.transactionId = transactionId;
    this.message = message;
    this.data = data;
  }
}

export class ResponseAPIError {
  transactionId?: string;
  message?: string;
  errorCode?: string;
  data?: JSON;
  constructor(
    transactionId?: string,
    message?: string,
    errorCode?: string,
    data?: JSON
  ) {
    this.transactionId = transactionId;
    this.message = message;
    this.errorCode = errorCode;
    this.data = data;
  }
}

export class VariamosAIService {
  async chat(req: AIChatRequest): Promise<AIChatResult> {
    try {
      const res = await PROJECTS_CLIENT.post("/api/ai/chat", req, {
        timeout: 300000,
        // importante si hay cookies/sesión cross-origin
        withCredentials: true,
        headers: { "Content-Type": "application/json" }
      });

      const raw: any = res.data ?? {};

      const content =
        String(raw?.content ?? raw?.text ?? raw?.message ?? "").trim();

      const usedModelId =
        String(raw?.usedModelId ?? raw?.model ?? req.primaryModelId ?? "").trim();

      if (!content) {
        // Esto te dice “respondió pero no con el schema esperado”
        throw new Error(
          `AI backend returned no content. Keys=${Object.keys(raw).join(",")}`
        );
      }

      return { content, usedModelId };
    } catch (error: any) {
      const status = error?.response?.status;
      const data = error?.response?.data;
      const cfg = error?.config;

      console.error("[AI chat] request:", {
        baseURL: cfg?.baseURL,
        url: cfg?.url,
        method: cfg?.method,
        withCredentials: cfg?.withCredentials,
        timeout: cfg?.timeout
      });

      const detail = data?.detail ?? data;
      const msg =
        detail?.error?.message ??
        detail?.message ??
        detail?.error ??
        (typeof detail === "string" ? detail : null) ??
        error?.message ??
        "AI backend error";

      const wrapped = new Error(msg);
      (wrapped as any).status = status;
      (wrapped as any).detail = detail;

      console.error("[AI chat] response:", { status, data: detail });
      throw wrapped;
    }
  }
}




