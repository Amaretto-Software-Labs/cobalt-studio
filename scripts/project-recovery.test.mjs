// SPDX-License-Identifier: MIT
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { storeProjectDraft, recoverProjectDraft } from '../studio/project-recovery.js';

function storage() {
  const data = new Map();
  return { get length() { return data.size; }, key: index => [...data.keys()][index],
    getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
}
afterEach(() => { delete globalThis.localStorage; delete globalThis.sessionStorage; });

test('a changed take keeps the old draft downloadable without applying its cuts', () => {
  globalThis.localStorage = storage(); globalThis.sessionStorage = storage();
  const cut = { id: 'main', title: 'Unsaved' };
  storeProjectDraft('project', 'old', { main: { cut, baseCut: { id: 'main', title: 'Base' } } }, 'draft', 'base', null);
  const restored = recoverProjectDraft('project', { capture: { id: 'new' }, cuts: { main: { id: 'main', title: 'New' } } }, 'new script');
  assert.equal(restored.conflict, true);
  assert.deepEqual(restored.drafts, {});
  assert.equal(restored.foreignDraft.drafts.main.cut.title, 'Unsaved');
  assert.equal(localStorage.length, 1);
});

test('a deleted presentation preserves its draft for download', () => {
  globalThis.localStorage = storage(); globalThis.sessionStorage = storage();
  storeProjectDraft('project', 'take', { deleted: { cut: { id: 'deleted' }, baseCut: { id: 'deleted' } } }, 'base', 'base', null);
  const restored = recoverProjectDraft('project', { capture: { id: 'take' }, cuts: {} }, 'base');
  assert.equal(restored.conflict, true);
  assert.equal(restored.foreignDraft.drafts.deleted.cut.id, 'deleted');
  assert.equal(localStorage.length, 1);
});
