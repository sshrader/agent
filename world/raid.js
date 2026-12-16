'use strict';
// A raid on the realm: bears from the shore, or raiders who sail in on a longboat. Workers and watchtowers drive them off.
// The fighting is the same for both, so every attacker is kept in `bears` whatever it looks like.
const SAIL_MS = 14000, REACH = 2.2, TOWER_REACH = 9, TOWER_DAMAGE = 0.5, LASTS_MS = 110000, SPEED = 1.7;

// Where something walking a route is at a given time.
function along(path, t0, speed, now) {
  let left = Math.max(0, ((now - t0) / 1000) * speed);
  for (let i = 1; i < path.length; i++) {
    const [x0, z0] = path[i - 1], [x1, z1] = path[i], len = Math.hypot(x1 - x0, z1 - z0);
    if (left < len) return [x0 + (x1 - x0) * (left / len), z0 + (z1 - z0) * (left / len)];
    left -= len;
  }
  return path[path.length - 1];
}

// `kind` is 'bears' or 'boat'. A raid the coin's creator sends (`summoned`) is half as big again.
function createRaid({ id, now, holders, map, router, town, rnd, kind = 'bears', summoned = false }) {
  const built = map.plots.map((p, i) => i).filter((i) => map.plots[i].kind !== 'road' && town.progress[i] >= 1);
  const target = built.length ? built[(rnd() * built.length) | 0] : -1;
  const goal = target >= 0 ? { x: map.plots[target].x, z: map.plots[target].z, r: map.plots[target].w / 2 + 2.5 } : { x: 0, z: 0, r: 6 };
  const side = rnd() * Math.PI * 2, beach = map.coast(side) - 4, shore = { x: Math.cos(side) * beach, z: Math.sin(side) * beach, r: 4 };
  const count = Math.max(4, Math.min(40, Math.round((4 + holders / 15) * (summoned ? 1.5 : 1))));
  const at = (d) => [+(Math.cos(side) * d).toFixed(1), +(Math.sin(side) * d).toFixed(1)];
  const boat = kind === 'boat' ? { from: at(map.coast(side) + 22), to: at(map.coast(side) + 1.5), t0: now, t1: now + SAIL_MS } : null;
  const landed = boat ? boat.t1 : now;
  const bears = [];
  for (let n = 0; n < count; n++) {
    const from = router.spot(shore, rnd), to = router.spot(goal, rnd), path = router.path(from, to);
    const hp = 14 + Math.min(40, holders / 20);   // bigger realms draw tougher bears
    if (path) bears.push({ id: n + 1, p: path, t0: landed + n * 700, spd: SPEED, hp, dead: false });
  }
  return { id, kind, boat, started: now, ends: landed + LASTS_MS, target, bears, damaged: false };
}

module.exports = { createRaid, along, REACH, TOWER_REACH, TOWER_DAMAGE };
