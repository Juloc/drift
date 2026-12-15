// The main menu of the Sakura pass: a full-screen layer over the live picture (the car on the pass, the camera swaying slowly), so the player chooses what
// to do without leaving the game world. The modes come from modes.js: this file shows them as cards and starts them; a module that owns a mode registers it
// there and never edits this file. The look is menu.css (the pass's own glass and pink); the HUD is only hidden while the menu is open.
//
// race.js calls mainMenu(game) once, after its first reset(). `game` is the small set of hooks the menu needs:
//   de        true for German (the page's ?lang= mechanism, as in race.js)
//   session   the pass's session object (assist: the steering help)
//   state()   the pass's state ('intro', 'race', 'pause', 'end', 'garage')
//   reset()   back to the start picture (state 'intro')
//   garage()  opens the garage
//   volume(v) reads or sets the sound level (0 to 1)
//   quality(q) reads or sets the picture quality (1 or 0.8)
//   pads      the controllers (padui.js): pads.rumble(on) reads or sets whether they rumble
//   online    the pass's link to the others (remote.js passOnline), handed on to the account panel (account.js)
//   look(angle, near, right, up)  the menu's view of the car: the camera turned and moved closer, the picture moved on the screen, the start smoke
//             hidden; look() alone gives the game its own camera back
//
// These menus move onto base's game kit with a "Sakura" theme when it exists (docs/PLAN-SAKURA.md, "Menus").
import { register, list, start, leave, current, watch, say } from '../sim/modes.js';
import { LAYOUT } from '../sim/pad.js';
import { button as lobbyButton } from './lobby.js';
import { accountPanel } from './account.js';
import { quickPanel } from './quick.js';

// every text of the menu: [German, English]
export const TEXT = {
  menu: ['Hauptmenü', 'Main menu'],
  free: ['Freie Fahrt', 'Free drive'],
  freeText: ['Alle, die online sind, fahren zusammen', 'Everybody online drives together'],
  practice: ['Übungsplatz', 'Practice ground'],
  practiceText: ['Driften üben, ohne Gegner und ohne Uhr', 'Practise drifting, no rivals, no clock'],
  race: ['Rennen', 'Race'],
  raceText: ['Drei Runden gegen fünf Gegner', 'Three laps against five rivals'],
  garage: ['Garage', 'Garage'],
  garageText: ['Auto wählen und abstimmen', 'Choose and tune your car'],
  soon: ['kommt mit diesem Build', 'coming with this build'],
  closed: ['Gesperrt', 'Unavailable'],
  settings: ['Einstellungen', 'Settings'],
  back: ['Konto', 'Account'],
  guest: ['Gast', 'Guest'],
  keys: ['↑ ↓ wählen · Enter starten · Esc zurück', '↑ ↓ choose · Enter start · Esc back'],
  preview: ['lokale Vorschau', 'local preview'],
  sound: ['Ton', 'Sound'],
  language: ['Sprache', 'Language'],
  assist: ['Lenkhilfe', 'Steering help'],
  quality: ['Qualität', 'Quality'],
  on: ['An', 'On'],
  off: ['Aus', 'Off'],
  high: ['Hoch', 'High'],
  low: ['Niedrig', 'Low'],
  done: ['Zurück', 'Back'],
  rumble: ['Vibration', 'Rumble'],
  controls: ['Steuerung', 'Controls'],
  pad: ['Controller', 'Controller'],
  action: ['Aktion', 'Action'],
  keyboard: ['Tastatur', 'Keyboard'],
  choose: ['wählen', 'choose'],
  go: ['starten', 'start'],
  goBack: ['zurück', 'back']
};

let player = null,
  paintPlayer = () => {};
// Who plays, shown top right: setPlayer({ name: 'Mika' }) for a signed-in person, setPlayer({ name: 'Roter Fuchs', guest: true }) for a guest with a
// name, setPlayer(null) for a guest without one. The module that knows the session calls it (net.js); without a call the menu shows "Guest".
export function setPlayer(who) {
  player = who && who.name ? { name: String(who.name), guest: !!who.guest } : null;
  paintPlayer();
}

const stored = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};

export function mainMenu(game) {
  const lang = game.de ? 'de' : 'en',
    t = (key) => TEXT[key][game.de ? 0 : 1],
    $ = (id) => document.getElementById(id),
    root = $('menu');
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k in n) n[k] = v;
      else n.setAttribute(k, v);
    }
    n.append(...kids);
    return n;
  };

  // what the player chose earlier
  if (stored('sakura.assist') === '0') game.session.assist = false;
  if (stored('sakura.quality') === 'low') game.quality(0.8);

  // ---- the screen
  const cards = el('div', { class: 'm-cards' }),
    who = el('button', { class: 'm-who glass', type: 'button' }), // opens the account panel (account.js)
    version = el('span', {}, 'Sakura Pass · ' + t('preview')),
    toOptions = el('button', { class: 'm-small glass', type: 'button' }, t('settings')),
    toAccount = el('button', { class: 'm-small glass', type: 'button' }, t('back')),
    home = el('nav', { class: 'm-view', 'aria-label': t('menu') }, cards, el('div', { class: 'm-more' }, toOptions, toAccount));

  // ---- settings: sound, language, steering help, quality
  const level = el('input', { type: 'range', min: '0', max: '100', step: '5', 'aria-label': t('sound') }),
    percent = el('output');
  level.oninput = () => {
    game.volume(+level.value / 100);
    percent.textContent = level.value + ' %';
  };
  const choice = (label, options, get, set) => {
    const box = el('div', { class: 'm-seg', role: 'group', 'aria-label': label });
    const paint = () => {
      for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.value === get()));
    };
    for (const [value, text] of options) {
      const b = el('button', { type: 'button', 'data-value': value }, text);
      b.onclick = () => {
        set(value);
        paint();
      };
      box.append(b);
    }
    return Object.assign(el('div', { class: 'm-set' }, el('span', {}, label), box), { paint });
  };
  const sets = [
    choice(t('language'), [['de', 'Deutsch'], ['en', 'English']], () => lang, (value) => {
      if (value === lang) return;
      const url = new URL(location.href);
      url.searchParams.set('lang', value); // the page's own language switch: it is read once, when the page loads
      location.assign(url);
    }),
    choice(t('assist'), [['1', t('on')], ['0', t('off')]], () => (game.session.assist ? '1' : '0'), (value) => {
      game.session.assist = value === '1';
      store('sakura.assist', value);
    }),
    choice(t('quality'), [['high', t('high')], ['low', t('low')]], () => (game.quality() < 1 ? 'low' : 'high'), (value) => {
      game.quality(value === 'low' ? 0.8 : 1);
      store('sakura.quality', value);
    }),
    choice(t('rumble'), [['1', t('on')], ['0', t('off')]], () => (game.pads?.rumble() === false ? '0' : '1'), (value) => game.pads?.rumble(value === '1'))
  ];
  const done = el('button', { class: 'm-done', type: 'button' }, t('done')),
    toControls = el('button', { class: 'm-small glass', type: 'button' }, t('controls')),
    options = el('section', { class: 'm-view m-options glass', hidden: true, 'aria-label': t('settings') },
      el('h2', {}, t('settings')),
      el('div', { class: 'm-sets' }, el('label', { class: 'm-set' }, el('span', {}, t('sound'), ' ', percent), level), ...sets),
      el('div', { class: 'm-more' }, done, toControls));

  // ---- controls: what the controller's buttons do, with the keyboard's key for the same (LAYOUT in pad.js; pad.css draws the signs)
  const sign = (name) => el('i', { class: 'pg', 'data-b': name, 'aria-hidden': 'true' }),
    layout = el('div', { class: 'm-layout' }, ...[t('pad'), t('action'), t('keyboard')].map((text) => el('span', { class: 'm-th' }, text))),
    controlsDone = el('button', { class: 'm-done', type: 'button' }, t('done')),
    controls = el('section', { class: 'm-view m-options m-controls glass', hidden: true, 'aria-label': t('controls') }, el('h2', {}, t('controls')), layout, controlsDone);
  for (const row of LAYOUT) layout.append(el('span', { class: 'm-sign' }, ...row.pad.map(sign)), el('span', {}, row[lang]), el('kbd', {}, row.keys[game.de ? 0 : 1]));

  root.setAttribute('aria-label', t('menu'));
  const head = el('header', { class: 'm-head' }, el('p', {}, 'drift'), el('h1', {}, 'Sakura Pass'));
  let browsing = false;
  function homePage(more, focus) {
    browsing = more;
    view(home);
    paintCards();
    choose(cards.querySelector('[data-mode="' + focus + '"]'));
  }
  const quick = quickPanel(el, game.de, () => homePage(false, 'quick'), (opts) => start('quick', opts), false, matchMedia('(pointer: coarse)').matches);
  const duo = quickPanel(el, game.de, () => homePage(false, 'duo'), (opts) => {
    if (!start('duo', opts)) homePage(false, 'quick');
  }, true);
  root.replaceChildren(
    quick.root, duo.root,
    head,
    who,
    home,
    options,
    controls,
    el(
      'footer',
      { class: 'm-foot' },
      version,
      el('span', { class: 'm-keys' }, t('keys')),
      el('span', { class: 'm-pad' }, sign('dpad'), ' ' + t('choose') + ' · ', sign('a'), ' ' + t('go') + ' · ', sign('b'), ' ' + t('goBack'))
    )
  );

  home.querySelector('.m-more').prepend(lobbyButton({ class: 'm-small glass' })); // public or private (lobby.js)

  paintPlayer = () => {
    who.textContent = player ? player.name : t('guest');
    who.classList.toggle('guest', !player || player.guest);
  };
  paintPlayer();
  // the account panel (account.js): who plays, sign in and out, a new game account, the guest's name
  const account = accountPanel({ root, de: game.de, online: game.online, setPlayer, choose: (n) => choose(n), open: () => view(account.el), back: () => (view(home), choose(toAccount)) });
  // Served by the app (under /play/), the app says who is signed in and which version runs; a plain file server has neither.
  if (location.pathname.startsWith('/play/'))
    fetch('/api/auth/me', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((me) => {
        if (me?.app?.version) version.textContent = 'Sakura Pass · v' + me.app.version;
        if (me?.user && !player) setPlayer({ name: me.user });
      })
      .catch(() => {});

  // ---- the cards of the modes
  function choices() {
    const modes = list();
    const byId = (id) => modes.find((m) => m.id === id);
    const extra = ['tracks', 'build', 'practice', 'race'];
    if (browsing) return [...extra.map(byId).filter(Boolean),
      { id: 'back', available: true, title: { de: '← Zurück', en: '← Back' }, text: t('menu') }];
    const drive = { id: 'drive', available: true, title: { de: 'Freie Fahrt', en: 'Free drive' },
      text: { de: 'Strecken, Übungen und klassisches Rennen', en: 'Explore, practise or play the classic race' } };
    const main = ['quick', 'free', 'duo', 'drive', 'garage'];
    return [...main.map(id => id === 'drive' ? drive : byId(id)).filter(Boolean),
      ...modes.filter(m => !extra.includes(m.id) && !main.includes(m.id))];
  }
  function paintCards() {
    const focused = document.activeElement?.dataset?.mode;
    cards.replaceChildren(
      ...choices().map((m) => {
        const title = el('span', { class: 'm-title' }, el('strong', {}, say(m.title, lang)));
        const card = el('button', { class: 'm-card glass', type: 'button', 'data-mode': m.id }, title, el('span', { class: 'm-text' }, say(m.text, lang)));
        if (!m.available) {
          card.setAttribute('aria-disabled', 'true');
          title.append(el('em', {}, t(m.placeholder ? 'soon' : 'closed')));
        }
        return card;
      })
    );
    if (focused && !root.hidden) choose(cards.querySelector(`[data-mode="${focused}"]:not([aria-disabled])`));
  }
  cards.onclick = (e) => {
    const card = e.target.closest('[data-mode]');
    if (!card || card.getAttribute('aria-disabled') === 'true') return;
    const id = card.dataset.mode;
    if (id === 'drive') return homePage(true, 'tracks');
    if (id === 'back') return homePage(false, 'drive');
    if (id === 'duo') {
      view(duo.root);
      choose(duo.go);
    } else if (id === 'quick') {
      quick.car.value = game.session.model;
      view(quick.root);
      choose(quick.go);
    } else start(id);
  };

  // ---- moving through the menu: the focused entry is the chosen one (keyboard, mouse and touch alike). It carries the class "on", because :focus
  // does not show while the window itself has no focus.
  const mark = (n) => {
    for (const old of root.querySelectorAll('.on')) old.classList.remove('on');
    n?.classList?.add('on');
  };
  const choose = (n) => {
    if (!n) return;
    n.focus({ preventScroll: true });
    mark(n);
  };
  root.addEventListener('focusin', (e) => mark(e.target));
  const entries = () => [...root.querySelectorAll('button, a[href], input, select:enabled')].filter((n) => !n.closest('[hidden]') && n.getAttribute('aria-disabled') !== 'true');
  const first = () => choose(options.hidden ? entries()[0] : level);
  function move(step) {
    const all = entries(),
      at = all.indexOf(document.activeElement);
    choose(all[at < 0 ? (step > 0 ? 0 : all.length - 1) : (at + step + all.length) % all.length]);
  }
  function view(panel) {
    duo.root.hidden = panel !== duo.root;
    quick.root.hidden = panel !== quick.root;
    home.hidden = panel !== home;
    options.hidden = panel !== options;
    controls.hidden = panel !== controls;
    account.show(panel === account.el);
    if (panel === controls) choose(controlsDone);
    if (panel === options) {
      level.value = Math.round(game.volume() * 100);
      percent.textContent = level.value + ' %';
      for (const s of sets) s.paint();
      first();
    }
    if (!root.hidden) place();
  }
  toOptions.onclick = () => view(options);
  toControls.onclick = () => view(controls);
  toAccount.onclick = who.onclick = () => view(account.el);
  controlsDone.onclick = () => {
    view(options);
    choose(toControls);
  };
  done.onclick = () => {
    view(home);
    choose(toOptions);
  };
  root.addEventListener('pointermove', (e) => {
    const entry = e.pointerType === 'mouse' && e.target.closest?.('.m-card:not([aria-disabled]), .m-small');
    if (entry && entry !== document.activeElement) choose(entry);
  });
  // First in line (capture), so no key reaches the game while the menu is open.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const k = e.code;
      if (root.hidden) {
        // Esc at the start line, before the race is running: back to the main menu
        if (k === 'Escape' && !e.repeat && game.state() === 'intro') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (!leave()) show();
        }
        return;
      }
      e.stopImmediatePropagation();
      if (e.target.tagName === 'SELECT' && k !== 'Escape') return;
      const slider = e.target === level;
      if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'KeyS' || k === 'KeyW' || (!slider && ['ArrowRight', 'ArrowLeft', 'KeyD', 'KeyA'].includes(k))) {
        e.preventDefault();
        move(['ArrowDown', 'ArrowRight', 'KeyS', 'KeyD'].includes(k) ? 1 : -1);
      } else if (k === 'Escape') {
        e.preventDefault();
        if (!duo.root.hidden) homePage(false, 'duo');
        else if (!quick.root.hidden) homePage(false, 'quick');
        else if (!home.hidden && browsing) homePage(false, 'drive');
        else if (!controls.hidden) controlsDone.onclick();
        else if (!options.hidden) done.onclick();
      } else if ((k === 'Enter' || k === 'Space') && !entries().includes(document.activeElement)) {
        e.preventDefault();
        first();
      }
    },
    true
  );

  // ---- open and closed
  let raf = 0,
    since = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches,
    upright = matchMedia('(max-aspect-ratio: 11/10)'),
    low = matchMedia('(max-height: 480px)');
  // Where the car stands behind the menu, so the cards never cover it, measured from the room the layout leaves (the three layouts of menu.css): in
  // the band between the title and the cards on an upright phone, in the middle of the room right of the cards otherwise.
  let stage = [0.1, 0.18, 1, 0.12, 0]; // the camera's turn and its swing, its distance, the picture moved right and up
  function place() {
    const W = innerWidth,
      H = innerHeight,
      panel = ([duo.root, quick.root, options, controls, account.el].find((p) => !p.hidden) ?? home).getBoundingClientRect();
    if (upright.matches) {
      const top = head.getBoundingClientRect().bottom,
        band = Math.max(0, panel.top - top) / H;
      stage = [0.2, 0.12, Math.min(1, Math.max(0.6, 1.15 - 1.4 * band)), 0, Math.min(0.3, Math.max(0, 0.52 - (top + panel.top) / 2 / H))];
    } else stage = [0.1, 0.18, low.matches ? 0.8 : 1, Math.min(low.matches ? 0.32 : 0.2, Math.max(0, (panel.right + W) / 2 / W - 0.5)), low.matches ? 0.05 : 0];
  }
  // a slow sway round the car, never away from the sunset
  function aim(now) {
    const [turn, swing, near, right, up] = stage;
    game.look(turn + (still ? 0 : swing * Math.sin((now - since) * 0.00016)), near, right, up);
  }
  function sway(now) {
    if (root.hidden) return;
    aim(now);
    raf = requestAnimationFrame(sway);
  }
  window.addEventListener('resize', () => {
    if (root.hidden) return;
    place();
    aim(performance.now());
  });
  function show() {
    if (game.state() !== 'intro') game.reset();
    $('game').classList.add('in-menu');
    root.hidden = false;
    homePage(false, 'quick');
    cancelAnimationFrame(raf);
    since = performance.now();
    aim(since);
    if (!still) raf = requestAnimationFrame(sway);
  }
  function hide() {
    document.activeElement?.blur?.();
    root.hidden = true;
    $('game').classList.remove('in-menu');
    cancelAnimationFrame(raf);
    game.look();
  }

  // ---- the modes this page has itself; free drive and the practice ground hold their place until their modules register them
  register('race', { title: { de: TEXT.race[0], en: TEXT.race[1] }, text: { de: TEXT.raceText[0], en: TEXT.raceText[1] }, start: () => game.reset() }); // the start line with its smoke and the car picker, as the page opened before
  register('garage', { title: { de: TEXT.garage[0], en: TEXT.garage[1] }, text: { de: TEXT.garageText[0], en: TEXT.garageText[1] }, start: () => game.garage() });
  register('free', { placeholder: true, title: { de: TEXT.free[0], en: TEXT.free[1] }, text: { de: TEXT.freeText[0], en: TEXT.freeText[1] } });
  register('practice', { placeholder: true, title: { de: TEXT.practice[0], en: TEXT.practice[1] }, text: { de: TEXT.practiceText[0], en: TEXT.practiceText[1] } });
  paintCards();
  watch(() => {
    paintCards();
    if (current()) {
      if (!root.hidden) hide();
    } else if (root.hidden) show();
  });

  // ---- the ways back to the menu
  // the garage opened from the menu closes back into the menu (the garage opened in a race goes back to the race, as before)
  const shop = $('shop');
  if (shop) new MutationObserver(() => shop.hidden && current() === 'garage' && leave()).observe(shop, { attributes: true, attributeFilter: ['hidden'] });
  // the pause and finish panel gets a "Main menu" button
  const toMenu = el('button', { id: 'toMenu', type: 'button' }, t('menu'));
  toMenu.onclick = () => {
    if (!leave()) show();
  };
  $('actions')?.after(toMenu);
  // on a phone the pause button at the start line, before the race is running, leads back too
  $('pauseBtn')?.addEventListener('click', () => {
    if (root.hidden && game.state() === 'intro') leave();
  });

  show();
}
