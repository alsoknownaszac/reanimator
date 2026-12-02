import { loadRuntime } from '../test/support/runtime-loader.js';

const runtime = loadRuntime();

// [[0,6,-4]] flattens to [0, 6, -4]
// Cash flows: 0, 6, -4
// hasPositive: 6 > 0 → true
// hasNegative: -4 < 0 → true
// Should not return #NUM! for no sign change

// Debug: manually check
const values = [[0, 6, -4]];
const cashFlows: number[] = [];

for (const row of values) {
  for (const val of row) {
    if (typeof val === 'number') {
      cashFlows.push(val);
    }
  }
}

console.log('cashFlows:', cashFlows);

let hasPositive = false;
let hasNegative = false;
for (const cf of cashFlows) {
  if (cf > 0) hasPositive = true;
  if (cf < 0) hasNegative = true;
}
console.log('hasPositive:', hasPositive);
console.log('hasNegative:', hasNegative);

// Try computing IRR
// NPV(r) = 0 + 6/(1+r) - 4/(1+r)^2 = 0
// 6/(1+r) = 4/(1+r)^2
// 6*(1+r) = 4
// 1+r = 4/6 = 2/3
// r = -1/3 ≈ -0.333

// Our Newton-Raphson should find this
// Let's trace it
const g = 0.1;
let rate = g;
const maxIterations = 20;
const tolerance = 1e-10;

for (let iter = 0; iter < maxIterations; iter++) {
  let npv = 0;
  let dnpv = 0;

  for (let i = 0; i < cashFlows.length; i++) {
    const cf = cashFlows[i];
    const factor = Math.pow(1 + rate, i);
    npv += cf / factor;
    if (i > 0) {
      dnpv -= (i * cf) / Math.pow(1 + rate, i + 1);
    }
  }

  console.log(`Iter ${iter}: rate=${rate}, npv=${npv}, dnpv=${dnpv}`);

  if (Math.abs(npv) < tolerance) {
    console.log('Converged to:', rate);
    break;
  }

  if (dnpv === 0 || !isFinite(dnpv)) {
    console.log('#NUM! due to dnpv');
    break;
  }

  const newRate = rate - npv / dnpv;
  console.log('newRate:', newRate);

  if (!isFinite(newRate) || newRate <= -1) {
    console.log('#NUM! due to invalid newRate');
    break;
  }

  rate = newRate;
}
