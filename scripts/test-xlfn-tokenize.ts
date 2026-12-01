import { tokenize } from '../src/domain/formula/tokenizer.js';

const formulas = [
  '=_xlfn.XLOOKUP(A2,B2:B10,C2:C10)',
  '=_xlfn._xlws.SORT(A1:A5)',
  '=_XLFN.xlookup(A1,B:B,C:C)',
];

for (const formula of formulas) {
  console.log(`\nFormula: ${formula}`);
  try {
    const tokens = tokenize(formula);
    for (const tok of tokens) {
      if (tok.type !== 'EOF') {
        console.log(`  ${tok.type}: "${tok.value}"`);
      }
    }
  } catch (e) {
    console.log(`  ERROR: ${e instanceof Error ? e.message : String(e)}`);
  }
}
