/**
 * Wind Lab — Main Application Controller
 * Manages Class Data dashboard, Turbine Designer dashboard, dark mode,
 * native <dialog> confirmations, and live generalization model updates.
 */

import { TurbineAIModel, ANGLE_MIN, ANGLE_MAX, LENGTH_MIN, LENGTH_MAX } from './aiModel.js?v=4';
import {
  loadState,
  saveState,
  getSampleTrials,
  exportTrialsToCSV,
  parseTrialsFromCSV,
  convertOutputValue,
  formatOutput,
  FULL_SCALE_RATIO,
  scaleToFullTurbine,
  formatFullScaleMetric,
  getFullScaleLabel,
} from './store.js?v=4';
import { drawHeatmap } from './charts.js?v=4';
import { TurbineVisualizer, renderMiniTurbineSVG } from './turbineVisual.js?v=5';

const CM_TO_SCALED_M = FULL_SCALE_RATIO / 100; // 2.5 m per 1 cm

let state = loadState();
let model = new TurbineAIModel(state.trials);
let activeTab = 'data';
let heatmapHover = null;

let currentDesign = {
  name: '',
  angle: 22,
  length: 18,
  blades: 3,
  profile: 'airfoil',
  color: '#15803d',
};

const els = {
  tabs: document.querySelectorAll('.tab-btn'),
  panels: {
    data: document.getElementById('panel-data'),
    designer: document.getElementById('panel-designer'),
  },
  unitSelect: document.getElementById('unit-select'),
  unitLabels: document.querySelectorAll('.unit-label'),
  btnThemeToggle: document.getElementById('btn-theme-toggle'),

  kpiCount: document.getElementById('kpi-count'),
  kpiR2: document.getElementById('kpi-r2'),
  kpiOptOutput: document.getElementById('kpi-opt-output'),
  kpiOptLength: document.getElementById('kpi-opt-length'),
  scaleBladeLen: document.getElementById('scale-blade-len'),
  scaleOutputLabel: document.getElementById('scale-output-label'),
  scalePowerOut: document.getElementById('scale-power-out'),
  thScaledOutput: document.getElementById('th-scaled-output'),

  trialForm: document.getElementById('trial-form'),
  inputAngle: document.getElementById('input-angle'),
  inputLength: document.getElementById('input-length'),
  inputOutput: document.getElementById('input-output'),
  inputTeam: document.getElementById('input-team'),
  inputNotes: document.getElementById('input-notes'),
  btnExportCsv: document.getElementById('btn-export-csv'),
  inputImportCsv: document.getElementById('input-import-csv'),
  btnLoadSample: document.getElementById('btn-load-sample'),
  btnClearAll: document.getElementById('btn-clear-all'),

  heatmapCanvas: document.getElementById('heatmap-canvas'),
  heatmapTooltip: document.getElementById('heatmap-tooltip'),
  filterType: document.getElementById('filter-type'),
  filterSearch: document.getElementById('filter-search'),
  trialsTbody: document.getElementById('trials-tbody'),
  emptyTrialsState: document.getElementById('empty-trials-state'),

  stageDesignTitle: document.getElementById('stage-design-title'),
  designerPredLabel: document.getElementById('designer-pred-label'),
  predOutputValue: document.getElementById('pred-output-value'),
  designerRotorDiam: document.getElementById('designer-rotor-diam'),
  designerSweptArea: document.getElementById('designer-swept-area'),
  turbineVisualContainer: document.getElementById('turbine-visual-container'),

  designName: document.getElementById('design-name'),
  sliderAngle: document.getElementById('slider-angle'),
  numAngle: document.getElementById('num-angle'),
  angleTestedTicks: document.getElementById('angle-tested-ticks'),
  sliderLength: document.getElementById('slider-length'),
  numLength: document.getElementById('num-length'),
  lengthTestedTicks: document.getElementById('length-tested-ticks'),
  colorSwatches: document.querySelectorAll('.swatch'),
  btnSaveDesign: document.getElementById('btn-save-design'),

  comparisonChart: document.getElementById('comparison-chart'),
  designsGrid: document.getElementById('designs-grid'),
  emptyDesignsState: document.getElementById('empty-designs-state'),
  btnClearDesigns: document.getElementById('btn-clear-designs'),

  confirmDialog: document.getElementById('confirm-dialog'),
  confirmTitle: document.getElementById('confirm-dialog-title'),
  confirmMessage: document.getElementById('confirm-dialog-message'),
  confirmOk: document.getElementById('confirm-dialog-ok'),

  toast: document.getElementById('toast'),
};

const visualizer = new TurbineVisualizer(els.turbineVisualContainer);
let toastTimer = null;

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2400);
}

/**
 * Native <dialog> confirmation helper (replaces browser confirm() popups)
 */
function openConfirmDialog({ title, message, confirmLabel = 'Confirm' }) {
  return new Promise((resolve) => {
    if (!els.confirmDialog || typeof els.confirmDialog.showModal !== 'function') {
      resolve(window.confirm(message));
      return;
    }
    els.confirmTitle.textContent = title;
    els.confirmMessage.textContent = message;
    els.confirmOk.textContent = confirmLabel;

    const onClose = () => {
      els.confirmDialog.removeEventListener('close', onClose);
      resolve(els.confirmDialog.returnValue === 'confirm');
    };
    els.confirmDialog.addEventListener('close', onClose);
    els.confirmDialog.showModal();
  });
}

function applyTheme(nextTheme) {
  const update = () => {
    document.documentElement.dataset.theme = nextTheme;
    document.documentElement.style.colorScheme = nextTheme;
    localStorage.setItem('windlab_theme', nextTheme);
    renderCharts();
    renderDesigner();
  };

  if (document.startViewTransition) {
    document.startViewTransition(update);
  } else {
    update();
  }
}

function persistAndRetrain() {
  saveState(state);
  model = new TurbineAIModel(state.trials);
  renderAll();
}

function switchTab(tab) {
  const perform = () => {
    activeTab = tab;
    els.tabs.forEach((btn) => {
      const isActive = btn.dataset.tab === tab;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });
    Object.entries(els.panels).forEach(([key, panel]) => {
      panel.classList.toggle('active', key === tab);
    });

    if (tab === 'data') {
      requestAnimationFrame(renderCharts);
    } else {
      renderDesigner();
    }
  };

  if (document.startViewTransition) {
    document.startViewTransition(perform);
  } else {
    perform();
  }
}

/* ========================================================================= */
/* RENDERING                                                                 */
/* ========================================================================= */
function renderHeader() {
  els.unitSelect.value = state.unit;
  els.unitLabels.forEach((el) => {
    el.textContent = state.unit;
  });
}

function renderKPIs() {
  const n = state.trials.length;
  els.kpiCount.textContent = String(n);
  els.scaleOutputLabel.textContent = getFullScaleLabel(state.unit);

  if (model.ready) {
    els.kpiR2.textContent = `${(model.r2 * 100).toFixed(1)}%`;
    els.kpiOptOutput.textContent = `${formatOutput(model.optimum.output, state.unit)} ${state.unit}`;
    els.kpiOptLength.textContent = `${Math.round(model.optimum.angle)}° · ${Math.round(model.optimum.length)} cm`;

    const scaled = scaleToFullTurbine(model.optimum.length, model.optimum.output, state.unit);
    els.scaleBladeLen.textContent = `${scaled.bladeMeters.toFixed(1)} m`;
    els.scalePowerOut.textContent = formatFullScaleMetric(scaled, state.unit);
  } else {
    els.kpiR2.textContent = '—';
    els.kpiOptOutput.textContent = '—';
    els.kpiOptLength.textContent = `Add ${Math.max(0, 3 - n)} more trial${3 - n === 1 ? '' : 's'}`;
    els.scaleBladeLen.textContent = '—';
    els.scalePowerOut.textContent = '—';
  }
}

function renderCharts() {
  if (activeTab !== 'data') return;
  drawHeatmap(els.heatmapCanvas, model, state.unit, heatmapHover);
}

function renderTrialsTable() {
  const typeFilter = els.filterType.value;
  const search = els.filterSearch.value.trim().toLowerCase();

  const filtered = state.trials.filter((t) => {
    if (typeFilter !== 'all' && t.type !== typeFilter) return false;
    if (search) {
      const hay = `${t.team || ''} ${t.notes || ''} ${t.angle} ${t.length}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  if (state.trials.length === 0) {
    els.trialsTbody.innerHTML = '';
    els.emptyTrialsState.classList.remove('hidden');
    return;
  }

  els.emptyTrialsState.classList.add('hidden');
  if (filtered.length === 0) {
    els.trialsTbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:var(--text-light);padding:18px;">No trials match your filter.</td></tr>`;
    return;
  }

  els.thScaledOutput.textContent =
    state.unit === 'V' ? 'Scaled voltage' : state.unit === 'RPM' ? 'Scaled speed' : 'Scaled power';

  const typeLabel = { angle: 'Angle', length: 'Length', combined: 'Both' };

  els.trialsTbody.innerHTML = filtered
    .map((t) => {
      const aiPred = model.predict(t.angle, t.length);
      const scaled = scaleToFullTurbine(t.length, t.output, state.unit);
      return `
        <tr>
          <td><span class="type-tag ${t.type}">${typeLabel[t.type] || 'Both'}</span></td>
          <td class="mono text-right">${t.angle}°</td>
          <td class="mono text-right">${t.length} cm</td>
          <td class="mono text-right">${formatOutput(t.output, state.unit)} ${state.unit}</td>
          <td class="mono text-right">${model.ready ? `${formatOutput(aiPred.output, state.unit)} ${state.unit}` : '—'}</td>
          <td class="mono text-right">${scaled.bladeMeters.toFixed(1)} m</td>
          <td class="mono text-right">${formatFullScaleMetric(scaled, state.unit)}</td>
          <td>
            <div>${escapeHtml(t.team || '—')}</div>
            ${t.notes ? `<div style="font-size:12px;color:var(--text-light);">${escapeHtml(t.notes)}</div>` : ''}
          </td>
          <td class="text-right">
            <div class="row-actions">
              <button class="btn-link" data-action="inspect" data-id="${t.id}" type="button">Design</button>
              <button class="btn-link danger" data-action="delete" data-id="${t.id}" type="button">Delete</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

function renderTestedTicks() {
  // Neutral calibrated ruler graduations
  let angleTicks = '';
  for (let a = ANGLE_MIN; a <= ANGLE_MAX; a += 5) {
    const pct = ((a - ANGLE_MIN) / (ANGLE_MAX - ANGLE_MIN)) * 100;
    const cls = a % 15 === 0 ? 'vernier-tick major' : 'vernier-tick';
    angleTicks += `<span class="${cls}" style="left:${pct.toFixed(2)}%"></span>`;
  }
  els.angleTestedTicks.innerHTML = angleTicks;

  let lengthTicks = '';
  for (let l = LENGTH_MIN; l <= LENGTH_MAX; l += 2.5) {
    const pct = ((l - LENGTH_MIN) / (LENGTH_MAX - LENGTH_MIN)) * 100;
    const cls = l % 5 === 0 ? 'vernier-tick major' : 'vernier-tick';
    lengthTicks += `<span class="${cls}" style="left:${pct.toFixed(2)}%"></span>`;
  }
  els.lengthTestedTicks.innerHTML = lengthTicks;
}

function renderDesigner() {
  const pred = model.predict(currentDesign.angle, currentDesign.length);
  const scaled = scaleToFullTurbine(currentDesign.length, pred.output, state.unit);

  els.stageDesignTitle.textContent = currentDesign.name.trim() || 'Untitled design';
  els.designerPredLabel.textContent =
    state.unit === 'V' ? 'Predicted voltage' : state.unit === 'RPM' ? 'Predicted speed' : 'Predicted power';
  els.predOutputValue.textContent = formatFullScaleMetric(scaled, state.unit);
  els.designerRotorDiam.textContent = `${scaled.rotorDiameterMeters.toFixed(0)} m`;
  els.designerSweptArea.textContent = `${Math.round(scaled.sweptAreaM2).toLocaleString()} m²`;

  els.designName.value = currentDesign.name;
  els.sliderAngle.value = currentDesign.angle;
  els.numAngle.value = currentDesign.angle;
  const scaledLenM = Math.round(currentDesign.length * CM_TO_SCALED_M * 2) / 2;
  els.sliderLength.value = scaledLenM;
  els.numLength.value = scaledLenM;
  els.colorSwatches.forEach((sw) => {
    sw.classList.toggle('active', sw.dataset.color === currentDesign.color);
  });

  visualizer.update(currentDesign, pred, model.maxOutput || 1);

  renderTestedTicks();
  renderGallery();
}

function renderGallery() {
  const designs = state.savedDesigns;
  if (designs.length === 0) {
    els.comparisonChart.innerHTML = '';
    els.designsGrid.innerHTML = '';
    els.emptyDesignsState.classList.remove('hidden');
    return;
  }

  els.emptyDesignsState.classList.add('hidden');

  const evaluated = designs.map((d) => {
    const pred = model.predict(d.angle, d.length);
    const scaled = scaleToFullTurbine(d.length, pred.output, state.unit);
    const metricVal =
      state.unit === 'V' ? scaled.fullVolts : state.unit === 'RPM' ? scaled.fullRpm : scaled.powerKw;
    return { ...d, pred, scaled, metricVal };
  });

  const sortedForChart = [...evaluated].sort((a, b) => b.metricVal - a.metricVal);
  const maxVal = Math.max(...sortedForChart.map((d) => d.metricVal), 1);

  els.comparisonChart.innerHTML = sortedForChart
    .map((d, idx) => {
      const scale = Math.max(0.04, d.metricVal / maxVal);
      return `
        <div class="comp-row">
          <div class="comp-name" title="${escapeHtml(d.name)}">${idx + 1}. ${escapeHtml(d.name)}</div>
          <div class="comp-bar-track">
            <div class="comp-bar-fill" style="transform:scaleX(${scale.toFixed(3)});background:${d.color};"></div>
          </div>
          <div class="comp-val mono">${formatFullScaleMetric(d.scaled, state.unit)}</div>
        </div>
      `;
    })
    .join('');

  els.designsGrid.innerHTML = evaluated
    .map(
      (d) => `
      <div class="design-card">
        <div class="design-card-top">
          ${renderMiniTurbineSVG(d)}
          <div class="design-card-info">
            <div class="design-card-title" title="${escapeHtml(d.name)}">${escapeHtml(d.name)}</div>
            <div class="design-card-output mono">${formatFullScaleMetric(d.scaled, state.unit)}</div>
          </div>
        </div>
        <div class="design-card-specs mono">
          <span class="spec-chip">${d.angle}°</span>
          <span class="spec-chip">${d.scaled.bladeMeters.toFixed(1).replace(/\.0$/, '')} m</span>
        </div>
        <div class="design-card-footer">
          <button type="button" class="btn btn-outline btn-sm" data-design-load="${d.id}">Load</button>
          <button type="button" class="btn-link danger" data-design-delete="${d.id}">Delete</button>
        </div>
      </div>
    `
    )
    .join('');
}

function renderAll() {
  renderHeader();
  renderKPIs();
  renderTrialsTable();
  renderCharts();
  renderDesigner();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ========================================================================= */
/* EVENT LISTENERS                                                           */
/* ========================================================================= */
els.btnThemeToggle.addEventListener('click', () => {
  const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

els.tabs.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

els.unitSelect.addEventListener('change', () => {
  const prevUnit = state.unit;
  const nextUnit = els.unitSelect.value;
  if (prevUnit === nextUnit) return;

  state.trials = state.trials.map((t) => ({
    ...t,
    output: convertOutputValue(t.output, prevUnit, nextUnit),
  }));
  state.unit = nextUnit;
  persistAndRetrain();
  showToast(`Converted values from ${prevUnit} to ${nextUnit}`);
});

els.trialForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const type = els.trialForm.querySelector('input[name="trial-type"]:checked').value;
  const angle = parseFloat(els.inputAngle.value);
  const length = parseFloat(els.inputLength.value);
  const output = parseFloat(els.inputOutput.value);
  const team = els.inputTeam.value.trim();
  const notes = els.inputNotes.value.trim();

  if (!Number.isFinite(angle) || !Number.isFinite(length) || !Number.isFinite(output)) {
    showToast('Enter valid numbers for angle, length, and output');
    return;
  }

  state.trials.unshift({
    id: `t-${Date.now()}`,
    type,
    angle: Math.max(ANGLE_MIN, Math.min(ANGLE_MAX, angle)),
    length: Math.max(LENGTH_MIN, Math.min(LENGTH_MAX, length)),
    output: Math.max(0, output),
    team: team || 'Class entry',
    notes,
  });

  if (state.trials.length === 1) {
    state.isSampleData = false;
  }

  els.inputOutput.value = '';
  els.inputNotes.value = '';
  persistAndRetrain();
  showToast(`Added trial (${angle}°, ${length} cm → ${output} ${state.unit})`);
});

els.btnClearAll.addEventListener('click', async () => {
  if (state.trials.length === 0) return;
  const ok = await openConfirmDialog({
    title: 'Clear all trials',
    message: `Remove all ${state.trials.length} recorded trials from the Class Data table?`,
    confirmLabel: 'Clear all',
  });
  if (!ok) return;
  state.trials = [];
  state.isSampleData = false;
  persistAndRetrain();
  showToast('All trials cleared');
});

els.btnLoadSample.addEventListener('click', () => {
  state.trials = getSampleTrials().map((t) => ({
    ...t,
    output: convertOutputValue(t.output, 'mW', state.unit),
  }));
  state.isSampleData = true;
  persistAndRetrain();
  showToast('Loaded sample dataset');
});

els.btnExportCsv.addEventListener('click', () => {
  if (state.trials.length === 0) {
    showToast('No trials to export');
    return;
  }
  const csv = exportTrialsToCSV(state.trials, state.unit);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `wind-lab-data-${state.unit}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Exported CSV');
});

els.inputImportCsv.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const imported = parseTrialsFromCSV(String(reader.result || ''));
    if (imported.length === 0) {
      showToast('Could not parse CSV. Expected columns: type,angle_deg,length_cm,output');
      return;
    }
    state.trials = state.isSampleData ? imported : [...imported, ...state.trials];
    state.isSampleData = false;
    persistAndRetrain();
    showToast(`Imported ${imported.length} trials`);
  };
  reader.readAsText(file);
  e.target.value = '';
});

els.filterType.addEventListener('change', renderTrialsTable);
els.filterSearch.addEventListener('input', renderTrialsTable);

els.trialsTbody.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const { id, action } = btn.dataset;

  if (action === 'delete') {
    state.trials = state.trials.filter((t) => t.id !== id);
    if (state.trials.length === 0) state.isSampleData = false;
    persistAndRetrain();
    showToast('Trial removed');
  } else if (action === 'inspect') {
    const trial = state.trials.find((t) => t.id === id);
    if (trial) {
      const m = (trial.length * CM_TO_SCALED_M).toFixed(1).replace(/\.0$/, '');
      currentDesign.angle = trial.angle;
      currentDesign.length = trial.length;
      currentDesign.name = `${trial.angle}° / ${m} m`;
      switchTab('designer');
    }
  }
});

// Heatmap pointer interaction
function pointerToHeatmapCoords(e) {
  const geom = els.heatmapCanvas._plotGeom;
  if (!geom || state.trials.length === 0) return null;
  const rect = els.heatmapCanvas.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  const { pad, plotW, plotH } = geom;

  if (x < pad.left || x > pad.left + plotW || y < pad.top || y > pad.top + plotH) {
    return null;
  }

  const angle = Math.round(ANGLE_MIN + ((x - pad.left) / plotW) * (ANGLE_MAX - ANGLE_MIN));
  const length =
    Math.round((LENGTH_MAX - ((y - pad.top) / plotH) * (LENGTH_MAX - LENGTH_MIN)) * 2) / 2;

  return { angle, length, x, y };
}

els.heatmapCanvas.addEventListener('mousemove', (e) => {
  const pt = pointerToHeatmapCoords(e);
  if (!pt) {
    heatmapHover = null;
    els.heatmapTooltip.classList.add('hidden');
    drawHeatmap(els.heatmapCanvas, model, state.unit, null);
    return;
  }
  heatmapHover = pt;
  drawHeatmap(els.heatmapCanvas, model, state.unit, pt);

  const pred = model.predict(pt.angle, pt.length);
  els.heatmapTooltip.innerHTML = `
    <span class="mono">${pt.angle}° · ${pt.length} cm</span><br/>
    <strong class="mono">${formatOutput(pred.output, state.unit)} ${state.unit}</strong> (${pred.sourceLabel})
  `;
  els.heatmapTooltip.classList.remove('hidden');

  const wrapRect = els.heatmapCanvas.getBoundingClientRect();
  const tipX = Math.min(wrapRect.width - 190, Math.max(8, pt.x + 12));
  const tipY = Math.max(8, pt.y - 46);
  els.heatmapTooltip.style.left = `${tipX}px`;
  els.heatmapTooltip.style.top = `${tipY}px`;
});

els.heatmapCanvas.addEventListener('mouseleave', () => {
  heatmapHover = null;
  els.heatmapTooltip.classList.add('hidden');
  drawHeatmap(els.heatmapCanvas, model, state.unit, null);
});

els.heatmapCanvas.addEventListener('click', (e) => {
  const pt = pointerToHeatmapCoords(e);
  if (!pt) return;
  const m = (pt.length * CM_TO_SCALED_M).toFixed(1).replace(/\.0$/, '');
  currentDesign.angle = pt.angle;
  currentDesign.length = pt.length;
  currentDesign.name = `${pt.angle}° / ${m} m`;
  switchTab('designer');
  showToast(`Loaded ${pt.angle}° / ${m} m into designer`);
});

// Designer Controls
els.designName.addEventListener('input', () => {
  currentDesign.name = els.designName.value;
  els.stageDesignTitle.textContent = currentDesign.name.trim() || 'Untitled design';
});

function updateAngle(val) {
  currentDesign.angle = Math.max(ANGLE_MIN, Math.min(ANGLE_MAX, Number(val) || 0));
  renderDesigner();
}

function updateLengthFromMeters(metersVal) {
  const minM = LENGTH_MIN * CM_TO_SCALED_M;
  const maxM = LENGTH_MAX * CM_TO_SCALED_M;
  const clampedM = Math.max(minM, Math.min(maxM, Number(metersVal) || minM));
  currentDesign.length = clampedM / CM_TO_SCALED_M;
  renderDesigner();
}

els.sliderAngle.addEventListener('input', (e) => updateAngle(e.target.value));
els.numAngle.addEventListener('change', (e) => updateAngle(e.target.value));
els.sliderLength.addEventListener('input', (e) => updateLengthFromMeters(e.target.value));
els.numLength.addEventListener('change', (e) => updateLengthFromMeters(e.target.value));

els.colorSwatches.forEach((sw) => {
  sw.addEventListener('click', () => {
    currentDesign.color = sw.dataset.color;
    renderDesigner();
  });
});

els.btnSaveDesign.addEventListener('click', () => {
  const name = currentDesign.name.trim() || `Design ${state.savedDesigns.length + 1}`;
  state.savedDesigns.unshift({
    id: `design-${Date.now()}`,
    name,
    angle: currentDesign.angle,
    length: currentDesign.length,
    blades: 3,
    profile: 'airfoil',
    color: currentDesign.color,
    createdAt: new Date().toISOString(),
  });
  saveState(state);
  renderHeader();
  renderGallery();

  currentDesign.name = '';
  els.designName.value = '';
  els.stageDesignTitle.textContent = 'Untitled design';
  showToast(`Saved "${name}"`);
});

els.designsGrid.addEventListener('click', (e) => {
  const loadBtn = e.target.closest('[data-design-load]');
  if (loadBtn) {
    const found = state.savedDesigns.find((d) => d.id === loadBtn.dataset.designLoad);
    if (found) {
      currentDesign = {
        name: found.name,
        angle: found.angle,
        length: found.length,
        blades: 3,
        profile: 'airfoil',
        color: found.color,
      };
      renderDesigner();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(`Loaded "${found.name}"`);
    }
    return;
  }

  const delBtn = e.target.closest('[data-design-delete]');
  if (delBtn) {
    state.savedDesigns = state.savedDesigns.filter((d) => d.id !== delBtn.dataset.designDelete);
    saveState(state);
    renderHeader();
    renderGallery();
    showToast('Design deleted');
  }
});

els.btnClearDesigns.addEventListener('click', async () => {
  if (state.savedDesigns.length === 0) return;
  const ok = await openConfirmDialog({
    title: 'Clear saved designs',
    message: `Delete all ${state.savedDesigns.length} saved designs from the gallery?`,
    confirmLabel: 'Clear gallery',
  });
  if (!ok) return;
  state.savedDesigns = [];
  saveState(state);
  renderHeader();
  renderGallery();
  showToast('Gallery cleared');
});

window.addEventListener('resize', () => {
  if (activeTab === 'data') renderCharts();
});

renderAll();
