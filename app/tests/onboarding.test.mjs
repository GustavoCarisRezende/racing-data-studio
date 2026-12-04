import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  initialTutorialState, readTutorialStatus, tutorialCornerRadii, tutorialShields, tutorialReducer, tutorialStorage,
  writeTutorialStatus, TUTORIAL_STORAGE_KEY, TUTORIAL_VERSION,
} from '../src/onboarding.ts';

test('tutorial starts only for an eligible visit and records completion separately from app data', () => {
  const storage = new Map();
  const adapter = { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  assert.equal(readTutorialStatus(adapter), 'eligible');
  writeTutorialStatus(adapter, 'completed');
  assert.equal(TUTORIAL_VERSION, 2);
  assert.deepEqual(JSON.parse(storage.get(TUTORIAL_STORAGE_KEY)), { version: 2, status: 'completed' });
  assert.equal(readTutorialStatus(adapter), 'completed');
  writeTutorialStatus(adapter, 'skipped');
  assert.equal(readTutorialStatus(adapter), 'skipped');
  assert.equal(readTutorialStatus({ getItem: () => '{"version":0,"status":"completed"}' }), 'eligible');
  assert.equal(readTutorialStatus({ getItem: () => '{"version":1,"status":"completed"}' }), 'eligible', 'people who finished the old tour see the new layout once');
});

test('unavailable storage does not prevent onboarding or reducer transitions', () => {
  assert.doesNotThrow(() => tutorialStorage());
  assert.equal(readTutorialStatus({ getItem: () => { throw new Error('blocked'); } }), 'eligible');
  assert.doesNotThrow(() => writeTutorialStatus({ setItem: () => { throw new Error('blocked'); } }, 'skipped'));
  assert.deepEqual(initialTutorialState, { step: null, status: 'idle' });
  let state = tutorialReducer(initialTutorialState, { type: 'start' });
  assert.deepEqual(state, { step: 'welcome', status: 'active' });
  state = tutorialReducer(state, { type: 'advance', step: 'data-tab' });
  assert.equal(state.step, 'data-tab');
  state = tutorialReducer(state, { type: 'skip' });
  assert.deepEqual(state, { step: null, status: 'skipped' });
});

test('spotlight geometry follows asymmetric elliptical computed corners and keeps the opening rounded', () => {
  const computed = {
    borderTopLeftRadius: '12px 6px',
    borderTopRightRadius: '20% 25%',
    borderBottomRightRadius: '3px',
    borderBottomLeftRadius: '0px',
  };
  const radii = tutorialCornerRadii(computed, 100, 40, 4);
  assert.deepEqual(radii, {
    topLeft: [16, 10],
    topRight: [24, 14],
    bottomRight: [7, 7],
    bottomLeft: [0, 0],
  });
  const shields = tutorialShields({ top: 30, left: 40, width: 100, height: 50 }, 320, 200, radii);
  assert.equal(shields[0].borderBottomRightRadius, '16px 10px');
  assert.equal(shields[2].borderBottomLeftRadius, '24px 14px');
  assert.equal(shields[5].borderTopLeftRadius, '7px 7px');
  assert.equal(shields[6].left, 0);
  assert.equal(shields[6].width, 40);
  assert.equal(shields[7].left, 140);
});

test('app wiring: tour targets exist in the real screens and every step has PT/EN copy', async () => {
  const main = await readFile(new URL('../src/main.tsx', import.meta.url), 'utf8');
  const f1 = await readFile(new URL('../src/categories/f1/index.tsx', import.meta.url), 'utf8');
  const home = await readFile(new URL('../src/categories/f1/home-view.tsx', import.meta.url), 'utf8');
  const data = await readFile(new URL('../src/categories/f1/data-view.tsx', import.meta.url), 'utf8');
  const analysis = await readFile(new URL('../src/categories/f1/analysis-screen.tsx', import.meta.url), 'utf8');
  const picker = await readFile(new URL('../src/categories/f1/sync-year-picker.tsx', import.meta.url), 'utf8');
  const tour = await readFile(new URL('../src/onboarding-tour.tsx', import.meta.url), 'utf8');
  assert.match(main, /readTutorialStatus\(tutorialStorage\(\)\)/);
  assert.match(main, /data-tutorial-target=\{`category-\$\{category\.id\}`\}/);
  assert.match(main, /setQuery\(''\).*dispatchTutorial\(\{ type: 'start' \}\)/);
  assert.match(main, /t\('howToUse'\)/);
  assert.match(f1, /data-tutorial-target=\{`f1-\$\{item\}-tab`\}/);
  assert.match(f1, /data: \['data-tab', 'data-content'\], events: \['events-tab', 'events-content'\], analysis: \['analysis-tab', 'presets'\]/);
  assert.match(f1, /data-tutorial-target="f1-events"/);
  assert.match(home, /registerTarget\?\.\('f1-home', element\)/);
  assert.match(home, /data-tutorial-target="f1-home-import"/);
  assert.match(picker, /data-tutorial-target="f1-sync-run"/);
  assert.match(data, /tutorial\?\.step === 'data-content'/);
  assert.match(analysis, /tutorialTargets=\{onTutorialTarget\}/);
  assert.match(analysis, /onDirtyChange: tutorial\?\.onDirtyChange/);
  const steps = ['welcome', 'category', 'home', 'data-tab', 'data-content', 'events-tab', 'events-content', 'analysis-tab', 'presets', 'filters', 'chart-types', 'config-toggle', 'save', 'finish'];
  for (const step of steps) assert.match(tour, new RegExp(`(^|\\s)'?${step}'?: \\{ (target: '[^']+', )?en: \\[`, 'm'), step);
  assert.match(tour, /tutorial-skip-fixed/);
  assert.match(tour, /tutorial-shield/);
  assert.match(tour, /scrollIntoView/);
});
