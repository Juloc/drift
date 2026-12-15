import { cars } from '../sim/cars.js';
import { driftSeconds } from '../sim/quick.js';

export function quickPanel(el, de, back, start, duo = false, touch = false) {
  const t = (a, b) => de ? a : b;
  const fields = el('div', { class: 'q-fields' });
  function field(key, label, list, selected = 0) {
    const input = el('select', { name: key }, ...list.map(([value, name]) => el('option', { value }, name)));
    input.selectedIndex = selected;
    fields.append(el('label', {}, label, input));
    return input;
  }
  const car = field('car', t('Fahrzeug', 'Car'), cars.map((c, i) => [i, c.name]));
  const track = field('track', t('Strecke', 'Course'), [
    ['pass', 'Sakura Pass'], ['harbour-ring', t('Hafenring', 'Harbour Ring')], ['maple-descent', t('Ahorn-Abfahrt', 'Maple Descent')]
  ]);
  const mode = field('mode', t('Wertung', 'Event'), [['race', ''], ['drift', 'Drift · ' + driftSeconds + ' s']]);
  const laps = field('laps', t('Runden', 'Laps'), [1, 3, 5].map(n => [n, String(n)]));
  const count = field('count', 'Bots', Array.from({ length: 7 }, (_, i) => [i + 1, String(i + 1)]), touch ? 1 : 4);
  const skill = field('skill', t('Schwierigkeit', 'Difficulty'), [
    [0, t('Leicht', 'Easy')], [1, 'Normal'], [2, t('Schwer', 'Hard')]
  ], 1);
  const time = field('time', t('Tageszeit', 'Time'), [
    ['sunset', t('Abendrot', 'Sunset')], ['morning', t('Morgen', 'Morning')], ['day', t('Tag', 'Day')],
    ['overcast', t('Bedeckt', 'Overcast')], ['night', t('Nacht', 'Night')]
  ]);
  const weather = field('weather', t('Wetter', 'Weather'), [
    ['clear', t('Klar', 'Clear')], ['fog', t('Nebel', 'Fog')], ['rain', t('Regen', 'Rain')]
  ]);
  if (duo) {
    for (const n of [car, mode, laps, count, skill]) n.parentElement.remove();
    fields.classList.add('q-duo');
  }
  const go = el('button', { type: 'button', class: 'q-go' }, duo ? t('Weiter', 'Next') : t('Starten', 'Start'), '  →');
  const cancel = el('button', { type: 'button', onclick: back }, '← ', t('Zurück', 'Back'));
  const root = el('section', { class: 'm-view glass q-setup', hidden: true },
    el('h2', {}, duo ? t('Lokaler Multiplayer', 'Local multiplayer') : t('Schnellspiel', 'Quick play')), fields, el('div', { class: 'q-actions' }, cancel, go));
  function refresh() {
    const sprint = track.value === 'maple-descent';
    if (sprint) mode.value = 'race';
    mode.options[0].text = sprint ? 'Sprint' : t('Rundrennen', 'Circuit race');
    mode.disabled = sprint;
    laps.disabled = sprint || mode.value === 'drift';
    laps.parentElement.hidden = laps.disabled;
  }
  track.onchange = mode.onchange = refresh;
  refresh();
  go.onclick = () => duo ? start({ track: track.value, time: time.value, weather: weather.value }) : start({
    car: +car.value, track: track.value, drift: mode.value === 'drift', laps: +laps.value,
    count: +count.value, skill: +skill.value, time: time.value, weather: weather.value
  });
  return { root, go, car };
}
