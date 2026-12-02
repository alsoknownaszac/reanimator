/**
 * Reanimator web client
 */

// API base (empty for same-origin)
const API_BASE = '';

// State
let currentAnalysisId = null;
let currentAnalysis = null;
let generatedCode = null;
let previousOutputs = null;

// Error messages
const ERROR_MESSAGES = {
  FILE_MISSING: 'No file provided',
  FILE_TOO_LARGE:
    'File exceeds 10 MB limit. Reanimator is open source—run it yourself for larger workbooks.',
  UNSUPPORTED_FILE_TYPE: 'File type not supported (use .xlsx or .xls)',
  WORKBOOK_UNREADABLE: 'Failed to parse spreadsheet. Make sure it is a valid Excel file.',
  NO_FORMULAS: 'Spreadsheet contains no formulas. Upload a file with formulas to convert.',
  ANALYSIS_NOT_FOUND: 'Analysis not found. Try uploading again.',
  INVALID_CELL_REF: 'Invalid cell reference',
  NOTHING_TO_GENERATE: 'Nothing to generate',
  NOT_REANIMATED: 'Analysis not reanimated yet',
  INVALID_INPUT: 'Invalid input',
  PROOF_TIMEOUT: 'Computation exceeded timeout',
  COMPUTATION_ERROR: 'Failed to compute outputs',
  RATE_LIMITED: 'Too many requests. Please wait a moment and try again.',
  WORKBOOK_TOO_COMPLEX:
    'This workbook is too complex for the demo server (over 1,000 formulas). Reanimator is open source—run it yourself for larger workbooks.',
  SERVER_BUSY: 'Server is busy. Please try again in a moment.',
};

// Sample descriptions
const SAMPLE_INFO = {
  'GOLD-01-pricing.xlsx': { title: 'Pricing', desc: 'Product pricing with discounts' },
  'GOLD-02-loan.xlsx': { title: 'Loan', desc: 'Loan amount with PMT calculation' },
  'GOLD-03-payroll.xlsx': { title: 'Payroll', desc: 'Employee hours and pay' },
  'GOLD-04-errors.xlsx': { title: 'Planted Error', desc: 'Demonstrates error detection' },
  'GOLD-06-modern.xlsx': { title: 'Sales Commission', desc: 'XLOOKUP and modern functions' },
  'GOLD-07-schedule.xlsx': { title: 'Loan Schedule', desc: 'Amortization with 30 rows' },
};

// Progress stages
const PROGRESS_STAGES = [
  { id: 'reading', label: 'Reading workbook' },
  { id: 'analyzing', label: 'Finding inputs and results' },
  { id: 'generating', label: 'Generating code' },
  { id: 'checking', label: "Checking against Excel's saved values" },
  { id: 'scenarios', label: 'Running what-if scenarios' },
  { id: 'packaging', label: 'Packaging' },
];

// Cold-start check
(async function checkHealth() {
  const banner = document.getElementById('wakeupBanner');
  if (!banner) return;

  const startTime = Date.now();

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

    await fetch(`${API_BASE}/health/live`, { signal: controller.signal });
    clearTimeout(timeout);
  } catch {
    // Server didn't respond within 3 seconds - show wake-up banner
    banner.classList.remove('hidden');

    // Poll until live
    const pollInterval = setInterval(async () => {
      try {
        await fetch(`${API_BASE}/health/live`);
        clearInterval(pollInterval);
        banner.classList.add('hidden');
      } catch {
        // Keep polling
      }

      // Give up after 90 seconds
      if (Date.now() - startTime > 90000) {
        clearInterval(pollInterval);
        banner.innerHTML = '<span>Server is taking longer than expected. Please refresh.</span>';
      }
    }, 5000);
  }
})();

// Check for sample in URL query string
(function checkSampleParam() {
  const params = new URLSearchParams(window.location.search);
  const sample = params.get('sample');
  if (sample && SAMPLE_INFO[sample]) {
    // Auto-load sample after a brief delay to let the page render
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
  // Update step bar
  document.querySelectorAll('.step-bar__item').forEach((item) => {
    const itemStep = parseInt(item.dataset.step, 10);
    item.classList.remove('step-bar__item--active', 'step-bar__item--complete');
    if (itemStep < stepNumber) {
      item.classList.add('step-bar__item--complete');
    } else if (itemStep === stepNumber) {
      item.classList.add('step-bar__item--active');
    }
  });

  // Show/hide sections
  const step1 = document.getElementById('step1');
  const step2 = document.getElementById('step2');
  const step3 = document.getElementById('step3');
  const progressSection = document.getElementById('progressSection');

  if (step1) step1.classList.toggle('hidden', stepNumber !== 1);
  if (step2) step2.classList.toggle('hidden', stepNumber !== 2);
  if (step3) step3.classList.toggle('hidden', stepNumber !== 3);
  if (progressSection) progressSection.classList.add('hidden');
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

  // Disable all sample buttons
  const buttons = sampleCards ? sampleCards.querySelectorAll('.sample-card') : [];
  buttons.forEach((b) => (b.disabled = true));

  try {
    const res = await fetch(`${API_BASE}/samples/${sample}`);
    if (!res.ok) {
      showError(uploadError, 'Sample file not found');
      return;
    }

    const blob = await res.blob();
    const file = new File([blob], sample, { type: blob.type });
    await handleFile(file);
  } catch (_err) {
    showError(uploadError, 'Failed to load sample');
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

// Handle file upload
async function handleFile(file) {
  if (uploadError) uploadError.classList.add('hidden');
  if (dropZone) dropZone.classList.add('loading');

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await fetch(`${API_BASE}/v1/analyses`, {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      const error = await res.json();
      showError(uploadError, error.error.code);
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

    // Scroll to step 2
    const step2 = document.getElementById('step2');
    if (step2) step2.scrollIntoView({ behavior: 'smooth' });
  } catch (_err) {
    showError(uploadError, 'Network error or server unavailable');
  } finally {
    if (dropZone) dropZone.classList.remove('loading');
  }
}

// Show error
function showError(element, codeOrMessage) {
  if (!element) return;
  const message = ERROR_MESSAGES[codeOrMessage] || codeOrMessage;
  element.textContent = message;
  element.classList.remove('hidden');
}

// Format input/output name with cell address
function formatDisplayName(item) {
  const cell = item.cell;
  const id = item.id || cell.replace('!', '_');

  if (item.label) {
    const displayLabel = item.label.replace(/_/g, ' ');
    return `${displayLabel} (${cell})`;
  }
  return `${id} (${cell})`;
}

// Format value for display
function formatValue(value) {
  if (value === undefined || value === null) return '(empty)';
  if (typeof value === 'number') {
    if (Number.isInteger(value)) return String(value);
    const formatted = value.toPrecision(6);
    return parseFloat(formatted).toString();
  }
  return String(value);
}

// Show analysis
function showAnalysis(analysis) {
  const fileNameEl = document.getElementById('fileName');
  const sheetCountEl = document.getElementById('sheetCount');
  const formulaCellsEl = document.getElementById('formulaCells');
  const supportedCountEl = document.getElementById('supportedCount');
  const unsupportedCountEl = document.getElementById('unsupportedCount');

  if (fileNameEl) fileNameEl.textContent = analysis.fileName;
  if (sheetCountEl) sheetCountEl.textContent = analysis.sheets.length;
  if (formulaCellsEl) formulaCellsEl.textContent = analysis.formulaCells;

  const supported = analysis.formulaCells - analysis.unsupported.length;
  if (supportedCountEl) supportedCountEl.textContent = supported;
  if (unsupportedCountEl) unsupportedCountEl.textContent = analysis.unsupported.length;

  // Functions breakdown
  const functionsSection = document.getElementById('functionsSection');
  const supportedFunctionsEl = document.getElementById('supportedFunctions');
  const unsupportedFunctionsEl = document.getElementById('unsupportedFunctions');

  if (analysis.functions && analysis.functions.length > 0 && functionsSection) {
    functionsSection.classList.remove('hidden');

    const supportedFns = analysis.functions.filter((f) => f.supported);
    const unsupportedFns = analysis.functions.filter((f) => !f.supported);

    if (supportedFunctionsEl) {
      if (supportedFns.length > 0) {
        supportedFunctionsEl.innerHTML = `
          <div class="functions-list">
            ${supportedFns.map((f) => `<code>${escapeHtml(f.name)} (${f.cells})</code>`).join('')}
          </div>
        `;
      } else {
        supportedFunctionsEl.innerHTML = '';
      }
    }

    if (unsupportedFunctionsEl) {
      if (unsupportedFns.length > 0) {
        unsupportedFunctionsEl.innerHTML = `
          <p class="text-muted mb-sm" style="font-size: var(--text-sm); color: var(--warning-border);">
            Unsupported (will be skipped):
          </p>
          <div class="functions-list">
            ${unsupportedFns.map((f) => `<code style="border-color: var(--warning-border);">${escapeHtml(f.name)} (${f.cells})</code>`).join('')}
          </div>
        `;
      } else {
        unsupportedFunctionsEl.innerHTML = '';
      }
    }
  }

  // Inputs table
  const inputsTableBody = document.querySelector('#inputsTable tbody');
  if (inputsTableBody) {
    inputsTableBody.innerHTML = '';
    for (const input of analysis.inputs) {
      const row = inputsTableBody.insertRow();

      const cellTd = row.insertCell();
      const cellCode = document.createElement('code');
      cellCode.textContent = input.cell;
      cellTd.appendChild(cellCode);

      const nameTd = row.insertCell();
      nameTd.textContent = input.id || input.cell.replace('!', '_');

      const valueTd = row.insertCell();
      valueTd.textContent = formatValue(input.value);
      if (input.value === undefined || input.value === null) {
        valueTd.style.color = 'var(--text-secondary)';
      }
    }
  }

  // Outputs table
  const outputsTableBody = document.querySelector('#outputsTable tbody');
  if (outputsTableBody) {
    outputsTableBody.innerHTML = '';
    for (const output of analysis.outputs) {
      const row = outputsTableBody.insertRow();

      const cellTd = row.insertCell();
      const cellCode = document.createElement('code');
      cellCode.textContent = output.cell;
      cellTd.appendChild(cellCode);

      const nameTd = row.insertCell();
      nameTd.textContent = output.id || output.cell.replace('!', '_');

      const valueTd = row.insertCell();
      valueTd.textContent = formatValue(output.value);
      valueTd.style.fontFamily = "'SF Mono', monospace";
      valueTd.style.color = 'var(--accent)';
    }
  }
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

  if (progressTimer) {
    progressInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - progressStartTime) / 1000);
      progressTimer.textContent = `${elapsed}s`;
    }, 100);
  }

  activateProgressStage('reading');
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

// Reanimate button
const reanimateBtn = document.getElementById('reanimateBtn');
if (reanimateBtn) {
  reanimateBtn.addEventListener('click', async () => {
    reanimateBtn.disabled = true;
    reanimateBtn.innerHTML = '<span class="spinner"></span> Converting...';

    showProgress();

    // Simulate progress stages
    setTimeout(() => activateProgressStage('analyzing'), 500);
    setTimeout(() => activateProgressStage('generating'), 1500);
    setTimeout(() => activateProgressStage('checking'), 2500);
    setTimeout(() => activateProgressStage('scenarios'), 4000);

    try {
      const res = await fetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/reanimate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarios: 100 }),
      });

      hideProgress();

      if (!res.ok) {
        const error = await res.json();
        setStep(2);
        alert(ERROR_MESSAGES[error.error.code] || error.error.message);
        reanimateBtn.disabled = false;
        reanimateBtn.innerHTML = '<span class="nav__bolt">⚡</span> Convert and check';
        return;
      }

      const result = await res.json();
      generatedCode = result.code;
      showResults(result);
      showTryItLive();
      setStep(3);

      const step3 = document.getElementById('step3');
      if (step3) step3.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (_err) {
      hideProgress();
      setStep(2);
      alert('Network error or server unavailable');
      reanimateBtn.disabled = false;
      reanimateBtn.innerHTML = '<span class="nav__bolt">⚡</span> Convert and check';
    }
  });
}

// Show results
function showResults(result) {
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

  // "It's alive!" message
  const aliveEl = document.getElementById('aliveMessage');
  if (aliveEl) {
    if (
      result.proof.reproduced.cells === result.proof.reproduced.of &&
      result.proof.reproduced.cells > 0
    ) {
      aliveEl.classList.remove('hidden');
    } else {
      aliveEl.classList.add('hidden');
    }
  }

  // Health findings (likely errors)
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

  // Code preview
  const codeContent = document.getElementById('codeContent');
  const codeToggle = document.getElementById('codeToggle');
  if (codeContent && result.code) {
    const lines = result.code.split('\n');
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
            codeContent.textContent = result.code;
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

  // Proof details
  const proofCachedEl = document.getElementById('proofCached');
  const proofScenariosEl = document.getElementById('proofScenarios');
  const proofDetailsEl = document.getElementById('proofDetails');

  if (proofCachedEl) {
    proofCachedEl.textContent = `${result.proof.reproduced.cells}/${result.proof.reproduced.of}`;
  }

  if (proofScenariosEl && result.proof.scenario) {
    proofScenariosEl.textContent = `${result.proof.scenario.scenarios}`;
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
      return 'Hardcoded constant';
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
        return `Uses ${details.constant} directly, while nearby formulas use ${details.nearbyRef}. Consider whether this should reference ${details.nearbyRef}.`;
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
      alert('Failed to copy to clipboard');
    }
  });
}

// Download button
const downloadBtn = document.getElementById('downloadBtn');
if (downloadBtn) {
  downloadBtn.addEventListener('click', () => {
    const link = document.createElement('a');
    link.href = `${API_BASE}/v1/analyses/${currentAnalysisId}/download`;
    link.download = `${currentAnalysis.fileName.replace(/\.xlsx?$/i, '')}-reanimated.zip`;
    link.click();
  });
}

// Try it live
function showTryItLive() {
  const form = document.getElementById('inputsForm');
  if (!form || !currentAnalysis) return;

  form.innerHTML = '';
  previousOutputs = null;

  for (const input of currentAnalysis.inputs) {
    const div = document.createElement('div');
    div.className = 'form-group';
    div.style.display = 'flex';
    div.style.gap = 'var(--space-md)';
    div.style.alignItems = 'center';

    const label = document.createElement('label');
    label.className = 'form-label';
    label.style.flex = '1';
    label.style.marginBottom = '0';
    label.textContent = formatDisplayName(input);
    label.htmlFor = `input-${input.id || input.cell}`;

    const inputEl = document.createElement('input');
    inputEl.className = 'form-input';
    inputEl.style.flex = '1';
    inputEl.id = `input-${input.id || input.cell}`;
    inputEl.type = input.type === 'number' || input.type === 'date' ? 'number' : 'text';
    inputEl.name = input.id || input.cell;
    inputEl.dataset.id = input.id || input.cell;

    if (input.value !== undefined && input.value !== null) {
      inputEl.value = formatValue(input.value);
    }
    inputEl.placeholder = input.cell;
    inputEl.setAttribute('aria-label', formatDisplayName(input));

    if (inputEl.type === 'number') {
      inputEl.step = 'any';
    }

    div.appendChild(label);
    div.appendChild(inputEl);
    form.appendChild(div);
  }
}

// Compute button with debounce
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
      const val = inputEl.value;
      inputs[id] = inputEl.type === 'number' && !isNaN(parseFloat(val)) ? parseFloat(val) : val;
    }
  }

  try {
    const res = await fetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/compute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inputs }),
    });

    if (!res.ok) {
      const error = await res.json();
      showError(computeError, error.error.code);
      return;
    }

    const result = await res.json();
    showOutputs(result.outputs);
  } catch (_err) {
    showError(computeError, 'Network error or server unavailable');
  }
}

// Show outputs with change highlighting
function showOutputs(outputs) {
  const container = document.getElementById('outputsContainer');
  if (!container) return;

  container.classList.remove('hidden');
  container.innerHTML = '';

  for (const [key, value] of Object.entries(outputs)) {
    const div = document.createElement('div');
    div.className = 'output-item';

    const outputInfo = currentAnalysis.outputs.find((o) => o.id === key || o.cell === key);

    const label = document.createElement('span');
    label.className = 'output-item__label';
    label.textContent = outputInfo ? formatDisplayName(outputInfo) : key;

    const valueContainer = document.createElement('span');
    valueContainer.className = 'output-item__value';

    const formattedValue = formatOutputValue(value);

    if (typeof value === 'object' && value !== null && 'error' in value) {
      valueContainer.textContent = value.error;
      valueContainer.style.color = 'var(--error-text)';
    } else {
      valueContainer.textContent = formattedValue;

      // Check if value changed
      if (previousOutputs && previousOutputs[key] !== undefined) {
        const prevValue = formatOutputValue(previousOutputs[key]);
        if (prevValue !== formattedValue) {
          valueContainer.classList.add('output-item__value--changed');
          valueContainer.style.background = 'var(--success-bg)';
          valueContainer.style.padding = '0 var(--space-xs)';
          valueContainer.style.borderRadius = 'var(--radius-sm)';

          const originalSpan = document.createElement('span');
          originalSpan.className = 'output-item__original';
          originalSpan.textContent = prevValue;
          valueContainer.appendChild(originalSpan);
        }
      }
    }

    div.appendChild(label);
    div.appendChild(valueContainer);
    container.appendChild(div);
  }

  previousOutputs = { ...outputs };
}

// Format output value
function formatOutputValue(value) {
  if (typeof value !== 'number') return String(value);
  if (Number.isInteger(value)) return value.toLocaleString();
  if (Math.abs(value) >= 0.01) {
    return value.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  return value.toExponential(2);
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

// Initialize step
setStep(1);
