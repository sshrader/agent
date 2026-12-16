// The opening splash. Shown once per browser session; "Intro" links bring it back.
import { playTheme } from './music.js';
import { CREST } from './crest.js';

const SEEN = 'introSeen';
const seen = () => { try { return sessionStorage.getItem(SEEN) === '1'; } catch (e) { return false; } };
const markSeen = () => { try { sessionStorage.setItem(SEEN, '1'); } catch (e) { /* storage blocked: it just shows again */ } };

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
    <p class="over">The Age of</p><h2 id="introTitle">Memes</h2>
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
if (!seen() && !new URLSearchParams(location.search).has('embed')) showIntro();
