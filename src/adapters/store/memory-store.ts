/**
 * In-memory TTL cache for analyses (ADR-0001)
 * Max 200 entries, 24h TTL, LRU eviction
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
  private readonly maxEntries = 200;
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

// Singleton instance
export const store = new MemoryStore();
