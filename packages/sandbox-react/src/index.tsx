import { Component, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { assertAnalysisList, assertCatalog, assertDataset, assertResult, assertSelection, parseAnalysisDocument, parseSavedModelDocument } from '@rds/sandbox-contracts';
import type { AnalysisDocument, AnalysisPreset, AnalysisStore, AnalysisSummary, DatasetDescriptor, DatasetSummary, Filter, ImageExportArtifact, ModelDocument, QueryRequest, QueryResult, ResolvedSelection, SandboxDataProvider, SandboxHostServices, Scalar, SelectionRequest, VisualizationSpec } from '@rds/sandbox-contracts';
import { applyPreset, applyVisualizationPatch, availableDimensions, buildChartModel, buildQuery, chartAvailable, defaultVisualization, describeFilters, editableKey, exportTableResult, fieldValueLabel, localize, makeModel, makeModelV3, styleSeries, visualizationDimensions, withCalculationProfile, withRequiredDimensions } from '@rds/sandbox-core';
import type { ChartModel } from '@rds/sandbox-core';
import { FilterEditor } from './filters.js';
import { QuickFilters, useFacetOptions } from './quick-filters.js';
import { ModelManager } from './model-manager.js';
import { PresetGallery } from './presets.js';
import { ConfigPanel } from './config-panel.js';
import { ResultTable } from './result-table.js';
import { ConfirmDialog, ImageExportDialog, Modal, SaveDialog, TableExportDialog } from './dialogs.js';
import type { ImageChoices, SaveChoices } from './dialogs.js';
import { describeError, describeVisualizationIssue } from './errors.js';
import type { SandboxIssue } from './errors.js';
import { Icon } from './icons.js';
import { translator } from './messages.js';
import type { MessageKey } from './messages.js';
export { translator } from './messages.js';
export type { MessageKey, Translate } from './messages.js';
export type { SandboxIssue } from './errors.js';

export interface ChartRendererProps { model: ChartModel; locale: string; unifyLegends?: boolean; onVisibleModelChange?: (model: ChartModel) => void; legendSelection?: { fieldId: string; referenceModel?: ChartModel; options: { value: Exclude<Scalar, null>; label: string }[]; selected: Exclude<Scalar, null>[]; disabled: boolean; onToggle: (value: Exclude<Scalar, null>) => void } }
export interface ChartExportOptions { format: ImageExportArtifact['format']; showLegend: boolean; showLabels: boolean; locale?: string; background?: 'light' | 'dark' | 'transparent'; subtitle?: string; footer?: string }
export interface SandboxProps {
  provider: SandboxDataProvider;
  store?: AnalysisStore;
  host?: SandboxHostServices;
  locale?: string;
  messages?: Partial<Record<MessageKey, string>>;
  ChartRenderer?: ComponentType<ChartRendererProps>;
  chartExporter?: (model: ChartModel, options: ChartExportOptions, signal?: AbortSignal) => Promise<ImageExportArtifact>;
  /** Keep this object's identity stable. Changing it deliberately resolves a new view. */
  selection?: Omit<SelectionRequest, 'protocolVersion' | 'datasetId'>;
  /** Optional integration points; called with null when an element is removed. */
  tutorialTargets?: (target: string, element: HTMLElement | null) => void;
  /** Ask the sandbox to open a ready-made analysis (e.g. from another screen). Change `nonce` to repeat. */
  presetRequest?: { preset: AnalysisPreset; nonce: number };
  /** Preset (from host.presets) used for the first, untouched view instead of the dataset default. */
  initialPresetId?: string;
  /** Change it when the provider's data changes: the catalog is read again and the analysis on screen moves to the current data. */
  dataRevision?: string | number;
  /** Called when the person opens a ready-made or saved analysis (not for the automatic first view). */
  onAnalysisChosen?: () => void;
  /** Whether the settings panel starts open. Default true; the host may remember the person's choice. */
  initialSettingsOpen?: boolean;
  onSettingsOpenChange?: (open: boolean) => void;
}
interface Session {
  descriptor: DatasetDescriptor;
  selection: ResolvedSelection;
  visualization: VisualizationSpec;
  filters: Filter[];
  saved?: AnalysisDocument;
  model?: ModelDocument;
  partitionIds: string[];
}
interface LoadRequest { datasetId: string; document?: unknown; model?: boolean }
interface ResultState { session: Session; query: QueryRequest; result: QueryResult }
type DatasetView = NonNullable<NonNullable<DatasetDescriptor['presentation']>['views']>[number];
type ChartState = { model: ChartModel } | { error: SandboxIssue };
const DEFAULT_SELECTION = { policy: 'latest' as const, partitionIds: [] as string[] };
function matchingView(descriptor: DatasetDescriptor, visualization: VisualizationSpec, filters: Filter[]): DatasetView | undefined {
  return descriptor.presentation?.views?.find(view => view.visualization.series === visualization.series && view.visualization.metric.metricId === visualization.metric.metricId && view.visualization.runningSum === visualization.runningSum && view.visualization.calculation?.profileId === visualization.calculation?.profileId && view.visualization.cumulativeScope === visualization.cumulativeScope && JSON.stringify(view.visualization.extraDimensions ?? []) === JSON.stringify(visualization.extraDimensions ?? []) && view.filters.every(filter => filters.some(item => JSON.stringify(item) === JSON.stringify(filter))));
}
function sameRevisions(a: ResolvedSelection, b: ResolvedSelection): boolean {
  const sort = (s: ResolvedSelection) => [...s.revisions].sort((x, y) => x.partitionId.localeCompare(y.partitionId));
  return a.transformationVersion === b.transformationVersion && JSON.stringify(sort(a)) === JSON.stringify(sort(b));
}
/** The field whose values the chart legend can filter: a grouping field, or the ranked items of a bar ranking. */
function legendFieldFor(d: DatasetDescriptor | undefined, v: VisualizationSpec | undefined) {
  if (!d || !v) return undefined;
  const xField = d.fields.find(field => field.id === v.x);
  const ranking = ['bar', 'scatter'].includes(v.kind) && xField !== undefined && !xField.ordered;
  return d.presentation?.filters?.map(item => d.fields.find(field => field.id === item.fieldId)).find(field => field && visualizationDimensions(v).includes(field.id) && (v.kind === 'pie' || ranking || field.id !== v.x) && field.filters.includes('in'));
}
class ChartBoundary extends Component<{ children: ReactNode; fallback: string; resetKey: string }, { failed: boolean }> {
  state = { failed: false };
  // Retry after a failure when the analysis changes, without recreating a healthy chart.
  componentDidUpdate(previous: { resetKey: string }) { if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false }); }
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p role="alert">{this.props.fallback}</p> : this.props.children; }
}

/** All I/O is injected. No global state, localStorage, source fetches, or native APIs. */
export function Sandbox({ provider, store, host, locale: requestedLocale = 'en-US', messages, ChartRenderer, chartExporter, selection = DEFAULT_SELECTION, tutorialTargets, presetRequest, initialPresetId, onAnalysisChosen, initialSettingsOpen = true, onSettingsOpenChange, dataRevision }: SandboxProps) {
  const analysisChosen = useRef(onAnalysisChosen); analysisChosen.current = onAnalysisChosen;
  const targets = useMemo(() => {
    const ref = (name: string) => (element: HTMLElement | null) => tutorialTargets?.(name, element);
    return { presets: ref('presets'), models: ref('models'), filters: ref('filters'), seasons: ref('seasons'), chartTypes: ref('chart-types'), configToggle: ref('config-toggle'), fields: ref('fields'), behavior: ref('behavior'), title: ref('visualization-title'), save: ref('save'), export: ref('export') };
  }, [tutorialTargets]);
  const canStoreV3 = store?.modelsV3?.documentVersion === 3;
  const modelStore = canStoreV3 ? store.modelsV3 : store?.models?.documentVersion === 2 ? store.models : undefined;
  const locale = useMemo(() => { try { new Intl.NumberFormat(requestedLocale); return requestedLocale; } catch { return 'en-US'; } }, [requestedLocale]);
  const uid = useId();
  const t = useMemo(() => translator(locale, messages), [locale, messages]);
  const tRef = useRef(t); tRef.current = t;
  const [catalog, setCatalog] = useState<DatasetSummary[] | null>(null);
  const [load, setLoad] = useState<LoadRequest | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [result, setResult] = useState<ResultState | null>(null);
  const [loading, setLoading] = useState(false);
  const [querying, setQuerying] = useState(false);
  const [issue, setIssue] = useState<SandboxIssue | null>(null);
  const [notice, setNotice] = useState<MessageKey | ''>('');
  const [title, setTitle] = useState('');
  const [savedList, setSavedList] = useState<AnalysisSummary[]>([]);
  const [savedId, setSavedId] = useState('');
  const [modelList, setModelList] = useState<AnalysisSummary[]>([]);
  const [modelId, setModelId] = useState('');
  const [modelListError, setModelListError] = useState('');
  const [modelsLoading, setModelsLoading] = useState(false);
  const [baseline, setBaseline] = useState('');
  const [baselineFilters, setBaselineFilters] = useState<Filter[]>([]);
  // Legend clicks only explore the chart: they never count as an unsaved change by themselves.
  const [legendView, setLegendView] = useState(false);
  const markClean = (key: string, filters: Filter[]) => { setBaseline(key); setBaselineFilters(filters); setLegendView(false); };
  const rawSignature = session ? editableKey(session.descriptor.id, title, session.visualization, session.filters) : '';
  const legendFieldId = legendFieldFor(session?.descriptor, session?.visualization)?.id;
  const signature = session && legendView && legendFieldId ? editableKey(session.descriptor.id, title, session.visualization, [...session.filters.filter(f => f.fieldId !== legendFieldId), ...baselineFilters.filter(f => f.fieldId === legendFieldId)]) : rawSignature;
  const dirty = Boolean(signature && baseline && signature !== baseline);
  const [confirmation, setConfirmation] = useState<{ kind: 'deleteModel'; title: string; resolve: (ok: boolean) => void } | null>(null);
  const [saveDialog, setSaveDialog] = useState<SaveChoices | null>(null);
  const [modelsDialog, setModelsDialog] = useState(false);
  const [filtersDialog, setFiltersDialog] = useState(false);
  const [exportDialog, setExportDialog] = useState(false);
  const [imageChoices, setImageChoices] = useState<ImageChoices>({ format: 'png', background: 'light', legend: true, labels: true });
  const [tableExportDialog, setTableExportDialog] = useState(false);
  const [includeManifest, setIncludeManifest] = useState(false);
  const visibleChart = useRef<{ source: ChartModel; visible: ChartModel } | null>(null);
  const confirmationRef = useRef(confirmation); confirmationRef.current = confirmation;
  const [storeRevision, setStoreRevision] = useState(0);
  const [working, setWorking] = useState(false);
  const [configOpen, setConfigOpen] = useState(initialSettingsOpen);
  const [galleryOpen, setGalleryOpen] = useState(true);
  const [activePreset, setActivePreset] = useState('');
  const [seriesColors, setSeriesColors] = useState(true);
  const [page, setPage] = useState(0);
  const [expandedFilter, setExpandedFilter] = useState<string | null>(null);
  const [activeView, setActiveView] = useState('');
  const operation = useRef<AbortController | null>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const initialFallback = useRef<{ from: Session; to: Session; title: string; baseline: string } | null>(null);
  const fail = (error: unknown, chart = false) => setIssue(describeError(tRef.current, error, { descriptor: sessionRef.current?.descriptor, locale, chart }));
  useEffect(() => { host?.onDirtyChange?.(dirty); }, [dirty, host]);
  useEffect(() => () => { confirmationRef.current?.resolve(false); }, []);
  useEffect(() => () => { host?.onDirtyChange?.(false); }, [host]);
  async function confirmAction(kind: 'deleteModel', detail: string) {
    const controller = new AbortController(); operation.current?.abort(); operation.current = controller;
    try {
      const ok = await new Promise<boolean>(resolve => setConfirmation({ kind, title: detail, resolve }));
      return !controller.signal.aborted && ok;
    } catch (e) { if (!controller.signal.aborted) fail(e); return false; }
    finally { if (operation.current === controller) operation.current = null; }
  }

  useEffect(() => {
    const controller = new AbortController();
    setCatalog(null); setLoad(null); setSession(null); setIssue(null);
    void provider.listDatasets(controller.signal).then(items => {
      assertCatalog(items);
      if (!controller.signal.aborted) { setCatalog(items); if (items[0]) setLoad({ datasetId: items[0].id }); }
    }).catch(e => { if (!controller.signal.aborted) { setIssue(describeError(tRef.current, e)); setCatalog([]); } });
    return () => controller.abort();
  }, [provider]);

  // New or replaced data keeps the chart, filters and edits on screen: only the data under them changes.
  const seenRevision = useRef(dataRevision);
  useEffect(() => {
    if (seenRevision.current === dataRevision) return;
    seenRevision.current = dataRevision;
    const controller = new AbortController();
    void (async () => {
      const items = await provider.listDatasets(controller.signal);
      assertCatalog(items);
      if (controller.signal.aborted) return;
      setCatalog(items);
      const shownSession = sessionRef.current;
      if (!shownSession) { setIssue(null); if (items[0]) setLoad({ datasetId: items[0].id }); return; }
      // An analysis pinned to specific revisions keeps them.
      if (shownSession.saved && !shownSession.model) return;
      const descriptor = await provider.describeDataset({ datasetId: shownSession.descriptor.id, locale }, controller.signal);
      assertDataset(descriptor);
      const resolved = await provider.resolveSelection({ protocolVersion: 1, datasetId: descriptor.id, policy: 'latest', partitionIds: shownSession.partitionIds }, controller.signal);
      assertSelection(resolved);
      if (controller.signal.aborted || sameRevisions(shownSession.selection, resolved)) return;
      setIssue(null);
      setSession(value => value && value.descriptor.id === descriptor.id && !(value.saved && !value.model) ? { ...value, descriptor, selection: resolved } : value);
    })().catch(e => { if (!controller.signal.aborted) fail(e); });
    return () => controller.abort();
  }, [dataRevision, provider]);

  useEffect(() => {
    if (!load) return;
    const prior = sessionRef.current;
    const controller = new AbortController();
    // Opening another analysis of the same dataset keeps the current one on screen (inert) until it is ready.
    const keep = prior?.descriptor.id === load.datasetId;
    setLoading(true); if (!keep) { setSession(null); setResult(null); } setIssue(null); setNotice('');
    void (async () => {
      const descriptor = await provider.describeDataset({ datasetId: load.datasetId, locale }, controller.signal);
      assertDataset(descriptor);
      if (descriptor.id !== load.datasetId) throw new Error('Dataset identity mismatch');
      const model = load.document !== undefined && load.model ? parseSavedModelDocument(load.document, descriptor) : undefined;
      if (model && (!descriptor.capabilities.latestSelection || !modelStore || (model.documentVersion === 3 && !canStoreV3))) throw new Error('Latest/model version unavailable');
      const document = load.document === undefined || load.model ? undefined : parseAnalysisDocument(load.document, descriptor);
      const resolved = await provider.resolveSelection({ protocolVersion: 1, datasetId: descriptor.id,
        ...(model ? model.saveDataSelection === false && prior?.descriptor.id === descriptor.id ? { policy: 'latest' as const, partitionIds: prior.partitionIds } : model.binding : document ? { policy: 'pinned', partitionIds: document.selection.revisions.map(r => r.partitionId), revisions: document.selection.revisions } as const : selection) }, controller.signal);
      assertSelection(resolved);
      if (resolved.datasetId !== descriptor.id || (document && !sameRevisions(document.selection, resolved))) throw Object.assign(new Error('Pinned revision/transform unavailable'), { code: 'REVISION_MISSING' });
      if (model?.saveDataSelection !== false && model?.binding.partitionIds.length && (resolved.revisions.length !== model.binding.partitionIds.length || !model.binding.partitionIds.every(id => resolved.revisions.some(r => r.partitionId === id)))) throw Object.assign(new Error('Latest partition scope mismatch'), { code: 'REVISION_MISSING' });
      let visualization = model?.visualization ?? document?.visualization ?? descriptor.presentation?.defaultVisualization ?? defaultVisualization(descriptor);
      if (!model && !document && visualization && descriptor.capabilities.eventUnification && visualization.unifyEvents === undefined) visualization = { ...visualization, unifyEvents: true };
      if (!document && !model && visualization) visualization = withRequiredDimensions(descriptor, visualization);
      if (!document && !model && !descriptor.presentation?.defaultVisualization && visualization && ChartRenderer && chartAvailable('line', descriptor, visualization)) visualization = { ...visualization, kind: 'line' };
      if (!document && !model && visualization && !ChartRenderer) visualization = { ...visualization, kind: 'table' };
      if (!controller.signal.aborted) {
        if (!visualization) { setIssue({ message: tRef.current('noFields') }); return; }
        let filters = model?.filters ?? document?.filters ?? descriptor.presentation?.defaultFilters ?? [];
        if (model) {
          const selectionField = descriptor.capabilities.multiSelection?.fieldId ?? descriptor.presentation?.primaryFilterFieldId;
          const currentFilters = prior?.descriptor.id === descriptor.id ? prior.filters : descriptor.presentation?.defaultFilters ?? [];
          filters = [...filters.filter(f => f.fieldId === selectionField ? model.saveDataSelection !== false : model.saveFilters !== false),
            ...currentFilters.filter(f => f.fieldId === selectionField ? model.saveDataSelection === false : model.saveFilters === false)];
        }
        const nextTitle = model?.title ?? document?.title ?? localize(descriptor.presentation?.views?.[0]?.label ?? descriptor.label, locale);
        setSession({ descriptor, selection: resolved, visualization, filters, saved: document, model, partitionIds: model?.saveDataSelection === false && prior?.descriptor.id === descriptor.id ? prior.partitionIds : model?.binding.partitionIds ?? (document ? document.selection.revisions.map(r => r.partitionId) : selection.partitionIds) });
        markClean(editableKey(descriptor.id, nextTitle, visualization, filters), filters);
        setActiveView(document || model ? matchingView(descriptor, visualization, filters)?.id ?? '' : descriptor.presentation?.views?.[0]?.id ?? descriptor.id);
        setExpandedFilter(null); setActivePreset('');
        setTitle(nextTitle);
        if (model) { setModelId(model.id); setNotice('modelLoaded'); }
        else if (document) setNotice('loaded');
        if (model || document) analysisChosen.current?.();
      }
    })().catch(e => { if (!controller.signal.aborted) setIssue(describeError(tRef.current, e)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
    // Locale changes reformat the existing result, never reset filters or snapshots.
  }, [load, provider, selection]);

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    setQuerying(true); setIssue(null); setPage(0);
    // Coalesce multiple field/filter edits. Abort + identity check protect old responses.
    const timer = setTimeout(() => {
      let query: QueryRequest;
      try { query = buildQuery(session.descriptor, session.selection, session.visualization, session.filters, `query-${crypto.randomUUID()}`, { legacyPinned: Boolean(session.saved && !session.model) }); }
      catch { setIssue({ message: tRef.current('invalid') }); setQuerying(false); return; }
      void provider.query(query, controller.signal).then(response => {
        assertResult(response, query, session.descriptor);
        if (!controller.signal.aborted) setResult({ session, query, result: response });
      }).catch(e => {
        if (controller.signal.aborted) return;
        // An automatic starting point that cannot run on this data quietly falls back to the dataset default.
        const fallback = initialFallback.current;
        initialFallback.current = null;
        if (fallback?.from === session) { setSession(fallback.to); setTitle(fallback.title); markClean(fallback.baseline, fallback.to.filters); setActivePreset(''); return; }
        setIssue(describeError(tRef.current, e, { descriptor: session.descriptor, locale, chart: session.visualization.kind !== 'table' }));
      })
        .finally(() => { if (!controller.signal.aborted) setQuerying(false); });
    }, 100);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [session, provider]);

  // Refreshing after a save keeps the current lists on screen; only another store clears them.
  const listedStore = useRef<AnalysisStore | undefined>(undefined);
  useEffect(() => {
    if (listedStore.current !== store) { listedStore.current = store; setSavedList([]); setModelList([]); }
  }, [store]);
  useEffect(() => {
    const controller = new AbortController(); setSavedId('');
    if (store) void store.list(controller.signal).then(items => {
      assertAnalysisList(items);
      if (!controller.signal.aborted) { setSavedList(items); setSavedId(items[0]?.id ?? ''); }
    }).catch(e => { if (!controller.signal.aborted) fail(e); });
    return () => controller.abort();
  }, [store, storeRevision]);
  useEffect(() => {
    const controller = new AbortController(); setModelId(''); setModelListError(''); setModelsLoading(Boolean(modelStore));
    if (modelStore) void modelStore.list(controller.signal).then(items => {
      assertAnalysisList(items); if (!controller.signal.aborted) { setModelList(items); setModelId(items.find(m => m.id === sessionRef.current?.model?.id)?.id ?? ''); }
    }).catch(e => { if (!controller.signal.aborted) setModelListError(describeError(tRef.current, e).message); })
      .finally(() => { if (!controller.signal.aborted) setModelsLoading(false); });
    return () => controller.abort();
  }, [store, storeRevision]);
  useEffect(() => {
    setWorking(false);
    confirmationRef.current?.resolve(false); setConfirmation(null);
    return () => { operation.current?.abort(); operation.current = null; };
  }, [provider, store, host]);

  // The newest result for the current configuration, or (while a new query runs) the previous one, dimmed.
  const current = result?.session === session ? result : null;
  // It also stays while another saved analysis of the same dataset and provider is being opened.
  const lastShown = useRef<ResultState | null>(null);
  const lastShownProvider = useRef(provider);
  if (current) lastShown.current = current;
  if (lastShown.current && (lastShownProvider.current !== provider || (session ?? load) && lastShown.current.session.descriptor.id !== (session?.descriptor.id ?? load?.datasetId))) lastShown.current = null;
  lastShownProvider.current = provider;
  // A configured session without a result always has a query pending, even before the query effect has started.
  const stale = !current && !issue ? lastShown.current : null;
  const shown = current ?? stale;
  const shownKind = shown?.session.visualization.kind;
  const complete = current?.result.complete === true;
  const d = session?.descriptor;
  const v = session?.visualization;
  const metric = d?.metrics.find(m => m.id === v?.metric.metricId);
  const modelsAvailable = Boolean(modelStore && d?.capabilities.latestSelection);
  const requiresV3 = Boolean(v && (v.calculation || v.extraDimensions !== undefined || session?.model?.documentVersion === 3));
  const modelSaveAvailable = modelsAvailable && (!requiresV3 || canStoreV3);
  const profile = d?.capabilities.runningSumProfiles?.find(p => p.id === v?.calculation?.profileId);
  const legacySave = v && !session?.model && ['line', 'bar', 'table'].includes(v.kind) && !v.secondaryMetric && !v.table && !v.cumulativeScope && !v.pie && !requiresV3;
  const primaryField = d?.fields.find(f => f.id === d.presentation?.primaryFilterFieldId);
  const scopes = useFacetOptions(provider, d, session?.selection, primaryField, [], Boolean(primaryField));
  const primaryFilter = session?.filters.find(f => f.fieldId === primaryField?.id);
  const primaryValues = primaryFilter?.op === 'in' ? primaryFilter.values : [];
  const scopeOptions = scopes.page?.values ?? [];
  const legendField = legendFieldFor(d, v);
  const legendFacets = useFacetOptions(provider, d, session?.selection, legendField, session?.filters ?? [], Boolean(legendField));
  useEffect(() => {
    if (legendFacets.page?.nextCursor && legendFacets.page.values.length < 1000 && !legendFacets.loading && !legendFacets.error) legendFacets.more();
  }, [legendFacets.page?.nextCursor, legendFacets.loading, legendFacets.error]);
  const legendFilter = session?.filters.find(f => f.fieldId === legendField?.id);
  const legendValues = legendFilter?.op === 'in' ? legendFilter.values : [];
  const style = (model: ChartModel) => seriesColors && host?.seriesStyle ? styleSeries(model, host.seriesStyle) : model;
  const chart = useMemo<ChartState | null>(() => {
    if (!shown || shown.session.visualization.kind === 'table' || !shown.result.complete || !shown.result.rows.length) return null;
    const kind = shown.session.visualization.kind;
    try { return { model: style(buildChartModel(shown.session.descriptor, shown.query, shown.result, kind, locale, title, kind === 'pie' ? shown.session.visualization.pie : undefined)) }; }
    catch (e) {
      const code = e && typeof e === 'object' && 'code' in e ? e.code : '';
      const useTable = { kind: 'useTable' as const, label: t('actionUseTable') };
      return { error: code === 'NEGATIVE_PIE' ? { message: t('negativePie'), action: useTable } : code === 'EMPTY_PIE' ? { message: t('emptyPie') } : code === 'LIMIT_EXCEEDED' ? { message: t(kind === 'pie' ? 'tooManySlices' : 'chartLimit'), action: useTable } : { message: t('invalid') } };
    }
  }, [shown, locale, title, t, seriesColors, host]);
  // The reference excludes only the synchronized field. Never reuse it across
  // datasets, revisions, other filters, visualization configurations or providers.
  const legendContext = session && legendField ? JSON.stringify([session.descriptor, session.selection, session.visualization, session.filters.filter(f => f.fieldId !== legendField.id).map(f => f.op === 'in' ? { ...f, values: [...f.values].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) } : f).sort((a, b) => a.fieldId.localeCompare(b.fieldId)), locale, seriesColors]) : '';
  const reference = useRef<{ provider: SandboxDataProvider; key: string; model: ChartModel } | null>(null);
  const [fetchedReference, setFetchedReference] = useState<{ provider: SandboxDataProvider; key: string; model: ChartModel }>();
  if (legendContext && !legendFilter && current && chart && 'model' in chart) reference.current = { provider, key: legendContext, model: chart.model };
  const completeReference = reference.current?.provider === provider && reference.current.key === legendContext ? reference.current.model : fetchedReference?.provider === provider && fetchedReference.key === legendContext ? fetchedReference.model : undefined;
  const observed = useRef<{ provider: SandboxDataProvider; key: string; model: ChartModel } | null>(null);
  if (observed.current?.provider !== provider || observed.current.key !== legendContext) observed.current = null;
  for (const candidate of [completeReference, current && chart && 'model' in chart ? chart.model : undefined]) {
    if (!candidate || !legendContext) continue;
    if (!observed.current) observed.current = { provider, key: legendContext, model: candidate };
    else {
      const known = new Set(observed.current.model.series.map(series => series.id));
      const added = candidate.series.filter(series => !known.has(series.id));
      if (added.length) observed.current = { provider, key: legendContext, model: { ...observed.current.model, series: [...observed.current.model.series, ...added] } };
    }
  }
  const referenceModel = observed.current?.model;
  useEffect(() => {
    if (!session || session.visualization.kind === 'table' || !legendField || !legendFilter || completeReference) return;
    const controller = new AbortController();
    try {
      const query = buildQuery(session.descriptor, session.selection, session.visualization, session.filters.filter(f => f.fieldId !== legendField.id), `query-${crypto.randomUUID()}`, { legacyPinned: Boolean(session.saved && !session.model) });
      void provider.query(query, controller.signal).then(response => {
        assertResult(response, query, session.descriptor);
        if (!controller.signal.aborted && response.complete && response.rows.length) {
          const kind = session.visualization.kind;
          if (kind === 'table') return;
          const model = style(buildChartModel(session.descriptor, query, response, kind, locale, title, kind === 'pie' ? session.visualization.pie : undefined));
          setFetchedReference({ provider, key: legendContext, model });
        }
      }).catch(() => {});
    } catch { /* The normal query reports invalid configurations. */ }
    return () => controller.abort();
  }, [provider, legendContext, Boolean(legendFilter), Boolean(completeReference)]);
  const emptyModel = useMemo<ChartModel | undefined>(() => {
    if (!v || v.kind === 'table') return undefined;
    return { kind: v.kind, title, description: referenceModel?.description ?? title, xLabel: '', yLabel: '', categories: [], series: [], ...(v.kind === 'pie' ? { slices: [], piePresentation: { showLegend: v.pie?.showLegend ?? true, showLabels: v.pie?.showLabels ?? true } } : {}) };
  }, [referenceModel, v, title]);
  const lastChart = useRef<{ provider: SandboxDataProvider; key: string; chart: ChartState | null } | null>(null);
  if (chart && legendContext) lastChart.current = { provider, key: legendContext, chart };
  const displayedChart: ChartState | null = chart ?? ((current?.result.complete && !current.result.rows.length || issue) && legendFilter && emptyModel ? { model: emptyModel } : !shown && !issue && lastChart.current?.provider === provider && lastChart.current.key === legendContext ? lastChart.current.chart : null);
  if (!chart && displayedChart && (current || issue) && legendContext) lastChart.current = { provider, key: legendContext, chart: displayedChart };

  function update(patch: Partial<VisualizationSpec>, successNotice?: MessageKey) {
    if (!session) return;
    if (patch.kind === session.visualization.kind && Object.keys(patch).length === 1) return;
    const outcome = applyVisualizationPatch(session.descriptor, session.visualization, patch);
    if ('issue' in outcome) { setIssue(describeVisualizationIssue(t, outcome.issue)); return; }
    const next = outcome.visualization;
    const nextView = matchingView(session.descriptor, next, session.filters);
    setActiveView(nextView?.id ?? '');
    if (editableKey(session.descriptor.id, title, next, session.filters) === rawSignature) return;
    setSession({ ...session, visualization: next }); setIssue(null);
    setNotice(successNotice ?? (outcome.pieGrouped ? 'pieGrouped' : outcome.adjustedToTable ? 'chartAdjusted' : outcome.adjustedToBar ? 'chartAdjustedToBar' : ''));
  }
  function chooseCalculation(profileId: string) {
    if (!session) return;
    if (!profileId) { update({ calculation: undefined, extraDimensions: undefined, runningSum: false }); return; }
    try { const visualization = withCalculationProfile(session.descriptor, session.visualization, profileId); setSession({ ...session, visualization }); setActiveView(''); setNotice(''); }
    catch { setIssue({ message: t('invalid') }); }
  }
  function changeScope(value: string, comparison = false) {
    if (!session || !primaryField) return;
    const selected = scopeOptions.find(item => JSON.stringify(item.value) === value)?.value;
    if (selected === undefined) return;
    const first = comparison ? primaryValues[0] ?? scopeOptions[0]?.value : selected;
    const second = comparison ? selected : primaryValues.length > 1 ? primaryValues.find(item => item !== selected) : undefined;
    const values = [first, second].filter((item): item is string | number | boolean => item !== undefined);
    setSession({ ...session, filters: [...session.filters.filter(f => f.fieldId !== primaryField.id), { fieldId: primaryField.id, op: 'in', values: [...new Set(values)] }] }); setNotice('');
  }
  function toggleComparison(enabled: boolean) {
    if (!session || !primaryField) return;
    const first = primaryValues[0] ?? scopeOptions[0]?.value;
    const second = scopeOptions.find(item => item.value !== first)?.value;
    const values = enabled ? [first, second] : [first];
    if (values.some(item => item === undefined)) return;
    setSession({ ...session, filters: [...session.filters.filter(f => f.fieldId !== primaryField.id), { fieldId: primaryField.id, op: 'in', values: values as (string | number | boolean)[] }] }); setNotice('');
  }
  function applyFilters(filters: Filter[], fromLegend = false) {
    if (!session) return;
    const legendFilterOf = (list: Filter[]) => JSON.stringify(list.find(f => f.fieldId === legendFieldId) ?? null);
    if (fromLegend) setLegendView(true);
    else if (legendFilterOf(filters) !== legendFilterOf(session.filters)) setLegendView(false);
    const multi = session.descriptor.capabilities.multiSelection;
    const chosen = filters.find(f => f.fieldId === multi?.fieldId);
    if (chosen?.op === 'in' && chosen.values.length > multi!.maxValues) { setIssue({ message: t('selectionLimit') }); return; }
    const visualization = multi ? withRequiredDimensions(session.descriptor, session.visualization) : session.visualization;
    if (!visualization) { setIssue({ message: t('invalid') }); return; }
    const nextView = matchingView(session.descriptor, session.visualization, filters);
    setActiveView(nextView?.id ?? '');
    if (editableKey(session.descriptor.id, title, visualization, filters) === rawSignature) return;
    setSession({ ...session, visualization, filters }); setNotice('');
  }
  function clearUserFilters() {
    if (!session) return;
    const view = session.descriptor.presentation?.views?.find(item => item.id === activeView);
    applyFilters([...session.filters.filter(f => f.fieldId === primaryField?.id || f.fieldId === session.descriptor.capabilities.multiSelection?.fieldId), ...(view?.filters ?? session.descriptor.presentation?.defaultFilters?.filter(f => f.fieldId !== session.descriptor.capabilities.multiSelection?.fieldId) ?? [])]);
  }
  function runIssueAction(action: NonNullable<SandboxIssue['action']>) {
    if (!session) return;
    if (action.kind === 'removeFilter') applyFilters(session.filters.filter(f => f.fieldId !== action.fieldId));
    else if (action.kind === 'useTable') update({ kind: 'table' });
    else if (action.kind === 'removeCumulative') { if (session.visualization.calculation) chooseCalculation(''); else update({ runningSum: false }); }
    else setLoad({ datasetId: session.descriptor.id });
  }
  async function startPreset(preset: AnalysisPreset, quiet = false) {
    const current = sessionRef.current;
    if (!current || working) return;
    const base = sessionRef.current ?? current;
    const next = applyPreset(base.descriptor, preset, base.filters);
    if (!next) { setIssue({ message: t('presetUnavailable') }); return; }
    const nextTitle = localize(preset.title, locale);
    const nextSession: Session = { ...base, visualization: next.visualization, filters: next.filters, model: undefined, saved: undefined };
    initialFallback.current = quiet ? { from: nextSession, to: base, title, baseline } : null;
    setSession(nextSession);
    markClean(editableKey(base.descriptor.id, nextTitle, next.visualization, next.filters), next.filters);
    setTitle(nextTitle); setModelId(''); setActivePreset(preset.id); setActiveView(matchingView(base.descriptor, next.visualization, next.filters)?.id ?? '');
    setIssue(null);
    if (!quiet) { setNotice(''); analysisChosen.current?.(); }
  }
  // The very first untouched view of a dataset can start from a host preset.
  const initialApplied = useRef(false);
  useEffect(() => {
    if (initialApplied.current || !session || loading || session.model || session.saved || presetRequest) return;
    initialApplied.current = true;
    const preset = initialPresetId ? presets.find(item => item.id === initialPresetId) : undefined;
    if (preset && !dirty) void startPreset(preset, true);
  }, [session, loading]);
  const appliedRequest = useRef<number | null>(null);
  useEffect(() => {
    if (!presetRequest || !session || loading || appliedRequest.current === presetRequest.nonce) return;
    appliedRequest.current = presetRequest.nonce;
    void startPreset(presetRequest.preset);
  }, [presetRequest?.nonce, session, loading]);
  async function restore(model = false, selectedModelId?: string) {
    const target = model ? modelStore : store;
    const id = selectedModelId ?? (model ? modelId : savedId);
    if (!target || !id) return;
    const controller = new AbortController(); operation.current?.abort(); operation.current = controller;
    setWorking(true); setIssue(null);
    try {
      const raw = await target.load(id, controller.signal);
      let value: unknown = raw;
      if (typeof raw === 'string') { if (raw.length > 256_000) throw new Error('Document too large'); value = JSON.parse(raw); }
      if (!value || typeof value !== 'object' || !('id' in value) || value.id !== id || !('datasetId' in value) || typeof value.datasetId !== 'string' || !catalog?.some(item => item.id === value.datasetId)) throw new Error('Unknown analysis/dataset');
      if (!controller.signal.aborted) setLoad({ datasetId: value.datasetId, document: value, model });
    } catch (e) { if (!controller.signal.aborted) fail(e); }
    finally { if (operation.current === controller) { setWorking(false); operation.current = null; } }
  }
  async function saveModel(asNew: boolean, name: string, saveFilters: boolean, saveDataSelection: boolean) {
    if (!modelSaveAvailable || !store || !modelStore || !session || !complete || !name.trim()) return;
    if (name.trim().length > 30 && (asNew || name !== session.model?.title)) { setIssue({ message: t('titleLimit') }); return; }
    const controller = new AbortController(); operation.current?.abort(); operation.current = controller;
    const original = session; setWorking(true); setIssue(null);
    try {
      const previous = asNew ? undefined : session.model;
      const saveTitle = previous && name === previous.title ? name : name.trim();
      const selectionField = session.descriptor.capabilities.multiSelection?.fieldId ?? session.descriptor.presentation?.primaryFilterFieldId;
      const storedFilters = session.filters.filter(filter => filter.fieldId === selectionField ? saveDataSelection : saveFilters);
      const partitions = saveDataSelection ? session.partitionIds : [];
      const document = parseSavedModelDocument({ ...(requiresV3 ? makeModelV3(session.descriptor, partitions, session.visualization, storedFilters, saveTitle, previous) : makeModel(session.descriptor, partitions, session.visualization, storedFilters, saveTitle, previous?.documentVersion === 2 ? previous : undefined)), saveFilters, saveDataSelection }, session.descriptor);
      const response = canStoreV3 ? await store.modelsV3!.save(document, document.revision, controller.signal) : document.documentVersion === 2 ? await store.models!.save(document, document.revision, controller.signal) : undefined;
      const saved = parseSavedModelDocument(response, session.descriptor);
      if (saved.revision === null || saved.revision === document.revision || JSON.stringify({ ...saved, revision: document.revision }) !== JSON.stringify(document)) throw new Error('Store changed model content');
      if (!controller.signal.aborted && sessionRef.current === original) { setSession({ ...original, model: saved, saved: undefined }); markClean(editableKey(original.descriptor.id, saved.title, original.visualization, original.filters), original.filters); setTitle(saved.title); setActivePreset(''); setNotice('modelSaved'); setStoreRevision(n => n + 1); }
    } catch (e) { if (!controller.signal.aborted) fail(e); }
    finally { if (operation.current === controller) { setWorking(false); operation.current = null; } }
  }
  async function deleteModel(id = modelId) {
    const legacy = id.startsWith('legacy:');
    const item = legacy ? savedList.find(m => m.id === id.slice(7)) : modelList.find(m => m.id === id);
    const target = legacy ? store : modelStore;
    if (!target?.delete || !item || !await confirmAction('deleteModel', item.title)) { setModelsDialog(true); return; }
    const controller = new AbortController(); operation.current?.abort(); operation.current = controller; setWorking(true); setIssue(null);
    try {
      if (legacy) await store!.delete!(item.id, item.revision, controller.signal);
      else await modelStore!.delete({ id: item.id, expectedRevision: item.revision }, controller.signal);
      if (!controller.signal.aborted) { if ((legacy ? sessionRef.current?.saved?.id : sessionRef.current?.model?.id) === item.id && sessionRef.current) { setSession({ ...sessionRef.current, ...(legacy ? { saved: undefined } : { model: undefined }) }); setBaseline('deleted'); } setNotice('modelDeleted'); setStoreRevision(n => n + 1); }
    } catch (e) { if (!controller.signal.aborted) fail(e); }
    finally { if (operation.current === controller) { setWorking(false); operation.current = null; setModelsDialog(true); } }
  }
  async function exportCsv(manifest = false) {
    if (!host?.exportFiles || !current || !session || !complete) return;
    const controller = new AbortController(); operation.current = controller; setWorking(true); setIssue(null);
    try {
      const files = exportTableResult(session.descriptor, current.query, current.result, title, session.visualization.table, locale);
      await host.exportFiles(manifest ? files : files.filter(file => file.mediaType.startsWith('text/csv')), controller.signal);
    }
    catch (e) { if (!controller.signal.aborted) fail(e); }
    finally { if (operation.current === controller) { setWorking(false); operation.current = null; } }
  }
  async function exportImage() {
    if (!host?.exportImage || !chartExporter || !complete || !chart || !('model' in chart) || working || !session) return;
    const controller = new AbortController(); operation.current?.abort(); operation.current = controller; setWorking(true); setIssue(null);
    try {
      const visible = visibleChart.current;
      const sources = session.descriptor.sources.map(source => `${source.attribution} (${source.license})`).join('; ');
      const filtersText = describeFilters(session.descriptor, session.filters, locale);
      const file = await chartExporter(visible?.source === chart.model ? visible.visible : chart.model, { format: imageChoices.format, showLegend: imageChoices.legend, showLabels: imageChoices.labels, locale, background: imageChoices.background,
        ...(filtersText ? { subtitle: `${t('exportFilters')}: ${filtersText}` } : {}), ...(sources ? { footer: `${t('exportSource')}: ${sources}` } : {}) }, controller.signal);
      if (!controller.signal.aborted) await host.exportImage(file, controller.signal);
    }
    catch (e) { if (!controller.signal.aborted) setIssue(e && typeof e === 'object' && 'code' in e ? describeError(t, e) : { message: t('imageExportFailed') }); }
    finally { if (operation.current === controller) { setWorking(false); operation.current = null; } }
  }
  async function restoreDefaults() {
    if (!host?.restoreDefaultModels || working) return;
    const controller = new AbortController(); operation.current?.abort(); operation.current = controller; setWorking(true); setIssue(null);
    try { await host.restoreDefaultModels(controller.signal); if (!controller.signal.aborted) { setStoreRevision(n => n + 1); setNotice('defaultsRestored'); } }
    catch (e) { if (!controller.signal.aborted) fail(e); }
    finally { if (operation.current === controller) { setWorking(false); operation.current = null; } }
  }
  const openSave = () => setSaveDialog({ asNew: !session?.model, name: title, saveFilters: session?.model?.saveFilters ?? true, saveDataSelection: session?.model?.saveDataSelection ?? true });
  const presets = host?.presets ?? [];
  // The user's own analyses sit next to the ready-made ones; built-in defaults stay in the manager.
  const galleryItems = [...modelList.filter(item => !host?.defaultModelIds?.includes(item.id)), ...savedList.map(item => ({ ...item, id: `legacy:${item.id}` }))].sort((a, b) => a.title.localeCompare(b.title, locale, { numeric: true }) || (a.id < b.id ? -1 : 1));
  const busy = loading || querying || working;
  // Secondary explanations live behind the "?" so the chart stays clean.
  const chartNotes = [...(shown?.result.warnings.map(w => localize(w.message, locale)) ?? []), ...(chart && 'model' in chart ? [...(chart.model.series.length > 12 ? [t('manySeries')] : []), ...(chart.model.omitted ? [`${t('omitted')}: ${chart.model.omitted}`] : [])] : [])];
  const advancedCount = session ? session.filters.filter(f => !(d?.presentation?.filters ?? []).some(item => item.fieldId === f.fieldId) && f.fieldId !== d?.capabilities.multiSelection?.fieldId && f.fieldId !== primaryField?.id).length : 0;
  const userFilterCount = session ? session.filters.filter(f => f.fieldId !== primaryField?.id && f.fieldId !== d?.capabilities.multiSelection?.fieldId).length : 0;

  return <section className="rds-sandbox" aria-label={t('sandbox')} aria-busy={busy} lang={locale}>
    {confirmation && <ConfirmDialog t={t} kind={confirmation.kind} detail={confirmation.title} onAnswer={ok => { confirmation.resolve(ok); setConfirmation(null); }} />}
    {saveDialog && <SaveDialog t={t} uid={uid} currentTitle={session?.model?.title} value={saveDialog} onChange={setSaveDialog} onCancel={() => setSaveDialog(null)} onConfirm={() => { const choice = saveDialog; setSaveDialog(null); void saveModel(choice.asNew, choice.asNew ? choice.name : title, choice.saveFilters, choice.saveDataSelection); }} />}
    {modelsDialog && <Modal variant="models" label={t('models')} onClose={() => setModelsDialog(false)}><ModelManager t={t} locale={locale} defaultModelIds={host?.defaultModelIds} onClose={() => setModelsDialog(false)} items={[...modelList, ...savedList.map(item => ({ ...item, id: `legacy:${item.id}` }))]} onOpen={id => { setModelsDialog(false); void restore(!id.startsWith('legacy:'), id.startsWith('legacy:') ? id.slice(7) : id); }} onDelete={id => { setModelsDialog(false); void deleteModel(id); }} onRefresh={() => setStoreRevision(n => n + 1)} onRestoreDefaults={host?.restoreDefaultModels ? () => void restoreDefaults() : undefined} onNew={() => { setModelsDialog(false); if (!d) { setModelsDialog(true); return; } setLoad({ datasetId: d.id }); }} canDeleteLegacy={Boolean(store?.delete)} disabled={working || loading} loading={modelsLoading} error={modelListError} activeId={session?.model?.id ?? (session?.saved ? `legacy:${session.saved.id}` : undefined)} /></Modal>}
    {filtersDialog && session && <Modal label={t('advancedFilters')} variant="filters" onClose={() => setFiltersDialog(false)}><FilterEditor key={session.descriptor.id} descriptor={session.descriptor} selection={session.selection} provider={provider} filters={session.filters} onChange={applyFilters} locale={locale} t={t} /><div className="rds-sb-dialog-actions"><button type="button" className="rds-sb-cancel" onClick={() => setFiltersDialog(false)}>{t('close')}</button></div></Modal>}
    {exportDialog && <ImageExportDialog t={t} pie={v?.kind === 'pie'} value={imageChoices} onChange={setImageChoices} disabled={working} onCancel={() => setExportDialog(false)} onExport={() => { setExportDialog(false); void exportImage(); }} />}
    {tableExportDialog && <TableExportDialog t={t} manifest={includeManifest} onManifest={setIncludeManifest} onCancel={() => setTableExportDialog(false)} onExport={() => { setTableExportDialog(false); void exportCsv(includeManifest); }} />}
    <div className={`rds-sb-layout${configOpen ? '' : ' rds-sb-config-closed'}`} inert={Boolean(loading && session || confirmation || saveDialog || modelsDialog || exportDialog || tableExportDialog || filtersDialog)}>
      <h2 className="rds-sb-sr">{t('builder')}</h2>
      <header className="rds-sb-header">
        <div ref={targets.title} className="rds-sb-title-row">
          <label className="rds-sb-title"><span className="rds-sb-sr">{t('title')}</span><input ref={titleInput} maxLength={Math.max(30, title.length)} value={title} disabled={!session || working} onChange={e => { const next = e.target.value; if (next.length <= 30 || next.length < title.length) { setTitle(next); setNotice(''); } }} /></label>
          <button type="button" className="rds-sb-title-edit" aria-label={t('rename')} title={t('rename')} disabled={!session || working} onClick={() => { titleInput.current?.focus(); titleInput.current?.select(); }}><Icon name="edit" /></button>
        </div>
        <div className="rds-sb-actions">
          {store && <button ref={targets.models} className="rds-sb-models-button" type="button" onClick={() => setModelsDialog(true)}><Icon name="models" />{t('models')}</button>}
          {modelsAvailable && <button ref={targets.save} className="rds-sb-primary" type="button" disabled={!modelSaveAvailable || !complete || !title.trim() || working} onClick={openSave}><Icon name="save" />{t('saveModel')}</button>}
          {v?.kind === 'table' ? host?.exportFiles && <button ref={targets.export} type="button" disabled={!complete || working} onClick={() => {
            if (host.supportsExportManifest) { setIncludeManifest(false); setTableExportDialog(true); }
            else void exportCsv();
          }}><Icon name="export" />{t('export')}</button> : host?.exportImage && chartExporter && <button ref={targets.export} type="button" disabled={!complete || working || !chart || !('model' in chart)} onClick={() => setExportDialog(true)}><Icon name="export" />{t('export')}</button>}
          <button ref={targets.configToggle} className="rds-sb-config-toggle" type="button" aria-pressed={configOpen} aria-controls={`${uid}-config`} onClick={() => { setConfigOpen(!configOpen); onSettingsOpenChange?.(!configOpen); }}><Icon name="settings" />{t('configure')}</button>
        </div>
      </header>
      {presets.length > 0 && Boolean(catalog?.length) && <PresetGallery presets={presets} saved={galleryItems} onOpenSaved={id => void restore(!id.startsWith('legacy:'), id.startsWith('legacy:') ? id.slice(7) : id)} activeSavedId={session?.model?.id ?? (session?.saved ? `legacy:${session.saved.id}` : undefined)} locale={locale} t={t} open={galleryOpen} onToggle={setGalleryOpen} onApply={preset => void startPreset(preset)} activeId={activePreset} disabled={working || loading} targetRef={targets.presets} />}
      <div ref={targets.filters} className="rds-sb-filterbar" role="group" aria-label={t('filters')}>
        {catalog === null ? <p role="status">{t('loading')}</p> : catalog.length === 0 ? <p className="rds-sb-empty">{t('empty')}</p> : catalog.length > 1 ? <label className="rds-sb-inline-select">{t('dataset')}<select disabled={working || loading} value={load?.datasetId ?? ''} onChange={e => void setLoad({ datasetId: e.target.value })}>{catalog.map(item => <option key={item.id} value={item.id}>{localize(item.label, locale)}</option>)}</select></label> : null}
        {primaryField && provider.facet && !d?.capabilities.multiSelection && <div ref={targets.seasons} className="rds-sb-scope"><label className="rds-sb-inline-select">{localize(primaryField.label, locale)}<select disabled={working || scopes.loading || !scopeOptions.length} value={primaryValues.length ? JSON.stringify(primaryValues[0]) : ''} onChange={e => changeScope(e.target.value)}>{!primaryValues.length && <option value="">{t(primaryFilter ? 'advancedFilters' : 'all')}</option>}{primaryValues.length > 0 && !scopeOptions.some(item => item.value === primaryValues[0]) && <option value={JSON.stringify(primaryValues[0])}>{fieldValueLabel(primaryField, primaryValues[0]!, locale)}</option>}{scopeOptions.map(item => <option key={JSON.stringify(item.value)} value={JSON.stringify(item.value)}>{fieldValueLabel(primaryField, item.value, locale, item.label)}</option>)}</select></label>{scopes.page?.nextCursor && <button type="button" disabled={scopes.loading || scopeOptions.length >= 1000} onClick={scopes.more}>{t('more')}</button>}{scopes.error && <p role="alert">{t('error')}</p>}</div>}
        {session && <>
          <QuickFilters descriptor={session.descriptor} selection={session.selection} provider={provider} filters={session.filters} onChange={applyFilters} locale={locale} t={t} expanded={expandedFilter} onExpand={setExpandedFilter} disabled={working} primaryTarget={targets.seasons} />
          <button type="button" className="rds-sb-chip-button" aria-haspopup="dialog" onClick={() => { setExpandedFilter(null); setFiltersDialog(true); }}><Icon name="plus" />{t('advancedFilters')}{advancedCount > 0 && <span className="rds-sb-filter-count">{advancedCount}</span>}</button>
          {userFilterCount > 0 && <button className="rds-sb-text-button" type="button" disabled={working} onClick={clearUserFilters}>{t('clear')}</button>}
        </>}
      </div>
      <div className="rds-sb-workspace">
        <section className="rds-sb-panel rds-sb-result" aria-label={t('result')}>
          <div className="rds-sb-toolbar">
            <div ref={targets.chartTypes} className="rds-sb-chart-types" role="group" aria-label={t('visualizationType')}>{session && d && v && (['line', 'bar', 'table', 'pie', 'scatter'] as const).filter(kind => d.capabilities.charts.includes(kind) && (kind === 'table' || ChartRenderer)).map(kind => <button key={kind} type="button" disabled={working || (kind === 'line' ? !availableDimensions(d).some(f => f.ordered && d.metrics.find(m => m.id === v.metric.metricId)!.groupableBy.includes(f.id)) : !chartAvailable(kind, d, v))} aria-pressed={v.kind === kind} onClick={() => update({ kind })}><Icon name={kind} />{t(kind)}</button>)}</div>
            <div className="rds-sb-toolbar-end">
              {busy && <span className="rds-sb-busy" role="status">{stale ? t('updating') : t('loading')}</span>}
              {chartNotes.length > 0 && <div className="rds-sb-hint"><button type="button" aria-label={t('chartNotes')} aria-describedby={`${uid}-notes`} onKeyDown={event => { if (event.key === 'Escape') event.currentTarget.blur(); }}>?</button><div id={`${uid}-notes`} role="tooltip">{chartNotes.map(note => <p key={note}>{note}</p>)}</div></div>}
            </div>
          </div>
          <div className="rds-sb-feedback">
            {notice && <p className="rds-sb-notice" role="status">{t(notice)}</p>}
            {requiresV3 && !canStoreV3 ? <p role="status">{t('modelV3Unavailable')}</p> : v && !legacySave && !modelsAvailable && <p role="status">{t('legacySaveUnavailable')}</p>}
            {issue && <div className="rds-sb-issue" role="alert"><span>{issue.message}</span>{issue.action && session && <button type="button" onClick={() => runIssueAction(issue.action!)}>{issue.action.label}</button>}</div>}
            {current && !complete && <p role="alert">{t('incomplete')}</p>}
            {v && v.kind !== 'table' && !ChartRenderer && <p role="status">{t('rendererMissing')}</p>}
          </div>
          <div className={`rds-sb-visualization${stale ? ' rds-sb-stale' : ''}`}>
            {shown?.result.rows.length === 0 && shownKind !== 'table' && <p role="status">{t('noRows')}</p>}
            {displayedChart && shownKind !== 'table' && ('error' in displayedChart ? <div className="rds-sb-issue" role="alert"><span>{displayedChart.error.message}</span>{displayedChart.error.action && <button type="button" onClick={() => runIssueAction(displayedChart.error.action!)}>{displayedChart.error.action.label}</button>}</div> : ChartRenderer ? <figure className="rds-sb-chart"><ChartBoundary resetKey={`${legendContext}-${locale}`} fallback={t('error')}><ChartRenderer model={displayedChart.model} locale={locale} unifyLegends={v?.unifyLegends} onVisibleModelChange={visible => { visibleChart.current = { source: displayedChart.model, visible }; }} legendSelection={legendField && session && legendFacets.page ? { fieldId: legendField.id, referenceModel, options: legendFacets.page.values.map(item => ({ value: item.value, label: fieldValueLabel(legendField, item.value, locale, item.label) })), selected: legendValues, disabled: working, onToggle: value => {
              if (working || !legendFacets.page?.values.some(item => item.value === value)) return;
              const selected = legendFilter?.op === 'in' ? legendFilter.values : [];
              const values = selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value];
              const maximum = session.descriptor.capabilities.multiSelection?.fieldId === legendField.id ? session.descriptor.capabilities.multiSelection.maxValues : 200;
              if (values.length > maximum) { setIssue({ message: t('selectionLimit') }); return; }
              applyFilters([...session.filters.filter(f => f.fieldId !== legendField.id), ...(values.length ? [{ fieldId: legendField.id, op: 'in' as const, values }] : [])], true);
            } } : undefined} /></ChartBoundary><figcaption className="rds-sb-sr">{t('chartHelp')}</figcaption></figure> : null)}
            {shownKind === 'table' && shown && <ResultTable descriptor={shown.session.descriptor} visualization={shown.session.visualization} unifiedEvents={Boolean(shown.query.unifyEvents)} result={shown.result} configuration={(stale ? shown.session.visualization : v)?.table} onConfiguration={table => update({ table })} editable={!stale} page={page} setPage={setPage} locale={locale} t={t} uid={`${uid}-main`} />}
            {!shown && !displayedChart && !issue && <div className="rds-sb-chart-placeholder">{busy ? t('loading') : t('chooseDataset')}</div>}
          </div>
          {d && session && <details className="rds-sb-provenance"><summary>{t('provenance')}</summary><ul>{d.sources.map((source, i) => <li key={i}>{source.name} — {source.attribution} — {source.license}</li>)}</ul><p>{t('pinned')}</p><ul>{session.selection.revisions.map(r => <li key={r.partitionId}>{r.partitionId}: #{r.revisionId}{r.sourceDataAt ? ` · ${r.sourceDataAt}` : ''}</li>)}</ul>{d.limitations.length > 0 && <><h3>{t('limitations')}</h3><ul>{d.limitations.map((limitation, i) => <li key={i}>{localize(limitation, locale)}</li>)}</ul></>}</details>}
        </section>
        {configOpen && session && d && v && metric && <ConfigPanel id={`${uid}-config`} descriptor={d} value={v} filters={session.filters} profile={profile} primaryField={primaryField} primaryValues={primaryValues} scopeOptions={scopeOptions} scopesLoading={scopes.loading} onChange={update} onProfileChange={chooseCalculation} onToggleComparison={toggleComparison} onChangeScope={changeScope} seriesColors={host?.seriesStyle ? { enabled: seriesColors, onChange: setSeriesColors } : undefined} locale={locale} t={t} disabled={working} fieldsRef={targets.fields} behaviorRef={targets.behavior} />}
      </div>
    </div>
  </section>;
}
