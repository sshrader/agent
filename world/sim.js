'use strict';
// One agent per holder. The server decides where each agent goes and what it does there.
// A plan (route, start time, task) is sent once when it changes; every browser plays it back on the server's clock,
// so thousands of agents cost very little traffic and everyone sees the same thing.
const { createMap, createRouter } = require('./map');
const { mulberry, hash } = require('./random');

const FIRST = ['Ada', 'Bolt', 'Cleo', 'Dex', 'Echo', 'Fern', 'Gizmo', 'Hex', 'Iris', 'Juno', 'Kilo', 'Luma', 'Mako', 'Nova', 'Orbit', 'Pixel', 'Quill', 'Rune', 'Sprocket', 'Tango', 'Umbra', 'Vex', 'Wren', 'Xeno', 'Yuki', 'Zed'];
const BOOT_MS = 2500;

function createSim(opts = {}) {
  const map = opts.map || createMap();
  const router = opts.router || createRouter(map);   // shared between coins, with its route cache
  const rnd = opts.rand || Math.random;
  const max = opts.maxAgents || 2000;
  const agents = new Map();              // wallet address -> agent
  const changed = new Set(), gone = [], feed = [], held = new Set();
  let nextId = 1;
  const station = (id) => map.stations.find((s) => s.id === id);

  function log(a, text, now) { feed.push({ at: now, id: a.id, n: a.n, text }); if (feed.length > 40) feed.shift(); }

  function add(address, now) {
    const own = mulberry(hash(address));
    const at = router.spot(map.portal, rnd);
    const a = {
      id: nextId++, w: address,
      n: FIRST[(own() * FIRST.length) | 0] + '-' + (100 + ((own() * 900) | 0)),
      hue: (own() * 360) | 0,
      fav: map.stations[(own() * map.stations.length) | 0].id,
      spd: +(2.1 + own() * 0.9).toFixed(2),
      born: now, path: [at], t0: now, end: now + BOOT_MS, at: null, act: 'Booting up', anim: 'idle', carry: 0,
      done: opts.crates ? opts.crates(address) : 0, bal: 0, pct: 0, rank: 0
    };
    agents.set(address, a);
    changed.add(a);
    log(a, 'came online', now);
    return a;
  }

  function walk(a, to, now) {
    const from = a.path[a.path.length - 1];
    const path = router.path(from, to) || [from];
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    a.path = path; a.t0 = now;
    return (len / a.spd) * 1000;
  }

  function plan(a, now) {
    const here = a.at && station(a.at);
    if (here && here.load && !a.carry && rnd() < 0.45) {       // carry what was gathered to the market
      const market = station('market');
      a.carry = 1; a.act = here.load + ' to the Market'; a.anim = 'idle'; a.at = market.id;
      a.end = now + walk(a, router.spot(market, rnd), now) + 2000;
    } else {
      if (a.carry) { a.done++; if (opts.onDeliver) opts.onDeliver(a.w, a.done); log(a, 'delivered a crate to the Market', now); a.carry = 0; }
      let next = rnd() < 0.45 ? station(a.fav) : map.stations[(rnd() * map.stations.length) | 0];
      if (next.id === a.at) next = map.stations[(map.stations.indexOf(next) + 1) % map.stations.length];
      a.at = next.id; a.act = next.acts[(rnd() * next.acts.length) | 0]; a.anim = next.anim;
      a.end = now + walk(a, router.spot(next, rnd), now) + 8000 + rnd() * 16000;
      if (rnd() < 0.08) log(a, 'started ' + a.act.toLowerCase() + ' at the ' + next.name, now);
    }
    changed.add(a);
  }

  // Makes the agents match the holder list: new holders spawn, wallets that left are removed.
  function sync(addresses, now = Date.now()) {
    const wanted = new Set(addresses);
    for (const [w, a] of agents) if (!wanted.has(w)) {
      agents.delete(w); changed.delete(a); held.delete(a); gone.push(a.id); log(a, 'powered down', now);
    }
    for (const w of wanted) {
      if (agents.size >= max) break;
      if (!agents.has(w)) add(w, now);
    }
  }

  // What each wallet holds: its balance, share of supply and place among holders. Sent only when it changes.
  function setHoldings(rows) {
    for (const { w, bal, pct, rank } of rows) {
      const a = agents.get(w);
      if (a && (a.bal !== bal || a.pct !== pct || a.rank !== rank)) { a.bal = bal; a.pct = pct; a.rank = rank; held.add(a); }
    }
  }

  function tick(now = Date.now()) { for (const a of agents.values()) if (now >= a.end) plan(a, now); }

  const view = (a) => ({ id: a.id, w: a.w, n: a.n, hue: a.hue, spd: a.spd, born: a.born, p: a.path, t0: a.t0, st: a.at, act: a.act, anim: a.anim, carry: a.carry, done: a.done, bal: a.bal, pct: a.pct, rank: a.rank });
  function takeChanges() {
    if (!changed.size && !gone.length && !feed.length && !held.size) return null;
    const out = { up: Array.from(changed, view), gone: gone.splice(0), feed: feed.splice(0), hold: Array.from(held, (a) => [a.id, a.bal, a.pct, a.rank]) };
    changed.clear(); held.clear();
    return out;
  }
  const snapshot = () => Array.from(agents.values(), view);
  function worldInfo() {
    return {
      size: map.size, ground: Buffer.from(map.ground).toString('base64'), decor: map.decor, portal: map.portal,
      stations: map.stations.map((s) => ({ id: s.id, name: s.name, x: s.x, z: s.z, r: s.r, building: s.building }))
    };
  }
  return { sync, setHoldings, tick, takeChanges, snapshot, worldInfo, agents, map, router };
}

module.exports = { createSim };
