// Copy the EDATE logic from runtime.ts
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

// Test EDATE(45292, 2)
const startSerial = 45292;
const monthsToAdd = 2;

console.log(`Input: EDATE(${startSerial}, ${monthsToAdd})`);

const { year, month, day } = serialToDate(startSerial);
console.log(`Start date: ${year}-${month}-${day}`);

let newMonth = month + monthsToAdd;
let newYear = year;

while (newMonth > 12) {
  newMonth -= 12;
  newYear++;
}

console.log(`End date (before day clamp): ${newYear}-${newMonth}-${day}`);

const daysInMonth = getDaysInMonth(newYear, newMonth);
const newDay = Math.min(day, daysInMonth);

console.log(`End date (after day clamp): ${newYear}-${newMonth}-${newDay}`);

const result = dateToSerial(newYear, newMonth, newDay);
console.log(`Result serial: ${result}`);
console.log(`Expected: 45351`);
console.log(`Match: ${result === 45351}`);
