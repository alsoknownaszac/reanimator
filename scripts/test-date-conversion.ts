// Same functions as before
function serialToDate(serial: number): { year: number; month: number; day: number } {
  let days = Math.floor(serial);

  if (days === 60) {
    return { year: 1900, month: 2, day: 29 };
  }

  if (days > 60) {
    days--;
  }

  let year = 1900;
  let month = 1;
  let day = 1;

  days--;

  while (days > 0) {
    const daysInMonth = getDaysInMonth(year, month);
    if (days >= daysInMonth) {
      days -= daysInMonth;
      month++;
      if (month > 12) {
        month = 1;
        year++;
      }
    } else {
      day += days;
      days = 0;
    }
  }

  return { year, month, day };
}

function dateToSerial(year: number, month: number, day: number): number {
  let serial = 1;

  for (let y = 1900; y < year; y++) {
    serial += isLeapYear(y) ? 366 : 365;
  }

  for (let m = 1; m < month; m++) {
    serial += getDaysInMonth(year, m);
  }

  serial += day - 1;

  if (serial >= 60) {
    serial++;
  }

  return serial;
}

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

// Test: What is 2024-01-01?
const jan1 = dateToSerial(2024, 1, 1);
console.log(`2024-01-01 = serial ${jan1}`);

// Test: What is serial 45292?
const date = serialToDate(45292);
console.log(
  `Serial 45292 = ${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`,
);

// Test: What is 2024-03-01?
const mar1 = dateToSerial(2024, 3, 1);
console.log(`2024-03-01 = serial ${mar1}`);

// So if we want EDATE(45292, 2) = 45351:
// 45292 must be 2024-01-01, and 45351 must be 2024-03-01
console.log(`\nExpected: serial 45292 → 2024-01-01, and 2024-03-01 → serial 45351`);
console.log(
  `Actual: serial 45292 → ${date.year}-${date.month}-${date.day}, and 2024-03-01 → serial ${mar1}`,
);
