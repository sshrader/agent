// Connects to the shared world, plays back every agent's plan on the server clock, and runs the panels.
import { setupClaim } from './claim.js';
import { marketCap } from './money.js';
import { createScene } from './scene.js';

const $ = (id) => document.getElementById(id);
const agents = new Map();   // id -> agent
let built = [], raid = null, summary = null;
let offset = null, scene, world, followId = null, hoverAt = null, tab = 'holders';
const ca = location.pathname.split('/')[2];
const embed = new URLSearchParams(location.search).has('embed');   // the live preview on the front page
if (embed) document.documentElement.classList.add('embed');
const api = (what) => `/api/coins/${ca}/${what}`;
const amount = (n) => n.toLocaleString(undefined, { notation: n >= 100000 ? 'compact' : 'standard', maximumFractionDigits: 2 });
const percent = (p) => (p > 0 && p < 0.01 ? '<0.01%' : p.toFixed(2) + '%');
const heldFor = (since) => {
  const m = Math.max(0, Math.floor((serverNow() - since) / 60000));
  return m >= 1440 ? `${Math.floor(m / 1440)}d ${Math.floor(m / 60) % 24}h` : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : m + 'm';
};

const serverNow = () => Date.now() + (offset || 0);
function syncClock(now) {
  const sample = now - Date.now();
  offset = offset === null || Math.abs(sample - offset) > 2000 ? sample : offset + (sample - offset) * 0.1;
}

function upsert(data) {
  const prev = agents.get(data.id);
  const lengths = [0];
  for (let i = 1; i < data.p.length; i++) lengths.push(lengths[i - 1] + Math.hypot(data.p[i][0] - data.p[i - 1][0], data.p[i][1] - data.p[i - 1][1]));
  agents.set(data.id, Object.assign(data, { lengths, yaw: prev ? prev.yaw : (data.id % 7) - 3, x: 0, z: 0 }));
}

// Where an agent is right now.
function place(a, now) {
  const L = a.lengths, total = L[L.length - 1], d = Math.max(0, ((now - a.t0) / 1000) * a.spd);
  a.booting = (now - a.born) / 2500;
  a.walking = d < total;
  a.working = !a.walking && a.booting >= 1 && a.anim !== 'idle';
  if (!a.walking) {
    [a.x, a.z] = a.p[a.p.length - 1];
    // Face the work or the foe; fishers face the sea.
    if (a.working) a.yaw = a.face ? Math.atan2(a.face[0] - a.x, a.face[1] - a.z) : 0;
    return;
  }
  let i = 1;
  while (L[i] < d) i++;
  const [x0, z0] = a.p[i - 1], [x1, z1] = a.p[i], k = (d - L[i - 1]) / (L[i] - L[i - 1] || 1);
  a.x = x0 + (x1 - x0) * k; a.z = z0 + (z1 - z0) * k;
  a.yaw = Math.atan2(x1 - x0, z1 - z0);
}

const activity = (a) => (a.walking && a.st && !a.carry ? 'Walking to ' + world.stations.find((s) => s.id === a.st).name : a.act);

/* ---------- the realm: town and raids ---------- */
function drawTown(i) { scene.setPlot(i, built[i], !!summary && world.plots[i].need <= (summary.holders || 0)); }
function setSummary(s) {
  if (!s) return;
  summary = s;
  $('age').textContent = `${s.age} · ${s.built} buildings` + (s.next ? ` · ${s.next.name} at ${s.next.need} holders` : '');
}
function setRaid(r) {
  raid = r && { id: r.id, kind: r.kind, boat: r.boat, ends: r.ends, bears: new Map(r.bears.map((b) => [b.id, b])) };
  showRaid();
}
function showRaid() {
  const left = raid ? Array.from(raid.bears.values()).filter((b) => !b.dead).length : 0;
  $('raid').hidden = !left;
  if (left) $('raid').textContent = `${raid.kind === 'boat' ? 'Longboat raid' : 'Bear raid'}! ${left} left. Tap to watch.`;
}
function bears(now) {
  if (!raid) return [];
  const out = [];
  for (const b of raid.bears.values()) {
    if (b.dead || now < b.t0) continue;
    let left = ((now - b.t0) / 1000) * b.spd, i = 1;
    for (; i < b.p.length; i++) {
      const len = Math.hypot(b.p[i][0] - b.p[i - 1][0], b.p[i][1] - b.p[i - 1][1]);
      if (left < len) break;
      left -= len;
    }
    const walking = i < b.p.length, k = Math.min(i, b.p.length - 1), from = b.p[Math.max(0, k - 1)], to = b.p[k];
    const f = walking ? left / (Math.hypot(to[0] - from[0], to[1] - from[1]) || 1) : 1;
    out.push({ id: b.id, x: from[0] + (to[0] - from[0]) * f, z: from[1] + (to[1] - from[1]) * f, yaw: Math.atan2(to[0] - from[0], to[1] - from[1]), walking });
  }
  return out;
}

// Where the longboat is: sailing in, then lying off the beach until the raid is over.
function boat(now) {
  const b = raid && raid.boat;
  if (!b) return null;
  const f = Math.max(0, Math.min(1, (now - b.t0) / (b.t1 - b.t0))), e = 1 - (1 - f) * (1 - f);
  return { x: b.from[0] + (b.to[0] - b.from[0]) * e, z: b.from[1] + (b.to[1] - b.from[1]) * e, yaw: Math.atan2(b.to[0] - b.from[0], b.to[1] - b.from[1]), sailing: f < 1 };
}

let claim = null;
const mineAgent = () => { const w = claim && claim.wallet(); return w ? Array.from(agents.values()).find((a) => a.w === w) || null : null; };
const showMine = () => { if (claim) claim.show(mineAgent()); };

$('raid').addEventListener('click', () => {
  const bear = bears(serverNow())[0] || boat(serverNow());
  if (!bear) return;
  followAgent(null);
  scene.zoomTo(bear, 24);
});

/* ---------- panels ---------- */
function setCounts(d) {
  $('nAgents').textContent = d.total.toLocaleString(); $('nViewers').textContent = d.viewers.toLocaleString();
  if (d.chain !== undefined) setChain(d.chain, d.total);
}
function setChain(c, total) {
  if (!c) return;
  let text = '', bad = false;
  if (c.error) { bad = true; text = 'Could not read holders: ' + c.error; }
  else if (c.holders === null) text = 'Reading holders...';
  else if (c.holders > total) text = `Showing the ${total.toLocaleString()} largest of ${c.holders.toLocaleString()} holders.`;
  else if (!c.holders) text = 'No holders found yet.';
  $('chain').textContent = text; $('chain').classList.toggle('bad', bad); $('chain').hidden = !text;
}
function addFeed(items) {
  for (const f of items) {
    const li = document.createElement('li'), b = document.createElement('b');
    b.textContent = f.n;
    li.append(b, ' ' + f.text);
    $('feed').prepend(li);
  }
  while ($('feed').children.length > 8) $('feed').lastChild.remove();
}
function say(text) { $('findMsg').textContent = text; $('findMsg').hidden = !text; }
function followAgent(a) {
  followId = a ? a.id : null;
  $('card').hidden = !a;
  if (!a) { history.replaceState(null, '', location.pathname); return; }
  place(a, serverNow());
  scene.zoomTo(a, 14);
  history.replaceState(null, '', '#agent=' + a.w);
}
function findAgent(q) {
  const s = q.trim().toLowerCase();
  if (!s) return;
  const all = Array.from(agents.values());
  const hit = all.find((a) => a.w === q.trim() || a.n.toLowerCase() === s) || (s.length >= 4 ? all.find((a) => a.w.toLowerCase().startsWith(s)) : null);
  say(hit ? '' : 'No agent found for that wallet or name.');
  if (hit) followAgent(hit);
}
$('find').addEventListener('submit', (e) => { e.preventDefault(); findAgent($('addr').value); });
$('random').addEventListener('click', () => { const all = Array.from(agents.values()); say(''); if (all.length) followAgent(all[(Math.random() * all.length) | 0]); });
$('overview').addEventListener('click', () => { say(''); followAgent(null); scene.overview(); });
$('feedToggle').addEventListener('click', () => { const min = $('activity').classList.toggle('min'); $('feedToggle').setAttribute('aria-expanded', String(!min)); });

/* ---------- leaderboards ---------- */
const NOTES = { defenders: 'Enemies felled.', holders: 'Biggest balances.', longest: 'Time holding, counted from when this site first saw the wallet.', workers: 'Crates delivered to the Market.' };
async function drawBoard() {
  if ($('board').hidden || document.hidden) return;
  const shown = tab;
  let data;
  try { const r = await fetch(api('leaderboard')); if (!r.ok) return; data = await r.json(); } catch (e) { return; }
  if (shown !== tab) return;
  $('boardNote').textContent = NOTES[tab];
  $('rows').replaceChildren(...data[tab].map((row) => {
    const li = document.createElement('li'), b = document.createElement('button'), name = document.createElement('span'), value = document.createElement('span');
    name.textContent = row.n || row.w.slice(0, 4) + '...' + row.w.slice(-4);
    value.textContent = tab === 'holders' ? `${amount(row.bal)} (${percent(row.pct)})` : tab === 'longest' ? heldFor(row.since) : String(tab === 'defenders' ? row.kills : row.crates);
    b.type = 'button'; b.title = row.w; b.append(name, value);
    b.addEventListener('click', () => findAgent(row.w));
    li.append(b);
    return li;
  }));
}
$('boardToggle').addEventListener('click', () => {
  $('board').hidden = !$('board').hidden;
  $('boardToggle').setAttribute('aria-expanded', String(!$('board').hidden));
  drawBoard();
});
for (const b of document.querySelectorAll('[data-tab]')) b.addEventListener('click', () => {
  tab = b.dataset.tab;
  for (const other of document.querySelectorAll('[data-tab]')) other.setAttribute('aria-pressed', String(other === b));
  drawBoard();
});
setInterval(drawBoard, 10000);

/* ---------- labels and picking ---------- */
const pool = [];
let used = 0;
const placed = [];
function label(x, y, z, text, cls) {
  const at = scene.toScreen(x, y, z);
  if (!at) return;
  // Agent names that would sit on top of another label are left out.
  const half = text.length * 3.4 + 9;
  if (!cls && placed.some((p) => Math.abs(p[0] - at[0]) < p[2] + half && Math.abs(p[1] - at[1]) < 20)) return;
  placed.push([at[0], at[1], half]);
  let el = pool[used];
  if (!el) { el = pool[used] = document.createElement('div'); $('labels').append(el); }
  used++;
  if (el.textContent !== text) el.textContent = text;
  el.className = 'label ' + cls;
  el.style.display = '';
  el.style.transform = `translate(${at[0]}px, ${at[1]}px) translate(-50%, -100%)`;
}
function nearestToPointer(px, py, within) {
  let best = null, bd = within;
  for (const a of agents.values()) {
    const at = scene.toScreen(a.x, 0.7, a.z);
    if (!at) continue;
    const d = Math.hypot(at[0] - px, at[1] - py);
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}
function drawLabels() {
  used = 0;
  placed.length = 0;
  for (const s of world.stations) label(s.building.x, 5, s.building.z, s.name, 'place');
  label(0, 6, 0, 'Arrivals', 'place');
  label(world.hill.x, 8, world.hill.z, 'Castle', 'place');
  const me = agents.get(followId);
  if (me) label(me.x, me.king ? 4.3 : 2.6, me.z, (me.king ? 'King ' : '') + me.n + ' · ' + activity(me), 'me');
  const king = Array.from(agents.values()).find((a) => a.king);
  if (king && king !== me) label(king.x, 3.4, king.z, 'King ' + king.n, 'place');
  const hover = hoverAt && nearestToPointer(hoverAt[0], hoverAt[1], 24);
  if (hover && hover !== me) label(hover.x, 1.7, hover.z, hover.n + ' · ' + activity(hover), '');
  if (scene.camera.position.distanceTo(scene.controls.target) < 28) {
    let shown = 0;
    for (const a of agents.values()) {
      if (shown >= 25) break;
      if (a === me || a === hover || Math.hypot(a.x - scene.controls.target.x, a.z - scene.controls.target.z) > 9) continue;
      label(a.x, 1.7, a.z, a.n, ''); shown++;
    }
  }
  for (let i = used; i < pool.length; i++) pool[i].style.display = 'none';
}

/* ---------- start ---------- */
function connect() {
  const stream = new EventSource(api('stream'));
  const on = (name, fn) => stream.addEventListener(name, (e) => fn(JSON.parse(e.data)));
  on('snapshot', (d) => {
    syncClock(d.now); setCounts(d);
    agents.clear(); d.agents.forEach(upsert);
    setSummary(d.summary); built = d.progress; built.forEach((_, i) => drawTown(i)); setRaid(d.raid);
    $('conn').textContent = 'Live';
    showMine();
    const wanted = decodeURIComponent((location.hash.match(/^#agent=(.+)$/) || [])[1] || '');
    if (wanted) findAgent(wanted);
  });
  on('changes', (d) => {
    syncClock(d.now); setCounts(d);
    d.up.forEach(upsert);
    d.gone.forEach((id) => agents.delete(id));
    showMine();
    for (const [id, bal, pct, rank] of d.hold || []) { const a = agents.get(id); if (a) Object.assign(a, { bal, pct, rank }); }
    if (followId !== null && !agents.has(followId)) { followAgent(null); say('That agent left the realm because its holder sold.'); }
    addFeed(d.feed);
    const age = summary && summary.age + summary.built;
    setSummary(d.summary);
    for (const [i, p] of d.built || []) { built[i] = p; drawTown(i); }
    if (summary && age !== summary.age + summary.built) built.forEach((_, i) => drawTown(i));
    for (const [kind, data] of d.events || []) {
      if (kind === 'raid') setRaid(data);
      else if (kind === 'raidEnd') setRaid(null);
      else if (raid && raid.bears.has(data)) { raid.bears.get(data).dead = true; showRaid(); }
    }
  });
  on('clock', (d) => {
    syncClock(d.now); setCounts(d);
    const before = summary && summary.holders;
    setSummary(d.summary);
    if (summary && before !== summary.holders) built.forEach((_, i) => drawTown(i));
  });
  stream.onerror = () => {
    $('conn').textContent = 'Reconnecting';
    if (stream.readyState === EventSource.CLOSED) setTimeout(connect, 5000);   // the browser gave up, for example when the world was full
  };
}

async function start() {
  const res = await fetch(api('world'));
  if (res.status === 404) { $('conn').textContent = 'No world for this coin'; return; }
  world = await res.json();
  document.title = `${world.name} | ${world.site}`; $('title').textContent = world.name; $('demo').hidden = !world.demo;
  if (world.token) {
    $('ca').textContent = world.token.ca + (world.token.cluster === 'devnet' ? ' (devnet)' : '');
    $('coin').hidden = false;
  }
  const canvas = $('world');
  try { scene = createScene(canvas, world); }
  catch (e) { $('conn').textContent = '3D is not available in this browser'; return; }

  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', (e) => {
    if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) { const a = nearestToPointer(e.clientX, e.clientY, 26); if (a) followAgent(a); }
    down = null;
  });
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') hoverAt = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerleave', () => { hoverAt = null; });
  $('brand').textContent = world.site;
  // The market cap is checked every half minute. It stays hidden until there is one to show.
  if (!world.demo && !embed) {
    const showCap = async () => {
      try {
        const text = marketCap((await (await fetch('/api/coins/' + location.pathname.split('/')[2] + '/market')).json()).market);
        $('mc').textContent = text;
        $('mcBox').hidden = !text;
      } catch (e) { /* keep what is shown */ }
    };
    showCap();
    setTimeout(showCap, 5000);
    setInterval(showCap, 30000);
  }
  // The demo's holders are made up, so there is nothing to claim there.
  if (!world.demo && !embed) claim = setupClaim({ creator: world.creator, ca: location.pathname.split('/')[2], stations: world.stations, onFollow: () => { const a = mineAgent(); if (a) { say(''); followAgent(a); } }, onClaimed: (w) => {
    const a = mineAgent();
    showMine();
    if (a) followAgent(a);
    return !!a;
  } });
  connect();
  // While the splash is up the camera circles the island.
  const circle = (on) => { scene.controls.autoRotate = on && !matchMedia('(prefers-reduced-motion: reduce)').matches; scene.controls.autoRotateSpeed = 0.8; };
  circle(embed || !!document.getElementById('intro'));
  addEventListener('intro:opened', () => circle(true));
  addEventListener('intro:closed', () => circle(embed));

  const list = [];
  let lastText = 0;
  function frame(ms) {
    requestAnimationFrame(frame);
    const now = serverNow(), t = now / 1000 % 100000;
    list.length = 0;
    for (const a of agents.values()) { place(a, now); list.push(a); }
    scene.drawAgents(list, t);
    scene.drawBears(raid && raid.kind === 'boat' ? [] : bears(now), t);
    scene.drawRaiders(raid && raid.kind === 'boat' ? bears(now) : [], boat(now), t);
    scene.drawSky(now, t);
    const me = agents.get(followId);
    scene.follow(me, t);
    scene.render();
    drawLabels();
    if (me && ms - lastText > 300) {
      lastText = ms;
      $('cName').textContent = (me.king ? 'King ' : '') + me.n;
      $('cAct').textContent = activity(me);
      $('cAddr').textContent = me.w;
      $('cHold').textContent = me.rank ? `Holds ${amount(me.bal)} ${world.symbol} (${percent(me.pct)} of supply), #${me.rank} holder` : '';
      $('cDone').textContent = `Crates delivered: ${me.done} · Enemies felled: ${me.kills}`;
    }
  }
  requestAnimationFrame(frame);
}
start().catch(() => { $('conn').textContent = 'Could not load the world. Reload to try again.'; });
