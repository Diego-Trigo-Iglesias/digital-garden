// Shared geometry plumbing for every flower model.
import { clamp, smoothstep } from './math.js';

export const GEOMETRY_KEYS = [
  'closed', 'open', 'normalClosed', 'normalOpen', 'glyph', 'seed', 'part', 'size', 'delay', 'grow', 'edge',
];

const ATTRIBUTES = [
  ['closed', 3],
  ['open', 3],
  ['normalClosed', 3],
  ['normalOpen', 3],
  ['glyph', 1],
  ['seed', 1],
  ['part', 1],
  ['size', 1],
  ['delay', 1],
  ['grow', 1],
  ['edge', 1],
];

// Collects glyph attributes straight into the Float32Arrays the renderer
// uploads, so no intermediate JS arrays or final conversion are needed.
export function createGeometryBuilder(targetCount) {
  let capacity = Math.max(16, Math.floor(targetCount) || 0);
  const data = {};
  for (const [key, width] of ATTRIBUTES) data[key] = new Float32Array(capacity * width);
  let count = 0;

  function grow() {
    capacity = Math.ceil(capacity * 1.5);
    for (const [key, width] of ATTRIBUTES) {
      const next = new Float32Array(capacity * width);
      next.set(data[key]);
      data[key] = next;
    }
  }

  function push(closed, open, normalClosed, normalOpen, glyph, seed, part, size, delay, growValue = 1, edge = 0) {
    if (count >= capacity) grow();
    const i = count;
    const i3 = i * 3;
    data.closed[i3] = closed[0];
    data.closed[i3 + 1] = closed[1];
    data.closed[i3 + 2] = closed[2];
    data.open[i3] = open[0];
    data.open[i3 + 1] = open[1];
    data.open[i3 + 2] = open[2];
    data.normalClosed[i3] = normalClosed[0];
    data.normalClosed[i3 + 1] = normalClosed[1];
    data.normalClosed[i3 + 2] = normalClosed[2];
    data.normalOpen[i3] = normalOpen[0];
    data.normalOpen[i3 + 1] = normalOpen[1];
    data.normalOpen[i3 + 2] = normalOpen[2];
    data.glyph[i] = glyph;
    data.seed[i] = seed;
    data.part[i] = part;
    data.size[i] = size;
    data.delay[i] = delay;
    data.grow[i] = growValue;
    data.edge[i] = edge;
    count++;
  }

  function finish(stats) {
    const out = { count, targetCount, stats };
    for (const [key, width] of ATTRIBUTES) out[key] = data[key].subarray(0, count * width);
    return out;
  }

  return { push, finish };
}

// 0 at the heart of a petal/leaf, 1 along its outer rim and tip.
export function rimEdge(u, v) {
  const side = Math.pow(clamp(Math.abs(v)), 2.2);
  return Math.max(side, smoothstep(0.78, 1.0, u));
}

// Unit normal from the four finite-difference neighbours of a surface point,
// flipped towards the reference orientation.
export function normalFrom4(a1, a0, b1, b0, orient) {
  const ux = a1[0] - a0[0];
  const uy = a1[1] - a0[1];
  const uz = a1[2] - a0[2];
  const vx = b1[0] - b0[0];
  const vy = b1[1] - b0[1];
  const vz = b1[2] - b0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-9) return [0, 1, 0];
  nx /= len;
  ny /= len;
  nz /= len;
  if (nx * orient[0] + ny * orient[1] + nz * orient[2] < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  return [nx, ny, nz];
}
