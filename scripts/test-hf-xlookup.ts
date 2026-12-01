import { HyperFormula } from 'hyperformula';

const hf = HyperFormula.buildEmpty({ licenseKey: 'gpl-v3' });

const sheetName = hf.addSheet('Sheet1');
const sheetId = hf.getSheetId(sheetName)!;

// Set up data
hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [['A'], ['B'], ['C']]);
hf.setCellContents({ sheet: sheetId, col: 1, row: 0 }, [[10], [20], [30]]);

// Try XLOOKUP
hf.setCellContents({ sheet: sheetId, col: 3, row: 0 }, [['=XLOOKUP("B", A1:A3, B1:B3)']]);

const result = hf.getCellValue({ sheet: sheetId, col: 3, row: 0 });
console.log('=XLOOKUP("B", A1:A3, B1:B3) → ', result, `(type: ${typeof result})`);
