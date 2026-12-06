import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { tutorialReducer } from '../src/onboarding.ts';

const requireFromPackages = createRequire(new URL('../../packages/package.json', import.meta.url));
const { JSDOM } = requireFromPackages('jsdom');
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let vite, React, act, createRoot, OnboardingTour, RestartConfirmation, F1, dom;

before(async () => {
  globalThis.isTauri = true;
  vite = await createServer({ configFile: path.join(appRoot, 'vite.config.ts'), server: { middlewareMode: true }, appType: 'custom' });
  ({ OnboardingTour } = await vite.ssrLoadModule('/src/onboarding-tour.tsx'));
  ({ RestartConfirmation } = await vite.ssrLoadModule('/src/restart-confirmation.tsx'));
  ({ f1: F1 } = await vite.ssrLoadModule('/src/categories/f1/index.tsx'));
  dom = new JSDOM('<!doctype html><html><body><main id="root"></main></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  dom.window.isTauri = true;
  for (const name of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLDialogElement', 'MutationObserver', 'Event', 'MouseEvent', 'KeyboardEvent', 'navigator']) {
    Object.defineProperty(globalThis, name, { configurable: true, value: name === 'window' ? dom.window : name === 'document' ? dom.window.document : name === 'navigator' ? dom.window.navigator : dom.window[name] });
  }
  globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  dom.window.HTMLElement.prototype.scrollIntoView = function () { this.dataset.scrolledIntoView = 'true'; };
  dom.window.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ top: 40, left: 50, right: 210, bottom: 80, width: 160, height: 40 }] : []; };
  dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
    return { top: 40, left: 50, right: 210, bottom: 80, width: 160, height: 40, x: 50, y: 40, toJSON() {} };
  };
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  dom.window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.isTauri = true;
  React = await import('react');
  ({ createRoot } = await import('react-dom/client'));
  ({ act } = React);
});

after(async () => { dom?.window.close(); await vite?.close(); });

const labels = {
  f1Heading: 'Formula 1', sandbox: 'Sandbox', sandboxIntro: 'Explore imported seasons and reported results.', explore: 'Explore events', manageSync: 'Manage synchronizations',
  manageSnapshots: 'Manage snapshots', dataSource: 'Data source', f1Tabs: 'Formula 1 sections',
  season: 'Season', searchYear: 'Search years', selectYear: 'Select a matching year',
  importSeason: 'Import', updateSeason: 'Update', imported: 'Imported', notImported: 'Not imported',
  importing: 'Importing', updating: 'Updating', lastImport: 'Last stored snapshot',
  loading: 'Loading', futureNotice: 'Future seasons may be incomplete.', catalog: 'Loading catalog',
  fallbackNotice: 'Fallback catalog', phaseStarting: 'Starting', phaseRaces: 'Races',
  phaseResults: 'Results', phaseSprint: 'Sprint', phaseSaving: 'Saving', offset: 'records',
  syncError: 'Synchronization failed', noSnapshots: 'No snapshots', snapshotHelpTitle: 'Snapshot help',
  noLocal: 'No local snapshot', sourceNotice: 'Jolpica F1 source and license notice',
  sourceTerms: 'Source terms', noYears: 'No years', onlyMissingSeasons: 'Only missing',
  missingSeasonsUnavailable: 'Unavailable', restore: 'Restore', cancel: 'Cancel',
  copyError: 'Copy failed', activateError: 'Activation failed', restoreError: 'Restore failed',
  retryDetails: 'Details', snapshotName: 'Name', renameSnapshot: 'Rename', deleteSnapshot: 'Delete',
  activeSnapshot: 'Active', sourceDataAt: 'Source date', copySuccess: 'Copies',
  deleteSnapshotConfirm: 'Delete?', restoreConfirm: 'Restore?', dismiss: 'Dismiss',
};

function makeActualF1({ existing = false, syncOutcomes = ['success'] } = {}) {
  const mount = document.querySelector('#root');
  mount.replaceChildren();
  const root = createRoot(mount);
  const calls = [];
  const current = new Date().getFullYear();
  const local = existing ? [{ year: current - 2, importedAt: `${current - 2}-12-01T00:00:00Z`, dataAt: `${current - 2}-12-01T00:00:00Z` }] : [];
  let syncCount = 0;
  const internals = {
    invoke: async (command, args = {}) => {
      calls.push([command, args]);
      if (command === 'f1_local_seasons') return local.map((entry) => ({ ...entry }));
      if (command === 'f1_remote_seasons') return [current, current - 1, current - 2];
      if (command === 'f1_sync_status') return null;
      if (command === 'f1_snapshots') return [];
      if (command === 'f1_season_details') return new Promise(() => {});
      if (command === 'f1_sync') {
        const outcome = syncOutcomes[syncCount++];
        if (outcome !== 'success') throw new Error('network unavailable');
        local.splice(0, local.length, { year: args.year, importedAt: `${args.year}-12-01T00:00:00Z`, dataAt: `${args.year}-12-01T00:00:00Z` });
        return undefined;
      }
      throw new Error(`Unexpected command ${command}`);
    },
  };
  dom.window.__TAURI_INTERNALS__ = internals;
  globalThis.__TAURI_INTERNALS__ = internals;
  function Harness() {
    const [state, setState] = React.useState({ step: 'welcome', status: 'active' });
    const [active, setActive] = React.useState(false);
    const [hasSnapshots, setHasSnapshots] = React.useState(false);
    const onStep = React.useCallback((step) => setState((previous) => tutorialReducer(previous, { type: 'advance', step })), []);
    const onLocalSnapshotsChange = React.useCallback(setHasSnapshots, []);
    const tutorial = { step: state.step, onStep, onTarget: () => {}, onLocalSnapshotsChange, hasLocalSnapshots: hasSnapshots };
    const card = !active && React.createElement('button', {
      type: 'button', 'data-tutorial-target': 'category-f1',
      onClick: () => { setActive(true); onStep('home'); },
    }, 'Formula 1');
    return React.createElement(React.Fragment, null,
      card || React.createElement(F1.Screen, { t: (key) => labels[key] ?? key, locale: 'en-US', tutorial }),
      React.createElement(OnboardingTour, {
        state, locale: 'en-US', dispatch: (action) => setState((previous) => tutorialReducer(previous, action)),
        hasLocalSnapshots: hasSnapshots,
        targetElement: (target) => document.querySelector(`[data-tutorial-target="${target}"]`),
      }));
  }
  act(() => root.render(React.createElement(Harness)));
  return {
    mount, calls,
    cleanup: () => act(() => root.unmount()),
    async flush() { await act(async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); }); },
    async click(selector) {
      const element = mount.querySelector(selector);
      assert.ok(element, `missing ${selector}`);
      await act(async () => { element.dispatchEvent(new MouseEvent('click', { bubbles: true })); for (let i = 0; i < 6; i += 1) await Promise.resolve(); });
    },
    async next() {
      const element = [...mount.querySelectorAll('.tutorial-actions button:not(:disabled)')].at(-1);
      assert.ok(element, `no enabled tour action at ${mount.querySelector('#tutorial-title')?.textContent}`);
      await act(async () => { element.dispatchEvent(new MouseEvent('click', { bubbles: true })); for (let i = 0; i < 6; i += 1) await Promise.resolve(); });
    },
    title: () => mount.querySelector('#tutorial-title')?.textContent,
  };
}

function makeTour() {
  const mount = document.querySelector('#root');
  mount.replaceChildren();
  const root = createRoot(mount);
  function Harness() {
    const [state, setState] = React.useState({ step: 'welcome', status: 'active' });
    const [view, setView] = React.useState('categories');
    const dispatch = (action) => setState((previous) => tutorialReducer(previous, action));
    const step = (next) => dispatch({ type: 'advance', step: next });
    const tab = (name, nextStep) => React.createElement('button', {
      type: 'button', 'data-tutorial-target': `f1-${name}-tab`,
      onClick: () => { setView(name); if (state.step === `${name}-tab`) step(nextStep); },
    }, `${name} tab`);
    const category = React.createElement('button', {
      type: 'button', 'data-tutorial-target': 'category-f1',
      onClick: () => { setView('home'); if (state.step === 'category') step('home'); },
    }, 'Formula 1');
    const target = (name) => React.createElement('div', { 'data-tutorial-target': name }, name);
    const controls = view === 'categories' ? category : React.createElement(React.Fragment, null,
      tab('home', 'home'), tab('data', 'data-content'), tab('events', 'events-content'), tab('analysis', 'presets'),
      view === 'home' && target('f1-home'),
      view === 'data' && React.createElement('button', { type: 'button', 'data-tutorial-target': 'f1-sync-run' }, 'Import'),
      view === 'events' && target('f1-events'),
      view === 'analysis' && React.createElement(React.Fragment, null, target('presets'), target('filters'), target('chart-types'), target('config-toggle'), target('save')));
    return React.createElement(React.Fragment, null,
      React.createElement('main', null, controls),
      React.createElement(OnboardingTour, { state, locale: 'en-US', dispatch, hasLocalSnapshots: true, targetElement: (name) => document.querySelector(`[data-tutorial-target="${name}"]`) }));
  }
  act(() => root.render(React.createElement(Harness)));
  return {
    mount,
    cleanup: () => act(() => root.unmount()),
    click(selector) { const element = mount.querySelector(selector); assert.ok(element, `missing ${selector}`); act(() => element.dispatchEvent(new MouseEvent('click', { bubbles: true }))); },
    next() {
      const element = [...mount.querySelectorAll('.tutorial-actions button:not(:disabled)')].at(-1);
      assert.ok(element, `no enabled tour action at ${mount.querySelector('#tutorial-title')?.textContent}`);
      act(() => element.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    },
    title: () => mount.querySelector('#tutorial-title')?.textContent,
    stepLabel: () => mount.querySelector('.tutorial-card-head span')?.textContent,
  };
}

test('the tour has 14 steps and waits for real clicks on the category and on each section tab', () => {
  const ui = makeTour();
  try {
    assert.match(ui.title(), /Welcome/);
    assert.equal(ui.stepLabel(), 'Step 1 of 14');
    ui.next();
    assert.match(ui.title(), /Choose a category/);
    assert.equal(ui.mount.querySelector('[data-tutorial-target="category-f1"]').getAttribute('aria-describedby'), 'tutorial-copy');
    assert.equal(ui.mount.querySelector('[data-tutorial-target="category-f1"]').dataset.scrolledIntoView, 'true');
    assert.equal(ui.mount.querySelector('.tutorial-actions').textContent.includes('Next'), false, 'gates have no Next button');
    ui.click('[data-tutorial-target="category-f1"]');
    assert.equal(ui.title(), 'Home');
    ui.next();
    assert.equal(ui.title(), 'Your data');
    ui.click('[data-tutorial-target="f1-data-tab"]');
    assert.equal(ui.title(), 'Import only when you choose');
    ui.next();
    assert.equal(ui.title(), 'Events');
    ui.click('[data-tutorial-target="f1-events-tab"]');
    assert.equal(ui.title(), 'Calendar and results');
    ui.next();
    ui.click('[data-tutorial-target="f1-analysis-tab"]');
    assert.equal(ui.title(), 'Start from a question');
    for (const expected of ['Filters', 'Chart type', 'Settings', 'Save and export', 'You are ready']) { ui.next(); assert.equal(ui.title(), expected); }
    assert.equal(ui.stepLabel(), 'Step 14 of 14');
  } finally { ui.cleanup(); }
});

test('actual F1 screen: first run suggests the one-click import; the tour itself never imports', async () => {
  const ui = makeActualF1();
  try {
    await ui.flush();
    await ui.next();
    await ui.click('[data-tutorial-target="category-f1"]');
    await ui.flush();
    assert.equal(ui.title(), 'Start here');
    assert.ok(ui.mount.querySelector('[data-tutorial-target="f1-home-import"]'));
    await ui.next();
    assert.equal(ui.title(), 'Your data');
    await ui.click('[data-tutorial-target="f1-data-tab"]');
    await ui.flush();
    assert.equal(ui.title(), 'Import only when you choose');
    assert.ok(ui.mount.querySelector('[data-tutorial-target="f1-sync-run"]'));
    assert.equal(ui.calls.filter(([command]) => command === 'f1_sync').length, 0);
  } finally { ui.cleanup(); }
});

test('actual F1 screen with existing data opens on Home without launching another import', async () => {
  const ui = makeActualF1({ existing: true });
  try {
    await ui.flush();
    await ui.next();
    await ui.click('[data-tutorial-target="category-f1"]');
    await ui.flush();
    assert.equal(ui.title(), 'Home');
    assert.ok(ui.mount.querySelector('.f1-home-grid'));
    assert.equal(ui.calls.filter(([command]) => command === 'f1_sync').length, 0);
  } finally { ui.cleanup(); }
});

test('Home imports the suggested season with one click, shows failures and allows a retry', async () => {
  const ui = makeActualF1({ syncOutcomes: ['failure', 'success'] });
  try {
    await ui.flush();
    await ui.next();
    await ui.click('[data-tutorial-target="category-f1"]');
    await ui.flush();
    await ui.click('[data-tutorial-target="f1-home-import"]');
    await ui.flush();
    assert.match(ui.mount.textContent, /Synchronization failed/);
    await ui.click('[data-tutorial-target="f1-home-import"]');
    await ui.flush(); await ui.flush();
    const syncCalls = ui.calls.filter(([command]) => command === 'f1_sync');
    assert.deepEqual(syncCalls.map(([, args]) => args.year), [new Date().getFullYear() - 1, new Date().getFullYear() - 1]);
    assert.ok(ui.mount.querySelector('.f1-home-grid'), 'after importing, Home shows the season summary');
  } finally { ui.cleanup(); }
});

test('container tutorial targets can receive keyboard focus and recover their original attributes', () => {
  const mount = document.querySelector('#root');
  mount.replaceChildren();
  const target = document.createElement('section');
  document.body.append(target);
  const root = createRoot(mount);
  const getTarget = () => target;
  act(() => root.render(React.createElement(OnboardingTour, {
    state: { step: 'filters', status: 'active' }, locale: 'en-US',
    dispatch() {}, targetElement: getTarget,
  })));
  try {
    assert.equal(target.getAttribute('tabindex'), '-1');
    const focus = [...mount.querySelectorAll('button')].find(button => button.textContent === 'Focus control');
    act(() => focus.click());
    assert.ok(document.activeElement === target);
  } finally {
    act(() => root.unmount());
    assert.equal(target.hasAttribute('tabindex'), false);
    assert.equal(target.hasAttribute('aria-describedby'), false);
    target.remove();
  }
});

test('real tour overlay uses mocked computed asymmetric target radii in its spotlight and shields', () => {
  const mount = document.querySelector('#root');
  mount.replaceChildren();
  const target = document.createElement('button');
  target.dataset.tutorialTarget = 'category-f1';
  target.textContent = 'Formula 1';
  document.body.append(target);
  const root = createRoot(mount);
  const originalGetComputedStyle = dom.window.getComputedStyle;
  dom.window.getComputedStyle = (element) => element === target
    ? {
        borderTopLeftRadius: '12px 6px',
        borderTopRightRadius: '20px 10px',
        borderBottomRightRadius: '4px 2px',
        borderBottomLeftRadius: '0px',
      }
    : originalGetComputedStyle.call(dom.window, element);
  act(() => root.render(React.createElement(OnboardingTour, {
    state: { step: 'category', status: 'active' }, locale: 'en-US', dispatch() {},
  })));
  try {
    const spotlight = mount.querySelector('.tutorial-spotlight');
    assert.equal(spotlight.style.borderTopLeftRadius, '16px 10px');
    assert.equal(spotlight.style.borderTopRightRadius, '24px 14px');
    const shields = [...mount.querySelectorAll('.tutorial-shield')];
    assert.equal(shields[0].style.borderBottomRightRadius, '16px 10px');
    assert.equal(shields[2].style.borderBottomLeftRadius, '24px 14px');
    assert.equal(target.getAttribute('aria-describedby'), 'tutorial-copy');
  } finally {
    act(() => root.unmount());
    dom.window.getComputedStyle = originalGetComputedStyle;
    target.remove();
  }
});

test('a missing tutorial target centers an explanatory continue action instead of deadlocking', () => {
  const mount = document.querySelector('#root');
  mount.replaceChildren();
  const root = createRoot(mount);
  function Harness() {
    const [state, setState] = React.useState({ step: 'data-tab', status: 'active' });
    return React.createElement(OnboardingTour, {
      state, locale: 'en-US', dispatch: (action) => setState((previous) => tutorialReducer(previous, action)),
      targetElement: () => null,
      onMissingTarget: (step) => setState({ step: step === 'data-tab' ? 'data-content' : 'finish', status: 'active' }),
    });
  }
  act(() => root.render(React.createElement(Harness)));
  try {
    assert.match(mount.textContent, /not available on this screen/);
    const next = [...mount.querySelectorAll('.tutorial-actions button:not(:disabled)')].at(-1);
    act(() => next.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    assert.match(mount.querySelector('#tutorial-title').textContent, /Import only when you choose/);
  } finally { act(() => root.unmount()); }
});

test('restart confirmation exposes Restart before Cancel in DOM and invokes the selected action', () => {
  const mount = document.querySelector('#root');
  mount.replaceChildren();
  const root = createRoot(mount);
  const calls = [];
  function Harness() {
    const [open, setOpen] = React.useState(true);
    return React.createElement(React.Fragment, null,
      React.createElement('button', { type: 'button', id: 'reopen', onClick: () => setOpen(true) }, 'Reopen'),
      React.createElement(RestartConfirmation, {
        open, locale: 'pt-BR',
        onCancel: () => { calls.push('cancel'); setOpen(false); },
        onConfirm: () => { calls.push('restart'); setOpen(false); },
      }));
  }
  act(() => root.render(React.createElement(Harness)));
  try {
    const buttons = [...mount.querySelectorAll('.restart-dialog button')];
    assert.deepEqual(buttons.map((button) => button.textContent), ['Cancelar', 'Reiniciar tour']);
    act(() => buttons[0].dispatchEvent(new MouseEvent('click', { bubbles: true })));
    assert.deepEqual(calls, ['cancel']);
    assert.equal(mount.querySelector('.restart-dialog').open, false);
    act(() => mount.querySelector('#reopen').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    const restart = [...mount.querySelectorAll('.restart-dialog button')][1];
    act(() => restart.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    assert.deepEqual(calls, ['cancel', 'restart']);
  } finally { act(() => root.unmount()); }
});
