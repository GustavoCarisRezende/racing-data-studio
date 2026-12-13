import { createRequire } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canInstallUpdate, isUpdateStatus, readAutoDownload, updateBusy, updateProgress } from '../src/updates.ts';

const ready = { enabled: true, phase: 'ready', currentVersion: '0.0.1-beta.1', version: '0.0.1-beta.2', total: 100, downloaded: 100 };

test('updates require a verified download and no dirty edits or competing operation', () => {
  assert.equal(canInstallUpdate(ready, false, false), true);
  for (const state of [null, { ...ready, enabled: false }, { ...ready, phase: 'available' }, { ...ready, phase: 'downloading' }, { ...ready, phase: 'error' }]) {
    assert.equal(canInstallUpdate(state, false, false), false);
  }
  assert.equal(canInstallUpdate(ready, true, false), false);
  assert.equal(canInstallUpdate(ready, false, true), false);
});

test('progress supports unknown sizes and clamps percentages', () => {
  assert.equal(updateProgress({ total: null, downloaded: 20 }), null);
  assert.equal(updateProgress({ total: 0, downloaded: 20 }), null);
  assert.equal(updateProgress({ total: 100, downloaded: 200 }), 100);
  assert.equal(updateProgress({ total: 100, downloaded: 25 }), 25);
  assert.equal(updateBusy({ phase: 'downloading' }), true);
  assert.equal(updateBusy(ready), false);
});

test('automatic download defaults off and tolerates inaccessible local storage', () => {
  assert.equal(readAutoDownload(null), false);
  assert.equal(readAutoDownload({ getItem: () => { throw Error('blocked'); } }), false);
  assert.equal(readAutoDownload({ getItem: () => 'true' }), true);
  assert.equal(readAutoDownload({ getItem: () => 'false' }), false);
});

test('updates go through the guarded commands only, with no network access from the interface', () => {
  const { CORE_COMMANDS, HOST_COMMANDS, CONTENT_SECURITY_POLICY } = createRequire(import.meta.url)('../dist-electron/rules.cjs');
  for (const command of ['status', 'check', 'download']) assert.ok(CORE_COMMANDS.has(`update_${command}`));
  assert.ok(HOST_COMMANDS.has('update_install'));
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
  assert.ok(!Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }).includes('electron-updater'));
  assert.equal(CONTENT_SECURITY_POLICY.includes('github'), false);
});

test('malformed native update state never reaches rendering', () => {
  for (const value of [undefined, null, {}, { ...ready, downloaded: NaN }, { ...ready, phase: '<script>' }]) {
    assert.equal(isUpdateStatus(value), false);
  }
  assert.equal(isUpdateStatus({ ...ready, notes: null, error: null }), true);
});
