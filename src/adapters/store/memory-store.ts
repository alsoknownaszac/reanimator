/**
 * In-memory TTL cache for analyses (ADR-0001)
 * Max 20 entries and 60 MB in total (the demo server has 512 MB), 24h TTL, LRU eviction
 */
import type { Analysis, ReanimationResult } from './types.js';

interface CacheEntry {
  fileBytes: Buffer;
  analysis: Analysis;
  result?: ReanimationResult;
  timestamp: number;
}

export class MemoryStore {
  private cache = new Map<string, CacheEntry>();
  private readonly maxEntries = 20;
  private readonly maxBytes = 60 * 1024 * 1024;
  private readonly ttlMs = 24 * 60 * 60 * 1000; // 24 hours

  /**
   * Store analysis and file bytes
   */
  set(id: string, fileBytes: Buffer, analysis: Analysis): void {
    this.evictExpired();
    this.evictIfFull();

    this.cache.set(id, {
      fileBytes,
      analysis,
      timestamp: Date.now(),
    });
    this.evictOverBudget(id);
  }

  /**
   * Get entry by id
   */
  get(id: string): CacheEntry | null {
    this.evictExpired();

    const entry = this.cache.get(id);
    if (!entry) return null;

    // Touch to move to end (LRU)
    this.cache.delete(id);
    this.cache.set(id, entry);

    return entry;
  }

  /**
   * Store reanimation result for an existing analysis
   */
  setResult(id: string, result: ReanimationResult): void {
    const entry = this.cache.get(id);
    if (!entry) {
      throw new Error(`Analysis ${id} not found`);
    }

    entry.result = result;
    this.cache.set(id, entry);
    this.evictOverBudget(id);
  }

  /** Approximate memory held: file bytes, zip and generated source */
  totalBytes(): number {
    let total = 0;
    for (const entry of this.cache.values()) total += entryBytes(entry);
    return total;
  }

  /** Drop the oldest entries (never `keep`) until the total is within budget */
  private evictOverBudget(keep?: string): void {
    for (const key of [...this.cache.keys()]) {
      if (this.totalBytes() <= this.maxBytes) return;
      if (key !== keep) this.cache.delete(key);
    }
  }

  /**
   * Check if entry exists
   */
  has(id: string): boolean {
    this.evictExpired();
    return this.cache.has(id);
  }

  /**
   * Evict expired entries
   */
  private evictExpired(): void {
    const now = Date.now();
    for (const [id, entry] of this.cache.entries()) {
      if (now - entry.timestamp > this.ttlMs) {
        this.cache.delete(id);
      }
    }
  }

  /**
   * Evict oldest entries if at max capacity
   */
  private evictIfFull(): void {
    while (this.cache.size >= this.maxEntries) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) {
        this.cache.delete(firstKey);
      }
    }
  }
}

function entryBytes(entry: CacheEntry): number {
  return (
    entry.fileBytes.byteLength +
    (entry.result?.zipBytes?.byteLength ?? 0) +
    (entry.result?.generatedSource?.length ?? 0) * 2
  );
}

// Singleton instance
export const store = new MemoryStore();
