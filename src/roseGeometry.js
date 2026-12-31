// Procedural geometry for the Digital Rose.
// Everything here is deterministic: same seed, same 59,338 glyphs.
//
// The open bloom is sampled from Paul Nylander's parametric "Rose" surface
// (2004-2006): a single spiral sheet whose radial waves become overlapping
// petals. Here it is generalized for the bloom, resampled by surface area and
// paired with a closed spiral bud so every glyph can morph between both.

export const DESKTOP_GLYPHS = 59338;

const TAU = Math.PI * 2;

export const PART = {
  PETAL: 0,
  STEM: 1,
  LEAF: 1.25,
  SEPAL: 1.5,
  FLOAT_PINK: 2,
  FLOAT_GREEN: 3,
  FLOAT_PALE: 4,
  EARTH: 5.5,
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------
// Stem: a gently curved spine shared by the stem, leaves and sepals.
// ---------------------------------------------------------------------------
export const STEM = { yMin: -3.94, yMax: -0.05 };

export function stemCenter(y) {
  return [
    0.076 * Math.sin(y * 0.95) + 0.018 * Math.sin(y * 2.6 + 0.8) - 0.018 * Math.sin(0.8),
    0.038 * Math.sin(y * 1.35 + 0.55) - 0.038 * Math.sin(0.55),
  ];
}

function stemRadius(y) {
  const t = clamp((y - STEM.yMin) / (STEM.yMax - STEM.yMin));
  let r = 0.031 + 0.017 * Math.pow(t, 0.45);
  // Receptacle / calyx swelling where the flower meets the stem.
  r *= 1 + 0.9 * Math.exp(-Math.pow((y + 0.26) / 0.25, 2));
  r *= 1 + 0.1 * Math.exp(-Math.pow((y - STEM.yMin) / 0.2, 2));
  return r;
}

// ---------------------------------------------------------------------------
// Earth: a low mound of glyphs around the stem base. The rose is born from it.
// ---------------------------------------------------------------------------
const SOIL_XZ = stemCenter(STEM.yMin);
export const SOIL = {
  y: STEM.yMin,
  x: SOIL_XZ[0],
  z: SOIL_XZ[1],
  radius: 1.12,
  depth: 0.82,
  count: 1300,
};

// ---------------------------------------------------------------------------
// Rose head
// ---------------------------------------------------------------------------
const ROSE = {
  TH_MIN: -1.4 * Math.PI,
  TH_MAX: 20 * Math.PI,
  A: 4.8, // openness of the spiral: larger = more open, flatter petals
  SCALE: 1.32,
  Y_SCALE: 0.82,
  Y_OFFSET: 0.06,
  BUD_RADIUS: 0.31,
  BUD_HEIGHT: 0.98,
  BUD_BASE_Y: 0.02,
};

const mod = (a, n) => ((a % n) + n) % n;

// Nylander's rose, mapped to Y-up and scaled to our stem.
function roseOpenPoint(u, th, cfg = ROSE) {
  const phi = (Math.PI / 2) * Math.exp(-th / (cfg.A * Math.PI));
  const m = mod(3.6 * th, TAU);
  const X = 1 - 0.5 * Math.pow(1.25 * Math.pow(1 - m / Math.PI, 2) - 0.25, 2);
  const y = 1.95653 * u * u * Math.pow(1.27689 * u - 1, 2) * Math.sin(phi);
  const r = X * (u * Math.sin(phi) + y * Math.cos(phi));
  return [
    r * Math.sin(th) * cfg.SCALE,
    (X * (u * Math.cos(phi) - y * Math.sin(phi)) * cfg.Y_SCALE) + cfg.Y_OFFSET,
    r * Math.cos(th) * cfg.SCALE,
  ];
}

// Closed bud: an egg-shaped spiral. theta still drives the layer order so the
// closed surface matches the open sheet point for point.
function roseBudPoint(u, thNorm, th, cfg = ROSE) {
  const shape = Math.pow(Math.max(0, u), 0.62) * Math.pow(Math.max(0, 1 - u), 0.95) / 0.35;
  const r = cfg.BUD_RADIUS * shape * (1 - 0.3 * thNorm) + 0.004;
  const y = cfg.BUD_BASE_Y + cfg.BUD_HEIGHT * u * (1 - 0.06 * thNorm);
  return [r * Math.sin(th), y, r * Math.cos(th)];
}

function surfaceNormal(fn, a, b, ca, cb, orient) {
  const e = 0.006;
  const a1 = Math.min(1, a + e);
  const a0 = Math.max(0, a - e);
  const pA1 = fn(a1, b);
  const pA0 = fn(a0, b);
  const pB1 = fn(a, b + cb);
  const pB0 = fn(a, b - cb);
  const du = [pA1[0] - pA0[0], pA1[1] - pA0[1], pA1[2] - pA0[2]];
  const dv = [pB1[0] - pB0[0], pB1[1] - pB0[1], pB1[2] - pB0[2]];
  let n = [
    du[1] * dv[2] - du[2] * dv[1],
    du[2] * dv[0] - du[0] * dv[2],
    du[0] * dv[1] - du[1] * dv[0],
  ];
  let len = Math.hypot(n[0], n[1], n[2]);
  if (len < 1e-9) return [0, 1, 0];
  n = [n[0] / len, n[1] / len, n[2] / len];
  if (n[0] * orient[0] + n[1] * orient[1] + n[2] * orient[2] < 0) {
    n = [-n[0], -n[1], -n[2]];
  }
  return n;
}

function roseOpenNormal(u, th, cfg = ROSE) {
  const fn = (uu, bb) => roseOpenPoint(uu, bb, cfg);
  return surfaceNormal(fn, u, th, 0, 0.012, [Math.sin(th) * 0.75, 0.5, Math.cos(th) * 0.75]);
}

function roseBudNormal(u, thNorm, th, cfg = ROSE) {
  const fn = (uu, bb) => roseBudPoint(uu, thNorm, bb, cfg);
  return surfaceNormal(fn, u, th, 0, 0.012, [Math.sin(th), 0.25, Math.cos(th)]);
}

// Surface-area element of the open rose (used for even glyph density).
function roseOpenJac(u, th, cfg = ROSE) {
  const e = 0.005;
  const et = 0.015;
  const a1 = roseOpenPoint(Math.min(1, u + e), th, cfg);
  const a0 = roseOpenPoint(Math.max(0, u - e), th, cfg);
  const b1 = roseOpenPoint(u, th + et, cfg);
  const b0 = roseOpenPoint(u, th - et, cfg);
  const du = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]];
  const dv = [b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]];
  const cx = du[1] * dv[2] - du[2] * dv[1];
  const cy = du[2] * dv[0] - du[0] * dv[2];
  const cz = du[0] * dv[1] - du[1] * dv[0];
  return Math.hypot(cx, cy, cz);
}

function estimateRoseJacMax(cfg = ROSE) {
  let max = 0;
  for (let i = 0; i <= 90; i++) {
    for (let j = 0; j <= 90; j++) {
      const u = i / 90;
      const th = cfg.TH_MIN + ((cfg.TH_MAX - cfg.TH_MIN) * j) / 90;
      const v = roseOpenJac(u, th, cfg);
      if (v > max) max = v;
    }
  }
  return max || 1;
}

// ---------------------------------------------------------------------------
// Leaves & sepals
// ---------------------------------------------------------------------------
const LEAVES = [
  {
    id: 'leaf-right',
    y: -1.02,
    angle: 0.38,
    L: 1.18,
    W: 0.34,
    beta: 0.36,
    drop: 0.62,
    cup: 0.42,
    bend: 0.05,
    wave: 0.026,
    phase: 0.7,
    betaClosed: 0.72,
    closedL: 0.74,
    out0: 0.02,
    count: 1150,
  },
  {
    id: 'leaf-left',
    y: -1.72,
    angle: Math.PI - 0.22,
    L: 1.26,
    W: 0.36,
    beta: 0.44,
    drop: 0.65,
    cup: 0.4,
    bend: -0.06,
    wave: 0.026,
    phase: 2.1,
    betaClosed: 0.78,
    closedL: 0.72,
    out0: 0.02,
    count: 1250,
  },
  {
    id: 'leaf-low',
    y: -2.62,
    angle: 0.65,
    L: 0.84,
    W: 0.25,
    beta: 0.38,
    drop: 0.68,
    cup: 0.48,
    bend: 0.06,
    wave: 0.02,
    phase: 4.3,
    betaClosed: 0.8,
    closedL: 0.7,
    out0: 0.02,
    count: 600,
  },
];

function leafSurface(spec, open, u, v) {
  const L = spec.L * (open ? 1 : spec.closedL);
  const W = spec.W * (open ? 1 : 0.86);
  const beta = open ? spec.beta : spec.betaClosed;
  const drop = spec.drop * (open ? 1 : 0.38);
  const cup = spec.cup;

  const shape = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.9))), 0.82);
  const serration =
    1 +
    (spec.ser ?? 0.04) *
      Math.sin(u * TAU * 7 + spec.phase) *
      smoothstep(0.1, 0.55, u) *
      (1 - 0.35 * smoothstep(0.86, 1, u));
  const w = shape * serration;

  const base = stemCenter(spec.y);
  const ca = Math.cos(spec.angle);
  const sa = Math.sin(spec.angle);
  const along = spec.out0 + L * Math.cos(beta) * u;
  const across = W * w * v;
  const bend = (spec.bend ?? 0) * Math.sin(Math.PI * u) * L;

  const x = base[0] + ca * along - sa * (across + bend);
  const z = base[1] + sa * along + ca * (across + bend);

  let y = spec.y + L * Math.sin(beta) * u - drop * L * Math.pow(u, 2.25);
  y += cup * v * v * w * W;
  y +=
    (spec.wave ?? 0.02) *
    Math.sin(u * 10 + spec.phase + v * 2) *
    Math.pow(Math.abs(v), 1.5) *
    u *
    w *
    (open ? 1 : 0.3);

  return [x, y, z];
}

function leafNormal(spec, open, u, v) {
  const e = 0.008;
  const a = leafSurface(spec, open, Math.min(1, u + e), v);
  const b = leafSurface(spec, open, Math.max(0, u - e), v);
  const c = leafSurface(spec, open, u, Math.min(1, v + e));
  const d = leafSurface(spec, open, u, Math.max(-1, v - e));
  const du = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dv = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
  let n = [
    du[1] * dv[2] - du[2] * dv[1],
    du[2] * dv[0] - du[0] * dv[2],
    du[0] * dv[1] - du[1] * dv[0],
  ];
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  n = [n[0] / len, n[1] / len, n[2] / len];
  if (n[1] < 0.02) n = [n[0] * -1, Math.abs(n[1]) + 0.25, n[2] * -1];
  const l2 = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / l2, n[1] / l2, n[2] / l2];
}

const SEPALS = Array.from({ length: 5 }, (_, j) => ({
  id: 'sepal-' + j,
  y: -0.11,
  angle: 0.55 + (j * TAU) / 5 + 0.1 * Math.sin(j * 2.1),
  L: 0.52 + 0.04 * Math.sin(j * 1.7),
  W: 0.105,
  beta: 0.5,
  drop: 1.15,
  cup: 0.35,
  bend: 0.04 * Math.sin(j * 1.3),
  wave: 0.012,
  phase: j * 1.4,
  betaClosed: 1.22,
  closedL: 1.02,
  out0: 0.02,
  ser: 0.015,
  count: 160,
}));

// ---------------------------------------------------------------------------
// Main builder
// ---------------------------------------------------------------------------
export function buildRoseGeometry({ targetCount = DESKTOP_GLYPHS, glyphPool = [0], rose = {} } = {}) {
  const cfg = { ...ROSE, ...rose };
  const q = targetCount / DESKTOP_GLYPHS;
  const pool = glyphPool.length ? glyphPool : [0];
  const pickGlyph = (rand) => pool[Math.floor(rand() * pool.length) % pool.length];

  const floatTarget = Math.max(120, Math.round(1100 * q));
  const earthTarget = Math.max(140, Math.round(SOIL.count * q));
  const stemCount = Math.round(5000 * q);
  const leafCounts = LEAVES.map((l) => Math.round(l.count * q));
  const sepalCounts = SEPALS.map((s) => Math.round(s.count * q));
  const used =
    floatTarget +
    earthTarget +
    stemCount +
    leafCounts.reduce((a, b) => a + b, 0) +
    sepalCounts.reduce((a, b) => a + b, 0);
  const petalBudget = Math.max(500, targetCount - used);

  const A = {
    closed: [],
    open: [],
    normalClosed: [],
    normalOpen: [],
    glyph: [],
    seed: [],
    part: [],
    size: [],
    delay: [],
    grow: [],
  };

  const push = (c, o, nc, no, glyph, seed, part, size, delay, grow = 1) => {
    A.closed.push(c[0], c[1], c[2]);
    A.open.push(o[0], o[1], o[2]);
    A.normalClosed.push(nc[0], nc[1], nc[2]);
    A.normalOpen.push(no[0], no[1], no[2]);
    A.glyph.push(glyph);
    A.seed.push(seed);
    A.part.push(part);
    A.size.push(size);
    A.delay.push(delay);
    A.grow.push(grow);
  };

  // Order in which each glyph sprouts from the soil: bottom of the stem first,
  // bud last, with a little jitter so the wavefront is organic.
  const growTop = cfg.BUD_BASE_Y + cfg.BUD_HEIGHT;
  const growFor = (pt, seed) => clamp((pt[1] - SOIL.y) / (growTop - SOIL.y) + 0.05 * (seed - 0.5), 0, 1);

  // ---- Rose head ----------------------------------------------------------
  const jacMax = estimateRoseJacMax(cfg) * 1.04;
  const rand = mulberry32(4242);
  let placed = 0;
  let guard = 0;
  const maxGuard = petalBudget * 90;
  while (placed < petalBudget && guard < maxGuard) {
    guard++;
    const th = cfg.TH_MIN + rand() * (cfg.TH_MAX - cfg.TH_MIN);
    const u = rand();
    // Area-weighted rejection sampling => even glyph density across petals.
    if (rand() * jacMax > roseOpenJac(u, th, cfg)) continue;

    const thNorm = (th - cfg.TH_MIN) / (cfg.TH_MAX - cfg.TH_MIN);
    const po = roseOpenPoint(u, th, cfg);
    const pc = roseBudPoint(u, thNorm, th, cfg);
    const no = roseOpenNormal(u, th, cfg);
    const nc = roseBudNormal(u, thNorm, th, cfg);

    const seed = rand();
    const glyph = pickGlyph(rand);
    // Outer petals are first (low thetaNorm), the heart unfurls last.
    let delay = Math.pow(thNorm, 1.05) + 0.07 * (rand() - 0.5);
    delay = clamp(delay * 1.02, 0, 1);
    const size = 8.8 + 2.4 * seed + 0.3 * Math.sin(u * 8.0 + th * 1.7);

    push(pc, po, nc, no, glyph, seed, PART.PETAL, size, delay, growFor(pc, seed));
    placed++;
  }
  // If rejection ever falls short, pad with area-heavy centre samples so the
  // public "59,338 glyphs" promise never depends on luck.
  while (placed < petalBudget) {
    const th = cfg.TH_MAX - rand() * 3.0;
    const u = 0.35 + rand() * 0.65;
    const thNorm = (th - cfg.TH_MIN) / (cfg.TH_MAX - cfg.TH_MIN);
    const seed = rand();
    const pc = roseBudPoint(u, thNorm, th, cfg);
    push(
      pc,
      roseOpenPoint(u, th, cfg),
      roseBudNormal(u, thNorm, th, cfg),
      roseOpenNormal(u, th, cfg),
      pickGlyph(rand),
      seed,
      PART.PETAL,
      8.8 + 2.4 * seed,
      clamp(Math.pow(thNorm, 1.05), 0, 1),
      growFor(pc, seed),
    );
    placed++;
  }

  // ---- Stem ---------------------------------------------------------------
  const stemRand = mulberry32(777);
  for (let i = 0; i < stemCount; i++) {
    const y = lerp(STEM.yMin, STEM.yMax, (i + stemRand()) / stemCount);
    const ang = stemRand() * TAU;
    const [sx, sz] = stemCenter(y);
    const r = stemRadius(y) * (1 + 0.035 * Math.sin(ang * 3 + y * 5 + 0.4));
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const p = [sx + ca * r, y, sz + sa * r * 0.86];
    const n = [ca, 0.06 * Math.sin(y * 3 + ang), sa * 1.05];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    n[0] /= nl;
    n[1] /= nl;
    n[2] /= nl;
    const seed = stemRand();
    push(p, p, n, n, pickGlyph(stemRand), seed, PART.STEM, 8.0 + 1.8 * seed, 0, growFor(p, seed));
  }

  // ---- Leaves -------------------------------------------------------------
  LEAVES.forEach((spec, li) => {
    const count = leafCounts[li];
    const r = mulberry32(1100 + li * 131);
    let n = 0;
    let tries = 0;
    while (n < count && tries < count * 100) {
      tries++;
      const u = r();
      const v = r() * 2 - 1;
      const shape = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.9))), 0.82);
      if (r() > Math.pow(Math.max(0.0001, shape), 0.85)) continue;

      const po = leafSurface(spec, true, u, v);
      const pc = leafSurface(spec, false, u, v);
      const no = leafNormal(spec, true, u, v);
      const nc = leafNormal(spec, false, u, v);
      const seed = r();
      const delay = clamp(0.12 + 0.16 * u + 0.08 * r(), 0, 1);
      push(pc, po, nc, no, pickGlyph(r), seed, PART.LEAF, 8.6 + 2.1 * seed, delay, growFor(pc, seed));
      n++;
    }
  });

  // ---- Sepals -------------------------------------------------------------
  SEPALS.forEach((spec, si) => {
    const count = sepalCounts[si];
    const r = mulberry32(3300 + si * 71);
    let n = 0;
    let tries = 0;
    while (n < count && tries < count * 100) {
      tries++;
      const u = r();
      const v = r() * 2 - 1;
      const shape = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.9))), 0.82);
      if (r() > Math.pow(Math.max(0.0001, shape), 0.85)) continue;

      const po = leafSurface(spec, true, u, v);
      const pc = leafSurface(spec, false, u, v);
      const no = leafNormal(spec, true, u, v);
      const nc = leafNormal(spec, false, u, v);
      const seed = r();
      const delay = clamp(0.02 + 0.18 * r(), 0, 1);
      push(pc, po, nc, no, pickGlyph(r), seed, PART.SEPAL, 8.2 + 1.9 * seed, delay, growFor(pc, seed));
      n++;
    }
  });

  // ---- Floating glyph dust ------------------------------------------------
  const floatRand = mulberry32(9090);
  const cloudCenterY = 0.12;
  for (let i = 0; i < floatTarget; i++) {
    const large = i < Math.max(18, Math.round(30 * q));
    const seed = floatRand();
    const theta = floatRand() * TAU;
    const aroundHead = floatRand() < 0.68;
    const cy = aroundHead ? cloudCenterY + (floatRand() - 0.5) * 2.6 : -2.1 + (floatRand() - 0.5) * 3.4;
    const rMin = aroundHead ? 0.95 : 0.55;
    const rMax = aroundHead ? 2.3 : 1.65;
    const r = lerp(rMin, rMax, Math.pow(floatRand(), 0.72));
    const p = [Math.cos(theta) * r, cy, Math.sin(theta) * r * 0.7];

    const colorRoll = floatRand();
    let part = PART.FLOAT_PINK;
    if (large) {
      part = colorRoll < 0.55 ? PART.FLOAT_PINK : colorRoll < 0.8 ? PART.FLOAT_PALE : PART.FLOAT_GREEN;
    } else if (colorRoll < 0.74) part = PART.FLOAT_PINK;
    else if (colorRoll < 0.9) part = PART.FLOAT_GREEN;
    else part = PART.FLOAT_PALE;

    const size = large ? 14 + floatRand() * 8 : 5.0 + floatRand() * 3.8;
    push(p, p, [0, 0, 1], [0, 0, 1], pickGlyph(floatRand), seed, part, size, 0, 1);
  }

  // ---- Earth: the soil the rose is born from ------------------------------
  const earthRand = mulberry32(5150);
  const R = SOIL.radius;
  for (let i = 0; i < earthTarget; i++) {
    const angle = earthRand() * TAU;
    const spread = Math.pow(earthRand(), 0.58);
    const rr = spread * R;
    const edge = spread;
    const cx = Math.cos(angle);
    const cz = Math.sin(angle);
    const height =
      0.13 * Math.pow(1 - edge, 1.55) +
      0.028 * Math.sin(angle * 6 + rr * 5.0) * edge +
      (earthRand() - 0.5) * 0.025;
    const p = [SOIL.x + cx * rr, SOIL.y + height, SOIL.z + cz * rr * SOIL.depth];
    let n = [cx * (0.3 + 0.55 * edge), 0.88, cz * (0.3 + 0.55 * edge) * SOIL.depth];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / nl, n[1] / nl, n[2] / nl];
    const seed = earthRand();
    const size = 5.6 + 3.2 * seed;
    push(p, p, n, n, pickGlyph(earthRand), seed, PART.EARTH, size, 0, 1);
  }

  const count = A.seed.length;
  return {
    count,
    targetCount,
    closed: new Float32Array(A.closed),
    open: new Float32Array(A.open),
    normalClosed: new Float32Array(A.normalClosed),
    normalOpen: new Float32Array(A.normalOpen),
    glyph: new Float32Array(A.glyph),
    seed: new Float32Array(A.seed),
    part: new Float32Array(A.part),
    size: new Float32Array(A.size),
    delay: new Float32Array(A.delay),
    grow: new Float32Array(A.grow),
    stats: {
      petals: petalBudget,
      stem: stemCount,
      leaves: leafCounts.reduce((a, b) => a + b, 0),
      sepals: sepalCounts.reduce((a, b) => a + b, 0),
      floating: floatTarget,
      earth: earthTarget,
    },
  };
}
