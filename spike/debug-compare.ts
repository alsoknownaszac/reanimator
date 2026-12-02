import { compareValues } from '../test/support/oracle-compare.js';

// Check NPV comparison
const npvOurs = 1000;
const npvHF = 1000;
console.log('NPV compare:', compareValues(npvOurs, npvHF));

// Check IRR comparison
const irrOurs = -6.957952850587137e-12;
const irrHF = -6.9579524169e-12;
console.log('IRR compare:', compareValues(irrOurs, irrHF));
console.log('IRR diff:', Math.abs(irrOurs - irrHF));
console.log('IRR maxAbs:', Math.max(Math.abs(irrOurs), Math.abs(irrHF)));
console.log(
  'IRR relative:',
  Math.abs(irrOurs - irrHF) / Math.max(Math.abs(irrOurs), Math.abs(irrHF)),
);

// The small values should trigger absolute comparison
// From compareValues: if maxAbs < 1e-12, use absolute 1e-12 tolerance
// Our maxAbs is ~7e-12, so it uses relative tolerance 1e-9
// Relative diff: ~6e-7 which is > 1e-9, so MISMATCH
