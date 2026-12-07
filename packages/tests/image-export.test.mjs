import test from 'node:test';
import assert from 'node:assert/strict';
import { renderExportSvg, exportChartImage } from '@rds/sandbox-echarts';

const model = { kind: 'pie', title: 'Title <script>alert(1)</script> 🏁', description: 'Synthetic', xLabel: 'x', yLabel: 'y', categories: [], slices: [{ id: 'a', label: 'Slice \u0001</text><script>alert(1)</script><image href="https://invalid.test">', value: 3 }, { id: 'b', label: 'Second', value: 7 }], series: [{ id: 'a', label: 'Slice \u0001</text><script>alert(1)</script><image href="https://invalid.test">', values: [3] }, { id: 'b', label: 'Second', values: [7] }] };
test('SVG uses ECharts, escapes untrusted text, and independently includes legend and pie labels', async () => {
  const all = renderExportSvg(model, { showLegend: true, showLabels: true });
  assert.ok(all.svg.startsWith('<svg '));
  assert.ok(!all.svg.includes('<script>'));
  assert.ok(all.svg.includes('&lt;script&gt;'));
  assert.ok(all.svg.includes('🏁'));
  assert.ok(all.svg.includes('<path'));
  assert.ok(all.height > 704);
  const neither = renderExportSvg(model, { showLegend: false, showLabels: false });
  assert.equal(neither.height, 704, 'header + axis key line + chart');
  assert.ok(!neither.svg.includes('Second'));
  const labels = renderExportSvg(model, { showLegend: false, showLabels: true });
  assert.ok(labels.svg.includes('Second'));
  const legend = renderExportSvg(model, { showLegend: true, showLabels: false });
  assert.ok(legend.svg.includes('Second'));
  assert.ok(!all.svg.includes('<image'));
  assert.ok(!all.svg.includes('\u0001'));
  const file = await exportChartImage(model, { format: 'svg', showLegend: true, showLabels: false });
  assert.equal(file.format, 'svg');
  const exported = new TextDecoder().decode(file.bytes);
  assert.ok(exported.includes('Second') && exported.includes('<path') && !exported.includes('<script>'));
  const background = svg => /viewBox="[^"]+"><rect width="1200" height="\d+" fill="([^"]+)"\/>/.exec(svg)?.[1];
  assert.equal(background(all.svg), '#ffffff', 'light background by default');
  assert.equal(background(renderExportSvg(model, { showLegend: true, showLabels: true, background: 'transparent' }).svg), undefined);
  assert.ok(renderExportSvg(model, { showLegend: true, showLabels: true, background: 'dark' }).svg.includes('fill="#0d141b"'));
  const framed = renderExportSvg(model, { showLegend: false, showLabels: false, subtitle: 'Filters: <b>2025</b>', footer: 'Source: Jolpica F1 API contributors (CC BY-NC-SA 4.0)' });
  assert.ok(framed.svg.includes('Filters: &lt;b&gt;2025&lt;/b&gt;') && framed.svg.includes('CC BY-NC-SA 4.0'));
  assert.equal(framed.height, 84 + 24 + 600 + 12 + 34);
  const longLegend = renderExportSvg({ ...model, kind: 'line', seriesLabel: 'Driver', categories: [{ key: '1', label: '1' }], slices: undefined, series: Array.from({ length: 20 }, (_, i) => ({ id: String(i), label: `Driver with a rather long name number ${i}`, values: [i] })) }, { showLegend: true, showLabels: false, locale: 'pt-BR' });
  assert.equal(longLegend.height, 60 + 24 + 600 + 12 + 22 + 5 * 22 + 12 + 8, 'axis key, legend heading and a 4-column legend grid');
  assert.ok(longLegend.svg.includes('>Eixo X: x · Eixo Y: y · Cores: Driver</text>'), 'the axis key is one plain text line');
  for (const { svg } of [all, longLegend, renderExportSvg({ ...model, kind: 'bar', xOrdered: false, categories: [{ key: '1', label: 'A', value: 'a' }], slices: undefined, series: [{ id: 's', label: 'S', values: [3] }] }, { showLegend: true, showLabels: true })]) {
    assert.equal(svg.match(/<svg\b/g).length, 1, 'one flat <svg>: no nested viewport that some editors ignore');
    assert.ok(!svg.includes('clip-path') && !svg.includes('<clipPath') && !svg.includes('<style'), 'no clipping or CSS that documents and slide tools may drop');
    assert.ok(svg.includes('<path') && svg.includes('<g transform="translate(0 '), 'the chart drawing is inlined');
  }
  assert.match(longLegend.svg, /font-weight="700">Driver<\/text>/, 'the legend says what its entries are');
  assert.ok(longLegend.svg.includes('…'), 'long legend labels are truncated with the full text in <title>');
  assert.throws(() => renderExportSvg({ ...model, series: Array.from({ length: 101 }, (_, i) => ({ id: String(i), label: 'x', values: [1] })) }, { showLegend: true, showLabels: true }));
});

test('rasterization uses local canvas, JPEG background and cleans resources', async () => {
  const oldImage = globalThis.Image, oldDocument = globalThis.document;
  const oldCreate = URL.createObjectURL, oldRevoke = URL.revokeObjectURL;
  const operations = [], revoked = [];
  class FakeImage { set src(value) { if (value) queueMicrotask(() => this.onload?.()); } removeAttribute() {} }
  globalThis.Image = FakeImage;
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ set fillStyle(value) { operations.push(['fillStyle', value]); }, fillRect: () => operations.push(['fillRect']), drawImage: () => operations.push(['drawImage']) }), toBlob: (callback, type) => callback(new Blob([new Uint8Array([1, 2, 3])], { type })) }) };
  URL.createObjectURL = () => 'blob:synthetic';
  URL.revokeObjectURL = value => revoked.push(value);
  try {
    const png = await exportChartImage(model, { format: 'png', showLegend: false, showLabels: false, background: 'transparent' });
    assert.deepEqual([...png.bytes], [1, 2, 3]);
    assert.ok(!operations.some(op => op[0] === 'fillRect'), 'transparent PNG keeps alpha');
    await exportChartImage(model, { format: 'png', showLegend: false, showLabels: false });
    assert.ok(operations.some(op => op[0] === 'fillStyle' && op[1] === '#ffffff'), 'default PNG is light');
    const jpeg = await exportChartImage(model, { format: 'jpeg', showLegend: true, showLabels: true, background: 'dark' });
    assert.equal(jpeg.format, 'jpeg');
    assert.ok(operations.some(op => op[0] === 'fillStyle' && op[1] === '#0d141b'));
    assert.deepEqual(revoked, ['blob:synthetic', 'blob:synthetic', 'blob:synthetic']);
    class FailingImage { set src(value) { if (value) queueMicrotask(() => this.onerror?.()); } removeAttribute() {} }
    globalThis.Image = FailingImage;
    await assert.rejects(exportChartImage(model, { format: 'png', showLegend: false, showLabels: false }));
    assert.deepEqual(revoked, ['blob:synthetic', 'blob:synthetic', 'blob:synthetic', 'blob:synthetic']);
  } finally {
    globalThis.Image = oldImage; globalThis.document = oldDocument;
    URL.createObjectURL = oldCreate; URL.revokeObjectURL = oldRevoke;
  }
});
