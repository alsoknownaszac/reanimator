/**
 * Reanimator web client
 * Non-technical friendly version
 */

// API base (empty for same-origin)
const API_BASE = '';

// State
let currentAnalysisId = null;
let currentAnalysis = null;
let currentResult = null;
let currentFile = null; // Keep the file for re-upload on 404
let generatedCode = null;
let previousOutputs = null;

// Error messages
const ERROR_MESSAGES = {
  FILE_MISSING: 'No file provided. Please select an Excel spreadsheet.',
  FILE_TOO_LARGE:
    "This file is too big for this free demo server. Try a smaller workbook, or run Reanimator yourself (it's open source).",
  UNSUPPORTED_FILE_TYPE:
    "This file type isn't supported. Please use .xlsx or .xls format. If this is a CSV file, CSV files only keep the numbers, not the formulas behind them—try opening it in Excel and saving as .xlsx.",
  WORKBOOK_UNREADABLE:
    "We couldn't read this spreadsheet. Make sure it's a valid Excel file and try again.",
  NO_FORMULAS:
    "This spreadsheet doesn't contain any formulas. Upload a file with formulas to convert to code.",
  ANALYSIS_NOT_FOUND: 'The server restarted and no longer has your file. Please upload it again.',
  CSV_FILE:
    "CSV files only keep the numbers, not the formulas behind them, so there's nothing to convert. Upload the original Excel file (.xlsx). From Google Sheets: File → Download → Microsoft Excel.",
  INVALID_CELL_REF: 'Invalid cell reference.',
  NOTHING_TO_GENERATE: 'Nothing to generate.',
  NOT_REANIMATED: 'This file has not been converted yet. Press Convert and check first.',
  INVALID_INPUT: 'Invalid input value.',
  PROOF_TIMEOUT: 'The computation took too long. Try a simpler spreadsheet.',
  COMPUTATION_ERROR: 'Failed to compute outputs. Please try again.',
  RATE_LIMITED: 'Too many requests. Please wait a moment and try again.',
  WORKBOOK_TOO_COMPLEX:
    'This workbook has too many formulas for the demo server (over 1,000). Reanimator is open source—run it yourself for larger workbooks.',
  SERVER_BUSY: 'The server is busy right now. Please try again in a moment.',
  BUSY: 'Several conversions are waiting on this small demo server. Please try again in a minute.',
  JOB_TIMEOUT:
    "This workbook took too long for this free demo server. Try a smaller one, or run Reanimator yourself (it's open source).",
  SERVER_WAKING: 'The server is waking up (free tier, may take up to a minute). Please wait…',
};

// What this server can handle (published by the server in /site-config.js)
const REPO_URL = 'https://github.com/alsoknownaszac/reanimator';
const LIMITS = Object.assign(
  { maxUploadMb: 2, maxFormulaCells: 1000, maxFilledCells: 10000, maxSheets: 20 },
  (window.REANIMATOR_CONFIG && window.REANIMATOR_CONFIG.limits) || {},
);
const n = (x) => Number(x).toLocaleString('en-US');
const RUN_IT_YOURSELF = `Try a smaller workbook, or run Reanimator on your own computer for bigger ones (it's open source: ${REPO_URL}).`;

/** A specific, plain-English message for an API error ({ code, message, details }) */
function messageFor(error) {
  const code = error && error.code;
  const d = (error && error.details) || {};
  if (code === 'FILE_TOO_LARGE') {
    return `This file is bigger than ${n(d.maxMb || LIMITS.maxUploadMb)} MB, the most this free demo server accepts. ${RUN_IT_YOURSELF}`;
  }
  if (code === 'WORKBOOK_TOO_COMPLEX' && d.limit && d.max) {
    const what = {
      FORMULA_CELLS: 'formulas',
      FILLED_CELLS: 'filled cells',
      SHEETS: 'sheets',
    }[d.limit];
    if (what) {
      return `This workbook has ${n(d.value)} ${what}. This free demo server handles up to ${n(d.max)}, because it runs on a small machine. ${RUN_IT_YOURSELF}`;
    }
    if (d.limit === 'FORMULA_LENGTH' || d.limit === 'NESTING_DEPTH') {
      return `${error.message} Excel itself doesn't allow formulas this ${d.limit === 'FORMULA_LENGTH' ? 'long' : 'deeply nested'}.`;
    }
  }
  if (code === 'WORKBOOK_TOO_COMPLEX') {
    return `This workbook is too big for this free demo server. ${RUN_IT_YOURSELF}`;
  }
  return (
    ERROR_MESSAGES[code] || (error && error.message) || 'Something went wrong. Please try again.'
  );
}

// Sample descriptions
const SAMPLE_INFO = {
  'GOLD-01-pricing.xlsx': { title: 'Pricing', desc: 'Product pricing with discounts' },
  'GOLD-02-loan.xlsx': { title: 'Loan', desc: 'Loan amount with PMT calculation' },
  'GOLD-03-payroll.xlsx': { title: 'Payroll', desc: 'Employee hours and pay' },
  'GOLD-04-errors.xlsx': { title: 'Planted Error', desc: 'Demonstrates error detection' },
  'GOLD-06-modern.xlsx': { title: 'Sales Commission', desc: 'XLOOKUP and modern functions' },
  'GOLD-07-schedule.xlsx': { title: 'Loan Schedule', desc: 'Amortization with 30 rows' },
  'wa-federal-leases.xlsx': {
    title: 'Federal leases (real data)',
    desc: "186 real US government leases in Washington: what's expiring and what it costs",
  },
};

// Progress: we only know two things for sure, so we show only those, with an elapsed timer
const PROGRESS_STAGES = [
  { id: 'reading', label: 'Read your file and found its inputs and results' },
  {
    id: 'converting',
    label:
      "Writing the code and checking it against Excel's saved values and an independent engine",
  },
];

// Server status. Opening the page says nothing: if the page loaded, the server is awake.
// A note appears only when a request is slow to get any answer, or the server is down
// (free hosting sleeps and restarts). While down, we keep checking until it is back.
const SLOW_NOTE_MS = 6000;
const STILL_STARTING_MS = 75000;
let waitingForServer = null; // a shared promise while the server is unavailable

function setServerNote(text, { retry = false } = {}) {
  const banner = document.getElementById('wakeupBanner');
  const label = document.getElementById('wakeupText');
  const button = document.getElementById('wakeupRetry');
  if (!banner || !label) return;
  label.textContent = text;
  if (button) button.classList.toggle('hidden', !retry);
  banner.classList.remove('hidden');
}

function hideBanners() {
  const banner = document.getElementById('wakeupBanner');
  if (banner) banner.classList.add('hidden');
}

async function serverIsReady() {
  try {
    const res = await fetch(`${API_BASE}/health/ready`, {
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Wait (without giving up) until the server answers its health check. */
function waitForServer() {
  if (waitingForServer) return waitingForServer;
  waitingForServer = new Promise((resolve) => {
    const started = Date.now();
    let timer = null;
    const check = async () => {
      if (await serverIsReady()) {
        clearTimeout(timer);
        waitingForServer = null;
        hideBanners();
        resolve();
        return;
      }
      if (Date.now() - started > STILL_STARTING_MS) {
        setServerNote(
          'Still starting. Free hosting can be slow to wake; this page keeps checking.',
          {
            retry: true,
          },
        );
      }
      timer = setTimeout(check, 4000);
    };
    const button = document.getElementById('wakeupRetry');
    if (button) {
      button.onclick = () => {
        clearTimeout(timer);
        check();
      };
    }
    setServerNote(
      'The free server is starting up. This can take up to a minute; your request will carry on by itself.',
    );
    check();
  });
  return waitingForServer;
}

/** The hosting proxy answers 502/503/504 without our error format while the server is down */
async function isProxyUnavailable(res) {
  if (![502, 503, 504].includes(res.status)) return false;
  try {
    const body = await res.clone().json();
    return !(body && body.error && body.error.code);
  } catch {
    return true;
  }
}

// Check for sample in URL query string
(function checkSampleParam() {
  const params = new URLSearchParams(window.location.search);
  const sample = params.get('sample');
  if (sample && SAMPLE_INFO[sample]) {
    setTimeout(() => loadSample(sample), 100);
  }
})();

// DOM elements
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const uploadError = document.getElementById('uploadError');
const sampleCards = document.getElementById('sampleCards');

// Step management
function setStep(stepNumber) {
  document.querySelectorAll('.step-bar__item').forEach((item) => {
    const itemStep = parseInt(item.dataset.step, 10);
    item.classList.remove('step-bar__item--active', 'step-bar__item--complete');
    if (itemStep < stepNumber) {
      item.classList.add('step-bar__item--complete');
    } else if (itemStep === stepNumber) {
      item.classList.add('step-bar__item--active');
    }
  });

  const step1 = document.getElementById('step1');
  const step2 = document.getElementById('step2');
  const step3 = document.getElementById('step3');
  const progressSection = document.getElementById('progressSection');

  if (step1) step1.classList.toggle('hidden', stepNumber !== 1);
  if (step2) step2.classList.toggle('hidden', stepNumber !== 2);
  if (step3) step3.classList.toggle('hidden', stepNumber !== 3);
  if (progressSection) progressSection.classList.add('hidden');
}

// Tab management
function selectTab(tab, focus) {
  const tabId = tab.dataset.tab;
  document.querySelectorAll('.tab').forEach((t) => {
    const active = t === tab;
    t.classList.toggle('tab--active', active);
    t.setAttribute('aria-selected', active ? 'true' : 'false');
    t.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll('.tab-content').forEach((content) => {
    content.classList.toggle('tab-content--active', content.id === `tab-${tabId}`);
  });
  if (focus) tab.focus();
}

function setupTabs() {
  const tabs = [...document.querySelectorAll('.tab')];
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab, false));
    tab.addEventListener('keydown', (e) => {
      let next = null;
      if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
      if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
      if (e.key === 'Home') next = tabs[0];
      if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) {
        e.preventDefault();
        selectTab(next, true);
      }
    });
  });
}

// File upload: drop zone
if (dropZone) {
  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
  });

  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('drag-over');
  });

  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    if (e.dataTransfer.files.length > 0) {
      handleFile(e.dataTransfer.files[0]);
    }
  });
}

if (fileInput) {
  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleFile(e.target.files[0]);
    }
  });
}

// Sample files
if (sampleCards) {
  sampleCards.querySelectorAll('.sample-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sample = btn.dataset.sample;
      loadSample(sample);
    });
  });
}

async function loadSample(sample) {
  if (uploadError) uploadError.classList.add('hidden');

  const buttons = sampleCards ? sampleCards.querySelectorAll('.sample-card') : [];
  buttons.forEach((b) => (b.disabled = true));

  try {
    const res = await apiFetch(`${API_BASE}/samples/${sample}`);
    if (!res.ok) {
      showError(uploadError, 'Sample file not found');
      return;
    }

    const blob = await res.blob();
    const file = new File([blob], sample, { type: blob.type });
    await handleFile(file);
  } catch {
    showError(uploadError, 'Failed to load sample');
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

// Handle file upload
async function handleFile(file) {
  if (uploadError) uploadError.classList.add('hidden');
  if (/\.csv$/i.test(file.name) || file.type === 'text/csv') {
    showError(uploadError, 'CSV_FILE');
    return;
  }
  if (file.size > LIMITS.maxUploadMb * 1024 * 1024) {
    // Checked here so nobody waits for an upload the server would refuse
    const mb = (file.size / 1024 / 1024).toFixed(1);
    showError(
      uploadError,
      `This file is ${mb} MB. This free demo server accepts files up to ${n(LIMITS.maxUploadMb)} MB. ${RUN_IT_YOURSELF}`,
    );
    return;
  }
  if (dropZone) dropZone.classList.add('loading');

  // Store file for potential re-upload
  currentFile = file;

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await apiFetch(`${API_BASE}/v1/analyses`, {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      const error = await res.json();
      showError(uploadError, messageFor(error.error));
      return;
    }

    const analysis = await res.json();
    currentAnalysisId = analysis.id;
    currentAnalysis = analysis;

    if (dropZone) {
      dropZone.classList.add('has-file');
      const textEl = dropZone.querySelector('.drop-zone__text');
      if (textEl) textEl.textContent = `✓ ${file.name} uploaded`;
    }

    showAnalysis(analysis);
    setStep(2);

    const step2 = document.getElementById('step2');
    if (step2) step2.scrollIntoView({ behavior: 'smooth' });
  } catch {
    showError(uploadError, 'Network error or server unavailable');
  } finally {
    if (dropZone) dropZone.classList.remove('loading');
  }
}

// ---- API calls with recovery -------------------------------------------------
// The free server sleeps and restarts, which wipes its in-memory store. We keep the
// File the person chose; when the server says it no longer knows the analysis
// (404 ANALYSIS_NOT_FOUND) or the conversion (409 NOT_REANIMATED), we re-upload,
// re-convert if needed, and retry once.

async function apiFetch(url, options, retried = false) {
  const slow = setTimeout(
    () => setServerNote('The free server may be starting up. This can take up to a minute.'),
    SLOW_NOTE_MS,
  );
  let res;
  try {
    res = await fetch(url, options);
  } catch (err) {
    // No connection at all: wait for the server, then try once more
    clearTimeout(slow);
    if (retried) throw err;
    await waitForServer();
    return apiFetch(url, options, true);
  }
  clearTimeout(slow);
  if (!retried && (await isProxyUnavailable(res))) {
    await waitForServer();
    return apiFetch(url, options, true);
  }
  // Any answer from our server means it is awake
  hideBanners();
  return res;
}

async function errorCode(res) {
  try {
    const body = await res.clone().json();
    return body?.error?.code;
  } catch {
    return undefined;
  }
}

function postReanimate() {
  return apiFetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/reanimate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenarios: 100 }),
  });
}

async function uploadCurrentFile() {
  const formData = new FormData();
  formData.append('file', currentFile);
  const res = await apiFetch(`${API_BASE}/v1/analyses`, { method: 'POST', body: formData });
  if (!res.ok) {
    const err = new Error('Re-upload failed');
    err.code = await errorCode(res);
    throw err;
  }
  const analysis = await res.json();
  currentAnalysisId = analysis.id;
  currentAnalysis = analysis;
  return analysis;
}

/**
 * Run a request; if the server lost our file, re-upload (and re-convert when the
 * request needs a conversion) and retry once.
 */
async function withRecovery(makeRequest, { needsResult = false } = {}) {
  const res = await makeRequest();
  if (!currentFile) return res;
  const code = res.status === 404 || res.status === 409 ? await errorCode(res) : undefined;
  const lostAnalysis = code === 'ANALYSIS_NOT_FOUND';
  const lostResult = needsResult && code === 'NOT_REANIMATED';
  if (!lostAnalysis && !lostResult) return res;

  const banner = document.getElementById('recheckBanner');
  if (banner) banner.classList.remove('hidden');
  try {
    if (lostAnalysis) await uploadCurrentFile();
    if (needsResult) {
      const r = await postReanimate();
      if (!r.ok) return r;
      currentResult = await r.json();
    }
    return await makeRequest();
  } finally {
    if (banner) banner.classList.add('hidden');
  }
}

// Show error
function showError(element, codeOrMessage) {
  if (!element) return;
  const message = ERROR_MESSAGES[codeOrMessage] || codeOrMessage;
  element.textContent = message;
  element.classList.remove('hidden');
}

// Format a friendly label (remove _Value suffix, underscores to spaces)
function formatFriendlyLabel(label) {
  if (!label) return label;
  return label
    .replace(/_Value$/i, '')
    .replace(/_/g, ' ')
    .trim();
}

// Format value for display, driven by the cell's Excel number format
function isDateFormat(format) {
  if (!format) return false;
  const bare = format
    .replace(/"[^"]*"/g, '')
    .replace(/\\./g, '')
    .replace(/\[[^\]]*\]/g, '');
  return /[dy]/i.test(bare) || /m{3,}/i.test(bare) || /(^|[^h:])mm?[/\-.]/i.test(bare);
}

function formatDecimals(format) {
  const m = format && format.match(/\.(0+)/);
  return m ? m[1].length : 0;
}

function formatDisplayValue(value, format) {
  if (value === undefined || value === null || value === '') return '(blank)';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'object' && value.error) return String(value.error);
  if (typeof value !== 'number') return String(value);

  if (isDateFormat(format)) return formatDateSerial(value);
  if (format && format.includes('%')) return (value * 100).toFixed(formatDecimals(format)) + '%';
  if (format && format.includes('$')) {
    const d = formatDecimals(format);
    return (
      '$' + value.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
    );
  }
  if (format && /[#0]/.test(format)) {
    const d = formatDecimals(format);
    return value.toLocaleString('en-US', {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
      useGrouping: format.includes(','),
    });
  }
  if (Number.isInteger(value)) {
    return Math.abs(value) >= 10000 ? value.toLocaleString('en-US') : String(value);
  }
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Excel serial date → "Dec 1, 2026" (UTC so the day never shifts)
function formatDateSerial(serial) {
  const date = new Date(Math.round((serial - 25569) * 86400 * 1000));
  return date.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function outputFormat(cell) {
  return currentAnalysis?.summary?.results?.formats?.[cell];
}

// Show analysis (Review step): built from the server's plain-English summary
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function plural(n, word) {
  return `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
}

function showAnalysis(analysis) {
  const fileNameEl = document.getElementById('fileName');
  const sheetCountEl = document.getElementById('sheetCount');
  const formulaCellsEl = document.getElementById('formulaCells');

  if (fileNameEl) fileNameEl.textContent = analysis.fileName;
  if (sheetCountEl) sheetCountEl.textContent = analysis.sheets.length;
  if (formulaCellsEl) formulaCellsEl.textContent = analysis.formulaCells.toLocaleString('en-US');

  const reviewContent = document.getElementById('reviewContent');
  if (!reviewContent) return;
  reviewContent.innerHTML = '';

  const summary = analysis.summary || {
    settings: [],
    tables: [],
    results: { count: 0, sheets: [], perRow: [] },
  };

  // 1. Settings you can change
  if (summary.settings.length > 0) {
    const section = el('div', 'review-section');
    section.appendChild(el('h3', 'review-section__title', 'Settings you can change'));
    const list = el('div', 'settings-list');
    const visible = summary.settings.slice(0, 12);
    for (const setting of visible) {
      const item = el('div', 'settings-item');
      item.appendChild(el('span', 'settings-item__label', setting.label));
      item.appendChild(el('span', 'settings-item__value', setting.display));
      list.appendChild(item);
    }
    section.appendChild(list);
    if (summary.settings.length > visible.length) {
      section.appendChild(
        el('p', 'text-muted', `+ ${summary.settings.length - visible.length} more settings`),
      );
    }
    reviewContent.appendChild(section);
  }

  // 2. Data tables
  if (summary.tables.length > 0) {
    const section = el('div', 'review-section');
    section.appendChild(el('h3', 'review-section__title', 'Data tables'));
    for (const table of summary.tables) {
      const info = el('div', 'table-info');
      const line = el('p');
      line.appendChild(el('strong', '', table.sheet));
      line.appendChild(
        document.createTextNode(
          `: ${plural(table.rows, 'row')} × ${plural(table.columns.length, 'column')} `,
        ),
      );
      line.appendChild(el('span', 'text-muted', `(${table.columns.join(', ')})`));
      info.appendChild(line);

      const toggleBtn = el(
        'button',
        'btn btn--ghost btn--sm',
        `Show first ${table.preview.rows.length} rows`,
      );
      toggleBtn.type = 'button';
      toggleBtn.setAttribute('aria-expanded', 'false');
      const wrap = el('div', 'table-preview hidden');
      const tbl = el('table', 'data-table');
      const thead = el('thead');
      const hr = el('tr');
      for (const h of table.preview.headers) hr.appendChild(el('th', '', h));
      thead.appendChild(hr);
      tbl.appendChild(thead);
      const tbody = el('tbody');
      for (const row of table.preview.rows) {
        const tr = el('tr');
        for (const v of row) tr.appendChild(el('td', '', v));
        tbody.appendChild(tr);
      }
      tbl.appendChild(tbody);
      wrap.appendChild(tbl);
      toggleBtn.addEventListener('click', () => {
        const open = wrap.classList.toggle('hidden') === false;
        toggleBtn.setAttribute('aria-expanded', String(open));
        toggleBtn.textContent = open ? 'Hide rows' : `Show first ${table.preview.rows.length} rows`;
      });
      info.appendChild(toggleBtn);
      info.appendChild(wrap);
      section.appendChild(info);
    }
    reviewContent.appendChild(section);
  }

  // 3. Results
  const resultsSection = el('div', 'review-section');
  resultsSection.appendChild(el('h3', 'review-section__title', 'Results'));
  const sheets = summary.results.sheets;
  const where = sheets.length === 1 ? ` on the ${sheets[0]} sheet` : '';
  const top = el('p', 'results-info');
  top.appendChild(el('strong', '', plural(summary.results.count, 'result')));
  top.appendChild(document.createTextNode(where));
  resultsSection.appendChild(top);
  for (const pr of summary.results.perRow) {
    const p = el('p', 'results-info');
    p.appendChild(
      el('strong', '', `${plural(pr.columns.length, 'value')} calculated for each ${pr.entity}`),
    );
    p.appendChild(document.createTextNode(` (${pr.columns.join(', ')})`));
    resultsSection.appendChild(p);
  }
  reviewContent.appendChild(resultsSection);

  // 4. Formulas
  const functionsSection = el('div', 'review-section');
  functionsSection.appendChild(el('h3', 'review-section__title', 'Formulas'));
  const supportedFns = analysis.functions.filter((f) => f.supported);
  const unsupportedFns = analysis.functions.filter((f) => !f.supported);
  const functionsInfo = el('div', 'functions-info');
  if (unsupportedFns.length === 0) {
    functionsInfo.appendChild(
      el('p', '', `Uses ${plural(supportedFns.length, 'kind')} of formula, all supported ✓`),
    );
  } else {
    functionsInfo.appendChild(
      el('p', '', `Uses ${plural(analysis.functions.length, 'kind')} of formula.`),
    );
    const warn = el('div', 'unsupported-note');
    warn.appendChild(
      el(
        'p',
        '',
        `${unsupportedFns.length} not supported yet, so the cells that use them won't be converted:`,
      ),
    );
    const ul = el('ul');
    const byFn = new Map();
    for (const u of analysis.unsupported) {
      const fn = unsupportedFns.find((f) => u.reason && u.reason.includes(f.name));
      const key = fn
        ? fn.name
        : /^depends on/i.test(u.reason || '')
          ? "Uses a cell that can't be converted"
          : u.reason;
      if (!byFn.has(key)) byFn.set(key, []);
      byFn.get(key).push(u.cell);
    }
    for (const [name, cells] of byFn) {
      const shown = cells.slice(0, 3).join(', ');
      ul.appendChild(
        el('li', '', `${name}: ${shown}${cells.length > 3 ? ` and ${cells.length - 3} more` : ''}`),
      );
    }
    warn.appendChild(ul);
    functionsInfo.appendChild(warn);
  }
  if (supportedFns.length > 0) {
    const toggleBtn = el('button', 'btn btn--ghost btn--sm', 'See which');
    toggleBtn.type = 'button';
    const functionsList = el('div', 'functions-list hidden');
    for (const f of supportedFns) functionsList.appendChild(el('code', 'function-chip', f.name));
    toggleBtn.addEventListener('click', () => {
      const open = functionsList.classList.toggle('hidden') === false;
      toggleBtn.textContent = open ? 'Hide' : 'See which';
    });
    functionsInfo.appendChild(toggleBtn);
    functionsInfo.appendChild(functionsList);
  }
  functionsSection.appendChild(functionsInfo);
  reviewContent.appendChild(functionsSection);
}

// Progress UI
let progressInterval = null;
let progressStartTime = null;

function showProgress() {
  const progressSection = document.getElementById('progressSection');
  const progressList = document.getElementById('progressList');
  const progressTimer = document.getElementById('progressTimer');
  const step2 = document.getElementById('step2');

  if (step2) step2.classList.add('hidden');
  if (progressSection) progressSection.classList.remove('hidden');

  if (progressList) {
    progressList.innerHTML = '';
    progressStartTime = Date.now();

    for (const stage of PROGRESS_STAGES) {
      const li = document.createElement('li');
      li.id = `progress-${stage.id}`;
      li.className = 'progress-item';
      li.innerHTML = `<span class="progress-dot"></span><span>${escapeHtml(stage.label)}</span>`;
      progressList.appendChild(li);
    }
  }

  const progressNote = document.getElementById('progressNote');
  if (progressTimer) {
    progressTimer.textContent = '0s';
    progressInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - progressStartTime) / 1000);
      progressTimer.textContent = `${elapsed}s`;
      if (progressNote && elapsed >= 30) {
        progressNote.textContent =
          'Still working. Large workbooks can take up to a minute on the free server.';
      } else if (progressNote && elapsed >= 10) {
        progressNote.textContent =
          'Still working. This small server converts one file at a time, so if someone else is converting right now, yours starts as soon as theirs finishes.';
      }
    }, 250);
  }

  activateProgressStage('converting');
}

function activateProgressStage(stageId) {
  let found = false;
  for (const stage of PROGRESS_STAGES) {
    const li = document.getElementById(`progress-${stage.id}`);
    if (!li) continue;

    if (stage.id === stageId) {
      li.classList.add('progress-item--active');
      li.classList.remove('progress-item--complete');
      found = true;
    } else if (!found) {
      li.classList.remove('progress-item--active');
      li.classList.add('progress-item--complete');
    } else {
      li.classList.remove('progress-item--active', 'progress-item--complete');
    }
  }
}

function hideProgress() {
  const progressSection = document.getElementById('progressSection');
  if (progressSection) progressSection.classList.add('hidden');
  if (progressInterval) {
    clearInterval(progressInterval);
    progressInterval = null;
  }
}

// Reanimate button (recovers automatically if the server restarted)
function showReanimateError(message) {
  let box = document.getElementById('reanimateError');
  if (!box && !message) return;
  if (!box && reanimateBtn) {
    box = el('div', 'error-message');
    box.id = 'reanimateError';
    box.setAttribute('role', 'alert');
    reanimateBtn.insertAdjacentElement('afterend', box);
  }
  if (box) {
    box.textContent = message;
    box.classList.toggle('hidden', !message);
  }
}

function resetReanimateButton() {
  reanimateBtn.disabled = false;
  reanimateBtn.textContent = 'Convert and check';
}

const reanimateBtn = document.getElementById('reanimateBtn');
if (reanimateBtn) {
  reanimateBtn.addEventListener('click', async () => {
    reanimateBtn.disabled = true;
    reanimateBtn.textContent = 'Converting…';
    showReanimateError('');
    showProgress();

    try {
      const res = await withRecovery(postReanimate);
      hideProgress();

      if (!res.ok) {
        setStep(2);
        const body = await res
          .clone()
          .json()
          .catch(() => ({}));
        showReanimateError(
          body.error ? messageFor(body.error) : 'The conversion failed. Please try again.',
        );
        resetReanimateButton();
        return;
      }

      const result = await res.json();
      currentResult = result;
      generatedCode = result.code;
      showResults(result);
      showExplanation(result);
      populateHealthCheck(result);
      populateHowWeChecked(result);
      showCalculator();
      setStep(3);
      resetReanimateButton();

      if (checkDeveloperMode()) {
        switchToDeveloperTab();
      }

      const step3 = document.getElementById('step3');
      if (step3) step3.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch {
      hideProgress();
      setStep(2);
      showReanimateError(ERROR_MESSAGES.SERVER_WAKING);
      resetReanimateButton();
    }
  });
}

// Show explanation tab content - Non-technical friendly
function showExplanation(result) {
  const overviewEl = document.getElementById('explanationOverview');
  const inputsOutputsEl = document.getElementById('inputsOutputsPanel');
  const resultsEl = document.getElementById('explanationResults');
  const stepsEl = document.getElementById('explanationSteps');
  const stepsSectionEl = document.getElementById('stepsSection');

  if (!result.explanation) {
    if (overviewEl) overviewEl.textContent = 'Formula explanation is being generated...';
    return;
  }

  const { overview, inputs, results, steps } = result.explanation;

  // Overview
  if (overviewEl) {
    overviewEl.textContent = overview;
  }

  // Build "What you type in → What it works out" panel
  if (inputsOutputsEl) {
    inputsOutputsEl.innerHTML = '';

    const panel = document.createElement('div');
    panel.className = 'io-panel';

    // Left side: What you type in
    const inputSide = document.createElement('div');
    inputSide.className = 'io-panel__side io-panel__inputs';
    inputSide.innerHTML = '<h4>What you type in</h4>';

    // Show settings
    if (inputs.settings && inputs.settings.length > 0) {
      const settingsLabel = document.createElement('div');
      settingsLabel.className = 'io-panel__group-label';
      settingsLabel.textContent = `${inputs.settings.length} settings`;
      inputSide.appendChild(settingsLabel);

      for (const setting of inputs.settings.slice(0, 10)) {
        const item = document.createElement('div');
        item.className = 'io-panel__item';
        const fromSummary = currentAnalysis?.summary?.settings?.find(
          (x) => x.cell === setting.cell,
        );
        item.textContent =
          fromSummary?.label || formatFriendlyLabel(setting.label) || `Cell ${setting.cell}`;
        inputSide.appendChild(item);
      }
      if (inputs.settings.length > 10) {
        const more = document.createElement('div');
        more.className = 'io-panel__more';
        more.textContent = `+ ${inputs.settings.length - 10} more`;
        inputSide.appendChild(more);
      }
    }

    // Show table inputs
    if (inputs.tableInputs && inputs.tableInputs.length > 0) {
      for (const table of inputs.tableInputs) {
        const tableLabel = document.createElement('div');
        tableLabel.className = 'io-panel__group-label';
        tableLabel.textContent = `${table.tableName}: ${plural(table.rows ?? table.count, 'row')}`;
        inputSide.appendChild(tableLabel);
      }
    }

    panel.appendChild(inputSide);

    // Arrow
    const arrow = document.createElement('div');
    arrow.className = 'io-panel__arrow';
    arrow.innerHTML = '→';
    panel.appendChild(arrow);

    // Right side: What it works out
    const outputSide = document.createElement('div');
    outputSide.className = 'io-panel__side io-panel__outputs';
    outputSide.innerHTML = '<h4>What it works out</h4>';

    // Count main results vs per-row calculations
    const mainResults = results.filter((r) => r.isOutput);
    const perRowSteps = steps.filter((s) => s.explanation && s.explanation.startsWith('For each'));

    if (mainResults.length > 0) {
      const resultsLabel = document.createElement('div');
      resultsLabel.className = 'io-panel__group-label';
      resultsLabel.textContent = `${mainResults.length} results`;
      outputSide.appendChild(resultsLabel);

      for (const r of mainResults.slice(0, 10)) {
        const item = document.createElement('div');
        item.className = 'io-panel__item';
        item.textContent = formatFriendlyLabel(r.label) || r.cell;
        outputSide.appendChild(item);
      }
      if (mainResults.length > 10) {
        const more = document.createElement('div');
        more.className = 'io-panel__more';
        more.textContent = `+ ${mainResults.length - 10} more`;
        outputSide.appendChild(more);
      }
    }

    if (perRowSteps.length > 0) {
      const perRowLabel = document.createElement('div');
      perRowLabel.className = 'io-panel__group-label';
      const entity = perRowSteps[0]?.perRow?.entity || 'row';
      perRowLabel.textContent = `${plural(perRowSteps.length, 'value')} worked out for each ${entity}`;
      outputSide.appendChild(perRowLabel);
    }

    panel.appendChild(outputSide);
    inputsOutputsEl.appendChild(panel);
  }

  // Main results - only top-level (outputs not referenced by other formulas)
  if (resultsEl) {
    resultsEl.innerHTML = '';

    // Filter to true top-level results
    const topLevelResults = results.filter((r) => r.isOutput);

    for (const item of topLevelResults) {
      const card = document.createElement('div');
      card.className = 'explanation-card';

      const header = document.createElement('div');
      header.className = 'explanation-card__header';

      const labelDiv = document.createElement('div');
      const label = document.createElement('div');
      label.className = 'explanation-card__label';
      label.textContent = formatFriendlyLabel(item.label) || item.cell;
      labelDiv.appendChild(label);

      const valueDiv = document.createElement('div');
      valueDiv.className = 'explanation-card__value';
      valueDiv.textContent = item.value;

      header.appendChild(labelDiv);
      header.appendChild(valueDiv);
      card.appendChild(header);

      // Plain English explanation (without label prefix since it's in the header)
      const text = document.createElement('p');
      text.className = 'explanation-card__text';
      // Remove the "Label = " prefix if present
      let explanation = item.explanation;
      if (explanation.includes(' = ')) {
        explanation = explanation.split(' = ').slice(1).join(' = ');
      }
      text.textContent = capitalizeFirst(explanation);
      card.appendChild(text);

      // Formula (hidden by default)
      const formulaToggle = document.createElement('button');
      formulaToggle.className = 'link-btn';
      formulaToggle.type = 'button';
      formulaToggle.textContent = 'Show formula';

      const formulaDiv = document.createElement('div');
      formulaDiv.className = 'explanation-card__formula hidden';
      formulaDiv.textContent = item.formula;

      formulaToggle.addEventListener('click', () => {
        formulaDiv.classList.toggle('hidden');
        formulaToggle.textContent = formulaDiv.classList.contains('hidden')
          ? 'Show formula'
          : 'Hide formula';
      });

      card.appendChild(formulaToggle);
      card.appendChild(formulaDiv);

      resultsEl.appendChild(card);
    }
  }

  // Steps - group repeated patterns into single "For each" lines
  if (stepsEl && stepsSectionEl) {
    // Filter to unique step patterns (already grouped in backend)
    const uniqueSteps = [];
    const seenPatterns = new Set();

    for (const step of steps) {
      // Skip if this is a duplicate pattern
      const pattern = step.explanation.replace(/\([^)]+\)/g, '(...)');
      if (seenPatterns.has(pattern)) continue;
      seenPatterns.add(pattern);
      uniqueSteps.push(step);
    }

    if (uniqueSteps.length > 0) {
      stepsSectionEl.classList.remove('hidden');
      stepsEl.innerHTML = '';

      for (const step of uniqueSteps) {
        const div = document.createElement('div');
        div.className = 'step-item';

        // Clean up the explanation - format nicely
        let explanation = step.explanation;

        // Remove excessive detail from "For each" lines
        if (explanation.startsWith('For each')) {
          // Keep just "For each X: ..." not all the IDs
          const match = explanation.match(/^For each ([^(]+)\([^)]+\): (.+)$/);
          if (match) {
            explanation = `For each ${match[1].trim()}: ${match[2]}`;
          }
        }

        div.innerHTML = `
          <span class="step-item__text">${escapeHtml(capitalizeFirst(explanation))}</span>
        `;
        stepsEl.appendChild(div);
      }
    } else {
      stepsSectionEl.classList.add('hidden');
    }
  }
}

// Capitalize first letter
function capitalizeFirst(str) {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// Show calculator tab content - Non-technical friendly
function showCalculator() {
  const container = document.getElementById('calculatorInputs');
  const outputsContainer = document.getElementById('calculatorOutputs');
  if (!container || !currentAnalysis) return;

  container.innerHTML = '';
  if (outputsContainer) outputsContainer.innerHTML = '';
  previousOutputs = null;

  // Separate settings from table inputs using the server summary
  const summarySettings = currentAnalysis.summary?.settings || [];
  const settingsIds = new Set(summarySettings.map((s) => s.cell));
  const settingByCell = new Map(summarySettings.map((s) => [s.cell, s]));

  const settingsInputs = [];
  const tableInputs = [];

  for (const input of currentAnalysis.inputs) {
    const id = input.id || input.cell;
    if (settingsIds.has(id) || settingsIds.has(input.cell)) {
      settingsInputs.push(input);
    } else {
      tableInputs.push(input);
    }
  }

  // Show settings section
  if (settingsInputs.length > 0) {
    const settingsSection = document.createElement('div');
    settingsSection.className = 'calculator-section';

    const settingsHeader = document.createElement('h3');
    settingsHeader.className = 'calculator-section__title';
    settingsHeader.textContent = 'Settings';
    settingsSection.appendChild(settingsHeader);

    const settingsGrid = document.createElement('div');
    settingsGrid.className = 'calculator-inputs__grid';

    for (const input of settingsInputs) {
      const div = createCalculatorInput(input, settingByCell.get(input.cell));
      settingsGrid.appendChild(div);
    }

    settingsSection.appendChild(settingsGrid);
    container.appendChild(settingsSection);
  }

  // Show table inputs section (collapsed)
  if (tableInputs.length > 0) {
    const tableSection = document.createElement('div');
    tableSection.className = 'calculator-section expandable';

    // Find table names from explanation
    const tableInfo = currentAnalysis.summary?.tables || [];
    let tableSummary = '';
    if (tableInfo.length > 0) {
      tableSummary = tableInfo.map((t) => `${t.sheet} table: ${plural(t.rows, 'row')}`).join(', ');
    } else {
      tableSummary = `${tableInputs.length} table values`;
    }

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'expandable__toggle';
    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.innerHTML = `<span class="expandable__icon">+</span> ${escapeHtml(tableSummary)} <span class="expandable__action">(show/edit)</span>`;
    tableSection.appendChild(toggleBtn);

    const contentDiv = document.createElement('div');
    contentDiv.className = 'expandable__content';

    const tableGrid = document.createElement('div');
    tableGrid.className = 'calculator-inputs__grid';

    for (const input of tableInputs) {
      const div = createCalculatorInput(input);
      tableGrid.appendChild(div);
    }

    contentDiv.appendChild(tableGrid);
    tableSection.appendChild(contentDiv);
    container.appendChild(tableSection);

    toggleBtn.addEventListener('click', () => {
      const isOpen = tableSection.classList.contains('expandable--open');
      tableSection.classList.toggle('expandable--open', !isOpen);
      toggleBtn.setAttribute('aria-expanded', !isOpen);
      const actionSpan = toggleBtn.querySelector('.expandable__action');
      const iconSpan = toggleBtn.querySelector('.expandable__icon');
      if (actionSpan) actionSpan.textContent = isOpen ? '(show/edit)' : '(hide)';
      if (iconSpan) iconSpan.textContent = isOpen ? '+' : '−';
    });
  }

  // Show results section
  showCalculatorResults();
}

// Show calculator results (the outputs)
function showCalculatorResults() {
  const outputsContainer = document.getElementById('calculatorOutputs');
  if (!outputsContainer || !currentResult) return;

  outputsContainer.classList.remove('hidden');
  outputsContainer.innerHTML = '';

  const header = document.createElement('h3');
  header.className = 'calculator-section__title';
  header.textContent = 'Results';
  outputsContainer.appendChild(header);

  // Get top-level results from explanation
  const results = currentResult.explanation?.results || [];
  const topLevelResults = results.filter((r) => r.isOutput);

  for (const result of topLevelResults) {
    const outputInfo = currentAnalysis.outputs.find((o) => o.cell === result.cell);

    const div = document.createElement('div');
    div.className = 'calculator-output';
    div.dataset.cell = result.cell;
    if (outputInfo?.id) div.dataset.id = outputInfo.id;

    const label = document.createElement('div');
    label.className = 'calculator-output__label';
    label.textContent =
      formatFriendlyLabel(result.label) || formatFriendlyLabel(outputInfo?.label) || result.cell;

    const valueEl = document.createElement('div');
    valueEl.className = 'calculator-output__value';
    valueEl.textContent = result.value;

    div.appendChild(label);
    div.appendChild(valueEl);
    outputsContainer.appendChild(div);
  }
}

// Create a single calculator input element
function createCalculatorInput(input, setting) {
  const div = document.createElement('div');
  div.className = 'calculator-input';

  const label = document.createElement('label');
  label.className = 'calculator-input__label';
  label.textContent = formatFriendlyLabel(input.label) || input.id || input.cell;
  label.htmlFor = `calc-input-${input.id || input.cell}`;

  const fieldDiv = document.createElement('div');
  fieldDiv.className = 'calculator-input__field';

  const inputEl = document.createElement('input');
  inputEl.id = `calc-input-${input.id || input.cell}`;
  inputEl.name = input.id || input.cell;
  inputEl.dataset.id = input.id || input.cell;

  // Dates get a date picker (only when the cell is formatted as a date)
  if (setting?.kind === 'date' && typeof input.value === 'number') {
    inputEl.type = 'date';
    // Convert serial to date string
    const date = new Date((input.value - 25569) * 86400 * 1000);
    inputEl.value = date.toISOString().split('T')[0];
  } else if (typeof input.value === 'number') {
    inputEl.type = 'number';
    inputEl.step = 'any';
    inputEl.value = input.value;
  } else {
    inputEl.type = 'text';
    if (input.value !== undefined && input.value !== null) {
      inputEl.value = String(input.value);
    }
  }

  if (setting?.label) label.textContent = setting.label;
  inputEl.setAttribute('aria-label', label.textContent);

  fieldDiv.appendChild(inputEl);
  div.appendChild(label);
  div.appendChild(fieldDiv);
  return div;
}

// Show results (developer tab)
function showVerdict(result) {
  const verdict = document.getElementById('verdict');
  const title = document.getElementById('verdictTitle');
  if (!verdict || !title) return;
  const unsupported = currentAnalysis?.unsupported || [];
  const allMatched = result.proof.reproduced.cells === result.proof.reproduced.of;
  const bolt =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2 4 13.5h6.5L9.5 22 20 9.5h-6.5L13.5 2Z" fill="currentColor"/></svg>';
  if (unsupported.length === 0 && allMatched) {
    verdict.classList.remove('verdict--warn');
    title.innerHTML = `${bolt}<span>It's alive!</span>`;
    return;
  }
  verdict.classList.add('verdict--warn');
  const fns = (currentAnalysis?.functions || []).filter((f) => !f.supported).map((f) => f.name);
  const cells = unsupported.slice(0, 3).map((u) => u.cell);
  const more = unsupported.length > 3 ? ` and ${unsupported.length - 3} more` : '';
  const named = fns.length > 0 ? fns.join(', ') : 'Some formulas';
  if ((result.proof.breakdown?.supported ?? result.proof.reproduced.cells) === 0) {
    title.textContent = `Nothing could be converted. ${named} ${fns.length === 1 ? "isn't" : "aren't"} supported yet (${cells.join(', ')}${more}).`;
  } else if (unsupported.length > 0) {
    title.textContent = `Mostly converted. ${named} ${fns.length === 1 ? "isn't" : "aren't"} supported yet (${cells.join(', ')}${more}).`;
  } else {
    title.textContent = 'Converted, but some cells did not match Excel. See the details below.';
  }
}

function setPrintHeader() {
  const printHeader = document.querySelector('.print-filename');
  if (!printHeader) return;
  const date = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  printHeader.textContent = `Reanimator report · ${currentAnalysis?.fileName || 'Spreadsheet'} · ${date}`;
}

const startOverBtn = document.getElementById('startOverBtn');
if (startOverBtn) {
  startOverBtn.addEventListener('click', () => {
    window.location.href = checkDeveloperMode() ? '/app?mode=developer' : '/app';
  });
}

function showResults(result) {
  showVerdict(result);
  setPrintHeader();
  // Summary
  const summaryEl = document.getElementById('summaryText');
  if (summaryEl) {
    if (result.summary) {
      summaryEl.textContent = result.summary;
    } else {
      const { reproduced, scenario } = result.proof;
      let summaryText = `Reproduced ${reproduced.cells} of ${reproduced.of} formula cells against the values Excel saved in your file.`;
      if (scenario) {
        const disagreed = scenario.cellsChecked - scenario.cellsAgreed;
        summaryText += ` ${scenario.scenarios} scenarios checked${disagreed > 0 ? ` (${scenario.cellsAgreed} of ${scenario.cellsChecked} agreed)` : ', all agreed'}.`;
      }
      summaryEl.textContent = summaryText;
    }
  }

  // Health findings
  const errorsSection = document.getElementById('errorsSection');
  const errorsContainer = document.getElementById('errorsContainer');
  if (errorsSection && errorsContainer) {
    if (result.health.findings.length > 0) {
      errorsSection.classList.remove('hidden');
      errorsContainer.innerHTML = '';
      for (const finding of result.health.findings) {
        const div = document.createElement('div');
        div.className = 'finding';

        const title = document.createElement('div');
        title.style.fontWeight = '600';
        title.style.marginBottom = 'var(--space-xs)';
        title.textContent = formatFindingTitle(finding);
        div.appendChild(title);

        const text = document.createElement('div');
        text.textContent = formatFindingPlainEnglish(finding);
        div.appendChild(text);

        const cell = document.createElement('div');
        cell.className = 'finding__cell';
        cell.style.marginTop = 'var(--space-xs)';
        cell.textContent = finding.cell;
        div.appendChild(cell);

        errorsContainer.appendChild(div);
      }
    } else {
      errorsSection.classList.add('hidden');
    }
  }

  // Code preview - show first 40 lines
  const codeContent = document.getElementById('codeContent');
  const codeToggle = document.getElementById('codeToggle');
  const curlExample = document.getElementById('curlExample');

  // Fetch the code from download endpoint or generate it
  if (codeContent && result.generated) {
    // Show placeholder while loading
    codeContent.textContent = 'Loading generated code...';

    // Fetch the zip and extract model.ts
    apiFetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/download`)
      .then((res) => {
        if (!res.ok) throw new Error('download failed');
        return res.blob();
      })
      .then(async (blob) => {
        const JSZip = window.JSZip;
        if (!JSZip) {
          codeContent.textContent = '// Code preview requires JSZip library';
          return;
        }
        const zip = await JSZip.loadAsync(blob);
        const modelTs = zip.file('model.ts');
        if (modelTs) {
          const code = await modelTs.async('string');
          generatedCode = code;
          const lines = code.split('\n');
          const previewLines = 40;
          const preview = lines.slice(0, previewLines).join('\n');
          codeContent.textContent = preview;

          if (codeToggle) {
            codeToggle.innerHTML = '';
            if (lines.length > previewLines) {
              const toggleBtn = document.createElement('button');
              toggleBtn.className = 'btn btn--ghost';
              toggleBtn.textContent = `Show all (${lines.length} lines)`;
              toggleBtn.dataset.expanded = 'false';

              toggleBtn.addEventListener('click', () => {
                if (toggleBtn.dataset.expanded === 'false') {
                  codeContent.textContent = code;
                  toggleBtn.textContent = 'Show less';
                  toggleBtn.dataset.expanded = 'true';
                } else {
                  codeContent.textContent = preview;
                  toggleBtn.textContent = `Show all (${lines.length} lines)`;
                  toggleBtn.dataset.expanded = 'false';
                }
              });

              codeToggle.appendChild(toggleBtn);
            }
          }
        }
      })
      .catch(() => {
        codeContent.textContent = '// Unable to load code preview';
      });
  }

  // Show curl example
  if (curlExample && currentAnalysis) {
    const inputNames = currentAnalysis.inputs
      .slice(0, 3)
      .map((i) => `"${i.id}": ${typeof i.value === 'string' ? `"${i.value}"` : i.value}`)
      .join(', ');

    curlExample.textContent = `curl -X POST ${window.location.origin}/v1/analyses/${currentAnalysisId}/compute \\
  -H "Content-Type: application/json" \\
  -d '{"inputs": {${inputNames}}}'`;
  }

  // Proof details
  const proofCachedEl = document.getElementById('proofCached');
  const proofScenariosEl = document.getElementById('proofScenarios');
  const proofDetailsEl = document.getElementById('proofDetails');

  if (proofCachedEl) {
    proofCachedEl.textContent = `${result.proof.reproduced.cells.toLocaleString('en-US')} of ${result.proof.reproduced.of.toLocaleString('en-US')}`;
  }

  if (proofScenariosEl && result.proof.scenario) {
    proofScenariosEl.textContent = result.proof.scenario.scenarios.toLocaleString('en-US');
  }

  if (proofDetailsEl) {
    let details = [];
    if (result.proof.reproduced.cells === result.proof.reproduced.of) {
      details.push("All formula cells match Excel's saved values.");
    } else {
      const missed = result.proof.reproduced.of - result.proof.reproduced.cells;
      details.push(`${missed} cell(s) did not match cached values.`);
    }
    if (result.proof.scenario) {
      if (result.proof.scenario.cellsAgreed === result.proof.scenario.cellsChecked) {
        details.push('All scenario checks agreed with the independent engine.');
      } else {
        const disagreed = result.proof.scenario.cellsChecked - result.proof.scenario.cellsAgreed;
        details.push(`${disagreed} scenario check(s) disagreed.`);
      }
    }
    proofDetailsEl.textContent = details.join(' ');
  }

  // Not reproduced
  const notCheckedSection = document.getElementById('notCheckedSection');
  const notCheckedList = document.getElementById('notCheckedList');
  if (
    notCheckedSection &&
    notCheckedList &&
    result.notReproduced &&
    result.notReproduced.length > 0
  ) {
    notCheckedSection.classList.remove('hidden');
    notCheckedList.innerHTML = result.notReproduced
      .map((item) => `<div><code>${escapeHtml(item.cell)}</code>: ${escapeHtml(item.reason)}</div>`)
      .join('');
  }

  // Unsupported
  const unsupportedSection = document.getElementById('unsupportedSection');
  const unsupportedList = document.getElementById('unsupportedList');
  if (
    unsupportedSection &&
    unsupportedList &&
    currentAnalysis.unsupported &&
    currentAnalysis.unsupported.length > 0
  ) {
    unsupportedSection.classList.remove('hidden');
    unsupportedList.innerHTML = currentAnalysis.unsupported
      .map((item) => `<div><code>${escapeHtml(item.cell)}</code>: ${escapeHtml(item.reason)}</div>`)
      .join('');
  }
}

// Format finding title
function formatFindingTitle(finding) {
  switch (finding.rule) {
    case 'HARDCODED_CONSTANT':
      return 'Hard-coded constant';
    case 'CIRCULAR_REF':
      return 'Circular reference';
    case 'VOLATILE_FUNCTION':
      return 'Volatile function';
    default:
      return 'Potential issue';
  }
}

// Format finding in plain English
function formatFindingPlainEnglish(finding) {
  const { rule, details, message } = finding;

  switch (rule) {
    case 'HARDCODED_CONSTANT':
      if (details && details.constant !== undefined && details.nearbyRef) {
        return `${details.constant} is typed into this formula, while the formulas next to it use ${details.nearbyRef}. If it should follow ${details.nearbyRef}, it won't update when ${details.nearbyRef} changes.`;
      }
      return message || 'Contains a hardcoded constant that may need to be a cell reference.';

    case 'CIRCULAR_REF':
      return 'This formula references itself directly or indirectly.';

    case 'VOLATILE_FUNCTION':
      return 'Uses a function that may change each time the spreadsheet recalculates.';

    default:
      return message || 'Potential issue detected.';
  }
}

// Copy code button
const copyCodeBtn = document.getElementById('copyCodeBtn');
if (copyCodeBtn) {
  copyCodeBtn.addEventListener('click', async () => {
    if (!generatedCode) return;

    try {
      await navigator.clipboard.writeText(generatedCode);
      copyCodeBtn.textContent = 'Copied!';
      setTimeout(() => {
        copyCodeBtn.textContent = 'Copy';
      }, 2000);
    } catch {
      copyCodeBtn.textContent = 'Copy failed: select the code instead';
    }
  });
}

// Download button (recovers automatically if the server restarted)
const downloadBtn = document.getElementById('downloadBtn');
if (downloadBtn) {
  downloadBtn.addEventListener('click', async () => {
    try {
      const res = await withRecovery(
        () => apiFetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/download`),
        { needsResult: true },
      );
      if (!res.ok) {
        const code = await errorCode(res);
        showError(
          document.getElementById('downloadError'),
          code || 'Download failed. Please try again.',
        );
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${currentAnalysis.fileName.replace(/\.xlsx?$/i, '')}-reanimated.zip`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      showError(document.getElementById('downloadError'), 'Download failed. Please try again.');
    }
  });
}

// Compute button with debounce and auto-retry on 404
let computeDebounce = null;
const computeBtn = document.getElementById('computeBtn');
if (computeBtn) {
  computeBtn.addEventListener('click', () => {
    if (computeDebounce) clearTimeout(computeDebounce);
    computeDebounce = setTimeout(doCompute, 300);
  });
}

async function doCompute() {
  const computeError = document.getElementById('computeError');
  if (computeError) computeError.classList.add('hidden');

  const inputs = {};
  for (const input of currentAnalysis.inputs) {
    const inputEl = document.querySelector(`input[data-id="${input.id || input.cell}"]`);
    if (inputEl && inputEl.value !== '') {
      const id = input.id || input.cell;
      let val = inputEl.value;

      // Convert date inputs back to serial
      if (inputEl.type === 'date' && val) {
        const date = new Date(val);
        val = Math.floor(date.getTime() / 86400000) + 25569;
      } else if (inputEl.type === 'number' && val.trim() !== '' && !Number.isNaN(Number(val))) {
        val = Number(val);
      }

      inputs[id] = val;
    }
  }

  try {
    const res = await withRecovery(
      () =>
        apiFetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/compute`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ inputs }),
        }),
      { needsResult: true },
    );

    if (!res.ok) {
      showError(computeError, (await errorCode(res)) || 'COMPUTATION_ERROR');
      return;
    }

    const result = await res.json();
    showOutputs(result.outputs);
  } catch {
    showError(computeError, 'Network error or server unavailable');
  }
}

// Show outputs with change highlighting
function showOutputs(outputs) {
  const container = document.getElementById('calculatorOutputs');
  if (!container) return;

  container.classList.remove('hidden');

  // Update existing output elements
  for (const [key, value] of Object.entries(outputs)) {
    const outputDiv = container.querySelector(`[data-id="${CSS.escape(key)}"]`);
    if (outputDiv) {
      const valueEl = outputDiv.querySelector('.calculator-output__value');
      if (valueEl) {
        const formattedValue = formatDisplayValue(value, outputFormat(outputDiv.dataset.cell));
        const prevValue = valueEl.textContent;

        if (prevValue !== formattedValue) {
          valueEl.textContent = formattedValue;
          valueEl.classList.add('calculator-output__value--changed');

          // Show "was X" indicator
          let wasEl = outputDiv.querySelector('.calculator-output__was');
          if (!wasEl) {
            wasEl = document.createElement('div');
            wasEl.className = 'calculator-output__was';
            outputDiv.appendChild(wasEl);
          }
          wasEl.textContent = `was ${prevValue}`;
        }
      }
    }
  }

  previousOutputs = { ...outputs };
}

// Expandable sections
document.querySelectorAll('.expandable__toggle').forEach((toggle) => {
  toggle.addEventListener('click', () => {
    const expandable = toggle.parentElement;
    const isOpen = expandable.classList.contains('expandable--open');
    expandable.classList.toggle('expandable--open', !isOpen);
    toggle.setAttribute('aria-expanded', !isOpen);
  });
});

// Save as PDF button
const savePdfBtn = document.getElementById('savePdfBtn');
if (savePdfBtn) {
  savePdfBtn.addEventListener('click', () => {
    // Open expandable sections before printing
    document.querySelectorAll('.expandable').forEach((exp) => {
      exp.classList.add('expandable--open');
    });
    window.print();
  });
}

// Check for developer mode from URL
function checkDeveloperMode() {
  const params = new URLSearchParams(window.location.search);
  return params.get('mode') === 'developer';
}

// Switch to developer tab after results
function switchToDeveloperTab() {
  const devTab = document.querySelector('[data-tab="developer"]');
  if (devTab) {
    devTab.click();
  }
}

// Escape HTML
function escapeHtml(str) {
  if (typeof str !== 'string') return str;
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Populate health check section for PDF
function populateHealthCheck(result) {
  const container = document.getElementById('healthCheckContent');
  if (!container) return;

  container.innerHTML = '';

  if (result.health && result.health.findings && result.health.findings.length > 0) {
    for (const finding of result.health.findings) {
      const item = document.createElement('div');
      item.className = 'health-item health-item--warning';
      const head = el('strong', '', `Worth checking: ${finding.cell}`);
      item.appendChild(head);
      item.appendChild(el('div', '', formatFindingPlainEnglish(finding)));
      item.appendChild(
        el('div', 'finding__cell', `Rule: ${formatFindingTitle(finding).toLowerCase()}`),
      );
      container.appendChild(item);
    }
  } else {
    const item = document.createElement('div');
    item.className = 'health-item health-item--ok';
    item.textContent = 'No likely errors flagged by the health check rules.';
    container.appendChild(item);
  }
}

// Populate how we checked section for PDF
function populateHowWeChecked(result) {
  const container = document.getElementById('howWeCheckedContent');
  if (!container) return;

  container.innerHTML = '';

  const summary = document.createElement('div');
  summary.className = 'proof-summary';

  // Cached value check
  const cachedItem = document.createElement('div');
  cachedItem.className = 'proof-summary__item';
  const cachedCells = result.proof?.reproduced?.cells || 0;
  const cachedOf = result.proof?.reproduced?.of || 0;
  cachedItem.innerHTML = `
    <div class="proof-summary__label">Matched Excel's saved values</div>
    <div class="proof-summary__value">${cachedCells.toLocaleString('en-US')} of ${cachedOf.toLocaleString('en-US')} cells</div>
  `;
  summary.appendChild(cachedItem);

  // Scenario check
  if (result.proof?.scenario) {
    const scenarioItem = document.createElement('div');
    scenarioItem.className = 'proof-summary__item';
    const agreed = result.proof.scenario.cellsAgreed || 0;
    const checked = result.proof.scenario.cellsChecked || 0;
    const scenarios = result.proof.scenario.scenarios || 0;
    scenarioItem.innerHTML = `
      <div class="proof-summary__label">Agreed with independent engine</div>
      <div class="proof-summary__value">${agreed.toLocaleString('en-US')} of ${checked.toLocaleString('en-US')} checks (${scenarios} scenarios)</div>
    `;
    summary.appendChild(scenarioItem);
  }

  container.appendChild(summary);

  // Not checked cells
  if (result.notReproduced && result.notReproduced.length > 0) {
    const notChecked = document.createElement('div');
    notChecked.className = 'mt-md';
    notChecked.innerHTML = `
      <p class="text-muted" style="font-size: var(--text-sm);">
        <strong>Not independently checked:</strong> ${result.notReproduced.map((c) => escapeHtml(c.cell)).join(', ')}
      </p>
    `;
    container.appendChild(notChecked);
  }
}

// Initialize
setupTabs();
setStep(1);

// Show this server's limits on the upload screen (numbers come from the server)
(function showLimits() {
  const note = document.getElementById('limitsNote');
  if (!note) return;
  note.textContent = '';
  note.append('This free demo server runs on a small machine. It handles workbooks up to ');
  const parts = [
    `${n(LIMITS.maxUploadMb)} MB`,
    `${n(LIMITS.maxFormulaCells)} formulas`,
    `${n(LIMITS.maxFilledCells)} filled cells`,
    `${n(LIMITS.maxSheets)} sheets`,
  ];
  parts.forEach((p, i) => {
    note.appendChild(el('strong', '', p));
    note.append(i < parts.length - 2 ? ', ' : i === parts.length - 2 ? ' and ' : '');
  });
  note.append(', one conversion at a time. Bigger workbooks work when you ');
  const a = el('a', '', 'run Reanimator yourself');
  a.href = REPO_URL;
  note.appendChild(a);
  note.append(" (it's open source).");
})();
