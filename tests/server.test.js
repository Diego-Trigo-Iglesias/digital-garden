import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('el servidor local no se cae ni sirve archivos ocultos', async (t) => {
  const port = 4300 + (process.pid % 500);
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], {
    env: { ...process.env, PORT: String(port) },
  });
  t.after(() => server.kill());
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve);
    server.once('exit', () => reject(new Error('el servidor no arrancó')));
  });
  const status = async (path) => (await fetch('http://127.0.0.1:' + port + path)).status;
  assert.equal(await status('/%00'), 400);
  assert.equal(await status('/.git/config'), 404);
  assert.equal(await status('/..%2f..%2fx'), 403);
  assert.equal(await status('/index.html'), 200); // sigue vivo tras las peticiones raras
});
