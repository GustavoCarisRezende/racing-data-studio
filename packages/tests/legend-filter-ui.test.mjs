import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { Sandbox } from '@rds/sandbox-react';
import { EChartsRenderer, renderExportSvg, seriesVisual, toEChartsOption } from '@rds/sandbox-echarts';
import { syntheticF1 } from './f1-fixture.mjs';

test('legend and facet share identity selections after filtered queries', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://fixture.invalid', pretendToBeVisual: true });
  const old = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, SVGElement: dom.window.SVGElement, IS_REACT_ACT_ENVIRONMENT: true })) { old.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, value }); }
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientWidth', { get: () => 640 });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientHeight', { get: () => 340 });
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root'));
  const provider = syntheticF1(), query = provider.query, queries = [];
  let gate, failReference = false, failSelection = false, emptySelection = false;
  provider.query = async (...args) => {
    queries.push(args[0]);
    if (gate) await gate.promise;
    const hasDriver = args[0].filters.some(f => f.fieldId === 'driver');
    if (failReference && !hasDriver) throw new Error('reference unavailable');
    if (failSelection && hasDriver) throw new Error('query unavailable');
    const result = await query(...args);
    return emptySelection && hasDriver ? { ...result, rows: [], totalRows: 0 } : result;
  };
  let chart, rendererProps;
  function Renderer(props) { chart = props.model; rendererProps = props; return createElement(EChartsRenderer, props); }
  const settle = async () => { for (let i = 0; i < 3; i++) await act(async () => { await delay(120); }); };
  const legend = () => [...document.querySelectorAll('.rds-sb-legend button')];
  const click = async node => { assert.ok(node); await act(async () => node.click()); await settle(); };
  try {
    await act(async () => root.render(createElement(Sandbox, { provider, ChartRenderer: Renderer }))); await settle();
    const facetFor = text => [...document.querySelectorAll('.rds-sb-quick-filter')].find(node => node.querySelector('summary').textContent.includes(text));
    const selectFacet = async (facetName, values) => {
      const facet = facetFor(facetName);
      if (!facet.open) await click(facet.querySelector('summary'));
      for (const value of values) {
        const label = [...facet.querySelectorAll('.rds-sb-facet label')].find(node => node.querySelector('span').textContent === value);
        assert.ok(label, `${facetName}: ${value}`);
        if (!label.querySelector('input').checked) await click(label.querySelector('input'));
      }
    };
    await selectFacet('Season', ['2024', '2025']);
    await selectFacet('Sessions', ['Race', 'Sprint']);
    const unify = [...document.querySelectorAll('label')].find(label => label.textContent === 'Combine race and sprint per event').querySelector('input');
    assert.equal(unify.checked, true);
    await click(unify);
    const selectedContext = queries.at(-1).filters.filter(f => f.fieldId !== 'driver');
    assert.deepEqual(queries.at(-1).filters.find(f => f.fieldId === 'season').values.sort(), ['2024', '2025']);
    assert.deepEqual(queries.at(-1).filters.find(f => f.fieldId === 'session').values.sort(), ['results', 'sprint']);
    assert.ok(legend().length >= 2);
    const countBeforeInvalid = queries.length;
    await act(async () => rendererProps.legendSelection.onToggle('not-a-facet-identity')); await settle();
    assert.equal(queries.length, countBeforeInvalid, 'unknown identities cannot mutate filters');
    const names = legend().slice(0, 2).map(button => button.lastChild.textContent);
    const firstDriver = chart.series.find(series => series.label.includes(names[0])).dimensions.driver;
    const matchingIndices = chart.series.flatMap((series, index) => series.dimensions?.driver === firstDriver ? [index] : []);
    assert.ok(matchingIndices.length > 1, 'driver has multiple season/session series');
    const palette = toEChartsOption(chart).color;
    assert.deepEqual([...legend()[0].querySelectorAll('line')].map(line => line.getAttribute('stroke')), matchingIndices.map(index => palette[index % palette.length]));
    assert.ok(legend().every(button => button.querySelector('svg').getAttribute('width') === '24'), 'each selection swatch has a compact fixed width');
    assert.equal(legend()[0].querySelector('svg').getAttribute('viewBox'), `0 0 ${matchingIndices.length * 18} 8`, 'multiple patterns fill the compact swatch');
    const snapshot = () => legend().map(button => ({
      label: button.textContent,
      width: button.querySelector('svg')?.getAttribute('width'),
      viewBox: button.querySelector('svg')?.getAttribute('viewBox'),
      lines: [...button.querySelectorAll('line')].map(line => [line.getAttribute('stroke'), line.getAttribute('stroke-dasharray')]),
    }));
    const before = snapshot();
    let release;
    gate = { promise: new Promise(resolve => { release = resolve; }) };
    await act(async () => { legend()[0].click(); await delay(140); });
    assert.deepEqual(snapshot(), before, 'legend remains mounted and unchanged while the query is pending');
    assert.ok(legend().every(button => !button.disabled), 'the legend stays steady and usable (no flicker) while the query is pending');
    assert.equal(legend()[0].getAttribute('aria-pressed'), 'true', 'the chosen item is highlighted immediately');
    gate = undefined;
    await act(async () => { release(); await delay(120); });
    await settle();
    assert.deepEqual(snapshot(), before, 'all legend swatches, widths and order survive filtering');
    const reference = rendererProps.legendSelection.referenceModel;
    assert.ok(reference);
    const styled = { ...chart, series: chart.series.map(series => ({ ...series, paletteIndex: reference.series.findIndex(item => item.id === series.id) })) };
    const option = toEChartsOption(styled);
    for (const [index, series] of chart.series.entries()) {
      const baselineIndex = reference.series.findIndex(item => item.id === series.id);
      assert.ok(baselineIndex >= 0);
      const visual = seriesVisual({ paletteIndex: baselineIndex }, index);
      assert.equal(option.series[index].itemStyle.color, visual.color, 'colour follows the stable reference index');
      assert.equal(JSON.stringify(option.series[index].lineStyle.type), JSON.stringify(['solid', 'dashed', 'dotted', [10, 4, 2, 4]][visual.variant]));
    }
    const exported = renderExportSvg(styled, { showLegend: true, showLabels: true }).svg;
    for (const series of styled.series) assert.ok(exported.includes(`stroke="${seriesVisual(series, 0).color}"`));
    assert.deepEqual(queries.at(-1).filters.find(f => f.fieldId === 'driver').values, [firstDriver]);
    assert.deepEqual(queries.at(-1).filters.filter(f => f.fieldId !== 'driver'), selectedContext);
    assert.ok(legend().some(button => button.lastChild.textContent === names[1]), 'unselected identity remains available after query');
    await click(legend().find(button => button.lastChild.textContent === names[1]));
    assert.deepEqual(snapshot(), before, 'swatches remain stable after adding a selection');
    assert.equal(queries.at(-1).filters.find(f => f.fieldId === 'driver').values.length, 2);
    await click(legend().find(button => button.lastChild.textContent === names[0]));
    assert.equal(queries.at(-1).filters.find(f => f.fieldId === 'driver').values.length, 1);
    await click(legend().find(button => button.lastChild.textContent === names[0]));
    const facet = facetFor('Drivers');
    await click(facet.querySelector('summary'));
    assert.equal(facet.querySelectorAll('.rds-sb-facet input:checked').length, 2);
    await click(facet.querySelector('.rds-sb-all'));
    assert.equal(queries.at(-1).filters.some(f => f.fieldId === 'driver'), false);
    assert.ok(legend().every(button => button.getAttribute('aria-pressed') === 'false'));
    const fromFacet = [...facet.querySelectorAll('.rds-sb-facet label')].find(label => label.querySelector('span').textContent === names[0]);
    await click(fromFacet.querySelector('input'));
    assert.equal(legend().find(button => button.lastChild.textContent === names[0]).getAttribute('aria-pressed'), 'true');
    await click(legend().find(button => button.lastChild.textContent === names[0]));
    assert.equal(queries.at(-1).filters.some(f => f.fieldId === 'driver'), false);
    await click(legend().find(button => button.lastChild.textContent === names[1]));
    await click(legend().find(button => button.lastChild.textContent === names[1]));
    assert.equal(queries.at(-1).filters.some(f => f.fieldId === 'driver'), false, 'removing last identity restores all');
    await act(async () => rendererProps.legendSelection.onToggle('not-a-facet-value')); await settle();
    assert.equal(queries.at(-1).filters.some(f => f.fieldId === 'driver'), false, 'the callback ignores values that are not facet options');
    await click(document.querySelector('.rds-sb-chip-button'));
    await click([...document.querySelectorAll('[role=dialog] summary')].find(node => node.textContent === 'Add filter'));
    const choose = async (label, value) => {
      const select = [...document.querySelectorAll('[role=dialog] label')].find(node => node.firstChild?.textContent === label).querySelector('select');
      await act(async () => { select.value = value; select.dispatchEvent(new dom.window.Event('change', { bubbles: true })); }); await settle();
    };
    await choose('Field', 'driver');
    await choose('Condition', 'contains');
    const input = [...document.querySelectorAll('[role=dialog] label')].find(node => node.firstChild?.textContent === 'Contains text').querySelector('input');
    await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, 'ana'); input.dispatchEvent(new dom.window.Event('input', { bubbles: true })); }); await settle();
    await click([...document.querySelectorAll('[role=dialog] button')].find(button => button.textContent === 'Apply filter'));
    await click([...document.querySelectorAll('[role=dialog] button')].find(button => button.textContent === 'Close'));
    assert.equal(queries.at(-1).filters.find(f => f.fieldId === 'driver').op, 'contains');
    await click(legend().find(button => button.lastChild.textContent === names[1]));
    assert.equal(queries.at(-1).filters.find(f => f.fieldId === 'driver').op, 'in', 'legend replaces advanced operator');
    await click(legend().find(button => button.lastChild.textContent === names[1]));
    await click([...document.querySelectorAll('.rds-sb-chart-types button')].find(button => button.textContent === 'Scatter'));
    assert.equal(chart.kind, 'scatter');
    await click(legend()[0]);
    await click(legend()[1]);
    assert.equal(queries.at(-1).filters.find(f => f.fieldId === 'driver').values.length, 2);
    await click(legend()[0]);
    await click(legend()[1]);
    assert.equal(queries.at(-1).filters.some(f => f.fieldId === 'driver'), false);
    await click([...document.querySelectorAll('.rds-sb-chart-types button')].find(button => button.textContent === 'Pie'));
    assert.ok(legend().length >= 2);
    await click(legend()[0]);
    assert.equal(queries.at(-1).filters.find(f => f.fieldId === 'driver').values.length, 1);
    assert.ok(legend().length >= 2, 'pie keeps unselected identities');
    await click(legend()[1]);
    await click(legend()[0]);
    await click(legend()[1]);
    assert.equal(queries.at(-1).filters.some(f => f.fieldId === 'driver'), false);
    await click([...document.querySelectorAll('.rds-sb-chart-types button')].find(button => button.textContent === 'Line'));
    await click(legend()[0]);
    failReference = true;
    const season = facetFor('Season');
    await click(season.querySelector('summary'));
    const seasonInput = [...season.querySelectorAll('.rds-sb-facet label')].find(label => label.querySelector('span').textContent === '2024').querySelector('input');
    await click(seasonInput);
    assert.ok(legend().length >= 2, 'filtered chart remains usable when reference query fails');
    const fallback = snapshot();
    assert.ok(fallback.some(item => item.lines.length === 0), 'unknown identities have an empty swatch');
    assert.ok(fallback.every(item => item.width === '24'), 'known and unknown identities reserve the same compact width');
    const referenceAttempts = queries.filter(q => !q.filters.some(f => f.fieldId === 'driver')).length;
    failSelection = true;
    await click(legend()[1]);
    assert.equal(chart.series.length, 0, 'an error does not display stale points');
    assert.deepEqual(snapshot(), fallback, 'query error keeps the legend in place');
    failSelection = false;
    await click(legend()[1]);
    assert.ok(chart.series.length > 0);
    emptySelection = true;
    await click(legend()[1]);
    assert.equal(chart.series.length, 0, 'empty result never renders old points');
    assert.deepEqual(snapshot(), fallback, 'empty result keeps known and unknown swatches in place');
    assert.ok(document.querySelector('.rds-sb-legend button[aria-pressed="true"]'), 'selection remains removable');
    emptySelection = false;
    await click(legend()[1]);
    assert.ok(chart.series.length > 0, 'removing selection restores the chart');
    assert.deepEqual(snapshot(), fallback);
    assert.equal(queries.filter(q => !q.filters.some(f => f.fieldId === 'driver')).length, referenceAttempts, 'failed reference is not retried on every selection');
  } finally {
    await act(async () => root.unmount()); dom.window.close();
    for (const [key, value] of old) { if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key]; }
  }
});
