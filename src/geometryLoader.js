// Loads flower geometries one at a time in a module worker, so building never
// blocks the main thread. Results are cached by flower id; if workers are not
// available it falls back to building on the main thread.
import { buildFlowerGeometry } from './models.js';

export function createGeometryLoader(options) {
  const cache = new Map();
  const pending = new Map();
  let worker = null;
  let broken = false;

  function buildSync(id) {
    return buildFlowerGeometry(id, options);
  }

  // Worker failed (blocked, crashed, failed to load): finish queued jobs here.
  function fallbackToMain(event) {
    if (broken) return;
    broken = true;
    if (event) console.warn('Geometría sin worker; se construye en el hilo principal.', event);
    if (worker) {
      worker.terminate();
      worker = null;
    }
    const jobs = Array.from(pending.entries());
    pending.clear();
    for (const [id, job] of jobs) {
      try {
        const geometry = buildSync(id);
        cache.set(id, geometry);
        job.resolve(geometry);
      } catch (err) {
        job.reject(err);
      }
    }
  }

  function getWorker() {
    if (worker || broken) return worker;
    try {
      worker = new Worker(new URL('./geometryWorker.js', import.meta.url), { type: 'module' });
    } catch (err) {
      broken = true;
      return null;
    }
    worker.onmessage = (event) => {
      const { id, geometry, error } = event.data;
      const job = pending.get(id);
      if (!job) return;
      pending.delete(id);
      if (error) {
        job.reject(new Error(error));
      } else {
        cache.set(id, geometry);
        job.resolve(geometry);
      }
    };
    worker.onerror = fallbackToMain;
    return worker;
  }

  function load(id) {
    if (cache.has(id)) return Promise.resolve(cache.get(id));
    if (pending.has(id)) return pending.get(id).promise;

    const w = getWorker();
    if (!w) {
      try {
        const geometry = buildSync(id);
        cache.set(id, geometry);
        return Promise.resolve(geometry);
      } catch (err) {
        return Promise.reject(err);
      }
    }

    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    pending.set(id, { promise, resolve, reject });
    w.postMessage({ id, options });
    return promise;
  }

  function peek(id) {
    return cache.get(id);
  }

  return { load, peek };
}
