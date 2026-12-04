import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import * as echarts from 'echarts/core.js';
import { EChartsRenderer, shade, toEChartsOption } from '@rds/sandbox-echarts';
const model = { kind: 'line', title: '<img src=x onerror=bad()>', description: 'Exact values in table', xLabel: 'Week', yLabel: 'kg', categories: [{ key: '1', label: '<script>bad()</script>' }, { key: '2', label: 'Two' }], series: [{ id: 'a', label: '<iframe src=bad>', values: [1.1, null] }] };

test('modular renderer disables animation and HTML tooltips, keeps gaps and exposes accessible description', () => {
  const option = toEChartsOption(model);
  assert.equal(option.tooltip.renderMode, 'richText');
  assert.equal(option.animation, false);
  assert.equal(option.series[0].connectNulls, false);
  assert.equal(option.legend.selectedMode, false);
  assert.equal(option.aria.enabled, true);
  assert.equal(option.series[0].data[1], null);
  const markup = renderToStaticMarkup(createElement(EChartsRenderer, { model, locale: 'en-US' }));
  assert.ok(markup.includes('role="img"'));
  assert.ok(!markup.includes('<script>'));
});

test('palette is validated and cycles with distinct line styles; the legend uses the same colours', () => {
  const many = { ...model, series: Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, label: `Series ${i}`, values: [i, null] })) };
  const option = toEChartsOption(many);
  assert.equal(new Set(option.color).size, option.color.length, 'palette colours are distinct');
  const styles = option.series.slice(0, 48).map(s => `${s.itemStyle.color}|${JSON.stringify(s.lineStyle.type)}`);
  assert.equal(new Set(styles).size, 48, 'colour × line style is unique for the first 48 series');
  const markup = renderToStaticMarkup(createElement(EChartsRenderer, { model: many, locale: 'en-US' }));
  assert.equal((markup.match(/<li>/g) ?? []).length, 60);
  assert.ok(markup.includes(`stroke="${option.series[59].itemStyle.color}"`));
});

test('host colours win, invalid colours are ignored and shared colours get distinct styles', () => {
  const styled = { ...model, series: [
    { id: 'a', label: 'A', values: [1, 2], color: '#e8002d', variant: 0 },
    { id: 'b', label: 'B', values: [2, 3], color: '#e8002d', variant: 1 },
    { id: 'c', label: 'C', values: [3, 4], color: 'url(javascript:bad)' },
  ] };
  const option = toEChartsOption(styled);
  assert.equal(option.series[0].itemStyle.color, '#e8002d');
  assert.equal(option.series[1].itemStyle.color, '#e8002d');
  assert.equal(option.series[0].lineStyle.type, 'solid');
  assert.equal(option.series[1].lineStyle.type, 'dashed');
  assert.match(option.series[2].itemStyle.color, /^#[0-9a-f]{6}$/);
  assert.equal(shade('#000000', 1), '#595959', 'bars use lighter shades for variants');
});

test('positions invert the value axis; unordered bars become a sorted horizontal ranking', () => {
  const positions = { ...model, kind: 'line', yInverse: true, series: [{ id: 'a', label: 'A', values: [1, 3] }] };
  assert.equal(toEChartsOption(positions).yAxis.inverse, true);
  const ranking = { kind: 'bar', title: 'R', description: 'R', xLabel: 'Driver', yLabel: 'Points', xOrdered: false, categories: [{ key: 'x', label: 'X' }, { key: 'y', label: 'Y' }, { key: 'z', label: 'Z' }], series: [{ id: 's', label: 'S', values: [5, 20, null] }] };
  const option = toEChartsOption(ranking);
  assert.equal(option.yAxis.type, 'category');
  assert.deepEqual(option.yAxis.data, ['Y', 'X', 'Z'], 'best first, missing last');
  assert.equal(option.yAxis.inverse, true);
  assert.deepEqual(option.series[0].data.map(d => d?.value ?? null), [20, 5, null]);
  assert.equal(option.tooltip.formatter([{ dataIndex: 0 }]), 'Y\n{s0|●} S: 20');
  const lowerBetter = toEChartsOption({ ...ranking, yInverse: true });
  assert.deepEqual(lowerBetter.yAxis.data, ['X', 'Y', 'Z']);
});

test('few lines get end labels; long interactive axes get zoom', () => {
  const lines = { ...model, series: [{ id: 'a', label: 'Ana Lima', values: [1, 2] }] };
  assert.equal(toEChartsOption(lines).series[0].endLabel.show, true);
  const crowded = { ...model, series: Array.from({ length: 13 }, (_, i) => ({ id: String(i), label: String(i), values: [i, i] })) };
  assert.equal(toEChartsOption(crowded).series[0].endLabel, undefined);
  const long = { ...model, categories: Array.from({ length: 40 }, (_, i) => ({ key: String(i), label: String(i) })), series: [{ id: 'a', label: 'A', values: Array.from({ length: 40 }, (_, i) => i) }] };
  assert.equal(toEChartsOption(long).dataZoom, undefined, 'exports never zoom');
  assert.equal(toEChartsOption(long, { interactive: true }).dataZoom.length, 2);
  assert.equal(toEChartsOption(long, { interactive: true }).animation, true);
  assert.equal(toEChartsOption(long, { theme: 'light' }).textStyle.color, '#151a22');
});

test('actual ECharts SVG SSR render escapes source strings without a browser, CDN, WASM or HTML', () => {
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 640, height: 340 });
  try {
    chart.setOption(toEChartsOption(model));
    const svg = chart.renderToSVGString();
    assert.ok(svg.includes('<svg'));
    assert.ok(!svg.includes('<iframe'));
    assert.ok(!svg.includes('<script>'));
    assert.ok(svg.includes('&lt;'));
  } finally { chart.dispose(); }
});
