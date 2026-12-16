'use strict';
// One agent per holder. The server decides where each agent goes and what it does there.
// A plan (route, start time, task) is sent once when it changes; every browser plays it back on the server's clock,
// so thousands of agents cost very little traffic and everyone sees the same thing.
const { createMap, createRouter } = require('./map');
const { mulberry, hash } = require('./random');
const { createTown } = require('./town');
const { createRaid, along, REACH, TOWER_REACH, TOWER_DAMAGE } = require('./raid');

const FIRST = ['Aldric', 'Bran', 'Cedric', 'Dunstan', 'Edith', 'Freya', 'Godwin', 'Hilda', 'Isolde', 'Joran', 'Kenric', 'Leofric', 'Maud', 'Nesta', 'Osric', 'Percival', 'Quenby', 'Rowena', 'Sigrid', 'Tobin', 'Ulric', 'Vesta', 'Wystan', 'Yseult', 'Alys', 'Garrick'];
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

  const town = createTown(map.plots, opts.town);
  let raid = null, raidId = 0, lastTick = null, events = [], fighting = 0;
  const building = new Map();   // plot -> workers assigned to it

  function log(a, text, now) { feed.push({ at: now, id: a ? a.id : 0, n: a ? a.n : 'The realm', text }); if (feed.length > 40) feed.shift(); }
  function leaveSite(a) { if (a.site >= 0) { building.set(a.site, Math.max(0, (building.get(a.site) || 0) - 1)); a.site = -1; } }

  function add(address, now) {
    const own = mulberry(hash(address));
    const at = router.spot(map.portal, rnd);
    const a = {
      id: nextId++, w: address,
      n: FIRST[(own() * FIRST.length) | 0] + '-' + (100 + ((own() * 900) | 0)),
      hue: (own() * 360) | 0,
      fav: map.stations[(own() * map.stations.length) | 0].id,
      spd: +(2.8 + own() * 1).toFixed(2), boost: 0,
      born: now, path: [at], t0: now, end: now + BOOT_MS, at: null, act: 'Arriving', anim: 'idle', carry: 0,
      done: opts.crates ? opts.crates(address) : 0, bal: 0, pct: 0, rank: 0,
      task: validTask(opts.task && opts.task(address)) || '', face: null, site: -1, arrive: 0, foe: 0, kills: opts.kills ? opts.kills(address) : 0
    };
    agents.set(address, a);
    changed.add(a);
    log(a, 'joined the realm', now);
    return a;
  }

  // What an owner can order: '' (wander freely), 'build', or a station.
  function validTask(t) { return t === '' || t === 'build' || map.stations.some((s) => s.id === t) ? t : null; }

  function walk(a, to, now) {
    const from = a.path[a.path.length - 1];
    const path = router.path(from, to) || [from];
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    a.path = path; a.t0 = now;
    return (len / a.spd) * 1000;
  }

  // Sends a worker to a building site that still has room.
  function build(a, now) {
    const open = town.sites().filter((i) => (building.get(i) || 0) < town.MAX_BUILDERS);
    if (!open.length) return false;
    const i = open[(rnd() * open.length) | 0], p = map.plots[i];
    const to = p.kind === 'road' ? p.cells[(rnd() * p.cells.length) | 0] : router.spot({ x: p.x, z: p.z, r: Math.max(p.w, p.d) / 2 + 1.5 }, rnd);
    a.site = i; building.set(i, (building.get(i) || 0) + 1);
    a.at = null; a.act = 'Building a ' + town.name(i); a.anim = p.kind === 'road' ? 'dig' : 'swing'; a.face = [p.x, p.z];
    a.arrive = now + walk(a, to, now);
    a.end = a.arrive + 15000 + rnd() * 15000;
    return true;
  }

  function plan(a, now) {
    leaveSite(a);
    // With nothing left to build, a builder wanders like everyone else.
    if (!a.carry && (a.task === 'build' || (!a.task && rnd() < 0.35)) && build(a, now)) { changed.add(a); return; }
    const ordered = a.task && a.task !== 'build' ? station(a.task) : null;
    const here = a.at && station(a.at);
    if (here && here.load && !a.carry && (!ordered || ordered === here) && rnd() < 0.45) {       // carry what was gathered to the market
      const market = station('market');
      a.carry = 1; a.act = here.load + ' to the Market'; a.anim = 'idle'; a.at = market.id; a.face = null;
      a.end = now + walk(a, router.spot(market, rnd), now) + 2000;
    } else {
      if (a.carry) { a.done++; if (opts.onDeliver) opts.onDeliver(a.w, a.done); log(a, 'delivered a crate to the Market', now); a.carry = 0; }
      let next = ordered || (rnd() < 0.45 ? station(a.fav) : map.stations[(rnd() * map.stations.length) | 0]);
      if (!ordered && next.id === a.at) next = map.stations[(map.stations.indexOf(next) + 1) % map.stations.length];
      a.at = next.id; a.act = next.acts[(rnd() * next.acts.length) | 0]; a.anim = next.anim;
      a.face = next.anim === 'cast' ? null : [next.building.x, next.building.z];
      a.end = now + walk(a, router.spot(next, rnd), now) + 8000 + rnd() * 16000;
      if (rnd() < 0.08) log(a, 'started ' + a.act.toLowerCase() + ' at the ' + next.name, now);
    }
    changed.add(a);
  }

  // Makes the agents match the holder list: new holders spawn, wallets that left are removed.
  function sync(addresses, now = Date.now()) {
    const wanted = new Set(addresses);
    for (const [w, a] of agents) if (!wanted.has(w)) {
      leaveSite(a); if (a.foe) { a.foe = 0; fighting--; }
      agents.delete(w); changed.delete(a); held.delete(a); gone.push(a.id); log(a, 'left the realm', now);
    }
    for (const w of wanted) {
      if (agents.size >= max) break;
      if (!agents.has(w)) add(w, now);
    }
  }

  // The coin's creator is King of the realm for as long as they hold.
  let king = null;
  function setKing(wallet) {
    if (wallet === king) return;
    const before = agents.get(king);
    king = wallet || null;
    for (const a of [before, agents.get(king)]) if (a) changed.add(a);
  }

  // An owner's order. Fighters finish the raid first.
  function setTask(address, task, now = Date.now()) {
    const a = agents.get(address);
    if (!a || validTask(task) === null) return false;
    a.task = task;
    if (!a.foe) {
      const from = along(a.path, a.t0, a.spd, now);   // turn from wherever it is now
      a.path = [[+from[0].toFixed(2), +from[1].toFixed(2)]]; a.at = null; a.carry = 0;
      plan(a, now);
    }
    changed.add(a);
    return true;
  }

  // What each wallet holds: its balance, share of supply and place among holders. Sent only when it changes.
  function setHoldings(rows) {
    for (const { w, bal, pct, rank } of rows) {
      const a = agents.get(w);
      if (a && (a.bal !== bal || a.pct !== pct || a.rank !== rank)) { a.bal = bal; a.pct = pct; a.rank = rank; held.add(a); }
    }
  }

  const bearView = (b) => ({ id: b.id, p: b.p, t0: b.t0, spd: b.spd, dead: b.dead });
  const raidView = () => raid && { id: raid.id, kind: raid.kind, boat: raid.boat, ends: raid.ends, bears: raid.bears.map(bearView) };
  const foe = () => (raid.kind === 'boat' ? 'raider' : 'bear');

  function engage(a, bear, now) {
    const at = along(bear.p, bear.t0, bear.spd, now + 1500);   // head for where it is about to be
    a.foe = bear.id; a.at = null; a.carry = 0; a.act = 'Fighting a ' + foe(); a.anim = 'fight'; a.face = [+at[0].toFixed(1), +at[1].toFixed(1)];
    const spot = router.spot({ x: at[0], z: at[1], r: 1.2 }, rnd);
    a.arrive = now + walk(a, spot, now);
    a.end = now + 3000;   // then look again, as the bear has moved
    changed.add(a);
  }
  const nearestBear = (x, z, now) => {
    let best = null, bd = Infinity;
    for (const b of raid.bears) {
      if (b.dead) continue;
      const [bx, bz] = along(b.p, b.t0, b.spd, now), d = Math.hypot(bx - x, bz - z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  };

  function startRaid(now = Date.now(), kind = 'bears', summoned = false) {
    if (raid || agents.size < (summoned ? 1 : 3)) return false;
    raid = createRaid({ id: ++raidId, now, holders: agents.size, map, router, town, rnd, kind, summoned });
    if (!raid.bears.length) { raid = null; return false; }
    events.push(['raid', raidView()]);
    log(null, `${summoned ? 'is tested by the King:' : 'is under attack by'} ${raid.bears.length} ${foe()}s!`, now);
    // Up to three defenders for each bear, the nearest workers first.
    const [bx, bz] = raid.bears[0].p[raid.bears[0].p.length - 1];
    const near = Array.from(agents.values()).map((a) => { const [x, z] = along(a.path, a.t0, a.spd, now); return { a, x, z, d: Math.hypot(x - bx, z - bz) }; })
      .sort((p, q) => p.d - q.d).slice(0, Math.min(raid.bears.length * 3, 90));
    near.forEach(({ a }, i) => {
      leaveSite(a);
      const from = along(a.path, a.t0, a.spd, now);
      a.path = [[+from[0].toFixed(2), +from[1].toFixed(2)]]; a.boost = 1.4; a.spd = +(a.spd + a.boost).toFixed(2);
      fighting++;
      engage(a, raid.bears[i % raid.bears.length], now);
    });
    return true;
  }

  function endRaid(now) {
    const left = raid.bears.filter((b) => !b.dead).length;
    for (const a of agents.values()) if (a.foe) { a.foe = 0; a.spd = +(a.spd - a.boost).toFixed(2); a.boost = 0; a.end = now; }
    fighting = 0;
    log(null, left ? `drove off the raid, but ${left} ${foe()}s got away` : `defeated every ${foe()}!`, now);
    events.push(['raidEnd', { id: raid.id, won: !left }]);
    raid = null;
  }

  function fight(now, dt) {
    const fighters = Array.from(agents.values()).filter((a) => a.foe && now >= a.arrive).map((a) => ({ a, at: a.path[a.path.length - 1] }));
    // In a tiny realm each worker hits harder, so a handful can still see off a raid.
    const might = Math.max(1, Math.min(6, 8 / agents.size));
    const towers = map.plots.filter((p, i) => p.kind === 'tower' && town.progress[i] >= 1);
    for (const b of raid.bears) {
      if (b.dead || now < b.t0) continue;
      const [x, z] = along(b.p, b.t0, b.spd, now);
      const close = fighters.filter((f) => Math.hypot(f.at[0] - x, f.at[1] - z) <= REACH);
      const hurt = Math.min(close.length, 4) * might + towers.filter((t) => Math.hypot(t.x - x, t.z - z) <= TOWER_REACH).length * TOWER_DAMAGE;
      b.hp -= hurt * dt;
      if (b.hp <= 0) {
        b.dead = true;
        events.push(['dead', b.id]);
        if (close.length) {
          const hero = close[(rnd() * close.length) | 0].a;
          hero.kills++;
          if (opts.onKill) opts.onKill(hero.w, hero.kills);
          changed.add(hero);
          log(hero, 'felled a ' + foe(), now);
        }
      } else if (raid.target >= 0 && along(b.p, b.t0, b.spd, now) === b.p[b.p.length - 1]) {
        town.work(raid.target, -6 * dt);   // a bear that gets through tears at the building
        if (!raid.damaged) { raid.damaged = true; log(null, `: ${foe()}s are wrecking the ${town.name(raid.target)}!`, now); }
      }
    }
    if (now >= raid.ends || raid.bears.every((b) => b.dead)) endRaid(now);
  }

  function tick(now = Date.now()) {
    const dt = lastTick === null ? 0 : Math.max(0, Math.min(5, (now - lastTick) / 1000));
    lastTick = now;
    for (const a of agents.values()) {
      if (a.site >= 0 && now >= a.arrive && town.work(a.site, dt)) log(a, 'finished a ' + town.name(a.site), now);
    }
    if (raid) fight(now, dt);
    for (const a of agents.values()) {
      if (now < a.end && !(a.site >= 0 && town.progress[a.site] >= 1)) continue;
      if (a.foe && raid) {
        const [x, z] = a.path[a.path.length - 1], bear = nearestBear(x, z, now);
        if (bear) { engage(a, bear, now); continue; }
      }
      plan(a, now);
    }
  }

  const view = (a) => ({ id: a.id, w: a.w, n: a.n, hue: a.hue, spd: a.spd, born: a.born, p: a.path, t0: a.t0, st: a.at, act: a.act, anim: a.anim, carry: a.carry, done: a.done, face: a.face, kills: a.kills, bal: a.bal, pct: a.pct, rank: a.rank, task: a.task, king: a.w === king ? 1 : 0 });
  function takeChanges() {
    const built = town.takeDirty();
    if (!changed.size && !gone.length && !feed.length && !held.size && !built.length && !events.length) return null;
    const out = { up: Array.from(changed, view), gone: gone.splice(0), feed: feed.splice(0), hold: Array.from(held, (a) => [a.id, a.bal, a.pct, a.rank]), built, events: events.splice(0), summary: town.summary() };
    changed.clear(); held.clear();
    return out;
  }
  const snapshot = () => Array.from(agents.values(), view);
  function worldInfo() {
    return {
      size: map.size, ground: Buffer.from(map.ground).toString('base64'), decor: map.decor, portal: map.portal, plots: map.plots, hill: map.hill,
      stations: map.stations.map((s) => ({ id: s.id, name: s.name, acts: s.acts[0], x: s.x, z: s.z, r: s.r, building: s.building }))
    };
  }
  const realm = () => ({ progress: town.progress.map((p) => +p.toFixed(3)), summary: town.summary(), raid: raidView() });
  return { sync, setHoldings, setTask, setKing, tick, startRaid, realm, town, raid: () => raid, takeChanges, snapshot, worldInfo, agents, map, router };
}

module.exports = { createSim };
