/**
 * Zero-dependency computational physics engine for 3D soot fractal aggregates.
 *
 * Implements:
 * - Tunable Monte Carlo cluster growth (N = kf * (Rg / a)^Df) faithful to wxFracMap/fractal.cpp
 * - Aggregate statistics matching viewer/fractal_loader.cpp
 * - Parsers & exporters for MSTM .pos, CSV (x,y,z), and whitespace XYZ
 * - Exact Debye 3D structure factor S(q) with fractal-regime log-log Df regression
 * - 2D TEM micrograph projection & box-counting fractal dimension analysis
 */

const TWO_PI = 2.0 * Math.PI;
const MAX_MONOMER_TRIES = 1000;
const MAX_ATTACH_ATTEMPTS = 100000;
const OVERLAP_TOLERANCE_FACTOR = 0.01;
const GRID_OFFSET = 16384;
const GRID_STRIDE = 32768;
const GRID_STRIDE_SQ = GRID_STRIDE * GRID_STRIDE;

function createMulberry32(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeMonomer(m) {
  if (Array.isArray(m)) {
    const r = Number.isFinite(m[3]) && m[3] > 0 ? m[3] : 1.0;
    return { x: Number(m[0]), y: Number(m[1]), z: Number(m[2]), r };
  }
  const r = Number.isFinite(m.r) && m.r > 0 ? m.r : 1.0;
  return { x: Number(m.x), y: Number(m.y), z: Number(m.z), r };
}

function linearRegression(xs, ys) {
  const n = xs.length;
  if (n < 2) {
    return { slope: 0, intercept: n === 1 ? ys[0] : 0, rSquared: 0 };
  }
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let ssXX = 0;
  let ssYY = 0;
  let ssXY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    ssXX += dx * dx;
    ssYY += dy * dy;
    ssXY += dx * dy;
  }

  if (ssXX <= 1e-18) {
    return { slope: 0, intercept: meanY, rSquared: 0 };
  }
  const slope = ssXY / ssXX;
  const intercept = meanY - slope * meanX;
  let rSquared = 0;
  if (ssYY > 1e-18) {
    const corr = (ssXY * ssXY) / (ssXX * ssYY);
    rSquared = Math.max(0, Math.min(1, corr));
  }
  return { slope, intercept, rSquared };
}

function cellKey(ix, iy, iz) {
  return (
    ix +
    GRID_OFFSET +
    (iy + GRID_OFFSET) * GRID_STRIDE +
    (iz + GRID_OFFSET) * GRID_STRIDE_SQ
  );
}

/**
 * Generate a 3D fractal aggregate using the tunable Monte Carlo algorithm
 * from wxFracMap/fractal.cpp: at each step N -> N + 1, sample up to
 * MAX_MONOMER_TRIES non-overlapping point-contacting candidates and keep
 * the monomer whose resulting Rg best matches a * ((N + 1) / kf)^(1 / Df).
 */
export function generateFractal({ df, kf, n, seed, radius = 1.0 } = {}) {
  if (!Number.isFinite(df) || df < 1.0 || df > 3.0) {
    throw new RangeError(`df must be in [1.0, 3.0], got ${df}`);
  }
  if (!Number.isFinite(kf) || kf <= 0.0) {
    throw new RangeError(`kf must be > 0, got ${kf}`);
  }
  if (!Number.isInteger(n) || n < 1) {
    throw new RangeError(`n must be an integer >= 1, got ${n}`);
  }
  if (!Number.isFinite(radius) || radius <= 0.0) {
    throw new RangeError(`radius must be > 0, got ${radius}`);
  }

  let actualSeed;
  if (seed === undefined || seed === null) {
    actualSeed = ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
  } else {
    const numSeed = Number(seed);
    if (!Number.isFinite(numSeed)) {
      throw new RangeError(`seed must be finite, got ${seed}`);
    }
    actualSeed = numSeed >>> 0;
  }

  const rand = createMulberry32(actualSeed);
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const zs = new Float64Array(n);

  const cellSize = 2.0 * radius;
  const invCellSize = 1.0 / cellSize;
  const bondLength = 2.0 * radius;
  const minDist = 2.0 * radius - OVERLAP_TOLERANCE_FACTOR * radius;
  const minDistSq = minDist * minDist;

  const grid = new Map();
  let curN = 0;
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  let sumR2 = 0;

  function gridInsert(idx, x, y, z) {
    const key = cellKey(
      Math.floor(x * invCellSize),
      Math.floor(y * invCellSize),
      Math.floor(z * invCellSize)
    );
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(idx);
  }

  function gridRemove(idx, x, y, z) {
    const key = cellKey(
      Math.floor(x * invCellSize),
      Math.floor(y * invCellSize),
      Math.floor(z * invCellSize)
    );
    const bucket = grid.get(key);
    if (!bucket) return;
    const pos = bucket.indexOf(idx);
    if (pos !== -1) {
      bucket.splice(pos, 1);
      if (bucket.length === 0) grid.delete(key);
    }
  }

  function hasOverlap(cx, cy, cz) {
    if (curN <= 32) {
      for (let i = 0; i < curN; i++) {
        const dx = cx - xs[i];
        const dy = cy - ys[i];
        const dz = cz - zs[i];
        if (dx * dx + dy * dy + dz * dz < minDistSq) {
          return true;
        }
      }
      return false;
    }

    const ix = Math.floor(cx * invCellSize);
    const iy = Math.floor(cy * invCellSize);
    const iz = Math.floor(cz * invCellSize);
    for (let dxCell = -1; dxCell <= 1; dxCell++) {
      for (let dyCell = -1; dyCell <= 1; dyCell++) {
        for (let dzCell = -1; dzCell <= 1; dzCell++) {
          const bucket = grid.get(cellKey(ix + dxCell, iy + dyCell, iz + dzCell));
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b++) {
            const idx = bucket[b];
            const dx = cx - xs[idx];
            const dy = cy - ys[idx];
            const dz = cz - zs[idx];
            if (dx * dx + dy * dy + dz * dz < minDistSq) {
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  function pushMonomer(x, y, z) {
    xs[curN] = x;
    ys[curN] = y;
    zs[curN] = z;
    gridInsert(curN, x, y, z);
    curN++;
    sumX += x;
    sumY += y;
    sumZ += z;
    sumR2 += x * x + y * y + z * z;
  }

  function popMonomer() {
    if (curN === 0) return;
    curN--;
    const x = xs[curN];
    const y = ys[curN];
    const z = zs[curN];
    gridRemove(curN, x, y, z);
    sumX -= x;
    sumY -= y;
    sumZ -= z;
    sumR2 -= x * x + y * y + z * z;
  }

  function createRandomAttachedMonomer() {
    for (let attempt = 0; attempt < MAX_ATTACH_ATTEMPTS; attempt++) {
      const u1 = rand();
      const u2 = rand();
      const rho = Math.sqrt(Math.max(0.0, 4.0 * u2 - 4.0 * u2 * u2));
      const ux = rho * Math.sin(TWO_PI * u1);
      const uy = rho * Math.cos(TWO_PI * u1);
      const uz = 2.0 * u2 - 1.0;

      const anchor = Math.floor(rand() * curN);
      const cx = xs[anchor] + ux * bondLength;
      const cy = ys[anchor] + uy * bondLength;
      const cz = zs[anchor] + uz * bondLength;

      if (!hasOverlap(cx, cy, cz)) {
        return [cx, cy, cz];
      }
    }
    return null;
  }

  let removals = 0;
  while (curN < n) {
    if (curN === 0) {
      pushMonomer(0.0, 0.0, 0.0);
      continue;
    }

    if (curN === 1) {
      const candidate = createRandomAttachedMonomer();
      if (candidate) {
        pushMonomer(candidate[0], candidate[1], candidate[2]);
      } else {
        throw new Error("Failed to place second monomer");
      }
      continue;
    }

    const expectedRg = Math.pow((curN + 1) / kf, 1.0 / df) * radius;
    const invN1 = 1.0 / (curN + 1);

    let found = false;
    let bestDiff = Infinity;
    let bestX = 0;
    let bestY = 0;
    let bestZ = 0;

    for (let j = 0; j < MAX_MONOMER_TRIES; j++) {
      const candidate = createRandomAttachedMonomer();
      if (!candidate) {
        break;
      }
      const cx = candidate[0];
      const cy = candidate[1];
      const cz = candidate[2];

      const mx = (sumX + cx) * invN1;
      const my = (sumY + cy) * invN1;
      const mz = (sumZ + cz) * invN1;
      const mr2 = (sumR2 + cx * cx + cy * cy + cz * cz) * invN1;
      const tempRg = Math.sqrt(Math.max(0.0, mr2 - (mx * mx + my * my + mz * mz)));
      const diff = Math.abs(tempRg - expectedRg);

      if (!found || diff < bestDiff) {
        found = true;
        bestDiff = diff;
        bestX = cx;
        bestY = cy;
        bestZ = cz;
      }
    }

    if (!found) {
      if (removals > n) {
        throw new Error(`Too many placement failures generating N=${n}, Df=${df}, kf=${kf}`);
      }
      popMonomer();
      removals++;
      continue;
    }

    pushMonomer(bestX, bestY, bestZ);
  }

  const monomers = new Array(n);
  for (let i = 0; i < n; i++) {
    monomers[i] = { x: xs[i], y: ys[i], z: zs[i], r: radius };
  }

  const params = { df, kf, n, seed: actualSeed, radius };
  const stats = computeStats(monomers, params);
  return { monomers, stats, params };
}

/**
 * Compute volume-weighted aggregate statistics matching viewer/fractal_loader.cpp.
 */
export function computeStats(monomers, params = null) {
  const count = Array.isArray(monomers) ? monomers.length : 0;
  if (count === 0) {
    return {
      count: 0,
      com: { x: 0, y: 0, z: 0 },
      rg: 0,
      expectedRg: null,
      boundingRadius: 0,
      minRadius: 0,
      maxRadius: 0,
      meanRadius: 0,
      bboxMin: { x: 0, y: 0, z: 0 },
      bboxMax: { x: 0, y: 0, z: 0 },
    };
  }

  let totalWeight = 0;
  let wx = 0;
  let wy = 0;
  let wz = 0;

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  let minR = Infinity;
  let maxR = 0;
  let sumR = 0;

  const norm = new Array(count);
  for (let i = 0; i < count; i++) {
    const m = normalizeMonomer(monomers[i]);
    norm[i] = m;
    const r = m.r;
    const w = r * r * r;
    totalWeight += w;
    wx += w * m.x;
    wy += w * m.y;
    wz += w * m.z;

    if (m.x - r < minX) minX = m.x - r;
    if (m.y - r < minY) minY = m.y - r;
    if (m.z - r < minZ) minZ = m.z - r;
    if (m.x + r > maxX) maxX = m.x + r;
    if (m.y + r > maxY) maxY = m.y + r;
    if (m.z + r > maxZ) maxZ = m.z + r;

    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
    sumR += r;
  }

  const com = {
    x: wx / totalWeight,
    y: wy / totalWeight,
    z: wz / totalWeight,
  };
  const meanRadius = sumR / count;

  let weightedSqDist = 0;
  let boundingRadius = 0;
  for (let i = 0; i < count; i++) {
    const m = norm[i];
    const w = m.r * m.r * m.r;
    const dx = m.x - com.x;
    const dy = m.y - com.y;
    const dz = m.z - com.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    weightedSqDist += w * d2;
    const surfDist = Math.sqrt(d2) + m.r;
    if (surfDist > boundingRadius) boundingRadius = surfDist;
  }

  const rg = Math.sqrt(Math.max(0, weightedSqDist / totalWeight));

  let expectedRg = null;
  if (
    params &&
    Number.isFinite(params.df) &&
    params.df > 0 &&
    Number.isFinite(params.kf) &&
    params.kf > 0
  ) {
    const a = Number.isFinite(params.radius) && params.radius > 0 ? params.radius : meanRadius;
    expectedRg = a * Math.pow(count / params.kf, 1.0 / params.df);
  }

  return {
    count,
    com,
    rg,
    expectedRg,
    boundingRadius,
    minRadius: minR,
    maxRadius: maxR,
    meanRadius,
    bboxMin: { x: minX, y: minY, z: minZ },
    bboxMax: { x: maxX, y: maxY, z: maxZ },
  };
}

const STRICT_FLOAT_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

function parseStrictFinite(token) {
  if (!STRICT_FLOAT_RE.test(token)) return NaN;
  const val = Number(token);
  return Number.isFinite(val) ? val : NaN;
}

/**
 * Parse MSTM .pos, CSV (x,y,z), or whitespace XYZ text into monomers + stats.
 */
export function parseAggregateText(text, filename = "") {
  if (typeof text !== "string") {
    return { ok: false, error: "Input must be a string", format: null, monomers: [], stats: null };
  }

  const prefix = filename ? `${filename}: ` : "";
  const lines = text.split(/\r?\n/);
  const monomers = [];
  let detectedFormat = null;

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    const line = lines[idx].trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) {
      continue;
    }

    const isCsv = line.includes(",");
    let tokens;
    if (isCsv) {
      tokens = line.split(",").map((s) => s.trim());
      if (tokens.some((t) => t.length === 0)) {
        return {
          ok: false,
          error: `${prefix}line ${lineNo}: malformed delimiter or empty CSV field`,
          format: null,
          monomers: [],
          stats: null,
        };
      }
    } else {
      tokens = line.split(/\s+/);
    }

    if (tokens.length < 3) {
      return {
        ok: false,
        error: `${prefix}line ${lineNo}: expected at least 3 columns (x y z or r x y z), got ${tokens.length}`,
        format: null,
        monomers: [],
        stats: null,
      };
    }

    const values = new Array(tokens.length);
    for (let i = 0; i < tokens.length; i++) {
      const v = parseStrictFinite(tokens[i]);
      if (!Number.isFinite(v)) {
        return {
          ok: false,
          error: `${prefix}line ${lineNo}: invalid numeric value '${tokens[i]}'`,
          format: null,
          monomers: [],
          stats: null,
        };
      }
      values[i] = v;
    }

    let lineFormat;
    let monomer;
    if (values.length === 3) {
      lineFormat = isCsv ? "csv" : "xyz";
      monomer = { x: values[0], y: values[1], z: values[2], r: 1.0 };
    } else {
      lineFormat = "pos";
      if (values[0] <= 0.0) {
        return {
          ok: false,
          error: `${prefix}line ${lineNo}: monomer radius must be positive`,
          format: null,
          monomers: [],
          stats: null,
        };
      }
      monomer = { x: values[1], y: values[2], z: values[3], r: values[0] };
    }

    if (detectedFormat === null) {
      detectedFormat = lineFormat;
    } else if (detectedFormat !== lineFormat) {
      return {
        ok: false,
        error: `${prefix}line ${lineNo}: inconsistent row format (expected ${detectedFormat}, got ${lineFormat})`,
        format: null,
        monomers: [],
        stats: null,
      };
    }

    monomers.push(monomer);
  }

  if (monomers.length === 0) {
    return {
      ok: false,
      error: `${prefix}no monomers found in input`,
      format: null,
      monomers: [],
      stats: null,
    };
  }

  return {
    ok: true,
    format: detectedFormat,
    monomers,
    stats: computeStats(monomers),
  };
}

function formatPosNumber(v) {
  if (Object.is(v, -0)) v = 0;
  if (Number.isInteger(v)) return `${v}.`;
  return String(Number(v.toPrecision(8)));
}

/**
 * Export monomers in MSTM .pos format: `r   x   y   z   1.   1.`
 */
export function exportPos(monomers) {
  if (!Array.isArray(monomers) || monomers.length === 0) return "";
  const lines = new Array(monomers.length);
  for (let i = 0; i < monomers.length; i++) {
    const m = normalizeMonomer(monomers[i]);
    lines[i] = `${formatPosNumber(m.r)}   ${formatPosNumber(m.x)}   ${formatPosNumber(m.y)}   ${formatPosNumber(m.z)}   1.   1.`;
  }
  return `${lines.join("\n")}\n`;
}

/**
 * Export monomers in FracMAP CSV format: `x,y,z`
 */
export function exportCsv(monomers) {
  if (!Array.isArray(monomers) || monomers.length === 0) return "";
  const lines = new Array(monomers.length);
  for (let i = 0; i < monomers.length; i++) {
    const m = normalizeMonomer(monomers[i]);
    const x = Object.is(m.x, -0) ? 0 : Number(m.x.toPrecision(8));
    const y = Object.is(m.y, -0) ? 0 : Number(m.y.toPrecision(8));
    const z = Object.is(m.z, -0) ? 0 : Number(m.z.toPrecision(8));
    lines[i] = `${x},${y},${z}`;
  }
  return `${lines.join("\n")}\n`;
}

/**
 * Compute exact Debye 3D structure factor S(q) over monomer centers:
 *   S(q) = 1/N + (2/N^2) * sum_{i < j} sin(q * r_ij) / (q * r_ij)
 * and fit the fractal-regime power-law slope (-Df) on log10(S(q)) vs log10(q).
 */
export function computeStructureFactor(monomers, { numQ = 80 } = {}) {
  const n = Array.isArray(monomers) ? monomers.length : 0;
  if (n === 0) {
    return {
      points: [],
      fit: { slope: 0, dfEstimate: 0, intercept: 0, rSquared: 0, qMinFit: 0, qMaxFit: 0 },
    };
  }

  const countQ = Math.max(8, Math.floor(numQ));
  const stats = computeStats(monomers);
  const a = stats.meanRadius > 0 ? stats.meanRadius : 1.0;
  const rg = Math.max(stats.rg, a);

  const qMin = Math.min(0.06 / rg, 0.04 / a);
  const qMax = 3.2 / a;
  const logMin = Math.log(qMin);
  const logMax = Math.log(qMax);

  const norm = new Array(n);
  for (let i = 0; i < n; i++) {
    norm[i] = normalizeMonomer(monomers[i]);
  }

  const points = new Array(countQ);
  if (n === 1) {
    for (let k = 0; k < countQ; k++) {
      const q = Math.exp(logMin + ((logMax - logMin) * k) / (countQ - 1));
      points[k] = { q, sq: 1.0, logQ: Math.log10(q), logSq: 0.0 };
    }
    return {
      points,
      fit: { slope: 0, dfEstimate: 0, intercept: 0, rSquared: 0, qMinFit: qMin, qMaxFit: qMax },
    };
  }

  // Exact pairwise distances for N <= 1200; for very large N (e.g. N=5000),
  // histogram pairwise distances into fine radial shells to stay interactive.
  const invN = 1.0 / n;
  const twoInvN2 = 2.0 / (n * n);

  if (n <= 1200) {
    const pairCount = (n * (n - 1)) / 2;
    const dists = new Float64Array(pairCount);
    let p = 0;
    for (let i = 0; i < n; i++) {
      const xi = norm[i].x;
      const yi = norm[i].y;
      const zi = norm[i].z;
      for (let j = i + 1; j < n; j++) {
        const dx = xi - norm[j].x;
        const dy = yi - norm[j].y;
        const dz = zi - norm[j].z;
        dists[p++] = Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
    }

    for (let k = 0; k < countQ; k++) {
      const q = Math.exp(logMin + ((logMax - logMin) * k) / (countQ - 1));
      let pairSum = 0;
      for (let idx = 0; idx < pairCount; idx++) {
        const qr = q * dists[idx];
        pairSum += qr > 1e-12 ? Math.sin(qr) / qr : 1.0;
      }
      const sq = Math.max(1e-12, invN + twoInvN2 * pairSum);
      points[k] = { q, sq, logQ: Math.log10(q), logSq: Math.log10(sq) };
    }
  } else {
    const numBins = 2048;
    const rMax = Math.max(2.0 * stats.boundingRadius, 2.0 * a);
    const binWidth = rMax / numBins;
    const hist = new Float64Array(numBins);
    for (let i = 0; i < n; i++) {
      const xi = norm[i].x;
      const yi = norm[i].y;
      const zi = norm[i].z;
      for (let j = i + 1; j < n; j++) {
        const dx = xi - norm[j].x;
        const dy = yi - norm[j].y;
        const dz = zi - norm[j].z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const bin = Math.min(numBins - 1, Math.floor(d / binWidth));
        hist[bin] += 1;
      }
    }

    for (let k = 0; k < countQ; k++) {
      const q = Math.exp(logMin + ((logMax - logMin) * k) / (countQ - 1));
      let pairSum = 0;
      for (let b = 0; b < numBins; b++) {
        const w = hist[b];
        if (w === 0) continue;
        const qr = q * ((b + 0.5) * binWidth);
        pairSum += w * (qr > 1e-12 ? Math.sin(qr) / qr : 1.0);
      }
      const sq = Math.max(1e-12, invN + twoInvN2 * pairSum);
      points[k] = { q, sq, logQ: Math.log10(q), logSq: Math.log10(sq) };
    }
  }

  // Select fractal scaling regime: 1.5 / Rg <= q <= 0.9 / a, above finite-N plateau.
  let qLow = 1.5 / Math.max(stats.rg, 1.2 * a);
  let qHigh = 0.9 / a;
  const sqFloor = n >= 20 ? 1.6 / n : 0.0;

  let fitIndices = [];
  for (let i = 0; i < countQ; i++) {
    if (points[i].q >= qLow && points[i].q <= qHigh && points[i].sq > sqFloor) {
      fitIndices.push(i);
    }
  }

  if (fitIndices.length < 5) {
    qLow = 1.05 / Math.max(stats.rg, a);
    qHigh = 1.2 / a;
    fitIndices = [];
    for (let i = 0; i < countQ; i++) {
      if (points[i].q >= qLow && points[i].q <= qHigh) {
        fitIndices.push(i);
      }
    }
  }

  if (fitIndices.length < 4) {
    const start = Math.floor(countQ * 0.35);
    const end = Math.min(countQ, start + Math.max(5, Math.floor(countQ * 0.3)));
    fitIndices = [];
    for (let i = start; i < end; i++) {
      fitIndices.push(i);
    }
  }

  const fitXs = fitIndices.map((idx) => points[idx].logQ);
  const fitYs = fitIndices.map((idx) => points[idx].logSq);
  const reg = linearRegression(fitXs, fitYs);

  return {
    points,
    fit: {
      slope: reg.slope,
      dfEstimate: -reg.slope,
      intercept: reg.intercept,
      rSquared: reg.rSquared,
      qMinFit: points[fitIndices[0]].q,
      qMaxFit: points[fitIndices[fitIndices.length - 1]].q,
    },
  };
}

function normalizeVec3(v, fallback) {
  if (!Array.isArray(v) || v.length < 3) return fallback;
  const x = Number(v[0]);
  const y = Number(v[1]);
  const z = Number(v[2]);
  const mag = Math.sqrt(x * x + y * y + z * z);
  if (!Number.isFinite(mag) || mag < 1e-12) return fallback;
  return [x / mag, y / mag, z / mag];
}

function orthonormalizeBasis(viewBasis) {
  const right = normalizeVec3(viewBasis?.right, [1, 0, 0]);
  let up = normalizeVec3(viewBasis?.up, [0, 1, 0]);
  const dot = up[0] * right[0] + up[1] * right[1] + up[2] * right[2];
  up = [up[0] - dot * right[0], up[1] - dot * right[1], up[2] - dot * right[2]];
  const upMag = Math.sqrt(up[0] * up[0] + up[1] * up[1] + up[2] * up[2]);
  if (upMag < 1e-12) {
    const fallback = Math.abs(right[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1];
    const d2 = fallback[0] * right[0] + fallback[1] * right[1] + fallback[2] * right[2];
    const ort = [
      fallback[0] - d2 * right[0],
      fallback[1] - d2 * right[1],
      fallback[2] - d2 * right[2],
    ];
    const m = Math.sqrt(ort[0] * ort[0] + ort[1] * ort[1] + ort[2] * ort[2]);
    up = [ort[0] / m, ort[1] / m, ort[2] / m];
  } else {
    up = [up[0] / upMag, up[1] / upMag, up[2] / upMag];
  }
  return { right, up };
}

/**
 * Render a binary 2D TEM-like projection along viewBasis = { right, up }
 * and compute morphological metrics + box-counting 2D fractal dimension.
 */
export function computeMicrograph2D(monomers, viewBasis = {}, { resolution = 128 } = {}) {
  const size = Math.max(16, Math.floor(resolution));
  const grid = new Uint8Array(size * size);
  const count = Array.isArray(monomers) ? monomers.length : 0;

  if (count === 0) {
    return {
      width: size,
      height: size,
      grid,
      areaPx: 0,
      perimeterPx: 0,
      nProj: 0,
      overlapRatio: 0,
      lMax: 0,
      widthPerp: 0,
      rg2d: 0,
      boxCount: { df: 0, rSquared: 0, points: [] },
    };
  }

  const { right, up } = orthonormalizeBasis(viewBasis);
  const us = new Float64Array(count);
  const vs = new Float64Array(count);
  const rs = new Float64Array(count);

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  let sumR = 0;

  for (let i = 0; i < count; i++) {
    const m = normalizeMonomer(monomers[i]);
    const u = m.x * right[0] + m.y * right[1] + m.z * right[2];
    const v = m.x * up[0] + m.y * up[1] + m.z * up[2];
    const r = m.r;
    us[i] = u;
    vs[i] = v;
    rs[i] = r;
    sumR += r;
    if (u - r < minU) minU = u - r;
    if (u + r > maxU) maxU = u + r;
    if (v - r < minV) minV = v - r;
    if (v + r > maxV) maxV = v + r;
  }

  const meanR = sumR / count;
  const span = Math.max(maxU - minU, maxV - minV, 2.0 * meanR);
  const padPx = Math.max(2, Math.round(size * 0.03));
  const usable = Math.max(4, size - 2 * padPx);
  const pixelSize = span / usable;

  const centerU = 0.5 * (minU + maxU);
  const centerV = 0.5 * (minV + maxV);
  const originU = centerU - 0.5 * size * pixelSize;
  const originV = centerV - 0.5 * size * pixelSize;

  for (let i = 0; i < count; i++) {
    const cu = us[i];
    const cv = vs[i];
    const r = rs[i];
    const rSq = r * r;

    const colMin = Math.max(0, Math.floor((cu - r - originU) / pixelSize));
    const colMax = Math.min(size - 1, Math.ceil((cu + r - originU) / pixelSize));
    const rowMin = Math.max(0, Math.floor(size - 1 - (cv + r - originV) / pixelSize));
    const rowMax = Math.min(size - 1, Math.ceil(size - 1 - (cv - r - originV) / pixelSize));

    for (let row = rowMin; row <= rowMax; row++) {
      const py = originV + (size - 1 - row + 0.5) * pixelSize;
      const dv = py - cv;
      const dvSq = dv * dv;
      const rowOffset = row * size;
      for (let col = colMin; col <= colMax; col++) {
        const px = originU + (col + 0.5) * pixelSize;
        const du = px - cu;
        if (du * du + dvSq <= rSq) {
          grid[rowOffset + col] = 1;
        }
      }
    }
  }

  let areaPx = 0;
  let sumCol = 0;
  let sumRow = 0;
  const boundaryX = [];
  const boundaryY = [];

  for (let row = 0; row < size; row++) {
    const rowOffset = row * size;
    for (let col = 0; col < size; col++) {
      if (grid[rowOffset + col] !== 1) continue;
      areaPx++;
      sumCol += col;
      sumRow += row;

      let isBoundary = row === 0 || col === 0 || row === size - 1 || col === size - 1;
      if (!isBoundary) {
        for (let dr = -1; dr <= 1 && !isBoundary; dr++) {
          const nOff = (row + dr) * size;
          for (let dc = -1; dc <= 1; dc++) {
            if (grid[nOff + col + dc] === 0) {
              isBoundary = true;
              break;
            }
          }
        }
      }
      if (isBoundary) {
        boundaryX.push(col);
        boundaryY.push(row);
      }
    }
  }

  const perimeterPx = boundaryX.length;
  let rg2d = 0;
  if (areaPx > 0) {
    const cmCol = sumCol / areaPx;
    const cmRow = sumRow / areaPx;
    let sqSum = 0;
    for (let row = 0; row < size; row++) {
      const rowOffset = row * size;
      const dr = row - cmRow;
      for (let col = 0; col < size; col++) {
        if (grid[rowOffset + col] === 1) {
          const dc = col - cmCol;
          sqSum += dc * dc + dr * dr;
        }
      }
    }
    rg2d = Math.sqrt(sqSum / areaPx) * pixelSize;
  }

  let lMax = 0;
  let widthPerp = 0;
  if (boundaryX.length >= 2) {
    let maxDistSq = 0;
    let bestI = 0;
    let bestJ = 1;
    const bLen = boundaryX.length;
    for (let i = 0; i < bLen; i++) {
      const xi = boundaryX[i];
      const yi = boundaryY[i];
      for (let j = i + 1; j < bLen; j++) {
        const dx = xi - boundaryX[j];
        const dy = yi - boundaryY[j];
        const d2 = dx * dx + dy * dy;
        if (d2 > maxDistSq) {
          maxDistSq = d2;
          bestI = i;
          bestJ = j;
        }
      }
    }
    const maxDistPx = Math.sqrt(maxDistSq);
    if (maxDistPx > 0) {
      const ux = (boundaryX[bestI] - boundaryX[bestJ]) / maxDistPx;
      const uy = (boundaryY[bestI] - boundaryY[bestJ]) / maxDistPx;
      let minPerp = Infinity;
      let maxPerp = -Infinity;
      for (let i = 0; i < bLen; i++) {
        const proj = boundaryX[i] * uy - boundaryY[i] * ux;
        if (proj < minPerp) minPerp = proj;
        if (proj > maxPerp) maxPerp = proj;
      }
      lMax = maxDistPx * pixelSize;
      widthPerp = (maxPerp - minPerp) * pixelSize;
    }
  } else if (areaPx > 0) {
    lMax = 2.0 * meanR;
    widthPerp = 2.0 * meanR;
  }

  const rPxMean = meanR / pixelSize;
  const singleMonomerAreaPx = Math.PI * rPxMean * rPxMean;
  const nProj = singleMonomerAreaPx > 0 ? areaPx / singleMonomerAreaPx : 0;
  const overlapRatio = count > 1 ? Math.max(0, Math.min(1, 1.0 - nProj / count)) : 0;

  // Box-counting 2D fractal dimension across grid scales larger than monomer pixel radius
  const minBox = Math.max(2, Math.min(Math.floor(size / 8), Math.round(Math.max(2, rPxMean * 0.9))));
  const maxBox = Math.max(minBox + 4, Math.floor(size / 3));
  const boxSizeSet = new Set();
  const numBoxes = 9;
  for (let i = 0; i < numBoxes; i++) {
    const t = i / (numBoxes - 1);
    const bs = Math.round(minBox * Math.pow(maxBox / minBox, t));
    if (bs >= 2 && bs < size) boxSizeSet.add(bs);
  }
  const boxSizes = Array.from(boxSizeSet).sort((a, b) => a - b);

  const boxPoints = [];
  for (let i = 0; i < boxSizes.length; i++) {
    const boxSize = boxSizes[i];
    const boxesPerSide = Math.ceil(size / boxSize);
    let occupied = 0;
    for (let br = 0; br < boxesPerSide; br++) {
      const r0 = br * boxSize;
      const r1 = Math.min(size, r0 + boxSize);
      for (let bc = 0; bc < boxesPerSide; bc++) {
        const c0 = bc * boxSize;
        const c1 = Math.min(size, c0 + boxSize);
        let hit = false;
        for (let r = r0; r < r1 && !hit; r++) {
          const rowOffset = r * size;
          for (let c = c0; c < c1; c++) {
            if (grid[rowOffset + c] === 1) {
              hit = true;
              break;
            }
          }
        }
        if (hit) occupied++;
      }
    }
    if (occupied > 0) {
      boxPoints.push({
        boxSize,
        count: occupied,
        logInvBox: Math.log10(1.0 / boxSize),
        logCount: Math.log10(occupied),
      });
    }
  }

  const fitBoxPoints = boxPoints.filter((p) => p.count >= 2);
  const regPoints = fitBoxPoints.length >= 3 ? fitBoxPoints : boxPoints;
  const boxReg = linearRegression(
    regPoints.map((p) => p.logInvBox),
    regPoints.map((p) => p.logCount)
  );

  return {
    width: size,
    height: size,
    grid,
    areaPx,
    perimeterPx,
    nProj,
    overlapRatio,
    lMax,
    widthPerp,
    rg2d,
    boxCount: {
      df: Math.max(0, boxReg.slope),
      rSquared: boxReg.rSquared,
      points: boxPoints,
    },
  };
}
