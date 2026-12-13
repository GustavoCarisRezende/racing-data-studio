import { assertQuery, assertResult, assertVisualization, compareDecimal, configurationQuery, isScalarOfType, parseAnalysisDocument, parseModelDocument, parseModelDocumentV3, visualizationDimensions, SandboxError } from '@rds/sandbox-contracts';
import type { AnalysisDocument, AnalysisPreset, ChartKind, DatasetDescriptor, ExportArtifact, FieldDescriptor, Filter, LocalizedText, ModelDocument, PieConfiguration, QueryRequest, QueryResult, ResolvedSelection, SavedModelDocument, SavedModelDocumentV3, Scalar, SeriesStyleHint, TableConfiguration, VisualizationSpec } from '@rds/sandbox-contracts';
export { visualizationDimensions } from '@rds/sandbox-contracts';

/** All user-facing text produced by the core lives here, keyed by language. */
const CORE_TEXT = {
  en: { sum: 'sum', mean: 'mean', min: 'minimum', max: 'maximum', count: 'count', countDistinct: 'distinct count', other: 'Other', unifiedEvents: 'Unified events',
    missingOmitted: 'Missing values omitted', rowsExact: 'rows; exact values in the table', runningBefore: 'cumulative (whole selection)', runningFiltered: 'cumulative', selectedCount: 'selected', between: 'to', missing: 'missing', present: 'present', contains: 'contains' },
  pt: { sum: 'soma', mean: 'média', min: 'mínimo', max: 'máximo', count: 'contagem', countDistinct: 'contagem distinta', other: 'Outros', unifiedEvents: 'Eventos unificados',
    missingOmitted: 'Valores ausentes omitidos', rowsExact: 'linhas; valores exatos na tabela', runningBefore: 'acumulado (seleção inteira)', runningFiltered: 'acumulado', selectedCount: 'selecionados', between: 'a', missing: 'ausente', present: 'presente', contains: 'contém' },
} as const;
export type CoreText = { readonly [K in keyof typeof CORE_TEXT.en]: string };
export function coreText(locale: string): CoreText { return locale.toLowerCase().startsWith('pt') ? CORE_TEXT.pt : CORE_TEXT.en; }

export function localize(text: LocalizedText, locale: string): string {
  const translations = text.translations;
  const language = locale.split('-')[0] ?? locale;
  const exact = translations && Object.hasOwn(translations, locale) ? translations[locale] : undefined;
  const generic = translations && Object.hasOwn(translations, language) ? translations[language] : undefined;
  return exact?.trim() ? exact : generic?.trim() ? generic : text.fallback;
}
/** Reuse within a result/page; no unbounded global formatter cache. */
export function createValueFormatter(locale: string): (value: Scalar, type: string) => string {
  const numbers = new Intl.NumberFormat(locale);
  const separator = numbers.formatToParts(1.1).find(p => p.type === 'decimal')?.value ?? '.';
  let dates: Intl.DateTimeFormat | undefined;
  let instants: Intl.DateTimeFormat | undefined;
  return (value, type) => {
  if (value === null) return '—';
  if (type === 'integer') return numbers.format(value as number);
  // Decimal strings are kept exact, including beyond JS's safe numeric range.
  if (type === 'decimal') {
    const [whole, fraction] = String(value).split('.');
    return numbers.format(whole === '-0' ? -0 : BigInt(whole!)) + (fraction ? separator + fraction : '');
  }
  if (type === 'date') { dates ??= new Intl.DateTimeFormat(locale, { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }); return dates.format(new Date(`${value}T00:00:00Z`)); }
  if (type === 'datetime') { instants ??= new Intl.DateTimeFormat(locale, { timeZone: 'UTC', dateStyle: 'short', timeStyle: 'short' }); return instants.format(new Date(String(value))) + ' UTC'; }
  return String(value);
  };
}
export function formatScalar(value: Scalar, type: string, locale: string): string {
  return createValueFormatter(locale)(value, type);
}
export function fieldValueLabel(field: FieldDescriptor, value: Scalar, locale: string, fallback?: string): string {
  const fixed = field.valueLabels?.find(item => item.value === value);
  return fixed ? localize(fixed.label, locale) : fallback?.trim() ? fallback : formatScalar(value, field.type, locale);
}
export function availableDimensions(d: DatasetDescriptor) {
  return d.fields.filter(f => f.role === 'dimension' && f.availability !== 'unavailable');
}
export function defaultVisualization(d: DatasetDescriptor): VisualizationSpec | null {
  const dimensions = availableDimensions(d);
  for (const metric of d.metrics) {
    if (d.fields.find(f => f.id === metric.fieldId)?.availability === 'unavailable') continue;
    if ((metric.requiredDimensions ?? []).some(key => !dimensions.some(f => f.id === key))) continue;
    const candidates = [...dimensions.filter(f => f.ordered), ...dimensions.filter(f => !f.ordered)].filter(f => metric.groupableBy.includes(f.id));
    for (const x of candidates) {
      const candidate = withRequiredDimensions(d, { kind: 'table', x: x.id, metric: { metricId: metric.id, aggregation: metric.defaultAggregation }, series: null, comparison: null, runningSum: false });
      if (candidate) { try { assertVisualization(candidate, d); return candidate; } catch { /* Try another compatible grain/metric. */ } }
    }
  }
  return null;
}
export function withRequiredDimensions(d: DatasetDescriptor, input: VisualizationSpec): VisualizationSpec | null {
  const v = { ...input };
  const required = [...new Set([...(d.metrics.find(m => m.id === v.metric.metricId)?.requiredDimensions ?? []), ...(v.kind === 'scatter' ? d.metrics.find(m => m.id === v.secondaryMetric?.metricId)?.requiredDimensions ?? [] : []), ...(d.capabilities.multiSelection ? [d.capabilities.multiSelection.fieldId] : [])])];
  for (const key of required) {
    if (visualizationDimensions(v).includes(key)) continue;
    if ((d.capabilities.comparisonDimensions.includes(key) || d.capabilities.multiSelection?.fieldId === key) && (v.comparison === null || !required.includes(v.comparison))) v.comparison = key;
    else if (v.series === null || !required.includes(v.series)) v.series = key;
    else if (d.capabilities.queryVersions?.includes(3) && visualizationDimensions(v).length < d.capabilities.maxDimensions) v.extraDimensions = [...v.extraDimensions ?? [], key];
    else return null;
  }
  while (visualizationDimensions(v).length > d.capabilities.maxDimensions) {
    if (v.extraDimensions?.some(key => !required.includes(key))) v.extraDimensions = v.extraDimensions.filter(key => required.includes(key));
    else if (v.series && !required.includes(v.series)) v.series = null;
    else if (v.comparison && !required.includes(v.comparison)) v.comparison = null;
    else return null;
  }
  return v;
}
/** Explicitly replace the table query grain; never sum already aggregated rows. */
export function summarizeTableBy(d: DatasetDescriptor, input: VisualizationSpec, fieldId: string): VisualizationSpec | null {
  const metric = d.metrics.find(m => m.id === input.metric.metricId);
  const field = d.fields.find(f => f.id === fieldId);
  if (input.kind !== 'table' || !metric || !field || field.role !== 'dimension' || field.availability === 'unavailable' || !metric.groupableBy.includes(fieldId)) return null;
  // Profiles define a fixed grain, chronology and partition. Replacing that
  // grain is not a meaningful reaggregation of the cumulative measure.
  if (input.calculation) return null;
  if (input.runningSum && !field.ordered) return null;
  const candidate = withRequiredDimensions(d, { ...input, x: fieldId, series: null, comparison: null, extraDimensions: undefined, secondaryMetric: undefined, table: undefined });
  if (!candidate) return null;
  try { assertVisualization(candidate, d); return candidate; } catch { return null; }
}
export function chartAvailable(kind: ChartKind, d: DatasetDescriptor, v: VisualizationSpec): boolean {
  if (!d.capabilities.charts.includes(kind) || (kind !== 'table' && !d.capabilities.completeGroupedQueries)) return false;
  if (kind === 'scatter') return compatibleScatterMetrics(d, v).length > 0;
  return kind !== 'line' || Boolean(d.fields.find(f => f.id === v.x)?.ordered);
}
/** Only used for an explicit chart-type change, never while opening a saved document. */
export function forPie(d: DatasetDescriptor, input: VisualizationSpec): VisualizationSpec {
  const v = { ...input, kind: 'pie' as const, runningSum: false };
  delete v.calculation; delete v.cumulativeScope; delete v.secondaryMetric;
  if (input.calculation) delete v.extraDimensions;
  const metric = d.metrics.find(m => m.id === v.metric.metricId)!;
  const axis = d.fields.find(f => f.id === v.x);
  if (axis?.ordered) {
    const category = availableDimensions(d).find(f => f.id === v.series && !f.ordered && metric.groupableBy.includes(f.id))
      ?? availableDimensions(d).find(f => !f.ordered && f.id !== v.comparison && f.id !== d.capabilities.multiSelection?.fieldId && metric.groupableBy.includes(f.id));
    if (category && !(metric.requiredDimensions ?? []).includes(v.x)) { v.x = category.id; if (v.series === category.id) v.series = null; }
  }
  if (v.series === v.x) v.series = null;
  if (v.comparison === v.x) v.comparison = null;
  const next = withRequiredDimensions(d, v);
  if (!next) throw new SandboxError('INVALID_QUERY', 'No compatible pie grouping');
  return next;
}
/** Canonical editable content; ignores object insertion order and AND/OR filter order, not table column order. */
export function editableKey(datasetId: string, title: string, visualization: VisualizationSpec, filters: Filter[]): string {
  const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical) : value !== null && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().filter(key => typeof (value as Record<string, unknown>)[key] !== 'function' && (value as Record<string, unknown>)[key] !== undefined).map(key => [key, canonical((value as Record<string, unknown>)[key])])) : value;
  const compare = (a: string, b: string) => a === b ? 0 : a < b ? -1 : 1;
  const normalized = filters.map(f => f.op === 'in' ? { ...f, values: [...new Map(f.values.map(value => [JSON.stringify(value), value])).values()].sort((a, b) => compare(JSON.stringify(a), JSON.stringify(b))) } : f).sort((a, b) => compare(a.fieldId, b.fieldId));
  return JSON.stringify(canonical([datasetId, title, visualization, normalized]));
}
export function compatibleScatterMetrics(d: DatasetDescriptor, v: VisualizationSpec) {
  const dimensions = visualizationDimensions(v);
  return d.metrics.filter(m => m.id !== v.metric.metricId && d.fields.find(f => f.id === m.fieldId)?.availability !== 'unavailable' && dimensions.every(key => m.groupableBy.includes(key)) && (m.requiredDimensions ?? []).every(key => dimensions.includes(key)));
}
export function buildQuery(d: DatasetDescriptor, selection: ResolvedSelection, v: VisualizationSpec, filters: Filter[], requestId: string, options: { legacyPinned?: boolean } = {}): QueryRequest {
  assertVisualization(v, d);
  if (!chartAvailable(v.kind, d, v)) throw new SandboxError('INVALID_QUERY', 'Unsupported chart/axis');
  const dimensions = visualizationDimensions(v);
  if (!options.legacyPinned && d.capabilities.multiSelection && !dimensions.includes(d.capabilities.multiSelection.fieldId)) throw new SandboxError('INVALID_QUERY', 'Selection dimension must be preserved');
  const query = configurationQuery(d, selection, v, filters, requestId);
  assertQuery(query, d);
  return query;
}
/** Explicit opt-in, never called while opening an old document. Provider fixes the grain. */
export function withCalculationProfile(d: DatasetDescriptor, v: VisualizationSpec, profileId: string): VisualizationSpec {
  const p = d.capabilities.runningSumProfiles?.find(p => p.id === profileId);
  if (!p) throw new SandboxError('INVALID_QUERY', 'Unavailable calculation profile');
  const comparison = d.capabilities.multiSelection?.fieldId ?? p.partitionBy[0]!;
  const series = p.groupingField ?? p.partitionBy.find(key => key !== comparison) ?? null;
  const next: VisualizationSpec = { ...v, kind: ['pie', 'scatter'].includes(v.kind) ? 'table' : v.kind, x: p.axisFieldId, metric: { metricId: p.metricId, aggregation: 'sum' }, series, comparison: d.capabilities.comparisonDimensions.includes(comparison) || d.capabilities.multiSelection?.fieldId === comparison ? comparison : null,
    runningSum: true, calculation: { version: 3, profileId }, extraDimensions: [] };
  next.extraDimensions = p.dimensions.filter(key => ![next.x, next.series, next.comparison].includes(key));
  delete next.cumulativeScope; delete next.secondaryMetric; delete next.table;
  assertVisualization(next, d); return next;
}
export function makeModelV3(d: DatasetDescriptor, partitionIds: string[], visualization: VisualizationSpec, filters: Filter[], title: string, previous?: ModelDocument): SavedModelDocumentV3 {
  const now = new Date().toISOString();
  return parseModelDocumentV3({ documentVersion: 3, kind: 'model', id: previous?.id ?? `model-${crypto.randomUUID()}`, revision: previous?.revision ?? null, title,
    datasetId: d.id, datasetSchemaVersion: d.schemaVersion, datasetSemanticVersion: d.semanticVersion, binding: { policy: 'latest', partitionIds }, visualization, filters, createdAt: previous?.createdAt ?? now, updatedAt: now }, d);
}
export function makeModel(d: DatasetDescriptor, partitionIds: string[], visualization: VisualizationSpec, filters: Filter[], title: string, previous?: SavedModelDocument): SavedModelDocument {
  const now = new Date().toISOString();
  return parseModelDocument({ documentVersion: 2, kind: 'model', id: previous?.id ?? `model-${crypto.randomUUID()}`, revision: previous?.revision ?? null, title,
    datasetId: d.id, datasetSchemaVersion: d.schemaVersion, datasetSemanticVersion: d.semanticVersion, binding: { policy: 'latest', partitionIds }, visualization, filters, createdAt: previous?.createdAt ?? now, updatedAt: now }, d);
}
export function logicalColumns(d: DatasetDescriptor, r: QueryResult) {
  const auxiliary = new Set(r.columns.flatMap(c => d.fields.find(f => f.id === c.id)?.labelField ?? []));
  return r.columns.filter(c => !auxiliary.has(c.id));
}
/** Stable, exact sorting of the entire returned result BEFORE UI pagination; nulls last. */
export function tableRows(r: QueryResult, table?: TableConfiguration) {
  const sorts = table?.version === 2 ? table.sorts : table?.sort ? [table.sort] : [];
  const groupBy = table?.version === 2 ? table.groupBy : undefined;
  const ordered = groupBy ? [{ columnId: groupBy, direction: sorts.find(s => s.columnId === groupBy)?.direction ?? 'asc' as const }, ...sorts.filter(s => s.columnId !== groupBy)] : sorts;
  if (!ordered.length) return r.rows;
  return [...r.rows].sort((a, b) => {
    for (const sort of ordered) {
      const column = r.columns.find(c => c.id === sort.columnId);
      if (!column) continue;
      const x = a.values[column.id]!, y = b.values[column.id]!;
      if (x === null || y === null) { if (x !== y) return x === null ? 1 : -1; continue; }
      const cmp = column.type === 'decimal' ? compareDecimal(String(x), String(y)) : column.type === 'datetime' ? Math.sign(Date.parse(String(x)) - Date.parse(String(y))) : x === y ? 0 : x < y ? -1 : 1;
      if (cmp) return sort.direction === 'asc' ? cmp : -cmp;
    }
    return 0;
  });
}
export function makeAnalysis(d: DatasetDescriptor, selection: ResolvedSelection, visualization: VisualizationSpec, filters: Filter[], title: string, previous?: AnalysisDocument): AnalysisDocument {
  const now = new Date().toISOString();
  return parseAnalysisDocument({ documentVersion: 1, id: previous?.id ?? `analysis-${crypto.randomUUID()}`, revision: previous?.revision ?? null,
    title, datasetId: d.id, datasetSchemaVersion: d.schemaVersion, datasetSemanticVersion: d.semanticVersion,
    selection, visualization, filters, createdAt: previous?.createdAt ?? now, updatedAt: now }, d);
}
export interface ChartModel {
  kind: 'line' | 'bar' | 'pie' | 'scatter';
  title: string;
  description: string;
  xLabel: string;
  yLabel: string;
  /** `value` is the raw X value; colour hints apply to ranking bars (unordered X). */
  categories: { key: string; label: string; value?: Scalar; color?: string; variant?: number; paletteIndex?: number }[];
  /** Field shown on the X axis (lets a legend filter ranking categories). */
  xFieldId?: string;
  /** What the series/colours represent, e.g. "Driver" or "Driver · Season". */
  seriesLabel?: string;
  /** What one pie slice or scatter point represents, e.g. "Team". */
  itemLabel?: string;
  series: { id: string; label: string; values: (number | null)[]; paletteIndex?: number; dimensions?: Record<string, Scalar>; valueLabels?: string[]; points?: { id: string; label: string; value: [number, number]; /** Index in `categories` of the plotted item. */ category?: number }[];
    /** Rankings split only by partition (e.g. season): 0 is the full colour, higher is lighter. */
    tone?: number;
    /** Host colour hint (validated #rgb/#rrggbb) and style variant for series sharing a colour. */
    color?: string; variant?: number }[];
  /** Colours identify the plotted items (drivers, teams), not the series. */
  itemColors?: boolean;
  /** Scatter only: the Y measure is a gain/loss; names what is above and below zero. */
  zeroLine?: { positive: string; negative: string };
  slices?: { id: string; label: string; value: number; exactValue?: string }[];
  piePresentation?: { showLegend: boolean; showLabels: boolean };
  omitted?: number;
  /** False when the X/category axis has no natural order (e.g. drivers): bars become a ranking. */
  xOrdered?: boolean;
  /** Smaller is better (e.g. positions): the value axis is drawn inverted. */
  yInverse?: boolean;
  /** Scatter only: the X measure is "smaller is better". */
  xInverse?: boolean;
}

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
/** Applies host colour hints. Series that share a colour receive distinct style variants. Never throws. */
export function styleSeries(model: ChartModel, style?: (dimensions: Record<string, Scalar>) => SeriesStyleHint | undefined): ChartModel {
  if (!style) return model;
  const hintFor = (dimensions: Record<string, Scalar>, taken: Map<string, Set<number>>) => {
    let hint: SeriesStyleHint | undefined;
    try { hint = style(dimensions); } catch { hint = undefined; }
    const color = typeof hint?.color === 'string' && HEX_COLOR.test(hint.color) ? hint.color.toLowerCase() : undefined;
    if (!color) return undefined;
    const used = taken.get(color) ?? new Set<number>();
    let variant = Number.isSafeInteger(hint!.variant) && hint!.variant! >= 0 && hint!.variant! < 8 ? hint!.variant! : 0;
    while (used.has(variant)) variant++;
    used.add(variant); taken.set(color, used);
    return { color, variant };
  };
  let changed = false;
  const seriesTaken = new Map<string, Set<number>>();
  const series = model.series.map(s => {
    const visual = s.dimensions ? hintFor(s.dimensions, seriesTaken) : undefined;
    if (!visual) return s;
    changed = true;
    return { ...s, ...visual };
  });
  // Rankings (bars over an unordered axis): each bar is an item such as a driver or a team.
  let categories = model.categories;
  if ((model.kind === 'bar' || model.kind === 'scatter') && model.xOrdered === false && model.xFieldId) {
    const bySeries = model.series.length === 1 ? model.series : model.itemColors ? [...model.series].sort((a, b) => (a.tone ?? 0) - (b.tone ?? 0)) : [];
    const categoryTaken = new Map<string, Set<number>>();
    categories = model.categories.map((category, index) => {
      // An item that changed between partitions (a driver's team) uses the most recent one it appears in.
      const shared = (bySeries.find(s => s.points ? s.points.some(p => p.category === index) : s.values[index] !== null) ?? bySeries[0])?.dimensions ?? {};
      const visual = category.value !== undefined && category.value !== null ? hintFor({ ...shared, [model.xFieldId!]: category.value }, categoryTaken) : undefined;
      if (!visual) return category;
      changed = true;
      return { ...category, ...visual };
    });
  }
  return changed ? { ...model, series, categories } : model;
}

export type VisualizationIssue = 'lineNeedsOrderedAxis' | 'pieUnavailable' | 'scatterUnavailable' | 'invalid';
export type VisualizationPatchResult = { visualization: VisualizationSpec; adjustedToTable: boolean; adjustedToBar: boolean; pieGrouped: boolean } | { issue: VisualizationIssue };
/** Applies one user edit and repairs dependent settings. Pure: callers decide how to report issues. */
export function applyVisualizationPatch(d: DatasetDescriptor, current: VisualizationSpec, patch: Partial<VisualizationSpec>): VisualizationPatchResult {
  const dimensions = availableDimensions(d);
  let next: VisualizationSpec = { ...current, ...patch };
  if (patch.kind === 'pie') { try { next = forPie(d, next); } catch { return { issue: 'pieUnavailable' }; } }
  if (patch.kind === 'line' && !dimensions.find(f => f.id === next.x)?.ordered) {
    const previousAxis = next.x;
    const defaultAxis = d.presentation?.defaultVisualization?.x;
    const metric = d.metrics.find(m => m.id === next.metric.metricId);
    if (!metric) return { issue: 'invalid' };
    const ordered = dimensions.find(f => f.id === defaultAxis && f.ordered && metric.groupableBy.includes(f.id)) ?? dimensions.find(f => f.ordered && f.id !== d.capabilities.multiSelection?.fieldId && metric.groupableBy.includes(f.id));
    if (!ordered) return { issue: 'lineNeedsOrderedAxis' };
    next.x = ordered.id; if (next.series === null && previousAxis !== next.comparison) next.series = previousAxis;
  }
  if (patch.runningSum === false || (patch.kind && ['pie', 'scatter'].includes(patch.kind))) delete next.calculation;
  const m = d.metrics.find(item => item.id === next.metric.metricId);
  if (!m) return { issue: 'invalid' };
  if (patch.metric) {
    if (!m.groupableBy.includes(next.x)) next = { ...next, x: dimensions.find(f => m.groupableBy.includes(f.id))?.id ?? next.x };
    if (next.series && !m.groupableBy.includes(next.series)) next.series = null;
    if (next.comparison && !m.groupableBy.includes(next.comparison)) next.comparison = null;
  }
  if (next.series === next.x) next.series = null;
  if (next.comparison === next.x || next.comparison === next.series) next.comparison = null;
  if (next.extraDimensions) next.extraDimensions = next.extraDimensions.filter(id => ![next.x, next.series, next.comparison].includes(id));
  const constrained = withRequiredDimensions(d, next);
  if (!constrained) return { issue: 'invalid' };
  next = constrained;
  if (next.kind === 'scatter') {
    const candidates = compatibleScatterMetrics(d, next);
    const second = candidates.find(item => item.id === next.secondaryMetric?.metricId) ?? candidates[0];
    if (!second) return { issue: 'scatterUnavailable' };
    next.secondaryMetric = { metricId: second.id, aggregation: second.aggregations.includes(next.secondaryMetric?.aggregation as never) ? next.secondaryMetric!.aggregation : second.defaultAggregation };
  } else delete next.secondaryMetric;
  if (['pie', 'scatter'].includes(next.kind)) next.runningSum = false;
  if (next.table) {
    const ids = [...visualizationDimensions(next), next.metric.metricId, ...(next.secondaryMetric ? [next.secondaryMetric.metricId] : [])];
    const columns = next.table.columns.filter(id => ids.includes(id));
    next.table = next.table.version === 1 ? { version: 1, columns: columns.length ? columns : ids, ...(next.table.sort && ids.includes(next.table.sort.columnId) ? { sort: next.table.sort } : {}) } : { version: 2, columns: columns.length ? columns : ids, sorts: next.table.sorts.filter(s => ids.includes(s.columnId)), ...(next.table.groupBy && columns.includes(next.table.groupBy) ? { groupBy: next.table.groupBy } : {}) };
  }
  // A line needs an ordered axis: with categories such as driver or team, bars still show a chart.
  const unavailable = !chartAvailable(next.kind, d, next);
  const adjustedToBar = unavailable && next.kind === 'line' && chartAvailable('bar', d, next);
  const adjustedToTable = unavailable && !adjustedToBar;
  if (unavailable) next.kind = adjustedToBar ? 'bar' : 'table';
  if (!m.supportsRunningSum || next.metric.aggregation !== 'sum' || !dimensions.find(f => f.id === next.x)?.ordered) next.runningSum = false;
  try { assertVisualization(next, d); } catch { return { issue: 'invalid' }; }
  return { visualization: next, adjustedToTable, adjustedToBar, pieGrouped: patch.kind === 'pie' && next.x !== current.x };
}

/** Builds the configuration of a ready-made analysis. Keeps the current data selection (e.g. seasons). */
export function applyPreset(d: DatasetDescriptor, preset: AnalysisPreset, currentFilters: Filter[]): { visualization: VisualizationSpec; filters: Filter[] } | null {
  try {
    let v: VisualizationSpec | null = structuredClone(preset.visualization);
    if (preset.calculationProfileId) v = withCalculationProfile(d, v, preset.calculationProfileId);
    v = withRequiredDimensions(d, v);
    if (!v || !chartAvailable(v.kind, d, v)) return null;
    assertVisualization(v, d);
    const keep = d.capabilities.multiSelection?.fieldId ?? d.presentation?.primaryFilterFieldId;
    const presetFields = new Set((preset.filters ?? []).map(f => f.fieldId));
    const kept = currentFilters.filter(f => f.fieldId === keep && !presetFields.has(f.fieldId));
    const defaults = (d.presentation?.defaultFilters ?? []).filter(f => f.fieldId !== keep && !presetFields.has(f.fieldId));
    return { visualization: v, filters: structuredClone([...kept, ...defaults, ...(preset.filters ?? [])]) };
  } catch { return null; }
}

/** One-line, human description of the active filters (used in exported images). */
export function describeFilters(d: DatasetDescriptor, filters: Filter[], locale: string): string {
  const text = coreText(locale);
  return filters.map(filter => {
    const field = d.fields.find(f => f.id === filter.fieldId);
    if (!field) return '';
    const label = localize(field.label, locale);
    if (filter.op === 'in') {
      if (field.labelField) return `${label}: ${filter.values.length} ${text.selectedCount}`;
      const values = filter.values.map(value => fieldValueLabel(field, value, locale));
      return `${label}: ${values.length > 6 ? `${values.slice(0, 6).join(', ')} +${values.length - 6}` : values.join(', ')}`;
    }
    if (filter.op === 'range') return `${label}: ${filter.min ?? '…'} ${text.between} ${filter.max ?? '…'}`;
    if (filter.op === 'contains') return `${label} ${text.contains} “${filter.value}”`;
    return `${label}: ${filter.op === 'isNull' ? text.missing : text.present}`;
  }).filter(Boolean).join(' · ');
}
function chartNumber(raw: Scalar): number | null {
  if (typeof raw === 'string' && compareDecimal(raw.startsWith('-') ? raw.slice(1) : raw, String(Number.MAX_SAFE_INTEGER)) > 0) throw new SandboxError('LIMIT_EXCEEDED', 'Metric outside chart numeric range');
  const n = raw === null ? null : Number(raw);
  if (n !== null && (!Number.isFinite(n) || Math.abs(n) > Number.MAX_SAFE_INTEGER || (n === 0 && /[1-9]/.test(String(raw))))) throw new SandboxError('LIMIT_EXCEEDED', 'Metric outside chart numeric range');
  return n;
}
export function buildChartModel(d: DatasetDescriptor, q: QueryRequest, r: QueryResult, kind: Exclude<ChartKind, 'table'>, locale: string, title: string, pie?: PieConfiguration): ChartModel {
  assertQuery(q, d); assertResult(r, q, d);
  if (pie && (pie.version !== 1 || !['source', 'asc', 'desc'].includes(pie.order) || typeof pie.showLegend !== 'boolean' || typeof pie.showLabels !== 'boolean' || (pie.otherBelow !== undefined && (!isScalarOfType(pie.otherBelow, 'decimal') || pie.otherBelow.startsWith('-'))))) throw new SandboxError('INVALID_CONTRACT', 'Invalid pie configuration');
  if (!r.complete) throw new SandboxError('INCOMPLETE_RESULT', 'Incomplete results cannot be plotted');
  const xId = q.orderBy[0]?.fieldId;
  const x = d.fields.find(f => f.id === xId);
  const metric = d.metrics.find(m => m.id === q.metrics[0]?.metricId);
  if (!x || !metric) throw new SandboxError('INVALID_QUERY', 'Missing chart fields');
  if (!d.capabilities.charts.includes(kind) || (kind === 'line' && !x.ordered)) throw new SandboxError('INVALID_QUERY', 'Unsupported chart axis');
  const groups = q.dimensions.filter(key => key !== xId && (!q.unifyEvents || key !== d.capabilities.eventUnification?.fieldId));
  // Labels omit grouping values shared by every row (e.g. the season when only one is selected); identity keeps them.
  const varying = (keys: string[]) => { const shown = keys.filter(key => new Set(r.rows.map(row => JSON.stringify(row.values[key]))).size > 1); return shown.length ? shown : keys; };
  const labelGroups = varying(groups);
  const fieldLabels = (keys: string[]) => keys.map(key => localize(d.fields.find(f => f.id === key)!.label, locale)).join(' · ');
  const seriesLabel = groups.length ? fieldLabels(labelGroups) : undefined;
  const categories: ChartModel['categories'] = [];
  const format = createValueFormatter(locale);
  const text = coreText(locale);
  const aggregateLabels = text;
  const calculationProfile = q.window?.scope === 'profile' ? d.capabilities.runningSumProfiles?.find(p => p.id === q.window!.profileId) : undefined;
  const categoryIndices = new Map<string, number>();
  const series = new Map<string, { id: string; label: string; dimensions: Record<string, Scalar>; cells: Map<string, number | null>; labels: Map<string, string> }>();
  const displayDimension = (key: string, row: Record<string, Scalar>): string => {
    if (q.unifyEvents && key === d.capabilities.eventUnification?.fieldId) return text.unifiedEvents;
    const field = d.fields.find(f => f.id === key)!;
    const label = field.labelField ? row[field.labelField] : undefined;
    const fixed = field.valueLabels?.find(item => item.value === row[key]);
    return fixed ? localize(fixed.label, locale) : typeof label === 'string' && label.trim() ? label : format(row[key]!, field.type);
  };
  const partitions = new Set([d.capabilities.multiSelection?.fieldId, ...d.capabilities.comparisonDimensions, ...q.metrics.flatMap(item => d.metrics.find(m => m.id === item.metricId)?.requiredDimensions ?? [])]);
  // Most recent partition first (seasons sort numerically); the rest keep their order.
  const withTones = (list: ChartModel['series']) => {
    const key = d.capabilities.multiSelection?.fieldId ?? d.capabilities.comparisonDimensions[0];
    const ordered = [...list].sort((a, b) => key ? String(b.dimensions?.[key] ?? '').localeCompare(String(a.dimensions?.[key] ?? ''), 'en', { numeric: true }) : 0);
    return list.map(s => ({ ...s, tone: ordered.indexOf(s) }));
  };
  if (kind === 'pie' || kind === 'scatter') {
    if (q.window || (kind === 'scatter' && q.metrics.length !== 2)) throw new SandboxError('INVALID_QUERY', 'Incompatible chart query');
    const measureLabel = (index: number) => { const selection = q.metrics[index]!; const m = d.metrics.find(m => m.id === selection.metricId)!; return `${localize(m.label, locale)}${m.unit ? ` (${m.unit})` : ''} · ${aggregateLabels[selection.aggregation]}`; };
    const model: ChartModel = { kind, title, description: title, xLabel: kind === 'scatter' ? measureLabel(1) : localize(x.label, locale), yLabel: measureLabel(0), categories: [], series: [], omitted: 0 };
    const slices: (NonNullable<ChartModel['slices']>[number] & { exactValue: string; dimensions?: Record<string, Scalar> })[] = [];
    const others: string[] = [];
    const scatter = new Map<string, ChartModel['series'][number]>();
    const sliceDimensions = varying(q.dimensions);
    model.itemLabel = kind === 'pie' ? fieldLabels(sliceDimensions) : localize(x.label, locale);
    if (kind === 'scatter' && seriesLabel) model.seriesLabel = seriesLabel;
    if (kind === 'scatter') { model.xFieldId = x.id; model.xOrdered = x.ordered; if (!x.ordered) model.itemColors = true; }
    for (const row of r.rows) {
      const y = chartNumber(row.values[metric.id]!);
      const label = sliceDimensions.map(key => displayDimension(key, row.values)).join(' · ');
      if (kind === 'pie') {
        if (y !== null && y < 0) throw new SandboxError('NEGATIVE_PIE', 'Pie requires non-negative values; use a table or bar chart');
        if (y === null) { model.omitted!++; continue; }
        const exactValue = String(row.values[metric.id]);
        if (pie?.otherBelow !== undefined && compareDecimal(exactValue, pie.otherBelow) < 0) others.push(exactValue);
        else slices.push({ id: row.id, label, value: y, exactValue, dimensions: Object.fromEntries(q.dimensions.map(key => [key, row.values[key]!])) });
      } else {
        const numericX = chartNumber(row.values[q.metrics[1]!.metricId]!);
        if (numericX === null || y === null) { model.omitted!++; continue; }
        const id = JSON.stringify(groups.map(key => row.values[key]));
        let group = scatter.get(id);
        if (!group) { group = { id, label: groups.length ? labelGroups.map(key => displayDimension(key, row.values)).join(' · ') : localize(metric.label, locale), dimensions: Object.fromEntries(groups.map(key => [key, row.values[key]!])), values: [], points: [] }; scatter.set(id, group); }
        const itemKey = JSON.stringify(row.values[x.id]);
        if (!x.ordered && !categoryIndices.has(itemKey)) { categoryIndices.set(itemKey, model.categories.length); model.categories.push({ key: itemKey, value: row.values[x.id]!, label: displayDimension(x.id, row.values) }); }
        group.points!.push({ id: row.id, label, value: [numericX, y], ...(x.ordered ? {} : { category: categoryIndices.get(itemKey)! }) });
      }
    }
    if (kind === 'pie') {
      if (pie?.order !== undefined && pie.order !== 'source') slices.sort((a, b) => compareDecimal(a.exactValue, b.exactValue) * (pie.order === 'asc' ? 1 : -1));
      if (others.length) {
        const scale = others.reduce((n, value) => Math.max(n, value.split('.')[1]?.length ?? 0), 0);
        const total = others.reduce((n, value) => { const [whole, fraction = ''] = value.split('.'); return n + BigInt(whole + fraction.padEnd(scale, '0')); }, 0n);
        const digits = total.toString().padStart(scale + 1, '0');
        const exactValue = scale ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}` : digits;
        if (!isScalarOfType(exactValue, 'decimal')) throw new SandboxError('LIMIT_EXCEEDED', 'Other total exceeds decimal precision limit');
        let id = '__rds_other__'; while (r.rows.some(row => row.id === id)) id += '_';
        slices.push({ id, label: text.other, value: chartNumber(exactValue)!, exactValue });
      }
      if (!slices.some(s => s.value > 0)) throw new SandboxError('EMPTY_PIE', 'Pie requires a positive total');
      if (slices.length > d.capabilities.maxSeries || slices.length > 100) throw new SandboxError('LIMIT_EXCEEDED', 'Too many slices; refine filters');
      model.slices = slices; model.series = slices.map(s => ({ id: s.id, label: s.label, dimensions: s.dimensions, values: [s.value] }));
      if (pie) model.piePresentation = { showLegend: pie.showLegend, showLabels: pie.showLabels };
    } else model.series = model.itemColors ? withTones([...scatter.values()]) : [...scatter.values()];
    for (const s of model.series) if (model.series.some(other => other.id !== s.id && other.label === s.label)) {
      const original = s.label;
      for (const duplicate of model.series.filter(other => other.label === original)) duplicate.label = `${duplicate.label} (${duplicate.id})`;
      for (const slice of model.slices?.filter(slice => slice.label === original) ?? []) slice.label = `${slice.label} (${slice.id})`;
    }
    if (model.series.length > d.capabilities.maxSeries || r.rows.length > 20_000) throw new SandboxError('LIMIT_EXCEEDED', 'Too many points/series');
    model.description = `${title}. ${model.xLabel}; ${model.yLabel}. ${text.missingOmitted}: ${model.omitted}.`;
    const lowerIsBetter = (index: number) => d.metrics.find(m => m.id === q.metrics[index]?.metricId)?.preferredDirection === 'lower' && !['count', 'countDistinct', 'sum'].includes(q.metrics[index]!.aggregation);
    if (lowerIsBetter(0)) model.yInverse = true;
    if (kind === 'scatter' && lowerIsBetter(1)) model.xInverse = true;
    if (kind === 'scatter' && metric.zeroLabels && !['count', 'countDistinct'].includes(q.metrics[0]!.aggregation)) model.zeroLine = { positive: localize(metric.zeroLabels.positive, locale), negative: localize(metric.zeroLabels.negative, locale) };
    return model;
  }
  // A category key can recur in different partitions with different labels (for
  // example round 1 in two seasons). Never attach one partition's label to both.
  const axisLabels = new Map<string, Set<string>>();
  for (const row of r.rows) {
    const key = JSON.stringify(row.values[x.id]);
    const labels = axisLabels.get(key) ?? new Set<string>();
    labels.add(displayDimension(x.id, row.values)); axisLabels.set(key, labels);
  }
  for (const row of r.rows) {
    if (row.values[x.id] === null) throw new SandboxError('INVALID_QUERY', 'Missing X values require table view');
    const categoryKey = JSON.stringify(row.values[x.id]);
    if (!categoryIndices.has(categoryKey)) {
      categoryIndices.set(categoryKey, categories.length);
      categories.push({ key: categoryKey, value: row.values[x.id]!, label: x.ordered && (x.type === 'integer' || x.type === 'decimal') ? format(row.values[x.id]!, x.type) : axisLabels.get(categoryKey)!.size === 1 ? displayDimension(x.id, row.values) : format(row.values[x.id]!, x.type) });
    }
    const seriesKey = JSON.stringify(groups.map(key => row.values[key]));
    let group = series.get(seriesKey);
    if (!group) {
      group = { id: seriesKey, label: groups.length ? labelGroups.map(key => displayDimension(key, row.values)).join(' · ') : localize(metric.label, locale), dimensions: Object.fromEntries(groups.map(key => [key, row.values[key]!])), cells: new Map(), labels: new Map() };
      series.set(seriesKey, group);
    }
    if (group.cells.has(categoryKey)) throw new SandboxError('INVALID_CONTRACT', 'Duplicate grouped chart cell');
    const raw = row.values[metric.id];
    const numeric = chartNumber(raw!);
    group.cells.set(categoryKey, numeric);
    group.labels.set(categoryKey, displayDimension(x.id, row.values));
  }
  if (series.size > d.capabilities.maxSeries || categories.length * series.size > 20_000) throw new SandboxError('LIMIT_EXCEEDED', 'Too many chart cells; refine filters');
  const xLabel = localize(x.label, locale);
  const yLabel = calculationProfile ? localize(calculationProfile.measureLabel ?? calculationProfile.label, locale) + (metric.unit ? ` (${metric.unit})` : '')
    : localize(metric.label, locale) + (metric.unit ? ` (${metric.unit})` : '') + ` · ${aggregateLabels[q.metrics[0]!.aggregation]}` + (q.window ? ` · ${q.window.scope === 'beforeDisplayFilter' ? text.runningBefore : text.runningFiltered}` : '');
  const yInverse = metric.preferredDirection === 'lower' && !q.window && !['count', 'countDistinct', 'sum'].includes(q.metrics[0]!.aggregation);
  // Rankings compared only across partitions (two seasons) keep one colour per driver/team; tones tell the seasons apart.
  const itemColors = kind === 'bar' && !x.ordered && series.size > 1 && groups.every(key => partitions.has(key));
  const named = [...series.values()].map(s => ({ id: s.id, label: [...series.values()].some(other => other.id !== s.id && other.label === s.label) ? `${s.label} (${s.id})` : s.label, dimensions: s.dimensions, values: categories.map(c => s.cells.get(c.key) ?? null), valueLabels: categories.map(c => s.labels.get(c.key) ?? c.label) }));
  return { kind, title, description: `${title}. ${xLabel}; ${yLabel}. ${r.rows.length} ${text.rowsExact}.`, xLabel, yLabel, categories, xFieldId: x.id, xOrdered: x.ordered, ...(seriesLabel ? { seriesLabel } : {}), ...(yInverse ? { yInverse: true } : {}), ...(itemColors ? { itemColors } : {}),
    series: itemColors ? withTones(named) : named };
}

export function exportResult(d: DatasetDescriptor, q: QueryRequest, r: QueryResult, title: string): ExportArtifact[] {
  assertQuery(q, d); assertResult(r, q, d);
  if (!r.complete) throw new SandboxError('INCOMPLETE_RESULT', 'Cannot export a partial preview as complete data');
  const quote = (text: string) => '"' + text.replaceAll('"', '""') + '"';
  const safeText = (value: string) => /^[\s\u0000-\u001f\u007f\uFEFF]*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value;
  const csv = [r.columns.map(c => quote(safeText(c.label.fallback))).join(','), ...r.rows.map(row => r.columns.map(column => {
    const v = row.values[column.id];
    return quote(v === null ? '' : column.type === 'string' ? safeText(String(v)) : String(v));
  }).join(','))].join('\r\n') + '\r\n';
  const manifest = { format: 'rds-query-export', version: 1, title, exportedAt: new Date().toISOString(), dataset: { id: d.id, schemaVersion: d.schemaVersion, semanticVersion: d.semanticVersion, grain: d.grain },
    sources: d.sources, limitations: d.limitations, metrics: q.metrics.map(m => ({ ...m, definition: d.metrics.find(x => x.id === m.metricId) })), query: q, warnings: r.warnings,
    csv: { encoding: 'UTF-8', delimiter: ',', nullValue: '', formulaProtection: 'Apostrophe prefixed to potentially executable string cells', exactNullsDistinguishable: false }, rowCount: r.rows.length };
  return [{ name: `${d.id}.csv`, mediaType: 'text/csv;charset=utf-8', text: csv }, { name: `${d.id}.manifest.json`, mediaType: 'application/json', text: JSON.stringify(manifest, null, 2) }];
}

/** Export all filtered rows in displayed table order, never only the current page. */
export function exportTableResult(d: DatasetDescriptor, q: QueryRequest, r: QueryResult, title: string, table: TableConfiguration | undefined, locale: string): ExportArtifact[] {
  assertQuery(q, d); assertResult(r, q, d);
  if (!r.complete) throw new SandboxError('INCOMPLETE_RESULT', 'Cannot export a partial result');
  const logical = logicalColumns(d, r);
  const available = r.columns.filter(c => logical.some(item => item.id === c.id) || table?.columns.includes(c.id));
  const columns = table ? table.columns.map(id => {
    const column = available.find(c => c.id === id);
    if (!column) throw new SandboxError('INVALID_CONTRACT', 'Unknown export column');
    return column;
  }) : available;
  if (!columns.length || new Set(columns.map(c => c.id)).size !== columns.length) throw new SandboxError('INVALID_CONTRACT', 'Invalid export columns');
  if (table) {
    const sorts = table.version === 1 ? table.sort ? [table.sort] : [] : table.version === 2 && Array.isArray(table.sorts) ? table.sorts : null;
    if (!sorts || sorts.length > 210 || new Set(sorts.map(s => s.columnId)).size !== sorts.length || sorts.some(s => !r.columns.some(c => c.id === s.columnId) || !['asc', 'desc'].includes(s.direction)) || (table.version === 2 && table.groupBy !== undefined && (!q.dimensions.includes(table.groupBy) || !table.columns.includes(table.groupBy)))) throw new SandboxError('INVALID_CONTRACT', 'Invalid export ordering');
  }
  const quote = (text: string) => '"' + text.replaceAll('"', '""') + '"';
  const safe = (value: string) => /^[\s\u0000-\u001f\u007f\uFEFF]*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value;
  const rows = tableRows(r, table);
  const csv = [columns.map(c => quote(safe(localize(c.label, locale)))).join(','), ...rows.map(row => columns.map(column => {
    const raw = row.values[column.id]!;
    if (raw === null) return quote('');
    const field = d.fields.find(f => f.id === column.id);
    const label = field?.labelField ? row.values[field.labelField] : undefined;
    const fixed = field?.valueLabels?.find(item => item.value === raw);
    const text = typeof label === 'string' && label.trim() ? label : fixed ? localize(fixed.label, locale) : String(raw);
    return quote(typeof label === 'string' && label.trim() || fixed || column.type === 'string' ? safe(text) : text);
  }).join(','))].join('\r\n') + '\r\n';
  const manifest = { format: 'rds-table-export', version: 1, title, exportedAt: new Date().toISOString(), dataset: { id: d.id, schemaVersion: d.schemaVersion, semanticVersion: d.semanticVersion, grain: d.grain }, sources: d.sources, limitations: d.limitations, metrics: q.metrics.map(m => ({ ...m, definition: d.metrics.find(x => x.id === m.metricId) })), query: q, table: table ?? null, warnings: r.warnings, csv: { encoding: 'UTF-8', delimiter: ',', nullValue: '', formulaProtection: 'Apostrophe prefixed to potentially executable text cells', exactNullsDistinguishable: false }, rowCount: rows.length };
  return [{ name: `${d.id}.csv`, mediaType: 'text/csv;charset=utf-8', text: csv }, { name: `${d.id}.manifest.json`, mediaType: 'application/json', text: JSON.stringify(manifest, null, 2) }];
}
