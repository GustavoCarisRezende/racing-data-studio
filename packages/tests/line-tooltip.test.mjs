import test from 'node:test';
import assert from 'node:assert/strict';
import { toEChartsOption } from '@rds/sandbox-echarts';

const model = {
  kind: 'line', title: 'Chart', description: 'Chart', xLabel: 'Round', yLabel: 'Points',
  categories: [{ key: 'r1', label: 'Round' }, { key: 'r2', label: 'Round' }],
  series: [
    { id: 'b', label: 'Driver B · 2025', values: [5, 5], valueLabels: ['First race', 'Second race'] },
    { id: 'a', label: 'Driver A · 2024', values: [5, 7], valueLabels: ['First race', 'Second race'] },
    { id: 'c', label: 'Driver C · 2025', values: [6, 5] },
    { id: 'd', label: 'Missing', values: [null, 0] },
  ],
};
const hover = (chart, dataIndex) => toEChartsOption(chart).tooltip.formatter([{ dataIndex }]);

test('axis tooltip lists every series at the category, best first, with colour markers', () => {
  assert.equal(toEChartsOption(model).tooltip.trigger, 'axis');
  assert.equal(hover(model, 0), 'First race\n● Driver C · 2025: 6\n● Driver A · 2024: 5\n● Driver B · 2025: 5');
  assert.equal(hover(model, 1), 'Second race\n● Driver A · 2024: 7\n● Driver B · 2025: 5\n● Driver C · 2025: 5\n● Missing: 0');
  assert.equal(hover({ ...model, yInverse: true }, 1).split('\n')[1], '● Missing: 0', 'smaller first when smaller is better');
});

test('zero is included, null excluded, and only visible model series participate', () => {
  const zero = { ...model, series: [
    { id: 'a', label: 'Zero', values: [0, null] },
    { id: 'b', label: 'Also zero', values: [-0, null] },
    { id: 'c', label: 'Null', values: [null, 0] },
  ] };
  assert.equal(hover(zero, 0), 'Round\n● Also zero: 0\n● Zero: 0');
  assert.equal(hover({ ...zero, series: [zero.series[2]] }, 0), '');
  assert.equal(hover({ ...model, series: [model.series[0]] }, 0), 'First race\n● Driver B · 2025: 5');
  assert.equal(toEChartsOption(model).tooltip.formatter([{ dataIndex: 9 }]), '');
});

test('tooltip source text cannot create rich text tokens or extra lines', () => {
  const unsafe = { ...model, series: [{ id: 'x', label: '{bad|name}\n<img>', values: [1, null], valueLabels: ['{style|race}\u0000', ''] }] };
  assert.equal(hover(unsafe, 0), '｛style|race｝ \n● ｛bad|name｝ <img>: 1');
  assert.equal(toEChartsOption({ ...model, kind: 'bar' }).tooltip.trigger, 'axis');
});

test('tooltips reuse the coloured markers ECharts provides and never trust other tokens', () => {
  const formatter = toEChartsOption(model).tooltip.formatter;
  const lines = formatter([{ dataIndex: 0, seriesIndex: 2, marker: '{__EC_aUTo_2|}  ' }, { dataIndex: 0, seriesIndex: 1, marker: '{bad|<img>}' }]).split('\n');
  assert.equal(lines[1], '{__EC_aUTo_2|} Driver C · 2025: 6');
  assert.equal(lines[2], '● Driver A · 2024: 5', 'unexpected marker text falls back to a plain dot');
});

test('hover never restyles lines: the axis tooltip highlights every series at once', () => {
  const option = toEChartsOption(model, { interactive: true });
  for (const series of option.series) { assert.equal(series.emphasis.disabled, true); assert.equal(series.emphasis.lineStyle.width, series.lineStyle.width); assert.equal(series.blur, undefined); }
});

test('large tooltips are capped and formatted for the locale', () => {
  const many = { ...model, categories: [{ key: 'r1', label: 'R1' }], series: Array.from({ length: 30 }, (_, i) => ({ id: String(i), label: `D${i}`, values: [1000 + i] })) };
  const lines = toEChartsOption(many, { locale: 'pt-BR' }).tooltip.formatter([{ dataIndex: 0 }]).split('\n');
  assert.equal(lines.length, 1 + 25 + 1);
  assert.equal(lines[1], '● D29: 1.029');
  assert.equal(lines.at(-1), '+5');
});
