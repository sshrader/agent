import { marketCap } from './money.js';
import { CREST } from './crest.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text ?? ''; if (cls) e.className = cls; return e; };
const ticker = (s) => '$' + s.replace(/^\$/, '');
const hue = (ca) => Array.from(ca).reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
$('crest').innerHTML = CREST;

function card(c) {
  const li = el('li'), badge = el(c.image ? 'img' : 'div', c.image ? '' : (c.symbol.replace(/^\$/, '')[0] || '?').toUpperCase(), 'badge'), stats = el('div', '', 'stats');
  if (c.image) { badge.src = c.image; badge.alt = ''; }
  else badge.style.background = `hsl(${hue(c.ca)} 55% 34%)`;
  const stat = (value, label) => { const d = el('div'); d.append(el('b', value), el('span', label)); return d; };
  stats.append(stat(c.holders === null ? '...' : c.holders.toLocaleString(), 'holders'), stat(c.agents.toLocaleString(), 'workers'));
  const go = el('a', 'Enter realm', 'gold');
  go.href = '/c/' + c.ca;
  if (c.market) stats.append(stat(marketCap(c.market), 'market cap'));
  const sub = el('div', ticker(c.symbol), 'ticker');
  if (c.cluster === 'devnet') sub.append(' ', el('span', 'Devnet test coin', 'tag'));
  li.append(badge, el('h3', c.name), sub, stats);
  if (c.error && c.holders === null) li.append(el('div', 'Holders cannot be read right now.'));
  if (c.demo) li.append(el('div', 'Practice realm with simulated holders'));
  else {
    const row = el('div', '', 'ca'), copy = el('button', 'Copy CA');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(c.ca); copy.textContent = 'Copied'; } catch (e) { copy.textContent = 'Copy failed'; }
      setTimeout(() => { copy.textContent = 'Copy CA'; }, 1500);
    });
    const code = el('code', c.ca.slice(0, 6) + '...' + c.ca.slice(-6));
    code.title = c.ca;
    row.append(code, copy);
    li.append(row);
  }
  li.append(go);
  return li;
}

let last = '';
async function draw() {
  let data;
  try { data = await (await fetch('/api/coins')).json(); } catch (e) { return; }
  document.title = data.site;
  $('title').textContent = data.site;
  document.querySelector('.side .brand').textContent = data.site;
  const coins = data.coins.slice().sort((a, b) => (b.holders || 0) - (a.holders || 0));
  const now = JSON.stringify(coins);
  if (now === last) return;   // leave the cards alone unless something changed
  last = now;
  // The founding coin, chosen on the admin page, stands apart from the others at the top.
  const founder = coins.find((c) => c.founder), others = coins.filter((c) => c !== founder);
  $('founding').hidden = !founder;
  $('founder').replaceChildren(...(founder ? [card(founder)] : []));
  $('realmsTitle').hidden = $('coins').hidden = !!founder && !others.length;
  $('coins').replaceChildren(...(others.length ? others.map(card) : [el('li', 'No realms yet.')]));
  // The live view shows the founding realm, or else the busiest one, and only changes if that stops being the choice.
  const frame = $('frame'), preview = $('preview');
  if (founder) { if (preview.parentNode !== $('founding')) $('founding').append(preview); }
  else if (preview.parentNode === $('founding')) $('coins').after(preview);
  if (coins.length && (founder ? founder.ca !== frame.dataset.ca : !coins.some((c) => c.ca === frame.dataset.ca))) {
    const c = founder || coins[0];
    frame.dataset.ca = c.ca;
    frame.src = `/c/${c.ca}?embed`;
    $('previewName').textContent = `${c.name} (${ticker(c.symbol)})`;
    $('previewGo').href = '/c/' + c.ca;
    $('preview').hidden = false;
  }
}

$('find').addEventListener('submit', async (e) => {
  e.preventDefault();
  const wallet = $('wallet').value.trim(), found = $('found');
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) { found.textContent = 'That does not look like a Solana wallet address.'; return; }
  let data;
  try { data = await (await fetch('/api/find/' + wallet)).json(); } catch (err) { found.textContent = 'Could not search. Try again.'; return; }
  if (!data.coins.length) { found.textContent = 'No worker yet for that wallet. Hold one of these coins and it will arrive within a minute or so.'; return; }
  found.replaceChildren(...data.coins.map((c) => {
    const a = el('a', `${c.agent} in ${c.name} (${ticker(c.symbol)})${c.rank ? `, #${c.rank} holder` : ''}`);
    a.href = `/c/${c.ca}#agent=${wallet}`;
    return a;
  }));
});
draw();
setInterval(draw, 10000);
