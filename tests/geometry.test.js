// Baseline hashes prove every refactor kept glyph positions bit-identical.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOWERS, buildFlowerGeometry } from '../src/models.js';
import { GEOMETRY_KEYS, createGeometryBuilder } from '../src/geometry.js';

const POOL = Array.from({ length: 64 }, (_, i) => i);
const WIDTHS = { closed: 3, open: 3, normalClosed: 3, normalOpen: 3 };

const BASELINE = {
  59338: {
    rose: '5ef0fdf7c9ff7c2fab1c14e21cf9683a600c128751fb84c27b25842505ea692e8844098268369ee07944c7c2',
    lily: '398d99d8b1345635def0117cfa5690a6b98fc4aa24b7953ae42ae96d0ea045d93eae4550ec2607c329b9f99f',
    sunflower: 'adb4962f14f5cb3bf73f8d823dc628f3c2b0a5d2b2dea5b6b3da689d1de4595ec0ae23deee02c03f2ee3afb1',
    tulip: '427cd6060b9fa96b7f06424ab0a06d9518ce2856dde34c8f7e1c637d2a80b69accec35fbf07400598f8fa265',
    peony: '2ada042ce749439398c02e135c51556e1c80968d7ec8182aa2771b7595987e80ad73057911b5f3fd90a2a012',
    daisy: 'e5ca6901c8860d528b676cf683e77bd51942f170f4e0177410e3e865420b8f48bc8aa56884cb8a7fbb8018a0',
    poppy: '7c2c2feb174de0e68fa5c938fc1de8a6fc371f83bdef3eb69a1f237d45783d2954325b1fdfd591465b584303',
    gerbera: '7f49c6c7b313f63a79aa46369bb8d9a6acaed14cce95b68a4c6eef1d2699a17ba292ac2ddd09f08d48378d00',
  },
  33229: {
    rose: '2d0204fdad3fff1ee474a2a9df5242e1fa69a3466de0e81043ef4fc50890f70aa254760b262dfa5681836c7d',
    lily: '58444fb153967085a61ff50c8ed98c03f5ad4a796ba1f3365748d545af21d0aa2ab0d8640ca277c6d4a4fd96',
    sunflower: 'e15f5ccf9242ef1fdd527fb6ba420f8ce59ad4177a35588cfcf85ba5add970d4e47e3767981d53008ca1f8ef',
    tulip: 'd3d496c936ef0c5ebbbd29bd956564b0dfa1c7458706eb4562adaa2fbcaad60959cce9019504b7a6d37e3829',
    peony: 'c345cbf52b93d89e3ba96248161402997e1edb4c4163a81b5c8aab35409632e751b6232d4d69d5efdb3f6b71',
    daisy: 'b3e4496ceae768339db7ff353433819533793e83d01ed8b062edd21594c1692eb22797426d791b0283ff25fb',
    poppy: 'a20f1e351e023cc969ac943f957cabaccab7bbabd84e7f812f6b2565e1b591e6b99af87145c6de01447ac0ff',
    gerbera: '040222869c0e94fbf5ac02921bfc6edb9083ec87381c4f1e4a5c3fe50ebb548997cba44541072585e7116bb5',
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
