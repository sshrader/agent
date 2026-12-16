import { square } from './square.js';
import { showPlatform } from './platform-admin.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text) => { const e = document.createElement(tag); e.textContent = text || ''; return e; };
let token = '';
try { token = sessionStorage.getItem('adminToken') || ''; } catch (e) { /* storage blocked */ }

async function call(path, method = 'GET', body) {
  $('msg').textContent = method === 'GET' ? '' : 'Working...';
  try {
    const res = await fetch(path, { method, headers: { 'x-admin-token': token }, body: body && JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) { $('msg').textContent = data.error; return false; }
    $('msg').textContent = data.stored ? (method === 'GET' ? '' : 'Saved.') : 'Done, but it could not be saved to disk.';
    $('login').hidden = true; $('tools').hidden = false; $('temp').hidden = !data.temporary;
    $('coins').replaceChildren(...data.coins.filter((c) => !c.demo).map((c) => {
      const li = el('li'), left = el('div'), a = el('a', `${c.name} ($${c.symbol})${c.cluster === 'devnet' ? ' [devnet]' : ''}${c.founder ? ' [founder]' : ''}`), remove = el('button', 'Remove');
      a.href = '/c/' + c.ca; a.className = 'coin';
      left.append(a, el('code', c.ca), el('span', c.error ? 'Error: ' + c.error : c.holders === null ? 'Reading holders...' : `${c.holders} holders`));
      remove.addEventListener('click', () => {
        if (!confirm(`Remove ${c.name}? Its leaderboard history is deleted.`)) return;
        // A coin launched here has its image and details hosted by this site.
        const erase = c.launched && confirm('Also delete its hosted image and details? Only for content that should not be online. This cannot be undone.');
        call('/api/admin/coins/' + c.ca + (erase ? '?erase=1' : ''), 'DELETE');
      });
      const raid = el('button', 'Send a bear raid');
      raid.addEventListener('click', () => call('/api/admin/raid/' + c.ca, 'POST'));
      const founder = el('button', c.founder ? 'Unset founder' : 'Make founder');
      founder.addEventListener('click', () => call('/api/admin/founder/' + c.ca, c.founder ? 'DELETE' : 'POST'));
      // The server refuses to remove this one, so say why here rather than after the click.
      if (c.pinned) {
        remove.disabled = true;
        left.append(el('span', 'Set by TOKEN_CA in Railway. Delete that variable and redeploy, then remove it here.'));
      }
      li.append(left, founder, raid, remove);
      return li;
    }));
    return true;
  } catch (e) { $('msg').textContent = 'The server did not answer.'; return false; }
}
async function signIn() {
  if (await call('/api/admin/coins')) {
    showPlatform(); try { sessionStorage.setItem('adminToken', token); } catch (e) { /* storage blocked */ } }
}
$('login').addEventListener('submit', (e) => { e.preventDefault(); token = $('token').value; signIn(); });
$('add').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = { ca: $('ca').value.trim(), name: $('name').value, symbol: $('symbol').value, minHold: $('minHold').value, cluster: $('cluster').value, creator: $('creator').value.trim() };
  if ($('logo').files[0]) {
    try { body.image = await square($('logo').files[0]); } catch (err) { $('msg').textContent = err.message; return; }
  }
  if (await call('/api/admin/coins', 'POST', body)) $('add').reset();
});
if (token) signIn();
