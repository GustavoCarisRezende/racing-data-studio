/**
 * Dev-only "demo mode": a stateful, in-memory simulation of the Tauri backend so the
 * frontend can run in a plain browser (`npm run dev`, then open `/?demo` or `/?demo=empty`).
 * Argument names, response shapes and error strings mirror app/src-tauri/src.
 */
import { mockIPC, mockWindows } from '@tauri-apps/api/mocks';
import { parseAnalysisDocument, parseSavedModelDocument, SandboxError } from '@rds/sandbox-contracts';
import { descriptor } from '../categories/f1/analysis-provider';
import { demoCounts, demoSeason, demoSeasonKey, demoStandings, setDemoEnglish, type JolpicaRace, type SeasonPages } from './demo-data';

type Args = Record<string, unknown>;
export type DemoBackend = { invoke(cmd: string, args?: Args): Promise<unknown> };
export type DemoOptions = { english?: boolean; syncMs?: number; now?: () => number; log?: (...items: unknown[]) => void };

type DemoSnapshot = { id: number; year: number; importedAt: string; sourceAt: string; name: string | null; normalized: string | null; cutoff: number };
type Stored = { revision: string; document: Record<string, unknown> };
type Revision = { partitionId: string; revisionId: string; sourceDataAt?: string | null; storedAt: string };
type Dependent = { id: string; revision: string; title: string };

const BUSY = 'Another synchronization is already running';
const APP_VERSION = '0.0.2-beta.1';

/** Same folding rules as repository.rs `casefold`. */
function casefold(value: string) {
  const special: Record<string, string> = { 'ß': 'ss', 'ẞ': 'ss', 'ς': 'σ', 'Σ': 'σ', 'ſ': 's', 'K': 'k', 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl' };
  return [...value].map(ch => special[ch] ?? ch.toLowerCase()).join('');
}
const validYear = (year: unknown): year is number => Number.isInteger(year) && (year as number) >= 1950 && (year as number) <= 2100;
const positiveId = (id: unknown): id is number => Number.isInteger(id) && (id as number) > 0;
const hex32 = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-fA-F]{32}$/.test(value);
const clone = <T>(value: T): T => structuredClone(value);
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
/** Error codes the store maps; anything else from the contracts becomes INVALID_CONTRACT like the native parser. */
function contractError(error: unknown): string {
  if (error instanceof SandboxError && ['UNSUPPORTED_VERSION', 'LIMIT_EXCEEDED'].includes(error.code)) return error.code;
  return 'INVALID_CONTRACT';
}

export function createDemoBackend(mode: string, options: DemoOptions = {}): DemoBackend {
  const now = options.now ?? Date.now;
  setDemoEnglish(Boolean(options.english));
  const syncMs = options.syncMs ?? 4000;
  const log = options.log ?? ((...items: unknown[]) => console.info('[demo]', ...items));
  const stamp = () => new Date(now()).toISOString();
  const empty = mode === 'empty';

  const snapshots: DemoSnapshot[] = [];
  const active = new Map<number, number>();
  let nextSnapshotId = 1;
  const models = new Map<string, Stored>();
  const analyses = new Map<string, Stored>();
  let revisionCounter = 0;
  const nextRevision = () => {
    revisionCounter++;
    return (revisionCounter * 0x9e3779b1 >>> 0).toString(16).padStart(8, '0') + revisionCounter.toString(16).padStart(24, '0');
  };
  let busy = false;
  let progress: { year: number; phase: string; offset: number } | null = null;
  let updatePhase: 'idle' | 'current' = 'idle';

  function addSnapshot(year: number, importedAt: string, cutoff: number, sourceAt = importedAt, name: string | null = null) {
    const snapshot: DemoSnapshot = { id: nextSnapshotId++, year, importedAt, sourceAt, name, normalized: name ? casefold(name) : null, cutoff };
    snapshots.push(snapshot);
    active.set(year, snapshot.id);
    return snapshot;
  }
  const pagesOf = (s: DemoSnapshot): SeasonPages => demoSeason(s.year, s.cutoff);
  const find = (year: number, id: number) => snapshots.find(s => s.id === id && s.year === year);

  // Initial state. A new native database always receives the default models.
  if (!empty) {
    const at = (iso: string) => ({ iso, ms: Date.parse(iso) });
    const s2024 = at('2024-12-15T18:42:10.512Z');
    addSnapshot(2024, s2024.iso, s2024.ms);
    const mid2025 = at('2025-08-04T10:15:03.204Z');
    addSnapshot(2025, mid2025.iso, mid2025.ms, mid2025.iso, options.english ? 'Summer break' : 'Pausa de verão');
    const end2025 = at('2025-12-10T09:30:47.871Z');
    addSnapshot(2025, end2025.iso, end2025.ms);
  }
  restoreDefaults();

  function restoreDefaults() {
    let count = 0;
    const base = (id: string, title: string, documentVersion: number, visualization: Record<string, unknown>) => {
      const created = stamp();
      return { documentVersion, kind: 'model', id, revision: nextRevision(), title, datasetId: 'f1.session_results', datasetSchemaVersion: '1', datasetSemanticVersion: '1', binding: { policy: 'latest', partitionIds: [] }, visualization, filters: [], createdAt: created, updatedAt: created };
    };
    const definitions = [
      () => base('f1-default-teams', 'Points by team', 2, { kind: 'pie', x: 'team', metric: { metricId: 'points', aggregation: 'sum' }, series: null, comparison: 'season', runningSum: false }),
      () => base('f1-default-driver-team', 'Points by driver and team', 2, { kind: 'table', x: 'driver', metric: { metricId: 'points', aggregation: 'sum' }, series: 'team', comparison: 'season', runningSum: false, table: { version: 1, columns: ['driver', 'team', 'season', 'points'] } }),
      () => base('f1-default-cumulative', 'Driver cumulative points', 3, { kind: 'bar', x: 'round', metric: { metricId: 'points', aggregation: 'sum' }, series: 'driver', comparison: 'season', extraDimensions: ['session'], runningSum: true, calculation: { version: 3, profileId: 'driver-all-sessions-v1' } }),
    ];
    const ids = ['f1-default-teams', 'f1-default-driver-team', 'f1-default-cumulative'];
    definitions.forEach((make, index) => {
      if (models.has(ids[index])) return;
      const raw = make();
      const document = parseSavedModelDocument(raw, descriptor) as unknown as Record<string, unknown>;
      models.set(raw.id, { revision: raw.revision, document });
      count++;
    });
    return count;
  }

  function begin(year: number) {
    if (busy) throw BUSY;
    busy = true;
    progress = { year, phase: 'starting', offset: 0 };
  }
  function end() { busy = false; progress = null; }
  /** Synchronous native-style operation guarded by the shared synchronization gate. */
  function guarded<T>(year: number, run: () => T): T {
    begin(year);
    try { return run(); } finally { end(); }
  }

  function localSeasons() {
    const years = [...new Set(snapshots.map(s => s.year))].sort((a, b) => b - a);
    return years.map(year => {
      const current = snapshots.find(s => s.id === active.get(year));
      return { year, importedAt: current?.importedAt ?? null, dataAt: current?.sourceAt ?? null };
    });
  }
  function snapshotList(year: number) {
    if (!active.has(year)) return [];
    return snapshots.filter(s => s.year === year).sort((a, b) => b.id - a.id).map(s => {
      const isActive = active.get(year) === s.id;
      return { id: s.id, importedAt: s.importedAt, dataAt: s.sourceAt, name: s.name, displayName: s.name ?? `Snapshot #${s.id}`, isActive, canDelete: !isActive, deleteReason: isActive ? 'ACTIVE_SNAPSHOT' : null };
    });
  }
  function details(year: number) {
    const id = active.get(year);
    const snapshot = id === undefined ? undefined : find(year, id);
    if (!snapshot) throw 'Query returned no rows';
    const pages = pagesOf(snapshot);
    const results: { round: string; type: string; result: unknown }[] = [];
    for (const race of pages.results) for (const result of race.Results ?? []) results.push({ round: race.round, type: 'results', result });
    for (const race of pages.sprint) for (const result of race.SprintResults ?? []) results.push({ round: race.round, type: 'sprint', result });
    return clone({ calendar: pages.races, results, standings: demoStandings(pages) });
  }

  function analysisImports(revisions?: unknown): DemoSnapshot[] {
    if (revisions === undefined || revisions === null) {
      return [...active.entries()].sort(([a], [b]) => a - b).map(([year, id]) => find(year, id)!);
    }
    if (!Array.isArray(revisions) || revisions.length === 0 || revisions.length > 151) throw 'Invalid revisions';
    const seen = new Set<number>();
    return (revisions as Revision[]).map(r => {
      const year = Number(r?.partitionId); const id = Number(r?.revisionId);
      if (!validYear(year) || String(year) !== r.partitionId || !positiveId(id) || String(id) !== r.revisionId || seen.has(year)) throw 'Invalid revision';
      seen.add(year);
      const snapshot = find(year, id);
      if (!snapshot || r.storedAt !== snapshot.importedAt || (r.sourceDataAt ?? null) !== snapshot.sourceAt) throw 'REVISION_MISSING';
      return snapshot;
    });
  }
  function catalog(revisions?: unknown) {
    return analysisImports(revisions).map(s => ({ partitionId: String(s.year), revisionId: String(s.id), storedAt: s.importedAt, sourceDataAt: s.sourceAt, counts: demoCounts(pagesOf(s)) }));
  }
  function analysisSnapshots(revisions?: unknown) {
    return analysisImports(revisions).map(s => {
      const pages = pagesOf(s);
      const calendar = pages.races.map((race: JolpicaRace) => ({ round: race.round, raceName: race.raceName, date: race.date, time: race.time ?? null, sprintDate: race.Sprint?.date ?? null, sprintTime: race.Sprint?.time ?? null }));
      const results: { round: string; session: string; result: unknown }[] = [];
      for (const race of pages.results) for (const result of race.Results ?? []) results.push({ round: race.round, session: 'results', result });
      for (const race of pages.sprint) for (const result of race.SprintResults ?? []) results.push({ round: race.round, session: 'sprint', result });
      return clone({ year: s.year, id: String(s.id), storedAt: s.importedAt, sourceDataAt: s.sourceAt, calendar, results, integrity: { validatedEndpoints: ['races', 'results', 'sprint'] } });
    });
  }

  async function sync(year: unknown) {
    if (!Number.isInteger(year) || !validYear(year)) throw 'Invalid season';
    begin(year);
    try {
      const currentYear = new Date(now()).getUTCFullYear();
      if (year > currentYear) { await sleep(syncMs / 4); throw 'Empty calendar; no data saved'; }
      const cutoff = now();
      const counts = demoCounts(demoSeason(year, cutoff));
      const steps: [string, number][] = [['races', 0]];
      for (let offset = 0; offset === 0 || offset < counts.results; offset += 100) steps.push(['results', offset]);
      for (let offset = 0; offset === 0 || offset < counts.sprint; offset += 100) steps.push(['sprint', offset]);
      steps.push(['standings', 0], ['saving', 0]);
      const step = syncMs / (steps.length + 1);
      await sleep(step);
      for (const [phase, offset] of steps) { progress = { year, phase, offset }; await sleep(step); }
      // Identical re-import keeps the original source time, like repository.rs `save`.
      const latest = snapshots.filter(s => s.year === year).sort((a, b) => b.id - a.id)[0];
      const importedAt = stamp();
      const sourceAt = latest && demoSeasonKey(year, latest.cutoff) === demoSeasonKey(year, cutoff) ? latest.sourceAt : importedAt;
      addSnapshot(year, importedAt, cutoff, sourceAt);
      return null;
    } finally { end(); }
  }

  function rename(year: unknown, id: unknown, name: unknown) {
    if (!validYear(year) || !positiveId(id)) throw 'INVALID_SNAPSHOT';
    return guarded(year, () => {
      const trimmed = typeof name === 'string' ? name.trim() : '';
      if (!trimmed || [...trimmed].length > 80 || /\p{Cc}/u.test(trimmed)) throw 'INVALID_NAME';
      const normalized = casefold(trimmed);
      const snapshot = find(year, id);
      if (!snapshot) throw 'SNAPSHOT_NOT_FOUND';
      if (snapshot.name === null && trimmed === `Snapshot #${id}`) return null;
      const season = snapshots.filter(s => s.year === year);
      if (season.some(s => casefold(`Snapshot #${s.id}`) === normalized)) throw 'NAME_CONFLICT';
      if (season.some(s => s.id !== id && s.normalized === normalized)) throw 'NAME_CONFLICT';
      snapshot.name = trimmed; snapshot.normalized = normalized;
      return null;
    });
  }
  function checkDeletable(year: unknown, id: unknown): asserts year is number {
    if (!validYear(year) || !positiveId(id)) throw 'INVALID_SNAPSHOT';
    if (snapshots.find(s => s.id === id)?.year !== year) throw 'SNAPSHOT_NOT_FOUND';
    if (active.get(year) === id) throw 'ACTIVE_SNAPSHOT';
  }
  function dependents(year: number, id: number): Dependent[] {
    return [...analyses.entries()].sort(([a], [b]) => a < b ? -1 : 1).flatMap(([docId, stored]) => {
      const revisions = ((stored.document.selection as { revisions?: Revision[] })?.revisions ?? []);
      return revisions.some(r => r.partitionId === String(year) && r.revisionId === String(id)) ? [{ id: docId, revision: stored.revision, title: String(stored.document.title) }] : [];
    });
  }

  function modelList(allowV3: boolean) {
    return [...models.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .filter(([, s]) => allowV3 || s.document.documentVersion === 2)
      .map(([id, s]) => ({ id, revision: s.revision, title: s.document.title, updatedAt: s.document.updatedAt }));
  }
  function modelLoad(id: unknown, allowV3: boolean) {
    if (typeof id !== 'string' || id.length > 128) throw 'INVALID_CONTRACT';
    const stored = models.get(id);
    if (!stored) throw 'REVISION_MISSING';
    if (!allowV3 && stored.document.documentVersion !== 2) throw 'UNSUPPORTED_VERSION';
    return clone(stored.document);
  }
  function modelSave(raw: unknown, expected: unknown, allowV3: boolean) {
    let parsed: Record<string, unknown>;
    try { parsed = parseSavedModelDocument(raw, descriptor) as unknown as Record<string, unknown>; } catch (error) { throw contractError(error); }
    if (!allowV3 && parsed.documentVersion !== 2) throw 'UNSUPPORTED_VERSION';
    const expectedRevision = expected ?? null;
    if ((parsed.revision ?? null) !== expectedRevision || (expectedRevision !== null && !hex32(expectedRevision))) throw 'CONFLICT';
    return guarded(1950, () => {
      const id = String(parsed.id);
      const old = models.get(id);
      if ((old?.revision ?? null) !== expectedRevision) throw 'CONFLICT';
      if (old && !allowV3 && old.document.documentVersion !== 2) throw 'UNSUPPORTED_VERSION';
      if (!old && models.size >= 1000) throw 'LIMIT_EXCEEDED';
      const revision = nextRevision();
      const document = { ...parsed, revision };
      models.set(id, { revision, document: clone(document) });
      return clone(document);
    });
  }
  function revisionDelete(store: Map<string, Stored>, id: unknown, expected: unknown, allowV3 = true) {
    if (typeof id !== 'string' || !id || id.length > 128 || !hex32(expected)) throw 'INVALID_CONTRACT';
    return guarded(1950, () => {
      const old = store.get(id);
      if (!old) throw 'REVISION_MISSING';
      if (old.revision !== expected) throw 'CONFLICT';
      if (!allowV3 && old.document.documentVersion !== 2) throw 'UNSUPPORTED_VERSION';
      store.delete(id);
      return null;
    });
  }
  function analysisSave(raw: unknown, expected: unknown) {
    let parsed: Record<string, unknown>;
    try { parsed = parseAnalysisDocument(raw, descriptor) as unknown as Record<string, unknown>; } catch (error) { throw contractError(error); }
    const expectedRevision = expected ?? null;
    if ((parsed.revision ?? null) !== expectedRevision || (expectedRevision !== null && !hex32(expectedRevision))) throw 'CONFLICT';
    return guarded(1950, () => {
      const id = String(parsed.id);
      const old = analyses.get(id);
      if ((old?.revision ?? null) !== expectedRevision) throw 'CONFLICT';
      if (!old && analyses.size >= 1000) throw 'LIMIT_EXCEEDED';
      // The native store refuses documents pinned to snapshots that no longer exist.
      for (const r of ((parsed.selection as { revisions?: Revision[] })?.revisions ?? [])) {
        const s = find(Number(r.partitionId), Number(r.revisionId));
        if (!s || s.importedAt !== r.storedAt) throw 'REVISION_MISSING';
      }
      const revision = nextRevision();
      const document = { ...parsed, revision };
      analyses.set(id, { revision, document: clone(document) });
      return clone(document);
    });
  }

  const updateStatus = () => ({ enabled: true, phase: updatePhase, currentVersion: APP_VERSION, version: null, notes: null, downloaded: 0, total: null, error: null });

  const handlers: Record<string, (a: Args) => unknown> = {
    f1_local_seasons: () => localSeasons(),
    f1_remote_seasons: () => {
      const last = new Date(now()).getUTCFullYear();
      return Array.from({ length: last - 1950 + 1 }, (_, i) => 1950 + i);
    },
    f1_sync: a => sync(a.year),
    f1_sync_status: () => progress && { ...progress },
    f1_season_details: a => details(a.year as number),
    f1_snapshots: a => snapshotList(a.year as number),
    f1_snapshot_rename: a => rename(a.year, a.snapshotId, a.name),
    f1_snapshot_activate: a => {
      const { year, snapshotId: id } = a;
      if (!validYear(year) || !positiveId(id)) throw 'INVALID_SNAPSHOT';
      return guarded(year, () => { if (!find(year, id)) throw 'SNAPSHOT_NOT_FOUND'; active.set(year, id); return null; });
    },
    f1_snapshot_dependents: a => { checkDeletable(a.year, a.snapshotId); return dependents(a.year, a.snapshotId as number); },
    f1_snapshot_delete: a => {
      const { year, snapshotId: id } = a;
      if (!validYear(year) || !positiveId(id)) throw 'INVALID_SNAPSHOT';
      return guarded(year, () => {
        checkDeletable(year, id);
        const current = dependents(year, id);
        if (JSON.stringify(current) !== JSON.stringify(a.confirmed ?? [])) throw 'SNAPSHOT_DEPENDENTS_CHANGED';
        for (const d of current) analyses.delete(d.id);
        snapshots.splice(snapshots.findIndex(s => s.id === id), 1);
        return null;
      });
    },
    f1_restore_snapshot: async a => {
      const { year, id } = a;
      if (!validYear(year) || !positiveId(id)) throw 'Invalid season or snapshot';
      begin(year);
      try {
        progress = { year, phase: 'saving', offset: 0 };
        await sleep(Math.min(400, syncMs / 4));
        const source = find(year, id);
        if (!source) throw 'Snapshot not found for season';
        if (active.get(year) === id) return null;
        addSnapshot(year, stamp(), source.cutoff, source.sourceAt);
        return null;
      } finally { end(); }
    },
    f1_copy_snapshot_events: a => {
      const { year, id } = a;
      if (!validYear(year) || !positiveId(id)) throw 'Invalid season or snapshot';
      return guarded(year, () => {
        const source = find(year, id);
        if (!source) throw 'Query returned no rows';
        const events = pagesOf(source).races.length;
        log(`f1_copy_snapshot_events: would write ${events} event files for ${year} snapshot #${id}`);
        return events;
      });
    },
    f1_backup_database: a => { log(`f1_backup_database (${a.restore ? 'restore' : 'export'}) is a no-op in demo mode`); return true; },
    f1_analysis_snapshots: () => analysisSnapshots(),
    f1_analysis_catalog: a => catalog(a.revisions),
    f1_analysis_pinned: a => {
      if (!Array.isArray(a.revisions) || a.revisions.length === 0 || a.revisions.length > 151) throw 'INVALID_CONTRACT';
      return analysisSnapshots(a.revisions);
    },
    f1_analyses_list: () => [...analyses.entries()].sort(([x], [y]) => x < y ? -1 : 1).map(([id, s]) => ({ id, revision: s.revision, title: s.document.title, updatedAt: s.document.updatedAt })),
    f1_analysis_load: a => { const s = analyses.get(String(a.id)); if (!s) throw 'REVISION_MISSING'; return clone(s.document); },
    f1_analysis_save: a => analysisSave(a.document, a.expectedRevision),
    f1_analysis_delete: a => revisionDelete(analyses, a.id, a.expectedRevision),
    f1_models_list: () => modelList(false),
    f1_model_load: a => modelLoad(a.id, false),
    f1_model_save: a => modelSave(a.document, a.expectedRevision, false),
    f1_model_delete: a => revisionDelete(models, a.id, a.expectedRevision, false),
    f1_models_v3_list: () => modelList(true),
    f1_model_v3_load: a => modelLoad(a.id, true),
    f1_model_v3_save: a => modelSave(a.document, a.expectedRevision, true),
    f1_model_v3_delete: a => revisionDelete(models, a.id, a.expectedRevision, true),
    f1_models_restore_defaults: () => guarded(1950, restoreDefaults),
    f1_export_text: a => {
      if (!['csv', 'svg', 'png'].includes(String(a.kind)) || typeof a.content !== 'string') throw 'INVALID_EXPORT';
      // Dev aid: the last export is kept on window so it can be previewed.
      (globalThis as { __rdsLastExport?: unknown }).__rdsLastExport = { kind: a.kind, content: a.content };
      log(`f1_export_text (${a.kind}, ${a.content.length} chars)`, a.kind === 'csv' ? a.content.slice(0, 2000) : '', a.manifest ?? '');
      return true;
    },
    update_status: () => updateStatus(),
    update_check: () => { updatePhase = 'current'; return updateStatus(); },
    update_download: () => { throw 'UPDATE_NOT_AVAILABLE'; },
    update_install: a => { if (a.confirmed !== true) throw 'UPDATE_CONFIRMATION_REQUIRED'; throw 'UPDATE_NOT_AVAILABLE'; },
    reset_status: () => 'unchanged',
    reset_application: () => { if (busy) throw 'RESET_BUSY'; return null; },
    open_github: () => null,
    toggle_fullscreen: () => null,
    set_application_zoom: a => {
      const factor = a.factor;
      if (typeof factor !== 'number' || !Number.isFinite(factor) || factor < 0.7 || factor > 2) throw 'INVALID_ZOOM';
      return Math.round(factor * 100) / 100;
    },
  };

  return {
    async invoke(cmd, args = {}) {
      const handler = handlers[cmd];
      if (!handler) {
        console.warn(`[demo] unknown command: ${cmd}`, args);
        throw `Command ${cmd} not found`;
      }
      // Rejections are plain strings, exactly like the native commands.
      try { return await handler(args ?? {}); }
      catch (error) { throw typeof error === 'string' ? error : String(error instanceof Error ? error.message : error); }
    },
  };
}

/** Installs the simulated backend for the current page. Dev-only; see src/dev/README.md. */
export function installDemoIpc(mode: string, english = false): void {
  const backend = createDemoBackend(mode, { english });
  mockWindows('main');
  mockIPC(async (cmd, payload) => {
    const result = await backend.invoke(cmd, payload as Args | undefined);
    // A real reset restarts the process; a reload recreates the in-memory demo state.
    if (cmd === 'reset_application') setTimeout(() => location.reload(), 300);
    return result;
  });
  (globalThis as { isTauri?: boolean }).isTauri = true;
  console.info(`[demo] simulated backend installed (mode: ${mode === 'empty' ? 'empty' : 'default'})`);
}
