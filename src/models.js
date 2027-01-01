// Flower gallery: procedural, deterministic glyph sculptures.
// - rose: the original Nylander-based rose (see roseGeometry.js)
// - lily, sunflower, tulip, peony, daisy, poppy, gerbera: built from shared petal / leaf / stem generators
//
// Part codes are shared with the renderer shader thresholds:
//   < 0.2 petals | < 0.5 center/accent | < 0.85 stem | < 1.8 leaves
//   2..4 floating dust | 5.5 earth
import {
  buildRoseGeometry,
  DESKTOP_GLYPHS,
  STEM,
  stemCenter,
} from './roseGeometry.js';
import { TAU, clamp, lerp, smoothstep, mulberry32, pickGlyph } from './math.js';
import { createGeometryBuilder, normalFrom4, rimEdge } from './geometry.js';

export { DESKTOP_GLYPHS };

const PART = {
  PETAL: 0,
  ACCENT: 0.3,
  STEM: 0.6,
  LEAF: 1.0,
  FLOAT_PETAL: 2,
  FLOAT_LEAF: 3,
  FLOAT_PALE: 4,
  EARTH: 5.5,
};

const SOIL_XZ = stemCenter(STEM.yMin);
const SOIL = { y: STEM.yMin, x: SOIL_XZ[0], z: SOIL_XZ[1], radius: 1.12, depth: 0.82, count: 1300 };

// ---------------------------------------------------------------------------
// Palettes (linear-ish RGB triples, matching the renderer ramp)
// ---------------------------------------------------------------------------
export const PALETTES = {
  rose: {
    petal: [[0.045, 0.001, 0.012], [0.30, 0.004, 0.060], [1.00, 0.018, 0.160], [1.00, 0.28, 0.52]],
    accent: [[0.045, 0.001, 0.012], [0.30, 0.004, 0.060], [1.00, 0.018, 0.160], [1.00, 0.28, 0.52]],
    stem: [[0.003, 0.032, 0.013], [0.012, 0.36, 0.115], [0.14, 0.90, 0.34], [0.46, 0.95, 0.60]],
    leaf: [[0.003, 0.032, 0.013], [0.012, 0.36, 0.115], [0.14, 0.90, 0.34], [0.46, 0.95, 0.60]],
    spark: [1.0, 0.42, 0.64],
  },
  lily: {
    petal: [[0.020, 0.004, 0.060], [0.06, 0.010, 0.30], [0.24, 0.03, 0.92], [0.42, 0.22, 1.00]],
    accent: [[0.060, 0.040, 0.004], [0.40, 0.22, 0.02], [1.00, 0.66, 0.08], [1.00, 0.88, 0.45]],
    stem: [[0.012, 0.010, 0.030], [0.07, 0.05, 0.24], [0.26, 0.17, 0.66], [0.55, 0.42, 0.95]],
    leaf: [[0.002, 0.030, 0.020], [0.012, 0.32, 0.19], [0.09, 0.72, 0.38], [0.42, 0.95, 0.60]],
    spark: [0.72, 0.52, 1.0],
  },
  sunflower: {
    petal: [[0.050, 0.020, 0.002], [0.36, 0.13, 0.010], [0.86, 0.36, 0.015], [1.00, 0.60, 0.10]],
    accent: [[0.030, 0.012, 0.003], [0.30, 0.10, 0.02], [0.80, 0.36, 0.05], [1.00, 0.70, 0.20]],
    stem: [[0.003, 0.028, 0.010], [0.030, 0.30, 0.085], [0.20, 0.68, 0.18], [0.58, 0.95, 0.42]],
    leaf: [[0.003, 0.028, 0.010], [0.030, 0.30, 0.085], [0.20, 0.68, 0.18], [0.58, 0.95, 0.42]],
    spark: [1.0, 0.78, 0.32],
  },
  tulip: {
    petal: [[0.050, 0.003, 0.018], [0.26, 0.008, 0.045], [0.88, 0.03, 0.10], [1.00, 0.16, 0.24]],
    accent: [[0.050, 0.030, 0.005], [0.48, 0.28, 0.03], [1.00, 0.68, 0.12], [1.00, 0.88, 0.45]],
    stem: [[0.003, 0.030, 0.012], [0.020, 0.34, 0.12], [0.16, 0.80, 0.30], [0.50, 0.95, 0.55]],
    leaf: [[0.003, 0.030, 0.012], [0.020, 0.34, 0.12], [0.16, 0.80, 0.30], [0.50, 0.95, 0.55]],
    spark: [1.0, 0.64, 0.70],
  },
  peony: {
    petal: [[0.040, 0.002, 0.014], [0.30, 0.006, 0.070], [0.98, 0.06, 0.22], [1.00, 0.50, 0.64]],
    accent: [[0.060, 0.040, 0.004], [0.42, 0.26, 0.02], [1.00, 0.72, 0.12], [1.00, 0.92, 0.55]],
    stem: [[0.004, 0.030, 0.012], [0.020, 0.34, 0.12], [0.16, 0.82, 0.32], [0.50, 0.95, 0.58]],
    leaf: [[0.003, 0.028, 0.010], [0.016, 0.30, 0.10], [0.13, 0.74, 0.28], [0.46, 0.93, 0.54]],
    spark: [1.0, 0.62, 0.74],
  },
  daisy: {
    petal: [[0.055, 0.055, 0.065], [0.40, 0.40, 0.44], [0.95, 0.94, 0.96], [1.00, 0.99, 0.94]],
    accent: [[0.060, 0.035, 0.004], [0.42, 0.22, 0.008], [0.95, 0.45, 0.015], [1.00, 0.72, 0.22]],
    stem: [[0.003, 0.030, 0.012], [0.020, 0.34, 0.12], [0.18, 0.80, 0.30], [0.52, 0.95, 0.56]],
    leaf: [[0.003, 0.030, 0.012], [0.020, 0.34, 0.12], [0.18, 0.80, 0.30], [0.52, 0.95, 0.56]],
    spark: [1.0, 0.94, 0.72],
  },
  poppy: {
    petal: [[0.060, 0.002, 0.003], [0.42, 0.010, 0.006], [1.00, 0.045, 0.016], [1.00, 0.27, 0.10]],
    accent: [[0.008, 0.006, 0.003], [0.07, 0.045, 0.01], [0.34, 0.22, 0.03], [0.85, 0.6, 0.16]],
    stem: [[0.004, 0.026, 0.012], [0.030, 0.26, 0.11], [0.16, 0.58, 0.22], [0.42, 0.84, 0.42]],
    leaf: [[0.004, 0.026, 0.010], [0.030, 0.26, 0.10], [0.15, 0.58, 0.20], [0.40, 0.84, 0.40]],
    spark: [1.00, 0.50, 0.24],
  },
  gerbera: {
    petal: [[0.070, 0.004, 0.002], [0.50, 0.025, 0.005], [1.00, 0.16, 0.012], [1.00, 0.50, 0.14]],
    accent: [[0.010, 0.005, 0.002], [0.055, 0.028, 0.008], [0.30, 0.15, 0.025], [0.95, 0.62, 0.16]],
    stem: [[0.003, 0.030, 0.010], [0.026, 0.34, 0.10], [0.18, 0.82, 0.30], [0.55, 0.97, 0.55]],
    leaf: [[0.003, 0.028, 0.012], [0.020, 0.32, 0.11], [0.14, 0.74, 0.27], [0.48, 0.93, 0.52]],
    spark: [1.00, 0.56, 0.26],
  },
};

// ---------------------------------------------------------------------------
// Presets for the procedural species
// ---------------------------------------------------------------------------
const LILY = {
  id: 'lily',
  seed: 5200,
  closed: { baseY: -0.02, height: 1.34, radius: 0.25, wrap: 0.62 },
  whorls: [
    // outer whorl: star-like, opening almost flat
    { petals: 3, offset: 0.2, phi0: 1.16, phi1: 1.80, L: 1.16, W: 0.35, uPow: 0.74, wPow: 1.08, taper: 0.12, cup: 0.42, curl: 0.30, r0: 0.03, y0: -0.06, budRadius: 0.25, wrap: 0.72, delay: 0.05, delayU: 0.22, size: 8.9, weight: 0.56 },
    // inner whorl: more upright, rising from the throat
    { petals: 3, offset: 0.2 + Math.PI / 3, phi0: 0.84, phi1: 1.42, L: 0.98, W: 0.31, uPow: 0.76, wPow: 1.05, taper: 0.10, cup: 0.46, curl: 0.26, r0: 0.03, y0: -0.05, budRadius: 0.20, wrap: 0.66, delay: 0.28, delayU: 0.24, size: 8.6, weight: 0.44 },
  ],
  accent: { kind: 'stamens', count: 1500, filaments: 7, length: 0.44, y: 0.02 },
  stem: { count: 4400, base: 0.040, top: 0.026 },
  leaves: [
    { y: -2.62, angle: 0.28, L: 1.34, W: 0.72, beta: 0.30, drop: 0.52, cup: 0.30, bend: 0.06, wave: 0.02, phase: 0.6, betaClosed: 0.90, closedL: 0.62, closedW: 0.78, uPow: 0.86, wPow: 0.58, ser: 0.055, serFreq: 6, count: 1750, delayBase: 0.10, size: 8.6 },
    { y: -1.98, angle: Math.PI - 0.18, L: 1.22, W: 0.64, beta: 0.34, drop: 0.55, cup: 0.30, bend: -0.05, wave: 0.02, phase: 2.3, betaClosed: 0.94, closedL: 0.60, closedW: 0.78, uPow: 0.86, wPow: 0.58, ser: 0.055, serFreq: 6, count: 1550, delayBase: 0.12, size: 8.4 },
  ],
  floatY: 0.24,
};

const SUNFLOWER = {
  id: 'sunflower',
  seed: 6100,
  closed: { baseY: -0.03, height: 1.0, radius: 0.38, wrap: 0.8 },
  whorls: [
    { petals: 17, offset: 0.0, phi0: 1.26, phi1: 1.66, L: 0.88, W: 0.25, uPow: 0.70, wPow: 0.82, taper: 0.16, cup: 0.30, curl: 0.18, r0: 0.30, y0: -0.04, budRadius: 0.38, wrap: 0.28, delay: 0.05, delayU: 0.20, size: 9.2, weight: 0.56 },
    { petals: 13, offset: 0.11, phi0: 1.14, phi1: 1.52, L: 0.74, W: 0.23, uPow: 0.72, wPow: 0.85, taper: 0.14, cup: 0.32, curl: 0.16, r0: 0.28, y0: -0.02, budRadius: 0.33, wrap: 0.30, delay: 0.22, delayU: 0.22, size: 9.0, weight: 0.44 },
  ],
  accent: { kind: 'disc', count: 5200, radius: 0.60, y: 0.03, dome: 0.14 },
  stem: { count: 4300, base: 0.050, top: 0.038 },
  leaves: [
    { y: -2.35, angle: Math.PI - 0.35, L: 1.12, W: 0.52, beta: 0.42, drop: 0.55, cup: 0.42, bend: 0.07, wave: 0.022, phase: 1.1, betaClosed: 1.0, closedL: 0.62, closedW: 0.76, uPow: 0.84, wPow: 0.66, ser: 0.045, serFreq: 5, count: 1550, delayBase: 0.10, size: 8.6 },
    { y: -1.62, angle: 0.25, L: 0.98, W: 0.46, beta: 0.46, drop: 0.6, cup: 0.42, bend: -0.07, wave: 0.022, phase: 3.0, betaClosed: 1.04, closedL: 0.62, closedW: 0.76, uPow: 0.84, wPow: 0.66, ser: 0.045, serFreq: 5, count: 1400, delayBase: 0.13, size: 8.4 },
  ],
  floatY: 0.22,
};

const TULIP = {
  id: 'tulip',
  seed: 7300,
  closed: { baseY: -0.02, height: 1.2, radius: 0.27, wrap: 0.6 },
  whorls: [
    { petals: 3, offset: 0.0, phi0: 0.30, phi1: 1.22, L: 1.16, W: 0.50, uPow: 0.86, wPow: 0.78, taper: 0.05, cup: 0.55, curl: 0.22, r0: 0.035, y0: -0.06, budRadius: 0.27, wrap: 0.66, delay: 0.05, delayU: 0.22, size: 9.0, weight: 0.56 },
    { petals: 3, offset: Math.PI / 3, phi0: 0.20, phi1: 1.0, L: 1.06, W: 0.46, uPow: 0.86, wPow: 0.80, taper: 0.05, cup: 0.6, curl: 0.2, r0: 0.035, y0: -0.05, budRadius: 0.22, wrap: 0.6, delay: 0.26, delayU: 0.24, size: 8.8, weight: 0.44 },
  ],
  accent: { kind: 'glow', count: 520 },
  stem: { count: 4500, base: 0.040, top: 0.030 },
  leaves: [
    { y: -3.02, angle: 0.55, L: 1.62, W: 0.24, beta: 1.08, drop: 0.18, cup: 0.35, bend: 0.16, wave: 0.03, phase: 0.8, betaClosed: 1.32, closedL: 0.86, closedW: 0.8, uPow: 0.92, wPow: 0.85, ser: 0.02, serFreq: 4, count: 1700, delayBase: 0.10, size: 8.5 },
    { y: -3.18, angle: Math.PI - 0.45, L: 1.5, W: 0.22, beta: 1.14, drop: 0.16, cup: 0.35, bend: -0.15, wave: 0.03, phase: 2.6, betaClosed: 1.36, closedL: 0.86, closedW: 0.8, uPow: 0.92, wPow: 0.85, ser: 0.02, serFreq: 4, count: 1550, delayBase: 0.12, size: 8.3 },
  ],
  floatY: 0.2,
};

const PEONY = {
  id: 'peony',
  seed: 8400,
  closed: { baseY: -0.02, height: 1.18, radius: 0.33, wrap: 0.74 },
  whorls: [
    { petals: 5, offset: 0.0, phi0: 0.98, phi1: 1.46, L: 1.02, W: 0.58, uPow: 0.72, wPow: 0.62, taper: 0.05, cup: 0.60, curl: 0.32, ruffle: 0.65, ruffleFreq: 3.0, r0: 0.045, y0: -0.06, budRadius: 0.33, wrap: 0.78, delay: 0.04, delayU: 0.22, size: 9.0, weight: 0.24 },
    { petals: 6, offset: 0.55, phi0: 0.78, phi1: 1.28, L: 1.04, W: 0.56, uPow: 0.74, wPow: 0.64, taper: 0.05, cup: 0.64, curl: 0.30, ruffle: 0.7, ruffleFreq: 3.4, r0: 0.04, y0: 0.0, budRadius: 0.29, wrap: 0.74, delay: 0.14, delayU: 0.22, size: 8.8, weight: 0.22 },
    { petals: 7, offset: 0.2, phi0: 0.55, phi1: 1.12, L: 0.98, W: 0.52, uPow: 0.76, wPow: 0.66, taper: 0.05, cup: 0.66, curl: 0.28, ruffle: 0.75, ruffleFreq: 3.8, r0: 0.035, y0: 0.05, budRadius: 0.25, wrap: 0.7, delay: 0.24, delayU: 0.22, size: 8.6, weight: 0.20 },
    { petals: 6, offset: 0.75, phi0: 0.36, phi1: 0.98, L: 0.88, W: 0.46, uPow: 0.78, wPow: 0.68, taper: 0.04, cup: 0.68, curl: 0.26, ruffle: 0.75, ruffleFreq: 4.2, r0: 0.03, y0: 0.1, budRadius: 0.21, wrap: 0.66, delay: 0.34, delayU: 0.22, size: 8.4, weight: 0.18 },
    { petals: 5, offset: 0.4, phi0: 0.2, phi1: 0.82, L: 0.74, W: 0.40, uPow: 0.8, wPow: 0.7, taper: 0.04, cup: 0.70, curl: 0.24, ruffle: 0.7, ruffleFreq: 4.6, r0: 0.025, y0: 0.15, budRadius: 0.17, wrap: 0.6, delay: 0.44, delayU: 0.22, size: 8.2, weight: 0.16 },
  ],
  accent: { kind: 'stamens', count: 1400, filaments: 9, length: 0.26, y: 0.02 },
  stem: { count: 4600, base: 0.042, top: 0.028 },
  leaves: [
    { y: -2.68, angle: 0.36, L: 0.98, W: 0.54, beta: 0.38, drop: 0.56, cup: 0.34, bend: 0.06, wave: 0.025, phase: 0.7, betaClosed: 0.94, closedL: 0.62, closedW: 0.76, uPow: 0.86, wPow: 0.56, ser: 0.07, serFreq: 7, count: 950, delayBase: 0.10, size: 8.6 },
    { y: -2.16, angle: Math.PI - 0.24, L: 0.88, W: 0.48, beta: 0.42, drop: 0.58, cup: 0.34, bend: -0.05, wave: 0.025, phase: 2.4, betaClosed: 0.98, closedL: 0.6, closedW: 0.76, uPow: 0.86, wPow: 0.56, ser: 0.065, serFreq: 7, count: 820, delayBase: 0.12, size: 8.4 },
    { y: -3.16, angle: 1.18, L: 0.8, W: 0.44, beta: 0.48, drop: 0.52, cup: 0.32, bend: 0.04, wave: 0.024, phase: 4.1, betaClosed: 1.02, closedL: 0.58, closedW: 0.78, uPow: 0.86, wPow: 0.58, ser: 0.06, serFreq: 6, count: 680, delayBase: 0.08, size: 8.2 },
  ],
  floatY: 0.22,
};

const DAISY = {
  id: 'daisy',
  seed: 9100,
  closed: { baseY: -0.02, height: 0.86, radius: 0.23, wrap: 0.82 },
  whorls: [
    { petals: 21, offset: 0.0, phi0: 1.34, phi1: 1.72, L: 0.80, W: 0.125, uPow: 0.60, wPow: 0.92, taper: 0.04, cup: 0.20, curl: 0.06, r0: 0.125, y0: -0.02, budRadius: 0.25, wrap: 0.16, delay: 0.04, delayU: 0.20, size: 8.4, weight: 0.56 },
    { petals: 17, offset: Math.PI / 17, phi0: 1.20, phi1: 1.56, L: 0.64, W: 0.115, uPow: 0.62, wPow: 0.92, taper: 0.04, cup: 0.22, curl: 0.05, r0: 0.105, y0: -0.01, budRadius: 0.21, wrap: 0.16, delay: 0.22, delayU: 0.22, size: 8.2, weight: 0.44 },
  ],
  accent: { kind: 'disc', count: 4400, radius: 0.35, y: 0.03, dome: 0.2 },
  stem: { count: 4200, base: 0.034, top: 0.022 },
  leaves: [
    { y: -2.45, angle: Math.PI - 0.25, L: 0.92, W: 0.40, beta: 0.48, drop: 0.55, cup: 0.4, bend: 0.06, wave: 0.02, phase: 1.0, betaClosed: 1.04, closedL: 0.64, closedW: 0.76, uPow: 0.86, wPow: 0.62, ser: 0.08, serFreq: 8, count: 1500, delayBase: 0.10, size: 8.4 },
    { y: -1.72, angle: 0.25, L: 0.82, W: 0.36, beta: 0.52, drop: 0.58, cup: 0.4, bend: -0.06, wave: 0.02, phase: 3.1, betaClosed: 1.08, closedL: 0.64, closedW: 0.76, uPow: 0.86, wPow: 0.62, ser: 0.08, serFreq: 8, count: 1350, delayBase: 0.13, size: 8.2 },
  ],
  floatY: 0.18,
};

const POPPY = {
  id: 'poppy',
  seed: 10200,
  closed: { baseY: -0.02, height: 1.08, radius: 0.27, wrap: 0.78 },
  whorls: [
    { petals: 2, offset: 0.0, phi0: 1.02, phi1: 1.66, L: 1.14, W: 0.80, uPow: 0.72, wPow: 0.55, taper: 0.02, cup: 0.52, curl: 0.28, ruffle: 0.85, ruffleFreq: 4.0, r0: 0.05, y0: -0.05, budRadius: 0.27, wrap: 0.86, delay: 0.05, delayU: 0.22, size: 9.1, weight: 0.56 },
    { petals: 2, offset: Math.PI / 2, phi0: 0.82, phi1: 1.42, L: 1.00, W: 0.72, uPow: 0.74, wPow: 0.57, taper: 0.02, cup: 0.55, curl: 0.26, ruffle: 0.85, ruffleFreq: 4.4, r0: 0.045, y0: -0.04, budRadius: 0.23, wrap: 0.8, delay: 0.24, delayU: 0.24, size: 8.9, weight: 0.44 },
  ],
  accent: { kind: 'stamens', count: 1300, filaments: 16, length: 0.26, y: 0.02 },
  stem: { count: 4600, base: 0.032, top: 0.020 },
  leaves: [
    { y: -2.72, angle: 0.5, L: 1.22, W: 0.46, beta: 0.62, drop: 0.42, cup: 0.36, bend: 0.12, wave: 0.03, phase: 0.8, betaClosed: 1.1, closedL: 0.7, closedW: 0.78, uPow: 0.88, wPow: 0.68, ser: 0.14, serFreq: 6, count: 1600, delayBase: 0.10, size: 8.4 },
    { y: -3.1, angle: Math.PI - 0.4, L: 1.12, W: 0.42, beta: 0.68, drop: 0.4, cup: 0.36, bend: -0.1, wave: 0.03, phase: 2.8, betaClosed: 1.14, closedL: 0.7, closedW: 0.78, uPow: 0.88, wPow: 0.68, ser: 0.14, serFreq: 6, count: 1450, delayBase: 0.12, size: 8.2 },
  ],
  floatY: 0.2,
};

const GERBERA = {
  id: 'gerbera',
  seed: 11300,
  closed: { baseY: -0.02, height: 1.02, radius: 0.34, wrap: 0.82 },
  whorls: [
    // outer ring: long ray florets opening almost flat with a gentle droop
    { petals: 24, offset: 0.0, phi0: 1.30, phi1: 1.84, L: 1.10, W: 0.172, uPow: 0.58, wPow: 0.76, taper: 0.02, cup: 0.22, curl: 0.08, r0: 0.15, y0: -0.02, budRadius: 0.34, wrap: 0.18, delay: 0.05, delayU: 0.20, size: 8.8, weight: 0.40 },
    // middle ring: slightly shorter, staggered between the outer petals
    { petals: 20, offset: Math.PI / 20, phi0: 1.14, phi1: 1.66, L: 0.97, W: 0.162, uPow: 0.60, wPow: 0.78, taper: 0.02, cup: 0.24, curl: 0.06, r0: 0.13, y0: 0.0, budRadius: 0.30, wrap: 0.16, delay: 0.17, delayU: 0.22, size: 8.5, weight: 0.34 },
    // inner ring: short rising petals that frame the disc
    { petals: 15, offset: 0.4, phi0: 0.96, phi1: 1.44, L: 0.82, W: 0.144, uPow: 0.62, wPow: 0.80, taper: 0.02, cup: 0.26, curl: 0.04, r0: 0.105, y0: 0.025, budRadius: 0.26, wrap: 0.14, delay: 0.29, delayU: 0.22, size: 8.2, weight: 0.26 },
  ],
  accent: { kind: 'disc', count: 4800, radius: 0.36, y: 0.03, dome: 0.16 },
  stem: { count: 4300, base: 0.040, top: 0.028 },
  leaves: [
    { y: -3.12, angle: 0.22, L: 1.32, W: 0.64, beta: 0.32, drop: 0.55, cup: 0.42, bend: 0.06, wave: 0.03, phase: 0.9, betaClosed: 0.96, closedL: 0.64, closedW: 0.78, uPow: 0.72, wPow: 0.62, ser: 0.16, serFreq: 5, count: 1250, delayBase: 0.10, size: 8.6 },
    { y: -2.94, angle: Math.PI - 0.28, L: 1.22, W: 0.58, beta: 0.36, drop: 0.58, cup: 0.42, bend: -0.06, wave: 0.03, phase: 2.6, betaClosed: 1.0, closedL: 0.62, closedW: 0.78, uPow: 0.72, wPow: 0.62, ser: 0.16, serFreq: 5, count: 1100, delayBase: 0.12, size: 8.4 },
    { y: -3.42, angle: 1.25, L: 1.05, W: 0.52, beta: 0.42, drop: 0.52, cup: 0.40, bend: 0.04, wave: 0.028, phase: 4.2, betaClosed: 1.04, closedL: 0.6, closedW: 0.78, uPow: 0.74, wPow: 0.64, ser: 0.15, serFreq: 5, count: 900, delayBase: 0.08, size: 8.2 },
  ],
  floatY: 0.22,
};

// ---------------------------------------------------------------------------
// Surfaces
// ---------------------------------------------------------------------------
function petalWidth(p, u) {
  const w = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, p.uPow ?? 0.78))), p.wPow ?? 0.95);
  return w * (1 - (p.taper ?? 0) * u);
}

function petalOpenPoint(p, theta, u, v) {
  const k = p.phi1 - p.phi0;
  let r, y, phi;
  if (Math.abs(k) < 1e-4) {
    phi = p.phi0;
    r = p.L * u * Math.sin(phi);
    y = p.L * u * Math.cos(phi);
  } else {
    phi = p.phi0 + k * u;
    r = (p.L * (Math.cos(p.phi0) - Math.cos(phi))) / k;
    y = (p.L * (Math.sin(phi) - Math.sin(p.phi0))) / k;
  }
  const w = petalWidth(p, u);
  const lat = p.W * v * w;
  const nr = -Math.cos(phi);
  const ny = Math.sin(phi);
  const cup =
    (p.cup ?? 0.3) * p.W * v * v * w +
    (p.curl ?? 0) * p.L * Math.pow(u, 2.4) * 0.25 * (1 - v * v);
  let ruffleLat = 0;
  let ruffleCup = 0;
  if (p.ruffle) {
    // Ruffled petals (peony, poppy): the outer edge ripples in waves instead
    // of opening as a smooth sheet. Unused presets stay bit-identical.
    const freq = p.ruffleFreq ?? 3.5;
    const edge = Math.pow(Math.max(0, u), 1.3);
    ruffleLat = p.ruffle * p.W * 0.16 * Math.sin(u * 11.0 + theta * 3.0 + v * 2.0) * Math.pow(Math.abs(v), 1.4) * edge;
    ruffleCup = p.ruffle * p.W * 0.16 * Math.sin(v * freq * Math.PI + u * 5.0 + theta * 2.0) * edge * (0.35 + 0.65 * Math.abs(v));
  }
  const rr = r + nr * (cup + ruffleCup);
  const yy = y + ny * (cup + ruffleCup);
  const cx = Math.cos(theta);
  const cz = Math.sin(theta);
  const r0 = p.r0 ?? 0.02;
  return [r0 * cx + cx * rr - cz * (lat + ruffleLat), p.y0 + yy, r0 * cz + cz * rr + cx * (lat + ruffleLat)];
}

function budPoint(cfg, theta, u, v) {
  const shape =
    (Math.pow(Math.max(0, u), 0.55) * Math.pow(Math.max(0, 1 - u), 0.82)) / 0.398;
  const w = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.85))), 0.6);
  const ang = theta + v * cfg.wrap * w;
  const R = cfg.radius * shape;
  const y = cfg.baseY + cfg.height * Math.pow(Math.max(0, u), 0.92);
  return [R * Math.cos(ang), y, R * Math.sin(ang)];
}

function leafPoint(spec, open, u, v) {
  const L = spec.L * (open ? 1 : spec.closedL);
  const W = spec.W * (open ? 1 : spec.closedW ?? 0.85);
  const beta = open ? spec.beta : spec.betaClosed;
  const drop = (spec.drop ?? 0.5) * (open ? 1 : 0.35);
  const shape = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, spec.uPow ?? 0.9))), spec.wPow ?? 0.82);
  const serration =
    1 +
    (spec.ser ?? 0.04) *
      Math.sin(u * TAU * (spec.serFreq ?? 7) + (spec.phase ?? 0)) *
      smoothstep(0.1, 0.5, u) *
      (1 - 0.3 * smoothstep(0.85, 1, u));
  const w = shape * serration;
  const base = stemCenter(spec.y);
  const ca = Math.cos(spec.angle);
  const sa = Math.sin(spec.angle);
  const along = 0.02 + L * Math.cos(beta) * u;
  const across = W * w * v;
  const bend = (spec.bend ?? 0) * Math.sin(Math.PI * u) * L;
  const x = base[0] + ca * along - sa * (across + bend);
  const z = base[1] + sa * along + ca * (across + bend);
  let y = spec.y + L * Math.sin(beta) * u - drop * L * Math.pow(u, 2.2);
  y += (spec.cup ?? 0.35) * v * v * w * W;
  y +=
    (spec.wave ?? 0.02) *
    Math.sin(u * 9 + (spec.phase ?? 0) + v * 2) *
    Math.pow(Math.abs(v), 1.5) *
    u *
    w *
    (open ? 1 : 0.3);
  return [x, y, z];
}

const NORMAL_EPS = 0.008;

function petalOpenNormal(p, theta, u, v) {
  const e = NORMAL_EPS;
  return normalFrom4(
    petalOpenPoint(p, theta, Math.min(1, u + e), v),
    petalOpenPoint(p, theta, Math.max(0, u - e), v),
    petalOpenPoint(p, theta, u, Math.min(1, v + e)),
    petalOpenPoint(p, theta, u, Math.max(-1, v - e)),
    [Math.cos(theta) * 0.3, 0.85, Math.sin(theta) * 0.3],
  );
}

function budNormal(cfg, theta, u, v) {
  const e = NORMAL_EPS;
  return normalFrom4(
    budPoint(cfg, theta, Math.min(1, u + e), v),
    budPoint(cfg, theta, Math.max(0, u - e), v),
    budPoint(cfg, theta, u, Math.min(1, v + e)),
    budPoint(cfg, theta, u, Math.max(-1, v - e)),
    [Math.cos(theta), 0.3, Math.sin(theta)],
  );
}

function leafNormal(spec, open, u, v) {
  const e = NORMAL_EPS;
  let n = normalFrom4(
    leafPoint(spec, open, Math.min(1, u + e), v),
    leafPoint(spec, open, Math.max(0, u - e), v),
    leafPoint(spec, open, u, Math.min(1, v + e)),
    leafPoint(spec, open, u, Math.max(-1, v - e)),
    [0, 1, 0],
  );
  if (n[1] < 0.02) {
    n = [-n[0], Math.abs(n[1]) + 0.25, -n[2]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / l, n[1] / l, n[2] / l];
  }
  return n;
}

// ---------------------------------------------------------------------------
// Generic preset builder
// ---------------------------------------------------------------------------
function buildPreset(preset, { targetCount = DESKTOP_GLYPHS, glyphPool = [0] } = {}) {
  const q = targetCount / DESKTOP_GLYPHS;
  const pool = glyphPool.length ? glyphPool : [0];

  const growTop = preset.closed.baseY + preset.closed.height;
  const growFor = (pt, seed) =>
    clamp((pt[1] - SOIL.y) / (growTop - SOIL.y) + 0.05 * (seed - 0.5), 0, 1);

  const builder = createGeometryBuilder(targetCount);
  const { push } = builder;
  const nextGlyph = (rand) => pickGlyph(pool, rand);

  const earthTarget = Math.max(140, Math.round(SOIL.count * q));
  const floatTarget = Math.max(110, Math.round(1000 * q));
  const stemCount = Math.round(preset.stem.count * q);
  const leafCounts = preset.leaves.map((l) => Math.round(l.count * q));
  const accentCount = Math.max(60, Math.round(preset.accent.count * q));
  const used =
    earthTarget + floatTarget + stemCount + accentCount +
    leafCounts.reduce((a, b) => a + b, 0);
  const petalBudget = Math.max(800, targetCount - used);

  // ---- Petals (whorls) ----------------------------------------------------
  const totalW = preset.whorls.reduce((a, w) => a + (w.weight ?? 1), 0);
  let assigned = 0;
  const whorlCounts = preset.whorls.map((w, i) => {
    const last = i === preset.whorls.length - 1;
    const c = last
      ? petalBudget - assigned
      : Math.round(petalBudget * ((w.weight ?? 1) / totalW));
    assigned += c;
    return Math.max(0, c);
  });

  preset.whorls.forEach((whorl, wi) => {
    const count = whorlCounts[wi];
    const r = mulberry32(preset.seed + 100 + wi * 37);
    const closedCfg = {
      baseY: preset.closed.baseY,
      height: preset.closed.height,
      radius: whorl.budRadius ?? preset.closed.radius,
      wrap: whorl.wrap ?? preset.closed.wrap,
    };
    let n = 0;
    let guard = 0;
    const addPetal = (u, v, theta, soft) => {
      const po = petalOpenPoint(whorl, theta, u, v);
      const pc = budPoint(closedCfg, theta, u, v);
      const no = petalOpenNormal(whorl, theta, u, v);
      const nc = budNormal(closedCfg, theta, u, v);
      const seed = r();
      const delay = clamp((whorl.delay ?? 0.06) + (whorl.delayU ?? 0.26) * u + (soft ? 0.06 * (r() - 0.5) : 0), 0, 1);
      const size = (whorl.size ?? 8.8) + 2.2 * seed + 0.35 * Math.sin(u * 9 + theta * 2);
      push(pc, po, nc, no, nextGlyph(r), seed, whorl.part ?? PART.PETAL, size, delay, growFor(pc, seed), rimEdge(u, v));
      n++;
    };
    while (n < count && guard < count * 70) {
      guard++;
      const u = r();
      const v = r() * 2 - 1;
      const w = petalWidth(whorl, u);
      if (r() > Math.pow(Math.max(0.0001, w), 0.8)) continue;
      const theta = whorl.offset + Math.floor(r() * whorl.petals) * TAU / whorl.petals + (r() - 0.5) * 0.02;
      addPetal(u, v, theta, true);
    }
    while (n < count) {
      const u = 0.15 + r() * 0.7;
      const theta = whorl.offset + Math.floor(r() * whorl.petals) * TAU / whorl.petals;
      addPetal(u, r() * 2 - 1, theta, false);
    }
  });

  // ---- Accent (center: stamens / disc / throat glow) ----------------------
  if (accentCount > 0) {
    const acc = preset.accent;
    const r = mulberry32(preset.seed + 300);
    const c = preset.closed;
    if (acc.kind === 'disc') {
      for (let i = 0; i < accentCount; i++) {
        const fr = Math.sqrt((i + 0.5) / accentCount);
        const ang = i * 2.399963229728653;
        const j1 = r() - 0.5;
        const j2 = r() - 0.5;
        const rr = acc.radius * (fr + 0.035 * j1);
        const open = [Math.cos(ang) * rr, acc.y + acc.dome * (1 - fr * fr) + j2 * 0.03, Math.sin(ang) * rr];
        const cr = c.radius * 0.34 * fr;
        const closed = [Math.cos(ang) * cr, c.baseY + c.height * (0.55 + 0.35 * fr) + j2 * 0.02, Math.sin(ang) * cr];
        const nl = Math.hypot(Math.cos(ang) * fr * 0.5, 1, Math.sin(ang) * fr * 0.5);
        const n = [(Math.cos(ang) * fr * 0.5) / nl, 1 / nl, (Math.sin(ang) * fr * 0.5) / nl];
        const seed = r();
        const delay = clamp(0.04 + 0.10 * fr + 0.05 * j1, 0, 1);
        push(closed, open, n, n, nextGlyph(r), seed, PART.ACCENT, 8.4 + 1.8 * seed, delay, growFor(closed, seed), smoothstep(0.72, 1.0, fr));
      }
    } else if (acc.kind === 'stamens') {
      const K = acc.filaments ?? 6;
      for (let i = 0; i < accentCount; i++) {
        const k = i % K;
        const a = (k * TAU) / K + 0.35;
        const elev = 0.9 + 0.3 * ((k * 0.37) % 1);
        const len = acc.length * (0.8 + 0.3 * r());
        const tip = r() < 0.32;
        const dist = tip ? len : len * Math.pow(r(), 1.3);
        const ox = tip ? (r() - 0.5) * 0.08 : 0;
        const oy = tip ? (r() - 0.5) * 0.08 : 0;
        const oz = tip ? (r() - 0.5) * 0.08 : 0;
        const dx = Math.sin(elev) * Math.cos(a);
        const dy = Math.cos(elev);
        const dz = Math.sin(elev) * Math.sin(a);
        const open = [Math.cos(a) * 0.03 + dx * dist + ox, acc.y + dy * dist + oy, Math.sin(a) * 0.03 + dz * dist + oz];
        const ca2 = r() * TAU;
        const crr = 0.05 * (0.3 + r() * 0.5);
        const closed = [Math.cos(ca2) * crr, c.baseY + c.height * (0.55 + 0.3 * r()), Math.sin(ca2) * crr];
        const nl = Math.hypot(dx, 0.6, dz) || 1;
        const n = [dx / nl, 0.6 / nl, dz / nl];
        const seed = r();
        const delay = clamp(0.02 + 0.16 * r(), 0, 1);
        push(closed, open, n, n, nextGlyph(r), seed, PART.ACCENT, 8.2 + 2.0 * seed, delay, growFor(closed, seed), tip ? 1.0 : 0.1);
      }
    } else {
      // 'glow': warm throat of a cup flower
      for (let i = 0; i < accentCount; i++) {
        const ang = r() * TAU;
        const rr = Math.sqrt(r()) * 0.17;
        const open = [Math.cos(ang) * rr, 0.02 + 0.34 * Math.pow(r(), 1.4) * (1 - rr * 1.6), Math.sin(ang) * rr];
        const closed = [Math.cos(ang) * rr * 0.45, c.baseY + c.height * (0.10 + 0.24 * r()), Math.sin(ang) * rr * 0.45];
        const nl = Math.hypot(Math.cos(ang) * rr * 2, 1, Math.sin(ang) * rr * 2) || 1;
        const n = [(Math.cos(ang) * rr * 2) / nl, 1 / nl, (Math.sin(ang) * rr * 2) / nl];
        const seed = r();
        const delay = clamp(0.02 + 0.12 * r(), 0, 1);
        push(closed, open, n, n, nextGlyph(r), seed, PART.ACCENT, 8.2 + 1.9 * seed, delay, growFor(closed, seed), 0.15);
      }
    }
  }

  // ---- Stem ---------------------------------------------------------------
  const stemRand = mulberry32(preset.seed + 11);
  for (let i = 0; i < stemCount; i++) {
    const y = lerp(STEM.yMin, STEM.yMax, (i + stemRand()) / stemCount);
    const ang = stemRand() * TAU;
    const [sx, sz] = stemCenter(y);
    const t = (y - STEM.yMin) / (STEM.yMax - STEM.yMin);
    let rad = preset.stem.base + preset.stem.top * Math.pow(t, 0.55);
    rad *= 1 + 0.16 * Math.exp(-Math.pow((y + 0.22) / 0.3, 2));
    rad *= 1 + 0.04 * Math.sin(ang * 3 + y * 5 + 0.4);
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const p = [sx + ca * rad, y, sz + sa * rad * 0.86];
    let n = [ca, 0.06 * Math.sin(y * 3 + ang), sa * 1.05];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / nl, n[1] / nl, n[2] / nl];
    const seed = stemRand();
    push(p, p, n, n, nextGlyph(stemRand), seed, PART.STEM, 8.0 + 1.8 * seed, 0, growFor(p, seed));
  }

  // ---- Leaves -------------------------------------------------------------
  preset.leaves.forEach((spec, li) => {
    const count = leafCounts[li];
    const r = mulberry32(preset.seed + 1100 + li * 131);
    const addLeaf = (u, v, delayJitter) => {
      const po = leafPoint(spec, true, u, v);
      const pc = leafPoint(spec, false, u, v);
      const no = leafNormal(spec, true, u, v);
      const nc = leafNormal(spec, false, u, v);
      const seed = r();
      const delay = clamp((spec.delayBase ?? 0.10) + 0.16 * u + delayJitter, 0, 1);
      push(pc, po, nc, no, nextGlyph(r), seed, PART.LEAF, (spec.size ?? 8.6) + 2.1 * seed, delay, growFor(pc, seed), rimEdge(u, v));
    };
    let n = 0;
    let tries = 0;
    while (n < count && tries < count * 100) {
      tries++;
      const u = r();
      const v = r() * 2 - 1;
      const shape = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, spec.uPow ?? 0.9))), spec.wPow ?? 0.82);
      if (r() > Math.pow(Math.max(0.0001, shape), 0.85)) continue;
      addLeaf(u, v, 0.07 * r());
      n++;
    }
    while (n < count) {
      addLeaf(0.2 + r() * 0.6, r() * 2 - 1, 0.05 * r());
      n++;
    }
  });

  // ---- Floating glyph dust ------------------------------------------------
  const floatRand = mulberry32(preset.seed + 9090);
  const cloudY = preset.floatY ?? 0.12;
  const largeCount = Math.max(16, Math.round(26 * q));
  for (let i = 0; i < floatTarget; i++) {
    const large = i < largeCount;
    const seed = floatRand();
    const theta = floatRand() * TAU;
    const aroundHead = floatRand() < 0.68;
    const cy = aroundHead ? cloudY + (floatRand() - 0.5) * 2.6 : -2.1 + (floatRand() - 0.5) * 3.4;
    const rMin = aroundHead ? 1.0 : 0.55;
    const rMax = aroundHead ? 2.35 : 1.65;
    const rr = lerp(rMin, rMax, Math.pow(floatRand(), 0.72));
    const p = [Math.cos(theta) * rr, cy, Math.sin(theta) * rr * 0.7];
    const roll = floatRand();
    let part = roll < 0.62 ? PART.FLOAT_PETAL : roll < 0.88 ? PART.FLOAT_LEAF : PART.FLOAT_PALE;
    const size = large ? 14 + floatRand() * 8 : 5.0 + floatRand() * 3.8;
    push(p, p, [0, 0, 1], [0, 0, 1], nextGlyph(floatRand), seed, part, size, 0, 1);
  }

  // ---- Earth --------------------------------------------------------------
  const earthRand = mulberry32(preset.seed + 5150);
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
    push(p, p, n, n, nextGlyph(earthRand), seed, PART.EARTH, size, 0, 1);
  }

  return builder.finish({
    petals: petalBudget,
    accent: accentCount,
    stem: stemCount,
    leaves: leafCounts.reduce((a, b) => a + b, 0),
    floating: floatTarget,
    earth: earthTarget,
  });
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------
const ICONS = {
  rose: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12c0-1.8 1.5-3.2 3.3-3.2s3.2 1.5 3.2 3.2-1.4 4.6-4.6 4.6-6.3-1.8-6.3-5.6S10.8 4 15.2 4s7.3 3 7.3 8-3.3 8.8-9.3 8.8S4 18.2 4 12 7.4 3.6 13 3.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  lily: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.1 6 6.1-2.9-2.9 6 4.2 2.3-6.4 1 2 5.9-5.2-3.9-5.2 3.9 2-5.9L2.5 14.2 6.7 12 3.8 6z" fill="currentColor"/></svg>',
  sunflower: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5" fill="currentColor"/><path d="M12 2.8v3.2M12 18v3.2M2.8 12H6M18 12h3.2M5.5 5.5l2.3 2.3M16.2 16.2l2.3 2.3M18.5 5.5l-2.3 2.3M7.8 16.2l-2.3 2.3" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" fill="none"/></svg>',
  tulip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.2 5c1.3 1.2 2.3 1.5 2.9 1.1.6-.9 1.6-1.7 2.9-1.7s2.3.8 2.9 1.7c.6.4 1.6.1 2.9-1.1.4 3.4.2 6.4-1 8.5-1 1.8-2.7 2.8-4.8 2.8s-3.8-1-4.8-2.8c-1.2-2.1-1.4-5.1-1-8.5z" fill="currentColor"/><path d="M12 17.4V21M12 19.8c-1.2-1.3-2.2-1.9-3.4-2.1M12 19.8c1.2-1.3 2.2-1.9 3.4-2.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  peony: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.2c1.7 0 3.1 1.1 3.7 2.4 1.4-.5 3 .2 3.7 1.6.8 1.5.3 3.2-.8 4.2 1 .9 1.3 2.5.5 3.7-.9 1.3-2.6 1.5-3.9 1-1 1.2-2.9 1.4-4.2.4-1.3.8-3 .4-3.8-1-.7-1.2-.5-2.7.5-3.6-1.1-1-1.5-2.7-.7-4.2.8-1.4 2.3-2.1 3.7-1.6.6-1.3 1.9-2.4 3.3-2.9z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9.5 10.9c.8 1.3 1.6 1.9 2.5 1.9s1.7-.6 2.5-1.9M12 12.8v2.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  daisy: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M12 2.6v4.2M12 17.2v4.2M2.6 12h4.2M17.2 12h4.2M5.4 5.4l3 3M15.6 15.6l3 3M18.6 5.4l-3 3M8.4 15.6l-3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  poppy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 11.2c-1.5-3.6-5.6-5.6-8-3.4-2 1.9-.7 6 3 7.6-2.2 2.4-1.3 5.6 1.8 6 2.2.3 2.9-1.6 3.2-3.3.3 1.7 1 3.6 3.2 3.3 3.1-.4 4-3.6 1.8-6 3.7-1.6 5-5.7 3-7.6-2.4-2.2-6.5-.2-8 3.4z" fill="currentColor"/><circle cx="12" cy="11.4" r="1.7" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  gerbera: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2.4" fill="currentColor"/><path d="M12 2.8v4.4M12 16.8v4.4M2.8 12h4.4M16.8 12h4.4M5.5 5.5l3.1 3.1M15.4 15.4l3.1 3.1M18.5 5.5l-3.1 3.1M8.6 15.4l-3.1 3.1M8.2 3.6l1.5 4.3M15.8 20.4l-1.5-4.3M20.4 8.2l-4.3 1.5M3.6 15.8l4.3-1.5M20.4 15.8l-4.3-1.5M3.6 8.2l4.3 1.5M15.8 3.6l-1.5 4.3M8.2 20.4l1.5-4.3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
};

export const FLOWERS = [
  {
    id: 'rose',
    name: 'Rosa',
    kicker: 'rosa',
    icon: ICONS.rose,
    palette: PALETTES.rose,
    view: { targetY: -1.69, zoom: 1 },
    render: { brightness: 1, bloomStrength: 0.36, exposure: 1.25 },
    theme: { pink: '#ff4f93', hot: '#ff2b7a', pale: '#ffc2d9', a1: '#ff5c9e', a2: '#e01a6b', a3: '#b30f53', glow: 'rgba(255,43,122,.42)', glowSoft: 'rgba(255,43,122,.18)', onAccent: '#ffffff' },
  },
  {
    id: 'lily',
    name: 'Lirio',
    kicker: 'lirio violeta',
    icon: ICONS.lily,
    palette: PALETTES.lily,
    view: { targetY: -1.55, zoom: 0.95 },
    render: { brightness: 0.62, bloomStrength: 0.22, exposure: 1.2 },
    theme: { pink: '#9a6bff', hot: '#7a3cff', pale: '#dccbff', a1: '#a37bff', a2: '#6a2ee8', a3: '#4a1fb8', glow: 'rgba(122,60,255,.48)', glowSoft: 'rgba(122,60,255,.2)', onAccent: '#ffffff' },
  },
  {
    id: 'sunflower',
    name: 'Girasol',
    kicker: 'girasol',
    icon: ICONS.sunflower,
    palette: PALETTES.sunflower,
    view: { targetY: -1.58, zoom: 0.95 },
    render: { brightness: 0.72, bloomStrength: 0.24, exposure: 1.2 },
    theme: { pink: '#ffb52e', hot: '#ff9d00', pale: '#ffe2a6', a1: '#ffc44d', a2: '#f08a00', a3: '#c06a00', glow: 'rgba(255,157,0,.42)', glowSoft: 'rgba(255,157,0,.18)', onAccent: '#1d0f00' },
  },
  {
    id: 'tulip',
    name: 'Tulipán',
    kicker: 'tulipán',
    icon: ICONS.tulip,
    palette: PALETTES.tulip,
    view: { targetY: -1.38, zoom: 1.0 },
    render: { brightness: 0.64, bloomStrength: 0.24, exposure: 1.2 },
    theme: { pink: '#ff5c7a', hot: '#ff2e55', pale: '#ffc4cc', a1: '#ff6e8a', a2: '#e62a55', a3: '#b3173d', glow: 'rgba(255,46,85,.45)', glowSoft: 'rgba(255,46,85,.18)', onAccent: '#ffffff' },
  },
  {
    id: 'peony',
    name: 'Peonía',
    kicker: 'peonía',
    icon: ICONS.peony,
    palette: PALETTES.peony,
    view: { targetY: -1.62, zoom: 0.9 },
    render: { brightness: 0.46, bloomStrength: 0.24, exposure: 1.2 },
    theme: { pink: '#ff6f9f', hot: '#ff3d7a', pale: '#ffd0dd', a1: '#ff7aa5', a2: '#e83a70', a3: '#b52355', glow: 'rgba(255,61,122,.44)', glowSoft: 'rgba(255,61,122,.18)', onAccent: '#ffffff' },
  },
  {
    id: 'daisy',
    name: 'Margarita',
    kicker: 'margarita',
    icon: ICONS.daisy,
    palette: PALETTES.daisy,
    view: { targetY: -1.7, zoom: 0.95 },
    render: { brightness: 0.48, bloomStrength: 0.22, exposure: 1.2 },
    theme: { pink: '#ffd166', hot: '#ffbe3d', pale: '#fff0c2', a1: '#ffd978', a2: '#f0a71e', a3: '#c07c00', glow: 'rgba(255,190,61,.4)', glowSoft: 'rgba(255,190,61,.16)', onAccent: '#1d1500' },
  },
  {
    id: 'poppy',
    name: 'Amapola',
    kicker: 'amapola',
    icon: ICONS.poppy,
    palette: PALETTES.poppy,
    view: { targetY: -1.58, zoom: 0.93 },
    render: { brightness: 0.56, bloomStrength: 0.24, exposure: 1.2 },
    theme: { pink: '#ff5a3c', hot: '#ff3b1f', pale: '#ffc9b8', a1: '#ff6d4d', a2: '#e33617', a3: '#b0220b', glow: 'rgba(255,59,31,.45)', glowSoft: 'rgba(255,59,31,.18)', onAccent: '#ffffff' },
  },
  {
    id: 'gerbera',
    name: 'Gerbera',
    kicker: 'gerbera',
    icon: ICONS.gerbera,
    palette: PALETTES.gerbera,
    view: { targetY: -1.58, zoom: 0.9 },
    render: { brightness: 0.54, bloomStrength: 0.24, exposure: 1.2 },
    theme: { pink: '#ff8a3d', hot: '#ff6a1f', pale: '#ffe0c2', a1: '#ff9a4d', a2: '#f2611a', a3: '#c2430d', glow: 'rgba(255,106,31,.44)', glowSoft: 'rgba(255,106,31,.18)', onAccent: '#1d0c00' },
  },
];

export const DEFAULT_FLOWER_ID = FLOWERS[0].id;

export function buildFlowerGeometry(id, options = {}) {
  const opts = { targetCount: DESKTOP_GLYPHS, glyphPool: [0], ...options };
  switch (id) {
    case 'lily':
      return buildPreset(LILY, opts);
    case 'sunflower':
      return buildPreset(SUNFLOWER, opts);
    case 'tulip':
      return buildPreset(TULIP, opts);
    case 'peony':
      return buildPreset(PEONY, opts);
    case 'daisy':
      return buildPreset(DAISY, opts);
    case 'poppy':
      return buildPreset(POPPY, opts);
    case 'gerbera':
      return buildPreset(GERBERA, opts);
    case 'rose':
    default:
      return buildRoseGeometry({
        targetCount: opts.targetCount,
        glyphPool: opts.glyphPool,
        rose: opts.rose || {},
      });
  }
}
