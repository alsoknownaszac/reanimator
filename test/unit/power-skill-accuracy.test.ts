/**
 * TC-POWER-01: Verify power-reanimator/skills/reanimate/SKILL.md lists exactly the supported functions
 */
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { SUPPORTED_FUNCTIONS } from '../../src/domain/supported-functions.js';

describe('TC-POWER-01: Power SKILL.md accuracy', () => {
  test('SKILL.md lists exactly the supported functions from code', () => {
    const skillMd = readFileSync('power-reanimator/skills/reanimate/SKILL.md', 'utf-8');

    // Extract the functions from the Limitations section
    // Expected pattern: "Supported functions: Common Excel functions (SUM, IF, ...)"
    const match = skillMd.match(/Supported functions: Common Excel functions \(([^)]+)\)/);
    expect(match).toBeTruthy();

    if (!match) return;

    const listedFunctions = match[1]
      .split(',')
      .map((f) => f.trim())
      .sort();

    const codeFunctions = [...SUPPORTED_FUNCTIONS].sort();

    expect(listedFunctions).toEqual(codeFunctions);
  });
});
