'use strict';
// Serves the pages and streams each coin's shared world to its viewers.
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { createMap, createRouter } = require('./world/map');
const { createCoin } = require('./world/coin');
const { createStore } = require('./world/store');
const { LAYOUT } = require('./world/plots');
const { demoHolders } = require('./world/holders');
const { chainHolders, defaultCluster, readMint, readName, rpcFor, toUnits } = require('./world/chain-holders');
const { createLaunchpad } = require('./world/launchpad');
const { createClaims } = require('./world/claims');
const { createMarket } = require('./world/market');

const env = process.env;
const num = (v, def, lo, hi) => (v === undefined || v === '' || !Number.isFinite(Number(v)) ? def : Math.max(lo, Math.min(hi, Number(v))));
const PORT = Number(env.PORT) || 3000;
const HOST = env.HOST || '0.0.0.0';
const DATA_DIR = env.DATA_DIR || env.RAILWAY_VOLUME_MOUNT_PATH || (fs.existsSync('/data') ? '/data' : path.join(__dirname, 'data'));
const TEMPORARY = !!env.RAILWAY_ENVIRONMENT && !env.RAILWAY_VOLUME_MOUNT_PATH;   // Railway with no volume: saves are lost on redeploy
const ADMIN_TOKEN = String(env.ADMIN_TOKEN || '').trim();
const MAX_COINS = num(env.MAX_COINS, 50, 1, 200);
const MAX_AGENTS = num(env.MAX_AGENTS, 2000, 1, 5000);
const DEMO_HOLDERS = Math.floor(num(env.DEMO_HOLDERS, 150, 1, MAX_AGENTS));
const DEMO_CHURN_SECONDS = num(env.DEMO_CHURN_SECONDS, 4, 1, 3600);
const HOLDER_POLL_SECONDS = num(env.HOLDER_POLL_SECONDS, 30, 10, 3600);
const EXCLUDE_WALLETS = new Set(String(env.EXCLUDE_WALLETS || '').split(',').map((w) => w.trim()).filter(Boolean));
const MAX_VIEWERS = num(env.MAX_VIEWERS, 500, 1, 10000);
const SITE_NAME = String(env.SITE_NAME || 'Age of Memes').slice(0, 40);
const CA_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const TICK_MS = 250;

/* ---------- coins ---------- */
const store = createStore(DATA_DIR);
const saved = store.load();
if (saved.layout !== LAYOUT) saved.towns = {};
const coins = new Map();   // ca (or 'demo') -> running coin

const clean = (v, max) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
const recordsFrom = (rows) => new Map(Object.entries(rows || {}).map(([w, [since, crates, gone, kills, task]]) => [w, { since, crates, gone, kills: kills || 0, task: task || '' }]));

const shortName = (ca) => ca.slice(0, 4) + '...' + ca.slice(-4);
// A coin added without a name or ticker gets the ones stored on the chain.
async function fillName(coin, url, cluster) {
  const config = coin.config;
  if (config.name !== shortName(config.ca) && config.symbol !== 'COIN') return;
  const found = await readName(url, config.ca, cluster);
  if (!found || coins.get(config.ca) !== coin) return;
  if (coin.config.name === shortName(config.ca) && clean(found.name, 40)) coin.config.name = clean(found.name, 40);
  if (coin.config.symbol === 'COIN' && clean(found.symbol, 12)) coin.config.symbol = clean(found.symbol, 12);
}

function start(config) {
  const demo = config.ca === 'demo';
  const old = coins.get(config.ca);
  if (old) old.stop();
  // Each coin's island takes its shape from its address, so it is the same after a restart.
  const map = old ? null : createMap(config.ca);
  const coin = old || createCoin({ map, router: createRouter(map), maxAgents: MAX_AGENTS, records: recordsFrom(saved.records[config.ca]), town: saved.towns[config.ca] });
  coin.config = config;
  coin.sim.setKing(config.creator);
  coin.viewers = coin.viewers || new Set();
  coin.status = { holders: null, error: null };
  if (demo) {
    coin.stop = demoHolders({ count: DEMO_HOLDERS, everyMs: DEMO_CHURN_SECONDS * 1000 }, (list, mint) => { coin.update(list, mint); coin.status = { holders: list.length, error: null }; });
  } else {
    let url, cluster;
    try { ({ url, cluster } = rpcFor(env, config.cluster)); } catch (e) { coin.status.error = e.message; coin.stop = () => {}; coins.set(config.ca, coin); return coin; }
    coin.stop = chainHolders({ url, cluster, mint: config.ca, minHold: config.minHold, exclude: EXCLUDE_WALLETS,
      everyMs: () => HOLDER_POLL_SECONDS * (coin.viewers.size ? 1000 : 4000) },   // realms nobody is watching are read less often
      (list, mint) => coin.update(list, mint),
      (status) => {
        if (status.error && status.error !== coin.status.error) console.error(`${config.symbol}: holder read failed: ${status.error}`);
        coin.status = Object.assign({}, coin.status, status);
      });
    coins.set(config.ca, coin);
    fillName(coin, url, cluster);
  }
  coins.set(config.ca, coin);
  return coin;
}

function drop(ca) {
  const coin = coins.get(ca);
  if (!coin) return;
  coin.stop();
  for (const res of coin.viewers) res.end();
  coins.delete(ca);
}

// A made-up demo world is shown only while there are no real coins.
function demoIfEmpty() {
  const real = Array.from(coins.keys()).some((k) => k !== 'demo');
  if (real) drop('demo');
  else if (!coins.has('demo')) start({ ca: 'demo', name: 'Demo world', symbol: 'DEMO', minHold: '0' });
}

// Coins saved earlier, plus TOKEN_CA from the settings.
const envCa = String(env.TOKEN_CA || '').trim();
if (envCa && !CA_RE.test(envCa)) throw new Error('TOKEN_CA is not a Solana address');
toUnits(env.MIN_HOLD || '0', 0);
if (envCa && !saved.coins.some((c) => c.ca === envCa)) saved.coins.push({ ca: envCa, name: clean(env.TOKEN_NAME, 40) || envCa.slice(0, 4) + '...' + envCa.slice(-4), symbol: clean(env.TOKEN_SYMBOL, 12) || 'COIN', minHold: env.MIN_HOLD || '0', addedAt: Date.now() });
// Coins saved before each had its own network were all read from CLUSTER, so they keep it.
for (const c of saved.coins) start(Object.assign(c, { cluster: c.cluster || defaultCluster(env) }));
demoIfEmpty();

function save() {
  const list = [], records = {}, towns = {};
  for (const [ca, coin] of coins) {
    if (ca === 'demo') continue;
    list.push(coin.config);
    records[ca] = Object.fromEntries(Array.from(coin.records, ([w, r]) => [w, [r.since, r.crates, r.gone, r.kills, r.task || '']]));
    towns[ca] = coin.sim.town.progress.map((p) => +p.toFixed(3));
  }
  try { store.save({ coins: list, records, towns, layout: LAYOUT }); return true; } catch (e) { console.error('Could not save: ' + e.message); return false; }
}
setInterval(save, 30000);
// Bears also turn up on their own now and then, in realms somebody is watching.
const COOLDOWN_MS = num(env.RAID_COOLDOWN_SECONDS, 600, 0, 86400) * 1000;
const RAID_MINUTES = num(env.RAID_MINUTES, 6, 0, 1440);
if (RAID_MINUTES) setInterval(() => { for (const coin of coins.values()) if (coin.viewers.size) coin.sim.startRaid(); }, RAID_MINUTES * 60000);
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { save(); process.exit(0); });

/* ---------- live stream ---------- */
const event = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
function send(res, text) {
  if (res.writableLength > 4e6) { res.destroy(); return; }   // too slow to keep up: it will reconnect and start fresh
  res.write(text);
}
const counts = (coin) => ({ now: Date.now(), total: coin.sim.agents.size, viewers: coin.viewers.size, chain: coin.status, summary: coin.sim.town.summary() });
const viewerCount = () => Array.from(coins.values()).reduce((n, c) => n + c.viewers.size, 0);

setInterval(() => {
  const now = Date.now();
  for (const coin of coins.values()) {
    coin.sim.tick(now);
    const changes = coin.sim.takeChanges();
    if (!changes || !coin.viewers.size) continue;
    const text = event('changes', Object.assign({ now, total: coin.sim.agents.size, viewers: coin.viewers.size }, changes));
    for (const res of coin.viewers) send(res, text);
  }
}, TICK_MS);
setInterval(() => {
  for (const coin of coins.values()) if (coin.viewers.size) { const text = event('clock', counts(coin)); for (const res of coin.viewers) send(res, text); }
}, 5000);

/* ---------- web server ---------- */
const PUBLIC = path.join(__dirname, 'public');
const THREE_DIR = path.dirname(require.resolve('three'));
const html = (f) => [path.join(PUBLIC, f), 'text/html'];
const FILES = {
  '/': html('home.html'), '/admin': html('admin.html'), '/world': html('world.html'),
  '/app.js': [path.join(PUBLIC, 'app.js'), 'text/javascript'],
  '/scene.js': [path.join(PUBLIC, 'scene.js'), 'text/javascript'],
  '/nav.js': [path.join(PUBLIC, 'nav.js'), 'text/javascript'],
  '/home.js': [path.join(PUBLIC, 'home.js'), 'text/javascript'],
  '/claim.js': [path.join(PUBLIC, 'claim.js'), 'text/javascript'],
  '/sea.js': [path.join(PUBLIC, 'sea.js'), 'text/javascript'],
  '/backdrop.svg': [path.join(PUBLIC, 'backdrop.svg'), 'image/svg+xml'],
  '/fees.js': [path.join(PUBLIC, 'fees.js'), 'text/javascript'],
  '/account.js': [path.join(PUBLIC, 'account.js'), 'text/javascript'],
  '/icon.png': [path.join(PUBLIC, 'icon.png'), 'image/png'],
  '/platform-admin.js': [path.join(PUBLIC, 'platform-admin.js'), 'text/javascript'],
  '/money.js': [path.join(PUBLIC, 'money.js'), 'text/javascript'],
  '/square.js': [path.join(PUBLIC, 'square.js'), 'text/javascript'],
  '/wallet.js': [path.join(PUBLIC, 'wallet.js'), 'text/javascript'],
  '/launcher.js': [path.join(PUBLIC, 'launcher.js'), 'text/javascript'],
  '/launch-kit.js': [path.join(__dirname, 'dist', 'launch.js'), 'text/javascript'],
  '/admin.js': [path.join(PUBLIC, 'admin.js'), 'text/javascript'],
  '/style.css': [path.join(PUBLIC, 'style.css'), 'text/css'],
  '/intro.css': [path.join(PUBLIC, 'intro.css'), 'text/css'],
  '/crest.js': [path.join(PUBLIC, 'crest.js'), 'text/javascript'],
  '/theme.css': [path.join(PUBLIC, 'theme.css'), 'text/css'],
  '/intro.js': [path.join(PUBLIC, 'intro.js'), 'text/javascript'],
  '/music.js': [path.join(PUBLIC, 'music.js'), 'text/javascript'],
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

function reply(req, res, status, type, body, gz) {
  const zip = gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(status, Object.assign({ 'Content-Type': type, 'Cache-Control': 'no-cache' }, zip ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}));
  res.end(req.method === 'HEAD' ? undefined : zip ? gz : body);
}
function json(req, res, status, data) {
  const body = JSON.stringify(data);
  reply(req, res, status, 'application/json; charset=utf-8', body, body.length > 1400 ? zlib.gzipSync(body) : null);
}

const coinSummary = ([ca, c]) => ({ ca, name: c.config.name, symbol: c.config.symbol, demo: ca === 'demo', founder: !!c.config.founder, pinned: ca === envCa,
  cluster: c.config.cluster || null, venue: c.config.venue || null, split: !!c.config.split, creator: c.config.creator || null, image: c.config.image || null, launched: !!c.config.meta, market: market.get(ca), holders: c.status.holders, agents: c.sim.agents.size, error: c.status.error });
const worldFor = (ca, coin) => Object.assign(coin.sim.worldInfo(), {
  site: SITE_NAME, name: coin.config.name, symbol: coin.config.symbol, demo: ca === 'demo',
  token: ca === 'demo' ? null : { ca, cluster: coin.config.cluster }, image: coin.config.image || null, creator: coin.config.creator || null
});

/* ---------- admin ---------- */
let failures = 0;
setInterval(() => { failures = 0; }, 60000);
function isAdmin(req) {
  const got = crypto.createHash('sha256').update(String(req.headers['x-admin-token'] || '')).digest();
  return crypto.timingSafeEqual(got, crypto.createHash('sha256').update(ADMIN_TOKEN).digest());
}
function readBody(req, max = 4096) {
  return new Promise((resolve, reject) => {
    let text = '';
    req.on('data', (d) => { text += d; if (text.length > max) { reject(new Error('Too much data')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(text)); } catch (e) { reject(new Error('Not valid JSON')); } });
    req.on('error', reject);
  });
}
async function addCoin(body) {
  const ca = clean(body.ca, 60);
  if (!CA_RE.test(ca)) throw new Error('That is not a Solana contract address.');
  const known = coins.get(ca);
  const chosen = body.cluster || (known && known.config.cluster) || defaultCluster(env);
  if (chosen !== 'mainnet' && chosen !== 'devnet') throw new Error('The network must be mainnet or devnet.');
  const config = Object.assign({}, known && known.config, {
    ca, cluster: chosen,
    name: clean(body.name, 40) || (known && known.config.name) || shortName(ca),
    symbol: clean(body.symbol, 12) || (known && known.config.symbol) || 'COIN',
    minHold: clean(body.minHold, 30) || (known && known.config.minHold) || '0',
    addedAt: (known && known.config.addedAt) || Date.now()
  });
  const creator = clean(body.creator, 60);
  if (creator && !CA_RE.test(creator)) throw new Error('The creator wallet is not a Solana address.');
  if (creator) config.creator = creator;
  toUnits(config.minHold, 0);
  const logo = body.image ? String(body.image) : '';
  const { url, cluster } = rpcFor(env, chosen);
  await readMint(url, ca, cluster);   // refuse anything that is not a coin on this network
  if (!coins.has(ca) && Array.from(coins.keys()).filter((k) => k !== 'demo').length >= MAX_COINS) throw new Error(`The limit is ${MAX_COINS} coins.`);
  if (logo) config.image = launchpad.saveImage(logo);
  start(config);
  demoIfEmpty();
  market.soon();
}

/* ---------- launcher ---------- */
const realCoins = () => Array.from(coins.keys()).filter((k) => k !== 'demo').length;
const launchpad = createLaunchpad({
  env, dataDir: DATA_DIR, siteName: SITE_NAME,
  room: () => realCoins() < MAX_COINS,
  listed: (ca) => coins.has(ca),
  onListed: (coin) => { start(Object.assign({ minHold: '0', addedAt: Date.now() }, coin)); demoIfEmpty(); save(); market.soon(); }
});
const claims = createClaims({ siteName: SITE_NAME });
const market = createMarket({ env, list: () => Array.from(coins, ([ca, c]) => ({ ca, cluster: c.config.cluster, venue: c.config.venue })).filter((c) => c.ca !== 'demo') });
// The site's own address, written into each new coin's metadata. Set PUBLIC_URL to fix it.
function baseUrl(req) {
  if (env.PUBLIC_URL) return env.PUBLIC_URL.replace(/\/+$/, '');
  if (env.RAILWAY_PUBLIC_DOMAIN) return 'https://' + env.RAILWAY_PUBLIC_DOMAIN;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' ? 'https' : 'http';
  return proto + '://' + req.headers.host;
}
// Railway puts the real client last in X-Forwarded-For; earlier entries can be forged.
const clientIp = (req) => String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress || 'unknown';

async function launchApi(req, res, route) {
  try {
    // JSON only: other sites cannot send that from a visitor's browser without permission.
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return json(req, res, 415, { error: 'Send JSON.' });
    const rpc = route.match(/^\/api\/rpc\/(mainnet|devnet)$/);
    const body = await readBody(req, rpc ? 200 * 1024 : route === '/api/launch/metadata' ? 600 * 1024 : 4096);
    if (!body || typeof body !== 'object') return json(req, res, 400, { error: 'Send a JSON object.' });
    const ip = clientIp(req), token = String(req.headers.authorization || '').replace(/^Bearer /, '');
    if (rpc) { const out = await launchpad.proxy(rpc[1], body, ip, !!ADMIN_TOKEN && !!req.headers['x-admin-token'] && failures < 20 && isAdmin(req)); return reply(req, res, out.status, 'application/json; charset=utf-8', out.text); }
    if (route === '/api/claim/challenge') return json(req, res, 200, claims.challenge(body, ip));
    if (route === '/api/claim/session') return json(req, res, 200, claims.session(body));
    // Only the wallet that created a coin may send a raid on its realm, and not too often.
    const attack = route.match(/^\/api\/coins\/([A-Za-z0-9]{4,44})\/raid$/);
    if (attack) {
      const coin = coins.get(attack[1]);
      if (!coin) return json(req, res, 404, { error: 'No world for that coin.' });
      const wallet = claims.order(token);
      if (!coin.config.creator || wallet !== coin.config.creator) return json(req, res, 403, { error: 'Only the creator of this coin can do that.' });
      if (body.kind !== 'bears' && body.kind !== 'boat') return json(req, res, 400, { error: 'Send bears or a boat.' });
      const wait = Math.ceil(((coin.summonedAt || 0) + COOLDOWN_MS - Date.now()) / 1000);
      if (wait > 0) return json(req, res, 429, { error: `Your next raid is ready in ${wait > 90 ? Math.ceil(wait / 60) + ' minutes' : wait + ' seconds'}.` });
      if (!coin.sim.startRaid(Date.now(), body.kind, true)) return json(req, res, 409, { error: 'A raid is already under way, or nobody is here to fight it.' });
      coin.summonedAt = Date.now();
      return json(req, res, 200, { ok: true });
    }
    const order = route.match(/^\/api\/coins\/([A-Za-z0-9]{4,44})\/task$/);
    if (order) {
      const coin = coins.get(order[1]);
      if (!coin) return json(req, res, 404, { error: 'No world for that coin.' });
      const wallet = claims.order(token);   // only ever the signer's own agent
      if (!coin.order(wallet, body.task)) return json(req, res, 409, { error: 'Your wallet has no agent here, or that is not a task.' });
      save();
      return json(req, res, 200, { ok: true });
    }
    if (route === '/api/launch/challenge') return json(req, res, 200, launchpad.challenge(body, ip));
    if (route === '/api/launch/session') return json(req, res, 200, launchpad.session(body));
    if (route === '/api/launch/metadata') return json(req, res, 200, launchpad.metadata(body, token, ip, baseUrl(req)));
    if (route === '/api/launch/listed') return json(req, res, 200, await launchpad.launched(body, token, ip));
    return json(req, res, 404, { error: 'Not found' });
  } catch (e) {
    if (!e.status) console.error(e);
    if (!res.headersSent && !res.destroyed) json(req, res, e.status || 400, { error: e.status ? e.message : 'That request could not be handled.' });
  }
}

// Hosted coin details and images. Wallets and explorers read these from other sites.
function hosted(req, res, route) {
  const m = route.match(/^\/(metadata)\/([a-f0-9]{16})\.json$/) || route.match(/^\/(images)\/([a-f0-9]{16})\.png$/);
  if (!m) return false;
  const meta = m[1] === 'metadata';
  fs.readFile(path.join(meta ? launchpad.metaDir : launchpad.imageDir, m[2] + (meta ? '.json' : '.png')), (err, body) => {
    if (err) return reply(req, res, 404, 'text/plain', 'Not found');
    res.setHeader('Access-Control-Allow-Origin', '*');
    reply(req, res, 200, meta ? 'application/json; charset=utf-8' : 'image/png', body);
  });
  return true;
}

async function admin(req, res, route) {
  if (!ADMIN_TOKEN) return json(req, res, 503, { error: 'Set ADMIN_TOKEN on the server to use the admin page.' });
  if (failures >= 20) return json(req, res, 429, { error: 'Too many wrong passwords. Wait a minute.' });
  if (!isAdmin(req)) { failures++; return json(req, res, 401, { error: 'Wrong admin password.' }); }
  try {
    if (route.startsWith('/api/admin/raid/') && req.method === 'POST') {
      const coin = coins.get(route.slice('/api/admin/raid/'.length));
      if (!coin) return json(req, res, 404, { error: 'No such coin.' });
      if (!coin.sim.startRaid()) return json(req, res, 409, { error: 'A raid is already under way, or the realm has too few workers.' });
    } else if (route.startsWith('/api/admin/founder/') && (req.method === 'POST' || req.method === 'DELETE')) {
      // One coin at a time is the founding realm, shown first on the front page.
      const ca = route.slice('/api/admin/founder/'.length);
      if (ca === 'demo' || !coins.has(ca)) return json(req, res, 404, { error: 'No such coin.' });
      for (const [other, coin] of coins) if (req.method === 'POST' || other === ca) delete coin.config.founder;
      if (req.method === 'POST') coins.get(ca).config.founder = true;
    } else if (route === '/api/admin/coins' && req.method === 'POST') await addCoin(await readBody(req, 600 * 1024));
    else if (route.startsWith('/api/admin/coins/') && req.method === 'DELETE') {
      const ca = route.slice('/api/admin/coins/'.length);
      if (ca === 'demo' || !coins.has(ca)) return json(req, res, 404, { error: 'No such coin.' });
      if (ca === envCa) return json(req, res, 409, { error: 'This coin comes from TOKEN_CA. Remove that variable on the server first.' });
      if (/[?&]erase=1\b/.test(req.url)) launchpad.erase(coins.get(ca).config.meta);
      drop(ca); delete saved.records[ca]; delete saved.towns[ca]; demoIfEmpty();
    } else if (route === '/api/admin/platform' && req.method === 'GET') return json(req, res, 200, { site: SITE_NAME, web: baseUrl(req), networks: launchpad.platforms() });
    else if (!(route === '/api/admin/coins' && req.method === 'GET')) return json(req, res, 404, { error: 'Not found' });
    const stored = req.method === 'GET' ? true : save();
    return json(req, res, 200, { coins: Array.from(coins, coinSummary), temporary: TEMPORARY, stored });
  } catch (e) { return json(req, res, 400, { error: e.message }); }
}

const server = http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const route = req.url.split('?')[0];
  if (route.startsWith('/api/admin/')) return admin(req, res, route);
  if (req.method === 'POST' && /^\/api\/(launch|claim|rpc)\/|^\/api\/coins\/\w+\/(task|raid)$/.test(route)) return launchApi(req, res, route);
  if (req.method !== 'GET' && req.method !== 'HEAD') return reply(req, res, 405, 'text/plain', 'Method not allowed');
  if (route === '/healthz') return json(req, res, 200, { ok: true, coins: coins.size, viewers: viewerCount() });
  const cap = route.match(/^\/api\/coins\/([A-Za-z0-9]{4,44})\/market$/);
  if (cap) return coins.has(cap[1]) ? json(req, res, 200, { market: market.get(cap[1]) }) : json(req, res, 404, { error: 'No world for that coin.' });
  if (route === '/api/launch/info') return json(req, res, 200, launchpad.info());
  if (hosted(req, res, route)) return;
  if (route === '/api/coins') return json(req, res, 200, { site: SITE_NAME, coins: Array.from(coins, coinSummary) });

  const wallet = route.match(/^\/api\/find\/([1-9A-HJ-NP-Za-km-z]{32,44})$/);
  if (wallet) return json(req, res, 200, { coins: Array.from(coins).flatMap(([ca, c]) => {
    const a = c.sim.agents.get(wallet[1]);
    return a ? [{ ca, name: c.config.name, symbol: c.config.symbol, agent: a.n, rank: a.rank }] : [];
  }) });

  const api = route.match(/^\/api\/coins\/([A-Za-z0-9]{4,44})\/(world|stream|leaderboard)$/);
  if (api) {
    const coin = coins.get(api[1]);
    if (!coin) return json(req, res, 404, { error: 'No world for that coin.' });
    if (api[2] === 'world') return json(req, res, 200, worldFor(api[1], coin));
    if (api[2] === 'leaderboard') return json(req, res, 200, coin.leaderboard());
    if (viewerCount() >= MAX_VIEWERS) return reply(req, res, 503, 'text/plain', 'The world is full, try again shortly');
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    coin.viewers.add(res);
    req.on('close', () => coin.viewers.delete(res));
    send(res, event('snapshot', Object.assign(counts(coin), { agents: coin.sim.snapshot() }, coin.sim.realm())));
    return;
  }

  const file = /^\/c\/[A-Za-z0-9]{4,44}$/.test(route) ? '/world' : route;
  if (Object.hasOwn(FILES, file)) {
    let f;
    try { f = load(file); } catch (e) { return reply(req, res, 404, 'text/plain', 'Not built yet. Run npm run build.'); }
    return reply(req, res, 200, f.type, f.body, f.gz);
  }
  reply(req, res, 404, 'text/plain', 'Not found');
});
// After the saved coins are loaded.
market.start();
server.listen(PORT, HOST, () => console.log(`${SITE_NAME} on port ${PORT}: ${coins.has('demo') ? 'demo world' : coins.size + ' coin(s)'}, data in ${DATA_DIR}${TEMPORARY ? ' (NO VOLUME: lost on redeploy)' : ''}`));
