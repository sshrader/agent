'use strict';
// Where the holder list comes from. A source calls onHolders(listOfWalletAddresses) whenever the list changes.
// For now the holders are SIMULATED. Reading a real mint's holders will be a second source with the same shape.
const crypto = require('crypto');

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const fakeAddress = () => Array.from({ length: 44 }, () => B58[crypto.randomInt(58)]).join('');

function demoHolders({ count = 150, everyMs = 4000 } = {}, onHolders) {
  const list = Array.from({ length: count }, fakeAddress);
  onHolders(list);
  const timer = setInterval(() => {   // holders buy in and sell out, staying near the starting number
    const join = list.length < count * 0.85 || (list.length < count * 1.15 && Math.random() < 0.55);
    if (join) list.push(fakeAddress());
    else list.splice(crypto.randomInt(list.length), 1);
    onHolders(list);
  }, everyMs);
  return () => clearInterval(timer);
}

module.exports = { demoHolders, fakeAddress };
