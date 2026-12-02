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
  FILE_TOO_LARGE:
    'File exceeds 10 MB limit. Reanimator is open source. Run it yourself for larger workbooks: https://github.com/alsoknownaszac/reanimator',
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
  WORKBOOK_TOO_COMPLEX:
    'This workbook is too complex for the free service. Reanimator is open source. Run it yourself for larger workbooks: https://github.com/alsoknownaszac/reanimator',
};

// Sample button labels
const SAMPLE_LABELS = {
  'GOLD-01-pricing.xlsx': 'Pricing',
  'GOLD-02-loan.xlsx': 'Loan',
  'GOLD-03-payroll.xlsx': 'Payroll',
  'GOLD-04-errors.xlsx': 'Planted Error',
  'GOLD-06-modern.xlsx': 'Sales Commission',
  'GOLD-07-schedule.xlsx': 'Loan Schedule',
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
    const originalText = btn.textContent;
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
      btn.textContent = SAMPLE_LABELS[sample] || originalText;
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
    const p = dropZone.querySelector('p');
    if (p) p.textContent = `✓ ${file.name} uploaded`;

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

// Format input/output name with cell address
function formatName(item) {
  const name = item.label || item.id || item.cell;
  const cell = item.cell;
  if (item.label && item.id) {
    return `${item.id} (${cell})`;
  }
  return name;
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

    // Name: show the ID which is the readable name
    const nameCell = row.insertCell();
    const nameSpan = document.createElement('span');
    nameSpan.textContent = input.id || input.cell.replace('!', '_');
    nameCell.appendChild(nameSpan);

    // Value: show actual value, not "-"
    const valueCell = row.insertCell();
    if (input.value !== undefined && input.value !== null) {
      valueCell.textContent = formatInputValue(input.value);
    } else {
      valueCell.textContent = '(empty)';
      valueCell.style.color = 'var(--text-secondary)';
    }
  }

  // Outputs list
  const outputsList = document.getElementById('outputsList');
  outputsList.innerHTML = '';
  for (const output of analysis.outputs) {
    const li = document.createElement('li');
    const nameSpan = document.createElement('span');
    nameSpan.style.fontWeight = '500';
    nameSpan.textContent = output.id || output.cell.replace('!', '_');
    li.appendChild(nameSpan);

    if (output.label) {
      const labelSpan = document.createElement('span');
      labelSpan.style.color = 'var(--text-secondary)';
      labelSpan.textContent = ` — ${output.label.replace(/_/g, ' ')}`;
      li.appendChild(labelSpan);
    }

    const cellSpan = document.createElement('code');
    cellSpan.style.marginLeft = '0.5rem';
    cellSpan.style.fontSize = '0.8rem';
    cellSpan.style.color = 'var(--text-secondary)';
    cellSpan.textContent = `(${output.cell})`;
    li.appendChild(cellSpan);

    li.style.padding = '0.5rem 0';
    li.style.borderBottom = '1px solid var(--border)';
    outputsList.appendChild(li);
  }

  // Scroll to analysis
  document.getElementById('analysisSection').scrollIntoView({ behavior: 'smooth' });
}

// Progress UI
let progressInterval = null;
let progressStartTime = null;

function showProgress() {
  const progressSection = document.getElementById('progressSection');
  const progressList = document.getElementById('progressList');
  const progressTimer = document.getElementById('progressTimer');

  progressSection.classList.remove('hidden');
  progressList.innerHTML = '';
  progressStartTime = Date.now();

  // Create progress items
  for (const stage of PROGRESS_STAGES) {
    const li = document.createElement('li');
    li.id = `progress-${stage.id}`;
    li.className = 'progress-item';
    li.innerHTML = `<span class="progress-dot"></span><span class="progress-label">${stage.label}</span>`;
    progressList.appendChild(li);
  }

  // Start timer
  progressInterval = setInterval(() => {
    const elapsed = Math.floor((Date.now() - progressStartTime) / 1000);
    progressTimer.textContent = `${elapsed}s`;
  }, 100);

  // Activate first stage
  activateProgressStage('reading');
}

function activateProgressStage(stageId) {
  // Mark previous stages as complete
  let found = false;
  for (const stage of PROGRESS_STAGES) {
    const li = document.getElementById(`progress-${stage.id}`);
    if (!li) continue;

    if (stage.id === stageId) {
      li.classList.add('active');
      li.classList.remove('complete');
      found = true;
    } else if (!found) {
      li.classList.remove('active');
      li.classList.add('complete');
    } else {
      li.classList.remove('active', 'complete');
    }
  }
}

function hideProgress() {
  const progressSection = document.getElementById('progressSection');
  progressSection.classList.add('hidden');
  if (progressInterval) {
    clearInterval(progressInterval);
    progressInterval = null;
  }
}

// Reanimate button
document.getElementById('reanimateBtn').addEventListener('click', async () => {
  const btn = document.getElementById('reanimateBtn');
  btn.disabled = true;
  btn.textContent = 'Reanimating...';

  // Show progress
  showProgress();

  // Simulate progress stages (actual timing depends on server)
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
    hideProgress();
    alert('Network error or server unavailable');
    btn.disabled = false;
    btn.textContent = 'Reanimate';
  }
});

// Show results
function showResults(result) {
  document.getElementById('resultsSection').classList.remove('hidden');

  // Plain-English summary (new primary display)
  const summaryEl = document.getElementById('summaryText');
  if (result.summary) {
    summaryEl.textContent = result.summary;
  } else {
    // Fallback to old format
    const { reproduced, scenario } = result.proof;
    let summaryText = `Reproduced ${reproduced.cells} of ${reproduced.of} formula cells against the values Excel saved in your file.`;
    if (scenario) {
      const disagreed = scenario.cellsChecked - scenario.cellsAgreed;
      summaryText += ` ${scenario.scenarios} scenarios checked${disagreed > 0 ? ` (${scenario.cellsAgreed} of ${scenario.cellsChecked} agreed)` : ', all agreed'}.`;
    }
    summaryEl.textContent = summaryText;
  }

  // Show "It's alive!" if all matched
  const aliveEl = document.getElementById('aliveMessage');
  if (
    result.proof.reproduced.cells === result.proof.reproduced.of &&
    result.proof.reproduced.cells > 0
  ) {
    aliveEl.classList.remove('hidden');
  } else {
    aliveEl.classList.add('hidden');
  }

  // Health findings (likely errors) - display in plain English
  if (result.health.findings.length > 0) {
    document.getElementById('errorsList').classList.remove('hidden');
    const container = document.getElementById('errorsContainer');
    container.innerHTML = '';
    for (const finding of result.health.findings) {
      const div = document.createElement('div');
      div.className = 'finding';

      // Convert to plain English based on rule
      const plainText = formatFindingPlainEnglish(finding);

      const cellSpan = document.createElement('span');
      cellSpan.className = 'finding-cell';
      cellSpan.textContent = finding.cell;
      div.appendChild(cellSpan);
      div.appendChild(document.createTextNode(': '));
      div.appendChild(document.createTextNode(plainText));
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

  // Code preview - show first 40 lines with toggle
  if (result.code) {
    const lines = result.code.split('\n');
    const previewLines = 40;
    const preview = lines.slice(0, previewLines).join('\n');
    const codeContent = document.getElementById('codeContent');
    codeContent.textContent = preview;

    // Add "Show all" toggle if there are more lines
    const toggleContainer = document.getElementById('codeToggleContainer');
    if (toggleContainer) {
      toggleContainer.remove();
    }

    if (lines.length > previewLines) {
      const container = document.createElement('div');
      container.id = 'codeToggleContainer';
      container.style.marginTop = '0.5rem';
      container.style.textAlign = 'center';

      const toggleBtn = document.createElement('button');
      toggleBtn.className = 'btn-secondary';
      toggleBtn.style.padding = '0.4rem 0.8rem';
      toggleBtn.style.fontSize = '0.8rem';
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

      container.appendChild(toggleBtn);
      document.getElementById('codePreview').appendChild(container);
    }
  }
}

// Format finding in plain English
function formatFindingPlainEnglish(finding) {
  const { rule, cell, message, details } = finding;

  switch (rule) {
    case 'HARDCODED_CONSTANT':
      // "Typed-in number: EdgeCases!C3 uses 10 directly, while the formulas next to it use B1. Check whether it should reference B1."
      if (details && details.constant !== undefined && details.nearbyRef) {
        return `Typed-in number: uses ${details.constant} directly, while the formulas next to it use ${details.nearbyRef}. Check whether it should reference ${details.nearbyRef}.`;
      }
      return message || 'Contains a hardcoded constant that may need to be a cell reference.';

    case 'CIRCULAR_REF':
      return 'Circular reference detected. This formula references itself directly or indirectly.';

    case 'VOLATILE_FUNCTION':
      return `Uses a volatile function that may change each time the spreadsheet recalculates.`;

    default:
      return message || 'Potential issue detected.';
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
    // Show readable name with cell address: "Widget price (PriceList!B2)"
    const displayName = formatDisplayName(input);
    label.textContent = displayName;
    label.htmlFor = `input-${input.id || input.cell}`;

    const inputEl = document.createElement('input');
    inputEl.id = `input-${input.id || input.cell}`;
    inputEl.type = input.type === 'number' || input.type === 'date' ? 'number' : 'text';
    inputEl.name = input.id || input.cell;
    inputEl.dataset.id = input.id || input.cell;

    // Prefill with current value from workbook
    if (input.value !== undefined && input.value !== null) {
      inputEl.value = formatInputValue(input.value);
    }

    inputEl.placeholder = input.cell;
    inputEl.setAttribute('aria-label', displayName);

    // Handle number formatting
    if (inputEl.type === 'number') {
      inputEl.step = 'any'; // Allow decimals
    }

    div.appendChild(label);
    div.appendChild(inputEl);
    form.appendChild(div);
  }
}

// Format display name: "Widget price (PriceList!B2)" or "widget_price (PriceList!B2)"
function formatDisplayName(item) {
  const cell = item.cell;
  const id = item.id || cell.replace('!', '_');

  // If there's a label, use it; otherwise use the id
  if (item.label) {
    // Convert label to title case for display
    const displayLabel = item.label.replace(/_/g, ' ');
    return `${displayLabel} (${cell})`;
  }

  // Use the ID as-is with cell reference
  return `${id} (${cell})`;
}

// Format input value for display
function formatInputValue(value) {
  if (typeof value === 'number') {
    // Format numbers sensibly - avoid unnecessary decimals
    if (Number.isInteger(value)) {
      return String(value);
    }
    // For decimals, show up to 6 significant digits
    const formatted = value.toPrecision(6);
    // Remove trailing zeros after decimal
    return parseFloat(formatted).toString();
  }
  return String(value);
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

    // Find the output info to get label and cell
    const outputInfo = currentAnalysis.outputs.find((o) => o.id === key || o.cell === key);

    const label = document.createElement('span');
    label.className = 'output-label';

    // Format: "Widget total (Invoice!E2)" or just the key with cell
    if (outputInfo) {
      label.textContent = formatDisplayName(outputInfo);
    } else {
      label.textContent = key;
    }

    const val = document.createElement('span');
    val.className = 'output-value';

    if (typeof value === 'object' && value !== null && 'error' in value) {
      val.textContent = value.error;
      val.style.color = 'var(--error-text)';
    } else if (typeof value === 'number') {
      // Format numbers sensibly
      val.textContent = formatOutputValue(value);
    } else {
      val.textContent = String(value);
    }

    div.appendChild(label);
    div.appendChild(val);
    container.appendChild(div);
  }
}

// Format output value for display
function formatOutputValue(value) {
  if (typeof value !== 'number') return String(value);

  // For whole numbers, show as-is
  if (Number.isInteger(value)) {
    return value.toLocaleString();
  }

  // For money-like values (2 decimals), format nicely
  if (Math.abs(value) >= 0.01) {
    return value.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  // For very small numbers, use scientific notation
  return value.toExponential(2);
}
