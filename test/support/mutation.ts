/**
 * Shared mutation helpers for testing
 */

/**
 * Mutate the first intermediate formula cell's operator in computeAll from op_multiply to op_add
 * For GOLD-01, this is Invoice!C2 which calculates Widget * Quantity.
 * With label-based naming, this cell might be named 'invoice_C2' or similar based on adjacent labels.
 *
 * @param source Generated TypeScript code
 * @returns Mutated source with op_multiply replaced by op_add in the first formula cell
 */
export function mutateInvoiceC2Operator(source: string): string {
  const lines = source.split('\n');

  // Find computeAll function start
  const computeAllStart = lines.findIndex((l) => l.includes('export function computeAll('));
  if (computeAllStart === -1) {
    throw new Error('computeAll function not found in source');
  }

  // Find the first assignment with op_multiply AFTER computeAll starts (not output cells)
  // This should be the first intermediate formula cell that uses multiplication
  const multiplyLineIdx = lines.findIndex(
    (l, idx) =>
      idx > computeAllStart &&
      l.includes('const ') &&
      l.includes(': RuntimeValue =') &&
      l.includes('op_multiply'),
  );

  if (multiplyLineIdx === -1) {
    throw new Error('No assignment with op_multiply found in computeAll');
  }

  const originalLine = lines[multiplyLineIdx]!;

  // Replace ONLY the first op_multiply on this line
  const mutatedLine = originalLine.replace('op_multiply', 'op_add');
  if (mutatedLine === originalLine) {
    throw new Error('Mutation did not change the source');
  }

  lines[multiplyLineIdx] = mutatedLine;
  return lines.join('\n');
}
