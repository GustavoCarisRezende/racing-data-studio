import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const requireFromPackages = createRequire(new URL('../../packages/package.json', import.meta.url));
const { JSDOM } = requireFromPackages('jsdom');
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let vite, shell, home, dom;

before(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  for (const name of ['window', 'document', 'navigator', 'localStorage']) Object.defineProperty(globalThis, name, { configurable: true, value: name === 'window' ? dom.window : dom.window[name] });
  vite = await createServer({ configFile: path.join(appRoot, 'vite.config.ts'), server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' });
  shell = await vite.ssrLoadModule('/src/main.tsx');
  home = await vite.ssrLoadModule('/src/categories/f1/home-view.tsx');
});
after(async () => { dom?.window.close(); await vite?.close(); });

test('the chosen language is remembered; otherwise the system language decides', () => {
  localStorage.clear();
  const expected = navigator.language.toLowerCase().startsWith('pt') ? 'pt-BR' : 'en-US';
  assert.equal(shell.initialLocale(), expected);
  localStorage.setItem('racing-data-studio.locale', 'pt-BR');
  assert.equal(shell.initialLocale(), 'pt-BR');
  localStorage.setItem('racing-data-studio.locale', 'xx');
  assert.equal(shell.initialLocale(), expected, 'unknown saved values are ignored');
});

test('routes live in the URL hash and only accept known categories and sections', () => {
  assert.deepEqual(shell.parseRoute(''), { category: null });
  assert.deepEqual(shell.parseRoute('#/'), { category: null });
  assert.deepEqual(shell.parseRoute('#/f1'), { category: 'f1' });
  assert.deepEqual(shell.parseRoute('#/f1/analysis'), { category: 'f1', section: 'analysis' });
  assert.deepEqual(shell.parseRoute('#/f1/unknown'), { category: 'f1' });
  assert.deepEqual(shell.parseRoute('#/nascar/home'), { category: null });
  assert.equal(shell.routeHash({ category: 'f1', section: 'data' }), '#/f1/data');
  assert.equal(shell.routeHash({ category: null }), '#/');
});

test('Home summary: latest event, winner, leaders and missing past results (not official standings)', () => {
  const result = (round, type, driverId, position, points, team = 'Team') => ({ round, type, result: { Driver: { driverId, givenName: driverId.toUpperCase(), familyName: 'X' }, Constructor: { name: team }, positionText: position, points } });
  const details = {
    calendar: [{ round: '1', raceName: 'One', date: '2026-03-01' }, { round: '2', raceName: 'Two', date: '2026-03-08' }, { round: '3', raceName: 'Three', date: '2026-03-15' }, { round: '4', raceName: 'Future', date: '2099-01-01' }],
    results: [result('1', 'results', 'a', '1', '25'), result('1', 'results', 'b', '2', '18'), result('2', 'results', 'b', '1', '25'), result('2', 'sprint', 'a', '1', '8'), result('2', 'results', 'a', 'R', '0')],
  };
  const summary = home.summarizeSeason(details, Date.parse('2026-04-01T00:00:00Z'));
  assert.equal(summary.events, 4);
  assert.equal(summary.eventsWithResults, 2);
  assert.equal(summary.latest.raceName, 'Two');
  assert.equal(summary.winner.result.Driver.driverId, 'b');
  assert.deepEqual(summary.leaders.map(l => [l.name, l.points]), [['B X', 43], ['A X', 33]]);
  assert.equal(summary.missing, 1, 'round 3 is past and has no results; the future round is not counted');
});
