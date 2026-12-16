'use strict';
// SIMULATED holders, for the demo world. Real holders come from chain-holders.js in the same shape.
const crypto = require('crypto');
const { hash } = require('./random');

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const fakeAddress = () => Array.from({ length: 44 }, () => B58[crypto.randomInt(58)]).join('');
const DEMO_MINT = { decimals: 6, supply: 1_000_000_000_000000n };
const balanceOf = (w) => BigInt(1000 + (hash(w) % 100000) ** 2 % 5_000_000) * 1_000000n;

function demoHolders({ count = 150, everyMs = 4000 } = {}, onHolders) {
  const list = Array.from({ length: count }, fakeAddress);
  const push = () => onHolders(list.map((w) => ({ w, units: balanceOf(w) })).sort((a, b) => (b.units > a.units ? 1 : b.units < a.units ? -1 : 0)), DEMO_MINT);
  push();
  const timer = setInterval(() => {   // holders buy in and sell out, staying near the starting number
    const join = list.length < count * 0.85 || (list.length < count * 1.15 && Math.random() < 0.55);
    if (join) list.push(fakeAddress());
    else list.splice(crypto.randomInt(list.length), 1);
    push();
  }, everyMs);
  return () => clearInterval(timer);
}

module.exports = { demoHolders, fakeAddress };
