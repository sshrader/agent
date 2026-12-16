// The "Launch a coin" form. The launch itself is built and checked by launch-kit.js, which loads only when it is needed.
import { findWallet, connect, sign, NO_WALLET } from './wallet.js';
import { square } from './square.js';

const $ = (id) => document.getElementById(id);
const form = $('launchForm'), log = $('log'), done = $('done');
let info = null, image = null;

const post = async (url, body, token) => {
  const r = await fetch(url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'The server replied ' + r.status);
  return data;
};
const link = (text, href) => { const a = document.createElement('a'); a.textContent = text; a.href = href; if (/^https:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; } return a; };
// One line in a log. Returns the function that reports how it ended.
export function step(label, to = log) {
  const li = document.createElement('li');
  li.textContent = label;
  to.append(li);
  return (status, detail, href) => {
    li.className = status;
    li.textContent = label + (detail ? ': ' + detail : '');
    if (href) li.append(' ', link('View', href));
  };
}

let kit = null;
export function loadKit() {
  kit = kit || new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/launch-kit.js';
    s.onload = () => resolve(window.LaunchKit);
    s.onerror = () => { kit = null; s.remove(); reject(new Error('The launcher did not load. Reload the page.')); };
    document.head.append(s);
  });
  return kit;
}

form.image.addEventListener('change', async () => {
  image = null; $('thumb').hidden = true;
  if (!form.image.files[0]) return;
  try { image = await square(form.image.files[0]); $('thumb').src = image; $('thumb').hidden = false; }
  catch (e) { form.image.value = ''; step(e.message)('err'); }
});

const GMGN = 'https://gmgn.ai/sol/token/';
// GMGN is opened in a tab made while the click still counts, or the browser would block it. The tab says what it waits for.
function waitingTab() {
  let tab = null;
  try {
    tab = window.open('about:blank', '_blank');
    tab.document.title = 'Waiting for your coin';
    tab.document.body.textContent = 'Approve the launch in your wallet. This tab then opens your coin on GMGN.';
  } catch (e) { /* blocked: the link after the launch still works */ }
  return tab;
}

const PUMP_PAGE = 'https://pump.fun/coin/';
// A pump.fun coin whose fee split did not go through cannot be listed until it has one. This sends it again.
function splitButton(result, token, after, user, wallet) {
  const add = document.createElement('button');
  add.type = 'button'; add.className = 'gold'; add.textContent = 'Add the fee split';
  add.addEventListener('click', async () => {
    add.disabled = true;
    try {
      result.splitSignature = await (await loadKit()).addPumpSplit({ cluster: info.cluster, wallet, user, platform: info.pump, mint: result.mint }, step);
      await list(result, token, after);
    } catch (e) { add.disabled = false; step(e.message || String(e))('err'); }
  });
  return add;
}

// Asks the server to list a launched coin, with a button to try again if the network is slow to show it.
async function list(result, token, after, retry) {
  const s = step('Open the realm');
  done.replaceChildren();
  try {
    await post('/api/launch/listed', { mint: result.mint, signature: result.signature, splitSignature: result.splitSignature }, token);
    s('ok', 'Your realm is open');
    done.append(link('Enter your realm', '/c/' + result.mint));
    if (info.cluster === 'mainnet') done.append(link('Open in GMGN', GMGN + result.mint));
    if (info.cluster === 'mainnet' && result.venue === 'pump') done.append(link('Open on pump.fun', PUMP_PAGE + result.mint));
    if (after === 'realm') location.assign('/c/' + result.mint);
  } catch (e) {
    s('err', e.message);
    const again = document.createElement('button');
    again.type = 'button'; again.className = 'gold'; again.textContent = 'List my coin';
    again.addEventListener('click', () => { again.disabled = true; list(result, token, after, retry); });
    done.append('Coin address: ' + result.mint + ' ', again);
    if (retry) done.append(retry);
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  log.replaceChildren(); done.replaceChildren();
  const fields = $('fields');
  fields.disabled = true;
  let current = null, tab = null;
  const after = form.elements.after.value;
  const begin = (label) => (current = step(label));
  try {
    const wallet = findWallet();
    if (!wallet) throw new Error(NO_WALLET);
    if (typeof wallet.signAllTransactions !== 'function') throw new Error('This wallet cannot approve a launch. Use Phantom or Solflare.');
    if (!image) throw new Error('Choose an image.');
    const buy = Number(form.buy.value);
    if (!(buy >= 0 && buy <= info.maxBuy)) throw new Error('The first buy must be between 0 and ' + info.maxBuy + ' SOL.');
    const name = form.elements.name.value.trim(), symbol = form.symbol.value.trim();

    if (after === 'gmgn') tab = waitingTab();
    let s = begin('Connect wallet');
    const user = await connect(wallet);
    s('ok', user.slice(0, 4) + '...' + user.slice(-4));

    s = begin('Sign in (free, sends nothing)');
    const { nonce, message } = await post('/api/launch/challenge', { wallet: user });
    const signature = await sign(wallet, message);
    const { token } = await post('/api/launch/session', { wallet: user, nonce, signature });
    s('ok');

    s = begin('Save image and details');
    const { id, uri } = await post('/api/launch/metadata', { name, symbol, image, description: form.description.value, website: form.website.value, twitter: form.twitter.value }, token);
    s('ok');

    const LaunchKit = await loadKit();
    window.LAUNCH_DEVNET_PROXY = info.devnetProxy;
    const venue = form.elements.venue.value, coins = [{ id, name, symbol, uri, buySol: buy }];
    const [result] = venue === 'pump'
      ? await LaunchKit.launchPumpBatch({ cluster: info.cluster, wallet, user, platform: info.pump, coins }, begin)
      : await LaunchKit.launchBatch({ cluster: info.cluster, wallet, user, programId: info.program, platformId: info.platformId, coins }, begin);
    result.venue = venue;
    if (result.ok && tab && !tab.closed) {
      try { tab.opener = null; } catch (e) { /* already cut */ }
      tab.location.href = GMGN + result.mint;
      tab = null;
    }
    if (result.ok || result.unknown) await list(result, token, after, result.splitError ? splitButton(result, token, after, user, wallet) : null);
  } catch (e) {
    console.error(e);
    const text = e && e.code === 4001 ? 'You declined the request.' : (e && e.message) || String(e);
    // The kit marks its own failed steps; anything else is reported on the step that was running.
    if (!log.querySelector('li.err')) (current || step('Could not launch'))('err', text);
  } finally {
    if (tab) tab.close();   // the coin did not launch
    fields.disabled = false;
  }
});

(async () => {
  const net = $('net');
  try { info = await (await fetch('/api/launch/info')).json(); } catch (e) { net.textContent = 'The launcher is not answering. Reload the page.'; return; }
  if (!info.open) { net.textContent = 'Launching is closed right now.'; return; }
  if (info.cluster === 'devnet') {
    net.textContent = 'Devnet test mode: coins made here use free test SOL and are worth nothing. ';
    net.append(link('Get test SOL', 'https://faucet.solana.com'));
  } else net.textContent = 'Live on mainnet: launching spends real SOL and cannot be undone. Coins can lose all their value.';
  // GMGN only shows real coins, so there is nothing to open for a devnet one.
  if (info.cluster !== 'mainnet') {
    const gmgn = form.elements.after.querySelector('[value="gmgn"]');
    gmgn.disabled = true;
    gmgn.textContent += ' (mainnet only)';
  }
  form.buy.max = info.maxBuy;
  const pick = form.elements.venue, note = () => {
    const share = info.pump ? info.pump.bps / 100 : 0;
    $('venueNote').textContent = pick.value === 'pump'
      ? `pump.fun: you keep ${100 - share}% of your coin's creator fees and this site gets ${share}%. Your wallet's first pump.fun launch asks for an extra approval or two.`
      : '';
  };
  if (!info.pump) { const o = pick.querySelector('[value="pump"]'); o.disabled = true; o.textContent += ' (not set up yet)'; }
  pick.addEventListener('change', note);
  note();
  $('fields').disabled = false;
})();
