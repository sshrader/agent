'use strict';
// Serves the page and streams the one shared world to every browser.
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { createSim } = require('./world/sim');
const { demoHolders } = require('./world/holders');
const { chainHolders, rpcFor, toUnits } = require('./world/chain-holders');

const num = (v, def, lo, hi) => (v === undefined || v === '' || !Number.isFinite(Number(v)) ? def : Math.max(lo, Math.min(hi, Number(v))));
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const MAX_AGENTS = num(process.env.MAX_AGENTS, 2000, 1, 5000);
const DEMO_HOLDERS = Math.floor(num(process.env.DEMO_HOLDERS, 150, 1, MAX_AGENTS));
const DEMO_CHURN_SECONDS = num(process.env.DEMO_CHURN_SECONDS, 4, 1, 3600);
const MAX_VIEWERS = num(process.env.MAX_VIEWERS, 500, 1, 10000);
const SITE_NAME = String(process.env.SITE_NAME || 'Agent World').slice(0, 40);
const TICK_MS = 250;
// With TOKEN_CA set, agents follow that coin's real holders. Without it, holders are simulated.
const TOKEN_CA = String(process.env.TOKEN_CA || '').trim();
const MIN_HOLD = String(process.env.MIN_HOLD || '0').trim();
const HOLDER_POLL_SECONDS = num(process.env.HOLDER_POLL_SECONDS, 30, 10, 3600);
const EXCLUDE_WALLETS = new Set(String(process.env.EXCLUDE_WALLETS || '').split(',').map((w) => w.trim()).filter(Boolean));

const PUBLIC = path.join(__dirname, 'public');
const THREE_DIR = path.dirname(require.resolve('three'));   // .../node_modules/three/build
const FILES = {
  '/': [path.join(PUBLIC, 'index.html'), 'text/html'],
  '/app.js': [path.join(PUBLIC, 'app.js'), 'text/javascript'],
  '/scene.js': [path.join(PUBLIC, 'scene.js'), 'text/javascript'],
  '/style.css': [path.join(PUBLIC, 'style.css'), 'text/css'],
  '/vendor/three.module.js': [path.join(THREE_DIR, 'three.module.js'), 'text/javascript'],
  '/vendor/three.core.js': [path.join(THREE_DIR, 'three.core.js'), 'text/javascript'],
  '/vendor/OrbitControls.js': [path.join(THREE_DIR, '..', 'examples', 'jsm', 'controls', 'OrbitControls.js'), 'text/javascript']
};
const cache = new Map();
function load(route) {
  let f = cache.get(route);
  if (!f) {
    const [file, type] = FILES[route], body = fs.readFileSync(file);
    f = { type: type + '; charset=utf-8', body, gz: zlib.gzipSync(body) };
    cache.set(route, f);
  }
  return f;
}

const sim = createSim({ maxAgents: MAX_AGENTS });
let holderStatus = null, token = null;   // token mode only
if (TOKEN_CA) {
  // A typo here must stop the start, not quietly fall back to simulated holders.
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(TOKEN_CA)) throw new Error('TOKEN_CA is not a Solana address');
  toUnits(MIN_HOLD, 0);
  const { url, cluster } = rpcFor(process.env);
  token = { ca: TOKEN_CA, cluster };
  holderStatus = { holders: null, error: null };
  chainHolders({ url, cluster, mint: TOKEN_CA, minHold: MIN_HOLD, exclude: EXCLUDE_WALLETS, everyMs: HOLDER_POLL_SECONDS * 1000, limit: MAX_AGENTS },
    (list) => sim.sync(list),
    (status) => {
      if (status.error && status.error !== holderStatus.error) console.error('Holder read failed: ' + status.error);
      if (!status.error && status.holders !== holderStatus.holders) console.log(`${status.holders} holders`);
      holderStatus = Object.assign({}, holderStatus, status);
    });
} else {
  demoHolders({ count: DEMO_HOLDERS, everyMs: DEMO_CHURN_SECONDS * 1000 }, (list) => sim.sync(list));
}
const worldJson = JSON.stringify(Object.assign(sim.worldInfo(), { name: SITE_NAME, demo: !token, token }));
const worldGz = zlib.gzipSync(worldJson);

const viewers = new Set();
const event = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
function send(res, text) {
  if (res.writableLength > 4e6) { res.destroy(); return; }   // too slow to keep up: it will reconnect and start fresh
  res.write(text);
}
function broadcast(text) { for (const res of viewers) send(res, text); }

setInterval(() => {
  const now = Date.now();
  sim.tick(now);
  const changes = sim.takeChanges();
  if (changes && viewers.size) broadcast(event('changes', Object.assign({ now, total: sim.agents.size, viewers: viewers.size }, changes)));
}, TICK_MS);
const counts = () => ({ now: Date.now(), total: sim.agents.size, viewers: viewers.size, chain: holderStatus });
setInterval(() => broadcast(event('clock', counts())), 5000);

function reply(req, res, status, type, body, gz) {
  const zip = gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(status, Object.assign({ 'Content-Type': type, 'Cache-Control': 'no-cache' }, zip ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}));
  res.end(req.method === 'HEAD' ? undefined : zip ? gz : body);
}

const server = http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.method !== 'GET' && req.method !== 'HEAD') return reply(req, res, 405, 'text/plain', 'Method not allowed');
  const route = req.url.split('?')[0];
  if (route === '/healthz') return reply(req, res, 200, 'application/json', JSON.stringify({ ok: true, agents: sim.agents.size, viewers: viewers.size }));
  if (route === '/api/world') return reply(req, res, 200, 'application/json; charset=utf-8', worldJson, worldGz);
  if (route === '/api/stream') {
    if (viewers.size >= MAX_VIEWERS) return reply(req, res, 503, 'text/plain', 'The world is full, try again shortly');
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    viewers.add(res);
    req.on('close', () => viewers.delete(res));
    send(res, event('snapshot', Object.assign(counts(), { agents: sim.snapshot() })));
    return;
  }
  if (Object.hasOwn(FILES, route)) {
    const f = load(route);
    return reply(req, res, 200, f.type, f.body, f.gz);
  }
  reply(req, res, 404, 'text/plain', 'Not found');
});
server.listen(PORT, HOST, () => console.log(`${SITE_NAME} on port ${PORT}: ${token ? `holders of ${token.ca} on ${token.cluster}` : `${DEMO_HOLDERS} simulated holders`} (max ${MAX_AGENTS} agents)`));
process.on('SIGTERM', () => process.exit(0));
