// Zero-dependency 3D Fractal Aggregate Renderer
// Primary: WebGL2 instanced sphere renderer tuned for warm archival paper (#faf9f6) & deep-maroon (#800000) theme.
// Fallback: Depth-sorted 2D Canvas shaded sphere renderer when WebGL2 is unavailable.

const FOV_DEG = 42.0;
const FOV_RAD = (FOV_DEG * Math.PI) / 180;
const BG_PAPER_CSS = '#faf9f6';

// High-contrast publication ink stops for light paper
const RADIAL_STOPS = [
  [29, 78, 137],   // Steel navy (#1d4e89)
  [31, 122, 140],  // Deep teal (#1f7a8c)
  [196, 125, 20],  // Warm ochre (#c47d14)
  [128, 0, 0],     // Deep maroon (#800000)
  [181, 43, 39],   // Crimson (#b52b27)
];

const GROWTH_STOPS = [
  [128, 0, 0],     // Deep maroon (#800000)
  [168, 67, 30],   // Burnt sienna
  [196, 125, 20],  // Warm ochre (#c47d14)
  [29, 78, 137],   // Slate navy (#1d4e89)
];

const ELEVATION_STOPS = [
  [29, 78, 137],   // Steel navy (#1d4e89)
  [31, 122, 140],  // Deep teal (#1f7a8c)
  [196, 125, 20],  // Warm ochre (#c47d14)
  [128, 0, 0],     // Deep maroon (#800000)
];

const KEY_DIR = normalize3([0.55, 0.80, 0.65]);
const FILL_DIR = normalize3([-0.65, -0.35, -0.50]);

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-12) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function sampleRamp(stops, t) {
  const c = clamp(t, 0, 1);
  const maxIdx = stops.length - 2;
  const scaled = c * (stops.length - 1);
  const idx = Math.min(maxIdx, Math.floor(scaled));
  const f = scaled - idx;
  const a = stops[idx];
  const b = stops[idx + 1];
  return [
    a[0] + (b[0] - a[0]) * f,
    a[1] + (b[1] - a[1]) * f,
    a[2] + (b[2] - a[2]) * f,
  ];
}

function normalizeMonomer(m) {
  if (Array.isArray(m)) {
    return {
      x: Number(m[0]) || 0,
      y: Number(m[1]) || 0,
      z: Number(m[2]) || 0,
      r: Number(m[3]) > 0 ? Number(m[3]) : 1,
    };
  }
  const r = m.r ?? m.radius ?? 1;
  return {
    x: Number(m.x) || 0,
    y: Number(m.y) || 0,
    z: Number(m.z) || 0,
    r: Number(r) > 0 ? Number(r) : 1,
  };
}

function computeFallbackStats(monomers) {
  if (!monomers.length) {
    return {
      count: 0,
      com: { x: 0, y: 0, z: 0 },
      rg: 0,
      boundingRadius: 2,
      meanRadius: 1,
      bboxMin: { x: -1, y: -1, z: -1 },
      bboxMax: { x: 1, y: 1, z: 1 },
    };
  }
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let sr = 0;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const m of monomers) {
    sx += m.x;
    sy += m.y;
    sz += m.z;
    sr += m.r;
    if (m.x - m.r < minX) minX = m.x - m.r;
    if (m.y - m.r < minY) minY = m.y - m.r;
    if (m.z - m.r < minZ) minZ = m.z - m.r;
    if (m.x + m.r > maxX) maxX = m.x + m.r;
    if (m.y + m.r > maxY) maxY = m.y + m.r;
    if (m.z + m.r > maxZ) maxZ = m.z + m.r;
  }
  const n = monomers.length;
  const com = { x: sx / n, y: sy / n, z: sz / n };
  const meanRadius = sr / n;
  let rgSq = 0;
  let bound = 0;
  for (const m of monomers) {
    const dx = m.x - com.x;
    const dy = m.y - com.y;
    const dz = m.z - com.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    rgSq += d2 + 0.6 * m.r * m.r;
    const b = Math.sqrt(d2) + m.r;
    if (b > bound) bound = b;
  }
  return {
    count: n,
    com,
    rg: Math.sqrt(rgSq / n),
    boundingRadius: Math.max(bound, meanRadius, 1.5),
    meanRadius,
    bboxMin: { x: minX, y: minY, z: minZ },
    bboxMax: { x: maxX, y: maxY, z: maxZ },
  };
}

function normalizeStats(stats, monomers) {
  if (!stats || typeof stats !== 'object') {
    return computeFallbackStats(monomers);
  }
  const fb = computeFallbackStats(monomers);
  const com = stats.com || stats.center_of_mass || fb.com;
  return {
    count: stats.count ?? fb.count,
    com: { x: Number(com.x) || 0, y: Number(com.y) || 0, z: Number(com.z) || 0 },
    rg: Number(stats.rg ?? stats.radius_of_gyration ?? fb.rg),
    boundingRadius: Number(stats.boundingRadius ?? stats.bounding_radius ?? fb.boundingRadius),
    meanRadius: Number(stats.meanRadius ?? stats.mean_radius ?? fb.meanRadius),
    bboxMin: stats.bboxMin || stats.bbox_min || fb.bboxMin,
    bboxMax: stats.bboxMax || stats.bbox_max || fb.bboxMax,
  };
}

function monomerColor255(index, total, m, stats, mode) {
  if (mode === 'growth') {
    const t = total > 1 ? index / (total - 1) : 0;
    return sampleRamp(GROWTH_STOPS, t);
  }
  if (mode === 'soot') {
    // Realistic dark carbon graphite (#252423 to #46433f)
    const t = ((index * 37) % 11) / 10;
    return [37 + (70 - 37) * t, 36 + (67 - 36) * t, 35 + (63 - 35) * t];
  }
  if (mode === 'elevation') {
    const minY = stats.bboxMin.y + stats.meanRadius;
    const maxY = stats.bboxMax.y - stats.meanRadius;
    const span = Math.max(maxY - minY, 1e-6);
    return sampleRamp(ELEVATION_STOPS, (m.y - minY) / span);
  }
  // Default: 'radial'
  const dx = m.x - stats.com.x;
  const dy = m.y - stats.com.y;
  const dz = m.z - stats.com.z;
  const dist = Math.hypot(dx, dy, dz);
  const denom = Math.max(stats.boundingRadius - stats.meanRadius, 1e-6);
  return sampleRamp(RADIAL_STOPS, dist / denom);
}

// Sculptural bright-paper sphere lighting (matches WebGL2 SPHERE_FS)
function evaluateSphereLighting(baseRgb01, N, V) {
  const ndotv = Math.max(dot3(N, V), 0);
  const keyDiff = Math.max(dot3(N, KEY_DIR), 0);
  const fillDiff = Math.max(dot3(N, FILL_DIR), 0);
  const halfVec = normalize3([KEY_DIR[0] + V[0], KEY_DIR[1] + V[1], KEY_DIR[2] + V[2]]);
  const spec = Math.pow(Math.max(dot3(N, halfVec), 0), 56.0);

  const hemi = 0.5 + 0.5 * N[1];
  const ambR = 0.16 + (0.32 - 0.16) * hemi;
  const ambG = 0.17 + (0.31 - 0.17) * hemi;
  const ambB = 0.21 + (0.29 - 0.21) * hemi;

  // Limb darkening keeps silhouettes crisp against light paper
  const edgeShade = 0.68 + 0.32 * smoothstep(0.0, 0.42, ndotv);

  const r =
    baseRgb01[0] * (ambR + 0.72 * keyDiff * 1.0 + 0.20 * fillDiff * 0.70) * edgeShade +
    0.38 * spec;
  const g =
    baseRgb01[1] * (ambG + 0.72 * keyDiff * 0.98 + 0.20 * fillDiff * 0.78) * edgeShade +
    0.37 * spec;
  const b =
    baseRgb01[2] * (ambB + 0.72 * keyDiff * 0.94 + 0.20 * fillDiff * 0.92) * edgeShade +
    0.35 * spec;

  return `rgb(${Math.round(clamp(r, 0, 1) * 255)}, ${Math.round(clamp(g, 0, 1) * 255)}, ${Math.round(clamp(b, 0, 1) * 255)})`;
}

// Column-major 4x4 matrices for WebGL2
function mat4Perspective(fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1.0 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / Math.max(aspect, 1e-4);
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function mat4LookAt(eye, target, up) {
  const z = normalize3([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  const x = normalize3(cross3(up, z));
  const y = cross3(z, x);
  const out = new Float32Array(16);
  out[0] = x[0]; out[4] = x[1]; out[8] = x[2]; out[12] = -dot3(x, eye);
  out[1] = y[0]; out[5] = y[1]; out[9] = y[2]; out[13] = -dot3(y, eye);
  out[2] = z[0]; out[6] = z[1]; out[10] = z[2]; out[14] = -dot3(z, eye);
  out[3] = 0; out[7] = 0; out[11] = 0; out[15] = 1;
  return out;
}

function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function buildUnitSphereGeometry(rings = 22, slices = 30) {
  const positions = [];
  const indices = [];
  for (let r = 0; r <= rings; r++) {
    const v = r / rings;
    const phi = v * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    for (let s = 0; s <= slices; s++) {
      const u = s / slices;
      const theta = u * Math.PI * 2;
      positions.push(
        sinPhi * Math.cos(theta),
        cosPhi,
        sinPhi * Math.sin(theta)
      );
    }
  }
  const stride = slices + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < slices; s++) {
      const a = r * stride + s;
      const b = a + stride;
      const c = a + 1;
      const d = b + 1;
      if (r !== 0) indices.push(a, c, b);
      if (r !== rings - 1) indices.push(c, d, b);
    }
  }
  return {
    positions: new Float32Array(positions),
    indices: new Uint16Array(indices),
  };
}

function buildGridAndAxesVertices(stats) {
  const pos = [];
  const col = [];
  const pushLine = (a, b, rgba) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    col.push(rgba[0], rgba[1], rgba[2], rgba[3], rgba[0], rgba[1], rgba[2], rgba[3]);
  };

  const comX = stats.com.x;
  const comY = stats.com.y;
  const comZ = stats.com.z;
  const radius = Math.max(stats.boundingRadius, 2.0);
  const floorY = stats.bboxMin.y - Math.max(0.5, radius * 0.08);
  const halfSpan = Math.ceil(radius * 1.35);
  let step = 1.0;
  while (halfSpan / step > 14.0) {
    step *= 2.0;
  }

  // Muted warm-gray grid (#d4cfc7 minor, #b8b2a8 center cross)
  const minorCol = [212 / 255, 207 / 255, 199 / 255, 0.80];
  const majorCol = [164 / 255, 158 / 255, 148 / 255, 0.95];

  for (let d = -halfSpan; d <= halfSpan + 1e-3; d += step) {
    const isCenter = Math.abs(d) < step * 0.1;
    const c = isCenter ? majorCol : minorCol;
    pushLine([comX + d, floorY, comZ - halfSpan], [comX + d, floorY, comZ + halfSpan], c);
    pushLine([comX - halfSpan, floorY, comZ + d], [comX + halfSpan, floorY, comZ + d], c);
  }

  // Crisp publication-ink X/Y/Z axis triad anchored at Center of Mass
  const axisLen = Math.max(stats.rg * 0.85, 2.0);
  const com = [comX, comY, comZ];
  pushLine(com, [comX + axisLen, comY, comZ], [181 / 255, 43 / 255, 39 / 255, 0.90]);
  pushLine(com, [comX, comY + axisLen, comZ], [42 / 255, 111 / 255, 78 / 255, 0.90]);
  pushLine(com, [comX, comY, comZ + axisLen], [29 / 255, 78 / 255, 137 / 255, 0.90]);

  return {
    positions: new Float32Array(pos),
    colors: new Float32Array(col),
    vertexCount: pos.length / 3,
  };
}

function buildRgWireframeVertices(stats) {
  const rg = stats.rg;
  if (!(rg > 1e-4)) {
    return { positions: new Float32Array(0), colors: new Float32Array(0), vertexCount: 0 };
  }
  const pos = [];
  const col = [];
  const cx = stats.com.x;
  const cy = stats.com.y;
  const cz = stats.com.z;

  const addCircle = (uAxis, vAxis, offsetNormal, radius, segments, rgba) => {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      pos.push(
        cx + offsetNormal[0] + (uAxis[0] * c0 + vAxis[0] * s0) * radius,
        cy + offsetNormal[1] + (uAxis[1] * c0 + vAxis[1] * s0) * radius,
        cz + offsetNormal[2] + (uAxis[2] * c0 + vAxis[2] * s0) * radius,
        cx + offsetNormal[0] + (uAxis[0] * c1 + vAxis[0] * s1) * radius,
        cy + offsetNormal[1] + (uAxis[1] * c1 + vAxis[1] * s1) * radius,
        cz + offsetNormal[2] + (uAxis[2] * c1 + vAxis[2] * s1) * radius
      );
      col.push(rgba[0], rgba[1], rgba[2], rgba[3], rgba[0], rgba[1], rgba[2], rgba[3]);
    }
  };

  // Refined deep-maroon (#800000) translucent Rg cage & great circles
  const wireCol = [128 / 255, 0, 0, 0.14];
  const latBands = 5;
  for (let i = 1; i < latBands; i++) {
    const phi = (i / latBands) * Math.PI;
    const rBand = Math.sin(phi) * rg;
    const yOff = Math.cos(phi) * rg;
    addCircle([1, 0, 0], [0, 0, 1], [0, yOff, 0], rBand, 48, wireCol);
  }
  const lonCount = 6;
  for (let i = 0; i < lonCount; i++) {
    const ang = (i / lonCount) * Math.PI;
    addCircle([Math.cos(ang), 0, Math.sin(ang)], [0, 1, 0], [0, 0, 0], rg, 48, wireCol);
  }

  const ringCol = [128 / 255, 0, 0, 0.44];
  addCircle([1, 0, 0], [0, 1, 0], [0, 0, 0], rg, 72, ringCol);
  addCircle([1, 0, 0], [0, 0, 1], [0, 0, 0], rg, 72, ringCol);
  addCircle([0, 1, 0], [0, 0, 1], [0, 0, 0], rg, 72, ringCol);

  return {
    positions: new Float32Array(pos),
    colors: new Float32Array(col),
    vertexCount: pos.length / 3,
  };
}

const PAPER_BG_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuad;
out vec2 vUv;

void main() {
  vUv = aQuad * 0.5 + 0.5;
  gl_Position = vec4(aQuad, 0.999, 1.0);
}
`;

const PAPER_BG_FS = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

void main() {
  float d = length(vUv - vec2(0.5)) * 1.4142;
  vec3 center = vec3(1.0, 1.0, 1.0);
  vec3 edge = vec3(242.0 / 255.0, 238.0 / 255.0, 230.0 / 255.0);
  outColor = vec4(mix(center, edge, smoothstep(0.08, 0.96, d)), 1.0);
}
`;

const SPHERE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aOffsetRadius;
layout(location = 2) in vec3 aColor;

uniform mat4 uViewProj;

out vec3 vWorldPos;
out vec3 vNormal;
out vec3 vColor;

void main() {
  vec3 worldPos = aOffsetRadius.xyz + aPos * aOffsetRadius.w;
  vWorldPos = worldPos;
  vNormal = aPos;
  vColor = aColor;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

const SPHERE_FS = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec3 vColor;

uniform vec3 uViewPos;

out vec4 outColor;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uViewPos - vWorldPos);

  vec3 keyDir = normalize(vec3(0.55, 0.80, 0.65));
  vec3 fillDir = normalize(vec3(-0.65, -0.35, -0.50));

  float ndotv = max(dot(N, V), 0.0);
  float keyDiff = max(dot(N, keyDir), 0.0);
  float fillDiff = max(dot(N, fillDir), 0.0);

  vec3 halfVec = normalize(keyDir + V);
  float spec = pow(max(dot(N, halfVec), 0.0), 56.0);

  float hemi = 0.5 + 0.5 * N.y;
  vec3 ambient = mix(vec3(0.16, 0.17, 0.21), vec3(0.32, 0.31, 0.29), hemi);

  // Subtle limb darkening keeps spheres crisp against bright archival paper
  float edgeShade = mix(0.68, 1.0, smoothstep(0.0, 0.42, ndotv));

  vec3 lit = vColor * (ambient + 0.72 * keyDiff * vec3(1.0, 0.98, 0.94) + 0.20 * fillDiff * vec3(0.70, 0.78, 0.92)) * edgeShade;
  lit += vec3(0.38, 0.37, 0.35) * spec;

  outColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
}
`;

const SHELL_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;

uniform mat4 uViewProj;
uniform vec4 uCenterRadius;

out vec3 vWorldPos;
out vec3 vNormal;

void main() {
  vec3 worldPos = uCenterRadius.xyz + aPos * uCenterRadius.w;
  vWorldPos = worldPos;
  vNormal = aPos;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

const SHELL_FS = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;

uniform vec3 uViewPos;

out vec4 outColor;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uViewPos - vWorldPos);
  float fresnel = pow(1.0 - abs(dot(N, V)), 2.2);
  float alpha = mix(0.015, 0.10, fresnel);
  outColor = vec4(0.502, 0.0, 0.0, alpha);
}
`;

const LINE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aColor;

uniform mat4 uViewProj;

out vec4 vColor;

void main() {
  vColor = aColor;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

const LINE_FS = `#version 300 es
precision highp float;

in vec4 vColor;
out vec4 outColor;

void main() {
  outColor = vColor;
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

export class FractalRenderer {
  constructor(canvas, options = {}) {
    if (!canvas) {
      throw new Error('FractalRenderer requires a canvas element.');
    }
    this._canvas = canvas;
    this._onCameraChange = typeof options.onCameraChange === 'function' ? options.onCameraChange : null;

    this._monomers = [];
    this._stats = computeFallbackStats([]);
    this._visibleCount = 0;
    this._colorMode = 'radial';
    this._colors255 = [];

    this._showRg = true;
    this._showGrid = true;
    this._autoRotate = false;

    // Orbit camera state
    this._yaw = 0.65;
    this._desiredYaw = 0.65;
    this._pitch = 0.42;
    this._desiredPitch = 0.42;
    this._distance = 20;
    this._desiredDistance = 20;
    this._defaultDistance = 20;
    this._target = [0, 0, 0];
    this._desiredTarget = [0, 0, 0];

    this._cssWidth = canvas.clientWidth || canvas.width || 800;
    this._cssHeight = canvas.clientHeight || canvas.height || 600;
    this._dpr = 1;
    this._dirty = true;
    this._destroyed = false;
    this._lastTime = performance.now();
    this._lastCamNotify = 0;
    this._lastNotifiedKey = '';

    // Interaction state
    this._activePointers = new Map();
    this._dragMode = null; // 'orbit' | 'pan' | 'pinch'
    this._lastPointer = { x: 0, y: 0 };
    this._lastPinchDist = 0;
    this._lastPinchMid = { x: 0, y: 0 };

    // Initialize WebGL2 or 2D fallback
    this._backend = '2d';
    this._gl = null;
    this._ctx2d = null;
    this._glRes = null;

    this._initContext();
    this.resize();
    this._bindEvents();
    this._startLoop();
  }

  _initContext() {
    let gl = null;
    try {
      gl = this._canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
    } catch {
      gl = null;
    }

    if (gl && this._initWebGL2(gl)) {
      this._gl = gl;
      this._backend = 'webgl2';
      return;
    }

    this._gl = null;
    this._ctx2d = this._canvas.getContext('2d');
    this._backend = '2d';
  }

  _initWebGL2(gl) {
    const bgProg = createProgram(gl, PAPER_BG_VS, PAPER_BG_FS);
    const sphereProg = createProgram(gl, SPHERE_VS, SPHERE_FS);
    const shellProg = createProgram(gl, SHELL_VS, SHELL_FS);
    const lineProg = createProgram(gl, LINE_VS, LINE_FS);
    if (!bgProg || !sphereProg || !shellProg || !lineProg) {
      if (bgProg) gl.deleteProgram(bgProg);
      if (sphereProg) gl.deleteProgram(sphereProg);
      if (shellProg) gl.deleteProgram(shellProg);
      if (lineProg) gl.deleteProgram(lineProg);
      return false;
    }

    const sphereGeo = buildUnitSphereGeometry(22, 30);

    // Full-screen paper backdrop VAO
    const bgVao = gl.createVertexArray();
    gl.bindVertexArray(bgVao);
    const bgVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bgVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Sphere instanced VAO
    const sphereVao = gl.createVertexArray();
    gl.bindVertexArray(sphereVao);

    const meshVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, meshVbo);
    gl.bufferData(gl.ARRAY_BUFFER, sphereGeo.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const meshIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, meshIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sphereGeo.indices, gl.STATIC_DRAW);

    const instanceOffsetBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceOffsetBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    const instanceColorBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceColorBuf);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);

    // Shell VAO
    const shellVao = gl.createVertexArray();
    gl.bindVertexArray(shellVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, meshVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, meshIbo);

    // Grid & Axes VAO
    const gridVao = gl.createVertexArray();
    gl.bindVertexArray(gridVao);
    const gridPosBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, gridPosBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const gridColBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, gridColBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);

    // Rg wireframe VAO
    const rgVao = gl.createVertexArray();
    gl.bindVertexArray(rgVao);
    const rgPosBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, rgPosBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const rgColBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, rgColBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);

    this._glRes = {
      bgProg,
      bgVao,
      bgVbo,
      sphereProg,
      sphereUViewProj: gl.getUniformLocation(sphereProg, 'uViewProj'),
      sphereUViewPos: gl.getUniformLocation(sphereProg, 'uViewPos'),
      shellProg,
      shellUViewProj: gl.getUniformLocation(shellProg, 'uViewProj'),
      shellUCenterRadius: gl.getUniformLocation(shellProg, 'uCenterRadius'),
      shellUViewPos: gl.getUniformLocation(shellProg, 'uViewPos'),
      lineProg,
      lineUViewProj: gl.getUniformLocation(lineProg, 'uViewProj'),
      sphereVao,
      shellVao,
      meshVbo,
      meshIbo,
      indexCount: sphereGeo.indices.length,
      instanceOffsetBuf,
      instanceColorBuf,
      gridVao,
      gridPosBuf,
      gridColBuf,
      gridVertexCount: 0,
      rgVao,
      rgPosBuf,
      rgColBuf,
      rgVertexCount: 0,
    };

    return true;
  }

  get backend() {
    return this._backend;
  }

  setAggregate(monomers, stats) {
    const list = Array.isArray(monomers) ? monomers.map(normalizeMonomer) : [];
    this._monomers = list;
    this._stats = normalizeStats(stats, list);
    this._visibleCount = list.length;

    this._rebuildColors();
    this._uploadGeometry();
    this.resetCamera();
    this._dirty = true;
  }

  setVisibleCount(count) {
    const n = this._monomers.length;
    if (!Number.isFinite(count)) {
      this._visibleCount = n;
    } else {
      this._visibleCount = clamp(Math.floor(count), 0, n);
    }
    this._dirty = true;
  }

  setColorMode(mode) {
    const valid = mode === 'radial' || mode === 'growth' || mode === 'soot' || mode === 'elevation';
    this._colorMode = valid ? mode : 'radial';
    this._rebuildColors();
    this._uploadColors();
    this._dirty = true;
  }

  setOptions(opts = {}) {
    if (!opts || typeof opts !== 'object') return;
    if (typeof opts.showRg === 'boolean') this._showRg = opts.showRg;
    if (typeof opts.showGrid === 'boolean') this._showGrid = opts.showGrid;
    if (typeof opts.autoRotate === 'boolean') this._autoRotate = opts.autoRotate;
    this._dirty = true;
  }

  resetCamera() {
    const com = this._stats.com;
    const bound = Math.max(this._stats.boundingRadius || 1.5, 1.5);
    this._defaultDistance = (bound / Math.sin(FOV_RAD * 0.5)) * 1.18;

    this._target = [com.x, com.y, com.z];
    this._desiredTarget = [com.x, com.y, com.z];
    this._yaw = 0.65;
    this._desiredYaw = 0.65;
    this._pitch = 0.42;
    this._desiredPitch = 0.42;
    this._distance = this._defaultDistance;
    this._desiredDistance = this._defaultDistance;

    this._dirty = true;
    this._notifyCamera(true);
  }

  getViewBasis() {
    const cosP = Math.cos(this._pitch);
    const offset = [
      this._distance * cosP * Math.sin(this._yaw),
      this._distance * Math.sin(this._pitch),
      this._distance * cosP * Math.cos(this._yaw),
    ];
    const forward = normalize3([-offset[0], -offset[1], -offset[2]]);
    const right = normalize3(cross3(forward, [0, 1, 0]));
    const up = normalize3(cross3(right, forward));
    return { right, up, forward };
  }

  capturePngDataUrl() {
    this.resize();
    this._renderFrame();
    return this._canvas.toDataURL('image/png');
  }

  resize() {
    const canvas = this._canvas;
    const rectW = canvas.clientWidth || canvas.width || 800;
    const rectH = canvas.clientHeight || canvas.height || 600;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const pxW = Math.max(1, Math.round(rectW * dpr));
    const pxH = Math.max(1, Math.round(rectH * dpr));

    this._cssWidth = rectW;
    this._cssHeight = rectH;
    this._dpr = dpr;

    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
      this._dirty = true;
      if (this._gl) {
        this._gl.viewport(0, 0, canvas.width, canvas.height);
      }
      if (this._monomers.length > 0) {
        this._dirty = false;
        this._renderFrame();
      }
    } else if (this._gl) {
      this._gl.viewport(0, 0, canvas.width, canvas.height);
    }
  }

  destroy() {
    this._destroyed = true;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
    this._unbindEvents();

    if (this._gl && this._glRes) {
      const gl = this._gl;
      const r = this._glRes;
      gl.deleteProgram(r.bgProg);
      gl.deleteProgram(r.sphereProg);
      gl.deleteProgram(r.shellProg);
      gl.deleteProgram(r.lineProg);
      gl.deleteVertexArray(r.bgVao);
      gl.deleteVertexArray(r.sphereVao);
      gl.deleteVertexArray(r.shellVao);
      gl.deleteVertexArray(r.gridVao);
      gl.deleteVertexArray(r.rgVao);
      gl.deleteBuffer(r.bgVbo);
      gl.deleteBuffer(r.meshVbo);
      gl.deleteBuffer(r.meshIbo);
      gl.deleteBuffer(r.instanceOffsetBuf);
      gl.deleteBuffer(r.instanceColorBuf);
      gl.deleteBuffer(r.gridPosBuf);
      gl.deleteBuffer(r.gridColBuf);
      gl.deleteBuffer(r.rgPosBuf);
      gl.deleteBuffer(r.rgColBuf);
      this._glRes = null;
    }
  }

  _rebuildColors() {
    const n = this._monomers.length;
    const colors = new Array(n);
    for (let i = 0; i < n; i++) {
      colors[i] = monomerColor255(i, n, this._monomers[i], this._stats, this._colorMode);
    }
    this._colors255 = colors;
  }

  _uploadGeometry() {
    if (!this._gl || !this._glRes) return;
    const gl = this._gl;
    const r = this._glRes;
    const n = this._monomers.length;

    const offsets = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const m = this._monomers[i];
      offsets[i * 4] = m.x;
      offsets[i * 4 + 1] = m.y;
      offsets[i * 4 + 2] = m.z;
      offsets[i * 4 + 3] = m.r;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, r.instanceOffsetBuf);
    gl.bufferData(gl.ARRAY_BUFFER, offsets, gl.STATIC_DRAW);

    this._uploadColors();

    const gridData = buildGridAndAxesVertices(this._stats);
    gl.bindBuffer(gl.ARRAY_BUFFER, r.gridPosBuf);
    gl.bufferData(gl.ARRAY_BUFFER, gridData.positions, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, r.gridColBuf);
    gl.bufferData(gl.ARRAY_BUFFER, gridData.colors, gl.STATIC_DRAW);
    r.gridVertexCount = gridData.vertexCount;

    const rgData = buildRgWireframeVertices(this._stats);
    gl.bindBuffer(gl.ARRAY_BUFFER, r.rgPosBuf);
    gl.bufferData(gl.ARRAY_BUFFER, rgData.positions, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, r.rgColBuf);
    gl.bufferData(gl.ARRAY_BUFFER, rgData.colors, gl.STATIC_DRAW);
    r.rgVertexCount = rgData.vertexCount;
  }

  _uploadColors() {
    if (!this._gl || !this._glRes) return;
    const gl = this._gl;
    const r = this._glRes;
    const n = this._colors255.length;
    const colBuf = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const c = this._colors255[i];
      colBuf[i * 3] = c[0] / 255;
      colBuf[i * 3 + 1] = c[1] / 255;
      colBuf[i * 3 + 2] = c[2] / 255;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, r.instanceColorBuf);
    gl.bufferData(gl.ARRAY_BUFFER, colBuf, gl.STATIC_DRAW);
  }

  _getCameraPosition() {
    const cosP = Math.cos(this._pitch);
    return [
      this._target[0] + this._distance * cosP * Math.sin(this._yaw),
      this._target[1] + this._distance * Math.sin(this._pitch),
      this._target[2] + this._distance * cosP * Math.cos(this._yaw),
    ];
  }

  _notifyCamera(force = false) {
    if (!this._onCameraChange) return;
    const now = performance.now();
    if (!force && now - this._lastCamNotify < 90) return;

    const basis = this.getViewBasis();
    const key = `${basis.forward[0].toFixed(3)},${basis.forward[1].toFixed(3)},${basis.forward[2].toFixed(3)},${basis.right[0].toFixed(3)}`;
    if (!force && key === this._lastNotifiedKey) return;

    this._lastCamNotify = now;
    this._lastNotifiedKey = key;
    this._onCameraChange(basis);
  }

  _stepCamera(dt) {
    const isDragging = this._activePointers.size > 0;
    if (this._autoRotate && !isDragging) {
      this._desiredYaw += 0.45 * dt;
    }

    this._desiredPitch = clamp(this._desiredPitch, -1.50, 1.50);
    const minDist = Math.max(this._defaultDistance * 0.06, 0.5);
    const maxDist = Math.max(this._defaultDistance * 8.0, 20.0);
    this._desiredDistance = clamp(this._desiredDistance, minDist, maxDist);

    const smooth = 1.0 - Math.exp(-14.0 * dt);
    const dYaw = this._desiredYaw - this._yaw;
    const dPitch = this._desiredPitch - this._pitch;
    const dDist = this._desiredDistance - this._distance;
    const dTx = this._desiredTarget[0] - this._target[0];
    const dTy = this._desiredTarget[1] - this._target[1];
    const dTz = this._desiredTarget[2] - this._target[2];

    const moved =
      Math.abs(dYaw) > 1e-5 ||
      Math.abs(dPitch) > 1e-5 ||
      Math.abs(dDist) > 1e-5 ||
      Math.abs(dTx) > 1e-5 ||
      Math.abs(dTy) > 1e-5 ||
      Math.abs(dTz) > 1e-5;

    if (moved) {
      this._yaw += dYaw * smooth;
      this._pitch += dPitch * smooth;
      this._distance += dDist * smooth;
      this._target[0] += dTx * smooth;
      this._target[1] += dTy * smooth;
      this._target[2] += dTz * smooth;
      this._dirty = true;
      this._notifyCamera(false);
    }
  }

  _startLoop() {
    const tick = (now) => {
      if (this._destroyed) return;
      const dt = Math.min(Math.max((now - this._lastTime) / 1000, 0.001), 0.05);
      this._lastTime = now;

      this._stepCamera(dt);
      if (this._dirty) {
        this._dirty = false;
        this._renderFrame();
      }
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  _renderFrame() {
    if (this._backend === 'webgl2' && this._gl) {
      this._renderWebGL2();
    } else if (this._ctx2d) {
      this._renderCanvas2D();
    }
  }

  _renderWebGL2() {
    const gl = this._gl;
    const r = this._glRes;
    const w = this._canvas.width;
    const h = this._canvas.height;
    gl.viewport(0, 0, w, h);

    gl.clearColor(250 / 255, 249 / 255, 246 / 255, 1.0);
    gl.clearDepth(1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Archival paper radial gradient backdrop
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(r.bgProg);
    gl.bindVertexArray(r.bgVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    const aspect = w / Math.max(h, 1);
    const bound = Math.max(this._stats.boundingRadius || 2, 2);
    const near = Math.max(0.02, this._distance * 0.01);
    const far = Math.max(near + 100, this._distance + bound * 14);
    const camPos = this._getCameraPosition();
    const proj = mat4Perspective(FOV_RAD, aspect, near, far);
    const view = mat4LookAt(camPos, this._target, [0, 1, 0]);
    const viewProj = mat4Multiply(proj, view);

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    // Ground grid & XYZ axes
    if (this._showGrid && r.gridVertexCount > 0) {
      gl.useProgram(r.lineProg);
      gl.uniformMatrix4fv(r.lineUViewProj, false, viewProj);
      gl.bindVertexArray(r.gridVao);
      gl.drawArrays(gl.LINES, 0, r.gridVertexCount);
    }

    // Opaque instanced monomer spheres
    if (this._visibleCount > 0) {
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.useProgram(r.sphereProg);
      gl.uniformMatrix4fv(r.sphereUViewProj, false, viewProj);
      gl.uniform3f(r.sphereUViewPos, camPos[0], camPos[1], camPos[2]);
      gl.bindVertexArray(r.sphereVao);
      gl.drawElementsInstanced(
        gl.TRIANGLES,
        r.indexCount,
        gl.UNSIGNED_SHORT,
        0,
        this._visibleCount
      );
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
    }

    // Translucent deep-maroon Rg sphere wireframe + Fresnel shell
    if (this._showRg && this._stats.rg > 1e-4) {
      if (r.rgVertexCount > 0) {
        gl.useProgram(r.lineProg);
        gl.uniformMatrix4fv(r.lineUViewProj, false, viewProj);
        gl.bindVertexArray(r.rgVao);
        gl.drawArrays(gl.LINES, 0, r.rgVertexCount);
      }

      gl.depthMask(false);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.useProgram(r.shellProg);
      gl.uniformMatrix4fv(r.shellUViewProj, false, viewProj);
      gl.uniform4f(
        r.shellUCenterRadius,
        this._stats.com.x,
        this._stats.com.y,
        this._stats.com.z,
        this._stats.rg
      );
      gl.uniform3f(r.shellUViewPos, camPos[0], camPos[1], camPos[2]);
      gl.bindVertexArray(r.shellVao);
      gl.drawElements(gl.TRIANGLES, r.indexCount, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.CULL_FACE);
      gl.depthMask(true);
    }

    gl.bindVertexArray(null);
  }

  _renderCanvas2D() {
    const ctx = this._ctx2d;
    const w = this._cssWidth;
    const h = this._cssHeight;
    const dpr = this._dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Subtle archival paper gradient (#ffffff center to #f2eee6 edges)
    const maxR = Math.hypot(w * 0.5, h * 0.5);
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, maxR * 0.08, w * 0.5, h * 0.5, maxR);
    bgGrad.addColorStop(0.0, '#ffffff');
    bgGrad.addColorStop(0.55, BG_PAPER_CSS);
    bgGrad.addColorStop(1.0, '#f2eee6');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const camPos = this._getCameraPosition();
    const { right, up, forward } = this.getViewBasis();
    const focal = (h * 0.5) / Math.tan(FOV_RAD * 0.5);
    const near = Math.max(0.05, this._distance * 0.01);

    const projectPoint = (p) => {
      const dx = p[0] - camPos[0];
      const dy = p[1] - camPos[1];
      const dz = p[2] - camPos[2];
      const camZ = dx * forward[0] + dy * forward[1] + dz * forward[2];
      const camX = dx * right[0] + dy * right[1] + dz * right[2];
      const camY = dx * up[0] + dy * up[1] + dz * up[2];
      if (camZ <= near) return null;
      return {
        x: w * 0.5 + (camX / camZ) * focal,
        y: h * 0.5 - (camY / camZ) * focal,
        z: camZ,
      };
    };

    const drawLine3D = (a, b, strokeStyle, lineWidth = 1) => {
      const pa = projectPoint(a);
      const pb = projectPoint(b);
      if (!pa || !pb) return;
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    };

    // Ground grid & XYZ axes
    if (this._showGrid) {
      const com = this._stats.com;
      const radius = Math.max(this._stats.boundingRadius, 2.0);
      const floorY = this._stats.bboxMin.y - Math.max(0.5, radius * 0.08);
      const halfSpan = Math.ceil(radius * 1.35);
      let step = 1.0;
      while (halfSpan / step > 14.0) step *= 2.0;

      for (let d = -halfSpan; d <= halfSpan + 1e-3; d += step) {
        const isCenter = Math.abs(d) < step * 0.1;
        const col = isCenter ? 'rgba(164, 158, 148, 0.95)' : 'rgba(212, 207, 199, 0.80)';
        drawLine3D([com.x + d, floorY, com.z - halfSpan], [com.x + d, floorY, com.z + halfSpan], col, 1);
        drawLine3D([com.x - halfSpan, floorY, com.z + d], [com.x + halfSpan, floorY, com.z + d], col, 1);
      }

      const axisLen = Math.max(this._stats.rg * 0.85, 2.0);
      const c = [com.x, com.y, com.z];
      drawLine3D(c, [com.x + axisLen, com.y, com.z], 'rgba(181, 43, 39, 0.90)', 1.5);
      drawLine3D(c, [com.x, com.y + axisLen, com.z], 'rgba(42, 111, 78, 0.90)', 1.5);
      drawLine3D(c, [com.x, com.y, com.z + axisLen], 'rgba(29, 78, 137, 0.90)', 1.5);
    }

    // Project and depth-sort visible spheres back-to-front
    const projected = [];
    for (let i = 0; i < this._visibleCount; i++) {
      const m = this._monomers[i];
      const dx = m.x - camPos[0];
      const dy = m.y - camPos[1];
      const dz = m.z - camPos[2];
      const camZ = dx * forward[0] + dy * forward[1] + dz * forward[2];
      if (camZ <= near) continue;
      const camX = dx * right[0] + dy * right[1] + dz * right[2];
      const camY = dx * up[0] + dy * up[1] + dz * up[2];
      const sx = w * 0.5 + (camX / camZ) * focal;
      const sy = h * 0.5 - (camY / camZ) * focal;
      const sr = (m.r / camZ) * focal;
      if (sr < 0.25) continue;
      if (sx + sr < -4 || sx - sr > w + 4 || sy + sr < -4 || sy - sr > h + 4) continue;
      projected.push({ i, m, sx, sy, sr, camZ });
    }

    projected.sort((a, b) => b.camZ - a.camZ);

    const keyScreenX = dot3(KEY_DIR, right);
    const keyScreenY = dot3(KEY_DIR, up);

    for (const item of projected) {
      const { i, m, sx, sy, sr } = item;
      const rgb255 = this._colors255[i] || [37, 36, 35];
      const base01 = [rgb255[0] / 255, rgb255[1] / 255, rgb255[2] / 255];

      const V = normalize3([camPos[0] - m.x, camPos[1] - m.y, camPos[2] - m.z]);
      const nHi = normalize3([KEY_DIR[0] * 0.65 + V[0] * 0.75, KEY_DIR[1] * 0.65 + V[1] * 0.75, KEY_DIR[2] * 0.65 + V[2] * 0.75]);
      const nMid = V;
      const nShadow = normalize3([-KEY_DIR[0] * 0.62 + V[0] * 0.42, -KEY_DIR[1] * 0.62 + V[1] * 0.42, -KEY_DIR[2] * 0.62 + V[2] * 0.42]);
      const nRim = normalize3([FILL_DIR[0] * 0.55 + right[0] * 0.30 + V[0] * 0.15, FILL_DIR[1] * 0.55 + right[1] * 0.30 + V[1] * 0.15, FILL_DIR[2] * 0.55 + right[2] * 0.30 + V[2] * 0.15]);

      const hx = sx + keyScreenX * sr * 0.38;
      const hy = sy - keyScreenY * sr * 0.38;

      const grad = ctx.createRadialGradient(hx, hy, sr * 0.04, sx, sy, sr);
      grad.addColorStop(0.0, evaluateSphereLighting(base01, nHi, V));
      grad.addColorStop(0.55, evaluateSphereLighting(base01, nMid, V));
      grad.addColorStop(0.88, evaluateSphereLighting(base01, nShadow, V));
      grad.addColorStop(1.0, evaluateSphereLighting(base01, nRim, V));

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();

      // Subtle dark ink rim definition against warm paper
      if (sr > 2.5) {
        ctx.strokeStyle = 'rgba(34, 30, 28, 0.22)';
        ctx.lineWidth = 0.75;
        ctx.stroke();
      }
    }

    // Translucent deep-maroon Rg reference sphere overlay
    if (this._showRg && this._stats.rg > 1e-4) {
      const com = this._stats.com;
      const pCom = projectPoint([com.x, com.y, com.z]);
      if (pCom) {
        const rgPx = (this._stats.rg / pCom.z) * focal;
        if (rgPx > 2 && rgPx < Math.max(w, h) * 4) {
          const rgGrad = ctx.createRadialGradient(pCom.x, pCom.y, rgPx * 0.3, pCom.x, pCom.y, rgPx);
          rgGrad.addColorStop(0, 'rgba(128, 0, 0, 0.01)');
          rgGrad.addColorStop(0.82, 'rgba(128, 0, 0, 0.035)');
          rgGrad.addColorStop(1, 'rgba(128, 0, 0, 0.10)');
          ctx.fillStyle = rgGrad;
          ctx.beginPath();
          ctx.arc(pCom.x, pCom.y, rgPx, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const drawCircle = (uAxis, vAxis, rgba) => {
        const segs = 48;
        ctx.strokeStyle = rgba;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        let started = false;
        for (let s = 0; s <= segs; s++) {
          const a = (s / segs) * Math.PI * 2;
          const ca = Math.cos(a) * this._stats.rg;
          const sa = Math.sin(a) * this._stats.rg;
          const pt = projectPoint([
            com.x + uAxis[0] * ca + vAxis[0] * sa,
            com.y + uAxis[1] * ca + vAxis[1] * sa,
            com.z + uAxis[2] * ca + vAxis[2] * sa,
          ]);
          if (!pt) {
            started = false;
            continue;
          }
          if (!started) {
            ctx.moveTo(pt.x, pt.y);
            started = true;
          } else {
            ctx.lineTo(pt.x, pt.y);
          }
        }
        ctx.stroke();
      };

      drawCircle([1, 0, 0], [0, 1, 0], 'rgba(128, 0, 0, 0.44)');
      drawCircle([1, 0, 0], [0, 0, 1], 'rgba(128, 0, 0, 0.44)');
      drawCircle([0, 1, 0], [0, 0, 1], 'rgba(128, 0, 0, 0.44)');
    }
  }

  _bindEvents() {
    const c = this._canvas;
    c.style.touchAction = 'none';

    this._onPointerDown = (e) => {
      if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
      c.setPointerCapture?.(e.pointerId);
      this._activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey });

      if (this._activePointers.size === 1) {
        this._dragMode = e.button === 2 || e.button === 1 || e.shiftKey ? 'pan' : 'orbit';
        this._lastPointer = { x: e.clientX, y: e.clientY };
      } else if (this._activePointers.size === 2) {
        this._dragMode = 'pinch';
        const pts = [...this._activePointers.values()];
        this._lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this._lastPinchMid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
      }
    };

    this._onPointerMove = (e) => {
      if (!this._activePointers.has(e.pointerId)) return;
      this._activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey });

      if (this._activePointers.size === 1) {
        const dx = e.clientX - this._lastPointer.x;
        const dy = e.clientY - this._lastPointer.y;
        this._lastPointer = { x: e.clientX, y: e.clientY };

        if (this._dragMode === 'pan' || e.shiftKey) {
          this._panBy(dx, dy);
        } else {
          this._desiredYaw -= dx * 0.0065;
          this._desiredPitch = clamp(this._desiredPitch + dy * 0.0065, -1.50, 1.50);
        }
        this._dirty = true;
      } else if (this._activePointers.size >= 2) {
        const pts = [...this._activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };

        if (this._lastPinchDist > 1 && dist > 1) {
          const ratio = this._lastPinchDist / dist;
          this._desiredDistance *= ratio;
        }
        this._panBy(mid.x - this._lastPinchMid.x, mid.y - this._lastPinchMid.y);

        this._lastPinchDist = dist;
        this._lastPinchMid = mid;
        this._dirty = true;
      }
    };

    this._onPointerUp = (e) => {
      this._activePointers.delete(e.pointerId);
      if (this._activePointers.size === 1) {
        const [pt] = this._activePointers.values();
        this._dragMode = pt.button === 2 || pt.button === 1 || pt.shift ? 'pan' : 'orbit';
        this._lastPointer = { x: pt.x, y: pt.y };
      } else if (this._activePointers.size === 0) {
        this._dragMode = null;
      }
    };

    this._onWheel = (e) => {
      e.preventDefault();
      const delta = clamp(e.deltaY, -240, 240);
      this._desiredDistance *= Math.pow(0.88, -delta / 100);
      this._dirty = true;
    };

    this._onContextMenu = (e) => {
      e.preventDefault();
    };

    this._onWindowResize = () => {
      this.resize();
    };

    c.addEventListener('pointerdown', this._onPointerDown);
    c.addEventListener('pointermove', this._onPointerMove);
    c.addEventListener('pointerup', this._onPointerUp);
    c.addEventListener('pointercancel', this._onPointerUp);
    c.addEventListener('wheel', this._onWheel, { passive: false });
    c.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('resize', this._onWindowResize);

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(c);
    }
  }

  _panBy(dx, dy) {
    const { right, up } = this.getViewBasis();
    const panScale = this._distance * 0.0016;
    this._desiredTarget[0] += (-right[0] * dx + up[0] * dy) * panScale;
    this._desiredTarget[1] += (-right[1] * dx + up[1] * dy) * panScale;
    this._desiredTarget[2] += (-right[2] * dx + up[2] * dy) * panScale;
  }

  _unbindEvents() {
    const c = this._canvas;
    c.removeEventListener('pointerdown', this._onPointerDown);
    c.removeEventListener('pointermove', this._onPointerMove);
    c.removeEventListener('pointerup', this._onPointerUp);
    c.removeEventListener('pointercancel', this._onPointerUp);
    c.removeEventListener('wheel', this._onWheel);
    c.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('resize', this._onWindowResize);
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
  }
}
