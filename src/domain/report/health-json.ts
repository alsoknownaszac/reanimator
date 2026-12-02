/**
 * health.json builder
 */
import type { Finding } from '../detect/types.js';
import type { ProofResult } from '../prove/types.js';

interface HealthJsonOptions {
  findings: Finding[];
  proof: ProofResult;
  unsupportedCount: number;
}

/**
 * Build a plain-English summary following product.md wording rules
 */
export function buildSummary(opts: HealthJsonOptions): string {
  const { proof, findings, unsupportedCount } = opts;
  const { reproduced, scenario } = proof;

  const parts: string[] = [];

  // Formula conversion count
  const supported = reproduced.of - unsupportedCount;
  parts.push(`Converted ${supported} formula${supported !== 1 ? 's' : ''}.`);

  // Cached-value match
  if (reproduced.cells === reproduced.of) {
    parts.push(
      `All ${reproduced.cells} result${reproduced.cells !== 1 ? 's' : ''} match the values Excel saved.`,
    );
  } else {
    parts.push(`${reproduced.cells} of ${reproduced.of} results match the values Excel saved.`);
  }

  // Scenario testing
  if (scenario) {
    const {
      scenarios,
      scenariosRequested,
      stoppedEarly,
      cellsChecked,
      cellsAgreed,
      oracleUnavailable,
    } = scenario;
    const indepChecked = cellsChecked - oracleUnavailable;

    if (stoppedEarly === 'time_budget') {
      parts.push(
        `We ran ${scenarios} random what-if scenarios (of ${scenariosRequested} requested) in the time available against an independent spreadsheet engine${indepChecked > 0 ? `: ${cellsAgreed === indepChecked ? 'all agreed' : `${cellsAgreed} of ${indepChecked} agreed`}` : ''}.`,
      );
    } else if (indepChecked > 0) {
      if (cellsAgreed === indepChecked) {
        parts.push(
          `We ran ${scenarios} random what-if scenarios against an independent spreadsheet engine: all agreed.`,
        );
      } else {
        parts.push(
          `We ran ${scenarios} random what-if scenarios against an independent spreadsheet engine: ${cellsAgreed} of ${indepChecked} cell checks agreed.`,
        );
      }
    }

    // Not independently checked
    if (oracleUnavailable > 0) {
      parts.push(
        `${oracleUnavailable} cell check${oracleUnavailable !== 1 ? 's were' : ' was'} not independently verified (functions the oracle doesn't support).`,
      );
    }
  }

  // Findings
  if (findings.length > 0) {
    parts.push(`${findings.length} likely error${findings.length !== 1 ? 's' : ''} flagged.`);
  }

  // Partial support
  if (unsupportedCount > 0) {
    parts.push(
      `${unsupportedCount} cell${unsupportedCount !== 1 ? 's use' : ' uses'} functions we don't support yet.`,
    );
  }

  return parts.join(' ');
}

export function buildHealthJson(
  findings: Finding[],
  proof?: ProofResult,
  unsupportedCount?: number,
): string {
  const result: { summary?: string; findings: Finding[] } = { findings };

  if (proof) {
    result.summary = buildSummary({
      findings,
      proof,
      unsupportedCount: unsupportedCount ?? 0,
    });
  }

  return JSON.stringify(result, null, 2);
}
