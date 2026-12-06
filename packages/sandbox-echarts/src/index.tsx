import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import * as echarts from 'echarts/core.js';
import { BarChart, LineChart, PieChart, ScatterChart } from 'echarts/charts.js';
import type { BarSeriesOption, LineSeriesOption, PieSeriesOption, ScatterSeriesOption } from 'echarts/charts.js';
import { AriaComponent, DataZoomComponent, GridComponent, LegendComponent, TooltipComponent } from 'echarts/components.js';
import type { AriaComponentOption, DataZoomComponentOption, GridComponentOption, LegendComponentOption, TooltipComponentOption } from 'echarts/components.js';
import { LabelLayout } from 'echarts/features.js';
import { CanvasRenderer, SVGRenderer } from 'echarts/renderers.js';
import type { ChartModel } from '@rds/sandbox-core';
// No dataset transforms, eval, WASM, Workers, maps, remote loaders or HTML toolbox.
echarts.use([BarChart, LineChart, PieChart, ScatterChart, GridComponent, LegendComponent, TooltipComponent, AriaComponent, DataZoomComponent, LabelLayout, CanvasRenderer, SVGRenderer]);
export type SandboxChartOption = echarts.ComposeOption<BarSeriesOption | LineSeriesOption | PieSeriesOption | ScatterSeriesOption | AriaComponentOption | DataZoomComponentOption | GridComponentOption | LegendComponentOption | TooltipComponentOption>;

/** Categorical palette tuned to stay distinguishable on both dark and light backgrounds.
 * Beyond its length, series repeat a colour with a different line style (see `seriesVisual`). */
export const CHART_PALETTE = ['#4e9bff', '#ff6b6b', '#3dd9a4', '#ffb547', '#b78cff', '#ff8ad8', '#5fd3f3', '#c3e36b', '#ff9b54', '#8fa2ff', '#f2d45c', '#e05f9a'] as const;
export type ChartTheme = 'dark' | 'light';
export const CHART_THEMES = {
  dark: { text: '#f5f7fa', muted: '#b8c1d1', axis: '#535d70', split: '#2b3443', background: '#0d141b', tooltip: '#1b2230', tooltipBorder: '#46536a' },
  light: { text: '#151a22', muted: '#4a5566', axis: '#9aa4b2', split: '#e3e7ed', background: '#ffffff', tooltip: '#ffffff', tooltipBorder: '#c9d0da' },
} as const;
const LINE_TYPES: NonNullable<LineSeriesOption['lineStyle']>['type'][] = ['solid', 'dashed', 'dotted', [10, 4, 2, 4]];
const DASH_ARRAYS = ['', '6 3', '1.5 3', '8 3 2 3'];
const SYMBOLS = ['circle', 'rect', 'triangle', 'diamond'] as const;

type Series = ChartModel['series'][number];
/** Colour and style variant for a series. Host colours win; otherwise palette + cycle-based variant. */
export function seriesVisual(series: Pick<Series, 'color' | 'variant' | 'paletteIndex'>, index: number): { color: string; variant: number } {
  if (series.color && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(series.color)) return { color: series.color, variant: Math.max(0, series.variant ?? 0) % 4 };
  const slot = Math.max(0, series.paletteIndex ?? index);
  return { color: CHART_PALETTE[slot % CHART_PALETTE.length]!, variant: Math.floor(slot / CHART_PALETTE.length) % 4 };
}
/** Ranking bars (one per driver/team) use the category's host colour, else a stable palette slot. */
export function categoryVisual(category: Pick<ChartModel['categories'][number], 'color' | 'variant' | 'paletteIndex'>, index: number): string {
  if (category.color && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(category.color)) return shade(category.color, Math.max(0, category.variant ?? 0) % 4);
  const slot = Math.max(0, category.paletteIndex ?? index);
  return shade(CHART_PALETTE[slot % CHART_PALETTE.length]!, Math.floor(slot / CHART_PALETTE.length) % 4);
}
/** Each bar/point over an unordered axis is an item (driver, team) and gets its own colour. */
const itemColored = (model: ChartModel) => model.xOrdered === false && (model.kind === 'bar' ? model.series.length === 1 || Boolean(model.itemColors) : model.kind === 'scatter' && Boolean(model.itemColors));
/** Partitions of the same item: full colour for the first (most recent), progressively lighter for the others. */
const toneOpacity = (tone: number, count: number) => count < 2 ? 1 : 1 - .62 * Math.min(1, tone / (count - 1));
/** Bars and slices cannot be dashed: variants become lighter/darker shades of the same colour. */
export function shade(color: string, variant: number): string {
  if (!variant) return color;
  const hex = color.length === 4 ? color.slice(1).split('').map(c => c + c).join('') : color.slice(1);
  const channels = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  const [target, amount] = [[255, .35], [0, .3], [255, .6]][(variant - 1) % 3] as [number, number];
  return '#' + channels.map(c => Math.round(c + (target - c) * amount).toString(16).padStart(2, '0')).join('');
}
const RENDERER_TEXT = {
  en: { legend: 'Chart legend', renderError: 'The chart could not be rendered. Use the table.', filtersAll: 'filters all series for this item', key: 'What the chart shows',
    xAxis: 'X axis', yAxis: 'Y axis', colours: 'Colours', bars: 'Bars', value: 'Value', point: 'Each point', slices: 'Slices', lowerBetter: 'lower is better', tones: 'Tones', fullTone: 'full colour', lightTone: 'lighter', shapes: 'Shapes', circle: 'circle', rect: 'square', triangle: 'triangle', diamond: 'diamond' },
  pt: { legend: 'Legenda do gráfico', renderError: 'Não foi possível renderizar o gráfico. Consulte a tabela.', filtersAll: 'filtra todas as séries deste item', key: 'O que o gráfico mostra',
    xAxis: 'Eixo X', yAxis: 'Eixo Y', colours: 'Cores', bars: 'Barras', value: 'Valor', point: 'Cada ponto', slices: 'Fatias', lowerBetter: 'menor é melhor', tones: 'Tons', fullTone: 'cor cheia', lightTone: 'mais claro', shapes: 'Formas', circle: 'círculo', rect: 'quadrado', triangle: 'triângulo', diamond: 'losango' },
};
export type RendererLabels = typeof RENDERER_TEXT.en;
const rendererText = (locale: string) => locale.toLowerCase().startsWith('pt') ? RENDERER_TEXT.pt : RENDERER_TEXT.en;

/** What each axis and colour represents, in reading order (shown above the chart and in exports). */
export function chartKey(model: ChartModel, locale: string): { name: string; value: string }[] {
  const text = rendererText(locale);
  const better = (label: string, inverse?: boolean) => inverse ? `${label} (${text.lowerBetter})` : label;
  const byTone = [...model.series].sort((a, b) => (a.tone ?? 0) - (b.tone ?? 0));
  const tones = model.itemColors && byTone.length > 1 ? `${byTone[0]!.label} (${text.fullTone}) ${byTone.length > 2 ? '→' : '·'} ${byTone.at(-1)!.label} (${text.lightTone})` : undefined;
  const shapes = model.itemColors && byTone.length > 1 && byTone.length <= SYMBOLS.length ? byTone.map((s, i) => `${s.label} (${text[SYMBOLS[i]!]})`).join(' · ') : undefined;
  const entries: [string, string | undefined][] = model.kind === 'pie' ? [[text.slices, model.itemLabel], [text.value, model.yLabel]]
    : model.kind === 'scatter' ? [[text.point, model.itemLabel], [text.xAxis, better(model.xLabel, model.xInverse)], [text.yAxis, better(model.yLabel, model.yInverse)], ...(model.itemColors ? [[text.shapes, shapes]] : [[text.colours, model.seriesLabel]]) as [string, string | undefined][]]
    : model.kind === 'bar' && model.xOrdered === false ? [[text.bars, model.xLabel], [text.value, better(model.yLabel, model.yInverse)], [text.colours, model.series.length > 1 && !model.itemColors ? model.seriesLabel : undefined], [text.tones, tones]]
    : [[text.xAxis, model.xLabel], [text.yAxis, better(model.yLabel, model.yInverse)], [text.colours, model.seriesLabel]];
  return entries.filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim() !== '').map(([name, value]) => ({ name, value }));
}
/** Heading of the legend: what its entries are. */
export function legendTitle(model: ChartModel): string | undefined {
  return model.kind === 'pie' ? model.itemLabel : model.kind === 'scatter' && model.itemColors ? model.itemLabel : itemColored(model) ? model.xLabel : model.seriesLabel;
}

/** Ranking used for legend order: last value for lines, totals for bars/pies; inverted when smaller is better. */
export function seriesRank(model: ChartModel, series: Series): number | null {
  if (model.kind === 'scatter') return null;
  if (model.kind === 'line') { for (let i = series.values.length - 1; i >= 0; i--) if (series.values[i] !== null) return series.values[i]!; return null; }
  const values = series.values.filter((v): v is number => v !== null);
  return values.length ? values.reduce((a, b) => a + b, 0) : null;
}
function compareRanks(model: ChartModel, a: number | null, b: number | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return model.yInverse ? a - b : b - a;
}
export function orderedLegend(model: ChartModel, series: Series[], locale: string): Series[] {
  const text = (a: string, b: string) => a.localeCompare(b, locale, { numeric: true }) || (a < b ? -1 : a > b ? 1 : 0);
  return [...series].sort((a, b) => compareRanks(model, seriesRank(model, a), seriesRank(model, b)) || text(a.label, b.label) || text(a.id, b.id));
}

export interface ImageExportOptions {
  format: 'svg' | 'png' | 'jpeg'; showLegend: boolean; showLabels: boolean; locale?: string;
  /** Default 'light' so exported files read well in documents and slides. */
  background?: 'light' | 'dark' | 'transparent';
  /** Second header line, e.g. a filter summary. */
  subtitle?: string;
  /** Footer line, e.g. data attribution and licence. */
  footer?: string;
}
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const cleanXml = (value: string) => Array.from(value, char => { const code = char.codePointAt(0)!; return code < 32 && ![9, 10, 13].includes(code) || code >= 0x7f && code <= 0x9f || code >= 0xd800 && code <= 0xdfff || code === 0xfffe || code === 0xffff ? '�' : char; }).join('');
const xmlText = (value: string) => cleanXml(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const truncate = (value: string, max: number) => { const chars = Array.from(value); return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : value; };

/** Server-side ECharts SVG inside our own escaped header, legend grid and attribution footer. */
export function renderExportSvg(model: ChartModel, options: Pick<ImageExportOptions, 'showLegend' | 'showLabels' | 'locale' | 'background' | 'subtitle' | 'footer'>): { svg: string; width: number; height: number } {
  if (typeof options.showLegend !== 'boolean' || typeof options.showLabels !== 'boolean' || model.series.length > 100) throw new Error('Invalid export options');
  const background = options.background ?? 'light';
  if (!['light', 'dark', 'transparent'].includes(background)) throw new Error('Invalid export options');
  let textSize = 0;
  const addText = (text: string) => { if (typeof text !== 'string' || text.length > 4000 || (textSize += text.length) > 1_000_000) throw new Error('Chart text exceeds export limits'); };
  for (const text of [model.title, model.description, model.xLabel, model.yLabel, options.subtitle ?? '', options.footer ?? '']) addText(text);
  if (model.categories.length > 20_000 || (model.slices?.length ?? 0) > 100) throw new Error('Chart exceeds export limits');
  for (const category of model.categories) addText(category.label);
  let pointCount = 0;
  for (const series of model.series) { addText(series.label); for (const label of series.valueLabels ?? []) addText(label); pointCount += series.points?.length ?? 0; if (pointCount > 20_000) throw new Error('Chart exceeds export limits'); for (const point of series.points ?? []) addText(point.label); }
  for (const slice of model.slices ?? []) addText(slice.label);
  const theme = CHART_THEMES[background === 'dark' ? 'dark' : 'light'];
  const width = 1200, chartHeight = 600, pad = 32;
  const key = chartKey(model, options.locale ?? 'en-US');
  const keyY = options.subtitle ? 90 : 66;
  const headerHeight = (options.subtitle ? 84 : 60) + (key.length ? 24 : 0);
  const columns = 4, columnWidth = (width - pad * 2) / columns, rowHeight = 22;
  const legendItems = itemColored(model) ? [] : options.showLegend && model.kind !== 'scatter' ? orderedLegend(model, model.series, options.locale ?? 'en-US') : options.showLegend ? [...model.series] : [];
  const legendRows = Math.ceil(legendItems.length / columns);
  const heading = legendItems.length ? legendTitle(model) : undefined;
  const legendTop = headerHeight + chartHeight + 12 + (heading ? 22 : 0);
  const legendHeight = legendRows ? legendRows * rowHeight + 12 : 0;
  const footerHeight = options.footer ? 34 : 8;
  const height = legendTop + legendHeight + footerHeight;
  const legend: string[] = [];
  legendItems.forEach((series, i) => {
    const index = model.series.indexOf(series);
    const { color, variant } = seriesVisual(series, index);
    const x = pad + (i % columns) * columnWidth, y = legendTop + Math.floor(i / columns) * rowHeight + 14;
    const label = cleanXml(series.label);
    legend.push(model.kind === 'line'
      ? `<line x1="${x}" y1="${y - 4}" x2="${x + 20}" y2="${y - 4}" stroke="${color}" stroke-width="3"${DASH_ARRAYS[variant] ? ` stroke-dasharray="${DASH_ARRAYS[variant]}"` : ''}/>`
      : `<rect x="${x}" y="${y - 10}" width="14" height="12" rx="2" fill="${shade(color, variant)}"/>`);
    legend.push(`<text x="${x + 28}" y="${y}" fill="${theme.text}" font-family="sans-serif" font-size="13"><title>${xmlText(label)}</title>${xmlText(truncate(label, 34))}</text>`);
  });
  const visibleModel: ChartModel = { ...model, title: cleanXml(model.title), description: cleanXml(model.description), xLabel: cleanXml(model.xLabel), yLabel: cleanXml(model.yLabel),
    categories: model.categories.map(c => ({ ...c, label: cleanXml(c.label) })),
    series: model.series.map(s => ({ ...s, label: cleanXml(s.label), ...(s.valueLabels ? { valueLabels: s.valueLabels.map(cleanXml) } : {}), ...(s.points ? { points: s.points.map(p => ({ ...p, label: cleanXml(p.label) })) } : {}) })),
    ...(model.slices ? { slices: model.slices.map(s => ({ ...s, label: cleanXml(s.label) })) } : {}),
    ...(model.kind === 'pie' ? { piePresentation: { showLegend: options.showLegend, showLabels: options.showLabels } } : {}) };
  const chart = echarts.init(null, undefined, { renderer: 'svg', ssr: true, width, height: chartHeight });
  let svg: string;
  try {
    chart.setOption(toEChartsOption(visibleModel, { theme: background === 'dark' ? 'dark' : 'light', locale: options.locale }), { notMerge: true });
    const inner = chart.renderToSVGString();
    // One flat SVG: no nested <svg>, no clip paths and no hover CSS, so documents, slides and
    // editors (LibreOffice, Office, Inkscape, librsvg viewers) all draw the chart.
    const body = inner.replace(/^[\s\S]*?<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, '').replace(/ class="zr\d*-cls-\d+"/g, '')
      .replace(/<clipPath\b[^>]*>[\s\S]*?<\/clipPath>/g, '').replace(/ clip-path="url\(#[^)"]*\)"/g, '');
    const parts = [`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`];
    if (background !== 'transparent') parts.push(`<rect width="${width}" height="${height}" fill="${theme.background}"/>`);
    parts.push(`<text x="${pad}" y="40" fill="${theme.text}" font-family="sans-serif" font-size="22" font-weight="700">${xmlText(model.title)}</text>`);
    if (options.subtitle) parts.push(`<text x="${pad}" y="66" fill="${theme.muted}" font-family="sans-serif" font-size="13">${xmlText(truncate(options.subtitle, 160))}</text>`);
    // A single plain text run: viewers with weak <tspan> support would overlap or collapse styled spans.
    if (key.length) parts.push(`<text x="${pad}" y="${keyY}" fill="${theme.text}" font-family="sans-serif" font-size="13">${xmlText(key.map(entry => `${entry.name}: ${truncate(cleanXml(entry.value), 60)}`).join(' · '))}</text>`);
    parts.push(`<g transform="translate(0 ${headerHeight})">${body}</g>`);
    if (heading) parts.push(`<text x="${pad}" y="${legendTop - 6}" fill="${theme.text}" font-family="sans-serif" font-size="13" font-weight="700">${xmlText(truncate(cleanXml(heading), 80))}</text>`);
    parts.push(...legend);
    if (options.footer) parts.push(`<text x="${pad}" y="${height - 12}" fill="${theme.muted}" font-family="sans-serif" font-size="11">${xmlText(truncate(options.footer, 200))}</text>`);
    parts.push('</svg>');
    svg = parts.join('');
  } finally { chart.dispose(); }
  if (new TextEncoder().encode(svg).length > MAX_IMAGE_BYTES) throw new Error('Image too large');
  return { svg, width, height };
}

/** Rasterizes only our local SVG; releases the object URL, image handlers and canvas. */
export async function exportChartImage(model: ChartModel, options: ImageExportOptions, signal?: AbortSignal): Promise<{ format: ImageExportOptions['format']; bytes: Uint8Array }> {
  if (!['svg', 'png', 'jpeg'].includes(options.format) || signal?.aborted) throw new Error('Invalid or cancelled export');
  const background = options.format === 'jpeg' && options.background === 'transparent' ? 'light' : options.background ?? 'light';
  const { svg, width, height } = renderExportSvg(model, { ...options, background });
  if (options.format === 'svg') return { format: 'svg', bytes: new TextEncoder().encode(svg) };
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  let disposableImage: HTMLImageElement | undefined;
  let disposableCanvas: HTMLCanvasElement | undefined;
  try {
    const image = disposableImage = new Image();
    const canvas = disposableCanvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    await new Promise<void>((resolve, reject) => {
      let done = false;
      const finish = (error?: Error) => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', abort); image.onload = null; image.onerror = null; error ? reject(error) : resolve(); };
      const abort = () => finish(new Error('Export aborted'));
      const timer = setTimeout(() => finish(new Error('Image rendering timed out')), 15000);
      image.onload = () => finish(); image.onerror = () => finish(new Error('Image rendering failed')); signal?.addEventListener('abort', abort, { once: true });
      try { if (signal?.aborted) abort(); else image.src = url; } catch { finish(new Error('Image rendering failed')); }
    });
    const context = canvas.getContext('2d'); if (!context) throw new Error('Canvas unavailable');
    if (background !== 'transparent') { context.fillStyle = CHART_THEMES[background === 'dark' ? 'dark' : 'light'].background; context.fillRect(0, 0, width, height); }
    context.drawImage(image, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      let done = false;
      const finish = (value?: Blob | null) => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', abort); value && value.type === `image/${options.format}` ? resolve(value) : reject(new Error('Image encoding failed or cancelled')); };
      const abort = () => finish();
      const timer = setTimeout(() => finish(), 15000);
      signal?.addEventListener('abort', abort, { once: true });
      try { if (signal?.aborted) abort(); else canvas.toBlob(finish, `image/${options.format}`, 0.92); } catch { finish(); }
    });
    if (signal?.aborted || blob.size > MAX_IMAGE_BYTES) throw new Error('Image too large or cancelled');
    return { format: options.format, bytes: new Uint8Array(await blob.arrayBuffer()) };
  } finally { if (disposableImage) { disposableImage.onload = null; disposableImage.onerror = null; disposableImage.removeAttribute('src'); } URL.revokeObjectURL(url); if (disposableCanvas) { disposableCanvas.width = 0; disposableCanvas.height = 0; } }
}

export interface ChartOptionSettings {
  theme?: ChartTheme;
  locale?: string;
  /** On-screen chart: animation, zoom for long axes. Off for exports and by default. */
  interactive?: boolean;
}
// ECharts rich text parses {style|text} even in formatter output. Never let
// source strings introduce rich-text tokens or additional control characters.
const tooltipText = (text: string) => text.replace(/[{}]/g, char => char === '{' ? '｛' : '｝').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
const safe = (v: number) => Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER;

/** Only translates a bounded, library-owned model. Never pass external ECharts options. */
export function toEChartsOption(model: ChartModel, settings: ChartOptionSettings = {}): SandboxChartOption {
  const theme = CHART_THEMES[settings.theme ?? 'dark'];
  const formatter = new Intl.NumberFormat(settings.locale ?? 'en-US', { maximumFractionDigits: 2 });
  const number = { format: (value: number) => formatter.format(Object.is(value, -0) ? 0 : value) };
  const visuals = model.series.map((s, index) => seriesVisual(s, index));
  const tooltipBase = { renderMode: 'richText' as const, confine: true, backgroundColor: theme.tooltip, borderColor: theme.tooltipBorder, textStyle: { color: theme.text, fontSize: 12 } };
  // ECharts builds coloured markers for each tooltip param (a library-owned rich-text token); fall back to a plain dot.
  const markerOf = (param: unknown) => { const marker = param && typeof param === 'object' && 'marker' in param ? (param as { marker?: unknown }).marker : undefined; return typeof marker === 'string' && /^\{[A-Za-z0-9_]{1,40}\|\}\s*$/.test(marker) ? `${marker.trimEnd()} ` : '● '; };
  const base = { animation: Boolean(settings.interactive), animationDuration: 300, animationDurationUpdate: 250, color: [...CHART_PALETTE], backgroundColor: 'transparent', textStyle: { color: theme.text, fontFamily: 'sans-serif' },
    aria: { enabled: true, label: { enabled: true, description: model.description }, decal: { show: false } }, legend: { show: false, selectedMode: false as const } };
  const axisCommon = { axisLabel: { color: theme.muted }, axisLine: { lineStyle: { color: theme.axis } }, nameTextStyle: { color: theme.text, fontSize: 12, fontWeight: 600 as const } };
  // The vertical axis name sits horizontally above the axis, where it can be read without tilting your head.
  const topName = (name: string, inverse?: boolean) => ({ name, nameLocation: inverse ? 'start' as const : 'end' as const, nameGap: 14, nameTextStyle: { ...axisCommon.nameTextStyle, align: 'left' as const, padding: [0, 0, 0, -44] } });
  if (model.kind === 'pie' || model.kind === 'scatter') {
    if (model.series.length > 100) throw new Error('Invalid chart model');
    if (model.kind === 'pie') {
      if (!model.slices?.length || model.slices.length > 100 || model.slices.some(s => !safe(s.value) || s.value < 0) || !model.slices.some(s => s.value > 0)) throw new Error('Invalid pie model');
      return { ...base, tooltip: { ...tooltipBase, trigger: 'item', formatter: params => { const p = Array.isArray(params) ? params[0] : params; return p && typeof p.value === 'number' ? `${tooltipText(String(p.name))}: ${number.format(p.value)} (${number.format(Number(p.percent ?? 0))}%)` : ''; } },
        series: [{ type: 'pie', radius: ['32%', '68%'], center: ['50%', '52%'], stillShowZeroSum: false, itemStyle: { borderColor: theme.background, borderWidth: 2 }, label: { show: model.piePresentation?.showLabels ?? true, color: theme.muted, formatter: '{b}' }, labelLine: { lineStyle: { color: theme.axis } },
          data: model.slices.map((s, i) => { const index = model.series.findIndex(series => series.id === s.id); const visual = index >= 0 ? visuals[index]! : seriesVisual({}, i); return { id: s.id, name: s.label, value: s.value, itemStyle: { color: shade(visual.color, visual.variant) } }; }), emphasis: { scale: true, scaleSize: 4 } }] };
    }
    if (model.series.reduce((n, s) => n + (s.points?.length ?? 0), 0) > 20_000 || model.series.some(s => !s.points || s.points.some(p => p.value.length !== 2 || p.value.some(v => !safe(v))))) throw new Error('Invalid scatter model');
    const values = model.series.flatMap(s => s.points!.map(p => p.value));
    // Gains and losses: keep zero in view, with the same room on both sides.
    const reach = model.zeroLine && values.length ? Math.ceil(Math.max(1, ...values.map(value => Math.abs(value[1])))) : undefined;
    const xs = values.map(value => value[0]);
    const xBounds = reach ? { min: Math.floor(Math.min(...xs) - .5), max: Math.ceil(Math.max(...xs) + .5) } : undefined;
    // Name the points while they can still be read; the tooltip always has the details.
    const named = model.itemColors && values.length <= 60;
    const category = (index?: number) => index === undefined ? undefined : model.categories[index];
    const left = xBounds ? model.xInverse ? xBounds.max : xBounds.min : 0;
    const side = (text: string, top: boolean) => ({ value: [left, top !== Boolean(model.yInverse) ? reach! : -reach!],
      label: { show: true, formatter: tooltipText(text), position: top ? [10, 8] : [10, -8], align: 'left' as const, verticalAlign: top ? 'top' as const : 'bottom' as const, color: theme.muted, fontSize: 13, fontWeight: 600 as const } });
    return { ...base, grid: { left: 64, right: named ? 110 : 28, bottom: 56, top: 40 },
      tooltip: { ...tooltipBase, trigger: 'item', formatter: params => {
        const p = Array.isArray(params) ? params[0] : params;
        const series = p && Number.isInteger(p.seriesIndex) ? model.series[p.seriesIndex!] : undefined;
        const point = series?.points?.[p!.dataIndex];
        if (!series || !point) return '';
        const item = category(point.category)?.label;
        return [`${markerOf(p)}${tooltipText(item ?? series.label)}`, ...(item === undefined ? [tooltipText(point.label)] : model.series.length > 1 ? [tooltipText(series.label)] : []), `${tooltipText(model.xLabel)}: ${number.format(point.value[0])}`, `${tooltipText(model.yLabel)}: ${number.format(point.value[1])}`].join('\n');
      } },
      xAxis: { type: 'value', name: model.xLabel, nameLocation: 'middle', nameGap: 34, ...(xBounds ?? { scale: true }), inverse: Boolean(model.xInverse), position: 'bottom' as const, splitLine: { lineStyle: { color: theme.split } }, ...axisCommon, axisLine: { ...axisCommon.axisLine, onZero: false } },
      yAxis: { type: 'value', ...(reach ? { min: -reach, max: reach } : { scale: true }), inverse: Boolean(model.yInverse), splitLine: { lineStyle: { color: theme.split } }, ...axisCommon, ...topName(model.yLabel, model.yInverse), position: 'left' as const, axisLine: { ...axisCommon.axisLine, onZero: false } },
      series: [...model.series.map((s, index) => ({ id: s.id, name: s.label, type: 'scatter' as const, clip: Boolean(settings.interactive), itemStyle: { color: visuals[index]!.color, opacity: .9 }, symbol: SYMBOLS[model.itemColors ? (s.tone ?? index) % SYMBOLS.length : visuals[index]!.variant], symbolSize: model.itemColors ? 13 : 10,
        ...(named ? { label: { show: true, position: 'right' as const, color: theme.text, fontSize: 11, formatter: (p: { dataIndex: number }) => tooltipText(truncate(category(s.points![p.dataIndex]?.category)?.label ?? '', 22)) }, labelLayout: { hideOverlap: true } } : {}),
        data: s.points!.map(p => ({ id: p.id, name: p.label, value: p.value, ...(model.itemColors && category(p.category) ? { itemStyle: { color: categoryVisual(category(p.category)!, p.category!) } } : {}) })) })),
      ...(reach ? [
        { id: '__rds_zero__', type: 'line' as const, silent: true, symbol: 'none', animation: false, z: 1, lineStyle: { type: 'dashed' as const, width: 1.5, color: theme.muted, opacity: .7 }, data: [[xBounds!.min, 0], [xBounds!.max, 0]] },
        { id: '__rds_sides__', type: 'scatter' as const, silent: true, symbolSize: 1, z: 1, itemStyle: { color: 'transparent' }, data: [side(model.yInverse ? model.zeroLine!.negative : model.zeroLine!.positive, true), side(model.yInverse ? model.zeroLine!.positive : model.zeroLine!.negative, false)] },
      ] : [])] } as SandboxChartOption;
  }
  if (!['line', 'bar'].includes(model.kind) || model.series.length > 100 || model.categories.length * model.series.length > 20_000 || model.series.some(s => s.values.length !== model.categories.length || s.values.some(v => v !== null && (!Number.isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER)))) throw new Error('Invalid chart model');
  const horizontal = model.kind === 'bar' && model.xOrdered === false;
  // Rankings: categories sorted by their total, best first.
  const order = model.categories.map((_, i) => i);
  if (horizontal) {
    const totals = order.map(i => model.series.reduce<number | null>((sum, s) => s.values[i] === null ? sum : (sum ?? 0) + s.values[i]!, null));
    order.sort((a, b) => compareRanks(model, totals[a]!, totals[b]!) || a - b);
  }
  const categories = order.map(i => model.categories[i]!);
  const axisTooltip: NonNullable<TooltipComponentOption['formatter']> = params => {
    const list = Array.isArray(params) ? params : [params];
    const position = list[0]?.dataIndex;
    if (!Number.isInteger(position) || !categories[position!]) return '';
    const source = order[position!]!;
    const rows = model.series.map((s, index) => ({ s, index, value: s.values[source] })).filter((row): row is { s: Series; index: number; value: number } => typeof row.value === 'number' && Number.isFinite(row.value))
      .sort((a, b) => (model.yInverse ? a.value - b.value : b.value - a.value) || (a.s.label < b.s.label ? -1 : a.s.label > b.s.label ? 1 : a.s.id < b.s.id ? -1 : a.s.id > b.s.id ? 1 : 0));
    if (!rows.length) return '';
    const header = rows.find(row => row.s.valueLabels?.[source])?.s.valueLabels?.[source] ?? categories[position!]!.label;
    const shown = rows.slice(0, 25);
    const markers = new Map(list.map(param => [param?.seriesIndex, markerOf(param)]));
    return [tooltipText(header), ...shown.map(row => `${markers.get(row.index) ?? '● '}${tooltipText(row.s.label)}: ${number.format(row.value)}`), ...(rows.length > shown.length ? [`+${rows.length - shown.length}`] : [])].join('\n');
  };
  const zoom = Boolean(settings.interactive) && categories.length > 30;
  const endLabels = model.kind === 'line' && model.series.length > 0 && model.series.length <= 12;
  const categoryAxis = { type: 'category' as const, data: categories.map(c => c.label), ...axisCommon, axisLabel: { color: theme.muted, hideOverlap: true, ...(horizontal ? { width: 150, overflow: 'truncate' as const } : {}) }, axisTick: { alignWithLabel: true } };
  const valueAxis = { type: 'value' as const, name: model.yLabel, nameLocation: 'middle' as const, nameGap: horizontal ? 30 : 46, splitLine: { lineStyle: { color: theme.split } }, ...axisCommon };
  const series = model.series.map((s, index) => {
    const { color, variant } = visuals[index]!;
    const perItem = itemColored(model);
    const data = order.map(i => { const value = s.values[i]; return value === null ? null : { value, name: s.valueLabels?.[i] ?? model.categories[i]?.label, ...(perItem ? { itemStyle: { color: categoryVisual(model.categories[i]!, i), ...(s.tone ? { opacity: toneOpacity(s.tone, model.series.length) } : {}) } } : {}) }; });
    // No draw-in animation for lines: WebKit can leave the reveal clip stuck when options change mid-animation.
    if (model.kind === 'line') return { id: s.id, name: s.label, type: 'line', data, animation: false, clip: Boolean(settings.interactive), connectNulls: false, smooth: false, showSymbol: categories.length <= 40, symbol: SYMBOLS[variant], symbolSize: 6,
      itemStyle: { color }, lineStyle: { width: 2.2, type: LINE_TYPES[variant] },
      // Hover never restyles lines: the axis tooltip "highlights" every series at once, so any emphasis would bold them all.
      emphasis: { disabled: true, lineStyle: { width: 2.2 } },
      ...(endLabels ? { endLabel: { show: true, color, fontSize: 11, formatter: () => tooltipText(truncate(s.label, 22)) }, labelLayout: { moveOverlap: 'shiftY' as const } } : {}) } as LineSeriesOption;
    return { id: s.id, name: s.label, type: 'bar', data, clip: Boolean(settings.interactive), barMaxWidth: 26, itemStyle: { color: shade(color, variant), borderRadius: horizontal ? [0, 3, 3, 0] : [3, 3, 0, 0] },
      ...(horizontal && model.series.length === 1 ? { label: { show: true, position: 'right' as const, color: theme.muted, formatter: (p: { value?: unknown }) => typeof p.value === 'number' ? number.format(p.value) : '' } } : {}) } as BarSeriesOption;
  });
  return {
    ...base,
    grid: horizontal ? { left: 170, right: 48, top: 16, bottom: 48 } : { left: 60, right: endLabels ? 150 : 24, top: 40, bottom: zoom ? 84 : 52 },
    // No HTML interpolation, callbacks from documents, CSS strings or URL actions.
    tooltip: { ...tooltipBase, trigger: 'axis', axisPointer: { type: model.kind === 'line' ? 'line' : 'shadow', lineStyle: { color: theme.axis } }, formatter: axisTooltip },
    ...(zoom ? { dataZoom: [{ type: 'inside', xAxisIndex: 0 }, { type: 'slider', xAxisIndex: 0, height: 16, bottom: 12, borderColor: theme.axis, textStyle: { color: theme.muted } }] } : {}),
    xAxis: horizontal ? { ...valueAxis, name: model.yLabel } : { ...categoryAxis, name: model.xLabel, nameLocation: 'middle', nameGap: 32 },
    yAxis: horizontal ? { ...categoryAxis, inverse: true } : { ...valueAxis, ...topName(model.yLabel, model.yInverse), inverse: Boolean(model.yInverse) },
    series,
  };
}

function canvasAvailable(): boolean {
  try { return typeof document.createElement('canvas').getContext('2d')?.fillRect === 'function'; } catch { return false; }
}
export interface LegendSelection { fieldId: string; referenceModel?: ChartModel; options: { value: string | number | boolean; label: string }[]; selected: (string | number | boolean)[]; disabled: boolean; onToggle: (value: string | number | boolean) => void }
export function EChartsRenderer({ model, locale, unifyLegends = true, onVisibleModelChange, legendSelection, theme = 'dark', labels }: { model: ChartModel; locale: string; unifyLegends?: boolean; onVisibleModelChange?: (model: ChartModel) => void; legendSelection?: LegendSelection; theme?: ChartTheme; labels?: Partial<RendererLabels> }) {
  const text = { ...rendererText(locale), ...labels };
  const baseline = legendSelection?.referenceModel ?? model;
  const styledModel = useMemo<ChartModel>(() => ({ ...model,
    series: model.series.map((s, index) => { const found = baseline.series.findIndex(item => item.id === s.id); return { ...s, paletteIndex: found < 0 ? index : found }; }),
    categories: model.categories.map((c, index) => { const found = baseline.categories.findIndex(item => item.key === c.key); return { ...c, paletteIndex: found < 0 ? index : found, ...(found >= 0 && baseline.categories[found]!.color ? { color: baseline.categories[found]!.color, variant: baseline.categories[found]!.variant } : {}) }; }) }), [model, baseline]);
  const container = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const drawn = useRef<{ chart: echarts.ECharts; signature: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => { setSelected([]); }, [model]);
  const displayModel = useMemo<ChartModel>(() => !legendSelection && selected.length ? { ...styledModel, series: styledModel.series.filter(s => selected.includes(s.id)), ...(model.slices ? { slices: model.slices.filter(s => selected.includes(s.id)) } : {}) } : styledModel, [styledModel, selected, legendSelection, model]);
  useEffect(() => { onVisibleModelChange?.(displayModel); }, [displayModel, onVisibleModelChange]);
  // One chart instance per mounted surface (and locale); options are replaced in place.
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    let observer: ResizeObserver | undefined;
    const resize = () => {
      if (!node.clientWidth || !node.clientHeight) return;
      try { chartRef.current?.resize({ width: node.clientWidth, height: node.clientHeight }); } catch { setFailed(true); }
    };
    try {
      // Canvas on screen: WebKitGTK can lose SVG lines when it repaints parts of the chart. The extra
      // resolution keeps it sharp under app zoom. SVG remains for exports and where canvas is missing.
      chartRef.current = echarts.init(node, undefined, { ...(canvasAvailable() ? { renderer: 'canvas' as const, devicePixelRatio: Math.max(2, window.devicePixelRatio || 1) } : { renderer: 'svg' as const }), locale: locale.toLowerCase().startsWith('pt') ? 'PT-br' : 'EN', width: node.clientWidth || 640, height: node.clientHeight || 340 });
      // Never leave a series highlighted after the pointer is released or leaves the chart.
      const chart = chartRef.current;
      const reset = () => { try { chart.dispatchAction({ type: 'downplay' }); } catch { /* chart disposed */ } };
      chart.getZr().on('mouseup', reset);
      chart.on('globalout', reset);
      if (typeof ResizeObserver !== 'undefined') { observer = new ResizeObserver(resize); observer.observe(node); }
      else window.addEventListener('resize', resize);
    } catch { setFailed(true); }
    return () => { observer?.disconnect(); window.removeEventListener('resize', resize); chartRef.current?.dispose(); chartRef.current = null; };
  }, [locale]);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    try {
      setFailed(false);
      if (!displayModel.series.length) { drawn.current = null; chart.clear(); return; }
      // Equal data arrives as new objects (legend facets, titles): redrawing it would only flash the chart.
      const signature = JSON.stringify([{ ...displayModel, title: '', description: '' }, theme]);
      if (drawn.current?.chart === chart && drawn.current.signature === signature) return;
      chart.setOption(toEChartsOption(displayModel, { theme, locale, interactive: true }), { notMerge: true });
      drawn.current = { chart, signature };
    } catch { setFailed(true); }
  }, [displayModel, theme, locale]);
  const swatch = (series: Series, index: number, width = 24) => {
    const { color, variant } = seriesVisual(series, index);
    return model.kind === 'line'
      ? <line x1="0" y1="4" x2={width} y2="4" stroke={color} strokeWidth="3" strokeDasharray={DASH_ARRAYS[variant] || undefined} />
      : <rect x="0" y="0" width={Math.min(width, 14)} height="8" rx="2" fill={shade(color, variant)} />;
  };
  const legendSeries = legendSelection?.referenceModel?.series ?? model.series;
  const showLegend = model.kind !== 'pie' || model.piePresentation?.showLegend !== false;
  const compareText = (a: string, b: string) => a.localeCompare(b, locale, { numeric: true }) || (a < b ? -1 : a > b ? 1 : 0);
  let items: ReactElement[] = [];
  const rankingLegend = Boolean(legendSelection && (baseline.kind === 'bar' && baseline.xOrdered === false || baseline.kind === 'scatter' && baseline.itemColors) && legendSelection.fieldId === (baseline.xFieldId ?? model.xFieldId));
  if (showLegend && legendSelection && rankingLegend) {
    // Rankings: the legend lists the ranked items (drivers, teams) and filters them.
    const total = (key: number) => baseline.series.reduce<number | null>((sum, s) => s.values[key] === null || s.values[key] === undefined ? sum : (sum ?? 0) + s.values[key]!, null);
    const position = (value: string | number | boolean) => baseline.categories.findIndex(c => c.value === value);
    items = [...legendSelection.options].sort((a, b) => { const x = position(a.value), y = position(b.value); return compareRanks(baseline, x < 0 ? null : total(x), y < 0 ? null : total(y)) || compareText(a.label, b.label); }).map(item => {
      const index = position(item.value);
      const fill = index < 0 ? '#5a6679' : itemColored(baseline) ? categoryVisual(baseline.categories[index]!, index) : seriesVisual(baseline.series[0] ?? {}, 0).color;
      return <li key={JSON.stringify(item.value)}><button type="button" title={item.label} aria-label={item.label} disabled={legendSelection!.disabled} aria-pressed={legendSelection!.selected.includes(item.value)} onClick={() => legendSelection!.onToggle(item.value)}><svg width="24" height="8" role="img" aria-label={item.label}><rect x="0" y="0" width="14" height="8" rx="2" fill={fill} /></svg>{item.label}</button></li>;
    });
  } else if (showLegend && legendSelection && unifyLegends) {
    const best = (value: string | number | boolean) => baseline.series.filter(series => series.dimensions?.[legendSelection.fieldId] === value).map(series => seriesRank(baseline, series)).reduce<number | null>((a, b) => compareRanks(baseline, a, b) <= 0 ? a : b, null);
    items = [...legendSelection.options].sort((a, b) => compareRanks(baseline, best(a.value), best(b.value)) || compareText(a.label, b.label) || compareText(JSON.stringify(a.value), JSON.stringify(b.value))).map(item => {
      const matches = baseline.series.flatMap((series, index) => series.dimensions?.[legendSelection.fieldId] === item.value ? [index] : []);
      const names = matches.map(index => baseline.series[index]!.label).join('; ');
      return <li key={JSON.stringify(item.value)}><button type="button" title={names || item.label} aria-label={matches.length ? `${item.label}: ${names}` : item.label} disabled={legendSelection.disabled} aria-pressed={legendSelection.selected.includes(item.value)} onClick={() => legendSelection.onToggle(item.value)}><svg width="24" height="8" viewBox={`0 0 ${Math.max(1, matches.length) * 18} 8`} preserveAspectRatio="none" role="img" aria-label={names || item.label}>{matches.map((index, i) => <g key={index} transform={`translate(${i * 18} 0)`}><title>{baseline.series[index]!.label}</title>{swatch(baseline.series[index]!, index, 18)}<rect x="0" y="0" width="18" height="8" fill="transparent" /></g>)}</svg>{item.label}</button></li>;
    });
  } else if (showLegend) {
    items = orderedLegend(baseline, legendSeries, locale).map(series => ({ series, index: baseline.series.findIndex(s => s.id === series.id) })).map(({ series, index }) => {
      const value = legendSelection && series.dimensions?.[legendSelection.fieldId];
      const filterable = value !== undefined && value !== null && legendSelection?.options.some(option => option.value === value);
      const description = filterable ? `${series.label} — ${text.filtersAll}` : series.label;
      return <li key={series.id}><button type="button" title={description} aria-label={description} disabled={Boolean(legendSelection && (!filterable || legendSelection.disabled))} aria-pressed={filterable ? legendSelection!.selected.includes(value!) : selected.includes(series.id)} onClick={() => { if (filterable) legendSelection!.onToggle(value!); else if (!legendSelection) setSelected(selected.includes(series.id) ? selected.filter(id => id !== series.id) : [...selected, series.id]); }}><svg width="24" height="8" role="img" aria-label={series.label}><title>{series.label}</title>{swatch(series, index < 0 ? 0 : index)}</svg>{series.label}</button></li>;
    });
  }
  const key = chartKey(model, locale);
  const heading = rankingLegend ? baseline.itemLabel ?? baseline.xLabel : legendTitle(baseline);
  return <>{failed && <p role="alert">{text.renderError}</p>}
    {key.length > 0 && <dl className="rds-sb-chart-key" aria-label={text.key}>{key.map(entry => <div key={entry.name}><dt>{entry.name}</dt><dd>{entry.value}</dd></div>)}</dl>}
    <div ref={container} className="rds-sb-chart-surface" role="img" aria-label={model.description} />
    {showLegend && <div className="rds-sb-legend-scroll" role="region" aria-label={heading ? `${text.legend}: ${heading}` : text.legend}>{heading && <p className="rds-sb-legend-title">{heading}</p>}<ul className="rds-sb-legend">{items}</ul></div>}</>;
}
