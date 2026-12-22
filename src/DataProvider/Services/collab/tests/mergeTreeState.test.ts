import { mergeTreeState } from '../mergeTreeState';

const model = (id: string, name: string, extra = {}) => ({
  id, name, type: 'Feature model', languageId: '1',
  elements: [{ id: `${id}-e` }], relationships: [], sourceModelIds: ['s1'], ...extra
});

const loadedProject = (): any => ({
  id: 'p1',
  productLines: [{
    id: 'pl1', name: 'PL', type: 'System', domain: 'Retail',
    scope: { models: [] },
    domainEngineering: { models: [model('m1', 'Domain')] },
    applicationEngineering: {
      models: [],
      applications: [{
        id: 'a1', name: 'App', models: [model('am1', 'App model')],
        adaptations: [{ id: 'ad1', name: 'Adapt', models: [model('dm1', 'Adapt model')] }]
      }]
    }
  }]
});

const shared = (over: any = {}) => ({
  productLines: [{
    id: 'pl1', name: 'PL', type: 'System', domain: 'Retail',
    applications: [{ id: 'a1', name: 'App', adaptations: [{ id: 'ad1', name: 'Adapt' }] }],
    models: [{ id: 'm1', name: 'Domain', type: 'domainEngineering', languageId: '1', languageName: 'Feature model' }],
    ...over
  }]
});

describe('mergeTreeState', () => {
  it('leaves the project as loaded when the room shows the same tree', () => {
    const project = loadedProject();
    mergeTreeState(project, shared());
    expect(project).toEqual(loadedProject());
  });

  it('keeps the models of applications and adaptations, and their object', () => {
    const project = loadedProject();
    const application = project.productLines[0].applicationEngineering.applications[0];
    mergeTreeState(project, shared());
    const after = project.productLines[0].applicationEngineering.applications[0];
    expect(after).toBe(application);
    expect(after.models).toHaveLength(1);
    expect(after.adaptations[0].models).toHaveLength(1);
  });

  it('never removes what the room does not list', () => {
    const project = loadedProject();
    mergeTreeState(project, shared({ models: [], applications: [] }));
    mergeTreeState(project, { productLines: [] });
    mergeTreeState(project, null);
    expect(project).toEqual(loadedProject());
  });

  it('takes the shared name and keeps every other field', () => {
    const project = loadedProject();
    const state = shared();
    state.productLines[0].models[0].name = 'Renamed';
    mergeTreeState(project, state);
    expect(project.productLines[0].domainEngineering.models).toEqual([model('m1', 'Renamed')]);
  });

  it('adds a model that only the room has, with a copy of its content', () => {
    const project = loadedProject();
    const state = shared();
    state.productLines[0].models.push(
      { id: 'm2', name: 'New', type: 'domainEngineering', languageId: '1', languageName: 'Feature model' }
    );
    const content = { elements: [{ id: 'e2' }], relationships: [{ id: 'r2' }] };
    mergeTreeState(project, state, (id) => (id === 'm2' ? content : undefined));
    const added = project.productLines[0].domainEngineering.models[1];
    expect(added).toMatchObject({ id: 'm2', name: 'New', type: 'Feature model', languageId: '1', ...content });
    expect(added.elements).not.toBe(content.elements);
  });

  it('skips a model of an unknown section', () => {
    const project = loadedProject();
    mergeTreeState(project, shared({ models: [{ id: 'x', name: 'X', type: 'other' }] }));
    expect(project).toEqual(loadedProject());
  });

  it('adds a product line, an application and an adaptation, only once', () => {
    const project = loadedProject();
    const state: any = shared();
    state.productLines[0].applications[0].adaptations.push({ id: 'ad2', name: 'Adapt 2' });
    state.productLines[0].applications.push({ id: 'a2', name: 'App 2', adaptations: [] });
    state.productLines.push({ id: 'pl2', name: 'PL 2', type: 'Software', domain: 'Web', applications: [], models: [] });
    mergeTreeState(project, state);
    mergeTreeState(project, state);
    expect(project.productLines.map((pl: any) => pl.id)).toEqual(['pl1', 'pl2']);
    const apps = project.productLines[0].applicationEngineering.applications;
    expect(apps.map((a: any) => a.id)).toEqual(['a1', 'a2']);
    expect(apps[0].adaptations.map((a: any) => a.id)).toEqual(['ad1', 'ad2']);
  });
});
