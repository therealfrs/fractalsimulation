import {
  generateFractal,
  computeStats,
  parseAggregateText,
  exportPos,
  exportCsv,
  computeStructureFactor,
  computeMicrograph2D,
} from './physics.js';
import { FractalRenderer } from './renderer.js';
import {
  drawMicrographCanvas,
  drawStructureFactorChart,
  drawMstmScatteringChart,
} from './charts.js';

const MSTM_RUN_COLORS = ['#1d4e89', '#800000', '#2a6f4e', '#b36b00'];

const isEmbedMode = (() => {
  const embed = new URLSearchParams(window.location.search).get('embed');
  return embed === '1' || embed === 'true';
})();

if (isEmbedMode) {
  document.documentElement.classList.add('embed-mode');
}

const state = {
  presets: [],
  mstmData: null,
  activePresetId: null,
  activeMstmId: null,
  sourceLabel: 'Generated',
  monomers: [],
  stats: null,
  targetDf: 1.82,
  targetKf: 1.3,
  seed: 1337,
  visibleCount: 0,
  colorMode: 'radial',
  showRg: true,
  showGrid: true,
  autoRotate: false,
  showBoxGrid: true,
  activeTab: 'micrograph',
  sfData: null,
  micrographData: null,
  playing: false,
  playStartTime: 0,
  playFromCount: 1,
};

// DOM references
const els = {
  presetChips: document.getElementById('preset-chips'),
  btnEmbed: document.getElementById('btn-embed'),
  viewportDropzone: document.getElementById('viewport-dropzone'),
  panelDropzone: document.getElementById('panel-dropzone'),
  dropOverlay: document.getElementById('drop-overlay'),
  viewportCanvas: document.getElementById('viewport-canvas'),

  hudSource: document.getElementById('hud-source'),
  hudN: document.getElementById('hud-n'),
  hudRg: document.getElementById('hud-rg'),
  hudTargetRg: document.getElementById('hud-target-rg'),
  hudDf: document.getElementById('hud-df'),
  hudKf: document.getElementById('hud-kf'),

  embedPresetSelect: document.getElementById('embed-preset-select'),
  embedColorSelect: document.getElementById('embed-color-select'),
  embedBtnRg: document.getElementById('embed-btn-rg'),
  embedBtnRotate: document.getElementById('embed-btn-rotate'),
  embedBtnReset: document.getElementById('embed-btn-reset'),
  embedOpenFull: document.getElementById('embed-open-full'),

  btnPlay: document.getElementById('btn-play'),
  iconPlay: document.getElementById('icon-play'),
  iconPause: document.getElementById('icon-pause'),
  scrubber: document.getElementById('playback-scrubber'),
  playbackCount: document.getElementById('playback-count'),
  btnPlaybackEnd: document.getElementById('btn-playback-end'),

  tabButtons: Array.from(document.querySelectorAll('.tab-btn')),
  tabPanels: {
    micrograph: document.getElementById('panel-micrograph'),
    sf: document.getElementById('panel-sf'),
    mstm: document.getElementById('panel-mstm'),
  },
  analysisStatus: document.getElementById('analysis-status'),

  micrographCanvas: document.getElementById('micrograph-canvas'),
  toggleBoxGrid: document.getElementById('toggle-box-grid'),
  statNproj: document.getElementById('stat-nproj'),
  statOverlap: document.getElementById('stat-overlap'),
  statLmax: document.getElementById('stat-lmax'),
  statRg2d: document.getElementById('stat-rg2d'),
  statBoxDf: document.getElementById('stat-box-df'),
  statBoxR2: document.getElementById('stat-box-r2'),

  sfCanvas: document.getElementById('sf-canvas'),
  statSfDf: document.getElementById('stat-sf-df'),
  statSfTargetDf: document.getElementById('stat-sf-target-df'),
  statSfSlope: document.getElementById('stat-sf-slope'),
  statSfR2: document.getElementById('stat-sf-r2'),
  statSfQrange: document.getElementById('stat-sf-qrange'),

  mstmMeta: document.getElementById('mstm-meta'),
  mstmCanvas: document.getElementById('mstm-canvas'),
  mstmRunsBody: document.getElementById('mstm-runs-body'),

  sliderDf: document.getElementById('slider-df'),
  sliderKf: document.getElementById('slider-kf'),
  sliderN: document.getElementById('slider-n'),
  valDf: document.getElementById('val-df'),
  valKf: document.getElementById('val-kf'),
  valN: document.getElementById('val-n'),
  inputSeed: document.getElementById('input-seed'),
  btnGenerate: document.getElementById('btn-generate'),
  btnRandomize: document.getElementById('btn-randomize'),

  colorModeButtons: Array.from(document.querySelectorAll('#color-mode-group .seg-btn')),
  toggleRg: document.getElementById('toggle-rg'),
  toggleGrid: document.getElementById('toggle-grid'),
  toggleAutorotate: document.getElementById('toggle-autorotate'),
  btnResetView: document.getElementById('btn-reset-view'),

  fileInput: document.getElementById('file-input'),
  btnUploadFile: document.getElementById('btn-upload-file'),
  importStatus: document.getElementById('import-status'),
  btnExportPos: document.getElementById('btn-export-pos'),
  btnExportCsv: document.getElementById('btn-export-csv'),
  btnExportPng: document.getElementById('btn-export-png'),

  embedModal: document.getElementById('embed-modal'),
  btnCloseEmbed: document.getElementById('btn-close-embed'),
  modalEmbedPreset: document.getElementById('modal-embed-preset'),
  modalEmbedHeight: document.getElementById('modal-embed-height'),
  embedCode: document.getElementById('embed-code'),
  modalEmbedPreview: document.getElementById('modal-embed-preview'),
  btnCopyEmbed: document.getElementById('btn-copy-embed'),
};

let renderer = null;
let micrographRaf = 0;
let lastMicrographTime = 0;
let sliderDebounceTimer = 0;
let playRaf = 0;

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function fmt(v, digits = 2) {
  return Number.isFinite(v) ? v.toFixed(digits) : '—';
}

function normalizeMonomers(rawMonomers) {
  return rawMonomers.map((m) => {
    if (Array.isArray(m)) {
      return {
        x: Number(m[0]),
        y: Number(m[1]),
        z: Number(m[2]),
        r: m.length > 3 && Number.isFinite(Number(m[3])) ? Number(m[3]) : 1.0,
      };
    }
    return {
      x: Number(m.x),
      y: Number(m.y),
      z: Number(m.z),
      r: Number.isFinite(Number(m.r)) ? Number(m.r) : 1.0,
    };
  });
}

function setImportStatus(msg, isError = false) {
  if (!els.importStatus) return;
  els.importStatus.textContent = msg;
  els.importStatus.classList.toggle('error', isError);
}

function syncControlsFromParams(df, kf, n) {
  if (Number.isFinite(df)) {
    els.sliderDf.value = String(clamp(df, Number(els.sliderDf.min), Number(els.sliderDf.max)));
    els.valDf.textContent = fmt(df, 2);
  }
  if (Number.isFinite(kf)) {
    els.sliderKf.value = String(clamp(kf, Number(els.sliderKf.min), Number(els.sliderKf.max)));
    els.valKf.textContent = fmt(kf, 2);
  }
  if (Number.isFinite(n)) {
    els.sliderN.value = String(clamp(Math.round(n), Number(els.sliderN.min), Number(els.sliderN.max)));
    els.valN.textContent = String(Math.round(n));
  }
}

function updateHud() {
  const count = state.monomers.length;
  const stats = state.stats;
  els.hudSource.textContent = state.sourceLabel;
  els.hudN.textContent = state.visibleCount < count ? `${state.visibleCount}/${count}` : String(count);
  els.hudRg.textContent = stats ? fmt(stats.rg, 2) : '—';
  els.hudTargetRg.textContent = stats && Number.isFinite(stats.expectedRg) ? fmt(stats.expectedRg, 2) : '—';
  els.hudDf.textContent = Number.isFinite(state.targetDf) ? fmt(state.targetDf, 2) : '—';
  els.hudKf.textContent = Number.isFinite(state.targetKf) ? fmt(state.targetKf, 2) : '—';
}

function updatePlaybackUi() {
  const total = Math.max(1, state.monomers.length);
  els.scrubber.min = '1';
  els.scrubber.max = String(total);
  els.scrubber.value = String(clamp(state.visibleCount, 1, total));
  els.playbackCount.textContent = `${state.visibleCount} / ${total}`;
  els.iconPlay.hidden = state.playing;
  els.iconPause.hidden = !state.playing;
  els.btnPlay.setAttribute('aria-label', state.playing ? 'Pause growth animation' : 'Play growth animation');
}

function stopPlayback() {
  state.playing = false;
  if (playRaf) {
    cancelAnimationFrame(playRaf);
    playRaf = 0;
  }
  updatePlaybackUi();
}

function startPlayback() {
  const total = state.monomers.length;
  if (total <= 1) return;
  if (state.visibleCount >= total) {
    state.visibleCount = 1;
  }
  state.playing = true;
  state.playStartTime = performance.now();
  state.playFromCount = state.visibleCount;
  updatePlaybackUi();

  const durationMs = clamp(total * 18, 1800, 4200);
  const remaining = Math.max(1, total - state.playFromCount);
  const scaledDuration = (remaining / total) * durationMs;

  const step = (now) => {
    if (!state.playing) return;
    const elapsed = now - state.playStartTime;
    const t = clamp(elapsed / Math.max(300, scaledDuration), 0, 1);
    const nextCount = Math.min(total, Math.max(1, Math.round(state.playFromCount + t * remaining)));
    if (nextCount !== state.visibleCount) {
      state.visibleCount = nextCount;
      renderer.setVisibleCount(nextCount);
      updatePlaybackUi();
      updateHud();
    }
    if (t >= 1 || state.visibleCount >= total) {
      state.visibleCount = total;
      renderer.setVisibleCount(total);
      stopPlayback();
      updateHud();
      return;
    }
    playRaf = requestAnimationFrame(step);
  };

  playRaf = requestAnimationFrame(step);
}

function setVisibleCount(count) {
  stopPlayback();
  const total = Math.max(1, state.monomers.length);
  state.visibleCount = clamp(Math.round(count), 1, total);
  renderer.setVisibleCount(state.visibleCount);
  updatePlaybackUi();
  updateHud();
}

function updatePresetHighlight() {
  const chips = els.presetChips ? Array.from(els.presetChips.querySelectorAll('.preset-chip')) : [];
  for (const chip of chips) {
    chip.classList.toggle('active', chip.dataset.presetId === state.activePresetId);
  }
  if (els.embedPresetSelect && state.activePresetId) {
    els.embedPresetSelect.value = state.activePresetId;
  }
}

function applyAggregate({ monomers, stats, df, kf, sourceLabel, presetId = null }) {
  stopPlayback();
  state.monomers = monomers;
  state.targetDf = df;
  state.targetKf = kf;
  state.sourceLabel = sourceLabel;
  state.activePresetId = presetId;

  const params = Number.isFinite(df) && Number.isFinite(kf)
    ? { df, kf, n: monomers.length }
    : undefined;
  state.stats = stats || computeStats(monomers, params);
  state.visibleCount = monomers.length;
  state.sfData = null;
  state.micrographData = null;

  renderer.setAggregate(state.monomers, state.stats);
  renderer.setVisibleCount(state.visibleCount);

  updatePresetHighlight();
  updatePlaybackUi();
  updateHud();
  renderActiveAnalysis();
}

function loadPreset(presetId) {
  const preset = state.presets.find((p) => p.id === presetId);
  if (!preset) return;
  const monomers = normalizeMonomers(preset.monomers);
  const df = Number.isFinite(preset.df) ? Number(preset.df) : null;
  const kf = Number.isFinite(preset.kf) ? Number(preset.kf) : null;
  syncControlsFromParams(df, kf, monomers.length);
  setImportStatus('');
  applyAggregate({
    monomers,
    df,
    kf,
    sourceLabel: preset.name,
    presetId: preset.id,
  });
}

function generateFromParams({ df, kf, n, seed, sourceLabel = 'FracMAP Generated' }) {
  const safeDf = clamp(Number(df), 1.0, 3.0);
  const safeKf = clamp(Number(kf), 0.1, 10.0);
  const safeN = clamp(Math.round(Number(n)), 1, 1000);
  const safeSeed = Math.max(0, Math.floor(Number(seed) || 0));

  state.seed = safeSeed;
  els.inputSeed.value = String(safeSeed);
  syncControlsFromParams(safeDf, safeKf, safeN);

  const result = generateFractal({
    df: safeDf,
    kf: safeKf,
    n: safeN,
    seed: safeSeed,
    radius: 1.0,
  });

  setImportStatus('');
  applyAggregate({
    monomers: result.monomers,
    stats: result.stats,
    df: safeDf,
    kf: safeKf,
    sourceLabel,
    presetId: null,
  });
}

function regenerateFromSliders() {
  generateFromParams({
    df: Number(els.sliderDf.value),
    kf: Number(els.sliderKf.value),
    n: Number(els.sliderN.value),
    seed: Number(els.inputSeed.value),
  });
}

function setColorMode(mode) {
  state.colorMode = mode;
  renderer.setColorMode(mode);
  for (const btn of els.colorModeButtons) {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  }
  if (els.embedColorSelect) {
    els.embedColorSelect.value = mode;
  }
}

function syncRendererOptions() {
  renderer.setOptions({
    showRg: state.showRg,
    showGrid: state.showGrid,
    autoRotate: state.autoRotate,
  });
  els.toggleRg.checked = state.showRg;
  els.toggleGrid.checked = state.showGrid;
  els.toggleAutorotate.checked = state.autoRotate;
  if (els.embedBtnRg) els.embedBtnRg.classList.toggle('active', state.showRg);
  if (els.embedBtnRotate) els.embedBtnRotate.classList.toggle('active', state.autoRotate);
}

// Physics Analysis Rendering
function renderMicrograph(forceRecompute = true) {
  if (isEmbedMode || !state.monomers.length || state.activeTab !== 'micrograph') return;
  if (forceRecompute || !state.micrographData) {
    const basis = renderer.getViewBasis();
    state.micrographData = computeMicrograph2D(state.monomers, basis, { resolution: 128 });
  }
  const mg = state.micrographData;
  drawMicrographCanvas(els.micrographCanvas, mg, { showGrid: state.showBoxGrid });

  els.statNproj.textContent = Number.isFinite(mg.nProj) ? fmt(mg.nProj, 1) : '—';
  els.statOverlap.textContent = Number.isFinite(mg.overlapRatio) ? `${(mg.overlapRatio * 100).toFixed(1)}%` : '—';
  els.statLmax.textContent = Number.isFinite(mg.lMax) ? fmt(mg.lMax, 2) : '—';
  els.statRg2d.textContent = Number.isFinite(mg.rg2d) ? fmt(mg.rg2d, 2) : '—';
  els.statBoxDf.textContent = mg.boxCount && Number.isFinite(mg.boxCount.df) ? fmt(mg.boxCount.df, 2) : '—';
  els.statBoxR2.textContent = mg.boxCount && Number.isFinite(mg.boxCount.rSquared) ? fmt(mg.boxCount.rSquared, 3) : '—';
}

function scheduleMicrographUpdate() {
  if (isEmbedMode || state.activeTab !== 'micrograph' || micrographRaf) return;
  micrographRaf = requestAnimationFrame((now) => {
    micrographRaf = 0;
    if (now - lastMicrographTime < 65) {
      // Defer slightly to keep orbit smooth on slower devices
      setTimeout(() => {
        if (state.activeTab === 'micrograph' && !isEmbedMode) {
          lastMicrographTime = performance.now();
          renderMicrograph(true);
        }
      }, 65);
      return;
    }
    lastMicrographTime = now;
    renderMicrograph(true);
  });
}

function renderStructureFactor() {
  if (isEmbedMode || !state.monomers.length || state.activeTab !== 'sf') return;
  if (!state.sfData) {
    state.sfData = computeStructureFactor(state.monomers, { numQ: 80 });
  }
  const sf = state.sfData;
  drawStructureFactorChart(els.sfCanvas, sf, state.targetDf);

  const fit = sf.fit || {};
  els.statSfDf.textContent = Number.isFinite(fit.dfEstimate) ? fmt(fit.dfEstimate, 2) : '—';
  els.statSfTargetDf.textContent = Number.isFinite(state.targetDf) ? fmt(state.targetDf, 2) : 'N/A';
  els.statSfSlope.textContent = Number.isFinite(fit.slope) ? fmt(fit.slope, 2) : '—';
  els.statSfR2.textContent = Number.isFinite(fit.rSquared) ? fmt(fit.rSquared, 4) : '—';
  els.statSfQrange.textContent =
    Number.isFinite(fit.qMinFit) && Number.isFinite(fit.qMaxFit)
      ? `[${fit.qMinFit.toFixed(2)}, ${fit.qMaxFit.toFixed(2)}]`
      : '—';
}

function renderMstmScattering() {
  if (isEmbedMode || !state.mstmData || state.activeTab !== 'mstm') return;
  drawMstmScatteringChart(els.mstmCanvas, state.mstmData, { activeId: state.activeMstmId });

  const rows = Array.from(els.mstmRunsBody.querySelectorAll('tr'));
  for (const row of rows) {
    row.classList.toggle('active', row.dataset.runId === state.activeMstmId);
  }
}

function populateMstmSection() {
  const data = state.mstmData;
  if (!data) return;

  const ref = data.refractiveIndex || {};
  els.mstmMeta.textContent = `${data.wavelengthNote || 'MSTM v2.2 fixed/random orientation'} · m = ${ref.n ?? '—'} + ${ref.k ?? '—'}i · monomer size x_m = ${data.monomerSizeParam ?? '—'}`;

  els.mstmRunsBody.innerHTML = '';
  const runs = Array.isArray(data.runs) ? data.runs : [];
  if (!state.activeMstmId && runs.length > 0) {
    state.activeMstmId = runs[0].id;
  }

  runs.forEach((run, idx) => {
    const color = MSTM_RUN_COLORS[idx % MSTM_RUN_COLORS.length];
    const tr = document.createElement('tr');
    tr.dataset.runId = run.id;
    tr.classList.toggle('active', run.id === state.activeMstmId);

    const tdLabel = document.createElement('td');
    const dot = document.createElement('span');
    dot.className = 'mstm-run-dot';
    dot.style.backgroundColor = color;
    tdLabel.appendChild(dot);
    tdLabel.appendChild(document.createTextNode(run.label || run.id));

    const tdParams = document.createElement('td');
    tdParams.textContent = `${fmt(run.df, 2)} / ${fmt(run.kf, 2)} / ${run.n}`;

    const tdQext = document.createElement('td');
    tdQext.textContent = fmt(run.qExt, 3);

    const tdQabs = document.createElement('td');
    tdQabs.textContent = fmt(run.qAbs, 3);

    const tdQsca = document.createElement('td');
    tdQsca.textContent = fmt(run.qSca, 3);

    const tdSsa = document.createElement('td');
    tdSsa.textContent = fmt(run.ssa, 3);

    const tdG = document.createElement('td');
    tdG.textContent = fmt(run.asymmetryG, 3);

    const tdAction = document.createElement('td');
    const simBtn = document.createElement('button');
    simBtn.type = 'button';
    simBtn.className = 'btn btn-secondary btn-xs';
    simBtn.textContent = '3D View';
    simBtn.title = `Generate 3D morphology with Df=${run.df}, kf=${run.kf}, N=${run.n}`;
    simBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      state.activeMstmId = run.id;
      renderMstmScattering();
      generateFromParams({
        df: run.df,
        kf: run.kf,
        n: run.n,
        seed: state.seed,
        sourceLabel: `MSTM: ${run.label || run.id}`,
      });
    });
    tdAction.appendChild(simBtn);

    tr.append(tdLabel, tdParams, tdQext, tdQabs, tdQsca, tdSsa, tdG, tdAction);
    tr.addEventListener('click', () => {
      state.activeMstmId = run.id;
      renderMstmScattering();
    });
    els.mstmRunsBody.appendChild(tr);
  });
}

function renderActiveAnalysis() {
  if (isEmbedMode) return;
  if (state.activeTab === 'micrograph') {
    els.analysisStatus.textContent = 'Synced to 3D camera';
    renderMicrograph(true);
  } else if (state.activeTab === 'sf') {
    els.analysisStatus.textContent = 'Debye 3D pair-correlation S(q)';
    renderStructureFactor();
  } else if (state.activeTab === 'mstm') {
    els.analysisStatus.textContent = 'Precomputed MSTM v2.2 runs';
    renderMstmScattering();
  }
}

function switchTab(tabName) {
  state.activeTab = tabName;
  for (const btn of els.tabButtons) {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  }
  for (const [key, panel] of Object.entries(els.tabPanels)) {
    panel.hidden = key !== tabName;
  }
  // Wait one frame so newly revealed canvas has laid-out clientWidth/clientHeight
  requestAnimationFrame(() => renderActiveAnalysis());
}

function handleCameraChange() {
  scheduleMicrographUpdate();
}

// File Import & Export
async function handleImportedFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = parseAggregateText(text, file.name);
    if (!parsed.ok || !parsed.monomers || parsed.monomers.length === 0) {
      setImportStatus(parsed.error || `Could not parse ${file.name}`, true);
      return;
    }
    const monomers = normalizeMonomers(parsed.monomers);
    setImportStatus(`Loaded ${monomers.length} monomers (${parsed.format || 'text'})`);
    syncControlsFromParams(null, null, monomers.length);
    applyAggregate({
      monomers,
      stats: parsed.stats,
      df: null,
      kf: null,
      sourceLabel: file.name,
      presetId: null,
    });
  } catch (err) {
    setImportStatus(`Failed to read ${file.name}: ${err.message}`, true);
  }
}

function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadDataUrl(filename, dataUrl) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// Embed Modal
function buildEmbedUrl(presetValue) {
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('embed', '1');
  if (presetValue && presetValue !== '__current__') {
    url.searchParams.set('preset', presetValue);
  } else if (!state.activePresetId) {
    url.searchParams.set('df', fmt(state.targetDf ?? 1.82, 2));
    url.searchParams.set('kf', fmt(state.targetKf ?? 1.3, 2));
    url.searchParams.set('n', String(state.monomers.length || 100));
    url.searchParams.set('seed', String(state.seed));
  } else {
    url.searchParams.set('preset', state.activePresetId);
  }
  return url.toString();
}

function refreshEmbedSnippet() {
  const height = clamp(Number(els.modalEmbedHeight.value) || 520, 260, 1200);
  const embedUrl = buildEmbedUrl(els.modalEmbedPreset.value);
  els.modalEmbedPreview.href = embedUrl;
  els.embedCode.value = `<iframe\n  src="${embedUrl}"\n  width="100%"\n  height="${height}"\n  style="border:1px solid #b8b2a8;background:#ffffff;"\n  loading="lazy"\n  title="Interactive 3D Fractal Aggregate Simulation"\n></iframe>`;
}

function openEmbedModal() {
  els.modalEmbedPreset.innerHTML = '';
  const currentOpt = document.createElement('option');
  currentOpt.value = '__current__';
  currentOpt.textContent = 'Current Aggregate';
  els.modalEmbedPreset.appendChild(currentOpt);
  for (const p of state.presets) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.name} (Df=${fmt(p.df, 2)}, N=${p.n})`;
    els.modalEmbedPreset.appendChild(opt);
  }
  if (state.activePresetId) {
    els.modalEmbedPreset.value = state.activePresetId;
  }
  refreshEmbedSnippet();
  els.embedModal.hidden = false;
}

function closeEmbedModal() {
  els.embedModal.hidden = true;
}

function populatePresetControls() {
  if (els.presetChips) {
    els.presetChips.innerHTML = '';
    for (const preset of state.presets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-chip';
      btn.dataset.presetId = preset.id;
      btn.title = preset.description || `${preset.name} (N=${preset.n})`;
      btn.textContent = preset.name;
      btn.addEventListener('click', () => loadPreset(preset.id));
      els.presetChips.appendChild(btn);
    }
  }

  if (els.embedPresetSelect) {
    els.embedPresetSelect.innerHTML = '';
    for (const preset of state.presets) {
      const opt = document.createElement('option');
      opt.value = preset.id;
      opt.textContent = preset.name;
      els.embedPresetSelect.appendChild(opt);
    }
  }
}

function bindEvents() {
  // Tabs
  for (const btn of els.tabButtons) {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  }

  // Playback
  els.btnPlay.addEventListener('click', () => {
    if (state.playing) {
      stopPlayback();
    } else {
      startPlayback();
    }
  });
  els.scrubber.addEventListener('input', () => {
    setVisibleCount(Number(els.scrubber.value));
  });
  els.btnPlaybackEnd.addEventListener('click', () => {
    setVisibleCount(state.monomers.length);
  });

  // Generator Sliders
  const onSliderInput = () => {
    els.valDf.textContent = fmt(Number(els.sliderDf.value), 2);
    els.valKf.textContent = fmt(Number(els.sliderKf.value), 2);
    els.valN.textContent = String(Math.round(Number(els.sliderN.value)));
    clearTimeout(sliderDebounceTimer);
    sliderDebounceTimer = setTimeout(regenerateFromSliders, 65);
  };
  els.sliderDf.addEventListener('input', onSliderInput);
  els.sliderKf.addEventListener('input', onSliderInput);
  els.sliderN.addEventListener('input', onSliderInput);

  els.btnGenerate.addEventListener('click', regenerateFromSliders);
  els.inputSeed.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') regenerateFromSliders();
  });
  els.btnRandomize.addEventListener('click', () => {
    const newSeed = Math.floor(Math.random() * 900000) + 1000;
    els.inputSeed.value = String(newSeed);
    regenerateFromSliders();
  });

  // Appearance & View Toggles
  for (const btn of els.colorModeButtons) {
    btn.addEventListener('click', () => setColorMode(btn.dataset.mode));
  }
  els.toggleRg.addEventListener('change', () => {
    state.showRg = els.toggleRg.checked;
    syncRendererOptions();
  });
  els.toggleGrid.addEventListener('change', () => {
    state.showGrid = els.toggleGrid.checked;
    syncRendererOptions();
  });
  els.toggleAutorotate.addEventListener('change', () => {
    state.autoRotate = els.toggleAutorotate.checked;
    syncRendererOptions();
  });
  els.btnResetView.addEventListener('click', () => {
    renderer.resetCamera();
    scheduleMicrographUpdate();
  });

  // Embed quick toolbar
  if (els.embedPresetSelect) {
    els.embedPresetSelect.addEventListener('change', () => {
      loadPreset(els.embedPresetSelect.value);
    });
  }
  if (els.embedColorSelect) {
    els.embedColorSelect.addEventListener('change', () => {
      setColorMode(els.embedColorSelect.value);
    });
  }
  if (els.embedBtnRg) {
    els.embedBtnRg.addEventListener('click', () => {
      state.showRg = !state.showRg;
      syncRendererOptions();
    });
  }
  if (els.embedBtnRotate) {
    els.embedBtnRotate.addEventListener('click', () => {
      state.autoRotate = !state.autoRotate;
      syncRendererOptions();
    });
  }
  if (els.embedBtnReset) {
    els.embedBtnReset.addEventListener('click', () => renderer.resetCamera());
  }
  if (els.embedOpenFull) {
    const fullUrl = new URL(window.location.href);
    fullUrl.searchParams.delete('embed');
    els.embedOpenFull.href = fullUrl.toString();
  }

  // Micrograph box-count grid toggle
  els.toggleBoxGrid.addEventListener('change', () => {
    state.showBoxGrid = els.toggleBoxGrid.checked;
    renderMicrograph(false);
  });

  // Import & Drag-Drop
  els.btnUploadFile.addEventListener('click', () => els.fileInput.click());
  els.fileInput.addEventListener('change', () => {
    const file = els.fileInput.files && els.fileInput.files[0];
    if (file) handleImportedFile(file);
    els.fileInput.value = '';
  });

  const wireDropTarget = (el, onStateChange) => {
    if (!el) return;
    let dragDepth = 0;
    el.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragDepth += 1;
      onStateChange(true);
    });
    el.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    el.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) onStateChange(false);
    });
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      onStateChange(false);
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleImportedFile(file);
    });
  };

  wireDropTarget(els.viewportDropzone, (active) => {
    els.dropOverlay.hidden = !active;
  });
  wireDropTarget(els.panelDropzone, (active) => {
    els.panelDropzone.classList.toggle('drag-over', active);
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  // Exports
  els.btnExportPos.addEventListener('click', () => {
    if (!state.monomers.length) return;
    downloadTextFile(`fractal_N${state.monomers.length}.pos`, exportPos(state.monomers), 'text/plain;charset=utf-8');
  });
  els.btnExportCsv.addEventListener('click', () => {
    if (!state.monomers.length) return;
    downloadTextFile(`fractal_N${state.monomers.length}.csv`, exportCsv(state.monomers), 'text/csv;charset=utf-8');
  });
  els.btnExportPng.addEventListener('click', () => {
    const dataUrl = renderer.capturePngDataUrl();
    if (dataUrl) {
      downloadDataUrl(`fractal_N${state.monomers.length}.png`, dataUrl);
    }
  });

  // Embed Modal
  els.btnEmbed.addEventListener('click', openEmbedModal);
  els.btnCloseEmbed.addEventListener('click', closeEmbedModal);
  els.embedModal.addEventListener('click', (e) => {
    if (e.target === els.embedModal) closeEmbedModal();
  });
  els.modalEmbedPreset.addEventListener('change', refreshEmbedSnippet);
  els.modalEmbedHeight.addEventListener('input', refreshEmbedSnippet);
  els.btnCopyEmbed.addEventListener('click', async () => {
    const text = els.embedCode.value;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      els.embedCode.select();
      document.execCommand('copy');
    }
    const prev = els.btnCopyEmbed.textContent;
    els.btnCopyEmbed.textContent = 'Copied!';
    setTimeout(() => {
      els.btnCopyEmbed.textContent = prev;
    }, 1500);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.embedModal.hidden) {
      closeEmbedModal();
    }
  });

  // Responsive Resize
  const handleResize = () => {
    renderer.resize();
    if (!isEmbedMode) {
      if (state.activeTab === 'micrograph' && state.micrographData) {
        drawMicrographCanvas(els.micrographCanvas, state.micrographData, { showGrid: state.showBoxGrid });
      } else if (state.activeTab === 'sf' && state.sfData) {
        drawStructureFactorChart(els.sfCanvas, state.sfData, state.targetDf);
      } else if (state.activeTab === 'mstm' && state.mstmData) {
        drawMstmScatteringChart(els.mstmCanvas, state.mstmData, { activeId: state.activeMstmId });
      }
    }
  };
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(handleResize);
    ro.observe(els.viewportDropzone);
  }
  window.addEventListener('resize', handleResize);
}

async function init() {
  renderer = new FractalRenderer(els.viewportCanvas, {
    onCameraChange: handleCameraChange,
  });
  syncRendererOptions();
  setColorMode(state.colorMode);
  bindEvents();

  const [presetsRes, mstmRes] = await Promise.allSettled([
    fetch('./data/presets.json').then((r) => {
      if (!r.ok) throw new Error(`presets.json HTTP ${r.status}`);
      return r.json();
    }),
    fetch('./data/mstm_scattering.json').then((r) => {
      if (!r.ok) throw new Error(`mstm_scattering.json HTTP ${r.status}`);
      return r.json();
    }),
  ]);

  if (presetsRes.status === 'fulfilled' && Array.isArray(presetsRes.value?.presets)) {
    state.presets = presetsRes.value.presets;
    populatePresetControls();
  }

  if (mstmRes.status === 'fulfilled' && mstmRes.value) {
    state.mstmData = mstmRes.value;
    populateMstmSection();
  }

  // Choose initial aggregate from URL params or presets
  const params = new URLSearchParams(window.location.search);
  const urlPreset = params.get('preset');
  const urlDf = params.get('df');
  const urlKf = params.get('kf');
  const urlN = params.get('n');
  const urlSeed = params.get('seed');

  if (urlPreset && state.presets.some((p) => p.id === urlPreset)) {
    loadPreset(urlPreset);
  } else if (urlDf !== null || urlKf !== null || urlN !== null) {
    generateFromParams({
      df: urlDf !== null ? Number(urlDf) : 1.82,
      kf: urlKf !== null ? Number(urlKf) : 1.3,
      n: urlN !== null ? Number(urlN) : 100,
      seed: urlSeed !== null ? Number(urlSeed) : 1337,
    });
  } else if (state.presets.length > 0) {
    const preferred =
      state.presets.find((p) => p.id === 'thesis-300' || Math.abs((p.df ?? 0) - 1.82) < 0.05) ||
      state.presets[0];
    loadPreset(preferred.id);
  } else {
    generateFromParams({ df: 1.82, kf: 1.3, n: 100, seed: 1337 });
  }
}

init();
