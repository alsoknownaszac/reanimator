import XLSX from 'xlsx';

const wb = XLSX.readFile('demo/GOLD-06-modern.xlsx');
const ws = wb.Sheets[wb.SheetNames[0]!];

console.log('Checking GOLD-06-modern.xlsx for _xlfn formulas:\n');

let found = false;
for (const addr in ws) {
  if (addr[0] === '!') continue;
  const cell = ws[addr];
  if (cell.f) {
    console.log(`${addr}: ${cell.f}`);
    if (cell.f.includes('_xlfn') || cell.f.includes('_xlws')) {
      console.log('  ^^^ Contains _xlfn prefix!');
      found = true;
    }
  }
}

if (!found) {
  console.log('\nNo _xlfn prefixes found.');
} else {
  console.log('\n✓ GOLD-06 contains _xlfn formulas');
}
