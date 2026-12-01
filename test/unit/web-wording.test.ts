/**
 * TC-WEB-02: Web UI wording test
 * Scans all files in web/ and fails on any banned phrase
 */
import { describe, test, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const BANNED_PHRASES = [
  '100% identical',
  'proves your spreadsheet is correct',
  'found a bug',
  'found bugs',
];

describe('TC-WEB-02: Web UI wording test', () => {
  test('no banned phrases in web/', () => {
    const webDir = join(process.cwd(), 'web');
    const files = readdirSync(webDir).filter(
      (f) => f.endsWith('.html') || f.endsWith('.js') || f.endsWith('.ts'),
    );

    const violations: Array<{ file: string; phrase: string; line: number }> = [];

    for (const file of files) {
      const content = readFileSync(join(webDir, file), 'utf-8');
      const lines = content.split('\n');

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].toLowerCase();
        for (const banned of BANNED_PHRASES) {
          if (line.includes(banned.toLowerCase())) {
            violations.push({
              file,
              phrase: banned,
              line: i + 1,
            });
          }
        }
      }
    }

    if (violations.length > 0) {
      const report = violations.map((v) => `  ${v.file}:${v.line} - "${v.phrase}"`).join('\n');
      throw new Error(`Banned phrases found in web/:\n${report}`);
    }

    expect(violations).toHaveLength(0);
  });
});
