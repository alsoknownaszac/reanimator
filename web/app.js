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
    'This file is larger than 10 MB. Reanimator is open source—you can run it yourself for larger workbooks.',
  UNSUPPORTED_FILE_TYPE:
    "This file type isn't supported. Please use .xlsx or .xls format. If this is a CSV file, CSV files only keep the numbers, not the formulas behind them—try opening it in Excel and saving as .xlsx.",
  WORKBOOK_UNREADABLE:
    "We couldn't read this spreadsheet. Make sure it's a valid Excel file and try again.",
  NO_FORMULAS:
    "This spreadsheet doesn't contain any formulas. Upload a file with formulas to convert to code.",
  ANALYSIS_NOT_FOUND: 'Analysis not found. Please try uploading again.',
  INVALID_CELL_REF: 'Invalid cell reference.',
  NOTHING_TO_GENERATE: 'Nothing to generate.',
  NOT_REANIMATED: 'Analysis not reanimated yet.',
  INVALID_INPUT: 'Invalid input value.',
  PROOF_TIMEOUT: 'The computation took too long. Try a simpler spreadsheet.',
  COMPUTATION_ERROR: 'Failed to compute outputs. Please try again.',
  RATE_LIMITED: 'Too many requests. Please wait a moment and try again.',
  WORKBOOK_TOO_COMPLEX:
    'This workbook has too many formulas for the demo server (over 1,000). Reanimator is open source—run it yourself for larger workbooks.',
  SERVER_BUSY: 'The server is busy right now. Please try again in a moment.',
  SERVER_WAKING: 'The server is waking up (free tier, may take up to a minute). Please wait…',
};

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

// Progress stages
const PROGRESS_STAGES = [
  { id: 'reading', label: 'Reading workbook' },
  { id: 'analyzing', label: 'Finding inputs and results' },
  { id: 'generating', label: 'Generating code' },
  { id: 'checking', label: "Checking against Excel's saved values" },
  { id: 'scenarios', label: 'Running what-if scenarios' },
  { id: 'packaging', label: 'Packaging' },
];

// Cold-start check - improved to dismiss banners immediately
let healthCheckInterval = null;
let serverReady = false;

async function checkServerHealth() {
  try {
    const res = await fetch(`${API_BASE}/health/ready`, {
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) {
      serverReady = true;
      hideBanners();
      if (healthCheckInterval) {
        clearInterval(healthCheckInterval);
        healthCheckInterval = null;
      }
      return true;
    }
  } catch {
    // Server not ready
  }
  return false;
}

function hideBanners() {
  const wakeupBanner = document.getElementById('wakeupBanner');
  const slowBanner = document.getElementById('slowBanner');
  if (wakeupBanner) wakeupBanner.classList.add('hidden');
  if (slowBanner) slowBanner.classList.add('hidden');
}

function showWakeupBanner() {
  const banner = document.getElementById('wakeupBanner');
  if (banner) banner.classList.remove('hidden');
}

function showSlowBanner() {
  const banner = document.getElementById('slowBanner');
  if (banner) banner.classList.remove('hidden');
}

(async function initHealthCheck() {
  const isReady = await checkServerHealth();
  if (!isReady) {
    showWakeupBanner();
    const startTime = Date.now();

    healthCheckInterval = setInterval(async () => {
      const ready = await checkServerHealth();
      if (ready) return;

      // After 30 seconds, show "taking longer" message
      if (Date.now() - startTime > 30000) {
        showSlowBanner();
      }

      // Give up after 90 seconds
      if (Date.now() - startTime > 90000) {
        clearInterval(healthCheckInterval);
        healthCheckInterval = null;
        const banner = document.getElementById('wakeupBanner');
        if (banner) {
          banner.innerHTML = '<span>Server is taking longer than expected. Please refresh.</span>';
        }
      }
    }, 3000);
  }
})();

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
function setupTabs() {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const tabId = tab.dataset.tab;

      document.querySelectorAll('.tab').forEach((t) => {
        t.classList.toggle('tab--active', t === tab);
        t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
      });

      document.querySelectorAll('.tab-content').forEach((content) => {
        const isActive = content.id === `tab-${tabId}`;
        content.classList.toggle('tab-content--active', isActive);
      });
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

  // Store file for potential re-upload
  currentFile = file;

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await fetch(`${API_BASE}/v1/analyses`, {
      method: 'POST',
      body: formData,
    });

    // Hide banners on successful request
    hideBanners();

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

    const step2 = document.getElementById('step2');
    if (step2) step2.scrollIntoView({ behavior: 'smooth' });
  } catch (_err) {
    showError(uploadError, 'Network error or server unavailable');
  } finally {
    if (dropZone) dropZone.classList.remove('loading');
  }
}

// Re-upload file and retry operation (for 404 after server restart)
async function reuploadAndRetry(operation) {
  if (!currentFile) {
    throw new Error('No file to re-upload');
  }

  // Show re-checking message
  const banner = document.getElementById('recheckBanner');
  if (banner) banner.classList.remove('hidden');

  try {
    const formData = new FormData();
    formData.append('file', currentFile);

    const res = await fetch(`${API_BASE}/v1/analyses`, {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      throw new Error('Re-upload failed');
    }

    const analysis = await res.json();
    currentAnalysisId = analysis.id;
    currentAnalysis = analysis;

    // Now retry the operation
    return await operation();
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

// Format value for display (non-technical)
function formatDisplayValue(value, format) {
  if (value === undefined || value === null) return '(blank)';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';

  if (typeof value === 'number') {
    // Check if this looks like an Excel date serial (between 1900 and 2200 as dates)
    if (value > 25569 && value < 109574 && (!format || !format.includes('%'))) {
      // Could be a date - check if format suggests date
      if (format && (format.includes('d') || format.includes('m') || format.includes('y'))) {
        return formatDateSerial(value);
      }
      // If value is > 40000, it's likely a date (after 2009)
      if (value > 40000 && value < 60000) {
        return formatDateSerial(value);
      }
    }

    // Format with currency if format suggests it
    if (format && format.includes('$')) {
      return (
        '$' + value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
      );
    }

    // Format as percentage if format suggests it
    if (format && format.includes('%')) {
      return (value * 100).toFixed(1) + '%';
    }

    // Large numbers with commas
    if (Math.abs(value) >= 1000) {
      return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
    }

    if (Number.isInteger(value)) return String(value);
    return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  return String(value);
}

// Convert Excel serial date to readable date
function formatDateSerial(serial) {
  // Excel dates: days since Dec 30, 1899
  const date = new Date((serial - 25569) * 86400 * 1000);
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

// Check if a value is likely a date serial
function isLikelyDateSerial(value) {
  return typeof value === 'number' && value > 40000 && value < 60000;
}

// Show analysis (Review step) - Non-technical friendly
function showAnalysis(analysis) {
  const fileNameEl = document.getElementById('fileName');
  const sheetCountEl = document.getElementById('sheetCount');
  const formulaCellsEl = document.getElementById('formulaCells');

  if (fileNameEl) fileNameEl.textContent = analysis.fileName;
  if (sheetCountEl) sheetCountEl.textContent = analysis.sheets.length;
  if (formulaCellsEl) formulaCellsEl.textContent = analysis.formulaCells;

  // Build the review content
  const reviewContent = document.getElementById('reviewContent');
  if (!reviewContent) return;

  reviewContent.innerHTML = '';

  // 1. Settings you can change (single-cell inputs - detect from explanation later, for now use heuristics)
  const settingsSection = document.createElement('div');
  settingsSection.className = 'review-section';

  // Detect settings vs table data by looking for patterns
  const settingsInputs = [];
  const tableInputs = new Map(); // sheet -> inputs

  for (const input of analysis.inputs) {
    const sheetName = input.cell.split('!')[0];
    // Heuristic: Settings sheet or first row of a sheet with few cells = settings
    const isSettings =
      sheetName.toLowerCase().includes('setting') ||
      sheetName.toLowerCase().includes('config') ||
      (input.label && !input.label.match(/^[A-Z]{2,}/)); // Not a lease-like ID

    if (isSettings) {
      settingsInputs.push(input);
    } else {
      if (!tableInputs.has(sheetName)) {
        tableInputs.set(sheetName, []);
      }
      tableInputs.get(sheetName).push(input);
    }
  }

  // Show settings
  if (settingsInputs.length > 0) {
    const settingsHeader = document.createElement('h3');
    settingsHeader.className = 'review-section__title';
    settingsHeader.textContent = 'Settings you can change';
    settingsSection.appendChild(settingsHeader);

    const settingsList = document.createElement('div');
    settingsList.className = 'settings-list';

    for (const input of settingsInputs) {
      const item = document.createElement('div');
      item.className = 'settings-item';

      const label = document.createElement('span');
      label.className = 'settings-item__label';
      label.textContent = formatFriendlyLabel(input.label) || input.id;

      const value = document.createElement('span');
      value.className = 'settings-item__value';
      value.textContent = formatDisplayValue(input.value);

      item.appendChild(label);
      item.appendChild(value);
      settingsList.appendChild(item);
    }

    settingsSection.appendChild(settingsList);
    reviewContent.appendChild(settingsSection);
  }

  // 2. Data tables
  if (tableInputs.size > 0) {
    const tableSection = document.createElement('div');
    tableSection.className = 'review-section';

    const tableHeader = document.createElement('h3');
    tableHeader.className = 'review-section__title';
    tableHeader.textContent = 'Data tables';
    tableSection.appendChild(tableHeader);

    for (const [sheetName, inputs] of tableInputs) {
      // Count unique rows
      const rows = new Set(inputs.map((i) => i.cell.match(/\d+$/)?.[0])).size;
      // Get column headers
      const cols = [
        ...new Set(
          inputs.map((i) => {
            const label = formatFriendlyLabel(i.label);
            if (label) {
              // Extract just the column part (after the row ID)
              const parts = label.split(' ');
              return parts.length > 1 ? parts.slice(1).join(' ') : label;
            }
            return i.cell.match(/[A-Z]+/)?.[0];
          }),
        ),
      ].slice(0, 7);

      const tableInfo = document.createElement('div');
      tableInfo.className = 'table-info';
      tableInfo.innerHTML = `
        <strong>${escapeHtml(sheetName)}</strong>: ${rows} rows × ${cols.length} columns
        <span class="text-muted">(${cols.join(', ')}${cols.length < inputs.length / rows ? ', …' : ''})</span>
      `;

      // Add "Show first 10 rows" toggle
      const toggleBtn = document.createElement('button');
      toggleBtn.className = 'btn btn--ghost btn--sm';
      toggleBtn.textContent = 'Show first 10 rows';
      toggleBtn.addEventListener('click', () => {
        const preview = tableInfo.querySelector('.table-preview');
        if (preview) {
          preview.classList.toggle('hidden');
          toggleBtn.textContent = preview.classList.contains('hidden')
            ? 'Show first 10 rows'
            : 'Hide rows';
        }
      });

      const preview = document.createElement('div');
      preview.className = 'table-preview hidden';
      // Show first 10 unique rows worth of data
      const first10 = inputs.slice(0, Math.min(50, inputs.length));
      preview.innerHTML = first10
        .map(
          (i) =>
            `<div class="table-preview__row">${escapeHtml(formatFriendlyLabel(i.label) || i.id)}: ${escapeHtml(formatDisplayValue(i.value))}</div>`,
        )
        .join('');

      tableInfo.appendChild(toggleBtn);
      tableInfo.appendChild(preview);
      tableSection.appendChild(tableInfo);
    }

    reviewContent.appendChild(tableSection);
  }

  // 3. Results
  const resultsSection = document.createElement('div');
  resultsSection.className = 'review-section';

  const resultsHeader = document.createElement('h3');
  resultsHeader.className = 'review-section__title';
  resultsHeader.textContent = 'Results';
  resultsSection.appendChild(resultsHeader);

  // Group outputs by sheet
  const outputsBySheet = new Map();
  for (const output of analysis.outputs) {
    const sheetName = output.cell.split('!')[0];
    if (!outputsBySheet.has(sheetName)) {
      outputsBySheet.set(sheetName, []);
    }
    outputsBySheet.get(sheetName).push(output);
  }

  for (const [sheetName, outputs] of outputsBySheet) {
    const resultsInfo = document.createElement('div');
    resultsInfo.className = 'results-info';

    // Check if this looks like per-row calculations (many outputs in a data sheet)
    const isPerRow = outputs.length > 20 && !sheetName.toLowerCase().includes('summary');

    if (isPerRow) {
      // Count unique formula patterns (columns)
      const cols = new Set(outputs.map((o) => o.cell.match(/[A-Z]+/)?.[0])).size;
      const rows = new Set(outputs.map((o) => o.cell.match(/\d+$/)?.[0])).size;
      resultsInfo.innerHTML = `<strong>${cols} values calculated for each row</strong> in ${escapeHtml(sheetName)} (${rows} rows)`;
    } else {
      resultsInfo.innerHTML = `<strong>${outputs.length} results</strong> on the ${escapeHtml(sheetName)} sheet`;
    }

    resultsSection.appendChild(resultsInfo);
  }

  reviewContent.appendChild(resultsSection);

  // 4. Formulas used
  const functionsSection = document.createElement('div');
  functionsSection.className = 'review-section';

  const functionsHeader = document.createElement('h3');
  functionsHeader.className = 'review-section__title';
  functionsHeader.textContent = 'Formulas';
  functionsSection.appendChild(functionsHeader);

  const supportedFns = analysis.functions.filter((f) => f.supported);
  const unsupportedFns = analysis.functions.filter((f) => !f.supported);

  const functionsInfo = document.createElement('div');
  functionsInfo.className = 'functions-info';

  if (unsupportedFns.length === 0) {
    functionsInfo.innerHTML = `Uses ${supportedFns.length} kinds of formula, all supported ✓`;
  } else {
    functionsInfo.innerHTML = `
      Uses ${supportedFns.length + unsupportedFns.length} kinds of formula. 
      <span style="color: var(--warning-text);">${unsupportedFns.length} not supported: ${unsupportedFns.map((f) => f.name).join(', ')}</span>
    `;
  }

  // "See which" toggle
  if (supportedFns.length > 0) {
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'btn btn--ghost btn--sm';
    toggleBtn.textContent = 'See which';

    const functionsList = document.createElement('div');
    functionsList.className = 'functions-list hidden';
    functionsList.innerHTML = supportedFns
      .map((f) => `<code class="function-chip">${escapeHtml(f.name)}</code>`)
      .join(' ');

    toggleBtn.addEventListener('click', () => {
      functionsList.classList.toggle('hidden');
      toggleBtn.textContent = functionsList.classList.contains('hidden') ? 'See which' : 'Hide';
    });

    functionsInfo.appendChild(document.createElement('br'));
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

// Reanimate button with auto-retry on 404
const reanimateBtn = document.getElementById('reanimateBtn');
if (reanimateBtn) {
  reanimateBtn.addEventListener('click', async () => {
    reanimateBtn.disabled = true;
    reanimateBtn.innerHTML = '<span class="spinner"></span> Converting...';

    showProgress();

    setTimeout(() => activateProgressStage('analyzing'), 500);
    setTimeout(() => activateProgressStage('generating'), 1500);
    setTimeout(() => activateProgressStage('checking'), 2500);
    setTimeout(() => activateProgressStage('scenarios'), 4000);

    try {
      let res = await fetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/reanimate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarios: 100 }),
      });

      // Handle 404 (server restarted, lost analysis) - auto re-upload
      if (res.status === 404 && currentFile) {
        hideProgress();
        const result = await reuploadAndRetry(async () => {
          showProgress();
          setTimeout(() => activateProgressStage('analyzing'), 300);
          setTimeout(() => activateProgressStage('generating'), 1000);

          const retryRes = await fetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/reanimate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scenarios: 100 }),
          });

          if (!retryRes.ok) {
            const error = await retryRes.json();
            throw new Error(error.error?.message || 'Conversion failed');
          }

          return retryRes.json();
        });

        hideProgress();
        hideBanners();
        currentResult = result;
        generatedCode = result.code;
        showResults(result);
        showExplanation(result);
        populateHealthCheck(result);
        populateHowWeChecked(result);
        showCalculator();
        setStep(3);

        // Switch to developer tab if mode=developer
        if (checkDeveloperMode()) {
          switchToDeveloperTab();
        }

        const step3 = document.getElementById('step3');
        if (step3) step3.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      hideProgress();
      hideBanners();

      if (!res.ok) {
        const error = await res.json();
        setStep(2);
        alert(ERROR_MESSAGES[error.error.code] || error.error.message);
        reanimateBtn.disabled = false;
        reanimateBtn.innerHTML = '<span class="nav__bolt">⚡</span> Convert and check';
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

      // Switch to developer tab if mode=developer
      if (checkDeveloperMode()) {
        switchToDeveloperTab();
      }

      const step3 = document.getElementById('step3');
      if (step3) step3.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      hideProgress();
      setStep(2);
      alert(err.message || 'Network error or server unavailable');
      reanimateBtn.disabled = false;
      reanimateBtn.innerHTML = '<span class="nav__bolt">⚡</span> Convert and check';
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
        item.textContent = formatFriendlyLabel(setting.label) || setting.id;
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
        tableLabel.textContent = `${table.tableName}: ${table.count} rows`;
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
      perRowLabel.textContent = `${perRowSteps.length} per-row calculations`;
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
      valueDiv.textContent = formatDisplayValue(parseFloat(item.value) || item.value);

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
      formulaToggle.className = 'btn btn--ghost btn--sm';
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

  // Separate settings from table inputs based on explanation
  const explanationSettings = currentResult?.explanation?.inputs?.settings || [];
  const settingsIds = new Set(explanationSettings.map((s) => s.id || s.cell));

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
      const div = createCalculatorInput(input);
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
    const tableInfo = currentResult?.explanation?.inputs?.tableInputs || [];
    let tableSummary = '';
    if (tableInfo.length > 0) {
      const totalCount = tableInfo.reduce((sum, t) => sum + t.count, 0);
      const tableNames = tableInfo.map((t) => t.tableName).join(', ');
      tableSummary = `${tableNames} table: ${totalCount} rows`;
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

    const label = document.createElement('div');
    label.className = 'calculator-output__label';
    label.textContent =
      formatFriendlyLabel(result.label) || formatFriendlyLabel(outputInfo?.label) || result.cell;

    const valueEl = document.createElement('div');
    valueEl.className = 'calculator-output__value';
    valueEl.textContent = formatDisplayValue(parseFloat(result.value) || result.value);

    div.appendChild(label);
    div.appendChild(valueEl);
    outputsContainer.appendChild(div);
  }
}

// Create a single calculator input element
function createCalculatorInput(input) {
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

  // Detect if this is a date value
  if (isLikelyDateSerial(input.value)) {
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

  inputEl.setAttribute('aria-label', formatFriendlyLabel(input.label) || input.id || input.cell);

  fieldDiv.appendChild(inputEl);
  div.appendChild(label);
  div.appendChild(fieldDiv);
  return div;
}

// Show results (developer tab)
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
    fetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/download`)
      .then((res) => res.blob())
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

// Download button with auto-retry on 404
const downloadBtn = document.getElementById('downloadBtn');
if (downloadBtn) {
  downloadBtn.addEventListener('click', async () => {
    try {
      const res = await fetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/download`);

      // Handle 404 - re-upload and retry
      if (res.status === 404 && currentFile) {
        await reuploadAndRetry(async () => {
          // Re-run reanimate
          const reanimateRes = await fetch(
            `${API_BASE}/v1/analyses/${currentAnalysisId}/reanimate`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ scenarios: 100 }),
            },
          );
          if (!reanimateRes.ok) throw new Error('Re-conversion failed');

          // Now download
          const link = document.createElement('a');
          link.href = `${API_BASE}/v1/analyses/${currentAnalysisId}/download`;
          link.download = `${currentAnalysis.fileName.replace(/\.xlsx?$/i, '')}-reanimated.zip`;
          link.click();
        });
        return;
      }

      if (!res.ok) {
        alert('Download failed. Please try again.');
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${currentAnalysis.fileName.replace(/\.xlsx?$/i, '')}-reanimated.zip`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(err.message || 'Download failed');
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
      } else if (inputEl.type === 'number' && !isNaN(parseFloat(val))) {
        val = parseFloat(val);
      }

      inputs[id] = val;
    }
  }

  try {
    let res = await fetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/compute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inputs }),
    });

    // Handle 404 - re-upload and retry
    if (res.status === 404 && currentFile) {
      const result = await reuploadAndRetry(async () => {
        // Re-run reanimate
        const reanimateRes = await fetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/reanimate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scenarios: 100 }),
        });
        if (!reanimateRes.ok) throw new Error('Re-conversion failed');
        currentResult = await reanimateRes.json();

        // Now compute
        const computeRes = await fetch(`${API_BASE}/v1/analyses/${currentAnalysisId}/compute`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ inputs }),
        });
        if (!computeRes.ok) throw new Error('Compute failed');
        return computeRes.json();
      });

      showOutputs(result.outputs);
      return;
    }

    hideBanners();

    if (!res.ok) {
      const error = await res.json();
      showError(computeError, error.error.code);
      return;
    }

    const result = await res.json();
    showOutputs(result.outputs);
  } catch (err) {
    showError(computeError, err.message || 'Network error or server unavailable');
  }
}

// Show outputs with change highlighting
function showOutputs(outputs) {
  const container = document.getElementById('calculatorOutputs');
  if (!container) return;

  container.classList.remove('hidden');

  // Update existing output elements
  for (const [key, value] of Object.entries(outputs)) {
    const outputDiv = container.querySelector(`[data-cell="${key}"], [data-id="${key}"]`);
    if (outputDiv) {
      const valueEl = outputDiv.querySelector('.calculator-output__value');
      if (valueEl) {
        const formattedValue = formatDisplayValue(value);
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
    // Add print filename
    let printFilename = document.querySelector('.print-filename');
    if (!printFilename) {
      printFilename = document.createElement('p');
      printFilename.className = 'print-filename';
      const step3 = document.getElementById('step3');
      if (step3) step3.insertBefore(printFilename, step3.firstChild);
    }
    printFilename.textContent = `File: ${currentAnalysis?.fileName || 'Unknown'}`;
    // Trigger print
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
      item.innerHTML = `<strong>${escapeHtml(finding.type)}</strong>: ${escapeHtml(finding.message)} (${escapeHtml(finding.cell)})`;
      container.appendChild(item);
    }
  } else {
    const item = document.createElement('div');
    item.className = 'health-item health-item--ok';
    item.textContent = '✓ No likely errors detected';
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
    <div class="proof-summary__value">${cachedCells} of ${cachedOf} cells</div>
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
      <div class="proof-summary__value">${agreed} of ${checked} checks (${scenarios} scenarios)</div>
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
