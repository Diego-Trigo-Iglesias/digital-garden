#!/usr/bin/env node
// Zero-dependency static server for Digital Garden.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const args = new Set(process.argv.slice(2));
const shouldOpen = args.has('--open') || args.has('-o');
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return send(res, 405, 'Método no permitido');
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    return send(res, 400, 'Petición inválida');
  }
  if (pathname.includes('\0')) return send(res, 400, 'Petición inválida'); // fs.stat lanza con un byte nulo
  if (pathname.endsWith('/')) pathname += 'index.html';

  const filePath = path.resolve(ROOT, '.' + pathname);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    return send(res, 403, 'Prohibido');
  }
  // Never serve the repository metadata or dotfiles.
  const relative = path.relative(ROOT, filePath);
  if (relative.split(path.sep).some((part) => part.startsWith('.') && part !== '.well-known')) {
    return send(res, 404, 'No encontrado');
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, 'No encontrado');
    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).on('error', () => res.destroy()).pipe(res);
  });
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error('El puerto ' + port + ' ya está en uso. Prueba: PORT=4174 npm start');
  } else {
    console.error(err.message);
  }
  process.exit(1);
});

server.listen(port, host, () => {
  const url = 'http://' + (host === '0.0.0.0' ? 'localhost' : host) + ':' + port + '/';
  console.log('');
  console.log('  Digital Garden  ·  OBJECT_001');
  console.log('  ' + url);
  console.log('  Ctrl+C para detener.');
  console.log('');
  if (shouldOpen) {
    setTimeout(() => {
      try {
        const opts = { detached: true, stdio: 'ignore' };
        if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], opts).unref();
        else if (process.platform === 'darwin') spawn('open', [url], opts).unref();
        else spawn('xdg-open', [url], opts).unref();
      } catch {
        // Abrir el navegador es opcional.
      }
    }, 250);
  }
});
