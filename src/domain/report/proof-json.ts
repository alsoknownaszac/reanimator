/**
 * proof.json builder
 */
import type { ProofResult } from '../prove/types.js';

export function buildProofJson(proof: ProofResult): string {
  // Convert to plain object and sort keys
  const sorted = sortKeys(proof);
  return JSON.stringify(sorted, null, 2);
}

function sortKeys(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sortKeys);

  const sorted: any = {};
  const keys = Object.keys(obj).sort();
  for (const key of keys) {
    sorted[key] = sortKeys(obj[key]);
  }
  return sorted;
}
