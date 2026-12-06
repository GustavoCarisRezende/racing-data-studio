import test from 'node:test';
import assert from 'node:assert/strict';
import { styleSeries } from '@rds/sandbox-core';
import { chartKey, toEChartsOption } from '@rds/sandbox-echarts';

const categories = ['ana', 'bia'].map(value => ({ key: `"${value}"`, value, label: value }));
test('a ranking across two seasons colours each item and fades the older season', () => {
  const model = styleSeries({ kind: 'bar', title: 'T', description: 'T', xLabel: 'Driver', yLabel: 'Points', xFieldId: 'driver', xOrdered: false, itemColors: true, categories,
    series: [{ id: 'old', label: '2024', dimensions: { season: '2024' }, values: [5, 9], tone: 1 }, { id: 'new', label: '2025', dimensions: { season: '2025' }, values: [10, null], tone: 0 }] },
  ({ driver, season }) => driver === 'ana' ? { color: season === '2025' ? '#ff0000' : '#00ff00' } : driver === 'bia' && season === '2024' ? { color: '#0000ff' } : undefined);
  assert.deepEqual(model.categories.map(c => c.color), ['#ff0000', '#0000ff'], 'the most recent season each item appears in decides its colour');
  const [older, newer] = toEChartsOption(model).series;
  const styles = list => Object.fromEntries(list.filter(Boolean).map(item => [item.name, item.itemStyle]));
  assert.equal(styles(older.data).ana.color, styles(newer.data).ana.color);
  assert.ok(styles(older.data).ana.opacity < 1);
  assert.equal(styles(newer.data).ana.opacity, undefined);
  assert.deepEqual(chartKey(model, 'en-US').at(-1), { name: 'Tones', value: '2025 (full colour) · 2024 (lighter)' });
});

test('a scatter of gains names its points, marks zero and labels both sides', () => {
  const option = toEChartsOption({ kind: 'scatter', title: 'T', description: 'T', xLabel: 'Grid', yLabel: 'Gained', xFieldId: 'driver', xOrdered: false, xInverse: true, itemColors: true, itemLabel: 'Driver', zeroLine: { positive: 'Up', negative: 'Down' }, categories,
    series: [{ id: 's', label: '2025', values: [], tone: 0, points: [{ id: 'a', label: 'ana', value: [3, 1.5], category: 0 }, { id: 'b', label: 'bia', value: [8, -2.2], category: 1 }] }] });
  assert.deepEqual([option.yAxis.min, option.yAxis.max], [-3, 3]);
  assert.equal(option.series[0].label.formatter({ dataIndex: 1 }), 'bia');
  assert.notEqual(option.series[0].data[0].itemStyle.color, option.series[0].data[1].itemStyle.color);
  assert.deepEqual(option.series[1].data.map(point => point[1]), [0, 0]);
  assert.deepEqual(option.series[2].data.map(point => [point.label.formatter, point.value[1]]), [['Up', 3], ['Down', -3]]);
});
