'use strict';
// One coin's world: its agents, and what is remembered about each of its holders.
const { createSim } = require('./sim');

const FORGET_MS = 10 * 60000;   // a wallet gone this long starts over if it comes back

// records: wallet -> { since, crates, gone }
function createCoin({ map, router, maxAgents, records = new Map(), town }) {
  let holders = [];
  const sim = createSim({
    map, router, maxAgents, town,
    kills: (w) => (records.get(w) || {}).kills || 0,
    onKill: (w, total) => { const r = records.get(w); if (r) r.kills = total; },
    crates: (w) => (records.get(w) || {}).crates || 0,
    onDeliver: (w, total) => { const r = records.get(w); if (r) r.crates = total; },
    task: (w) => (records.get(w) || {}).task || ''
  });

  // list: every holder as { w, units }, biggest first. mint: { decimals, supply }.
  function update(list, mint, now = Date.now()) {
    const unit = 10 ** mint.decimals, supply = Number(mint.supply);
    // A sudden rush of sellers brings the bears.
    const before = holders.length, lost = before - list.length;
    sim.town.setHolders(list.length);
    holders = list.map((h, i) => ({ w: h.w, bal: Number(h.units) / unit, pct: supply ? +((Number(h.units) / supply) * 100).toFixed(4) : 0, rank: i + 1 }));
    const present = new Set();
    for (const { w } of holders) {
      present.add(w);
      const r = records.get(w);
      if (!r || (r.gone && now - r.gone > FORGET_MS)) records.set(w, { since: now, crates: 0, gone: 0, kills: 0 });
      else r.gone = 0;
    }
    for (const [w, r] of records) {
      if (present.has(w)) continue;
      if (!r.gone) r.gone = now;
      else if (now - r.gone > FORGET_MS) records.delete(w);
    }
    sim.sync(holders.slice(0, maxAgents).map((h) => h.w), now);
    sim.setHoldings(holders);
    if (lost >= 3 && lost >= before * 0.05) sim.startRaid(now);
  }

  // Remembered with the holder's history, so it survives restarts.
  function order(wallet, task, now) {
    if (!sim.setTask(wallet, task, now)) return false;
    const r = records.get(wallet);
    if (r) r.task = task;
    return true;
  }

  function leaderboard(size = 25) {
    const rows = holders.map((h) => {
      const a = sim.agents.get(h.w), r = records.get(h.w);
      return { w: h.w, n: a ? a.n : null, bal: h.bal, pct: h.pct, rank: h.rank, since: r.since, crates: r.crates, kills: r.kills || 0 };
    });
    const top = (sort) => rows.slice().sort(sort).slice(0, size);
    return {
      holders: top((a, b) => a.rank - b.rank),
      longest: top((a, b) => a.since - b.since || a.rank - b.rank),
      workers: top((a, b) => b.crates - a.crates || a.rank - b.rank),
      defenders: top((a, b) => b.kills - a.kills || a.rank - b.rank)
    };
  }

  return { sim, records, update, order, leaderboard, count: () => holders.length };
}

module.exports = { createCoin };
