// Quick play reuses the game's finish controls so touch, keys and pad agree.
function node(tag, cls, text) {
  const n = document.createElement(tag);
  n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

export function raceDisplay(h) {
  const root = document.getElementById('game');
  const t = (de, en) => h.de ? de : en;
  const lights = node('div', 'q-signals');
  const bulbs = Array.from({ length: 3 }, () => node('i', ''));
  const word = node('b', '');
  const banner = node('div', 'q-banner');
  lights.append(...bulbs, word);
  lights.hidden = banner.hidden = true;
  root.append(lights, banner);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let last, raf, timer;
  function reset() {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    root.classList.remove('q-staged', 'q-finished');
    lights.hidden = banner.hidden = true;
    last = undefined;
    h.look();
  }
  function signal(n) {
    if (n === last) return;
    last = n;
    root.classList.toggle('q-staged', n !== 0);
    lights.hidden = false;
    lights.classList.toggle('go', n === 0);
    bulbs.forEach((lamp, i) => lamp.classList.toggle('on', n !== null && i < 4 - n));
    word.textContent = n === null ? t('Laden …', 'Loading …') : n || t('Los!', 'Go!');
    if (!n && n !== null) timer = setTimeout(() => { lights.hidden = true; }, 650);
  }
  function grid(progress) {
    if (still.matches) return;
    const k = (1 - progress) ** 2;
    h.look((h.driver.x > 0 ? 1 : -1) * 0.63 * k, 1 - 0.17 * k);
  }
  function finish(rows, drift, modelNames) {
    const table = node('table', 'q-board');
    const header = table.createTHead().insertRow();
    for (const text of ['#', t('Fahrer', 'Driver'), t('Auto', 'Car'), t('Punkte', 'Points'), ...(drift ? [] : [t('Zeit / Rest', 'Time / left')])]) {
      header.append(node('th', '', text));
    }
    const body = table.createTBody();
    for (const row of rows) {
      const me = row.index === 0;
      const bot = me ? null : h.enemies[row.index - 1];
      const tr = body.insertRow();
      if (me) tr.className = 'q-me';
      const tied = rows.some(other => other !== row && other.rank === row.rank);
      tr.insertCell().textContent = (tied ? '=' : '') + row.rank;
      tr.insertCell().textContent = me ? t('Du', 'You') : bot.style.name;
      tr.insertCell().textContent = modelNames[me ? h.session.model : bot.car.model];
      tr.insertCell().textContent = h.number(row.score);
      if (!drift) tr.insertCell().textContent = row.time !== null ? h.time(row.time) : h.number(row.remaining) + ' m';
    }
    const rank = rows.find(r => !r.index).rank;
    const title = t('Platz ', 'Place ') + rank + ' / ' + rows.length;
    const label = drift ? t('Drift beendet', 'Drift complete') : t('Ziel', 'Finish');
    clearTimeout(timer);
    lights.hidden = true;
    root.classList.add('q-finished');
    h.finish(title, '');
    document.getElementById('result').replaceChildren(table);
    if (still.matches) return;
    banner.textContent = label;
    banner.hidden = false;
    const start = performance.now();
    const turn = h.driver.x > 0 ? 1 : -1;
    const from = h.take().orbit;
    const zoom = h.take().zoom;
    function frame(now) {
      const k = Math.min(1, (now - start) / 1150);
      const ease = 1 - (1 - k) ** 3;
      h.look(from + turn * 0.56 * ease, zoom * (1 - 0.14 * ease));
      if (k < 1) raf = requestAnimationFrame(frame);
      else banner.hidden = true;
    }
    raf = requestAnimationFrame(frame);
  }
  return { reset, signal, grid, finish };
}
