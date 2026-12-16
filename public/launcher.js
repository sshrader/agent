// The "Launch a coin" form. The launch itself is built and checked by launch-kit.js, which loads only when it is needed.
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
// One line in the launch log. Returns the function that reports how it ended.
function step(label) {
  const li = document.createElement('li');
  li.textContent = label;
  log.append(li);
  return (status, detail, href) => {
    li.className = status;
    li.textContent = label + (detail ? ': ' + detail : '');
    if (href) li.append(' ', link('View', href));
  };
}

// The first wallet the browser offers. Each signs for itself; the site never sees a key.
function findWallet() {
  const w = [window.phantom?.solana, window.solflare, window.backpack, window.solana];
  return w.find((p) => p && typeof p.signMessage === 'function' && typeof p.signAllTransactions === 'function') || null;
}
let kit = null;
function loadKit() {
  kit = kit || new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/launch-kit.js';
    s.onload = () => resolve(window.LaunchKit);
    s.onerror = () => { kit = null; s.remove(); reject(new Error('The launcher did not load. Reload the page.')); };
    document.head.append(s);
  });
  return kit;
}

// Crops the picture to a square PNG in the browser, so whatever was chosen is small and safe to host.
async function square(file) {
  if (file.size > 8 * 1024 * 1024) throw new Error('That image is too large (8 MB at most).');
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('That file could not be read as an image.'); });
  const side = Math.min(bitmap.width, bitmap.height);
  if (side < 64) throw new Error('That image is too small (64 pixels at least).');
  for (const size of [400, 256, 160]) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    c.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
    const url = c.toDataURL('image/png');
    if (url.length < 500000) return url;
  }
  throw new Error('That image is too detailed. Try a simpler one.');
}
form.image.addEventListener('change', async () => {
  image = null; $('thumb').hidden = true;
  if (!form.image.files[0]) return;
  try { image = await square(form.image.files[0]); $('thumb').src = image; $('thumb').hidden = false; }
  catch (e) { form.image.value = ''; step(e.message)('err'); }
});

// Asks the server to list a launched coin, with a button to try again if the network is slow to show it.
async function list(result, token) {
  const s = step('Open the realm');
  done.replaceChildren();
  try {
    await post('/api/launch/listed', { mint: result.mint, signature: result.signature }, token);
    s('ok', 'Your realm is open');
    done.append(link('Enter your realm', '/c/' + result.mint));
  } catch (e) {
    s('err', e.message);
    const again = document.createElement('button');
    again.type = 'button'; again.className = 'gold'; again.textContent = 'List my coin';
    again.addEventListener('click', () => { again.disabled = true; list(result, token); });
    done.append('Coin address: ' + result.mint + ' ', again);
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  log.replaceChildren(); done.replaceChildren();
  const fields = $('fields');
  fields.disabled = true;
  let current = null;
  const begin = (label) => (current = step(label));
  try {
    const wallet = findWallet();
    if (!wallet) throw new Error('No Solana wallet found. Install Phantom or Solflare, or open this page inside the wallet app.');
    if (!image) throw new Error('Choose an image.');
    const buy = Number(form.buy.value);
    if (!(buy >= 0 && buy <= info.maxBuy)) throw new Error('The first buy must be between 0 and ' + info.maxBuy + ' SOL.');
    const name = form.elements.name.value.trim(), symbol = form.symbol.value.trim();

    let s = begin('Connect wallet');
    const connected = await wallet.connect();
    const user = String((connected && connected.publicKey) || wallet.publicKey);
    s('ok', user.slice(0, 4) + '...' + user.slice(-4));

    s = begin('Sign in (free, sends nothing)');
    const { nonce, message } = await post('/api/launch/challenge', { wallet: user });
    const signed = await wallet.signMessage(new TextEncoder().encode(message), 'utf8');
    const signature = btoa(String.fromCharCode(...(signed.signature || signed)));
    const { token } = await post('/api/launch/session', { wallet: user, nonce, signature });
    s('ok');

    s = begin('Save image and details');
    const { id, uri } = await post('/api/launch/metadata', { name, symbol, image, description: form.description.value, website: form.website.value, twitter: form.twitter.value }, token);
    s('ok');

    const LaunchKit = await loadKit();
    window.LAUNCH_DEVNET_PROXY = info.devnetProxy;
    const [result] = await LaunchKit.launchBatch({
      cluster: info.cluster, wallet, user, programId: info.program, platformId: info.platformId,
      coins: [{ id, name, symbol, uri, buySol: buy }]
    }, begin);
    if (result.ok || result.unknown) await list(result, token);
  } catch (e) {
    console.error(e);
    const text = e && e.code === 4001 ? 'You declined the request.' : (e && e.message) || String(e);
    // The kit marks its own failed steps; anything else is reported on the step that was running.
    if (!log.querySelector('li.err')) (current || step('Could not launch'))('err', text);
  } finally { fields.disabled = false; }
});

(async () => {
  const net = $('net');
  try { info = await (await fetch('/api/launch/info')).json(); } catch (e) { net.textContent = 'The launcher is not answering. Reload the page.'; return; }
  if (!info.open) { net.textContent = 'Launching is closed right now.'; return; }
  if (info.cluster === 'devnet') {
    net.textContent = 'Devnet test mode: coins made here use free test SOL and are worth nothing. ';
    net.append(link('Get test SOL', 'https://faucet.solana.com'));
  } else net.textContent = 'Live on mainnet: launching spends real SOL and cannot be undone. Coins can lose all their value.';
  form.buy.max = info.maxBuy;
  $('fields').disabled = false;
})();
