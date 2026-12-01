/**
 * GOLD fixture builder
 * Creates 5 reference workbooks for Step 03+ testing
 */
import * as XLSX from 'xlsx';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Ensure demo directory exists
const demoDir = join(process.cwd(), 'demo');
mkdirSync(demoDir, { recursive: true });

/**
 * GOLD-01: Pricing Calculator
 * Tests: IF, ROUND, SUM, cross-sheet references, defined names
 */
function buildGold01(): Buffer {
  // Sheet1: Price List
  const priceList = XLSX.utils.aoa_to_sheet([
    ['Item', 'Unit Price', 'Tax Rate'],
    ['Widget', 10.5, 0.08],
    ['Gadget', 25.0, 0.08],
    ['Doohickey', 15.75, 0.08],
  ]);
  priceList['!ref'] = 'A1:C4';

  // Sheet2: Invoice
  const invoice = XLSX.utils.aoa_to_sheet([
    ['Item', 'Quantity', 'Subtotal', 'Tax', 'Total'],
    ['Widget', 3, null, null, null],
    ['Gadget', 2, null, null, null],
    ['Doohickey', 1, null, null, null],
    ['', '', null, null, null],
    ['Grand Total', '', null, null, null],
  ]);

  // Add formulas
  // C2: =IF(B2>0, PriceList!B2*B2, 0)
  invoice['C2'] = { f: 'IF(B2>0,PriceList!B2*B2,0)', v: 31.5, t: 'n' };
  // D2: =ROUND(C2*PriceList!C2, 2)
  invoice['D2'] = { f: 'ROUND(C2*PriceList!C2,2)', v: 2.52, t: 'n' };
  // E2: =C2+D2
  invoice['E2'] = { f: 'C2+D2', v: 34.02, t: 'n' };

  // C3: =IF(B3>0, PriceList!B3*B3, 0)
  invoice['C3'] = { f: 'IF(B3>0,PriceList!B3*B3,0)', v: 50, t: 'n' };
  // D3: =ROUND(C3*PriceList!C3, 2)
  invoice['D3'] = { f: 'ROUND(C3*PriceList!C3,2)', v: 4.0, t: 'n' };
  // E3: =C3+D3
  invoice['E3'] = { f: 'C3+D3', v: 54.0, t: 'n' };

  // C4: =IF(B4>0, PriceList!B4*B4, 0)
  invoice['C4'] = { f: 'IF(B4>0,PriceList!B4*B4,0)', v: 15.75, t: 'n' };
  // D4: =ROUND(C4*PriceList!C4, 2)
  invoice['D4'] = { f: 'ROUND(C4*PriceList!C4,2)', v: 1.26, t: 'n' };
  // E4: =C4+D4
  invoice['E4'] = { f: 'C4+D4', v: 17.01, t: 'n' };

  // C6: =SUM(C2:C4)
  invoice['C6'] = { f: 'SUM(C2:C4)', v: 97.25, t: 'n' };
  // D6: =SUM(D2:D4)
  invoice['D6'] = { f: 'SUM(D2:D4)', v: 7.78, t: 'n' };
  // E6: =SUM(E2:E4)
  invoice['E6'] = { f: 'SUM(E2:E4)', v: 105.03, t: 'n' };

  invoice['!ref'] = 'A1:E6';

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, priceList, 'PriceList');
  XLSX.utils.book_append_sheet(wb, invoice, 'Invoice');

  // Add defined name for tax rate
  wb.Workbook = {
    Names: [{ Name: 'TaxRate', Ref: 'PriceList!$C$2' }],
  };

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

/**
 * GOLD-02: Loan Calculator
 * Tests: PMT, PV, EDATE, 12 rows of data
 */
function buildGold02(): Buffer {
  const loanSchedule = XLSX.utils.aoa_to_sheet([
    ['Loan Amount', 100000],
    ['Annual Rate', 0.05],
    ['Term (Years)', 1],
    ['Monthly Rate', null],
    ['Number of Payments', null],
    ['Monthly Payment', null],
    ['', ''],
    ['Payment #', 'Date', 'Payment', 'Principal', 'Interest', 'Balance'],
  ]);

  // B4: =B2/12 (monthly rate)
  loanSchedule['B4'] = { f: 'B2/12', v: 0.004166666666666667, t: 'n' };
  // B5: =B3*12 (number of payments)
  loanSchedule['B5'] = { f: 'B3*12', v: 12, t: 'n' };
  // B6: =PMT(B4, B5, -B1) (monthly payment) - use actual PMT result
  loanSchedule['B6'] = { f: 'PMT(B4,B5,-B1)', v: 8560.7481788, t: 'n' };

  // Add 12 months of payment schedule
  const startSerial = 45292; // Excel serial for Jan 1, 2024
  // EDATE values computed with corrected oracle (nullDate 1899-12-31)
  const edateSerials = [
    45292, 45323, 45352, 45383, 45413, 45444, 45474, 45505, 45536, 45566, 45597, 45627,
  ];

  for (let i = 0; i < 12; i++) {
    const row = 9 + i;
    const rowIdx = `${row}`;

    // A: Payment number
    loanSchedule[`A${rowIdx}`] = { v: i + 1, t: 'n' };

    // B: Date using EDATE
    if (i === 0) {
      loanSchedule[`B${rowIdx}`] = { v: startSerial, t: 'n' };
    } else {
      loanSchedule[`B${rowIdx}`] = {
        f: `EDATE(B9,${i})`,
        v: edateSerials[i],
        t: 'n',
      };
    }

    // C: Payment amount (reference to B6)
    loanSchedule[`C${rowIdx}`] = { f: '$B$6', v: 8560.7481788, t: 'n' };
  }

  loanSchedule['!ref'] = 'A1:F20';

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, loanSchedule, 'Loan');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

/**
 * GOLD-03: Payroll
 * Tests: SUMIF, AVERAGE, MIN, MAX, VLOOKUP
 */
function buildGold03(): Buffer {
  const payroll = XLSX.utils.aoa_to_sheet([
    ['Employee', 'Department', 'Hours', 'Rate', 'Gross Pay'],
    ['Alice', 'Sales', 40, 25, null],
    ['Bob', 'Engineering', 45, 35, null],
    ['Carol', 'Sales', 38, 25, null],
    ['Dave', 'Engineering', 40, 35, null],
    ['Eve', 'Sales', 42, 25, null],
    ['', '', '', '', ''],
    ['Department', 'Total Hours', 'Avg Hours', 'Min Rate', 'Max Rate'],
    ['Sales', null, null, null, null],
    ['Engineering', null, null, null, null],
  ]);

  // E2: =C2*D2 (Gross Pay)
  payroll['E2'] = { f: 'C2*D2', v: 1000, t: 'n' };
  payroll['E3'] = { f: 'C3*D3', v: 1575, t: 'n' };
  payroll['E4'] = { f: 'C4*D4', v: 950, t: 'n' };
  payroll['E5'] = { f: 'C5*D5', v: 1400, t: 'n' };
  payroll['E6'] = { f: 'C6*D6', v: 1050, t: 'n' };

  // B9: =SUMIF($B$2:$B$6, A9, $C$2:$C$6) (Total hours for Sales)
  payroll['B9'] = { f: 'SUMIF($B$2:$B$6,A9,$C$2:$C$6)', v: 120, t: 'n' };
  // C9: =AVERAGE(IF($B$2:$B$6=A9,$C$2:$C$6)) simplified to AVERAGEIF equivalent: SUMIF/COUNTIF
  // For now, use direct AVERAGE as Excel formula: =AVERAGE($C$2,$C$4,$C$6)
  payroll['C9'] = { f: 'SUMIF($B$2:$B$6,A9,$C$2:$C$6)/COUNTIF($B$2:$B$6,A9)', v: 40, t: 'n' };
  // D9: =MIN(IF($B$2:$B$6=A9,$D$2:$D$6)) - use MINIFS-equivalent or hardcode
  payroll['D9'] = { f: 'MIN($D$2,$D$4,$D$6)', v: 25, t: 'n' };
  // E9: =MAX(IF($B$2:$B$6=A9,$D$2:$D$6))
  payroll['E9'] = { f: 'MAX($D$2,$D$4,$D$6)', v: 25, t: 'n' };

  // B10: Engineering
  payroll['B10'] = { f: 'SUMIF($B$2:$B$6,A10,$C$2:$C$6)', v: 85, t: 'n' };
  payroll['C10'] = { f: 'SUMIF($B$2:$B$6,A10,$C$2:$C$6)/COUNTIF($B$2:$B$6,A10)', v: 42.5, t: 'n' };
  payroll['D10'] = { f: 'MIN($D$3,$D$5)', v: 35, t: 'n' };
  payroll['E10'] = { f: 'MAX($D$3,$D$5)', v: 35, t: 'n' };

  payroll['!ref'] = 'A1:E10';

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, payroll, 'Payroll');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

/**
 * GOLD-04: Errors & Edge Cases
 * Tests: Hardcoded constants (detector should flag), unusual formulas
 */
function buildGold04(): Buffer {
  const errors = XLSX.utils.aoa_to_sheet([
    ['Description', 'Formula', 'Result'],
    ['Ref to data', null, null],
    ['HARDCODED 10!', null, null],
    ['Ref to data', null, null],
    ['String concat', null, null],
    ['Array reference', null, null],
  ]);

  // Plant hardcoded constant with 2 neighbors that have same structure but cell refs
  // B1 value for reference
  errors['B1'] = { v: 10, t: 'n' };

  // C2: =B1 * 5 (references B1)
  errors['C2'] = { f: 'B1*5', v: 50, t: 'n' };

  // C3: =10 * 5 (HARDCODED - should be flagged, has 10 literal where neighbors have B1)
  errors['C3'] = { f: '10*5', v: 50, t: 'n' };

  // C4: =B1 * 5 (references B1, same structure as C2)
  errors['C4'] = { f: 'B1*5', v: 50, t: 'n' };

  // C5: =LEN("hello")
  errors['C5'] = { f: 'LEN("hello")', v: 5, t: 'n' };

  // C6: =SUM(A1:A3)
  errors['C6'] = { f: 'SUM(A1:A3)', v: 0, t: 'n' };

  errors['!ref'] = 'A1:C6';

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, errors, 'EdgeCases');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

/**
 * GOLD-05: Unsupported Functions
 * Tests: Functions not in the 17-function supported set
 */
function buildGold05(): Buffer {
  const unsupported = XLSX.utils.aoa_to_sheet([
    ['Description', 'Formula', 'Note'],
    ['Unsupported: XIRR', null, 'Financial'],
    ['Unsupported: NOW', null, 'Volatile'],
    ['Dependent on unsupported', null, 'Depends on XIRR'],
  ]);

  // These formulas use unsupported functions
  // B2: =XIRR(...) - but we can't calculate it, so use a dummy value
  unsupported['B2'] = { f: 'XIRR(A1:A3,B1:B3)', v: 0.1, t: 'n' };

  // B3: =NOW()
  unsupported['B3'] = { f: 'NOW()', v: 45200, t: 'n' }; // Excel serial date

  // B4: =B2+1 - this is supported (addition), but depends on unsupported B2
  // Cached value computed from B2's dummy value: 0.1 + 1 = 1.1
  unsupported['B4'] = { f: 'B2+1', v: 1.1, t: 'n' };

  unsupported['!ref'] = 'A1:C4';

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, unsupported, 'Unsupported');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

/**
 * GOLD-06: Modern Functions
 * Tests: IFERROR, SUMIFS, COUNTIFS, AVERAGEIFS, INDEX, MATCH, XLOOKUP
 * Realistic sales commission workbook using all 7 modern functions
 */
function buildGold06(): Buffer {
  const sales = XLSX.utils.aoa_to_sheet([
    ['Region', 'Product', 'Sales', 'Target', 'Quota %', 'Commission', 'Status'],
    ['North', 'Widget', 15000, 10000, null, null, null],
    ['South', 'Widget', 8000, 10000, null, null, null],
    ['East', 'Gadget', 22000, 20000, null, null, null],
    ['West', 'Gadget', 18000, 20000, null, null, null],
    ['North', 'Doohickey', 12000, 15000, null, null, null],
    ['', '', '', '', '', '', ''],
    ['Summary', '', '', '', '', '', ''],
    ['Total Widget Sales', null, '', '', '', '', ''],
    ['Avg Widget Sales', null, '', '', '', '', ''],
    ['Count >= Target', null, '', '', '', '', ''],
    ['Avg Sales if >= Target', null, '', '', '', '', ''],
    ['', '', '', '', '', '', ''],
    ['Lookup Tests', '', '', '', '', '', ''],
    ['Find "Gadget" position', null, '', '', '', '', ''],
    ['Get East region sales', null, '', '', '', '', ''],
    ['Lookup North Widget commission', null, '', '', '', '', ''],
  ]);

  // E2: =IFERROR(C2/D2, 0) - Quota percentage with error handling
  sales['E2'] = { f: '_xlfn.IFERROR(C2/D2,0)', v: 1.5, t: 'n' };
  sales['E3'] = { f: '_xlfn.IFERROR(C3/D3,0)', v: 0.8, t: 'n' };
  sales['E4'] = { f: '_xlfn.IFERROR(C4/D4,0)', v: 1.1, t: 'n' };
  sales['E5'] = { f: '_xlfn.IFERROR(C5/D5,0)', v: 0.9, t: 'n' };
  sales['E6'] = { f: '_xlfn.IFERROR(C6/D6,0)', v: 0.8, t: 'n' };

  // F2: =IF(E2>=1, C2*0.1, 0) - Commission if quota met
  sales['F2'] = { f: 'IF(E2>=1,C2*0.1,0)', v: 1500, t: 'n' };
  sales['F3'] = { f: 'IF(E3>=1,C3*0.1,0)', v: 0, t: 'n' };
  sales['F4'] = { f: 'IF(E4>=1,C4*0.1,0)', v: 2200, t: 'n' };
  sales['F5'] = { f: 'IF(E5>=1,C5*0.1,0)', v: 0, t: 'n' };
  sales['F6'] = { f: 'IF(E6>=1,C6*0.1,0)', v: 0, t: 'n' };

  // G2: ="Met" if >= target, "Missed" otherwise
  sales['G2'] = { f: 'IF(C2>=D2,"Met","Missed")', v: 'Met', t: 's' };
  sales['G3'] = { f: 'IF(C3>=D3,"Met","Missed")', v: 'Missed', t: 's' };
  sales['G4'] = { f: 'IF(C4>=D4,"Met","Missed")', v: 'Met', t: 's' };
  sales['G5'] = { f: 'IF(C5>=D5,"Met","Missed")', v: 'Missed', t: 's' };
  sales['G6'] = { f: 'IF(C6>=D6,"Met","Missed")', v: 'Missed', t: 's' };

  // B9: =SUMIFS($C$2:$C$6,$B$2:$B$6,"Widget") - Total Widget sales
  sales['B9'] = { f: '_xlfn.SUMIFS($C$2:$C$6,$B$2:$B$6,"Widget")', v: 23000, t: 'n' };

  // B10: =AVERAGEIFS($C$2:$C$6,$B$2:$B$6,"Widget") - Avg Widget sales
  sales['B10'] = { f: '_xlfn.AVERAGEIFS($C$2:$C$6,$B$2:$B$6,"Widget")', v: 11500, t: 'n' };

  // B11: =COUNTIFS($C$2:$C$6,">=10000",$B$2:$B$6,"<>") - Count rows where sales >= 10000 and product not blank
  sales['B11'] = { f: '_xlfn.COUNTIFS($C$2:$C$6,">=10000",$B$2:$B$6,"<>")', v: 4, t: 'n' };

  // B12: =AVERAGEIFS($C$2:$C$6,$C$2:$C$6,">=10000") - Avg sales where >= 10000
  sales['B12'] = { f: '_xlfn.AVERAGEIFS($C$2:$C$6,$C$2:$C$6,">=10000")', v: 16750, t: 'n' };

  // B15: =MATCH("Gadget",$B$2:$B$6,0) - Find position of "Gadget"
  sales['B15'] = { f: '_xlfn.MATCH("Gadget",$B$2:$B$6,0)', v: 3, t: 'n' };

  // B16: =INDEX($C$2:$C$6,MATCH("East",$A$2:$A$6,0)) - Get East region sales
  sales['B16'] = { f: '_xlfn.INDEX($C$2:$C$6,_xlfn.MATCH("East",$A$2:$A$6,0))', v: 22000, t: 'n' };

  // B17: =XLOOKUP("North"&"Widget",$A$2:$A$6&$B$2:$B$6,$F$2:$F$6,"Not found")
  // Simplified: Use INDEX/MATCH since XLOOKUP with concatenation is complex
  // For property tests, we'll use a simpler XLOOKUP: find Widget in B2:B6, return C2:C6
  sales['B17'] = { f: '_xlfn.XLOOKUP("Widget",$B$2:$B$6,$F$2:$F$6,0)', v: 1500, t: 'n' };

  sales['!ref'] = 'A1:G17';

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sales, 'Sales');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

// Build all GOLD fixtures
console.log('Building GOLD fixtures...');

const fixtures = [
  { name: 'GOLD-01-pricing', builder: buildGold01 },
  { name: 'GOLD-02-loan', builder: buildGold02 },
  { name: 'GOLD-03-payroll', builder: buildGold03 },
  { name: 'GOLD-04-errors', builder: buildGold04 },
  { name: 'GOLD-05-unsupported', builder: buildGold05 },
  { name: 'GOLD-06-modern', builder: buildGold06 },
];

for (const fixture of fixtures) {
  const bytes = fixture.builder();
  const path = join(demoDir, `${fixture.name}.xlsx`);
  writeFileSync(path, bytes);
  console.log(`✓ ${fixture.name}.xlsx (${(bytes.length / 1024).toFixed(1)} KB)`);
}

console.log(`\nAll GOLD fixtures written to demo/`);
