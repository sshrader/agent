// The opening splash. Shown once per browser session; "Intro" links bring it back.
import { playTheme } from './music.js';

const SEEN = 'introSeen';
const seen = () => { try { return sessionStorage.getItem(SEEN) === '1'; } catch (e) { return false; } };
const markSeen = () => { try { sessionStorage.setItem(SEEN, '1'); } catch (e) { /* storage blocked: it just shows again */ } };

// A crest of our own: a shield with a crowned agent, two pennants behind it.
const CREST = `<svg viewBox="0 0 200 170" aria-hidden="true">
  <g stroke="#3a2a12" stroke-width="3">
    <path d="M22 20 L96 130" /><path d="M178 20 L104 130" />
    <path d="M22 20 L66 26 L52 40 L66 58 L40 47 Z" fill="#9c2f27"/><path d="M178 20 L134 26 L148 40 L134 58 L160 47 Z" fill="#274a8a"/>
  </g>
  <path d="M55 38 H145 V92 Q145 138 100 160 Q55 138 55 92 Z" fill="#1d2b45" stroke="#e6c15a" stroke-width="6"/>
  <path d="M74 66 L78 46 L90 58 L100 40 L110 58 L122 46 L126 66 Z" fill="#f4cc55" stroke="#7a5a18" stroke-width="2"/>
  <rect x="74" y="70" width="52" height="42" rx="5" fill="#e9eef7"/>
  <rect x="80" y="83" width="40" height="11" rx="3" fill="#6fe3c1"/>
  <rect x="84" y="118" width="32" height="20" rx="3" fill="#6fe3c1"/>
</svg>`;

let song = null, muteButton = null;
function startMusic() {
  if (song) return;
  muteButton = document.createElement('button');
  muteButton.id = 'mute'; muteButton.type = 'button'; muteButton.textContent = 'Stop music';
  muteButton.addEventListener('click', () => song && song.stop());
  song = playTheme(() => { song = null; muteButton.remove(); });
  if (song) document.body.append(muteButton);
}

export function showIntro() {
  if (document.getElementById('intro')) return;
  const root = document.createElement('div');
  root.id = 'intro';
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'introTitle');
  root.innerHTML = `<div class="scroll">${CREST}
    <p class="over">The Age of</p><h2 id="introTitle">Agents</h2>
    <p class="line">Every holder raises a worker. Every coin builds a realm.</p>
    <button type="button" class="enter">Enter the realm</button>
    <button type="button" class="quiet">Enter without sound</button>
    <p class="hint">Tap anywhere to hear the theme</p>
  </div>`;
  const before = document.activeElement;
  const close = () => {
    markSeen();
    root.classList.add('leaving');
    setTimeout(() => root.remove(), 700);
    removeEventListener('keydown', keys);
    dispatchEvent(new Event('intro:closed'));
    if (before && before.focus) before.focus();
  };
  const keys = (e) => { if (e.key === 'Escape') { if (song) song.stop(); close(); } };
  root.addEventListener('click', (e) => {
    if (e.target.closest('.quiet')) { if (song) song.stop(); close(); return; }
    startMusic();
    root.querySelector('.hint').textContent = '';
    if (e.target.closest('.enter')) close();
  });
  addEventListener('keydown', keys);
  document.body.append(root);
  root.querySelector('.enter').focus();
  dispatchEvent(new Event('intro:opened'));
}

document.getElementById('replay')?.addEventListener('click', showIntro);
if (!seen()) showIntro();
