// "Claim your agent": sign in with the wallet, then choose what your own agent does.
import { findWallet, connect, sign, NO_WALLET } from './wallet.js';

const $ = (id) => document.getElementById(id);
const KEY = 'agentClaim';

export function setupClaim({ ca, stations, onClaimed, onFollow }) {
  const box = $('claim'), button = $('claimButton'), orders = $('orders'), task = $('task'), note = $('claimMsg');
  let claim = null;
  try { claim = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* storage blocked */ }
  const remember = (v) => { claim = v; try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch (e) { /* storage blocked */ } };
  const say = (text) => { note.textContent = text; note.hidden = !text; };
  task.replaceChildren(...[['', 'Wander freely'], ['build', 'Build the town']].concat(stations.map((s) => [s.id, s.acts + ' (' + s.name + ')']))
    .map(([value, label]) => { const o = document.createElement('option'); o.value = value; o.textContent = label; return o; }));
  box.hidden = false;

  const post = async (url, body, token) => {
    const r = await fetch(url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data.error || 'The server replied ' + r.status), { status: r.status });
    return data;
  };
  // Shows the order list once signed in and the wallet's agent is in this realm.
  function show(agent) {
    const mine = !!(claim && agent);
    orders.hidden = !mine;
    button.textContent = claim ? 'Use another wallet' : 'Claim my agent';
    if (mine) { $('mine').textContent = 'Your agent: ' + agent.n; if (document.activeElement !== task) task.value = agent.task || ''; }
  }

  $('followMine').addEventListener('click', onFollow);
  button.addEventListener('click', async () => {
    say('');
    if (claim) remember(null);
    const wallet = findWallet();
    if (!wallet) { say(NO_WALLET); show(null); return; }
    button.disabled = true;
    try {
      const address = await connect(wallet);
      const { nonce, message } = await post('/api/claim/challenge', { wallet: address });
      const { token } = await post('/api/claim/session', { wallet: address, nonce, signature: await sign(wallet, message) });
      remember({ wallet: address, token });
      if (!onClaimed(address)) say('That wallet holds none of this coin, so it has no agent here yet.');
    } catch (e) { say(e.code === 4001 ? 'You declined the request.' : e.message); }
    finally { button.disabled = false; }
  });
  task.addEventListener('change', async () => {
    say('');
    try { await post('/api/coins/' + ca + '/task', { task: task.value }, claim && claim.token); say('Order given.'); task.blur(); }
    catch (e) { if (e.status === 401) remember(null); say(e.message); task.blur(); }
  });
  return { show, wallet: () => claim && claim.wallet };
}
