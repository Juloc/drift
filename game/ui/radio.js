// The radio's button: one small pill that goes through off and the stations (a click, or the key N), remembered on the device. It only says what was chosen;
// what is played belongs to view/sound/radio.js, joined by app/radio.js.
const KEEP = 'sakura.radio';

/** o: { de, names: the stations, tune(n): 0 off, 1 to names.length } */
export function radioButton({ de, names, tune }) {
  const button = document.createElement('button'),
    mark = document.createElement('i'),
    label = document.createElement('span');
  let at = 0;
  try {
    at = Math.min(names.length, Math.max(0, Number(localStorage.getItem(KEEP)) | 0));
  } catch {}
  button.id = 'radio';
  button.type = 'button';
  button.className = 'glass';
  mark.textContent = '♪';
  mark.setAttribute('aria-hidden', 'true');
  button.append(mark, label);
  button.title = de ? 'Radio umschalten · N' : 'Change station · N';
  // A real control in settings replaces the unreachable button behind the menu.
  const row = document.createElement('div');
  row.className = 'm-set';
  const station = document.createElement('button');
  station.className = 'm-station';
  station.type = 'button';
  station.onclick = () => next();
  row.append('Radio', station);
  document.querySelector('#menu .m-sets')?.append(row);
  function show() {
    label.textContent = at ? names[at - 1] : de ? 'Radio aus' : 'Radio off';
    button.setAttribute('aria-label', 'Radio: ' + label.textContent);
    station.textContent = at ? names[at - 1] : de ? 'Aus' : 'Off';
    station.setAttribute('aria-label', 'Radio · ' + station.textContent);
    button.classList.toggle('on', at > 0);
    tune(at);
  }
  function next() {
    at = (at + 1) % (names.length + 1);
    try {
      localStorage.setItem(KEEP, at);
    } catch {}
    show();
  }
  button.onclick = () => {
    next();
    button.blur(); // the space bar is the handbrake, not this button again
  };
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyN' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input, textarea, select')) return;
    next();
  });
  const game = document.getElementById('game');
  game.insertBefore(button, document.getElementById('menu')); // under the menu and the pause panel
  show();
}
