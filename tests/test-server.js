const fs = require('fs');
const http = require('http');
const path = require('path');

const HOST = '127.0.0.1';
const ROOT = path.resolve(__dirname, '..');
const REAL_ROOT = fs.realpathSync(ROOT);

// Keep the test server limited to files the browser needs to run the game.
const GAME_FILES = new Set([
  'index.html',
  'style.css',
  'js/audio.js',
  'js/game.js',
  'js/main.js',
  'js/render.js',
  'js/utils.js',
]);

const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
});

function resolveGameFile(requestUrl) {
  if (typeof requestUrl !== 'string' || !requestUrl.startsWith('/')) return null;

  let pathname;
  try {
    pathname = new URL(requestUrl, `http://${HOST}`).pathname;
  } catch {
    return null;
  }

  if (pathname === '/') pathname = '/index.html';
  if (pathname.includes('\0') || pathname.includes('\\')) return null;

  let relative;
  try {
    relative = decodeURIComponent(pathname).replace(/^\/+/, '');
  } catch {
    return null;
  }

  if (!GAME_FILES.has(relative)) return null;

  const file = path.join(ROOT, relative);
  try {
    const realFile = fs.realpathSync(file);
    const rootPrefix = REAL_ROOT.endsWith(path.sep) ? REAL_ROOT : REAL_ROOT + path.sep;
    if (!realFile.startsWith(rootPrefix) || !fs.statSync(realFile).isFile()) return null;
    return realFile;
  } catch {
    return null;
  }
}

function createGameServer() {
  return http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(req.method === 'HEAD' ? undefined : 'Method not allowed');
      return;
    }

    const file = resolveGameFile(req.url);
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(req.method === 'HEAD' ? undefined : 'Not found');
      return;
    }

    res.writeHead(200, {
      'Cache-Control': 'no-store',
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(file).pipe(res);
  });
}

function listenGameServer(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    server.once('error', onError);
    server.listen(port, HOST, () => {
      server.off('error', onError);
      resolve(server);
    });
  });
}

module.exports = { HOST, createGameServer, listenGameServer, resolveGameFile };
