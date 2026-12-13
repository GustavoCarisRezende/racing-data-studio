import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { applyPreset, applyVisualizationPatch, buildChartModel, buildQuery, describeFilters, styleSeries } from '@rds/sandbox-core';
import { Sandbox } from '@rds/sandbox-react';
import { syntheticF1, syntheticF1From } from './f1-fixture.mjs';
import { syntheticSnapshots } from '../examples/synthetic-f1.mjs';
import { descriptor as orchard, fixture } from './helpers.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({ absWorkingDir: root, entryPoints: ['../app/src/categories/f1/presets.ts'], nodePaths: [root + 'node_modules'], bundle: true, platform: 'node', format: 'esm', write: false });
const { f1Presets, eventPreset } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

async function f1Session(provider = syntheticF1()) {
  const d = await provider.describeDataset({ datasetId: 'f1.session_results', locale: 'en-US' });
  const selection = await provider.resolveSelection({ protocolVersion: 1, datasetId: d.id, policy: 'latest', partitionIds: [] });
  return { provider, d, selection };
}

test('every F1 ready-made analysis is valid and runs against the real provider', async () => {
  const { provider, d, selection } = await f1Session();
  const current = [...d.presentation.defaultFilters, { fieldId: 'driver', op: 'in', values: ['ana_test'] }];
  for (const preset of [...f1Presets, eventPreset(2025, 3, 'Synthetic GP')]) {
    const applied = applyPreset(d, preset, current);
    assert.ok(applied, preset.id);
    assert.ok(preset.title.fallback.length <= 30, `${preset.id} title fits the save limit`);
    assert.ok(!applied.filters.some(f => f.fieldId === 'driver'), `${preset.id} resets participant filters`);
    const query = buildQuery(d, selection, applied.visualization, applied.filters, `q-${preset.id}`);
    const result = await provider.query(query);
    assert.equal(result.complete, true, preset.id);
    assert.ok(result.rows.length > 0, `${preset.id} returns rows`);
    // The synthetic fixture has points only; grid/finish presets are checked for validity, not content.
    const hasValues = result.rows.some(row => row.values[applied.visualization.metric.metricId] !== null);
    if (applied.visualization.kind !== 'table' && hasValues) assert.ok(buildChartModel(d, query, result, applied.visualization.kind, 'en-US', 'T', applied.visualization.pie).series.length > 0, preset.id);
  }
  const championship = applyPreset(d, f1Presets.find(p => p.id === 'f1-championship'), current);
  assert.equal(championship.visualization.calculation.profileId, 'driver-all-sessions-v1');
  assert.deepEqual(championship.filters.find(f => f.fieldId === 'season'), current[0], 'the selected seasons are kept');
});

test('charts: positions invert, unordered axes rank, constant groupings leave labels', async () => {
  const { provider, d, selection } = await f1Session();
  const run = async (visualization, filters = d.presentation.defaultFilters) => { const q = buildQuery(d, selection, visualization, filters, 'q'); return buildChartModel(d, q, await provider.query(q), visualization.kind, 'en-US', 'T'); };
  const base = { kind: 'line', x: 'round', metric: { metricId: 'points', aggregation: 'sum' }, series: 'driver', comparison: 'season', runningSum: false };
  const points = await run(base);
  assert.ok(points.series.some(s => s.label === 'Ana Lima'), 'one season selected: the season is not repeated');
  assert.equal(points.yInverse, undefined);
  const both = await run(base, [{ fieldId: 'season', op: 'in', values: ['2024', '2025'] }, { fieldId: 'session', op: 'in', values: ['results', 'sprint'] }]);
  assert.ok(both.series.some(s => s.label === 'Ana Lima · 2024') && both.series.some(s => s.label === 'Ana Lima · 2025'), 'seasons appear when they differ');
  const finish = await run({ ...base, kind: 'bar', x: 'driver', series: 'session', metric: { metricId: 'finish_position', aggregation: 'mean' } });
  assert.equal(finish.yInverse, true);
  assert.equal(finish.xOrdered, false);
});

test('patches report plain issues and repairs; filters are described for exports', () => {
  const unordered = structuredClone(orchard);
  for (const field of unordered.fields) field.ordered = false;
  unordered.capabilities.charts = unordered.capabilities.charts.filter(kind => kind !== 'line').concat('line');
  const table = { kind: 'table', x: unordered.fields.find(f => f.role === 'dimension').id, metric: { metricId: unordered.metrics[0].id, aggregation: unordered.metrics[0].defaultAggregation }, series: null, comparison: null, runningSum: false };
  assert.deepEqual(applyVisualizationPatch(unordered, table, { kind: 'line' }), { issue: 'lineNeedsOrderedAxis' });
  const ok = applyVisualizationPatch(orchard, table, { kind: 'bar' });
  assert.equal(ok.visualization.kind, 'bar'); assert.equal(ok.adjustedToTable, false);
  // Choosing a category as the axis of a line chart keeps a chart, as bars.
  const ordered = orchard.fields.find(f => f.role === 'dimension' && f.ordered);
  const category = orchard.fields.find(f => f.role === 'dimension' && !f.ordered && orchard.metrics[0].groupableBy.includes(f.id));
  const line = applyVisualizationPatch(orchard, { ...table, x: ordered.id }, { kind: 'line' });
  assert.equal(line.visualization.kind, 'line');
  const bars = applyVisualizationPatch(orchard, line.visualization, { x: category.id });
  assert.deepEqual([bars.visualization.kind, bars.visualization.x, bars.adjustedToBar, bars.adjustedToTable], ['bar', category.id, true, false]);
  const text = describeFilters(orchard, [{ fieldId: 'campaign', op: 'in', values: ['2024', '2025'] }, { fieldId: 'week', op: 'range', min: 2 }], 'pt-BR');
  assert.match(text, /2024, 2025 · .+: 2 a …/);
});

test('team colours: teams by constructor, drivers by their team, teammates by line style', async () => {
  const teams = [['a1', 'Ana', 'One', 'ferrari'], ['b1', 'Bea', 'Two', 'ferrari'], ['c1', 'Cris', 'Three', 'mclaren'], ['d1', 'Dan', 'Four', 'unknown_team']];
  const snapshots = structuredClone(syntheticSnapshots).map(snapshot => ({ ...snapshot, results: snapshot.results.filter(row => row.result.Driver.driverId === 'ana_test').flatMap(row => teams.map(([driverId, givenName, familyName, constructorId]) => ({ ...row, result: { ...row.result, Driver: { driverId, givenName, familyName }, Constructor: { constructorId, name: constructorId } } }))) }));
  const { provider, d, selection } = await f1Session(syntheticF1From(snapshots));
  await provider.query(buildQuery(d, selection, { kind: 'line', x: 'round', metric: { metricId: 'points', aggregation: 'sum' }, series: 'driver', comparison: 'season', runningSum: false }, d.presentation.defaultFilters, 'q'));
  assert.deepEqual(provider.seriesStyle({ team: 'ferrari' }), { color: '#e8002d', variant: 0 });
  assert.deepEqual(provider.seriesStyle({ driver: 'a1', season: '2025' }), { color: '#e8002d', variant: 0 });
  assert.deepEqual(provider.seriesStyle({ driver: 'b1', season: '2025' }), { color: '#e8002d', variant: 1 });
  assert.equal(provider.seriesStyle({ driver: 'c1' }).color, '#ff8000', 'season defaults to the latest one with that driver');
  assert.equal(provider.seriesStyle({ driver: 'd1', season: '2025' }), undefined, 'unknown teams fall back to the palette');
  const model = { kind: 'line', title: 'T', description: 'T', xLabel: 'X', yLabel: 'Y', categories: [], series: [
    { id: '1', label: 'A', values: [], dimensions: { driver: 'a1', season: '2025' } },
    { id: '2', label: 'A 2024', values: [], dimensions: { driver: 'a1', season: '2024' } },
    { id: '3', label: 'D', values: [], dimensions: { driver: 'd1', season: '2025' } },
  ] };
  const styled = styleSeries(model, provider.seriesStyle);
  assert.deepEqual(styled.series.map(s => [s.color, s.variant]), [['#e8002d', 0], ['#e8002d', 1], [undefined, undefined]], 'same colour and style are never reused');
  assert.equal(styleSeries(model, () => { throw new Error('host bug'); }), model, 'a failing host hint never breaks the chart');
  assert.equal(styleSeries(model, () => ({ color: 'red; background:url(x)' })).series[0].color, undefined);
});

async function withDom(run) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://synthetic.invalid', pretendToBeVisual: true });
  const old = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, SVGElement: dom.window.SVGElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true })) { old.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, value }); }
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root'));
  const settle = async () => { for (let i = 0; i < 3; i++) await act(async () => { await delay(140); }); };
  try { await run({ dom, root, settle }); }
  finally { await act(async () => root.unmount()); dom.window.close(); for (const [key, value] of old) { if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key]; } }
}

test('sandbox UI: initial preset, gallery, chip popovers and an actionable error', async () => withDom(async ({ dom, root, settle }) => {
  const provider = syntheticF1();
  const queries = [];
  const query = provider.query.bind(provider);
  let failNext = false;
  provider.query = async q => { queries.push(q); if (failNext) { failNext = false; throw Object.assign(new Error('limit'), { code: 'LIMIT_EXCEEDED' }); } return query(q); };
  let model;
  const Renderer = props => { model = props.model; return createElement('div', { className: 'chart' }); };
  const dirties = [];
  const host = { presets: f1Presets, onDirtyChange: value => dirties.push(value) };
  await act(async () => root.render(createElement(Sandbox, { provider, host, ChartRenderer: Renderer, initialPresetId: 'f1-championship', locale: 'en-US' }))); await settle();
  assert.equal(document.querySelector('.rds-sb-title input').value, 'Championship battle');
  assert.equal(queries.at(-1).window.profileId, 'driver-all-sessions-v1');
  assert.notEqual(dirties.at(-1), true, 'the initial preset is a clean starting point');
  assert.equal(document.querySelectorAll('.rds-sb-preset').length, f1Presets.length);
  const ranking = [...document.querySelectorAll('.rds-sb-preset')].find(b => b.textContent === 'Driver ranking');
  assert.ok(ranking, 'items show only the icon and the title');
  assert.equal(ranking.title, 'Total points per driver in the selected seasons.', 'the description stays available as a tooltip');
  await act(async () => ranking.click()); await settle();
  assert.equal(document.querySelector('.rds-sb-presets').open, true, 'choosing an analysis never collapses the gallery');
  assert.equal(queries.at(-1).dimensions[0], 'driver');
  assert.equal(model.xOrdered, false);
  // Chips open as popovers and close when clicking elsewhere.
  const driverChip = [...document.querySelectorAll('.rds-sb-quick-filter')].find(node => node.querySelector('summary').textContent.startsWith('Drivers'));
  await act(async () => driverChip.querySelector('summary').click()); await settle();
  assert.ok(driverChip.open);
  await act(async () => document.querySelector('.rds-sb-title input').dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true }))); await settle();
  assert.ok(!driverChip.open);
  // A limit error explains itself and offers the fix.
  failNext = true;
  await act(async () => [...document.querySelectorAll('.rds-sb-chart-types button')].find(b => b.textContent === 'Line').click()); await settle();
  const alert = document.querySelector('.rds-sb-issue[role=alert]');
  assert.match(alert.textContent, /too much data for a chart/);
  await act(async () => alert.querySelector('button').click()); await settle();
  assert.equal([...document.querySelectorAll('.rds-sb-chart-types button')].find(b => b.textContent === 'Table').getAttribute('aria-pressed'), 'true');
  assert.ok(document.querySelector('tbody tr'));
}));

test('sandbox UI: the previous result stays visible (dimmed) while a new query runs', async () => withDom(async ({ root, settle }) => {
  const { provider } = fixture();
  const query = provider.query.bind(provider);
  let hold;
  provider.query = async q => { if (hold) await hold; return query(q); };
  await act(async () => root.render(createElement(Sandbox, { provider, locale: 'en-US' }))); await settle();
  const rows = document.querySelectorAll('tbody tr').length;
  assert.ok(rows > 0);
  let release; hold = new Promise(resolve => { release = resolve; });
  const select = [...document.querySelectorAll('label')].find(node => node.firstChild?.textContent === 'How to combine values').querySelector('select');
  await act(async () => { select.value = 'max'; select.dispatchEvent(new window.Event('change', { bubbles: true })); }); await settle();
  assert.ok(document.querySelector('.rds-sb-visualization.rds-sb-stale'), 'stale result is dimmed, not removed');
  assert.equal(document.querySelectorAll('tbody tr').length, rows);
  assert.ok(document.querySelector('.rds-sb-busy').textContent.includes('Updating'));
  assert.equal([...document.querySelectorAll('button')].find(b => b.textContent === 'Export'), undefined, 'no export without host');
  hold = undefined; release(); await settle();
  assert.ok(!document.querySelector('.rds-sb-stale'));
}));

test('rankings: bars are items with their own colours and the model knows the ranked field', async () => {
  const { toEChartsOption, categoryVisual } = await import('@rds/sandbox-echarts');
  const { provider, d, selection } = await f1Session();
  const applied = applyPreset(d, f1Presets.find(p => p.id === 'f1-driver-ranking'), d.presentation.defaultFilters);
  const query = buildQuery(d, selection, applied.visualization, applied.filters, 'q');
  const model = buildChartModel(d, query, await provider.query(query), 'bar', 'en-US', 'T');
  assert.equal(model.xFieldId, 'driver');
  assert.deepEqual(model.categories.map(c => c.value).sort(), ['ana_test', 'bruno_test', 'clara_test']);
  const styled = styleSeries(model, dims => dims.driver === 'ana_test' ? { color: '#e8002d' } : dims.driver === 'clara_test' ? { color: '#e8002d' } : undefined);
  const ana = styled.categories.find(c => c.value === 'ana_test'), clara = styled.categories.find(c => c.value === 'clara_test');
  assert.equal(ana.color, '#e8002d'); assert.equal(clara.color, '#e8002d');
  assert.notEqual(ana.variant, clara.variant, 'teammates sharing a colour get different shades');
  const option = toEChartsOption(styled);
  const colors = option.series[0].data.map(item => item.itemStyle.color);
  assert.equal(new Set(colors).size, 3, 'each ranked bar has its own colour');
  assert.ok(colors.includes(categoryVisual(ana, 0)));
  const line = toEChartsOption({ ...model, kind: 'line', xOrdered: true }, { interactive: true });
  assert.equal(line.series[0].animation, false, 'lines never use the draw-in animation that can get stuck');
});

test('sandbox UI: ranking legend filters drivers without counting as an unsaved change', async () => withDom(async ({ dom, root, settle }) => {
  const { EChartsRenderer } = await import('@rds/sandbox-echarts');
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 800 });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 320 });
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
  const provider = syntheticF1();
  const queries = [];
  const query = provider.query.bind(provider);
  provider.query = async q => { queries.push(q); return query(q); };
  const dirties = [];
  const host = { presets: f1Presets, onDirtyChange: value => dirties.push(value) };
  await act(async () => root.render(createElement(Sandbox, { provider, host, ChartRenderer: EChartsRenderer, initialPresetId: 'f1-driver-ranking', locale: 'en-US' }))); await settle();
  const legend = () => [...document.querySelectorAll('.rds-sb-legend button')];
  assert.deepEqual(legend().map(b => b.lastChild.textContent).sort(), ['Ana Lima', 'Bruno Reis', 'Clara Souza'], 'the legend lists the ranked drivers');
  const bruno = () => legend().find(b => b.lastChild.textContent === 'Bruno Reis');
  await act(async () => bruno().click()); await settle();
  assert.deepEqual(queries.at(-1).filters.find(f => f.fieldId === 'driver').values, ['bruno_test']);
  assert.equal(bruno().getAttribute('aria-pressed'), 'true');
  assert.equal(legend().length, 3, 'unselected drivers stay available in the legend');
  assert.notEqual(dirties.at(-1), true, 'legend exploration is not an unsaved change');
  await act(async () => bruno().click()); await settle();
  assert.equal(queries.at(-1).filters.some(f => f.fieldId === 'driver'), false);
  assert.notEqual(dirties.at(-1), true);
  // The same filter chosen through the Drivers chip is a real edit.
  const chip = [...document.querySelectorAll('.rds-sb-quick-filter')].find(node => node.querySelector('summary').textContent.startsWith('Drivers'));
  await act(async () => chip.querySelector('summary').click()); await settle();
  await act(async () => [...chip.querySelectorAll('.rds-sb-facet label')].find(l => l.textContent.startsWith('Ana Lima')).querySelector('input').click()); await settle();
  assert.equal(dirties.at(-1), true);
}));

test('charts say what each axis and colour represents, on screen and in the model', async () => withDom(async ({ dom, root }) => {
  const { chartKey, legendTitle, EChartsRenderer, toEChartsOption } = await import('@rds/sandbox-echarts');
  const { provider, d, selection } = await f1Session();
  const build = async (id, locale = 'en-US') => { const applied = applyPreset(d, f1Presets.find(p => p.id === id), d.presentation.defaultFilters); const q = buildQuery(d, selection, applied.visualization, applied.filters, 'q'); return buildChartModel(d, q, await provider.query(q), applied.visualization.kind, locale, 'T'); };
  const points = await build('f1-points-per-round', 'pt-BR');
  assert.deepEqual(chartKey(points, 'pt-BR'), [{ name: 'Eixo X', value: 'Rodada' }, { name: 'Eixo Y', value: 'Pontos · soma' }, { name: 'Cores', value: 'Piloto' }]);
  assert.equal(legendTitle(points), 'Piloto');
  const ranking = await build('f1-driver-ranking');
  assert.deepEqual(chartKey(ranking, 'en-US').map(e => e.name), ['Bars', 'Value']);
  assert.equal(legendTitle(ranking), 'Driver');
  const share = await build('f1-team-share');
  assert.equal(chartKey(share, 'en-US')[0].value, 'Team');
  const scatter = await build('f1-grid-vs-finish').catch(() => null);
  if (scatter) assert.equal(chartKey(scatter, 'en-US')[0].name, 'Each point');
  assert.match(chartKey({ ...points, yInverse: true }, 'en-US')[1].value, /lower is better/);
  const option = toEChartsOption(points);
  assert.equal(option.yAxis.nameLocation, 'end', 'the Y axis name is written horizontally above the axis');
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 640 });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 300 });
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
  await act(async () => root.render(createElement(EChartsRenderer, { model: points, locale: 'pt-BR' })));
  assert.deepEqual([...document.querySelectorAll('.rds-sb-chart-key dt')].map(n => n.textContent), ['Eixo X', 'Eixo Y', 'Cores']);
  assert.equal(document.querySelector('.rds-sb-legend-title').textContent, 'Piloto');
}));

test('the Y axis name stays above the plot even when smaller values are drawn on top', async () => {
  const { toEChartsOption } = await import('@rds/sandbox-echarts');
  const base = { kind: 'line', title: 'T', description: 'T', xLabel: 'Round', yLabel: 'Finish position', categories: [{ key: '1', label: '1' }], series: [{ id: 'a', label: 'A', values: [3] }] };
  assert.equal(toEChartsOption(base).yAxis.nameLocation, 'end');
  assert.equal(toEChartsOption({ ...base, yInverse: true }).yAxis.nameLocation, 'start', 'an inverted axis starts at the top');
});

test('sandbox UI: saved analyses sit in the gallery, open with one click and keep the screen steady', async () => withDom(async ({ root, settle }) => {
  const { createMemoryStore, createMemoryModelStore } = await import('../examples/memory-provider.mjs');
  const { restoreSyntheticModels } = await import('../examples/synthetic-models.mjs');
  const { provider, d } = await f1Session();
  const store = { ...createMemoryStore(d), modelsV3: createMemoryModelStore(d, 3) };
  await restoreSyntheticModels(d, store, 'en-US');
  const defaultModelIds = (await store.modelsV3.list()).map(item => item.id);
  let hold;
  const resolve = provider.resolveSelection.bind(provider);
  provider.resolveSelection = async (...args) => { if (hold) await hold; return resolve(...args); };
  const Renderer = () => createElement('div', { className: 'chart' });
  await act(async () => root.render(createElement(Sandbox, { provider, store, host: { presets: f1Presets, defaultModelIds }, ChartRenderer: Renderer, initialPresetId: 'f1-driver-ranking', locale: 'en-US' }))); await settle();
  const items = () => [...document.querySelectorAll('.rds-sb-preset')];
  const item = text => items().find(b => b.textContent === text);
  const button = text => [...document.querySelectorAll('button')].find(b => b.textContent === text);
  assert.equal(items().length, f1Presets.length, 'built-in defaults do not duplicate the ready-made analyses');
  await act(async () => button('Save').click()); await settle();
  const name = document.querySelector('.rds-sb-save-name input');
  await act(async () => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(name, 'My ranking'); name.dispatchEvent(new window.Event('input', { bubbles: true })); });
  await act(async () => button('Confirm').click()); await settle();
  assert.equal(item('My ranking').getAttribute('aria-pressed'), 'true', 'a new analysis appears at once, already selected');
  assert.equal(items().filter(b => b.getAttribute('aria-pressed') === 'true').length, 1);
  await act(async () => item('Points table').click()); await settle();
  assert.equal(item('My ranking').getAttribute('aria-pressed'), 'false');
  let release; hold = new Promise(done => { release = done; });
  await act(async () => item('My ranking').click()); await settle();
  assert.ok(item('My ranking') && document.querySelector('tbody tr') && document.querySelector('.rds-sb-config') && document.querySelector('.rds-sb-quick-filter'), 'nothing disappears while it opens');
  assert.ok(document.querySelector('.rds-sb-layout').inert !== false, 'the outgoing analysis cannot be edited meanwhile');
  hold = undefined; release(); await settle();
  assert.equal(document.querySelector('.rds-sb-title input').value, 'My ranking');
  assert.equal(item('My ranking').getAttribute('aria-pressed'), 'true');
  assert.ok(document.querySelector('.chart') && !document.querySelector('.rds-sb-stale'));
  assert.equal(document.querySelector('.rds-sb-presets').open, true);
}));

test('renderer redraws only when the drawing changes, not for equal data in new objects', async () => withDom(async ({ dom, root }) => {
  const { EChartsRenderer } = await import('@rds/sandbox-echarts');
  const echarts = await import('echarts/core.js');
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 640 });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 300 });
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
  const model = { kind: 'line', title: 'A', description: 'A', xLabel: 'X', yLabel: 'Y', categories: [{ key: '1', label: '1' }], series: [{ id: 'a', label: 'A', values: [1] }] };
  const render = next => act(async () => root.render(createElement(EChartsRenderer, { model: next, locale: 'en-US' })));
  await render(model);
  const chart = echarts.getInstanceByDom(document.querySelector('.rds-sb-chart-surface'));
  let draws = 0; const setOption = chart.setOption.bind(chart); chart.setOption = (...args) => { draws++; return setOption(...args); };
  await render({ ...structuredClone(model), title: 'Renamed', description: 'Renamed' });
  assert.equal(draws, 0);
  await render({ ...model, series: [{ id: 'a', label: 'A', values: [2] }] });
  assert.equal(draws, 1);
}));

test('sandbox UI: settings can start hidden and the host hears about choices, not the automatic first view', async () => withDom(async ({ root, settle }) => {
  let chosen = 0; const settings = [];
  await act(async () => root.render(createElement(Sandbox, { provider: syntheticF1(), host: { presets: f1Presets }, ChartRenderer: () => createElement('div'), initialPresetId: 'f1-championship', initialSettingsOpen: false, onSettingsOpenChange: open => settings.push(open), onAnalysisChosen: () => { chosen++; }, locale: 'en-US' }))); await settle();
  const button = text => [...document.querySelectorAll('button')].find(b => b.textContent === text);
  assert.ok(!document.querySelector('.rds-sb-config'));
  assert.equal(chosen, 0);
  await act(async () => button('Driver ranking').click()); await settle();
  assert.equal(chosen, 1);
  await act(async () => button('Settings').click()); await settle();
  assert.ok(document.querySelector('.rds-sb-config'));
  await act(async () => button('Settings').click()); await settle();
  assert.deepEqual(settings, [true, false]);
}));
