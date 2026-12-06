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

test('Home summary: latest race, podium, next race, summed points and missing past results', () => {
  const result = (round, type, driverId, position, points, team = 'Team') => ({ round, type, result: { Driver: { driverId, givenName: driverId.toUpperCase(), familyName: 'X' }, Constructor: { name: team }, positionText: position, points } });
  const details = {
    calendar: [{ round: '1', raceName: 'One', date: '2026-03-01' }, { round: '2', raceName: 'Two', date: '2026-03-08' }, { round: '3', raceName: 'Three', date: '2026-03-15' }, { round: '4', raceName: 'Future', date: '2099-01-01' }],
    results: [result('1', 'results', 'a', '1', '25'), result('1', 'results', 'b', '2', '18'), result('2', 'results', 'b', '1', '25'), result('2', 'sprint', 'a', '1', '8'), result('2', 'results', 'a', 'R', '0')],
  };
  const summary = home.summarizeSeason(details, Date.parse('2026-04-01T00:00:00Z'));
  assert.equal(summary.events, 4);
  assert.equal(summary.eventsWithResults, 2);
  assert.equal(summary.latest.raceName, 'Two');
  assert.deepEqual(summary.topTen.map(row => row.result.Driver.driverId), ['b'], 'retired drivers are not listed');
  assert.deepEqual(summary.highlights.wins, { count: 1, names: ['A X', 'B X'] }, 'ties keep every name');
  assert.equal(summary.highlights.winners, 2);
  assert.equal(summary.awaiting.raceName, 'Three', 'past race still without a result');
  assert.deepEqual(summary.drivers.map(l => [l.position, l.name, l.wins, l.points]), [['1', 'B X', 1, 43], ['2', 'A X', 1, 33]], 'sprint wins do not count as race wins');
  assert.deepEqual(summary.teams.map(l => [l.name, l.points]), [['Team', 76]]);
  assert.deepEqual(summary.rounds.map(r => r.winner?.Driver.driverId), ['a', 'b', undefined, undefined]);
  assert.equal(summary.next.raceName, 'Future');
  assert.equal(summary.finished, false);
  assert.equal(summary.missing, 1, 'round 3 is past and has no results; the future round is not counted');
});

test('Home shortens race names for the winners grid', () => {
  assert.deepEqual(['Australian Grand Prix', 'Bahrain Grand Prix in Malaysia', 'Indianapolis 500', 'Grand Prix', 'Grande Prêmio do Oásis'].map(home.stageName), ['Australian', 'Bahrain in Malaysia', 'Indianapolis 500', 'Grand Prix', 'Oásis']);
});

test('Home uses official standings when the version has them, including unclassified and disqualified drivers', () => {
  const entry = (driverId, positionText, points, ...teams) => ({ positionText, points, wins: '0', Driver: { driverId, familyName: driverId }, Constructors: teams.map(name => ({ constructorId: name, name })) });
  const details = { calendar: [], results: [], standings: { drivers: { round: '16', entries: [entry('senna', '1', '90', 'mclaren'), entry('moved', '2', '8.5', 'old', 'new'), entry('schumacher', 'D', '78', 'ferrari'), entry('none', '-', '0')] }, constructors: null } };
  const official = home.officialStandings(details, 'drivers');
  assert.equal(official.round, '16');
  assert.deepEqual(official.rows.map(row => [row.position, row.name, row.team, row.points]), [['1', 'senna', 'mclaren', 90], ['2', 'moved', 'new', 8.5], ['DSQ', 'schumacher', 'ferrari', 78], ['—', 'none', '—', 0]]);
  assert.equal(home.officialStandings(details, 'teams'), null);
  assert.equal(home.officialStandings({ calendar: [], results: [] }, 'drivers'), null, 'older versions have no standings');
});
