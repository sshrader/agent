'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createSim } = require('../world/sim');
const { createMap } = require('../world/map');
const { fakeAddress } = require('../world/holders');

const map = createMap();
const realm = (n, opts = {}) => {
  const sim = createSim(Object.assign({ map }, opts));
  sim.sync(Array.from({ length: n }, fakeAddress), 0);
  sim.town.setHolders(n);
  return sim;
};
const run = (sim, from, seconds, step = 500) => { for (let t = from; t <= from + seconds * 1000; t += step) { sim.tick(t); sim.takeChanges(); } return from + seconds * 1000; };
const finished = (sim) => map.plots.filter((p, i) => p.kind !== 'road' && sim.town.progress[i] >= 1);

test('every building found a plot', () => {
  const count = map.plots.filter((p) => p.kind !== 'road').length;
  assert.strictEqual(count, require('../world/plots').WANTED.length);
});

test('workers build only what the holder count has unlocked', () => {
  const sim = realm(60);
  run(sim, 0, 1200);
  const done = finished(sim);
  assert.ok(done.length >= 10, `only ${done.length}`);
  assert.ok(done.every((p) => p.need <= 60));
});

test('saved progress comes back', () => {
  const sim = realm(30);
  run(sim, 0, 600);
  const again = createSim({ map, town: sim.town.progress });
  assert.deepStrictEqual(again.town.progress, sim.town.progress);
});

test('a raid is fought and ends, and defenders get the credit', () => {
  const kills = new Map();
  const sim = realm(120, { onKill: (w, n) => kills.set(w, n) });
  let t = run(sim, 0, 600);
  assert.ok(sim.startRaid(t));
  const bears = sim.raid().bears.length;
  assert.strictEqual(sim.startRaid(t), false);
  run(sim, t, 100);
  assert.strictEqual(sim.raid(), null);
  const felled = Array.from(kills.values()).reduce((a, b) => a + b, 0);
  assert.ok(felled >= bears / 2, `${felled} of ${bears}`);
  assert.ok(Array.from(sim.agents.values()).every((a) => !a.foe && a.spd <= 3.8));
});

test('a longboat raid sails in first, then is fought like any other', () => {
  const sim = realm(6);
  let t = 1e6;
  assert.ok(sim.startRaid(t, 'boat', true));
  const raid = sim.raid();
  assert.strictEqual(raid.kind, 'boat');
  assert.ok(raid.boat.t1 > t && raid.bears.every((b) => b.t0 >= raid.boat.t1));
  assert.strictEqual(sim.realm().raid.boat.t1, raid.boat.t1);
  while (sim.raid()) sim.tick(t += 500);
});

test('one lone worker sees off a raid the King sends in good time', () => {
  const sim = realm(1);
  let t = 1e6;
  assert.ok(sim.startRaid(t, 'bears', true));
  const raid = sim.raid();
  while (sim.raid()) sim.tick(t += 500);
  assert.ok(raid.bears.every((b) => b.dead));
  assert.ok(t - 1e6 < 45000, `took ${(t - 1e6) / 1000}s`);
});
