/**
 * health.json builder
 */
import type { Finding } from '../detect/types.js';

export function buildHealthJson(findings: Finding[]): string {
  return JSON.stringify({ findings }, null, 2);
}
