// Builds a flower geometry off the main thread and transfers its buffers back.
import { buildFlowerGeometry } from './models.js';
import { GEOMETRY_KEYS } from './geometry.js';

self.onmessage = (event) => {
  const { id, options } = event.data;
  try {
    const geometry = buildFlowerGeometry(id, options);
    const transfer = GEOMETRY_KEYS.map((key) => geometry[key].buffer);
    self.postMessage({ id, geometry }, transfer);
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
