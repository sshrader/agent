'use strict';
// How far one realm has been built.
const { KINDS, AGES } = require('./plots');

const MAX_SITES = 4, MAX_BUILDERS = 8;

function createTown(plots, saved) {
  const progress = plots.map((_, i) => Math.max(0, Math.min(1, Number(saved && saved[i]) || 0)));
  const sent = progress.slice(), dirty = new Set();
  let holders = 0;

  const wanted = (i) => plots[i].need <= holders || progress[i] >= 1;
  // The next few unfinished things the realm is big enough for.
  function sites() {
    const out = [];
    for (let i = 0; i < plots.length && out.length < MAX_SITES; i++) if (plots[i].need <= holders && progress[i] < 1) out.push(i);
    return out;
  }
  function work(i, amount) {   // amount in worker-seconds; negative is damage
    const before = progress[i];
    progress[i] = Math.max(0, Math.min(1, before + amount / KINDS[plots[i].kind].work));
    if (Math.abs(progress[i] - sent[i]) >= 0.02 || (progress[i] === 1 && before < 1)) { sent[i] = progress[i]; dirty.add(i); }
    return before < 1 && progress[i] === 1;
  }
  function summary() {
    let age = 0;
    AGES.forEach(([need], k) => { if (holders >= need) age = k; });
    const next = plots.find((p) => p.need > holders && p.kind !== 'road');
    return {
      holders, age: AGES[age][1], built: plots.filter((p, i) => p.kind !== 'road' && progress[i] >= 1).length,
      next: next ? { name: KINDS[next.kind].name, need: next.need } : null
    };
  }
  return {
    plots, progress, sites, work, wanted, summary,
    setHolders: (n) => { holders = n; },
    takeDirty: () => { const out = Array.from(dirty, (i) => [i, +progress[i].toFixed(3)]); dirty.clear(); return out; },
    name: (i) => KINDS[plots[i].kind].name,
    MAX_BUILDERS
  };
}

module.exports = { createTown };
