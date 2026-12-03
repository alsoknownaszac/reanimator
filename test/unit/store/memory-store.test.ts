/**
 * TC-STORE-01..02: the in-memory store is bounded by count and by total size, so a busy
 * day cannot fill the demo server's 512 MB. Oldest entries go first.
 */
import { describe, it, expect } from 'vitest';
import { MemoryStore } from '../../../src/adapters/store/memory-store.js';

const analysis = (id: string) => ({ id }) as never;
const result = (bytes: number) =>
  ({ zipBytes: new Uint8Array(bytes), generatedSource: '', explanation: {} }) as never;

describe('TC-STORE: bounded in-memory store', () => {
  it('TC-STORE-01: keeps at most 20 entries, dropping the oldest', () => {
    const store = new MemoryStore();
    for (let i = 0; i < 25; i++) store.set(`id${i}`, Buffer.alloc(10), analysis(`id${i}`));
    expect(store.has('id0')).toBe(false);
    expect(store.has('id4')).toBe(false);
    expect(store.has('id5')).toBe(true);
    expect(store.has('id24')).toBe(true);
  });

  it('TC-STORE-02: keeps the total size under 60 MB, dropping the oldest', () => {
    const store = new MemoryStore();
    for (let i = 0; i < 8; i++) {
      store.set(`id${i}`, Buffer.alloc(1024), analysis(`id${i}`));
      store.setResult(`id${i}`, result(10 * 1024 * 1024)); // 10 MB each
    }
    expect(store.totalBytes()).toBeLessThanOrEqual(60 * 1024 * 1024);
    expect(store.has('id0')).toBe(false);
    expect(store.has('id7')).toBe(true);
  });
});
