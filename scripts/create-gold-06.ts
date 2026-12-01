import XLSX from 'xlsx';

// Create a workbook with _xlfn.XLOOKUP
const wb = XLSX.utils.book_new();
const ws: any = {};

// Setup data
ws['A1'] = { t: 's', v: 'Product' };
ws['B1'] = { t: 's', v: 'Price' };
ws['A2'] = { t: 's', v: 'Apple' };
ws['B2'] = { t: 'n', v: 1.5 };
ws['A3'] = { t: 's', v: 'Banana' };
ws['B3'] = { t: 'n', v: 0.75 };
ws['A4'] = { t: 's', v: 'Cherry' };
ws['B4'] = { t: 'n', v: 2.0 };

// Lookup value
ws['D1'] = { t: 's', v: 'Lookup' };
ws['D2'] = { t: 's', v: 'Banana' };

// XLOOKUP formula with _xlfn prefix (as Excel 2016 would store it)
ws['E2'] = {
  t: 'n',
  f: '_xlfn.XLOOKUP(D2,A2:A4,B2:B4)',
  v: 0.75, // cached value
};

ws['!ref'] = 'A1:E2';

XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

// Write file
XLSX.writeFile(wb, 'demo/GOLD-06-xlfn.xlsx');
console.log('✓ Created demo/GOLD-06-xlfn.xlsx');
