// Zero-dependency HiDPI publication-grade scientific charts harmonized with
// therealfrs.github.io warm-paper (#faf9f6 / #ffffff) & deep-maroon (#800000) aesthetic.

const COLORS = {
  bg: '#faf9f6',
  panel: '#ffffff',
  panelSoft: '#faf9f6',
  panelOverlay: 'rgba(250, 249, 246, 0.94)',
  border: '#b8b2a8',
  borderStrong: '#7c776e',
  gridMajor: '#e0dcd4',
  gridMinor: '#f0ece4',
  axis: '#7c776e',
  maroon: '#800000',
  maroonHover: '#d11a2a',
  navy: '#1d4e89',
  forest: '#2a6f4e',
  ochre: '#b36b00',
  textPrimary: '#222222',
  textSecondary: '#555555',
  textMuted: '#666666',
};

const MSTM_PALETTE = [COLORS.navy, COLORS.maroon, COLORS.forest, COLORS.ochre];
const FONT_SANS = '"MS PGothic", "Hiragino Kaku Gothic ProN", "Yu Gothic", Tahoma, "Segoe UI", Arial, sans-serif';
const FONT_MONO = 'ui-monospace, "Courier New", Consolas, monospace';

const SUPERSCRIPTS = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

function toSuperscript(n) {
  return String(n)
    .split('')
    .map((ch) => SUPERSCRIPTS[ch] || ch)
    .join('');
}

function formatPower10(exp) {
  if (exp === 0) return '1';
  if (exp === 1) return '10';
  if (exp === -1) return '0.1';
  if (exp === 2) return '100';
  if (exp === -2) return '0.01';
  return `10${toSuperscript(exp)}`;
}

function prepareCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  const cssW = Math.max(160, canvas.clientWidth || canvas.width || 640);
  const cssH = Math.max(120, canvas.clientHeight || canvas.height || 360);
  const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2.5);
  const pxW = Math.max(1, Math.round(cssW * dpr));
  const pxH = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== pxW || canvas.height !== pxH) {
    canvas.width = pxW;
    canvas.height = pxH;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, cssW, cssH);
  return { ctx, w: cssW, h: cssH };
}

function drawChartHeader(
  ctx,
  xLeft,
  xRight,
  y,
  title,
  rightCandidates = [],
  rightColor = COLORS.textSecondary,
  rightFont = `11px ${FONT_MONO}`
) {
  const maxTitleW = Math.max(40, xRight - xLeft);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `bold 13px ${FONT_SANS}`;
  ctx.fillStyle = COLORS.maroon;
  ctx.fillText(title, xLeft, y, maxTitleW);

  const titleW = Math.min(maxTitleW, ctx.measureText(title).width);
  const availRight = xRight - (xLeft + titleW + 14);
  if (availRight <= 20 || !rightCandidates.length) return;

  ctx.font = rightFont;
  for (const cand of rightCandidates) {
    if (!cand) continue;
    if (ctx.measureText(cand).width <= availRight) {
      ctx.textAlign = 'right';
      ctx.fillStyle = rightColor;
      ctx.fillText(cand, xRight, y);
      break;
    }
  }
}

function drawEmptyState(ctx, w, h, title, message) {
  ctx.fillStyle = COLORS.panel;
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 1;
  ctx.fillRect(12, 12, w - 24, h - 24);
  ctx.strokeRect(12, 12, w - 24, h - 24);

  ctx.fillStyle = COLORS.maroon;
  ctx.font = `bold 13px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, w / 2, h / 2 - 10);

  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = `12px ${FONT_MONO}`;
  ctx.fillText(message, w / 2, h / 2 + 12);
}

function drawLogGridY(ctx, plot, yMinExp, yMaxExp) {
  const ySpan = Math.max(yMaxExp - yMinExp, 1e-6);
  const yToPx = (logVal) => plot.y + plot.h - ((logVal - yMinExp) / ySpan) * plot.h;

  const startDec = Math.floor(yMinExp);
  const endDec = Math.ceil(yMaxExp);

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = `11px ${FONT_MONO}`;

  for (let dec = startDec; dec <= endDec; dec++) {
    for (let m = 2; m <= 9; m++) {
      const val = dec + Math.log10(m);
      if (val < yMinExp || val > yMaxExp) continue;
      const py = yToPx(val);
      ctx.strokeStyle = COLORS.gridMinor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plot.x, py);
      ctx.lineTo(plot.x + plot.w, py);
      ctx.stroke();
    }

    if (dec >= yMinExp - 1e-6 && dec <= yMaxExp + 1e-6) {
      const py = yToPx(dec);
      ctx.strokeStyle = COLORS.gridMajor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plot.x, py);
      ctx.lineTo(plot.x + plot.w, py);
      ctx.stroke();

      ctx.fillStyle = COLORS.textSecondary;
      ctx.fillText(formatPower10(dec), plot.x - 8, py);
    }
  }
  return yToPx;
}

function drawLogGridX(ctx, plot, xMinExp, xMaxExp) {
  const xSpan = Math.max(xMaxExp - xMinExp, 1e-6);
  const xToPx = (logVal) => plot.x + ((logVal - xMinExp) / xSpan) * plot.w;

  const startDec = Math.floor(xMinExp);
  const endDec = Math.ceil(xMaxExp);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `11px ${FONT_MONO}`;

  for (let dec = startDec; dec <= endDec; dec++) {
    for (let m = 2; m <= 9; m++) {
      const val = dec + Math.log10(m);
      if (val < xMinExp || val > xMaxExp) continue;
      const px = xToPx(val);
      ctx.strokeStyle = COLORS.gridMinor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, plot.y);
      ctx.lineTo(px, plot.y + plot.h);
      ctx.stroke();
    }

    if (dec >= xMinExp - 1e-6 && dec <= xMaxExp + 1e-6) {
      const px = xToPx(dec);
      ctx.strokeStyle = COLORS.gridMajor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, plot.y);
      ctx.lineTo(px, plot.y + plot.h);
      ctx.stroke();

      ctx.fillStyle = COLORS.textSecondary;
      ctx.fillText(formatPower10(dec), px, plot.y + plot.h + 7);
    }
  }
  return xToPx;
}

// ============================================================================
// 1. Bright-Field 2D TEM Micrograph & Maroon Box-Counting Overlay
// ============================================================================

export function drawMicrographCanvas(canvas, micrographData, options = {}) {
  if (!canvas) return;
  const { showGrid = true } = options || {};
  const { ctx, w, h } = prepareCanvas(canvas);

  if (
    !micrographData ||
    !micrographData.grid ||
    !micrographData.width ||
    !micrographData.height
  ) {
    drawEmptyState(ctx, w, h, '2D TEM Micrograph', 'Orbit or load an aggregate to compute projection.');
    return;
  }

  const gw = micrographData.width;
  const gh = micrographData.height;
  const grid = micrographData.grid;

  const hasWidePanel = w >= 520;
  const pad = 14;
  const headerH = 26;
  const availH = h - pad * 2 - headerH;
  const sidePanelW = hasWidePanel ? Math.min(255, Math.max(195, w * 0.40)) : 0;
  const gap = hasWidePanel ? 14 : 0;
  const availW = w - pad * 2 - sidePanelW - gap;
  const viewSize = Math.max(80, Math.min(availW, availH));
  const vx = hasWidePanel ? pad : (w - viewSize) / 2;
  const vy = pad + headerH + Math.max(0, (availH - viewSize) / 2);

  // Header
  const boxDf = micrographData.boxCount?.df;
  const boxR2 = micrographData.boxCount?.rSquared;
  const rightCands = Number.isFinite(boxDf)
    ? [
        Number.isFinite(boxR2) ? `Df,box = ${boxDf.toFixed(2)}  R²=${boxR2.toFixed(3)}` : '',
        `Df,box = ${boxDf.toFixed(2)}`,
      ]
    : [];
  drawChartHeader(ctx, pad, w - pad, pad + 10, '2D TEM Projection', rightCands, COLORS.textPrimary, `11px ${FONT_MONO}`);

  // Bright-field TEM paper viewport
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(vx, vy, viewSize, viewSize);

  ctx.save();
  ctx.beginPath();
  ctx.rect(vx, vy, viewSize, viewSize);
  ctx.clip();

  // Subtle archival TEM reticle
  const cx = vx + viewSize / 2;
  const cy = vy + viewSize / 2;
  ctx.strokeStyle = COLORS.gridMajor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, viewSize * 0.44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(vx, cy);
  ctx.lineTo(vx + viewSize, cy);
  ctx.moveTo(cx, vy);
  ctx.lineTo(cx, vy + viewSize);
  ctx.stroke();

  // Bright-field carbonaceous soot silhouette (#1f1e1c interior, #0e0d0c crisp perimeter)
  const off = document.createElement('canvas');
  off.width = gw;
  off.height = gh;
  const offCtx = off.getContext('2d');
  const img = offCtx.createImageData(gw, gh);
  const px = img.data;

  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const idx = y * gw + x;
      if (grid[idx] > 0) {
        const isEdge =
          x === 0 ||
          x === gw - 1 ||
          y === 0 ||
          y === gh - 1 ||
          grid[idx - 1] === 0 ||
          grid[idx + 1] === 0 ||
          grid[idx - gw] === 0 ||
          grid[idx + gw] === 0;
        const p = idx * 4;
        if (isEdge) {
          px[p] = 14;
          px[p + 1] = 13;
          px[p + 2] = 12;
          px[p + 3] = 250;
        } else {
          px[p] = 31;
          px[p + 1] = 30;
          px[p + 2] = 28;
          px[p + 3] = 240;
        }
      }
    }
  }
  offCtx.putImageData(img, 0, 0);

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(off, vx, vy, viewSize, viewSize);
  ctx.imageSmoothingEnabled = true;

  // Delicate #800000 (maroon) box-counting grid overlay
  let chosenBoxSize = 0;
  let occupiedBoxes = 0;
  if (showGrid) {
    const pts = micrographData.boxCount?.points || [];
    const targetSize = Math.max(4, Math.round(gw / 16));
    if (pts.length > 0) {
      let best = pts[0].boxSize;
      let bestDiff = Math.abs(best - targetSize);
      for (const pt of pts) {
        const d = Math.abs(pt.boxSize - targetSize);
        if (d < bestDiff) {
          bestDiff = d;
          best = pt.boxSize;
        }
      }
      chosenBoxSize = Math.max(2, best);
    } else {
      chosenBoxSize = targetSize;
    }

    const cols = Math.ceil(gw / chosenBoxSize);
    const rows = Math.ceil(gh / chosenBoxSize);
    const cellW = (chosenBoxSize / gw) * viewSize;
    const cellH = (chosenBoxSize / gh) * viewSize;

    ctx.strokeStyle = 'rgba(128, 0, 0, 0.13)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let c = 1; c < cols; c++) {
      const gx = vx + c * cellW;
      ctx.moveTo(gx, vy);
      ctx.lineTo(gx, vy + viewSize);
    }
    for (let r = 1; r < rows; r++) {
      const gy = vy + r * cellH;
      ctx.moveTo(vx, gy);
      ctx.lineTo(vx + viewSize, gy);
    }
    ctx.stroke();

    for (let br = 0; br < rows; br++) {
      const y0 = br * chosenBoxSize;
      const y1 = Math.min(gh, y0 + chosenBoxSize);
      for (let bc = 0; bc < cols; bc++) {
        const x0 = bc * chosenBoxSize;
        const x1 = Math.min(gw, x0 + chosenBoxSize);
        let hit = false;
        for (let y = y0; y < y1 && !hit; y++) {
          const rowOff = y * gw;
          for (let x = x0; x < x1; x++) {
            if (grid[rowOff + x] > 0) {
              hit = true;
              break;
            }
          }
        }
        if (hit) {
          occupiedBoxes++;
          const rx = vx + bc * cellW;
          const ry = vy + br * cellH;
          const rw = Math.min(cellW, vx + viewSize - rx);
          const rh = Math.min(cellH, vy + viewSize - ry);
          ctx.fillStyle = 'rgba(128, 0, 0, 0.065)';
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeStyle = 'rgba(128, 0, 0, 0.56)';
          ctx.lineWidth = 1;
          ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(0, rw - 1), Math.max(0, rh - 1));
        }
      }
    }
  }

  // Sharp corner resolution / box badge
  const badgeText = showGrid
    ? `${gw}×${gh} px · box ε=${chosenBoxSize}px (${occupiedBoxes})`
    : `${gw}×${gh} px`;
  ctx.font = `10.5px ${FONT_MONO}`;
  const bw = ctx.measureText(badgeText).width + 12;
  ctx.fillStyle = COLORS.panelOverlay;
  ctx.fillRect(vx + 6, vy + viewSize - 24, bw, 18);
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(vx + 6, vy + viewSize - 24, bw, 18);
  ctx.fillStyle = COLORS.textPrimary;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, vx + 12, vy + viewSize - 15);

  ctx.restore();

  // Sharp viewport border
  ctx.strokeStyle = COLORS.borderStrong;
  ctx.lineWidth = 1;
  ctx.strokeRect(vx, vy, viewSize, viewSize);

  // Side panel: Box-Counting Scaling Plot + Morphology Telemetry
  if (hasWidePanel) {
    const sx = vx + viewSize + gap;
    const sy = vy;
    const sw = w - pad - sx;
    const sh = viewSize;

    const chartH = Math.min(sh * 0.56, 175);
    if (sw >= 150 && chartH >= 100) {
      drawBoxCountMiniPlot(ctx, sx, sy, sw, chartH, micrographData.boxCount);
    }

    const statsY = sy + chartH + 10;
    const statsH = sy + sh - statsY;
    if (statsH >= 64) {
      drawMicrographMetricsBox(ctx, sx, statsY, sw, statsH, micrographData);
    }
  }
}

function drawBoxCountMiniPlot(ctx, x, y, w, h, boxCount) {
  ctx.fillStyle = COLORS.panel;
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 1;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `bold 11px ${FONT_SANS}`;
  ctx.fillStyle = COLORS.maroon;
  ctx.fillText('Box-Counting Fit', x + 10, y + 14);

  const pts = (boxCount?.points || []).filter(
    (p) => Number.isFinite(p.logInvBox) && Number.isFinite(p.logCount)
  );
  if (pts.length < 2) {
    ctx.fillStyle = COLORS.textMuted;
    ctx.font = `11px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText('Insufficient box samples', x + w / 2, y + h / 2);
    return;
  }

  const px = x + 32;
  const py = y + 26;
  const pw = w - 42;
  const ph = h - 46;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let sumX = 0;
  let sumY = 0;
  for (const p of pts) {
    if (p.logInvBox < minX) minX = p.logInvBox;
    if (p.logInvBox > maxX) maxX = p.logInvBox;
    if (p.logCount < minY) minY = p.logCount;
    if (p.logCount > maxY) maxY = p.logCount;
    sumX += p.logInvBox;
    sumY += p.logCount;
  }
  const padX = Math.max((maxX - minX) * 0.1, 0.1);
  const padY = Math.max((maxY - minY) * 0.14, 0.1);
  minX -= padX;
  maxX += padX;
  minY -= padY;
  maxY += padY;

  const toX = (v) => px + ((v - minX) / (maxX - minX)) * pw;
  const toY = (v) => py + ph - ((v - minY) / (maxY - minY)) * ph;

  ctx.strokeStyle = COLORS.axis;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px, py + ph);
  ctx.lineTo(px + pw, py + ph);
  ctx.stroke();

  const slope = Number.isFinite(boxCount?.df) ? boxCount.df : 1.8;
  const meanX = sumX / pts.length;
  const meanY = sumY / pts.length;
  const x0 = minX + padX * 0.4;
  const x1 = maxX - padX * 0.4;
  const y0 = meanY + slope * (x0 - meanX);
  const y1 = meanY + slope * (x1 - meanX);

  ctx.save();
  ctx.beginPath();
  ctx.rect(px, py, pw, ph);
  ctx.clip();

  ctx.strokeStyle = COLORS.maroon;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(toX(x0), toY(y0));
  ctx.lineTo(toX(x1), toY(y1));
  ctx.stroke();
  ctx.setLineDash([]);

  for (const p of pts) {
    ctx.fillStyle = COLORS.navy;
    ctx.beginPath();
    ctx.arc(toX(p.logInvBox), toY(p.logCount), 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = `10px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('log(1/ε)', px + pw / 2, py + ph + 4);

  ctx.save();
  ctx.translate(x + 11, py + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('log N', 0, 0);
  ctx.restore();
}

function drawMicrographMetricsBox(ctx, x, y, w, h, d) {
  ctx.fillStyle = COLORS.panel;
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 1;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);

  const rows = [
    ['N_proj', Number.isFinite(d.nProj) ? d.nProj.toFixed(1) : '—', COLORS.textPrimary],
    ['Overlap', Number.isFinite(d.overlapRatio) ? `${(d.overlapRatio * 100).toFixed(1)}%` : '—', COLORS.maroon],
    ['L_max / W', Number.isFinite(d.lMax) && Number.isFinite(d.widthPerp) ? `${d.lMax.toFixed(1)} / ${d.widthPerp.toFixed(1)}` : '—', COLORS.textPrimary],
    ['Rg,2D', Number.isFinite(d.rg2d) ? d.rg2d.toFixed(2) : '—', COLORS.navy],
  ];

  const rowH = Math.min(24, (h - 12) / rows.length);
  ctx.font = `11px ${FONT_MONO}`;
  ctx.textBaseline = 'middle';

  rows.forEach(([label, val, col], idx) => {
    const ry = y + 8 + (idx + 0.5) * rowH;
    if (ry > y + h - 6) return;
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.textSecondary;
    ctx.fillText(label, x + 10, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = col;
    ctx.fillText(val, x + w - 10, ry);
  });
}

// ============================================================================
// 2. White-Paper 3D Structure Factor S(q) Log-Log Plot
// ============================================================================

export function drawStructureFactorChart(canvas, sfData, targetDf) {
  if (!canvas) return;
  const { ctx, w, h } = prepareCanvas(canvas);

  const rawPoints = sfData?.points || [];
  const valid = rawPoints.filter(
    (p) => Number.isFinite(p.q) && p.q > 0 && Number.isFinite(p.sq) && p.sq > 0
  );

  if (valid.length < 2) {
    drawEmptyState(ctx, w, h, '3D Structure Factor S(q)', 'No valid scattering wavevector points available.');
    return;
  }

  const fit = sfData.fit || {};
  const pad = { left: 62, right: 22, top: 40, bottom: 48 };
  const plot = {
    x: pad.left,
    y: pad.top,
    w: Math.max(80, w - pad.left - pad.right),
    h: Math.max(60, h - pad.top - pad.bottom),
  };

  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  const logPts = valid.map((p) => {
    const lx = Math.log10(p.q);
    const ly = Math.log10(p.sq);
    if (lx < xMin) xMin = lx;
    if (lx > xMax) xMax = lx;
    if (ly < yMin) yMin = ly;
    if (ly > yMax) yMax = ly;
    return { q: p.q, sq: p.sq, lx, ly, raw: p };
  });

  const xPad = Math.max((xMax - xMin) * 0.05, 0.08);
  const yPad = Math.max((yMax - yMin) * 0.14, 0.15);
  xMin -= xPad;
  xMax += xPad;
  yMin -= yPad * 0.7;
  yMax += yPad * 1.15;

  // Header with collision guard
  const summaryParts = [];
  if (Number.isFinite(fit.dfEstimate)) summaryParts.push(`Df(fit) = ${fit.dfEstimate.toFixed(2)}`);
  if (Number.isFinite(targetDf)) summaryParts.push(`Target = ${targetDf.toFixed(2)}`);
  if (Number.isFinite(fit.rSquared)) summaryParts.push(`R² = ${fit.rSquared.toFixed(3)}`);
  const sfCands = [
    summaryParts.join('  ·  '),
    Number.isFinite(fit.dfEstimate) && Number.isFinite(targetDf)
      ? `Df = ${fit.dfEstimate.toFixed(2)} · Target = ${targetDf.toFixed(2)}`
      : '',
    Number.isFinite(fit.dfEstimate) ? `Df = ${fit.dfEstimate.toFixed(2)}` : '',
  ];
  drawChartHeader(ctx, pad.left, w - pad.right, 18, '3D Structure Factor S(q)', sfCands, COLORS.textPrimary, `11.5px ${FONT_MONO}`);

  // White paper plot area
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(plot.x, plot.y, plot.w, plot.h);

  const xToPx = drawLogGridX(ctx, plot, xMin, xMax);
  const yToPx = drawLogGridY(ctx, plot, yMin, yMax);

  const hasFitWindow =
    Number.isFinite(fit.qMinFit) &&
    Number.isFinite(fit.qMaxFit) &&
    fit.qMinFit > 0 &&
    fit.qMaxFit > fit.qMinFit;

  const fitStartX = hasFitWindow ? xToPx(Math.log10(fit.qMinFit)) : plot.x;
  const fitEndX = hasFitWindow ? xToPx(Math.log10(fit.qMaxFit)) : plot.x + plot.w;

  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x, plot.y, plot.w, plot.h);
  ctx.clip();

  if (hasFitWindow) {
    const bandX0 = Math.max(plot.x, fitStartX);
    const bandX1 = Math.min(plot.x + plot.w, fitEndX);
    if (bandX1 > bandX0) {
      ctx.fillStyle = 'rgba(128, 0, 0, 0.04)';
      ctx.fillRect(bandX0, plot.y, bandX1 - bandX0, plot.h);
    }

    ctx.strokeStyle = 'rgba(128, 0, 0, 0.35)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(fitStartX, plot.y);
    ctx.lineTo(fitStartX, plot.y + plot.h);
    ctx.moveTo(fitEndX, plot.y);
    ctx.lineTo(fitEndX, plot.y + plot.h);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = `10.5px ${FONT_MONO}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';

    const guinierW = bandX0 - plot.x;
    if (guinierW >= 54) {
      ctx.fillStyle = COLORS.textMuted;
      ctx.fillText('Guinier', plot.x + guinierW / 2, plot.y + 8);
    }
    const fractalW = bandX1 - bandX0;
    if (fractalW >= 90) {
      ctx.fillStyle = COLORS.maroon;
      ctx.fillText('Fractal Regime', bandX0 + fractalW / 2, plot.y + 8);
    }
    const porodW = plot.x + plot.w - bandX1;
    if (porodW >= 62) {
      ctx.fillStyle = COLORS.textMuted;
      ctx.fillText('Porod', bandX1 + porodW / 2, plot.y + 8);
    }
  }

  // #1d4e89 S(q) polyline
  ctx.strokeStyle = COLORS.navy;
  ctx.lineWidth = 2;
  ctx.beginPath();
  logPts.forEach((p, i) => {
    const px = xToPx(p.lx);
    const py = yToPx(p.ly);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();

  for (const p of logPts) {
    const inFit = hasFitWindow && p.q >= fit.qMinFit && p.q <= fit.qMaxFit;
    ctx.fillStyle = inFit ? COLORS.navy : 'rgba(29, 78, 137, 0.55)';
    ctx.beginPath();
    ctx.arc(xToPx(p.lx), yToPx(p.ly), inFit ? 3.1 : 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // #800000 dashed -Df power-law fit line
  if (Number.isFinite(fit.slope) && Number.isFinite(fit.intercept)) {
    const sample = valid[Math.floor(valid.length / 2)];
    const isNaturalLog =
      Number.isFinite(sample.logQ) &&
      Math.abs(sample.logQ - Math.log(sample.q)) < Math.abs(sample.logQ - Math.log10(sample.q)) - 1e-4;

    const evalFitLog10 = (q) =>
      isNaturalLog
        ? (fit.slope * Math.log(q) + fit.intercept) / Math.LN10
        : fit.slope * Math.log10(q) + fit.intercept;

    const qA = hasFitWindow ? fit.qMinFit * 0.72 : valid[0].q;
    const qB = hasFitWindow ? fit.qMaxFit * 1.35 : valid[valid.length - 1].q;
    const pAx = xToPx(Math.log10(qA));
    const pAy = yToPx(evalFitLog10(qA));
    const pBx = xToPx(Math.log10(qB));
    const pBy = yToPx(evalFitLog10(qB));

    ctx.strokeStyle = COLORS.maroon;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    ctx.moveTo(pAx, pAy);
    ctx.lineTo(pBx, pBy);
    ctx.stroke();
    ctx.setLineDash([]);

    const midX = clamp((pAx + pBx) * 0.5, plot.x + 64, plot.x + plot.w - 64);
    const midY = clamp((pAy + pBy) * 0.5 - 18, plot.y + 28, plot.y + plot.h - 24);
    const label = `slope = ${fit.slope.toFixed(2)}`;
    ctx.font = `bold 11px ${FONT_MONO}`;
    const lw = ctx.measureText(label).width + 14;
    ctx.fillStyle = COLORS.panelOverlay;
    ctx.fillRect(midX - lw / 2, midY - 10, lw, 20);
    ctx.strokeStyle = COLORS.maroon;
    ctx.lineWidth = 1;
    ctx.strokeRect(midX - lw / 2, midY - 10, lw, 20);
    ctx.fillStyle = COLORS.maroon;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, midX, midY);
  }

  ctx.restore();

  // Sharp border
  ctx.strokeStyle = COLORS.borderStrong;
  ctx.lineWidth = 1;
  ctx.strokeRect(plot.x, plot.y, plot.w, plot.h);

  // Axis labels
  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = `11.5px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('Scattering Vector q (a⁻¹)', plot.x + plot.w / 2, h - 6);

  ctx.save();
  ctx.translate(15, plot.y + plot.h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('Structure Factor S(q)', 0, 0);
  ctx.restore();
}

// ============================================================================
// 3. White-Paper MSTM v2.2 Scattering Phase Function S11(theta)
// ============================================================================

export function drawMstmScatteringChart(canvas, mstmData, options = {}) {
  if (!canvas) return;
  const { activeId } = options || {};
  const { ctx, w, h } = prepareCanvas(canvas);

  const runs = mstmData?.runs || [];
  if (!runs.length) {
    drawEmptyState(ctx, w, h, 'MSTM v2.2 Light Scattering', 'No scattering phase function runs loaded.');
    return;
  }

  const pad = { left: 62, right: 22, top: 40, bottom: 48 };
  const plot = {
    x: pad.left,
    y: pad.top,
    w: Math.max(100, w - pad.left - pad.right),
    h: Math.max(80, h - pad.top - pad.bottom),
  };

  let yMin = Infinity;
  let yMax = -Infinity;
  for (const run of runs) {
    const s11 = run.s11 || [];
    for (let i = 0; i < s11.length; i++) {
      const val = s11[i];
      if (Number.isFinite(val) && val > 0) {
        const ly = Math.log10(val);
        if (ly < yMin) yMin = ly;
        if (ly > yMax) yMax = ly;
      }
    }
  }
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    drawEmptyState(ctx, w, h, 'MSTM v2.2 Light Scattering', 'No positive S11(θ) values found.');
    return;
  }
  yMin = Math.floor((yMin - 0.15) * 2) / 2;
  yMax = Math.ceil((yMax + 0.15) * 2) / 2;

  // Header with collision guard
  const ref = mstmData.refractiveIndex;
  const baseOpt = [];
  if (ref && Number.isFinite(ref.n) && Number.isFinite(ref.k)) {
    baseOpt.push(`m = ${ref.n.toFixed(2)} + ${ref.k.toFixed(2)}i`);
  }
  if (Number.isFinite(mstmData.monomerSizeParam)) {
    baseOpt.push(`xᵥ = ${mstmData.monomerSizeParam.toFixed(3)}`);
  }
  const mstmCands = [
    mstmData.wavelengthNote ? [...baseOpt, mstmData.wavelengthNote].join(' · ') : '',
    baseOpt.join(' · '),
    baseOpt[0] || '',
  ];
  drawChartHeader(
    ctx,
    pad.left,
    w - pad.right,
    18,
    'MSTM v2.2 Scattering Phase Function S₁₁(θ)',
    mstmCands,
    COLORS.textSecondary,
    `11px ${FONT_MONO}`
  );

  // White paper plot area
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(plot.x, plot.y, plot.w, plot.h);

  const xToPx = (deg) => plot.x + (clamp(deg, 0, 180) / 180) * plot.w;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `11px ${FONT_MONO}`;
  for (let deg = 0; deg <= 180; deg += 30) {
    const px = xToPx(deg);
    ctx.strokeStyle = deg === 0 || deg === 180 ? COLORS.axis : COLORS.gridMajor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, plot.y);
    ctx.lineTo(px, plot.y + plot.h);
    ctx.stroke();

    ctx.fillStyle = COLORS.textSecondary;
    ctx.fillText(`${deg}°`, px, plot.y + plot.h + 7);
  }

  const yToPx = drawLogGridY(ctx, plot, yMin, yMax);

  const hasExplicitActive = activeId != null && runs.some((r) => r.id === activeId);
  const resolvedActive = hasExplicitActive
    ? runs.find((r) => r.id === activeId)
    : runs[0];

  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x, plot.y, plot.w, plot.h);
  ctx.clip();

  const indexedRuns = runs.map((run, idx) => ({
    run,
    idx,
    color: MSTM_PALETTE[idx % MSTM_PALETTE.length],
    isActive: !hasExplicitActive || run.id === activeId,
  }));
  indexedRuns.sort((a, b) => Number(a.isActive) - Number(b.isActive));

  for (const { run, color, isActive } of indexedRuns) {
    const angles = run.anglesDeg || [];
    const s11 = run.s11 || [];
    const len = Math.min(angles.length, s11.length);
    if (len < 2) continue;

    ctx.save();
    ctx.globalAlpha = isActive ? 1.0 : 0.38;
    ctx.strokeStyle = color;
    ctx.lineWidth = isActive ? 2.6 : 1.5;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < len; i++) {
      const val = s11[i];
      if (!Number.isFinite(val) || val <= 0) {
        started = false;
        continue;
      }
      const px = xToPx(angles[i]);
      const py = yToPx(Math.log10(val));
      if (!started) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Sharp outer plot border
  ctx.strokeStyle = COLORS.borderStrong;
  ctx.lineWidth = 1;
  ctx.strokeRect(plot.x, plot.y, plot.w, plot.h);

  // Sharp bordered legend & efficiency callouts
  drawMstmLegendAndCallout(ctx, plot, runs, resolvedActive, hasExplicitActive);

  // Axis labels
  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = `11.5px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('Scattering Angle θ (deg)', plot.x + plot.w / 2, h - 6);

  ctx.save();
  ctx.translate(15, plot.y + plot.h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('Phase Function S₁₁(θ)', 0, 0);
  ctx.restore();
}

function drawMstmLegendAndCallout(ctx, plot, runs, activeRun, hasExplicitActive) {
  const showTable = plot.w >= 340 && plot.h >= 165;
  if (!showTable) return;

  const legendW = Math.min(284, plot.w * 0.56);
  const rowH = 18;
  const legendH = 14 + runs.length * rowH;
  const calloutH = activeRun ? 50 : 0;
  const totalH = legendH + (calloutH ? calloutH + 6 : 0);

  if (totalH > plot.h - 20) return;

  const lx = plot.x + plot.w - legendW - 10;
  const ly = plot.y + 10;

  // Sharp bordered legend box (#faf9f6 + 1px solid #7c776e)
  ctx.fillStyle = COLORS.panelOverlay;
  ctx.fillRect(lx, ly, legendW, legendH);
  ctx.strokeStyle = COLORS.borderStrong;
  ctx.lineWidth = 1;
  ctx.strokeRect(lx, ly, legendW, legendH);

  runs.forEach((run, idx) => {
    const ry = ly + 7 + (idx + 0.5) * rowH;
    const col = MSTM_PALETTE[idx % MSTM_PALETTE.length];
    const isActive = !hasExplicitActive || (activeRun && run.id === activeRun.id);

    ctx.save();
    ctx.globalAlpha = isActive ? 1.0 : 0.55;
    ctx.strokeStyle = col;
    ctx.lineWidth = isActive ? 2.6 : 1.6;
    ctx.beginPath();
    ctx.moveTo(lx + 10, ry);
    ctx.lineTo(lx + 26, ry);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `${isActive ? 'bold' : 'normal'} 11px ${FONT_MONO}`;
    ctx.fillStyle = isActive ? COLORS.textPrimary : COLORS.textSecondary;
    const labelText = run.label || `Df=${run.df}`;
    ctx.fillText(labelText, lx + 34, ry, legendW - 92);

    if (Number.isFinite(run.df)) {
      ctx.textAlign = 'right';
      ctx.font = `bold 10.5px ${FONT_MONO}`;
      ctx.fillStyle = col;
      ctx.fillText(`Df ${run.df.toFixed(2)}`, lx + legendW - 10, ry);
    }
    ctx.restore();
  });

  // Active run efficiency callouts
  if (activeRun) {
    const cy = ly + legendH + 6;
    ctx.fillStyle = COLORS.panelOverlay;
    ctx.fillRect(lx, cy, legendW, calloutH);
    ctx.strokeStyle = COLORS.borderStrong;
    ctx.lineWidth = 1;
    ctx.strokeRect(lx, cy, legendW, calloutH);

    const activeIdx = Math.max(0, runs.indexOf(activeRun));
    const accent = MSTM_PALETTE[activeIdx % MSTM_PALETTE.length];

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 10.5px ${FONT_MONO}`;
    ctx.fillStyle = accent;
    ctx.fillText(`${activeRun.label || 'Active'} Efficiencies`, lx + 10, cy + 14, legendW - 20);

    const fmt = (v) => (Number.isFinite(v) ? v.toFixed(3) : '—');
    const metrics = [
      ['Qext', fmt(activeRun.qExt)],
      ['Qabs', fmt(activeRun.qAbs)],
      ['Qsca', fmt(activeRun.qSca)],
      ...(Number.isFinite(activeRun.ssa) && legendW >= 250 ? [['SSA', fmt(activeRun.ssa)]] : []),
      ['g', fmt(activeRun.asymmetryG)],
    ];
    const colW = (legendW - 20) / metrics.length;
    metrics.forEach(([k, v], i) => {
      const mx = lx + 10 + i * colW;
      ctx.textAlign = 'left';
      ctx.font = `10px ${FONT_MONO}`;
      ctx.fillStyle = COLORS.textSecondary;
      ctx.fillText(k, mx, cy + 29);
      ctx.fillStyle = COLORS.textPrimary;
      ctx.font = `bold 10.5px ${FONT_MONO}`;
      ctx.fillText(v, mx, cy + 41);
    });
  }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
