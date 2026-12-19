// STUBBORN local server: serves the app and forwards mutation requests to Fireworks Nexus.
// Start:  FIREWORKS_API_KEY=... node server/server.js     (without a key it runs in OFFLINE mode)
const http = require('http');
const fs = require('fs');
const path = require('path');
const nexus = require('./nexus.js');

const PORT = +(process.env.PORT || 5177);
const WEB = path.join(__dirname, '..', 'web');
const LOGS = path.join(__dirname, '..', 'logs');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wav': 'audio/wav' };
const STATIC = { '/vendor/planck.js': require.resolve('planck/dist/planck.js') };

function send(res, code, body, type) { res.writeHead(code, { 'Content-Type': type || 'application/json', 'Cache-Control': 'no-store' }); res.end(body); }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/api/status') {
      return send(res, 200, JSON.stringify({ online: nexus.hasKey(), model: nexus.hasKey() ? nexus.MODEL : 'OFFLINE' }));
    }
    if (req.method === 'POST' && url.pathname === '/api/mutate') {
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 2e6) throw new Error('request too large'); }
      const out = await nexus.mutate(JSON.parse(raw));
      return send(res, 200, JSON.stringify(out));
    }
    if (req.method === 'POST' && url.pathname === '/api/runlog') {
      // The browser saves each finished round here so the numbers shown in the video are on disk.
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 5e6) throw new Error('request too large'); }
      fs.mkdirSync(LOGS, { recursive: true });
      fs.appendFileSync(path.join(LOGS, 'rounds.jsonl'), JSON.stringify(JSON.parse(raw)) + '\n');
      return send(res, 200, '{"ok":true}');
    }
    if (req.method === 'GET') {
      let file = STATIC[url.pathname] || path.join(WEB, path.normalize(url.pathname === '/' ? '/index.html' : url.pathname));
      if (!STATIC[url.pathname] && !file.startsWith(WEB)) return send(res, 403, 'no', 'text/plain');
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, 'not found', 'text/plain');
      return send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
    }
    send(res, 405, 'method not allowed', 'text/plain');
  } catch (e) {
    send(res, 500, JSON.stringify({ error: String(e.message || e) }));
  }
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`STUBBORN on http://localhost:${PORT}  (${nexus.hasKey() ? 'Nexus Auto via your Fireworks key' : 'OFFLINE: no FIREWORKS_API_KEY set, built-in mutations only'})`);
});
