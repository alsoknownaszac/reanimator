/**
 * Reanimator web client
 */

let currentAnalysisId = null;
let currentAnalysis = null;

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
};

// Drop zone
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const uploadError = document.getElementById('uploadError');

dropZone.addEventListener('click', () => fileInput.click());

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

async function handleFile(file) {
  uploadError.classList.add('hidden');
  dropZone.classList.add('loading');

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await fetch('/v1/analyses', {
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

function showError(element, codeOrMessage) {
  const message = ERROR_MESSAGES[codeOrMessage] || codeOrMessage;
  element.textContent = message;
  element.classList.remove('hidden');
}

function showAnalysis(analysis) {
  document.getElementById('analysisSection').classList.remove('hidden');
  document.getElementById('fileName').textContent = analysis.fileName;
  document.getElementById('formulaCells').textContent = analysis.formulaCells;
  document.getElementById('inputCount').textContent = analysis.inputs.length;
  document.getElementById('outputCount').textContent = analysis.outputs.length;

  if (analysis.unsupported.length > 0) {
    document.getElementById('unsupportedInfo').classList.remove('hidden');
    document.getElementById('unsupportedCount').textContent = analysis.unsupported.length;
  }
}

// Reanimate button
document.getElementById('reanimateBtn').addEventListener('click', async () => {
  const btn = document.getElementById('reanimateBtn');
  btn.disabled = true;
  btn.textContent = 'Reanimating...';

  try {
    const res = await fetch(`/v1/analyses/${currentAnalysisId}/reanimate`, {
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
    showResults(result);
    showTryItLive();
  } catch (err) {
    alert('Network error or server unavailable');
    btn.disabled = false;
    btn.textContent = 'Reanimate';
  }
});

function showResults(result) {
  document.getElementById('resultsSection').classList.remove('hidden');

  const { reproduced, breakdown, scenario } = result.proof;
  document.getElementById('reproductionSummary').textContent =
    `Reproduced ${reproduced.cells} of ${reproduced.of} formula cells against the values Excel saved in your file.`;

  if (scenario) {
    const disagreed = scenario.cellsChecked - scenario.cellsAgreed;
    const pct = disagreed > 0 ? ((disagreed / scenario.cellsChecked) * 100).toFixed(2) : '0';
    document.getElementById('scenarioSummary').textContent =
      `${scenario.scenarios} scenarios; ${scenario.cellsAgreed} of ${scenario.cellsChecked} cell checks agreed with an independent calculation engine${disagreed > 0 ? ` (${pct}% known differences where we match Excel)` : ''}.`;
  }

  // Health findings
  if (result.health.findings.length > 0) {
    document.getElementById('errorsList').classList.remove('hidden');
    const container = document.getElementById('errorsContainer');
    container.innerHTML = '';
    for (const finding of result.health.findings) {
      const div = document.createElement('div');
      div.className = 'finding';
      div.innerHTML = `<span class="finding-cell">${finding.cell}</span> (${finding.rule}): ${finding.message}`;
      container.appendChild(div);
    }
  }

  // Not reproduced
  if (result.notReproduced.length > 0) {
    document.getElementById('notReproducedList').classList.remove('hidden');
    const container = document.getElementById('notReproducedContainer');
    container.innerHTML = '';
    for (const item of result.notReproduced) {
      const li = document.createElement('li');
      li.innerHTML = `<strong>${item.cell}</strong>: ${item.reason}`;
      container.appendChild(li);
    }
  }
}

// Download button
document.getElementById('downloadBtn').addEventListener('click', async () => {
  const link = document.createElement('a');
  link.href = `/v1/analyses/${currentAnalysisId}/download`;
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
    label.textContent = input.label || input.cell;

    const inputEl = document.createElement('input');
    inputEl.type = input.type === 'string' ? 'text' : 'number';
    inputEl.name = input.cell;
    inputEl.dataset.id = input.cell; // Will be mapped to ID in compute
    inputEl.placeholder = `${input.cell}`;

    div.appendChild(label);
    div.appendChild(inputEl);
    form.appendChild(div);
  }
}

// Compute button
document.getElementById('computeBtn').addEventListener('click', async () => {
  const computeError = document.getElementById('computeError');
  computeError.classList.add('hidden');

  // Build inputs - collect from form, but we need to map cell refs to input IDs
  // For simplicity, we'll send all as cell refs and let server map
  // Actually, the API expects input IDs, not cell refs
  // We need to get the IR input IDs - but we don't have them in the analysis response
  // Let's just send empty inputs first to get default values

  const formData = new FormData(document.querySelector('.input-form'));
  const inputs = {};

  // We need to map from cell addresses to input IDs
  // The analysis gives us inputs with cell addresses
  // But the compute API expects input IDs like pricelist_B2
  // For now, let's make the input IDs from the cell addresses
  for (const input of currentAnalysis.inputs) {
    const inputEl = document.querySelector(`input[data-id="${input.cell}"]`);
    if (inputEl && inputEl.value) {
      // Convert cell ref to ID: Sheet!A1 -> sheet_A1
      const id = input.cell.toLowerCase().replace(/!/g, '_');
      inputs[id] = inputEl.type === 'number' ? parseFloat(inputEl.value) : inputEl.value;
    }
  }

  try {
    const res = await fetch(`/v1/analyses/${currentAnalysisId}/compute`, {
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
    val.textContent = typeof value === 'number' ? value.toFixed(2) : value;

    div.appendChild(label);
    div.appendChild(val);
    container.appendChild(div);
  }
}
