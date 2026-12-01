/**
 * Shared mutation helpers for testing
 */

/**
 * Mutate Invoice!C2 operator in computeAll from op_multiply to op_add
 * This changes the formula from PriceList!B2*B2 to PriceList!B2+B2
 *
 * @param source Generated TypeScript code
 * @returns Mutated source with op_multiply replaced by op_add in Invoice!C2
 */
export function mutateInvoiceC2Operator(source: string): string {
  const lines = source.split('\n');

  // Find computeAll function start
  const computeAllStart = lines.findIndex((l) => l.includes('export function computeAll('));
  if (computeAllStart === -1) {
    throw new Error('computeAll function not found in source');
  }

  // Find invoice_C2 assignment AFTER computeAll starts
  const invoiceC2LineIdx = lines.findIndex(
    (l, idx) => idx > computeAllStart && l.includes('const invoice_C2: RuntimeValue ='),
  );
  if (invoiceC2LineIdx === -1) {
    throw new Error('invoice_C2 assignment not found in computeAll');
  }

  const originalLine = lines[invoiceC2LineIdx]!;
  if (!originalLine.includes('op_multiply')) {
    throw new Error('invoice_C2 line does not contain op_multiply');
  }

  // Replace ONLY the first op_multiply on this line
  const mutatedLine = originalLine.replace('op_multiply', 'op_add');
  if (mutatedLine === originalLine) {
    throw new Error('Mutation did not change the source');
  }

  lines[invoiceC2LineIdx] = mutatedLine;
  return lines.join('\n');
}
