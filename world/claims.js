'use strict';
// Proves a visitor holds the key to a wallet, so they can give orders to that wallet's own agent.
// A free message signature; no transaction is ever built or sent. Sessions live in memory and last a day.
const crypto = require('crypto');
const { signedBy } = require('./launchpad');

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DAY = 86400000;
const fail = (status, message) => Object.assign(new Error(message), { status });

function createClaims({ siteName }) {
  const challenges = new Map(), sessions = new Map(), hits = new Map(), last = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of challenges) if (v.expires < now) challenges.delete(k);
    for (const [k, v] of sessions) if (v.until < now) sessions.delete(k);
    for (const [k, v] of last) if (now - v > 60000) last.delete(k);
    hits.clear();
  }, 60000).unref();

  function challenge(body, ip) {
    hits.set(ip, (hits.get(ip) || 0) + 1);
    if (hits.get(ip) > 20 || challenges.size > 5000) throw fail(429, 'Too many tries. Wait a minute.');
    const wallet = String(body.wallet || '');
    if (!ADDRESS.test(wallet)) throw fail(400, 'That wallet address looks wrong.');
    const nonce = crypto.randomBytes(16).toString('hex'), expires = Date.now() + 5 * 60000;
    const message = `${siteName}: claim your agent\nSign to show this wallet is yours. This sends no transaction and costs nothing.\nWallet: ${wallet}\nNonce: ${nonce}\nExpires: ${new Date(expires).toISOString()}`;
    challenges.set(nonce, { wallet, expires, message });
    return { nonce, message };
  }

  function session(body) {
    const nonce = String(body.nonce || ''), c = challenges.get(nonce);
    challenges.delete(nonce);   // good for one try
    if (!c || c.expires < Date.now() || c.wallet !== body.wallet || !signedBy(c.wallet, c.message, body.signature)) throw fail(401, 'The signature did not check out. Try again.');
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, { wallet: c.wallet, until: Date.now() + DAY });
    return { token, wallet: c.wallet };
  }

  // The wallet behind a token, allowing one order every couple of seconds.
  function order(token) {
    const s = sessions.get(String(token || ''));
    if (!s || s.until < Date.now()) throw fail(401, 'Sign in with your wallet again.');
    if (Date.now() - (last.get(s.wallet) || 0) < 2000) throw fail(429, 'Give your worker a moment before the next order.');
    last.set(s.wallet, Date.now());
    return s.wallet;
  }

  return { challenge, session, order };
}

module.exports = { createClaims };
