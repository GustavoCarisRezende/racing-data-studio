import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer, normalizePath } from 'vite';

let server, createDemoBackend, createProvider, createStore, contracts, core;
const loadSandboxPackage = (name) => {
  const url = new URL(`../../packages/sandbox-${name}/dist/index.js`, import.meta.url);
  return server.ssrLoadModule(`/@fs/${normalizePath(fileURLToPath(url))}`);
};
before(async () => {
  server = await createServer({ server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  ({ createDemoBackend } = await server.ssrLoadModule('/src/dev/demo-ipc.ts'));
  ({ createF1AnalysisProvider: createProvider } = await server.ssrLoadModule('/src/categories/f1/analysis-provider.ts'));
  ({ createF1AnalysisStore: createStore } = await server.ssrLoadModule('/src/categories/f1/analysis-store.ts'));
  contracts = await loadSandboxPackage('contracts');
  core = await loadSandboxPackage('core');
});
after(async () => { await server?.close(); });

const quiet = { log: () => {} };
const providerFor = (backend) => createProvider(
  revisions => backend.invoke('f1_analysis_pinned', { revisions }),
  Date.now,
  revisions => backend.invoke('f1_analysis_catalog', revisions ? { revisions } : undefined),
);

test('demo data feeds the real F1 analysis provider (default view and cumulative profile)', async () => {
  const backend = createDemoBackend('', quiet);
  const provider = providerFor(backend);
  assert.equal((await provider.listDatasets()).length, 1);
  const d = await provider.describeDataset({ datasetId: 'f1.session_results', locale: 'pt-BR' });
  const selection = await provider.resolveSelection({ protocolVersion: 1, datasetId: 'f1.session_results', policy: 'latest', partitionIds: [] });
  assert.deepEqual(selection.revisions.map(r => r.partitionId), ['2024', '2025']);

  const query = core.buildQuery(d, selection, d.presentation.defaultVisualization, d.presentation.defaultFilters, 'demo-default');
  const result = await provider.query(query);
  contracts.assertResult(result, query, d);
  assert.ok(result.rows.length > 100, `default query returned ${result.rows.length} rows`);
  assert.equal(result.complete, true);

  const view = core.withCalculationProfile(d, d.presentation.defaultVisualization, 'driver-all-sessions-v1');
  const cumulative = core.buildQuery(d, selection, view, d.presentation.defaultFilters, 'demo-cumulative');
  const running = await provider.query(cumulative);
  contracts.assertResult(running, cumulative, d);
  assert.ok(running.rows.length > 100);
  assert.equal(running.complete, true);
  // Plausible title fight: the top three cumulative totals at the final race are within reach of each other.
  const last = running.rows.filter(r => r.values.season === '2025' && r.values.round === 24 && r.values.session === 'results');
  assert.equal(last.length, 20);
  const totals = last.map(r => Number(r.values.points)).sort((a, b) => b - a);
  assert.ok(totals[0] > 250 && totals[0] - totals[2] < 150, `top totals ${totals.slice(0, 3)}`);

  // Pinned selection round-trips the exact revisions; a stale one is refused like the native store.
  assert.ok((await backend.invoke('f1_analysis_pinned', { revisions: selection.revisions })).every(s => s.integrity.validatedEndpoints.length === 3));
  await assert.rejects(backend.invoke('f1_analysis_pinned', { revisions: [{ ...selection.revisions[0], storedAt: '2000-01-01T00:00:00.000Z' }] }), e => e === 'REVISION_MISSING');
});

test('season details mirror the Explore shape, with a mid-season driver swap in 2025', async () => {
  const backend = createDemoBackend('', quiet);
  const details = await backend.invoke('f1_season_details', { year: 2025 });
  assert.equal(details.calendar.length, 24);
  assert.equal(details.calendar.filter(r => r.Sprint).length, 6);
  const race = details.results.filter(r => r.type === 'results' && r.round === '1');
  assert.equal(race.length, 20);
  for (const key of ['position', 'positionText', 'points', 'grid', 'laps', 'status']) assert.equal(typeof race[0].result[key], 'string');
  assert.deepEqual(race.map(r => Number(r.result.grid)).sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.ok(details.results.some(r => r.result.status !== 'Finished' && r.result.positionText === 'R' && r.result.points === '0'));
  const team = (round) => details.results.find(r => r.round === round && r.type === 'results' && r.result.Driver.driverId === 'paula_mendes').result.Constructor.constructorId;
  assert.equal(details.standings.drivers.round, '24');
  assert.equal(details.standings.drivers.entries.length, 20);
  assert.equal(details.standings.constructors.entries.length, 10);
  assert.equal(team('1'), 'rb');
  assert.equal(team('20'), 'sauber');
  await assert.rejects(backend.invoke('f1_season_details', { year: 1999 }), e => typeof e === 'string');
});

test('demo store works with the real analysis store and its validation', async () => {
  const backend = createDemoBackend('', quiet);
  const store = createStore((cmd, args) => backend.invoke(cmd, args));
  const native = () => backend.invoke('f1_models_v3_list');
  assert.deepEqual((await native()).map(m => m.id).sort(), ['f1-default-cumulative', 'f1-default-driver-team', 'f1-default-teams']);
  assert.deepEqual(await store.modelsV3.list(), [], 'untouched seeded records are not listed: presets replaced them');
  assert.equal((await store.models.list()).length, 2);
  const loaded = await store.modelsV3.load('f1-default-cumulative');
  const copy = { ...structuredClone(loaded), id: 'demo-copy', revision: null, title: 'Copy' };
  const saved = await store.modelsV3.save(copy, null);
  assert.match(saved.revision, /^[0-9a-f]{32}$/);
  assert.deepEqual((await store.modelsV3.list()).map(m => m.id), ['demo-copy']);
  const resaved = await store.modelsV3.save({ ...saved, title: 'Copy 2' }, saved.revision);
  assert.notEqual(resaved.revision, saved.revision);
  await assert.rejects(store.modelsV3.save({ ...saved, title: 'Stale' }, saved.revision), e => e.code === 'CONFLICT');
  await store.modelsV3.delete({ id: 'demo-copy', expectedRevision: resaved.revision });
  assert.equal((await store.modelsV3.list()).length, 0);

  const teams = (await native()).find(m => m.id === 'f1-default-teams');
  await store.modelsV3.delete({ id: 'f1-default-teams', expectedRevision: teams.revision });
  assert.equal(await backend.invoke('f1_models_restore_defaults'), 1);
  assert.equal((await native()).length, 3);
});

test('sync imports a new season with phases in native order and rejects a concurrent sync', async () => {
  const backend = createDemoBackend('empty', { ...quiet, syncMs: 60 });
  assert.deepEqual(await backend.invoke('f1_local_seasons'), []);
  const remote = await backend.invoke('f1_remote_seasons');
  assert.equal(remote[0], 1950); assert.equal(remote.at(-1), new Date().getFullYear());
  const running = backend.invoke('f1_sync', { year: 2023 });
  await assert.rejects(backend.invoke('f1_sync', { year: 2024 }), e => e === 'Another synchronization is already running');
  const phases = [];
  for (;;) {
    const status = await backend.invoke('f1_sync_status');
    if (status === null) break;
    assert.equal(status.year, 2023);
    if (phases.at(-1) !== status.phase) phases.push(status.phase);
    await new Promise(r => setTimeout(r, 2));
  }
  await running;
  const order = ['starting', 'races', 'results', 'sprint', 'standings', 'saving'];
  assert.deepEqual(phases, order.filter(p => phases.includes(p)));
  assert.ok(phases.includes('results'));
  const seasons = await backend.invoke('f1_local_seasons');
  assert.equal(seasons[0].year, 2023); assert.ok(seasons[0].importedAt);
  assert.equal((await backend.invoke('f1_snapshots', { year: 2023 }))[0].isActive, true);
  assert.equal((await providerFor(backend).listDatasets()).length, 1);
});

test('snapshot rename, activate, restore and delete follow native rules', async () => {
  const backend = createDemoBackend('', { ...quiet, syncMs: 20 });
  let list = await backend.invoke('f1_snapshots', { year: 2025 });
  assert.equal(list.length, 2);
  const [newest, older] = list;
  assert.ok(newest.isActive && !older.isActive && newest.deleteReason === 'ACTIVE_SNAPSHOT');

  await backend.invoke('f1_snapshot_rename', { year: 2025, snapshotId: newest.id, name: '  Final da temporada  ' });
  await assert.rejects(backend.invoke('f1_snapshot_rename', { year: 2025, snapshotId: older.id, name: 'FINAL DA TEMPORADA' }), e => e === 'NAME_CONFLICT');
  await assert.rejects(backend.invoke('f1_snapshot_rename', { year: 2025, snapshotId: older.id, name: ' ' }), e => e === 'INVALID_NAME');
  await assert.rejects(backend.invoke('f1_snapshot_rename', { year: 2025, snapshotId: older.id, name: 'x'.repeat(81) }), e => e === 'INVALID_NAME');
  assert.equal((await backend.invoke('f1_snapshots', { year: 2025 }))[0].displayName, 'Final da temporada');

  const full = (await backend.invoke('f1_season_details', { year: 2025 })).results.length;
  await backend.invoke('f1_snapshot_activate', { year: 2025, snapshotId: older.id });
  const partial = (await backend.invoke('f1_season_details', { year: 2025 })).results.length;
  assert.ok(partial > 0 && partial < full, `mid-season snapshot has fewer results (${partial} < ${full})`);
  await assert.rejects(backend.invoke('f1_snapshot_delete', { year: 2025, snapshotId: older.id, confirmed: [] }), e => e === 'ACTIVE_SNAPSHOT');

  await backend.invoke('f1_restore_snapshot', { year: 2025, id: newest.id });
  list = await backend.invoke('f1_snapshots', { year: 2025 });
  assert.equal(list.length, 3);
  assert.equal(list[0].isActive, true);
  assert.equal(list[0].dataAt, newest.dataAt);

  assert.deepEqual(await backend.invoke('f1_snapshot_dependents', { year: 2025, snapshotId: older.id }), []);
  await backend.invoke('f1_snapshot_delete', { year: 2025, snapshotId: older.id, confirmed: [] });
  assert.equal((await backend.invoke('f1_snapshots', { year: 2025 })).length, 2);
  assert.equal(await backend.invoke('f1_copy_snapshot_events', { year: 2025, id: newest.id }), 24);
  assert.equal(await backend.invoke('f1_backup_database', { restore: false }), true);
  await assert.rejects(backend.invoke('no_such_command'), e => typeof e === 'string');
});
