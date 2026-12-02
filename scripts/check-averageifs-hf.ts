#!/usr/bin/env tsx
/**
 * Check if HyperFormula supports AVERAGEIFS
 */
import { HyperFormula } from 'hyperformula';

const hf = HyperFormula.buildEmpty({ licenseKey: 'gpl-v3' });
const sheetName = hf.addSheet('Sheet1');
const sheetId = hf.getSheetId(sheetName)!;

// Set up test data
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[10]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 1 }, [[20]]);
hf.setCellContents({ sheet: sheetId, col: 0, row: 2 }, [[30]]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [['A']]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 1 }, [['B']]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 2 }, [['A']]);

// Try AVERAGEIFS
hf.setCellContents({ sheet: sheetId, col: 2, row: 0 }, [['=AVERAGEIFS(A1:A3,B1:B3,"A")']]);
const result = hf.getCellValue({ sheet: sheetId, col: 2, row: 0 });

console.log('HyperFormula AVERAGEIFS test:');
console.log('  Formula: =AVERAGEIFS(A1:A3,B1:B3,"A")');
console.log('  Expected (Excel): 20 = (10+30)/2');
console.log('  HyperFormula result:', result);
console.log('  HyperFormula version:', HyperFormula.version);

if (typeof result === 'object' && 'value' in result && result.value === '#NAME?') {
  console.log('\n✗ HyperFormula does NOT support AVERAGEIFS (returns #NAME?)');
} else if (result === 20) {
  console.log('\n✓ HyperFormula supports AVERAGEIFS correctly');
} else {
  console.log(`\n? HyperFormula returned unexpected result: ${result}`);
}
