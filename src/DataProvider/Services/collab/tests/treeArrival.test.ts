// The real services together: Yjs and the network are replaced.
jest.mock('yjs', () => {
  const mocks = require('./mocks');
  return { Doc: mocks.MockYDoc, Map: mocks.MockYMap };
});
const mockProviders: any[] = [];
jest.mock('y-websocket', () => ({
  WebsocketProvider: function () {
    const states = new Map<number, any>([[1, {}]]);
    const provider = {
      synced: false, wsconnected: true, on: () => {}, disconnect: () => {}, states,
      awareness: {
        getStates: () => states,
        setLocalStateField: (key: string, value: any) => states.set(1, { ...states.get(1), [key]: value })
      }
    };
    mockProviders.push(provider);
    return provider;
  }
}));

import * as Y from 'yjs';
import {
  getProjectState, isAloneInProject, isAloneInSyncedProject, removeProjectDoc, setupProjectSync, waitForProjectSync
} from '../collaborationService';
import tree from '../treeCollaborationService';

const service = (name: string) => ({
  getProject: () => ({
    productLines: [{ id: 'pl1', name: 'PL', domainEngineering: { models: [{ id: 'm1', name }] } }]
  })
});
const sharedName = () => tree.getExistingTreeState().productLines[0].models[0].name;

describe('arrival in a collaborative project', () => {
  let provider: any;

  beforeEach(async () => {
    process.env.REACT_APP_WEBSOCKET_URL = 'ws://test';
    await setupProjectSync('p1');
    provider = mockProviders[mockProviders.length - 1];
  });
  afterEach(() => {
    tree.cleanup();
    removeProjectDoc('p1');
  });

  it('declares the presence of the client, so that others count it', () => {
    expect(provider.states.get(1)).toEqual({ present: true });
    expect(isAloneInProject('p1')).toBe(true);
    provider.states.set(2, { present: true });
    expect(isAloneInProject('p1')).toBe(false);
  });

  it('requires a connected and synced room before reporting alone for autosave', () => {
    expect(isAloneInSyncedProject('p1')).toBe(false);
    provider.synced = true;
    expect(isAloneInSyncedProject('p1')).toBe(true);
    provider.wsconnected = false;
    expect(isAloneInSyncedProject('p1')).toBe(false);
    provider.wsconnected = true;
    provider.states.set(2, { present: true });
    expect(isAloneInSyncedProject('p1')).toBe(false);
    provider.states.delete(2);
    expect(isAloneInSyncedProject('p1')).toBe(true);
  });

  it('waits for the room, and gives up after the delay', async () => {
    expect(await waitForProjectSync('p1', 150)).toBe(false);
    setTimeout(() => { provider.synced = true; }, 120);
    expect(await waitForProjectSync('p1', 2000)).toBe(true);
    expect(await waitForProjectSync('unknown', 150)).toBe(false);
  });

  it('shares a rename with someone who arrives later', async () => {
    await tree.initializeTreeSync('p1');
    tree.syncCurrentProjectState(service('Old'));
    tree.syncEditItemOperation({ id: 'm1', itemType: 'model', oldName: 'Old', newName: 'New' }, service('New'));
    expect(sharedName()).toBe('New');
  });

  it('replaces what a former session left, tree and model content', async () => {
    await tree.initializeTreeSync('p1');
    tree.syncAddModelOperation({ id: 'm1' }, service('Left over'));
    const state = getProjectState('p1')!;
    const content = new Y.Map<any>();
    state.set('model_m1', content);
    content.set('data', { elements: [{ id: 'e' }] });
    expect(tree.getSharedModelContent('m1')).toEqual({ elements: [{ id: 'e' }] });

    tree.resetSharedState(service('From the server'));

    expect(sharedName()).toBe('From the server');
    expect(tree.getSharedModelContent('m1')).toBeUndefined();
    expect(Object.keys((state.get('treeState') as Y.Map<any>).toJSON())).toEqual(['currentState']);
  });
});
