/**
 * Debug serial 60 EDATE behavior
 */

const DAY = 86400000;
const BASE = Date.UTC(1899, 11, 31); // serial 0

function serialToDate(s: number): { y: number; m: number; d: number } {
  s = Math.trunc(s);
  
  if (s === 60) return { y: 1900, m: 2, d: 29 }; // Excel's fake 29-Feb-1900
  
  const n = s < 60 ? s : s - 1;
  
  const dt = new Date(BASE + n * DAY);
  
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

function dateToSerial(y: number, m: number, d: number): number {
  const days = Math.round((Date.UTC(y, m - 1, d) - BASE) / DAY);
  
  return days >= 60 ? days + 1 : days;
}

console.log('Serial 60 -> date:', serialToDate(60));
console.log('Serial 61 -> date:', serialToDate(61));
console.log('Serial 88 -> date:', serialToDate(88));
console.log('Serial 89 -> date:', serialToDate(89));

console.log('\nDate(1900,3,1) -> serial:', dateToSerial(1900, 3, 1));
console.log('Date(1900,3,28) -> serial:', dateToSerial(1900, 3, 28));
console.log('Date(1900,3,29) -> serial:', dateToSerial(1900, 3, 29));
console.log('Date(1900,3,30) -> serial:', dateToSerial(1900, 3, 30));

console.log('\nEDATE(60, 1) logic:');
const {y,m,d} = serialToDate(60);
console.log(`  serialToDate(60) = {y:${y}, m:${m}, d:${d}}`);
const total = y * 12 + (m - 1) + Math.trunc(1);
const ny = Math.floor(total / 12);
const nm = (total % 12 + 12) % 12 + 1;
console.log(`  target: {y:${ny}, m:${nm}}`);
const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
console.log(`  days in month: ${dim}`);
const targetDay = dim >= 29 ? 29 : 28;
console.log(`  targetDay: ${targetDay}`);
const result = dateToSerial(ny, nm, targetDay);
console.log(`  dateToSerial(${ny}, ${nm}, ${targetDay}) = ${result}`);
