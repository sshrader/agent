// The menu's wallet button. Connecting only tells the page the public address: nothing is signed and nothing can be spent.
import { findWallet, connect, NO_WALLET } from './wallet.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text ?? ''; if (cls) e.className = cls; return e; };
const remember = (on) => { try { on ? localStorage.setItem('walletOn', '1') : localStorage.removeItem('walletOn'); } catch (e) { /* storage blocked */ } };
const remembered = () => { try { return !!localStorage.getItem('walletOn'); } catch (e) { return false; } };
let address = '';

async function showWorkers(mine) {
  let coins;
  try { coins = (await (await fetch('/api/find/' + mine)).json()).coins; } catch (e) { return; }
  if (mine !== address || !coins) return;
  $('walletWorkers').replaceChildren(...(coins.length ? coins.map((c) => {
    const a = el('a', `${c.agent} in ${c.name}`);
    a.href = `/c/${c.ca}#agent=${mine}`;
    return a;
  }) : [el('span', 'No workers yet. Hold a coin to raise one.')]));
}

function show(next) {
  const field = $('wallet');   // the "Find my worker" box
  if (next) field.value = next; else if (field.value === address) field.value = '';
  address = next;
  $('connect').hidden = !!next;
  $('account').hidden = !next;
  $('walletNote').hidden = true;
  if (!next) return;
  $('walletAddr').textContent = next.slice(0, 4) + '...' + next.slice(-4);
  $('walletAddr').title = next;
  $('walletWorkers').replaceChildren(el('span', 'Looking for your workers...'));
  showWorkers(next);
}

const say = (text) => { $('walletNote').textContent = text; $('walletNote').hidden = false; };

$('connect').addEventListener('click', async () => {
  const wallet = findWallet();
  if (!wallet) return say(NO_WALLET);
  try { show(await connect(wallet)); remember(true); }
  catch (e) { say(e && e.code === 4001 ? 'You declined the request.' : 'The wallet did not connect.'); }
});
$('disconnect').addEventListener('click', async () => {
  remember(false);
  show('');
  try { await findWallet()?.disconnect?.(); } catch (e) { /* the page has forgotten it either way */ }
});

// Phantom can reconnect a site it already trusts without asking. Other wallets might pop up, so they wait for the button.
if (remembered() && window.phantom?.solana) {
  window.phantom.solana.connect({ onlyIfTrusted: true }).then((r) => show(String(r.publicKey))).catch(() => {});
}
