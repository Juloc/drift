// The free first car: a small panel over the workshop's picture, at a new player's first visit to the garage. It only draws and listens: a touched car is
// shown on the lift (`show`), the choice goes to `take`, which answers null or a code of TEXT. "Later" closes it; the next visit asks again.
export const TEXT = {
  title: ['Such dir dein erstes Auto aus', 'Pick your first car'],
  text: ['Es gehört dir, gratis. Dazu bekommst du {n} Credits.', 'It is yours, for free. You also get {n} credits.'],
  take: ['Dieses Auto nehmen', 'Take this car'],
  later: ['Später', 'Later'],
  class: ['Klasse', 'Class'],
  'ae-black': ['Leichter Klassiker mit Heckantrieb', 'Light rear-wheel-drive classic'],
  mx5: ['Der leichteste der drei, kurz und wendig', 'The lightest of the three, short and nimble'],
  '180sx': ['Der schwerste der drei, mit der höchsten Klassenwertung', 'The heaviest of the three, with the highest class rating'],
  start_chosen: ['Du hast dein erstes Auto schon.', 'You already have your first car.'],
  failed: ['Das hat nicht geklappt. Versuch es noch einmal.', 'That did not work. Please try again.']
};

/**
 * @param {{de: boolean, cars: {key: string, name: string, mass: number, class: string}[], credits: number, show: (key: string) => void,
 *   take: (key: string) => Promise<string|null>}} host
 * @returns {() => void} closes the panel
 */
export function firstCarPanel({ de, cars, credits, show, take }) {
  const t = (key) => TEXT[key][de ? 0 : 1],
    number = (n) => n.toLocaleString(de ? 'de-DE' : 'en-GB');
  const el = (tag, cls, text, parent) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    parent?.append(e);
    return e;
  };
  const panel = el('dialog', 'fc'),
    title = el('h2', '', t('title'), panel);
  title.id = 'fc-title';
  panel.setAttribute('aria-labelledby', title.id);
  el('p', '', t('text').replace('{n}', number(credits)), panel);
  const list = el('div', 'fc-cars', '', panel);
  let chosen = null;
  for (const car of cars) {
    const b = el('button', 'fc-car', '', list);
    b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    el('strong', '', car.name, b);
    el('small', '', `${t('class')} ${car.class} · ${number(car.mass)} kg`, b);
    el('span', '', t(car.key), b);
    b.onclick = () => {
      chosen = car.key;
      for (const other of list.children) other.setAttribute('aria-pressed', String(other === b));
      go.disabled = false;
      show(car.key);
    };
  }
  const wrong = el('p', 'fc-wrong', '', panel);
  wrong.setAttribute('role', 'alert');
  const row = el('div', 'fc-row', '', panel),
    later = el('button', '', t('later'), row),
    go = el('button', 'fc-go', t('take'), row);
  later.type = go.type = 'button';
  go.disabled = true;
  const close = () => {
    if (panel.open) panel.close();
    panel.remove();
  };
  later.onclick = close;
  go.onclick = async () => {
    go.disabled = true;
    const code = await take(chosen);
    if (!code) return close();
    wrong.textContent = t(TEXT[code] ? code : 'failed');
    go.disabled = false;
  };
  panel.addEventListener('close', close);
  // the keys belong to the panel while it is open, not to the workshop behind it
  for (const type of ['keydown', 'keyup']) panel.addEventListener(type, (e) => e.stopPropagation());
  document.getElementById('game').append(panel);
  panel.showModal();
  return close;
}
