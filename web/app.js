/**
 * Reanimator web client
 */

// API base (empty for same-origin)
const API_BASE = '';

// State
let currentAnalysisId = null;
let currentAnalysis = null;
let generatedCode = null;

// Error messages
const ERROR_MESSAGES = {
  FILE_MISSING: 'No file provided',
  FILE_TOO_LARGE: 'File exceeds 10 MB limit',
  UNSUPPORTED_FILE_TYPE: 'File type not supported (use .xlsx or .xls)',
  WORKBOOK_UNREADABLE: 'Failed to parse spreadsheet',
  NO_FORMULAS: 'Spreadsheet contains no formulas',
  ANALYSIS_NOT_FOUND: 'Analysis not found',
  INVALID_CELL_REF: 'Invalid cell reference',
  NOTHING_TO_GENERATE: 'Nothing to generate',
  NOT_REANIMATED: 'Analysis not reanimated yet',
  INVALID_INPUT: 'Invalid input',
  PROOF_TIMEOUT: 'Computation exceeded timeout',
  COMPUTATION_ERROR: 'Failed to compute outputs',
  RATE_LIMITED: 'Too many requests, please wait',
};

// Cold-start check
(async function checkHealth() {
  const banner = document.getElementById('wakeupBanner');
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
        banner.innerHTML =
          '<span>Server is taking longer than expected. Please refresh the page.</span>';
      }
    }, 5000);
  }
})();

// DOM elements
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const uploadError = document.getElementById('uploadError');
const sampleBtns = document.querySelectorAll('.sample-btn');

// File upload: drop zone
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

fileInput.addEventListener('change', (e) => {
  if (e.target.files.length > 0) {
    handleFile(e.target.files[0]);
  }
});

// Sample files
sampleBtns.forEach((btn) => {
  btn.addEventListener('click', async () => {
    const sample = btn.dataset.sample;
    uploadError.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = 'Loading...';

    try {
      const res = await fetch(`${API_BASE}/samples/${sample}`);
      if (!res.ok) {
        showError(uploadError, 'Sample file not found');
        return;
      }

      const blob = await res.blob();
      const file = new File([blob], sample, { type: blob.type });
      await handleFile(file);
    } catch (err) {
      showError(uploadError, 'Failed to load sample');
    } finally {
      btn.disabled = false;
      btn.textContent = btn.dataset.sample.includes('pricing')
        ? 'Pricing'
        : btn.dataset.sample.includes('loan')
          ? 'Loan'
          : btn.dataset.sample.includes('payroll')
            ? 'Payroll'
            : 'Planted Error';
    }
  });
});

// Handle file upload
async function handleFile(file) {
  uploadError.classList.add('hidden');
  dropZone.classList.add('loading');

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

    dropZone.classList.add('has-file');
    dropZone.innerHTML = `<p>✓ ${file.name} uploaded</p>`;

    showAnalysis(analysis);
  } catch (err) {
    showError(uploadError, 'Network error or server unavailable');
  } finally {
    dropZone.classList.remove('loading');
  }
}

// Show error
function showError(element, codeOrMessage) {
  const message = ERROR_MESSAGES[codeOrMessage] || codeOrMessage;
  element.textContent = message;
  element.classList.remove('hidden');
}

// Show analysis
function showAnalysis(analysis) {
  document.getElementById('analysisSection').classList.remove('hidden');
  document.getElementById('fileName').textContent = analysis.fileName;
  document.getElementById('sheetCount').textContent = analysis.sheets.length;
  document.getElementById('formulaCells').textContent = analysis.formulaCells;

  const supported = analysis.formulaCells - analysis.unsupported.length;
  document.getElementById('supportedCount').textContent = supported;
  document.getElementById('unsupportedCount').textContent = analysis.unsupported.length;

  // Inputs table
  const inputsTableBody = document.querySelector('#inputsTable tbody');
  inputsTableBody.innerHTML = '';
  for (const input of analysis.inputs) {
    const row = inputsTableBody.insertRow();
    const cellCode = document.createElement('code');
    cellCode.textContent = input.cell;
    row.insertCell().appendChild(cellCode);
    row.insertCell().textContent = input.label || '-';
    row.insertCell().textContent = input.value !== undefined ? String(input.value) : '-';
  }

  // Outputs list
  const outputsList = document.getElementById('outputsList');
  outputsList.innerHTML = '';
  for (const output of analysis.outputs) {
    const li = document.createElement('li');
    const cellCode = document.createElement('code');
    cellCode.textContent = output.cell;
    li.appendChild(cellCode);
    li.appendChild(document.createTextNode(': '));
    li.appendChild(document.createTextNode(output.formula));
    li.style.padding = '0.5rem 0';
    li.style.borderBottom = `1px solid var(--border)`;
    outputsList.appendChild(li);
  }

  // Scroll to analysis
  document.getElementById('analysisSection').scrollIntoView({ behavior: 'smooth' });
}

// Reanimate button
document.getElementById('reanimateBtn').addEventListener('click', async () => {
  const btn = document.getElementById('reanimateBtn');
  btn.disabled = true;
  btn.textContent = 'Reanimating...';

  try {
    const res = await fetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/reanimate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarios: 100 }),
    });

    if (!res.ok) {
      const error = await res.json();
      alert(ERROR_MESSAGES[error.error.code] || error.error.message);
      btn.disabled = false;
      btn.textContent = 'Reanimate';
      return;
    }

    const result = await res.json();
    generatedCode = result.code;
    showResults(result);
    showTryItLive();

    document
      .getElementById('resultsSection')
      .scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    alert('Network error or server unavailable');
    btn.disabled = false;
    btn.textContent = 'Reanimate';
  }
});

// Show results
function showResults(result) {
  document.getElementById('resultsSection').classList.remove('hidden');

  const { reproduced, scenario } = result.proof;

  // Main reproduction stat
  document.getElementById('reproductionSummary').textContent =
    `Reproduced ${reproduced.cells} of ${reproduced.of} formula cells against the values Excel saved in your file`;

  // Scenario stat
  if (scenario) {
    const disagreed = scenario.cellsChecked - scenario.cellsAgreed;
    let scenarioText = `${scenario.scenarios} scenarios · ${scenario.cellsAgreed} of ${scenario.cellsChecked} cell checks agreed with an independent calculation engine`;
    if (disagreed > 0) {
      scenarioText += ` (known differences where we match Excel)`;
    }
    document.getElementById('scenarioSummary').textContent = scenarioText;
  }

  // Health findings (likely errors)
  if (result.health.findings.length > 0) {
    document.getElementById('errorsList').classList.remove('hidden');
    const container = document.getElementById('errorsContainer');
    container.innerHTML = '';
    for (const finding of result.health.findings) {
      const div = document.createElement('div');
      div.className = 'finding';
      const cellSpan = document.createElement('span');
      cellSpan.className = 'finding-cell';
      cellSpan.textContent = finding.cell;
      div.appendChild(cellSpan);
      div.appendChild(document.createTextNode(` (${finding.rule}): `));
      div.appendChild(document.createTextNode(finding.message));
      container.appendChild(div);
    }
  } else {
    document.getElementById('errorsList').classList.add('hidden');
  }

  // Not reproduced
  if (result.notReproduced.length > 0) {
    document.getElementById('notReproducedList').classList.remove('hidden');
    const tbody = document.querySelector('#notReproducedTable tbody');
    tbody.innerHTML = '';
    for (const item of result.notReproduced) {
      const row = tbody.insertRow();
      const cellCode = document.createElement('code');
      cellCode.textContent = item.cell;
      row.insertCell().appendChild(cellCode);
      row.insertCell().textContent = item.reason;
    }
  } else {
    document.getElementById('notReproducedList').classList.add('hidden');
  }

  // Code preview
  if (result.code) {
    const lines = result.code.split('\n');
    const preview = lines.slice(0, 100).join('\n');
    const full = lines.length > 100 ? preview + '\n// ... (truncated)' : preview;
    document.getElementById('codeContent').textContent = full;
  }
}

// Copy code button
document.getElementById('copyCodeBtn').addEventListener('click', async () => {
  const btn = document.getElementById('copyCodeBtn');
  if (!generatedCode) return;

  try {
    await navigator.clipboard.writeText(generatedCode);
    btn.textContent = 'Copied!';
    setTimeout(() => {
      btn.textContent = 'Copy';
    }, 2000);
  } catch {
    alert('Failed to copy to clipboard');
  }
});

// Download button
document.getElementById('downloadBtn').addEventListener('click', async () => {
  const link = document.createElement('a');
  link.href = `${API_BASE}/v1/analyses/${currentAnalysisId}/download`;
  link.download = `${currentAnalysis.fileName.replace(/\.xlsx?$/i, '')}-reanimated.zip`;
  link.click();
});

// Try it live
function showTryItLive() {
  document.getElementById('tryItSection').classList.remove('hidden');

  const form = document.getElementById('inputsForm');
  form.innerHTML = '';

  for (const input of currentAnalysis.inputs) {
    const div = document.createElement('div');
    div.className = 'input-field';

    const label = document.createElement('label');
    label.textContent = input.label || input.id || input.cell;
    label.htmlFor = `input-${input.id || input.cell}`;

    const inputEl = document.createElement('input');
    inputEl.id = `input-${input.id || input.cell}`;
    inputEl.type = input.domain === 'number' || input.domain === 'date' ? 'number' : 'text';
    inputEl.name = input.id || input.cell;
    inputEl.dataset.id = input.id || input.cell;
    inputEl.value = input.value !== undefined ? String(input.value) : '';
    inputEl.placeholder = `${input.cell}`;
    inputEl.setAttribute('aria-label', label.textContent);

    div.appendChild(label);
    div.appendChild(inputEl);
    form.appendChild(div);
  }
}

// Compute button
document.getElementById('computeBtn').addEventListener('click', async () => {
  const computeError = document.getElementById('computeError');
  computeError.classList.add('hidden');

  // Build inputs from form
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
  } catch (err) {
    showError(computeError, 'Network error or server unavailable');
  }
});

// Show outputs
function showOutputs(outputs) {
  const container = document.getElementById('outputsContainer');
  container.classList.remove('hidden');
  container.innerHTML = '';

  for (const [key, value] of Object.entries(outputs)) {
    const div = document.createElement('div');
    div.className = 'output-item';

    const label = document.createElement('span');
    label.className = 'output-label';
    label.textContent = key;

    const val = document.createElement('span');
    val.className = 'output-value';

    if (typeof value === 'object' && value !== null && 'error' in value) {
      val.textContent = value.error;
      val.style.color = 'var(--error-text)';
    } else if (typeof value === 'number') {
      val.textContent = value.toFixed(2);
    } else {
      val.textContent = String(value);
    }

    div.appendChild(label);
    div.appendChild(val);
    container.appendChild(div);
  }
}
