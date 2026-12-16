'use strict';
// The island: land, water, buildings, decoration and walking routes. The server owns it; browsers draw what it describes.
const { mulberry, hash } = require('./random');
const { KINDS, WANTED, ROAD_RINGS } = require('./plots');

const SIZE = 144, HALF = SIZE / 2;
const WATER = 0, GRASS = 1, SAND = 2, ROAD = 3, PLAZA = 4, SOIL = 5, ROCK = 6, WOOD = 7;

// x, z: centre of the work area. r: its radius. building: where the structure stands (agents walk around it).
const STATIONS = [
  { id: 'mine', name: 'Crystal Mine', x: -35, z: -29, r: 7, ground: ROCK, building: { x: -41, z: -36, w: 7, d: 5 }, anim: 'swing',
    acts: ['Mining ore', 'Cracking crystals', 'Surveying a vein'], load: 'Hauling ore' },
  { id: 'forest', name: 'Pine Forest', x: -44, z: 9, r: 9, ground: GRASS, building: { x: -52, z: 4, w: 5, d: 4 }, anim: 'swing',
    acts: ['Chopping wood', 'Planting saplings', 'Scouting the trees'], load: 'Hauling logs' },
  { id: 'farm', name: 'Farm', x: -20, z: 35, r: 9, ground: SOIL, building: { x: -30, z: 41, w: 6, d: 5 }, anim: 'dig',
    acts: ['Watering crops', 'Harvesting', 'Sowing seeds'], load: 'Hauling crops' },
  { id: 'dock', name: 'Fishing Dock', x: 10, z: 60, r: 5, ground: WOOD, building: { x: 18, z: 54, w: 5, d: 4 }, anim: 'cast',
    acts: ['Fishing', 'Mending nets', 'Watching the tide'], load: 'Hauling the catch' },
  { id: 'market', name: 'Market', x: 35, z: 23, r: 8, ground: PLAZA, building: { x: 43, z: 28, w: 7, d: 4 }, anim: 'talk',
    acts: ['Haggling', 'Checking prices', 'Running a stall'] },
  { id: 'lab', name: 'Alchemist', x: 41, z: -15, r: 7, ground: PLAZA, building: { x: 48, z: -18, w: 6, d: 7 }, anim: 'type',
    acts: ['Brewing potions', 'Mixing reagents', 'Reading the stars'] },
  { id: 'servers', name: 'Library', x: 15, z: -41, r: 7, ground: PLAZA, building: { x: 17, z: -49, w: 10, d: 4 }, anim: 'type',
    acts: ['Copying scrolls', 'Keeping the ledgers', 'Studying maps'] },
  { id: 'forge', name: 'Forge', x: -9, z: -44, r: 6, ground: ROCK, building: { x: -12, z: -51, w: 6, d: 4 }, anim: 'swing',
    acts: ['Forging tools', 'Repairing gear', 'Stoking the furnace'], load: 'Hauling tools' }
];
const PORTAL = { x: 0, z: 0, r: 4 };
// The castle hill. It sits where nothing else is ever built, so adding it moved no building or road.
const HILL = { x: 32, z: -38, r: 8 };

const idx = (cx, cz) => cz * SIZE + cx;
const toCell = (v) => Math.max(0, Math.min(SIZE - 1, Math.floor(v + HALF)));
const centre = (c) => c - HALF + 0.5;

// A coastline of its own for each seed: the distance from the middle to the shore in every direction.
// It bulges and pinches into headlands and bays, but never cuts into anything that has to be on land.
function coastline(seed) {
  const rnd = mulberry(hash('coast:' + seed));
  const waves = [2, 3, 4, 5, 7].map((k) => ({ k, size: (rnd() * 13) / Math.sqrt(k), turn: rnd() * 6.283 }));
  const marks = Array.from({ length: 5 }, (_, i) => ({ a: rnd() * 6.283, width: 0.14 + rnd() * 0.22, size: (i < 3 ? -1 : 1) * (8 + rnd() * 12) }));
  const base = 54 + rnd() * 6;
  const kept = STATIONS.filter((s) => s.id !== 'dock').flatMap((s) => [
    [s.x, s.z, s.r + 4], [s.building.x, s.building.z, Math.hypot(s.building.w, s.building.d) / 2 + 3]
  ]).concat([[HILL.x, HILL.z, HILL.r + 4]]);
  return (a) => {
    let r = base;
    for (const w of waves) r += Math.sin(a * w.k + w.turn) * w.size;
    for (const m of marks) { const off = Math.atan2(Math.sin(a - m.a), Math.cos(a - m.a)); r += m.size * Math.exp(-((off / m.width) ** 2)); }
    r = Math.max(43, Math.min(70, r));
    for (const [x, z, pad] of kept) {
      const d = Math.hypot(x, z), off = a - Math.atan2(z, x), side = d * Math.sin(off);
      if (Math.cos(off) > 0 && Math.abs(side) < pad) r = Math.max(r, d * Math.cos(off) + Math.sqrt(pad * pad - side * side));
    }
    return Math.min(70.5, r);
  };
}
const round = (a) => 65 + Math.sin(a * 3 + 1) * 1.8 + Math.sin(a * 7) * 1.1;

// The fishing dock moves with the shore.
function placeStations(coast) {
  return STATIONS.map((s) => {
    if (s.id !== 'dock') return s;
    const a = Math.atan2(s.z, s.x), r = coast(a) - 7, x = +(Math.cos(a) * r).toFixed(1), z = +(Math.sin(a) * r).toFixed(1);
    return Object.assign({}, s, { x, z, building: Object.assign({}, s.building, { x: x + s.building.x - s.x, z: z + s.building.z - s.z }) });
  });
}

// Without a seed the island is round.
function createMap(seed) {
  const coast = seed ? coastline(seed) : round, stations = seed ? placeStations(coast) : STATIONS;
  const rnd = mulberry(1337);
  const ground = new Uint8Array(SIZE * SIZE), blocked = new Uint8Array(SIZE * SIZE), decor = [];

  for (let cz = 0; cz < SIZE; cz++) for (let cx = 0; cx < SIZE; cx++) {
    const x = centre(cx), z = centre(cz), a = Math.atan2(z, x);
    const edge = coast(a);
    const d = Math.hypot(x, z);
    ground[idx(cx, cz)] = d > edge ? WATER : d > edge - 3 ? SAND : GRASS;
  }
  const paint = (x0, z0, r, type) => {
    for (let cz = 0; cz < SIZE; cz++) for (let cx = 0; cx < SIZE; cx++) {
      if (Math.hypot(centre(cx) - x0, centre(cz) - z0) <= r) ground[idx(cx, cz)] = type;
    }
  };
  for (const s of stations) {   // a road from the plaza to each station, then the station's own ground
    const steps = Math.ceil(Math.hypot(s.x, s.z) * 2);
    for (let i = 0; i <= steps; i++) {
      const x = s.x * i / steps, z = s.z * i / steps;
      for (let dx = -1; dx <= 0; dx++) for (let dz = -1; dz <= 0; dz++) ground[idx(toCell(x + dx), toCell(z + dz))] = ROAD;
    }
  }
  for (const s of stations) paint(s.x, s.z, s.r + 0.5, s.ground);
  paint(PORTAL.x, PORTAL.z, 7, PLAZA);

  for (let cz = 0; cz < SIZE; cz++) for (let cx = 0; cx < SIZE; cx++) if (ground[idx(cx, cz)] === WATER) blocked[idx(cx, cz)] = 1;
  for (const s of stations) {
    const b = s.building;
    for (let cz = toCell(b.z - b.d / 2); cz <= toCell(b.z + b.d / 2 - 0.01); cz++)
      for (let cx = toCell(b.x - b.w / 2); cx <= toCell(b.x + b.w / 2 - 0.01); cx++) blocked[idx(cx, cz)] = 1;
  }

  // Nobody walks through the hill.
  const onHill = (x, z, extra = 0) => Math.hypot(x - HILL.x, z - HILL.z) <= HILL.r + extra;
  for (let cz = 0; cz < SIZE; cz++) for (let cx = 0; cx < SIZE; cx++) if (onHill(centre(cx), centre(cz))) blocked[idx(cx, cz)] = 1;
  // Ground is set aside now for everything a realm might build, so routes never have to change later.
  const reserved = new Uint8Array(SIZE * SIZE);
  const fits = (x0, z0, w, d) => {
    for (let cz = z0 - 1; cz <= z0 + d; cz++) for (let cx = x0 - 1; cx <= x0 + w; cx++) {   // one clear cell all round
      if (cx < 0 || cz < 0 || cx >= SIZE || cz >= SIZE) return false;
      const i = idx(cx, cz), x = centre(cx), z = centre(cz);
      if (reserved[i] || blocked[i] || ground[i] !== GRASS || Math.hypot(x, z) < 8) return false;
      if (stations.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + 1)) return false;
    }
    return true;
  };
  const spots = [];
  for (let cz = 0; cz < SIZE; cz++) for (let cx = 0; cx < SIZE; cx++) spots.push([cx, cz, rnd() * 9]);
  const plots = [];
  for (const [kind, need] of WANTED) {   // big ones first; each takes the free spot nearest its preferred distance
    const { w, d } = KINDS[kind], ideal = kind === 'tower' ? 52 : kind === 'house' ? 0 : 22;
    const score = ([cx, cz, jitter]) => Math.abs(Math.hypot(centre(cx) + (w - 1) / 2, centre(cz) + (d - 1) / 2) - ideal) + jitter;
    let best = null, bestScore = Infinity;
    for (const spot of spots) {
      const s = score(spot);
      if (s < bestScore && fits(spot[0], spot[1], w, d)) { best = spot; bestScore = s; }
    }
    if (!best) continue;
    for (let z = best[1]; z < best[1] + d; z++) for (let x = best[0]; x < best[0] + w; x++) reserved[idx(x, z)] = 1;
    plots.push({ kind, need, x: best[0] - HALF + w / 2, z: best[1] - HALF + d / 2, w, d });
  }
  for (const [radius, needs] of ROAD_RINGS) needs.forEach((need, part) => {
    const cells = [], seen = new Set();
    for (let a = part / needs.length; a < (part + 1) / needs.length; a += 0.002) {
      const cx = toCell(Math.cos(a * Math.PI * 2) * radius), cz = toCell(Math.sin(a * Math.PI * 2) * radius), i = idx(cx, cz);
      if (!seen.has(i) && ground[i] === GRASS && !reserved[i] && !blocked[i]) cells.push([centre(cx), centre(cz)]);
      seen.add(i);
    }
    if (!cells.length) return;
    const mid = cells[cells.length >> 1];
    plots.push({ kind: 'road', need, x: mid[0], z: mid[1], cells });
  });
  plots.sort((a, b) => a.need - b.need);
  for (const p of plots) if (p.kind === 'road') for (const [x, z] of p.cells) reserved[idx(toCell(x), toCell(z))] = 2;
  for (let i = 0; i < reserved.length; i++) if (reserved[i] === 1) blocked[i] = 1;

  const clearOfWork = (x, z, pad) => Math.hypot(x, z) > 9 && stations.every((s) =>
    Math.hypot(x - s.x, z - s.z) > s.r + pad && (Math.abs(x - s.building.x) > s.building.w / 2 + 1 || Math.abs(z - s.building.z) > s.building.d / 2 + 1));
  const scatter = (kind, count, pick) => {
    let placed = 0;
    for (let tries = 0; placed < count && tries < count * 40; tries++) {
      const p = pick(), cx = toCell(p.x), cz = toCell(p.z), i = idx(cx, cz);
      if (blocked[i] || reserved[i] || ground[i] !== GRASS || !clearOfWork(p.x, p.z, 0.8)) continue;
      blocked[i] = 1;
      decor.push({ k: kind, x: centre(cx), z: centre(cz), s: +(0.75 + rnd() * 0.6).toFixed(2), r: +(rnd() * 6.28).toFixed(2) });
      placed++;
    }
  };
  const near = (x, z, spread) => () => ({ x: x + (rnd() - 0.5) * spread, z: z + (rnd() - 0.5) * spread });
  scatter('tree', 220, near(-44, 9, 40));
  scatter('tree', 300, () => ({ x: (rnd() - 0.5) * 128, z: (rnd() - 0.5) * 128 }));
  scatter('rock', 55, near(-35, -29, 36));
  scatter('rock', 45, () => ({ x: (rnd() - 0.5) * 128, z: (rnd() - 0.5) * 128 }));

  // Cells that cannot be reached from the portal are closed off, so nobody is ever sent somewhere unreachable.
  const reach = field(blocked, toCell(PORTAL.x), toCell(PORTAL.z));
  for (let i = 0; i < blocked.length; i++) if (reach[i] < 0) blocked[i] = 1;

  return { size: SIZE, ground, blocked, decor: decor.filter((d) => !onHill(d.x, d.z, 1)), plots, stations, coast, portal: PORTAL, hill: HILL };
}

// Walking distance from every cell to one destination (8 directions, without cutting corners).
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function neighbours(blocked, c, visit) {
  const cx = c % SIZE, cz = (c / SIZE) | 0;
  for (const [dx, dz] of STEPS) {
    const x = cx + dx, z = cz + dz;
    if (x < 0 || z < 0 || x >= SIZE || z >= SIZE || blocked[idx(x, z)]) continue;
    if (dx && dz && (blocked[idx(cx + dx, cz)] || blocked[idx(cx, cz + dz)])) continue;
    visit(idx(x, z));
  }
}
function field(blocked, cx, cz) {
  const dist = new Int16Array(SIZE * SIZE).fill(-1), queue = new Int32Array(SIZE * SIZE);
  let head = 0, tail = 0;
  queue[tail++] = idx(cx, cz); dist[idx(cx, cz)] = 0;
  while (head < tail) {
    const c = queue[head++];
    neighbours(blocked, c, (n) => { if (dist[n] < 0) { dist[n] = dist[c] + 1; queue[tail++] = n; } });
  }
  return dist;
}

// True when a straight walk between two points stays on open ground.
function clearLine(blocked, x0, z0, x1, z1) {
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.2);
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    for (const ox of [-0.2, 0.2]) for (const oz of [-0.2, 0.2]) if (blocked[idx(toCell(x + ox), toCell(z + oz))]) return false;
  }
  return true;
}

// Islands share one bounded store of routes, so memory does not grow with the number of coins.
let routers = 0;
const cache = new Map();
function createRouter(map) {
  const own = ++routers * SIZE * SIZE;
  const fieldFor = (goal) => {
    let f = cache.get(own + goal);
    if (!f) {
      if (cache.size >= 1500) cache.clear();   // keeps memory bounded when goals move, as in a fight
      f = field(map.blocked, goal % SIZE, (goal / SIZE) | 0); cache.set(own + goal, f);
    }
    return f;
  };
  const open = (x, z) => !map.blocked[idx(toCell(x), toCell(z))];
  // Returns waypoints [[x, z], ...] from one open point to another, straightened where possible.
  function path(from, to) {
    const goal = idx(toCell(to[0]), toCell(to[1])), f = fieldFor(goal);
    let c = idx(toCell(from[0]), toCell(from[1]));
    if (f[c] < 0) return null;
    const raw = [from];
    while (c !== goal) {
      let best = c;
      neighbours(map.blocked, c, (n) => { if (f[n] >= 0 && f[n] < f[best]) best = n; });
      if (best === c) return null;
      c = best;
      if (c !== goal) raw.push([centre(c % SIZE), centre((c / SIZE) | 0)]);
    }
    raw.push(to);
    const out = [raw[0]];
    for (let i = 0; i < raw.length - 1;) {
      let j = raw.length - 1;
      while (j > i + 1 && !clearLine(map.blocked, raw[i][0], raw[i][1], raw[j][0], raw[j][1])) j--;
      out.push(raw[j]); i = j;
    }
    return out.map((p) => [+p[0].toFixed(2), +p[1].toFixed(2)]);
  }
  // A random open point inside a circle.
  function spot(area, rnd) {
    for (let i = 0; i < 60; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * area.r, x = area.x + Math.cos(a) * r, z = area.z + Math.sin(a) * r;
      if (open(x, z) && open(x + 0.25, z + 0.25) && open(x - 0.25, z - 0.25)) return [+x.toFixed(2), +z.toFixed(2)];
    }
    return [area.x, area.z];
  }
  return { path, spot, open };
}

module.exports = { createMap, createRouter, SIZE, WATER };
