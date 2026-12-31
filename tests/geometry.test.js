// Baseline hashes prove every refactor kept glyph positions bit-identical.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOWERS, buildFlowerGeometry } from '../src/models.js';
import { GEOMETRY_KEYS, createGeometryBuilder } from '../src/geometry.js';

const POOL = Array.from({ length: 64 }, (_, i) => i);
const WIDTHS = { closed: 3, open: 3, normalClosed: 3, normalOpen: 3 };

const BASELINE = {
  59338: {
    rose: '5ef0fdf7c9ff7c2fab1c14e21cf9683a600c128751fb84c27b25842505ea692e8844098268369ee0',
    lily: '398d99d8b1345635def0117cfa5690a6b98fc4aa24b7953ae42ae96d0ea045d93eae4550ec2607c3',
    sunflower: 'adb4962f14f5cb3bf73f8d823dc628f3c2b0a5d2b2dea5b6b3da689d1de4595ec0ae23deee02c03f',
    tulip: '427cd6060b9fa96b7f06424ab0a06d9518ce2856dde34c8f7e1c637d2a80b69accec35fbf0740059',
  },
  33229: {
    rose: '2d0204fdad3fff1ee474a2a9df5242e1fa69a3466de0e81043ef4fc50890f70aa254760b262dfa56',
    lily: '58444fb153967085a61ff50c8ed98c03f5ad4a796ba1f3365748d545af21d0aa2ab0d8640ca277c6',
    sunflower: 'e15f5ccf9242ef1fdd527fb6ba420f8ce59ad4177a35588cfcf85ba5add970d4e47e3767981d5300',
    tulip: 'd3d496c936ef0c5ebbbd29bd956564b0dfa1c7458706eb4562adaa2fbcaad60959cce9019504b7a6',
  },
};

// FNV-1a over the raw bytes of one attribute array.
function fnv(view) {
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function hashGeometry(geometry) {
  return GEOMETRY_KEYS.map((key) => fnv(geometry[key])).join('');
}

for (const [target, expected] of Object.entries(BASELINE)) {
  const targetCount = Number(target);
  for (const flower of FLOWERS) {
    test(`${flower.id}@${targetCount}: misma geometría que la línea base`, () => {
      const g = buildFlowerGeometry(flower.id, { targetCount, glyphPool: POOL });
      assert.equal(g.count, targetCount);
      assert.equal(hashGeometry(g), expected[flower.id]);
      for (const key of GEOMETRY_KEYS) {
        const arr = g[key];
        assert.equal(arr.length, g.count * (WIDTHS[key] ?? 1), key);
        assert.ok(arr.buffer instanceof ArrayBuffer, key + ' debe ser transferible');
      }
      assert.ok(g.stats && typeof g.stats === 'object');
    });
  }
}

test('todos los atributos son finitos y los glifos pertenecen al pool', () => {
  const g = buildFlowerGeometry('tulip', { targetCount: 4096, glyphPool: POOL });
  for (const key of ['closed', 'open', 'normalClosed', 'normalOpen']) {
    assert.ok(g[key].every(Number.isFinite), key);
  }
  assert.ok(g.glyph.every((v) => v >= 0 && v < POOL.length));
  assert.ok(g.part.every((v) => v >= 0));
});

test('el builder crece cuando se supera su capacidad', () => {
  const b = createGeometryBuilder(16);
  for (let i = 0; i < 200; i++) {
    b.push([i, 0, 0], [i, 0, 0], [0, 1, 0], [0, 1, 0], 0, 0.5, 0, 1, 0, 1);
  }
  const g = b.finish({ test: true });
  assert.equal(g.count, 200);
  assert.equal(g.closed.length, 600);
  assert.equal(g.open[3 * 199], 199);
  assert.equal(g.glyph[199], 0);
  assert.deepEqual(g.stats, { test: true });
});
