import { SessionUser } from "@variamosple/variamos-components";
import { notify } from "../../core/notifications/notifications";
import { Buffer } from "buffer";
import { Utils } from "../../Addons/Library/Utils/Utils";
import { Config, TRANSLATOR_QUERY_URL } from "../../Config";
import {
  getProjectProvider,
  handleCollaborativeProject,
  isAloneInSyncedProject,
  observeModelState,
  updateModelState
} from "../../DataProvider/Services/collab/collaborationService";
import { Adaptation } from "../../Domain/ProductLineEngineering/Entities/Adaptation";
import { Application } from "../../Domain/ProductLineEngineering/Entities/Application";
import { ConfigurationInformation } from "../../Domain/ProductLineEngineering/Entities/ConfigurationInformation";
import { Element } from "../../Domain/ProductLineEngineering/Entities/Element";
import { ExternalFuntion } from "../../Domain/ProductLineEngineering/Entities/ExternalFuntion";
import { Language } from "../../Domain/ProductLineEngineering/Entities/Language";
import { Model } from "../../Domain/ProductLineEngineering/Entities/Model";
import { Point } from "../../Domain/ProductLineEngineering/Entities/Point";
import { ProductLine } from "../../Domain/ProductLineEngineering/Entities/ProductLine";
import { Project } from "../../Domain/ProductLineEngineering/Entities/Project";
import { ProjectAnnotation } from "../../Domain/ProductLineEngineering/Entities/ProjectAnnotation";
import { ProjectHistory } from "../../Domain/ProductLineEngineering/Entities/ProjectHistory";
import { ProjectInformation } from "../../Domain/ProductLineEngineering/Entities/ProjectInformation";
import { Property } from "../../Domain/ProductLineEngineering/Entities/Property";
import { Query } from "../../Domain/ProductLineEngineering/Entities/Query";
import { Relationship } from "../../Domain/ProductLineEngineering/Entities/Relationship";
import LanguageUseCases from "../../Domain/ProductLineEngineering/UseCases/LanguageUseCases";
import ProjectPersistenceUseCases from "../../Domain/ProductLineEngineering/UseCases/ProjectPersistenceUseCases";
import { AutosaveScheduler } from "./AutosaveScheduler";
import { applicationModels, checkedContent, projectToCheck, sourceModelOf } from "./ConsistencyCheck";
import {
  AUTO_SAVED,
  CONFIRM_REPLACE,
  CONFLICT_REASON,
  extractConflict,
  failureMessage,
  failureReason,
  NEVER_SAVED,
  normalizeServerDate,
  NOT_DOWNLOADED,
  SAVED,
  SaveState,
  SAVING,
  UNSAVED,
} from "./SaveState";
import {
  clearTabCopy,
  isTabCopyClosed,
  isTabCopyUnsaved,
  onTabCopyClosing,
  readTabCopy,
  readTabCopyOrigin,
  TAB_COPY_KEY,
  TabCopyChoice,
  writeTabCopyAuthor,
  writeTabCopyOrigin,
  writeTabCopyUnsaved,
} from "./TabCopy";
import { RoleEnum } from "../../Domain/ProductLineEngineering/Enums/roleEnum";
import {
  ModelLookupResult,
  default as ProjectManager,
  default as ProjectUseCases,
} from "../../Domain/ProductLineEngineering/UseCases/ProjectUseCases";
import { runQuery, runQueryFromModel } from "../../Domain/ProductLineEngineering/UseCases/QueryUseCases";
import RestrictionsUseCases from "../../Domain/ProductLineEngineering/UseCases/RestrictionsUseCases";
import { CreatedElementEventArg } from "./Events/CreatedElementEventArg";
import { LanguagesDetailEventArg } from "./Events/LanguagesDetailEventArg";
import { NewAdaptationEventArg } from "./Events/NewAdaptationEventArg";
import { NewApplicationEventArg } from "./Events/NewApplicationEventArg";
import { NewModelEventArg } from "./Events/NewModelEventArg";
import { NewProductLineEventArg } from "./Events/NewProductLineEventArg";
import { ProjectEventArg } from "./Events/ProjectEventArg";
import { SelectedElementEventArg } from "./Events/SelectedElementEventArg";
import { SelectedModelEventArg } from "./Events/SelectedModelEventArg";
import { UpdatedElementEventArg } from "./Events/UpdatedElementEventArg";

const COPY_UNREADABLE = "The copy of your project in this tab could not be read. Open your project again.";
const COPY_KEPT = "The project could not be opened. Your copy is kept in this tab: reload the page to try again.";
const NOT_A_PROJECT = "This file could not be read as a VariaMos project.";

interface SaveRequest {
  projectInformation: ProjectInformation;
  project: Project;
  generation: number;
  successCallbacks: any[];
  errorCallbacks: any[];
  isAutosave?: boolean;
}


export default class ProjectService {
  private graph: any;
  private projectManager: ProjectManager = new ProjectManager();
  private languageUseCases: LanguageUseCases = new LanguageUseCases();
  private projectPersistenceUseCases: ProjectPersistenceUseCases = new ProjectPersistenceUseCases();
  private restrictionsUseCases: RestrictionsUseCases =
    new RestrictionsUseCases();

  private utils: Utils = new Utils();

  //Since we have no access to the current language,
  //We will need a parameter query when we need it
  // more and more it's clear we need redux or something like it
  // to manage the state of the application
  private _currentLanguage: Language = null;
  private _currentModel: Model = null;

  private _environment: string = Config.NODE_ENV;
  private _languages: any = this.getLanguagesByUser();
  private _externalFunctions: ExternalFuntion[] = [];
  private _externalFunctionsRequest = 0;
  // Created empty: the copy of the tab is read by the page, once it knows who
  // is signed in
  private _project: Project = this.projectManager.createProject("");
  private _projectInformation: ProjectInformation;
  private _isProjectLoaded: boolean = false;
  private _isAccountChanged: boolean = false;
  // What the server holds of the open project, at the last open or save
  private _serverState?: { projectId: string; content: string; serverDate: string | null };
  // Set while the copy of the tab waits to be brought back: nothing may
  // overwrite it until another project is opened
  private _isTabCopyHeld: boolean = false;
  // Counts the projects opened in this page: an answer of the server for one
  // of them must not change another one
  private _generation: number = 0;
  // Content of a project the server does not know, as the user received it
  private _baseline?: string;
  private _sending?: { generation: number; isNew: boolean };
  private _waitingSaves: SaveRequest[] = [];
  private _saveFailure?: { generation: number; reason: string };
  private _saveConflict?: { generation: number; projectId: string; currentDate: string | null };
  private _conflictToastId?: number;
  private _lastSaveWasAuto: boolean = false;
  private _isSessionUnavailable: boolean = false;
  private _autosaveEnabled: boolean = false;
  private _autosaveSuspendedByAuth: boolean = false;
  private _autosaveSuspendedByErrorGeneration?: number;
  private _failedAutosaveContent?: { generation: number; content: string };
  private _autosave: AutosaveScheduler = new AutosaveScheduler(() => this.triggerAutosave());
  private _saveStateListeners = new Set<(state: SaveState | null) => void>();
  private _lastSaveState: string = "null";
  private _isChangeNoted: boolean = false;
  private _isDiscarding: boolean = false;
  private treeItemSelected: string = "";
  private treeIdItemSelected: string = "";
  private productLineSelected: number = 0;
  private applicationSelected: number = 0;
  private adaptationSelected: number = 0;

  private newProductLineListeners: any = [];
  private newApplicationListeners: any = [];
  private newAdaptationListeners: any = [];
  private scopeModelListeners: any = [];
  private newDomainEngineeringModelListeners: any = [];
  private newApplicationEngineeringModelListeners: any = [];
  private newApplicationModelListeners: any = [];
  private newAdaptationModelListeners: any = [];
  private selectedModelListeners: any = [];
  private loadLanguagesListeners: any = [];
  private updateProjectListeners: any = [];
  private updateSelectedListeners: any = [];
  private selectedElementListeners: any = [];
  private updatedElementListeners: any = [];
  private staleVerdictListeners: (() => void)[] = [];
  // For each application model shown as inconsistent, what was checked. Kept in
  // memory: a new field in the project would look like a change of the model.
  private checkedContents: Map<string, string> = new Map();
  private createdElementListeners: any = [];
  private requestSaveConfigurationListener: any = [];
  private requestOpenConfigurationListener: any = [];
  private requestOpenCatalogListener: any = [];
  private user?: SessionUser;

  constructor(user?: SessionUser) {
    this.user = user;
  }

  public get currentModel(): Model {
    return this._currentModel;
  }

  public get currentLanguage(): Language {
    return this._currentLanguage;
  }

  public get externalFunctions(): ExternalFuntion[] {
    return this._externalFunctions;
  }

  public get environment(): string {
    return this._environment;
  }

  public isProjectLoaded(): boolean {
    return this._isProjectLoaded;
  }

  public setProjectLoaded(value: boolean): void {
    this._isProjectLoaded = value;
    if (value) {
      this._isTabCopyHeld = false;
    }
  }

  /**
   * Set while another account is signed in on this browser: the project in
   * memory belongs to the account shown, and a request would carry the cookie
   * of the other one.
   */
  public setAccountChanged(value: boolean): void {
    const changed = this._isAccountChanged !== value;
    this._isAccountChanged = value;
    if (value) {
      this._autosave.clear();
    } else if (changed) {
      this.refreshSaveState();
    }
  }

  /**
   * Set while the session is closed or read-only according to the session
   * provider. Pauses automatic saves until the session is open again.
   */
  public setSessionUnavailable(value: boolean): void {
    const wasUnavailable = this._isSessionUnavailable;
    this._isSessionUnavailable = value;
    if (value) {
      this._autosave.clear();
      return;
    }
    if (wasUnavailable) {
      this._autosaveSuspendedByAuth = false;
      if (this._saveFailure?.generation === this._generation) {
        this._saveFailure = undefined;
      }
      this._failedAutosaveContent = undefined;
      this.refreshSaveState();
    }
  }

  /** Enables or disables automatic saving timers for the active workspace. */
  public setAutosaveEnabled(enabled: boolean): void {
    this._autosaveEnabled = enabled;
    if (!enabled) {
      this._autosave.clear();
    } else {
      this.refreshSaveState();
    }
  }

  private dismissConflictToast(): void {
    if (this._conflictToastId !== undefined) {
      notify.dismiss(this._conflictToastId);
      this._conflictToastId = undefined;
    }
  }

  private resetAutosaveForNewProject(): void {
    this._autosave.clear();
    this._saveConflict = undefined;
    this.dismissConflictToast();
    this._saveFailure = undefined;
    this._lastSaveWasAuto = false;
    this._autosaveSuspendedByErrorGeneration = undefined;
    this._failedAutosaveContent = undefined;
  }

  /** Says why, and returns true, when nothing may be saved on the server. */
  public refusesServerSave(): boolean {
    if (this._isAccountChanged) {
      alert("Not saved: another account is now signed in on this browser. Sign in again with your account in another tab to save, or reload the page to continue with the new account.");
    }
    return this._isAccountChanged;
  }

  public getProject(): Project {
    return this._project;
  }

  public getProjectInformation(): ProjectInformation {
    return this._projectInformation;
  }

  public setProjectInformation(projectInformation: ProjectInformation) {
    this._projectInformation = projectInformation;
  }

  public getProductLineSelected(): ProductLine {
    let i = this.productLineSelected;
    return this.project.productLines[i];
  }

  callExternalFuntion(
    externalFunction: ExternalFuntion,
    query: any,
    selectedElementsIds: string[],
    selectedRelationshipsIds: string[]
  ) {
    let me = this;

    // Standard Request Start
    externalFunction.request = {};

    //pack the semantics
    const semantics = me._languages.filter(
      (lang) => lang.id === externalFunction.language_id
    )[0].semantics;

    const data = {
      modelSelectedId: me.treeIdItemSelected,
      project: me._project,
      rules: semantics,
      selectedElementsIds: selectedElementsIds,
      selectedRelationshipsIds: selectedRelationshipsIds,
    };

    externalFunction.request = {
      transactionId: me.generateId(),
      data: !query ? data : { ...data, query },
    };
    // Standard Request End

    let callback = function (response: any) {
      //Decode content.
      //alert(JSON.stringify(response));
      if (externalFunction.resulting_action === "download") {
        let buffer = Buffer.from(response.data.content, "base64");
        response.data.content = buffer;
      } else if (response.data.name?.indexOf("json") > -1)
        response.data.content = JSON.parse(response.data.content);

      const resulting_action: any = {
        download: function () {
          me.utils.downloadBinaryFile(
            response.data.name,
            response.data.content
          );
        },
        showonscreen: function () {
          // alert(JSON.stringify(response.data.content));
          if ("error" in response.data) {
            notify.error(response.data.error);
          } else {
            if (String(response.data.content).includes("(model")) {
              alert(`${String(response.data.content)}`);
            } else {
              notify.success(String(response.data.content));
            }
            // document.getElementById(me.treeIdItemSelected).click();
          }
        },
        updateproject: function () {
          if ("error" in response.data) {
            notify.error(response.data.error);
          } else {
            me.updateProject(response.data.content, me.treeIdItemSelected);
            // document.getElementById(me.treeIdItemSelected).click();
          }
        },
      };
      //Set the resulting action to be conditional on the query itself
      //since we will have a single mechanism for making these queries
      // TODO: FIXME: This is a dirty hack...
      if (!query) {
        resulting_action[externalFunction.resulting_action]();
      } else {
        if (response.data.content?.productLines) {
          resulting_action["updateproject"]();
        } else {
          resulting_action["showonscreen"]();
        }
      }
    };
    notify.success("request sent ...");
    me.languageUseCases.callExternalFuntion(callback, externalFunction);
  }

  loadExternalFunctions(languageName: string) {
    let me = this;
    let language = this._languages.filter(
      (language) => language.name == languageName
    );
    // Emptied first: the functions of the model selected before must not stay
    // when the languages service refuses these ones or does not answer. Only
    // the answer for the last selected model counts.
    this._externalFunctions = [];
    const request = ++this._externalFunctionsRequest;
    let callback = function (data: any) {
      if (request === me._externalFunctionsRequest) {
        me._externalFunctions = data;
        // The menu of the tree is often open before the answer: it draws the
        // functions when they arrive.
        me.raiseEventUpdateSelected(me.treeItemSelected);
      }
    };
    if (language) {
      if (language.length > 0) {
        this.languageUseCases.getExternalFunctions(callback, language[0].id);
        // HACK: FIXME: This is a dirty hack...
        // We will se the current language to be the first one
        // so that we can get it instead of passing through a million different
        // functions
        this._currentLanguage = language[0];
      }
    }
  }

  getIdCurrentProductLine() {
    for (let idProductLine = 0; idProductLine < this.project.productLines.length; idProductLine++) {
      const productLine = this.project.productLines[idProductLine];
      if (productLine.scope == this.getScope()) {
        return idProductLine;
      }
    }
    return 0;
  }
  getSelectedScope() {
    const selectedId = this.treeIdItemSelected;
    console.log("Selected ID:", selectedId);

    if (!selectedId) {
      console.warn("No selected ID found");
      return null;
    }

    for (const productLine of this.project.productLines) {
      const scopeModels = productLine?.scope?.models || [];
      console.log("Checking scope models:", scopeModels);

      const foundModel = scopeModels.find((model) => model.id === selectedId);

      if (foundModel) {
        console.log("Found model:", foundModel);
        return foundModel; // Devuelve el modelo encontrado
      }
    }

    console.warn("No scope model matches the selected ID");
    return null;
  }
  getScope() {
    const selectedId = this.treeIdItemSelected;
    for (const productLine of this.project.productLines) {
      const scopeModels = productLine?.scope?.models || [];
      const scope = productLine?.scope;
      if (scope) {
        return scope;
      }
    }
    return null;
  }

  getStructureAndRelationships() {
    const selectedScope = this.getSelectedScope();
    if (!selectedScope) {
      console.warn("No scope selected. Cannot fetch structure.");
      return { elements: [], relationships: [] };
    }

    const structure = selectedScope?.elements || [];
    const relationships = selectedScope?.relationships || [];
    return { elements: structure, relationships };
  }

  getFinalMaterials(structure, configurations) {
    console.log("Structure:", structure);
    console.log("Configurations:", configurations);

    if (!structure || !structure.elements || !structure.relationships) {
      console.error("Structure is invalid or incomplete");
      return { elements: [], relationships: [] };
    }

    // Asocia configuraciones con elementos
    const enrichedElements = structure.elements.map((element) => {
      // Buscar todas las configuraciones relacionadas con este elemento
      const matchingFeatures = configurations.filter(
        (feature) => feature.id === element.id
      );

      // Combinar las propiedades de las configuraciones relacionadas
      const combinedProperties = matchingFeatures.flatMap(
        (feature) => feature.properties || []
      );

      return {
        ...element,
        properties: combinedProperties,
      };
    });

    console.log("Final enriched elements:", enrichedElements);

    return { elements: enrichedElements, relationships: structure.relationships };
  }

  modelScopeSelected(idPl: number, idScopeModel: number) {
    let modelSelected =
      this._project.productLines[idPl].scope?.models[idScopeModel];
    this.treeItemSelected = "model";
    this.treeIdItemSelected = modelSelected.id;
    this.loadExternalFunctions(modelSelected.type);
    this.raiseEventSelectedModel(modelSelected);
    this.raiseEventUpdateSelected(this.treeItemSelected);
  }
  //Search Model functions_ START***********
  modelDomainSelected(idPl: number, idDomainModel: number) {
    let modelSelected =
      this._project.productLines[idPl].domainEngineering?.models[idDomainModel];

    this.treeItemSelected = "model";
    this.treeIdItemSelected = modelSelected.id;

    this.loadExternalFunctions(modelSelected.type);

    this.raiseEventSelectedModel(modelSelected);
    this.raiseEventUpdateSelected(this.treeItemSelected);
  }

  modelApplicationEngSelected(idPl: number, idApplicationEngModel: number) {
    let modelSelected =
      this._project.productLines[idPl].applicationEngineering?.models[
      idApplicationEngModel
      ];
    this.treeItemSelected = "model";
    this.treeIdItemSelected = modelSelected.id;

    this.loadExternalFunctions(modelSelected.type);

    this.raiseEventSelectedModel(modelSelected);
    this.raiseEventUpdateSelected(this.treeItemSelected);
  }

  modelApplicationSelected(
    idPl: number,
    idApplication: number,
    idApplicationModel: number
  ) {
    let modelSelected =
      this._project.productLines[idPl].applicationEngineering?.applications[
        idApplication
      ].models[idApplicationModel];
    this.treeItemSelected = "model";
    this.treeIdItemSelected = modelSelected.id;

    this.loadExternalFunctions(modelSelected.type);

    this.raiseEventSelectedModel(modelSelected);
    this.raiseEventUpdateSelected(this.treeItemSelected);
  }

  modelAdaptationSelected(
    idPl: number,
    idApplication: number,
    idAdaptation: number,
    idAdaptationModel: number
  ) {
    let modelSelected =
      this._project.productLines[idPl].applicationEngineering?.applications[
        idApplication
      ].adaptations[idAdaptation].models[idAdaptationModel];

    this.treeItemSelected = "model";
    this.treeIdItemSelected = modelSelected.id;

    this.loadExternalFunctions(modelSelected.type);

    this.raiseEventSelectedModel(modelSelected);
    this.raiseEventUpdateSelected(this.treeItemSelected);
  }

  addSelectedModelListener(listener: any) {
    this.selectedModelListeners.push(listener);
  }

  removeSelectedModelListener(listener: any) {
    this.selectedModelListeners[listener] = null;
  }

  raiseEventSelectedModel(model: Model | undefined) {
    if (model) {
      let me = this;
      me._currentModel = model;
      me.dropStaleVerdicts();
      let e = new SelectedModelEventArg(me, model);
      for (let index = 0; index < me.selectedModelListeners.length; index++) {
        let callback = this.selectedModelListeners[index];
        callback(e);
      }
    }
  }

  addSelectedElementListener(listener: any) {
    this.selectedElementListeners.push(listener);
  }

  removeSelectedElementListener(listener: any) {
    this.selectedElementListeners[listener] = null;
  }

  raiseEventSelectedElement(
    model: Model | undefined,
    element: Element | undefined
  ) {
    let me = this;
    let e = new SelectedElementEventArg(me, model, element);
    for (let index = 0; index < me.selectedElementListeners.length; index++) {
      let callback = this.selectedElementListeners[index];
      callback(e);
    }
  }

  addUpdatedElementListener(listener: any) {
    this.updatedElementListeners.push(listener);
  }

  removeUpdatedElementListener(listener: any) {
    this.updatedElementListeners[listener] = null;
  }

  raiseEventUpdatedElement(
    model: Model | undefined,
    element: Element | undefined
  ) {
    let me = this;
    me.dropStaleVerdicts();
    let e = new UpdatedElementEventArg(me, model, element);
    for (let index = 0; index < me.updatedElementListeners.length; index++) {
      let callback = this.updatedElementListeners[index];
      callback(e);
    }
  }

  addCreatedElementListener(listener: any) {
    this.createdElementListeners.push(listener);
  }

  removeCreatedElementListener(listener: any) {
    this.createdElementListeners[listener] = null;
  }

  raiseEventCreatedElement(
    model: Model | undefined,
    element: Element | undefined
  ) {
    let me = this;
    me.dropStaleVerdicts();
    let e = new CreatedElementEventArg(me, model, element);
    for (let index = 0; index < me.createdElementListeners.length; index++) {
      let callback = this.createdElementListeners[index];
      callback(e);
    }
  }

  updateAdaptationSelected(
    idPl: number,
    idApplication: number,
    idAdaptation: number
  ) {
    this.productLineSelected = idPl;
    this.applicationSelected = idApplication;
    this.adaptationSelected = idAdaptation;
    this.treeItemSelected = "adaptation";
    this.treeIdItemSelected =
      this._project.productLines[idPl].applicationEngineering.applications[
        idApplication
      ].adaptations[idAdaptation].id;
    this.raiseEventUpdateSelected(this.treeItemSelected);
  }
  updateApplicationSelected(idPl: number, idApplication: number) {
    this.productLineSelected = idPl;
    this.applicationSelected = idApplication;
    this.treeItemSelected = "application";
    this.treeIdItemSelected =
      this._project.productLines[idPl].applicationEngineering.applications[
        idApplication
      ].id;
    this.raiseEventUpdateSelected(this.treeItemSelected);
  }

  updateLpSelected(idPl: number) {
    this.productLineSelected = idPl;
    this.treeItemSelected = "productLine";
    this.treeIdItemSelected = this._project.productLines[idPl].id;
    this.raiseEventUpdateSelected(this.treeItemSelected);
  }

  updateScopeSelected() {
    this.treeItemSelected = "scope";
    this.raiseEventUpdateSelected(this.treeItemSelected);
  }

  updateDomainEngSelected() {
    this.treeItemSelected = "domainEngineering";
    this.raiseEventUpdateSelected(this.treeItemSelected);
  }



  updateScopeSelectedOri(scopeModelId?: string) {
    if (!scopeModelId) {
      const selectedProductLine = this.project.productLines.find(
        (pl) => pl.id === this.treeIdItemSelected
      );

      if (selectedProductLine?.scope?.models?.length) {
        scopeModelId = selectedProductLine.scope.models[0].id;
      } else {
        console.error("No valid scope models found to select.");
        return;
      }
    }

    this.treeItemSelected = "scopeSPL";
    this.treeIdItemSelected = scopeModelId;
    this.raiseEventUpdateSelected(this.treeItemSelected);
  }


  updateAppEngSelected() {
    this.treeItemSelected = "applicationEngineering";
    this.raiseEventUpdateSelected(this.treeItemSelected);
  }

  //Function ot get currently selected model
  getTreeIdItemSelected(): string {
    console.log("Tree ID Item Selected:", this.treeIdItemSelected);
    return this.treeIdItemSelected;
  }

  getTreeItemSelected() {
    return this.treeItemSelected;
  }

  setTreeItemSelected(value: string) {
    this.treeItemSelected = value;
  }

  addUpdateSelectedListener(listener: any) {
    this.updateSelectedListeners.push(listener);
  }

  removeUpdateSelectedListener(listener: any) {
    this.updateSelectedListeners[listener] = null;
  }

  raiseEventUpdateSelected(itemSelected: string) {
    let me = this;
    let e: string = itemSelected;
    for (let index = 0; index < me.updateSelectedListeners.length; index++) {
      let callback = this.updateSelectedListeners[index];
      callback(e);
    }
  }
  //Search Model functions_ END***********

  //Language functions_ START***********

  public get languages(): Language[] {
    return this._languages;
  }

  /**
   * The id of the signed-in user, or undefined without a session (or before
   * initUser has read it). Never a fixed id: the services read the user from
   * the session cookie, and a fixed id gave every visitor the same person.
   */
  getUser(): string | undefined {
    return this.user?.id;
  }

  /** The id of the signed-in user, or undefined before initUser has read it. */
  getSessionUserId(): string | undefined {
    return this.user?.id;
  }

  isGuessUser() {
    if (this.user) {
      const roles = this.user?.roles || []
      return !!roles.find((role) => role.toLowerCase() === "guest");
    } else {
      return false; //todo: comentariar al publicar
    }
  }

  getLanguagesByUser(): Language[] {
    let user = this.getUser();
    return this.languageUseCases.getLanguagesByUser(user);
  }

  getLanguagesDetail(): Language[] {
    return this.languageUseCases.getLanguagesDetail();
  }

  applyRestrictions(callback: any, model: Model) {
    let languageByName: Language = this.languageUseCases.getLanguageByName(
      model.type,
      this._languages
    );

    let restrictions: any =
      this.restrictionsUseCases.getRestrictions(languageByName);

    this.restrictionsUseCases.applyRestrictions(callback, model, restrictions);
  }

  getLanguagesDetailCll(callback: any) {
    return this.languageUseCases.getLanguagesDetailCll(callback);
  }

  createLanguage(callback: any, language: any) {
    let user = this.getUser();
    if (user) {
      language.abstractSyntax = JSON.parse(language.abstractSyntax);
      language.concreteSyntax = JSON.parse(language.concreteSyntax);
      language.semantics = JSON.parse(language.semantics);
      return this.languageUseCases.createLanguage(callback, language, user);
    }
  }

  updateLanguage(callback: any, language: any, languageId: string) {
    let user = this.getUser();
    if (user) {
      language.id = languageId;
      language.abstractSyntax = JSON.parse(language.abstractSyntax);
      language.concreteSyntax = JSON.parse(language.concreteSyntax);
      language.semantics = JSON.parse(language.semantics);
      return this.languageUseCases.updateLanguage(callback, language, user);
    }
  }

  deleteLanguage(callback: any, languageId: string) {
    let user = this.getUser();
    return this.languageUseCases.deleteLanguage(callback, languageId, user);
  }

  existDomainModel(language: string): boolean {
    let existModel = this._project.productLines[
      this.productLineSelected
    ].domainEngineering.models.filter((model) => model.type === language)[0];

    if (existModel) return true;

    return false;
  }

  existApplicaioninEngModel(language: string): boolean {
    let existModel = this._project.productLines[
      this.productLineSelected
    ].applicationEngineering.models.filter(
      (model) => model.type === language
    )[0];

    if (existModel) return true;

    return false;
  }

  existApplicaioninModel(language: string): boolean {
    let existModel = this._project.productLines[
      this.productLineSelected
    ].applicationEngineering.applications[
      this.applicationSelected
    ].models.filter((model) => model.type === language)[0];

    if (existModel) return true;

    return false;
  }

  existAdaptationModel(language: string): boolean {
    let existModel = this._project.productLines[
      this.productLineSelected
    ].applicationEngineering.applications[this.applicationSelected].adaptations[
      this.adaptationSelected
    ].models.filter((model) => model.type === language)[0];

    if (existModel) return true;

    return false;
  }

  addLanguagesDetailListener(listener: any) {
    this.loadLanguagesListeners.push(listener);
  }

  removeLanguagesDetailListener(listener: any) {
    this.loadLanguagesListeners[listener] = null;
  }

  raiseEventLanguagesDetail(language: Language[]) {
    let me = this;
    let e = new LanguagesDetailEventArg(me, language);
    for (let index = 0; index < me.loadLanguagesListeners.length; index++) {
      let callback = this.loadLanguagesListeners[index];
      callback(e);
    }
  }

  getLanguagesByType(languageType: string, _languages: Language[]): Language[] {
    return this.languageUseCases.getLanguagesByType(languageType, _languages);
  }

  languageExist(languageName: string): Boolean {
    return this.languageUseCases.getLanguageByName(
      languageName,
      this._languages
    )
      ? true
      : false;
  }

  //Language functions_ END***********

  //Project functions_ START***********
  public get project(): Project {
    return this._project;
  }

  public set project(value: Project) {
    this._project = value;
  }

  createNewProject(projectName: string, productLineName: string, type: string, domain: string) {
    let project = this.projectManager.createProject(projectName);
    this.createLPS(project, productLineName, type, domain);
    this._generation++;
    this._serverState = undefined;
    this.resetAutosaveForNewProject();
    this._baseline = JSON.stringify(project);
    this.setProjectLoaded(true);
    return project;
  }

  createProject(projectName: string): Project {
    let project = this.projectManager.createProject(projectName);
    project = this.loadProject(project);

    return project;
  }

  //This gets called when one uploads a project file
  //It takes as the parameters the file one selects from the
  //dialog
  importProject(file: string | undefined): void {
    console.log(file);
    if (file) {
      let imported: any;
      try {
        imported = JSON.parse(file);
      } catch {
        imported = null;
      }
      if (!Array.isArray(imported?.productLines)) {
        alert(NOT_A_PROJECT);
        return;
      }
      // On a new project: nothing of the one open before stays in it
      this._project = Object.assign(this.projectManager.createProject(""), imported);
      this.checkedContents.clear();
      this._projectInformation = new ProjectInformation(null, null, this._project.name, null, false, null, null, null, new Date(), false);
      this._serverState = undefined;
      this._generation++;
      this.resetAutosaveForNewProject();
      this._baseline = JSON.stringify(this._project);
      this.setProjectLoaded(true);
    }
    this.raiseEventUpdateProject(this._project, null);
  }

  updateProject(project: Project, modelSelectedId: string): void {
    this._project = project;
    this.raiseEventUpdateProject(this._project, modelSelectedId);
    //find the model selected
    //By default, only a single product line is supported
  }

  loadProject(project: Project): Project {
    let projectSessionStorage = sessionStorage.getItem("Project");
    if (projectSessionStorage) {
      project = Object.assign(project, JSON.parse(projectSessionStorage));
    }

    return project;
  }

  // TODO TRABAJAR AQUí POSTERIORMENTE, se abre el proyecto en el servidor
  openProjectInServer(projectId: string, template: boolean): void {
    let me = this;
    let user = this.getUser();
    console.log("abro projecto en project service", user);

    let openProjectInServerSuccessCallback = async (projectInformation: ProjectInformation) => {
      me.showServerProject(projectInformation, template);
    }

    let openProjectInServerErrorCallback = (e) => {
      alert(JSON.stringify(e));
    }

    this.projectPersistenceUseCases.openProject(user, projectId, openProjectInServerSuccessCallback, openProjectInServerErrorCallback);
  }

  /** Shows a project of the server, or the changes restored over it. */
  private showServerProject(projectInformation: ProjectInformation, template: boolean, restored?: Project): void {
    const saved = projectInformation.project;
    if (projectInformation.id && saved) {
      saved.id = projectInformation.id;
    }
    // A template is opened as a new project: it has no origin
    this._serverState = template || !projectInformation.id
      ? undefined
      : {
          projectId: projectInformation.id,
          content: JSON.stringify(saved),
          serverDate: normalizeServerDate(projectInformation.date),
        };
    if (restored) {
      restored.id = projectInformation.id;
      projectInformation.project = restored;
    }

    this._project = projectInformation.project;
    this._generation++;
    this.resetAutosaveForNewProject();
    this._baseline = this._serverState ? undefined : JSON.stringify(this._project);
    this.checkedContents.clear();
    this._projectInformation = projectInformation;
    this._currentModel = null;
    this._isProjectLoaded = true;
    this._isTabCopyHeld = false;

    if (template) {
      this._projectInformation.id = null;
      this._projectInformation.template = false;
    }
    this.raiseEventUpdateProject(this._project, null);

    this.refreshSaveState();

    this.handleCollaborativeProject(this._project.id, projectInformation).catch(
      (error) => console.error("Could not join the collaboration room:", error)
    );
  }

  /** Shows the copy of the tab as a project the server does not know. */
  private showCopy(copy: any): void {
    this._project = Object.assign(this.projectManager.createProject(""), copy);
    this.checkedContents.clear();
    this._projectInformation = undefined;
    this._serverState = undefined;
    this._generation++;
    this.resetAutosaveForNewProject();
    // Read before the copy is written again
    this._baseline = isTabCopyUnsaved() ? "" : JSON.stringify(this._project);
    this.setProjectLoaded(true);
    this.writeTabCopy();
    this.raiseEventUpdateProject(this._project, null);
  }

  /** A copy that cannot be read is removed: it would stop the page. */
  dropUnreadableTabCopy(): void {
    try {
      readTabCopy();
    } catch {
      clearTabCopy();
      alert(COPY_UNREADABLE);
    }
  }

  /** The user is unknown: the copy is neither shown nor overwritten. */
  keepTabCopy(): void {
    if (sessionStorage.getItem(TAB_COPY_KEY)) {
      this._isTabCopyHeld = true;
      alert(COPY_KEPT);
    }
  }

  /**
   * Brings back the copy of the tab, once it is known to belong to this user.
   * A project of the server is read again, for its current content and role.
   * Returns the choice to offer when the copy holds changes it does not.
   */
  async restoreTabCopy(): Promise<TabCopyChoice | undefined> {
    const copy = readTabCopy();
    if (!copy) {
      return undefined;
    }
    const { project, origin } = copy;
    if (!origin) {
      if (project.productLines.length > 0) {
        this.showCopy(project);
      }
      return undefined;
    }

    this._isTabCopyHeld = true;
    let saved: ProjectInformation;
    try {
      saved = await this.projectPersistenceUseCases.fetchProject(origin.projectId);
    } catch (error) {
      const status = (error as any)?.response?.status;
      // Another project may have been opened while waiting
      if (this._isTabCopyHeld) {
        if (status === 403 || status === 404) {
          this.showCopy(project);
        } else {
          alert(COPY_KEPT);
        }
      }
      return undefined;
    }
    if (!this._isTabCopyHeld) {
      return undefined;
    }

    if (saved.project) {
      saved.project.id = saved.id;
    }
    if (!origin.changedAt || JSON.stringify(project) === JSON.stringify(saved.project)) {
      this.showServerProject(saved, false);
      return undefined;
    }
    return {
      projectName: saved.name,
      changedAt: origin.changedAt,
      restore: () => this.showServerProject(saved, false, project),
      openSaved: () => {
        this.showServerProject(saved, false);
        this.writeTabCopy();
      },
    };
  }

  regenerateIds = () => {
    this._project.productLines.forEach((productLine) => {
      productLine.id = this.generateId();

      productLine.scope.models.forEach((model) => {
        model.id = this.generateId();
      });

      productLine.domainEngineering.models.forEach((model) => {
        model.id = this.generateId();
      });

      productLine.applicationEngineering.models.forEach((model) => {
        model.id = this.generateId();
      });
    });
  };

  saveProjectInServer(
    projectInformation: ProjectInformation,
    successCallback: any,
    errorCallback: any,
    options?: { isAutosave?: boolean }
  ): void {
    if (this.refusesServerSave()) {
      return;
    }
    if (!options?.isAutosave) {
      this._autosave.clear();
      this._failedAutosaveContent = undefined;
    }
    const request: SaveRequest = {
      projectInformation,
      project: this._project,
      generation: this._generation,
      successCallbacks: successCallback ? [successCallback] : [],
      errorCallbacks: errorCallback ? [errorCallback] : [],
      isAutosave: options?.isAutosave,
    };
    if (!this._sending) {
      this.sendProject(request);
    } else if (!this.isBeingCreated()) {
      // A project on its way to be created would be created twice
      this.waitForSend(request);
    }
  }

  /** Reloads the latest server version of the open project, clearing any conflict. */
  public async reloadProjectFromServer(): Promise<boolean> {
    const projectId =
      this._saveConflict?.projectId ??
      this._serverState?.projectId ??
      this._projectInformation?.id;
    if (!projectId) {
      return false;
    }
    try {
      const fresh = await this.projectPersistenceUseCases.fetchProject(projectId);
      this.showServerProject(fresh, false);
      this.writeTabCopy();
      return true;
    } catch (error) {
      const reason = failureReason(error);
      notify.error(`Could not reload the project: ${reason}`);
      return false;
    }
  }

  /** True while the open project is sent for the first time. */
  public isBeingCreated(): boolean {
    return !!this._sending?.isNew && this._sending.generation === this._generation;
  }

  private waitForSend(request: SaveRequest): void {
    const id = request.projectInformation.id;
    const same = this._waitingSaves.find(
      (waiting) => waiting.generation === request.generation && waiting.projectInformation.id === id
    );
    if (same) {
      same.projectInformation = request.projectInformation;
      same.isAutosave = Boolean(same.isAutosave && request.isAutosave);
      same.successCallbacks.push(...request.successCallbacks);
      same.errorCallbacks.push(...request.errorCallbacks);
      return;
    }
    if (!id) {
      // A copy was asked: the project it comes from is left as it was sent
      this._waitingSaves = this._waitingSaves.filter((waiting) => waiting.generation !== request.generation);
    }
    this._waitingSaves.push(request);
  }

  private sendProject(request: SaveRequest): void {
    const { projectInformation, generation } = request;
    // The open project may have been replaced since the request was made
    const project = generation === this._generation ? this._project : request.project;
    if (generation === this._generation) {
      this.dropStaleVerdicts();
    }
    this._autosave.clear();
    projectInformation.project = project;
    const isNew = !projectInformation.id;
    const sent = JSON.stringify(project);
    const expectedDate =
      !isNew &&
      generation === this._generation &&
      this._serverState &&
      this._serverState.projectId === projectInformation.id
        ? this._serverState.serverDate
        : null;
    this._sending = { generation, isNew };

    const sc = (e: ProjectInformation, serverDate?: string) => {
      // The service gives the creator of a project this role, and only
      // answers with the id
      if (isNew) {
        e.role = RoleEnum.OWNER;
      }
      this._sending = undefined;
      this._saveFailure = undefined;
      this._autosaveSuspendedByAuth = false;
      this._autosaveSuspendedByErrorGeneration = undefined;
      this._failedAutosaveContent = undefined;
      // Unless another project was opened while the answer was on its way
      if (generation === this._generation) {
        this._projectInformation = e;
        this._serverState = {
          projectId: e.id,
          content: sent,
          serverDate: normalizeServerDate(serverDate),
        };
        this._saveConflict = undefined;
        this.dismissConflictToast();
        this._lastSaveWasAuto = Boolean(request.isAutosave);
        this.writeTabCopy();
        if (isNew) {
          this.handleCollaborativeProject(e.id, e).catch((error) =>
            console.error("Could not update collaboration room:", error)
          );
        }
      }
      request.successCallbacks.forEach((callback) => callback(e));
      this.sendWaiting(projectInformation, sent);
    };

    const ec = (error) => {
      this._sending = undefined;
      const status = error?.response?.status;
      const conflict = extractConflict(error);
      const reason = failureReason(error);
      this._saveFailure = { generation, reason };
      if (generation === this._generation) {
        if (conflict) {
          this._saveConflict = {
            generation,
            projectId: projectInformation.id,
            currentDate: conflict.currentDate,
          };
          this._autosave.clear();
          this._waitingSaves = this._waitingSaves.filter(
            (waiting) => waiting.generation !== generation
          );
        } else if (status === 401) {
          this._autosaveSuspendedByAuth = true;
          this._autosave.clear();
          this._waitingSaves = this._waitingSaves.filter(
            (waiting) => waiting.generation !== generation
          );
        } else if (status === 403 || status === 404) {
          this._autosaveSuspendedByErrorGeneration = generation;
          this._autosave.clear();
        } else {
          this._failedAutosaveContent = { generation, content: sent };
        }
      }
      if (conflict) {
        this.dismissConflictToast();
        this._conflictToastId = notify.error(failureMessage(reason, true), 0);
      } else {
        notify.error(failureMessage(reason, true));
      }
      request.errorCallbacks.forEach((callback) => callback(error));
      this.sendWaiting();
    };

    this.refreshSaveState();
    this.projectPersistenceUseCases.saveProject(
      this.getUser(),
      projectInformation,
      sc,
      ec,
      expectedDate
    );
  }

  /** Sends what was asked during the last send, unless the server has it. */
  private sendWaiting(saved?: ProjectInformation, content?: string): void {
    while (!this._sending && this._waitingSaves.length) {
      const next = this._waitingSaves.shift();
      const project = next.generation === this._generation ? this._project : next.project;
      if (saved && next.projectInformation.id === saved.id && JSON.stringify(project) === content) {
        next.successCallbacks.forEach((callback) => callback(saved));
      } else {
        this.sendProject(next);
      }
    }
    this.refreshSaveState();
  }

  /** True when the user is alone on the open project for autosave purposes. */
  public isAloneForAutosave(): boolean {
    const projectInfo = this._projectInformation;
    if (!projectInfo?.is_collaborative) {
      return true;
    }
    if (!projectInfo.id) {
      return false;
    }
    return isAloneInSyncedProject(projectInfo.id);
  }

  private isAutosaveEligible(content?: string): boolean {
    if (
      !this._autosaveEnabled ||
      !this._isProjectLoaded ||
      this._isTabCopyHeld ||
      this._isDiscarding ||
      isTabCopyClosed()
    ) {
      return false;
    }
    if (!this.getUser() || this.isGuessUser()) {
      return false;
    }
    if (
      this._isAccountChanged ||
      this._isSessionUnavailable ||
      this._autosaveSuspendedByAuth
    ) {
      return false;
    }
    if (
      this._saveConflict?.generation === this._generation ||
      this._autosaveSuspendedByErrorGeneration === this._generation
    ) {
      return false;
    }
    const projectInfo = this._projectInformation;
    if (
      !this._serverState ||
      !projectInfo?.id ||
      this._serverState.projectId !== projectInfo.id ||
      projectInfo.template
    ) {
      return false;
    }
    if (
      projectInfo.role !== RoleEnum.OWNER &&
      projectInfo.role !== RoleEnum.EDITOR
    ) {
      return false;
    }
    if (!this.isAloneForAutosave()) {
      return false;
    }
    const currentContent = content ?? JSON.stringify(this._project);
    if (!this.isChanged(currentContent)) {
      return false;
    }
    if (
      this._failedAutosaveContent?.generation === this._generation &&
      this._failedAutosaveContent.content === currentContent
    ) {
      return false;
    }
    return true;
  }

  private syncAutosave(content?: string): void {
    if (this._sending) {
      return;
    }
    const currentContent =
      content ?? (this._isProjectLoaded ? JSON.stringify(this._project) : undefined);
    if (!currentContent || !this.isAutosaveEligible(currentContent)) {
      this._autosave.clear();
      return;
    }
    this._autosave.observeDirty(currentContent);
  }

  private triggerAutosave(): void {
    if (this._sending) {
      return;
    }
    const content = JSON.stringify(this._project);
    if (!this.isAutosaveEligible(content)) {
      this._autosave.clear();
      return;
    }
    this.saveProjectInServer(this._projectInformation, null, null, { isAutosave: true });
  }

  /**
   * Non-blocking autosave attempt when the page moves to the background or
   * hides, respecting every autosave guard and the single-in-flight lock.
   */
  public autosaveOnBackground(): void {
    if (this._isDiscarding) {
      return;
    }
    this.refreshSaveState();
    this.triggerAutosave();
  }

  /** Re-arms autosave after a network outage when connectivity returns. */
  public retryAutosaveWhenOnline(): void {
    if (this._failedAutosaveContent?.generation === this._generation) {
      this._failedAutosaveContent = undefined;
      this.refreshSaveState();
    }
  }

  private isChanged(content: string): boolean {
    if (this._serverState) {
      return content !== this._serverState.content;
    }
    return content !== this._baseline || this._saveFailure?.generation === this._generation;
  }

  /** What to say about the open project, or null without one. */
  public getSaveState(content?: string): SaveState | null {
    if (!this._isProjectLoaded || isTabCopyClosed()) {
      return null;
    }
    const changed = this.isChanged(content ?? JSON.stringify(this._project));
    if (this.isGuessUser()) {
      return changed ? { message: NOT_DOWNLOADED, tone: "warning", holdsUnsaved: true } : null;
    }
    if (this._sending?.generation === this._generation) {
      return { message: SAVING, tone: "muted", holdsUnsaved: changed };
    }
    if (this._saveConflict?.generation === this._generation) {
      return {
        message: failureMessage(CONFLICT_REASON, true),
        tone: "danger",
        holdsUnsaved: true,
        isConflict: true,
      };
    }
    if (this._saveFailure?.generation === this._generation) {
      const message = failureMessage(this._saveFailure.reason, changed);
      return { message, tone: "danger", holdsUnsaved: changed };
    }
    if (this._serverState) {
      return changed
        ? { message: UNSAVED, tone: "warning", holdsUnsaved: true }
        : {
            message: this._lastSaveWasAuto ? AUTO_SAVED : SAVED,
            tone: "muted",
            holdsUnsaved: false,
          };
    }
    return { message: NEVER_SAVED, tone: "warning", holdsUnsaved: changed };
  }

  /** Brings the copy of the tab up to date and tells what changed. */
  public refreshSaveState(): void {
    let content: string | undefined;
    if (this._isProjectLoaded && !this._isTabCopyHeld && !isTabCopyClosed()) {
      content = JSON.stringify(this._project);
      if (content !== sessionStorage.getItem(TAB_COPY_KEY)) {
        this.writeTabCopy();
      } else if (!this._serverState && this._baseline !== undefined) {
        writeTabCopyUnsaved(this.isChanged(content));
      }
    }
    const state = this.getSaveState(content);
    const key = JSON.stringify(state);
    if (key !== this._lastSaveState) {
      this._lastSaveState = key;
      this._saveStateListeners.forEach((listener) => listener(state));
    }
    this.syncAutosave(content);
  }

  /** For a change made in place, such as a gesture on the canvas. */
  public noteChange(): void {
    if (this._isChangeNoted) {
      return;
    }
    // Once for all the cells of the same gesture or rendering
    this._isChangeNoted = true;
    queueMicrotask(() => {
      this._isChangeNoted = false;
      this.refreshSaveState();
    });
  }

  /** Last write of the copy, before the page goes. */
  public keepWorkOnLeave(): void {
    if (!this._isDiscarding) {
      this.refreshSaveState();
    }
  }

  public addSaveStateListener(listener: (state: SaveState | null) => void): () => void {
    this._saveStateListeners.add(listener);
    const stopClosing = onTabCopyClosing(() => this.refreshSaveState());
    return () => {
      this._saveStateListeners.delete(listener);
      stopClosing();
    };
  }

  /** Asks before the open project is replaced by another one. */
  public confirmReplace(): boolean {
    return !this.getSaveState()?.holdsUnsaved || window.confirm(CONFIRM_REPLACE);
  }

  /** The guest project the page opens with, restored from the tab or not. */
  public startGuestProject(unsaved: boolean): void {
    this._baseline = unsaved ? "" : JSON.stringify(this._project);
    this.refreshSaveState();
  }

  deleteProjectInServer(projectInformation: ProjectInformation, successCallback: any, errorCallback: any): void {
    let me = this;
    let user = this.getUser();
    const deletedId = projectInformation.id;

    let sc = (e) => {
      me._projectInformation = e;
      // The open project itself: the server does not hold it any more
      if (deletedId === me._serverState?.projectId) {
        me._serverState = undefined;
        me.resetAutosaveForNewProject();
        me._baseline = "";
        me.refreshSaveState();
      }
      if (successCallback) {
        successCallback(e);
      }
    }
    this.projectPersistenceUseCases.deleteProject(user, projectInformation, sc, errorCallback);
  }

  saveConfigurationInServer(configurationInformation: ConfigurationInformation, successCallback: any, errorCallback: any): void {
    if (this.refusesServerSave()) {
      return;
    }
    let me = this;
    let user = this.getUser();

    let projectInformation = this.getProjectInformation();
    if (!projectInformation) {
      return;
    }

    configurationInformation.id_feature_model = this.treeIdItemSelected;
    configurationInformation.project_json = this._project;

    let sc = (e) => {
      if (successCallback) {
        successCallback(e);
      }
    }
    this.projectPersistenceUseCases.addConfiguration(user, projectInformation, configurationInformation, sc, errorCallback);
  }


  getProjectsByUser(successCallback: any, errorCallback: any) {
    let user = this.getUser();
    console.log("get project by user, ", user);
    this.projectPersistenceUseCases.getProjectsByUser(user, successCallback, errorCallback);
  }

  getTemplateProjects(successCallback: any, errorCallback: any) {
    let user = this.getUser();
    this.projectPersistenceUseCases.getTemplateProjects(user, successCallback, errorCallback);
  }


  getAllConfigurations(successCallback: any, errorCallback: any) {
    let me = this;
    let user = this.getUser();
    let projectInformation = this.getProjectInformation();
    if (!projectInformation) {
      return;
    }
    let configurationInformation = new ConfigurationInformation(null, null, this.treeIdItemSelected, null);
    this.projectPersistenceUseCases.getAllConfigurations(user, projectInformation, configurationInformation, successCallback, errorCallback);
  }

  applyConfigurationInServer(configurationId: string,): void {
    let me = this;
    let user = this.getUser();
    let projectInformation = this.getProjectInformation();
    if (!projectInformation) {
      return;
    }
    let modelId = this.treeIdItemSelected;
    let configurationInformation = new ConfigurationInformation(configurationId, null, modelId, null);

    let successCallback = (project: Project) => {
      let configuredModel: Model = this.findModelById(project, modelId);
      let targetModel: Model = this.findModelById(me._project, modelId);
      targetModel.elements = configuredModel.elements;
      targetModel.relationships = configuredModel.relationships;
      me.raiseEventUpdateProject(this._project, modelId);
    }

    let errorCallback = (e) => {
      alert(JSON.stringify(e));
    }

    this.projectPersistenceUseCases.applyConfiguration(user, projectInformation, configurationInformation, successCallback, errorCallback);
  }

  deleteConfigurationInServer(configurationId: string, successCallback?: any, errorCallback?: any): void {
    let me = this;
    let user = this.getUser();
    let projectInformation = this.getProjectInformation();
    if (!projectInformation) {
      if (errorCallback) {
        errorCallback(new Error("No se encontró información del proyecto"));
      }
      return;
    }
    let modelId = this.treeIdItemSelected;
    let configurationInformation = new ConfigurationInformation(configurationId, null, modelId, null);

    let internalSuccessCallback = (response: any) => {
      if (successCallback) {
        successCallback(response);
      }
    }

    let internalErrorCallback = (error: any) => {
      console.error(`Error eliminando configuración del servidor:`, error);
      if (errorCallback) {
        errorCallback(error);
      } else {
        alert(JSON.stringify(error));
      }
    }

    this.projectPersistenceUseCases.deleteConfiguration(user, projectInformation, configurationInformation, internalSuccessCallback, internalErrorCallback);
  }

  saveProject(): void {
    this.dropStaleVerdicts();
    this.writeTabCopy();
    this.noteChange();
  }

  private writeTabCopy(): void {
    if (this._isTabCopyHeld || isTabCopyClosed()) {
      return;
    }
    const previous = sessionStorage.getItem(TAB_COPY_KEY);
    this.projectManager.saveProject(this._project);
    writeTabCopyAuthor(this.user?.id);

    if (!this._serverState) {
      writeTabCopyOrigin(null);
      if (this._baseline !== undefined) {
        writeTabCopyUnsaved(this.isChanged(sessionStorage.getItem(TAB_COPY_KEY)));
      }
      return;
    }
    const content = sessionStorage.getItem(TAB_COPY_KEY);
    const { projectId } = this._serverState;
    // The time of the change stays while the content does
    const since = content === previous ? readTabCopyOrigin()?.changedAt : null;
    writeTabCopyOrigin({
      projectId,
      changedAt: content === this._serverState.content ? null : since ?? new Date().toISOString(),
    });
  }

  deleteProject(): void {
    // Leaving the page must not write the dropped project back
    this._isDiscarding = true;
    this._autosave.clear();
    this.projectManager.deleteProject();
    window.location.reload();
  }

  exportProject() {
    this.utils.downloadFile(this._project.name + ".json", this._project);
    // The file now holds the work of a project the server does not know
    if (!this._serverState) {
      this._baseline = JSON.stringify(this._project);
      this.refreshSaveState();
    }
  }

  /**
   * Obtiene el ID del modelo actualmente abierto en el editor
   */
  getCurrentlyOpenModelId(): string | null {
    // El modelo actualmente abierto es el que está en _currentModel
    return this._currentModel?.id || null;
  }

  deleteItemProject() {
    const deletedItemId = this.treeIdItemSelected;
    const currentlyOpenModelId = this.getCurrentlyOpenModelId();

    this._project = this.projectManager.deleteItemProject(
      this._project,
      deletedItemId
    );
    // Solo cerrar el editor si el modelo eliminado es el que está actualmente abierto
    if (deletedItemId === currentlyOpenModelId) {
      this.raiseEventUpdateProject(this._project, null);
    } else {
      this.raiseEventUpdateProject(this._project, currentlyOpenModelId);
    }
  }

  refreshLanguageList() {
    this._languages = this.getLanguagesByUser();
    this.raiseEventLanguagesDetail(this._languages);
  }

  renameItemProject(newName: string) {
    this._project = this.projectManager.renameItemProject(
      this._project,
      this.treeIdItemSelected,
      newName
    );
    this.raiseEventUpdateProject(this._project, this.treeIdItemSelected);
  }

  getItemProjectName() {
    return this.projectManager.getItemProjectName(
      this._project,
      this.treeIdItemSelected
    );
  }

  updateProjectState(state: boolean) {
    this._project.enable = state;
    this.raiseEventUpdateProject(this._project, this.treeIdItemSelected);
  }

  updateProjectName(name: string) {
    this._project.name = name;
    this.raiseEventUpdateProject(this._project, this.treeIdItemSelected);
  }

  addUpdateProjectListener(listener: any) {
    this.updateProjectListeners.push(listener);
  }

  removeUpdateProjectListener(listener: any) {
    this.updateProjectListeners[listener] = null;
  }

  raiseEventUpdateProject(project: Project, modelSelectedId: string) {
    let me = this;
    me.dropStaleVerdicts();
    let e = new ProjectEventArg(me, project, modelSelectedId);
    for (let index = 0; index < me.updateProjectListeners.length; index++) {
      let callback = this.updateProjectListeners[index];
      callback(e);
    }
  }

  addRequestSaveConfigurationListener(listener: any) {
    this.requestSaveConfigurationListener.push(listener);
  }

  removeRequestSaveConfigurationListener(listener: any) {
    this.requestSaveConfigurationListener[listener] = null;
  }

  raiseEventRequestSaveConfigurationListener(project: Project, modelSelectedId: string) {
    let me = this;
    let e = new ProjectEventArg(me, project, modelSelectedId);
    for (let index = 0; index < me.requestSaveConfigurationListener.length; index++) {
      let callback = this.requestSaveConfigurationListener[index];
      callback(e);
    }
  }

  addRequestOpenConfigurationListener(listener: any) {
    this.requestOpenConfigurationListener.push(listener);
  }

  removeRequestOpenConfigurationListener(listener: any) {
    this.requestOpenConfigurationListener[listener] = null;
  }

  raiseEventRequestOpenCatalogListener(project: Project, modelSelectedId: string) {
    let me = this;
    let e = new ProjectEventArg(me, project, modelSelectedId);
    for (let index = 0; index < me.requestOpenConfigurationListener.length; index++) {
      let callback = this.requestOpenCatalogListener[index];
      callback(e);
    }
  }

  raiseEventRequestOpenConfigurationListener(project: Project, modelSelectedId: string) {
    let me = this;
    let e = new ProjectEventArg(me, project, modelSelectedId);
    for (let index = 0; index < me.requestOpenConfigurationListener.length; index++) {
      let callback = this.requestOpenConfigurationListener[index];
      callback(e);
    }
  }
  //Project functions_ END***********

  //Product Line functions_ START***********
  createLPS(
    project: Project,
    productLineName: string,
    type: string,
    domain: string
  ) {
    return this.projectManager.createLps(
      project,
      productLineName,
      type,
      domain
    );
  }

  addNewProductLineListener(listener: any) {
    this.newProductLineListeners.push(listener);
  }

  removeNewProductLineListener(listener: any) {
    this.newProductLineListeners[listener] = null;
  }

  raiseEventNewProductLine(productLine: ProductLine) {
    let me = this;
    let e = new NewProductLineEventArg(me, me._project, productLine);
    for (let index = 0; index < me.newProductLineListeners.length; index++) {
      let callback = this.newProductLineListeners[index];
      callback(e);
    }
  }
  //Product Line functions_ END***********

  //Application functions_ START***********
  createApplication(project: Project, applicationName: string) {
    return this.projectManager.createApplication(
      project,
      applicationName,
      this.productLineSelected
    );
  }

  addNewApplicationListener(listener: any) {
    this.newApplicationListeners.push(listener);
  }

  removeNewApplicationListener(listener: any) {
    this.newApplicationListeners[listener] = null;
  }

  raiseEventApplication(application: Application) {
    let me = this;
    let e = new NewApplicationEventArg(me, me._project, application);
    for (let index = 0; index < me.newApplicationListeners.length; index++) {
      let callback = this.newApplicationListeners[index];
      callback(e);
    }
  }
  //Application functions_ END***********

  //Adaptation functions_ START***********
  createAdaptation(project: Project, adaptationName: string) {
    return this.projectManager.createAdaptation(
      project,
      adaptationName,
      this.productLineSelected,
      this.applicationSelected
    );
  }

  addNewAdaptationListener(listener: any) {
    this.newAdaptationListeners.push(listener);
  }

  removeNewAdaptationListener(listener: any) {
    this.newAdaptationListeners[listener] = null;
  }

  raiseEventAdaptation(adaptation: Adaptation) {
    let me = this;
    let e = new NewAdaptationEventArg(me, me._project, adaptation);
    for (let index = 0; index < me.newAdaptationListeners.length; index++) {
      let callback = this.newAdaptationListeners[index];
      callback(e);
    }
  }
  //Adaptation functions_ END***********

  //createDomainEngineeringModel functions_ START***********
  createDomainEngineeringModel(
    project: Project,
    languageType: string,
    languageId: string,
    name: string,
    description: string,
    author: string,
    source: string
  ) {
    return this.projectManager.createDomainEngineeringModel(
      project,
      languageType,
      languageId,
      this.productLineSelected,
      name,
      description,
      author,
      source
    );
  }
  createScopeModel(
    project: Project,
    languageType: string,
    languageId: string,
    name: string,
    description: string,
    author: string,
    source: string
  ) {
    return this.projectManager.createScopeModel(
      project,
      languageType,
      languageId,
      this.productLineSelected,
      name,
      description,
      author,
      source
    );
  }

  addNewDomainEngineeringModelListener(listener: any) {
    this.newDomainEngineeringModelListeners.push(listener);
  }
  addScopeModelListener(listener: any) {
    this.scopeModelListeners.push(listener);
  }

  removeNewDomainEngineeringModelListener(listener: any) {
    this.newDomainEngineeringModelListeners[listener] = null;
  }

  raiseEventDomainEngineeringModel(model: Model) {
    let me = this;
    let e = new NewModelEventArg(me, me._project, model);
    for (
      let index = 0;
      index < me.newDomainEngineeringModelListeners.length;
      index++
    ) {
      let callback = this.newDomainEngineeringModelListeners[index];
      callback(e);
    }
  }

  raiseEventScopeModel(model: Model) {
    const e = new NewModelEventArg(this, this._project, model);
    this.scopeModelListeners.forEach((callback) => callback(e));
  }
  //createDomainEngineeringModel functions_ END***********

  //createApplicationEngineeringModel functions_ START***********
  createApplicationEngineeringModel(
    project: Project,
    languageType: string,
    languageId: string,
    name: string,
    description: string,
    author: string,
    source: string
  ) {
    return this.projectManager.createApplicationEngineeringModel(
      project,
      languageType,
      languageId,
      this.productLineSelected,
      name,
      description,
      author,
      source
    );
  }

  addNewApplicationEngineeringModelListener(listener: any) {
    this.newApplicationEngineeringModelListeners.push(listener);
  }

  removeNewApplicationEngineeringModelListener(listener: any) {
    this.newApplicationEngineeringModelListeners[listener] = null;
  }

  raiseEventApplicationEngineeringModel(model: Model) {
    let me = this;
    let e = new NewModelEventArg(me, me._project, model);
    for (
      let index = 0;
      index < me.newApplicationEngineeringModelListeners.length;
      index++
    ) {
      let callback = this.newApplicationEngineeringModelListeners[index];
      callback(e);
    }
  }
  //createApplicationEngineeringModel functions_ END***********

  //createApplicationModel functions_ START***********
  createApplicationModel(project: Project,
    languageType: string,
    languageId: string,
    name: string,
    description: string,
    author: string,
    source: string) {
    return this.projectManager.createApplicationModel(
      project,
      languageType,
      languageId,
      this.productLineSelected,
      this.applicationSelected,
      name,
      description,
      author,
      source
    );
  }

  addNewApplicationModelListener(listener: any) {
    this.newApplicationModelListeners.push(listener);
  }

  removeNewApplicationModelListener(listener: any) {
    this.newApplicationModelListeners[listener] = null;
  }

  raiseEventApplicationModelModel(model: Model) {
    let me = this;
    let e = new NewModelEventArg(me, me._project, model);
    for (
      let index = 0;
      index < me.newApplicationModelListeners.length;
      index++
    ) {
      let callback = this.newApplicationModelListeners[index];
      callback(e);
    }
  }
  //createApplicationModel functions_ END***********

  //createAdaptationModel functions_ START***********
  createAdaptationModel(project: Project,
    languageType: string,
    languageId: string,
    name: string,
    description: string,
    author: string,
    source: string) {
    return this.projectManager.createAdaptationModel(
      project,
      languageType,
      languageId,
      this.productLineSelected,
      this.applicationSelected,
      this.adaptationSelected,
      name,
      description,
      author,
      source
    );
  }

  addNewAdaptationModelListener(listener: any) {
    this.newAdaptationModelListeners.push(listener);
  }

  removeNewAdaptationModelListener(listener: any) {
    this.newAdaptationModelListeners[listener] = null;
  }

  raiseEventAdaptationModelModel(model: Model) {
    let me = this;
    let e = new NewModelEventArg(me, me._project, model);
    for (
      let index = 0;
      index < me.newAdaptationModelListeners.length;
      index++
    ) {
      let callback = this.newAdaptationModelListeners[index];
      callback(e);
    }
  }
  //createAdaptationModel functions_ END***********

  //createApplicationEngineeringModel functions_ START***********

  //createApplicationEngineeringModel functions_ END***********

  setGraph(graph: any) {
    this.graph = graph;
  }

  getGraph() {
    return this.graph;
  }

  open() {
    //open file
  }

  duplicateObject(obj: any) {
    let str = JSON.stringify(obj);
    return JSON.parse(str);
  }

  getStyleDefinition(language: string, callBack: any) {
    if (this.languages) {
      for (let index = 0; index < this.languages.length; index++) {
        if (this.languages[index].name === language) {
          callBack(this.languages[index]);
        }
      }
    }
  }

  getLanguageDefinition(language: string) {
    if (this.languages) {
      for (let index = 0; index < this.languages.length; index++) {
        if (this.languages[index].name === language) {
          return this.languages[index];
        }
      }
    }
  }

  // getLanguagesByType(language: string) {
  //   if (this.languages) {
  //     for (let index = 0; index < this.languages.length; index++) {
  //       if (this.languages[index].name === language) {
  //         return this.languages[index];
  //       }
  //     }
  //   }
  // }

  createRelationship(
    model: Model,
    name: string,
    type: string,
    sourceId: string,
    targetId: string,
    points: Point[] = [],
    min: number,
    max: number,
    properties: Property[]
  ): Relationship {
    let r = this.projectManager.createRelationship(
      model,
      name,
      type,
      sourceId,
      targetId,
      points,
      min,
      max,
      properties
    );
    return r;
  }

  findModelById(project: Project, uid: any) {
    return ProjectUseCases.findModelById(project, uid);
  }

  findModelElementById(model: Model, uid: any) {
    return ProjectUseCases.findModelElementById(model, uid);
  }

  findModelElementByName(model: Model, name: any) {
    return ProjectUseCases.findModelElementByName(model, name);
  }

  findModelRelationshipById(model: Model, uid: any) {
    return ProjectUseCases.findModelRelationshipById(model, uid);
  }

  removeModelElementById(model: Model, uid: any) {
    return ProjectUseCases.removeModelElementById(model, uid);
  }

  removeModelRelationshipById(model: Model, uid: any) {
    return ProjectUseCases.removeModelRelationshipById(model, uid);
  }

  removeModelRelationshipsOfElement(model: Model, uid: any) {
    return ProjectUseCases.removeModelRelationshipsOfElement(model, uid);
  }

  findModelByName(type: string, modelName: string, neightborModel: Model) {
    return ProjectUseCases.findModelByName(
      this._project,
      type,
      modelName,
      neightborModel.id
    );
  }

  findModelElementByIdInProject(elementId: string) {
    return ProjectUseCases.findModelElementByIdInProject(
      this._project,
      elementId
    );
  }

  findModelElementPropertyByIdInProject(propertyId: string) {
    return ProjectUseCases.findModelElementPropertyByIdInProject(
      this._project,
      propertyId
    );
  }

  generateId() {
    return ProjectUseCases.generateId();
  }

  visualizeModel() { }

  //This function updates the selection status of the model
  //elements based on an incoming configuration under the form
  //of a project.
  //It is used when we call the translator from the UI
  updateSelection(projectInResponse: Project, modelSelectedId: string) {
    const modelLookupResult = this.projectManager.updateSelection(
      this._project,
      projectInResponse,
      modelSelectedId
    );
    this.reSelectModel(modelLookupResult);
  }

  //Reset the selection on the currently selected model
  resetModelConfig() {
    const modelLookupResult = this.projectManager.findModel(
      this._project,
      this.getTreeIdItemSelected()
    );
    if (modelLookupResult) {
      this.projectManager.resetSelection(modelLookupResult);
      // We should have the enum available here
      this.reSelectModel(modelLookupResult);
    }
  }

  lookupAndReselectModel() {
    const modelLookupResult = this.projectManager.findModel(
      this._project,
      this.getTreeIdItemSelected()
    );
    if (modelLookupResult) {
      this.reSelectModel(modelLookupResult);
    }
  }

  reSelectModel(modelLookupResult: ModelLookupResult) {
    switch (modelLookupResult.modelType) {
      case "Domain":
        this.modelDomainSelected(
          modelLookupResult.plIdx,
          modelLookupResult.modelIdx
        );
        break;
      case "Application":
        this.modelApplicationSelected(
          modelLookupResult.plIdx,
          modelLookupResult.appIdx,
          modelLookupResult.modelIdx
        );
        break;
      case "Adaptation":
        this.modelAdaptationSelected(
          modelLookupResult.plIdx,
          modelLookupResult.appIdx,
          modelLookupResult.adapIdx,
          modelLookupResult.modelIdx
        );
        break;
      case "ApplicationEng":
        this.modelApplicationEngSelected(
          modelLookupResult.plIdx,
          modelLookupResult.modelIdx
        );
        break;
      default:
        console.error("Unknown model type: " + modelLookupResult.modelType);
        console.error("could not reset model config");
        break;
    }
  }

  getProductLineDomainsList() {
    let list = [
      "Advertising and Marketing",
      "Agriculture",
      "Architecture and Design",
      "Art and Culture",
      "Automotive",
      "Beauty and Wellness",
      "Childcare and Parenting",
      "Construction",
      "Consulting and Professional Services",
      "E-commerce",
      "Education",
      "Energy and Utilities",
      "Environmental Services",
      "Event Planning and Management",
      "Fashion and Apparel",
      "Finance and Banking",
      "Food and Beverage",
      "Gaming and Gambling",
      "Government and Public Sector",
      "Healthcare",
      "Hospitality and Tourism",
      "Insurance",
      "Legal Services",
      "Manufacturing",
      "Media and Entertainment",
      "Non-profit and Social Services",
      "Pharmaceuticals",
      "Photography and Videography",
      "Printing and Publishing",
      "Real Estate",
      "Research and Development",
      "Retail",
      "Security and Surveillance",
      "Software and Web Development",
      "Sports and Recreation",
      "Telecommunications",
      "Transportation and Logistics",
      "Travel and Leisure",
      "Wholesale and Distribution",
      "IoT",
      "IndustrialControlSystems",
      "HealthCare",
      "Communication",
      "Military",
      "WebServices",
      "Transportation",
      "SmartPhones",
      "PublicAdministration",
      "Multi-Domain",
      "Banking",
      "EmergencyServices",
      "Cloud-Provider",
    ];
    return list;
  }

  getProductLineTypesList() {
    let list = ["Software", "System"];
    return list;
  }

  generateName(model: Model, type: string) {
    for (let i = 1; i < 100000000; i++) {
      let name = type + " " + i;
      let element = this.findModelElementByName(model, name);
      if (!element) {
        return name;
      }
    }
    return this.generateId();
  }

  resetConfiguration(model: Model) {
    ProjectUseCases.resetConfiguration(model);
    this.raiseEventUpdateProject(this._project, model.id);
  }

  addStaleVerdictListener(listener: () => void) {
    this.staleVerdictListeners.push(listener);
  }

  // A "not consistent" verdict is only true for the models that were checked:
  // it is erased as soon as the application model or its domain model changes.
  private dropStaleVerdicts() {
    let dropped = false;
    for (const appModel of applicationModels(this._project)) {
      if (!appModel.inconsistent) {
        continue;
      }
      const content = checkedContent(this._project, appModel);
      const checked = this.checkedContents.get(appModel.id);
      if (checked === undefined) {
        // Verdict read from a saved project: true for the models saved with it.
        this.checkedContents.set(appModel.id, content);
      } else if (checked !== content) {
        this.clearVerdict(appModel);
        dropped = true;
      }
    }
    if (dropped) {
      this.staleVerdictListeners.forEach((listener) => listener());
    }
  }

  private clearVerdict(appModel: Model) {
    appModel.inconsistent = false;
    appModel.consistencyError = null;
    this.checkedContents.delete(appModel.id);
  }

  // Checks one application model against its domain model. A verdict is given
  // and recorded only when the solver answers yes or no.
  private async checkApplicationModel(appModelId: string, modelToShow: string): Promise<void> {
    const appModel = this.findModelById(this._project, appModelId);
    if (!appModel) {
      return;
    }
    const name = appModel.name;
    const project = projectToCheck(this._project, appModel);
    if (!project) {
      notify.error(`The consistency of "${name}" could not be checked: its domain model was not found.`, 0);
      return;
    }
    const content = checkedContent(this._project, appModel);
    const result = await runQueryFromModel(
      this,
      TRANSLATOR_QUERY_URL,
      new Query({ solver: "swi", operation: "sat" }),
      sourceModelOf(project, appModel).id,
      project
    );
    const current = this.findModelById(this._project, appModelId);
    if (!current) {
      return;
    }
    if (typeof result !== "boolean") {
      notify.error(`The consistency of "${name}" could not be checked.`, 0);
      return;
    }
    if (checkedContent(this._project, current) !== content) {
      notify.error(`"${name}" or its domain model changed during the check. Run it again.`, 0);
      return;
    }
    if (result) {
      this.clearVerdict(current);
      notify.success(`${name} is consistent with the domain model.`, 0);
    } else {
      current.inconsistent = true;
      current.consistencyError = `${name} is not consistent with the domain model.`;
      this.checkedContents.set(current.id, content);
      notify.error(current.consistencyError, 0);
    }
    this.raiseEventUpdateProject(this._project, modelToShow);
  }

  async solveConsistency(appModel: Model) {
    await this.checkApplicationModel(appModel.id, appModel.id);
  }

  async solveConsistencyForAll(domainModel: Model) {
    const ids = applicationModels(this._project)
      .filter((model) => model.sourceModelIds?.[0] === domainModel.id)
      .map((model) => model.id);
    // One request at a time: the gateway refuses (429) more than three requests
    // to the solver at once from one address.
    for (const id of ids) {
      if (!this.findModelById(this._project, domainModel.id)) {
        // Another project was opened, or the model was deleted meanwhile.
        return;
      }
      await this.checkApplicationModel(id, domainModel.id);
    }
  }

  async getCatalogData(): Promise<Array<{ Property: string; Value: string }>> {
    try {
      const currentLanguage = this.currentLanguage;
      if (!currentLanguage) {
        throw new Error("No modeling language selected");
      }

      // Parsear el abstractSyntax del lenguaje actual
      const abstractSyntax = JSON.parse(currentLanguage.abstractSyntax);

      // Verificar que existen elementos en la sintaxis abstracta
      if (!abstractSyntax || !abstractSyntax.elements) {
        throw new Error("Invalid abstract syntax structure for the selected language");
      }

      // Extraer propiedades de cada elemento
      const catalogData: Array<{ Property: string; Value: string }> = [];
      for (const elementName in abstractSyntax.elements) {
        const element = abstractSyntax.elements[elementName];
        if (element.properties && Array.isArray(element.properties)) {
          for (const property of element.properties) {
            catalogData.push({
              Property: `${elementName} - ${property.name}`,
              Value: property.possibleValues || "N/A",
            });
          }
        }
      }

      return catalogData;
    } catch (error) {
      console.error("Error retrieving catalog data:", error);
      return [];
    }
  }



  checkConsistency(model: Model) {
    if (model.type === 'Application feature tree')
      this.solveConsistency(model);
    else {
      this.solveConsistencyForAll(model);
    }
  }

  formatApplicationConfiguration(appModel: Model) {
    let config = `[${appModel.elements.length}] `;
    config += appModel.elements.map(element => element.name).join(", ")
    return config;
  }

  async copyApplicationConfiguration(appModel: Model) {
    try {
      await navigator.clipboard.writeText(this.formatApplicationConfiguration(appModel));
    } catch (error) {
      console.error("Failed to copy text: ", error);
    }

  }

  async copyDomainConfiguration(domainModel: Model) {
    const appModels = this.project.productLines[0].applicationEngineering.applications.flatMap(app => {
      return app.models.filter(model => model.sourceModelIds && model.sourceModelIds[0] === domainModel.id);
    });
    let configs = ''
    appModels.forEach(async appModel => {
      let config = this.formatApplicationConfiguration(appModel)
      configs += `{${config}} `
    }
    )
    try {
      alert(configs)
      await navigator.clipboard.writeText(configs);
    } catch (error) {
      alert(configs)
      console.error("Failed to copy text: ", error);
    }

  }


  copyModelConfiguration(model: Model) {
    console.log(model);
    if (model.type === 'Application feature tree')
      this.copyApplicationConfiguration(model);
    else {
      this.copyDomainConfiguration(model);
    }
  }
  async drawCoreFeatureTree() {
    const query_object = new Query({
      "solver": "minizinc",
      "operation": "sat",
      "iterate_over": [
        {
          "model_object": "element",
          "object_type": [
            "ConcreteFeature",
            "RootFeature",
            "AbstractFeature"
          ],
          "with_value": 0
        }
      ]
    });
    const result = await runQuery(
      this,
      TRANSLATOR_QUERY_URL,
      query_object,
    );
    if (!Array.isArray(result)) {
      notify.error("The core features could not be computed.", 0);
      return;
    }
    for (const [variable, canBeAbsent] of result) {
      const id = variable.replace("UUID_", "").replaceAll("_", "-");
      const element = this.findModelElementByIdInProject(id);
      if (!element) {
        continue;
      }
      const isCore = !canBeAbsent;
      const existing = element.properties.find((property) => property.name === "Core");
      if (existing) {
        existing.value = isCore;
        element.properties = element.properties.filter(
          (property) => property.name !== "Core" || property === existing
        );
      } else {
        element.properties.push(
          new Property('Core', isCore, "Boolean", null, null, null, false, false, null, null, null, null, null, null, null, null)
        );
      }
    }
    this.raiseEventUpdateProject(this._project, this.getTreeIdItemSelected());
  }

  // COLLABORATIVE FUNCTIONS START***********

  shareProject = (project: string, ToUserEmail: string, role: string) => {
    return this.projectPersistenceUseCases.shareProject(project, ToUserEmail, role);
  }

  removeCollaborator = (projectId: string, collaboratorId: string) => {
    return this.projectPersistenceUseCases.removeCollaborator(projectId, collaboratorId,);
  }

  changeCollaboratorRole = (projectId: string, collaboratorId: string, role: string) => {
    return this.projectPersistenceUseCases.changeCollaboratorRole(projectId, collaboratorId, role,);
  }

  async initUser(): Promise<any> {
    try {
      const user = await this.projectPersistenceUseCases.initUser();
      this.user = user;
    } catch (error) {
      console.error("Error initializing user:", error);
    }
  }

  handleCollaborativeProject(projectId: string, projectInfo: ProjectInformation) {
    return handleCollaborativeProject(projectId, projectInfo);
  }

  observeModelState(projectId: string, modelId: string, callback: (state: any, changes?: any) => void) {
    return observeModelState(projectId, modelId, callback);
  }

  updateModelState(projectId: string, modelId: string, updateFn: (state: any) => void) {
    return updateModelState(projectId, modelId, updateFn);
  }

  getProjectProvider(projectId: string): any {
    return getProjectProvider(projectId);


  }

  createHistoryEvent(historyEvent: ProjectHistory): Promise<any> {
    return this.projectPersistenceUseCases.createHistoryEvent(historyEvent);
  }

  getProjectHistory(projectId: string): Promise<any> {
    return this.projectPersistenceUseCases.getProjectHistory(projectId);
  }

  createProjectAnnotation(annotation: ProjectAnnotation): Promise<any> {
    return this.projectPersistenceUseCases.createProjectAnnotation(annotation);
  }

  getProjectAnnotations(modelId: string): Promise<any> {
    return this.projectPersistenceUseCases.getProjectAnnotations(modelId);
  }

  updateProjectAnnotation(annotationId: string, annotation: ProjectAnnotation): Promise<any> {
    return this.projectPersistenceUseCases.updateProjectAnnotation(annotationId, annotation);
  }

  deleteProjectAnnotation(annotationId: string): Promise<any> {
    return this.projectPersistenceUseCases.deleteProjectAnnotation(annotationId);
  }

  resolveProjectAnnotation(annotationId: string): Promise<any> {
    return this.projectPersistenceUseCases.resolveProjectAnnotation(annotationId);
  }

  unresolveProjectAnnotation(annotationId: string): Promise<any> {
    return this.projectPersistenceUseCases.unresolveProjectAnnotation(annotationId);
  }
}
