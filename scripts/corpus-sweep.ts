/**
 * Corpus sweep: runs real spreadsheets through the real HTTP stack (configureApp + inject)
 * and checks the plain-English output for problems a person would notice.
 *
 *   npm run build && npx tsx scripts/corpus-sweep.ts [--full N] [--seed S] [--dir DIR] [--out NAME]
 *
 * Pass A: every file → POST /v1/analyses (upload + review summary)
 * Pass B: N seeded files with formulas → POST /reanimate (code, proof, explanation)
 *
 * Writes counts and anonymised findings to tmp/corpus-sweep.json (tmp/ is gitignored).
 * File names and cell contents are never printed: files are referred to by index.
 */
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import FormData from 'form-data';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'fatal';
process.env.RATE_LIMIT_UPLOADS = '1000000';
process.env.RATE_LIMIT_COMPUTE = '1000000';

const { configureApp } = await import('../src/app.js');
const { loadEnv } = await import('../src/config/env.js');

const args = process.argv.slice(2);
const FULL = Number(args[args.indexOf('--full') + 1] || 150);
const SEED = Number(args.includes('--seed') ? args[args.indexOf('--seed') + 1] : 20261203);
const DIR = args.includes('--dir') ? args[args.indexOf('--dir') + 1]! : 'spike/data';
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1]! : 'corpus-sweep';

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p));
    else if (/\.xls[xm]?$/i.test(name)) out.push(p);
  }
  return out.sort();
}

function mulberry32(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Finding = { file: number; check: string; sample?: string };
const findings: Finding[] = [];
const note = (file: number, check: string, sample?: string) =>
  findings.push(sample === undefined ? { file, check } : { file, check, sample });

/** Show only the shape of an offending string, never its content */
function shape(s: string): string {
  return s
    .replace(/[A-Za-z]/g, 'a')
    .replace(/\d/g, '9')
    .slice(0, 60);
}

const SNAKE = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;
const ADDRESS_LABEL = /^(?:[A-Za-z0-9 _.'-]+!)?\$?[A-Z]{1,3}\$?\d+ = /;
const RAW_RANGE = /\b[A-Z]{1,3}\d+:[A-Z]{1,3}\d+\b/;

const files = [...listFiles(DIR)];
const app = await configureApp(loadEnv());
await app.ready();

const stats = {
  files: files.length,
  passA: {} as Record<string, number>,
  passB: {
    attempted: 0,
    converted: 0,
    statuses: {} as Record<string, number>,
    formulaCells: 0,
    supported: 0,
    matched: 0,
    mismatched: 0,
    scenarioChecks: 0,
    scenarioAgreed: 0,
    oracleUnavailable: 0,
    msTotal: 0,
    msMax: 0,
  },
};
const bump = (o: Record<string, number>, k: string) => (o[k] = (o[k] ?? 0) + 1);

async function upload(bytes: Buffer) {
  const form = new FormData();
  form.append('file', bytes, DIR.includes('xlsx') ? 'workbook.xlsx' : 'workbook.xls');
  return app.inject({
    method: 'POST',
    url: '/v1/analyses',
    headers: form.getHeaders(),
    payload: form,
  });
}

// ---------- Pass A: upload + review summary for every file ----------
const withFormulas: Array<{ index: number }> = [];
for (let i = 0; i < files.length; i++) {
  const res = await upload(readFileSync(files[i]!));
  const key = res.statusCode === 201 ? '201' : `${res.statusCode} ${res.json()?.error?.code}`;
  bump(stats.passA, key);
  if (res.statusCode >= 500) note(i, 'A: server error', res.json()?.error?.code);
  if (res.statusCode !== 201) continue;
  const a = res.json();
  const s = a.summary;
  if (!s) {
    note(i, 'A: no summary');
    continue;
  }
  for (const st of s.settings) {
    if (SNAKE.test(st.label)) note(i, 'A: snake_case setting label', shape(st.label));
    if (/^Cell /.test(st.label)) note(i, 'A: unlabelled setting');
    if (st.kind === 'number' && /^4\d{4}$/.test(String(st.value)) && !/,/.test(st.display))
      note(i, 'A: possible unformatted date setting');
  }
  for (const t of s.tables) {
    if (t.rows === 0) note(i, 'A: table with 0 rows');
    for (const c of t.columns)
      if (/^[A-Z]{1,3}$/.test(c)) note(i, 'A: table column without header');
  }
  if (
    s.results.count === 0 &&
    (s.results.perRow?.length ?? 0) === 0 &&
    a.unsupported.length < a.formulaCells
  )
    note(i, 'A: no results counted');
  withFormulas.push({ index: i });
}
console.log('Pass A', stats.passA);

// ---------- Pass B: full conversion for a seeded sample ----------
const random = mulberry32(SEED);
const sample = [...withFormulas].sort(() => random() - 0.5).slice(0, FULL);
for (const { index } of sample) {
  stats.passB.attempted++;
  process.stderr.write(`B ${stats.passB.attempted}/${sample.length}\n`);
  // Re-upload first: the in-memory store keeps 200 analyses, and Pass A uploaded more
  const fresh = await upload(readFileSync(files[index]!));
  if (fresh.statusCode !== 201) {
    bump(stats.passB.statuses, `upload ${fresh.statusCode}`);
    continue;
  }
  const analysis = fresh.json();
  const t0 = Date.now();
  const res = await app.inject({
    method: 'POST',
    url: `/v1/analyses/${analysis.id}/reanimate`,
    payload: { scenarios: 20 },
  });
  const ms = Date.now() - t0;
  stats.passB.msTotal += ms;
  stats.passB.msMax = Math.max(stats.passB.msMax, ms);
  const key = res.statusCode === 200 ? '200' : `${res.statusCode} ${res.json()?.error?.code}`;
  bump(stats.passB.statuses, key);
  if (res.statusCode >= 500) note(index, 'B: server error', res.json()?.error?.code);
  if (res.statusCode !== 200) continue;
  stats.passB.converted++;
  const r = res.json();
  const b = r.proof.breakdown;
  stats.passB.formulaCells += b.formulaCells;
  stats.passB.supported += b.supported;
  stats.passB.matched += b.matched;
  stats.passB.mismatched += b.mismatched;
  if (r.proof.scenario) {
    stats.passB.scenarioChecks += r.proof.scenario.cellsChecked;
    stats.passB.scenarioAgreed += r.proof.scenario.cellsAgreed;
    stats.passB.oracleUnavailable += r.proof.scenario.oracleUnavailable;
    if (r.proof.scenario.cellsAgreed < r.proof.scenario.cellsChecked)
      note(index, 'B: scenario disagreement');
  }
  if (b.mismatched > 0)
    note(index, 'B: cells not matching Excel saved values', String(b.mismatched));

  const e = r.explanation;
  if (e.results.length !== analysis.summary.results.count)
    note(
      index,
      'B: explanation results ≠ review count',
      `${e.results.length} vs ${analysis.summary.results.count}`,
    );
  for (const x of [...e.results, ...e.steps]) {
    if (ADDRESS_LABEL.test(x.explanation))
      note(index, 'B: line labelled by cell address', shape(x.explanation));
    if (SNAKE.test(x.explanation))
      note(index, 'B: snake_case in explanation', shape(x.explanation));
    if (RAW_RANGE.test(x.explanation))
      note(index, 'B: raw range in explanation', shape(x.explanation));
    if (/\bundefined\b|\bNaN\b|\[object/.test(x.explanation + x.value))
      note(index, 'B: undefined/NaN in text');
    if (x.explanation.length > 400) note(index, 'B: very long explanation line');
  }
  if (/undefined|NaN/.test(e.overview)) note(index, 'B: broken overview');
}

await app.close();

const byCheck: Record<string, { findings: number; files: number }> = {};
for (const f of findings) {
  const c = (byCheck[f.check] ??= { findings: 0, files: 0 });
  c.findings++;
}
for (const check of Object.keys(byCheck)) {
  byCheck[check]!.files = new Set(
    findings.filter((f) => f.check === check).map((f) => f.file),
  ).size;
}
mkdirSync('tmp', { recursive: true });
writeFileSync(
  'tmp/corpus-sweep.json',
  JSON.stringify({ seed: SEED, stats, byCheck, findings }, null, 2),
);
console.log('Pass B', stats.passB);
console.log(byCheck);
