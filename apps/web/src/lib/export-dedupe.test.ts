import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  claimLocalDocExport,
  clearExportDedupe,
  defaultExportDedupeTtlMs,
  exportDedupeKey,
  type StorageLike,
} from './export-dedupe';

function memoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => { store.set(key, value); },
    removeItem: (key) => { store.delete(key); },
  };
}

test('claimLocalDocExport refuses unconsented or empty exports without touching storage', () => {
  const storage = memoryStorage();
  assert.equal(claimLocalDocExport('# Private doc', 1_000, false, { storage }), null);
  assert.equal(storage.store.size, 0);
  assert.equal(claimLocalDocExport('   \n\t  ', 1_000, true, { storage }), null);
  assert.equal(storage.store.size, 0);
});

test('claimLocalDocExport deduplicates reopened identical content and distinguishes a second document', () => {
  const storage = memoryStorage();
  const first = claimLocalDocExport('Line 1\r\nLine 2  ', 10_000, true, { storage });
  assert.ok(first);
  assert.match(first.receipt, /^[0-9a-f]{32}$/);
  const persisted = storage.getItem(exportDedupeKey);
  assert.ok(persisted);
  assert.equal(persisted.includes('Line 1'), false);
  assert.equal(claimLocalDocExport('  Line 1\nLine 2\n', 20_000, true, { storage }), null);
  const second = claimLocalDocExport('Different document content', 30_000, true, { storage });
  assert.ok(second);
  assert.notEqual(second.receipt, first.receipt);
  assert.equal(claimLocalDocExport('Different document content', 40_000, true, { storage }), null);
});

test('claimLocalDocExport expires entries after 7 days, bounds capacity, and clears on revocation', () => {
  const storage = memoryStorage();
  const t0 = 1_700_000_000_000;
  const first = claimLocalDocExport('Doc A', t0, true, { storage, maxDocs: 2 });
  assert.ok(first);
  assert.ok(claimLocalDocExport('Doc B', t0 + 1_000, true, { storage, maxDocs: 2 }));
  assert.ok(claimLocalDocExport('Doc C', t0 + 2_000, true, { storage, maxDocs: 2 }));
  const afterEvict = JSON.parse(storage.getItem(exportDedupeKey) ?? '{}') as { docs?: Record<string, number> };
  assert.equal(Object.keys(afterEvict.docs ?? {}).length, 2);
  const expired = claimLocalDocExport('Doc B', t0 + defaultExportDedupeTtlMs + 5_000, true, { storage });
  assert.ok(expired);
  clearExportDedupe(storage);
  assert.equal(storage.getItem(exportDedupeKey), null);
  const afterClear = claimLocalDocExport('Doc B', t0 + defaultExportDedupeTtlMs + 10_000, true, { storage });
  assert.ok(afterClear);
  assert.notEqual(afterClear.receipt, expired.receipt);
});

test('claimLocalDocExport fails closed when storage throws', () => {
  const broken: StorageLike = {
    getItem: () => null,
    setItem: () => { throw new Error('quota'); },
    removeItem: () => { throw new Error('blocked'); },
  };
  assert.equal(claimLocalDocExport('Doc X', 1_000, true, { storage: broken }), null);
  assert.doesNotThrow(() => clearExportDedupe(broken));
});

test('claimLocalDocExport ignores converter source filename front-matter when reopening the same document', () => {
  const storage = memoryStorage();
  const doc1 = '---\nsource: alpha-doc.txt\nformat: text\n---\n\nAlpha local content';
  const doc2 = '---\nsource: alpha-reopen.txt\nformat: text\n---\n\nAlpha local content';
  const doc3 = '---\nsource: alpha-reopen.txt\nformat: text\n---\n\nBeta local content';
  const first = claimLocalDocExport(doc1, 10_000, true, { storage });
  assert.ok(first);
  assert.equal(claimLocalDocExport(doc2, 20_000, true, { storage }), null);
  const second = claimLocalDocExport(doc3, 30_000, true, { storage });
  assert.ok(second);
  assert.notEqual(second.receipt, first.receipt);
});
