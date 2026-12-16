'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createSim } = require('../world/sim');
const { fakeAddress } = require('../world/holders');

test('every holder gets one agent, and it goes when the holder does', () => {
  const sim = createSim(), a = fakeAddress(), b = fakeAddress();
  sim.sync([a, b, a], 1000);
  assert.strictEqual(sim.agents.size, 2);
  sim.takeChanges();
  sim.sync([b], 2000);
  assert.deepStrictEqual(sim.takeChanges().gone.length, 1);
  assert.ok(sim.agents.has(b) && !sim.agents.has(a));
});

test('a wallet always gets the same agent', () => {
  const w = fakeAddress(), look = () => { const s = createSim(); s.sync([w]); const { n, hue } = s.snapshot()[0]; return n + hue; };
  assert.strictEqual(look(), look());
});

test('the agent limit holds', () => {
  const sim = createSim({ maxAgents: 3 });
  sim.sync(Array.from({ length: 10 }, fakeAddress));
  assert.strictEqual(sim.agents.size, 3);
});

test('agents never walk through water or buildings', () => {
  const sim = createSim();
  sim.sync(Array.from({ length: 200 }, fakeAddress), 0);
  for (let now = 0; now < 30 * 60000; now += 5000) {
    sim.tick(now);
    const changes = sim.takeChanges();
    for (const a of (changes && changes.up) || []) {
      for (let i = 1; i < a.p.length; i++) {
        const [x0, z0] = a.p[i - 1], [x1, z1] = a.p[i], steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25) || 1;
        for (let s = 0; s <= steps; s++) {
          const x = x0 + (x1 - x0) * s / steps, z = z0 + (z1 - z0) * s / steps;
          assert.ok(sim.router.open(x, z), `blocked at ${x},${z} on the way to ${a.st}`);
        }
      }
    }
  }
});

test('every station can be reached from the portal', () => {
  const sim = createSim();
  for (const s of sim.map.stations) for (let i = 0; i < 20; i++) {
    const to = sim.router.spot(s, Math.random), path = sim.router.path([0, 0], to);
    assert.ok(path, s.id);
  }
});

test('an ordered agent goes where it is told and stays on that job', () => {
  const sim = createSim();
  sim.sync(['A'], 0);
  assert.strictEqual(sim.setTask('A', 'nowhere', 100), false);
  assert.strictEqual(sim.setTask('A', 'farm', 100), true);
  const a = sim.agents.get('A'), places = new Set();
  for (let now = 100; now < 600000; now += 1000) { sim.tick(now); places.add(a.at); }
  assert.deepStrictEqual([...places].sort(), ['farm', 'market']);   // farms, and carries the crops to market
});

test('the creator is the only King, and can be named after the realm is running', () => {
  const sim = createSim();
  sim.sync(['A', 'B'], 0);
  sim.takeChanges();
  sim.setKing('B');
  assert.deepStrictEqual(sim.takeChanges().up.map((a) => [a.w, a.king]), [['B', 1]]);
  sim.setKing('A');
  assert.deepStrictEqual(sim.takeChanges().up.map((a) => [a.w, a.king]).sort(), [['A', 1], ['B', 0]]);
});
