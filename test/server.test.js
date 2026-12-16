'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { Keypair } = require('@solana/web3.js');
const { createCoin } = require('../world/coin');
const { fakeAddress } = require('../world/holders');

const MINT = { decimals: 6, supply: 1000_000000n };

test('ranks, supply share, holding time and leaderboards', () => {
  const coin = createCoin({ maxAgents: 1 }), a = fakeAddress(), b = fakeAddress();
  coin.update([{ w: a, units: 300_000000n }], MINT, 1000);
  coin.update([{ w: b, units: 500_000000n }, { w: a, units: 300_000000n }], MINT, 5000);
  const board = coin.leaderboard();
  assert.deepStrictEqual(board.holders.map((r) => [r.w, r.bal, r.pct, r.rank]), [[b, 500, 50, 1], [a, 300, 30, 2]]);
  assert.strictEqual(board.longest[0].w, a);
  assert.strictEqual(coin.sim.agents.size, 1);   // only the biggest gets an agent at this limit
});

test('a short absence keeps the history, a long one starts over', () => {
  const coin = createCoin({ maxAgents: 10 }), a = fakeAddress(), row = [{ w: a, units: 1n }];
  coin.update(row, MINT, 1000);
  coin.records.get(a).crates = 7;
  coin.update([], MINT, 2000);
  coin.update(row, MINT, 3000);
  assert.strictEqual(coin.records.get(a).crates, 7);
  coin.update([], MINT, 4000);
  coin.update(row, MINT, 4000 + 11 * 60000);
  assert.strictEqual(coin.records.get(a).crates, 0);
});

test('admin adds coins, each has its own holders, and they survive a restart', async () => {
  const wallets = {}, mints = [1, 2].map(() => Keypair.generate().publicKey.toBase58());
  mints.forEach((m, i) => { wallets[m] = Array.from({ length: i + 2 }, () => Keypair.generate().publicKey); });
  const rpc = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const { method, params } = JSON.parse(body);
      if (method === 'getAccountInfo') return res.end(JSON.stringify({ result: { value: wallets[params[0]] ? { owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', data: { parsed: { type: 'mint', info: { decimals: 6, supply: '100000000' } } } } : null } }));
      const mint = params[1].filters[0].memcmp.bytes;
      res.end(JSON.stringify({ result: wallets[mint].map((w) => { const d = Buffer.alloc(40); w.toBuffer().copy(d); d.writeBigUInt64LE(1000000n, 32); return { account: { data: [d.toString('base64'), 'base64'] } }; }) }));
    });
  });
  await new Promise((r) => rpc.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-')), port = 3300 + Math.floor(Math.random() * 500), base = `http://127.0.0.1:${port}`;
  const env = { PATH: process.env.PATH, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dir, ADMIN_TOKEN: 'pw', MARKET: 'off', CLUSTER: 'mainnet', RPC_URL: `http://127.0.0.1:${rpc.address().port}` };
  const boot = async () => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env });
    await new Promise((resolve, reject) => { child.stdout.on('data', resolve); child.on('exit', reject); });
    return child;
  };
  const get = async (p) => (await fetch(base + p)).json();
  const admin = async (method, p, body, token = 'pw') => { const r = await fetch(base + p, { method, headers: { 'x-admin-token': token }, body: body && JSON.stringify(body) }); return { status: r.status, data: await r.json() }; };
  const settle = () => new Promise((r) => setTimeout(r, 500));
  let server = await boot();
  try {
    assert.deepStrictEqual((await get('/api/coins')).coins.map((c) => c.ca), ['demo']);
    assert.strictEqual((await admin('POST', '/api/admin/coins', { ca: mints[0] }, 'nope')).status, 401);
    assert.strictEqual((await admin('POST', '/api/admin/coins', { ca: Keypair.generate().publicKey.toBase58() })).status, 400);
    for (const [i, ca] of mints.entries()) assert.strictEqual((await admin('POST', '/api/admin/coins', { ca, name: 'Coin ' + i, symbol: 'C' + i })).status, 200);
    await settle();
    assert.deepStrictEqual((await get('/api/coins')).coins.map((c) => [c.name, c.holders, c.agents]), [['Coin 0', 2, 2], ['Coin 1', 3, 3]]);
    // Only one coin is the founder at a time, and it stays so across a restart.
    await admin('POST', '/api/admin/founder/' + mints[0]);
    assert.deepStrictEqual((await admin('POST', '/api/admin/founder/' + mints[1])).data.coins.map((c) => c.founder), [false, true]);
    const before = (await get(`/api/coins/${mints[1]}/leaderboard`)).longest.map((r) => r.since);

    const closed = new Promise((r) => server.on('exit', r));
    server.kill('SIGTERM'); await closed;
    server = await boot();
    await settle();
    assert.deepStrictEqual((await get('/api/coins')).coins.map((c) => c.name), ['Coin 0', 'Coin 1']);
    assert.deepStrictEqual((await get(`/api/coins/${mints[1]}/leaderboard`)).longest.map((r) => r.since), before);
    assert.deepStrictEqual((await get('/api/coins')).coins.map((c) => c.founder), [false, true]);
    assert.strictEqual((await admin('DELETE', '/api/admin/coins/' + mints[0])).data.coins.length, 1);
    assert.strictEqual((await fetch(`${base}/api/coins/${mints[0]}/world`)).status, 404);
  } finally { server.kill('SIGKILL'); rpc.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
