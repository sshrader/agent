const list = document.getElementById('coins');
const el = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text || ''; if (cls) e.className = cls; return e; };

async function draw() {
  let data;
  try { data = await (await fetch('/api/coins')).json(); } catch (e) { return; }
  document.title = data.site;
  document.getElementById('title').textContent = data.site;
  list.replaceChildren(...data.coins.map((c) => {
    const li = el('li'), left = el('div'), a = el('a', `${c.name} ($${c.symbol})`, 'coin');
    a.href = '/c/' + c.ca;
    left.append(a, el('code', c.demo ? 'Simulated holders, no real coin' : c.ca));
    li.append(left, el('span', c.holders === null ? (c.error ? 'Holders unavailable' : 'Reading holders...') : `${c.holders.toLocaleString()} holders`));
    return li;
  }));
}
draw();
setInterval(draw, 10000);
