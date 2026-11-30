function getDaysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  if ([4, 6, 9, 11].includes(month)) {
    return 30;
  }
  return 31;
}

function isLeapYear(year: number): boolean {
  if (year === 1900) return true;
  if (year % 400 === 0) return true;
  if (year % 100 === 0) return false;
  if (year % 4 === 0) return true;
  return false;
}

function dateToSerial(year: number, month: number, day: number): number {
  let serial = 1; // Jan 1, 1900
  console.log(`Start: serial = ${serial} (1900-01-01)`);

  // Add days for complete years
  for (let y = 1900; y < year; y++) {
    const daysInYear = isLeapYear(y) ? 366 : 365;
    serial += daysInYear;
    if (y >= 2022) {
      console.log(`  Year ${y}: +${daysInYear} days, serial = ${serial}`);
    }
  }
  console.log(`After years: serial = ${serial}`);

  // Add days for complete months
  for (let m = 1; m < month; m++) {
    const daysInMonth = getDaysInMonth(year, m);
    serial += daysInMonth;
    console.log(`  Month ${m}: +${daysInMonth} days, serial = ${serial}`);
  }
  console.log(`After months: serial = ${serial}`);

  // Add days
  serial += day - 1;
  console.log(`After adding day (${day}): serial = ${serial}`);

  // Adjust for fake Feb 29, 1900
  if (serial >= 60) {
    serial++;
    console.log(`After fake leap day adjustment: serial = ${serial}`);
  }

  return serial;
}

console.log('=== Converting 2024-01-01 to serial ===');
const result = dateToSerial(2024, 1, 1);
console.log(`Final: ${result} (expected 45292)\n`);
