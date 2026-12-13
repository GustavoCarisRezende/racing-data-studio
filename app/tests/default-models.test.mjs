import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { defaultModelIds, withoutUntouchedDefaults } from '../src/categories/f1/default-models.ts';

test('F1 presentation IDs exactly match reserved native restoration IDs', async () => {
  const source = await readFile(new URL('../native/core/src/f1/saved_models.rs', import.meta.url), 'utf8');
  const ids = [...new Set(source.match(/"f1-default-[a-z-]+"/g).map(s => s.slice(1, -1)))].sort();
  assert.deepEqual([...defaultModelIds].sort(), ids);
});

test('seeded records are hidden only while untouched; edited or unreadable ones stay listed', async () => {
  const items = ['f1-default-teams', 'f1-default-driver-team', 'f1-default-cumulative', 'mine'].map(id => ({ id, revision: '1', title: id, updatedAt: '2026-01-01T00:00:00Z' }));
  const loaded = [];
  const result = await withoutUntouchedDefaults(items, async id => {
    loaded.push(id);
    if (id === 'f1-default-cumulative') throw 'INVALID_CONTRACT';
    return { createdAt: '2026-01-01T00:00:00Z', updatedAt: id === 'f1-default-driver-team' ? '2026-02-01T00:00:00Z' : '2026-01-01T00:00:00Z' };
  });
  assert.deepEqual(result.map(item => item.id), ['f1-default-driver-team', 'f1-default-cumulative', 'mine']);
  assert.ok(!loaded.includes('mine'), 'user analyses are never loaded just to list them');
});
