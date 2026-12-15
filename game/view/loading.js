// The start screen while the game loads: a bar that follows the files three.js fetches (cars, places, pictures). The count grows while files are
// asked for, so the bar never goes back; it eases to its goal and fills up when app.js takes the screen away.
import { DefaultLoadingManager as files } from '../../vendor/three/three.module.js';

const root = document.getElementById('loader'),
  de = (new URLSearchParams(location.search).get('lang') || 'de') !== 'en';
let goal = 0.04,
  shown = 0;
if (root) {
  root.replaceChildren();
  const box = document.createElement('div'),
    title = document.createElement('div'),
    bar = document.createElement('div'),
    fill = document.createElement('div'),
    line = document.createElement('div'),
    percent = document.createElement('span'),
    what = document.createElement('span');
  box.className = 'load-box';
  title.className = 'load-title';
  title.textContent = 'Sakura Pass';
  bar.className = 'load-bar';
  fill.className = 'load-fill';
  line.className = 'load-line';
  bar.append(fill);
  line.append(what, percent);
  box.append(title, bar, line);
  root.append(box);
  what.textContent = de ? 'Spiel wird geladen …' : 'Loading the game …';
  files.onProgress = (url, done, all) => {
    goal = Math.max(goal, Math.min(0.97, 0.06 + (0.94 * done) / Math.max(all, 1)));
    const name = /cars?\//.test(url) ? (de ? 'Autos' : 'Cars') : /sky|tex|\.png|\.jpg|\.webp/.test(url) ? (de ? 'Bilder' : 'Pictures') : de ? 'Strecke' : 'Track';
    what.textContent = (de ? 'Lädt: ' : 'Loading: ') + name + ' · ' + done + ' / ' + all;
  };
  const step = () => {
    if (!root.isConnected) return;
    shown += (goal - shown) * 0.08;
    fill.style.transform = 'scaleX(' + shown.toFixed(4) + ')';
    percent.textContent = Math.round(shown * 100) + ' %';
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
