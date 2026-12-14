// The workshop screen: the car stands in the picture, the player fits parts from the catalogue (parts.js) and
// fine-tunes the ones that are adjustable. This file only draws and listens; what a build does to the car is
// build.js, and everything that touches the race (the car, the camera, the sound) comes in as `host` from race.js.
import { catalogue } from './parts.js';
import { apply, summary, sliders, fit, adjusted, fitted, usable, stockBuild } from './build.js';

let hooks = null;
// The one way in and out for other modules (the main menu's garage mode).
export function openWorkshop() {
  hooks?.open();
}
export function closeWorkshop() {
  hooks?.close();
}

// Where the camera stands for a category: [orbit, elevation] around the car (0 is behind it).
const views = { three: [0.74, 0.05], front: [2.5, 0.1], nose: [2.82, 0.04], rear: [0.3, 0.03], side: [1.57, 0.02], low: [1.18, 0] };
const TUNE = 11,
  CONTROLS = 12,
  TECH = 13,
  RESET = 14,
  REV = 15;

export function workshop(host) {
  hooks = host;
  const root = document.getElementById('shop'),
    de = host.de,
    t = (a, b) => (de ? a : b),
    say = (text) => (typeof text === 'string' ? text : text[de ? 'de' : 'en']);
  const number = (v, digits = 0) => v.toLocaleString(de ? 'de-DE' : 'en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('-', '−');
  const signed = (v, digits = 0) => (v > 0 ? '+' : '') + number(v, digits);
  const withUnit = (v, digits, unit) => number(v, digits) + (unit === '°' ? '' : ' ') + unit;
  const el = (tag, cls, text, parent) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    parent?.append(e);
    return e;
  };
  const button = (cls, text, parent, icon) => {
    const b = el('button', cls, '', parent);
    b.type = 'button';
    if (icon !== undefined) el('span', 'ws-ico i' + icon, '', b);
    if (text) el('span', 'ws-lab', text, b);
    return b;
  };

  root.tabIndex = -1;
  root.setAttribute('aria-label', t('Werkstatt', 'Workshop'));
  let pane = 'parts',
    category = catalogue[0],
    mark = null, // the part the player looks at: { slot, part }
    hover = null,
    undo = null,
    stage = null;

  // --- the frame: car switch, actions, rail, panel, stat strip ---
  const car = el('div', 'ws-car ws-glass', '', root),
    prev = button('', '‹', car),
    title = el('h2', '', '', car),
    next = button('', '›', car);
  prev.setAttribute('aria-label', t('Voriges Auto', 'Previous car'));
  next.setAttribute('aria-label', t('Nächstes Auto', 'Next car'));
  prev.onclick = () => host.cycle(-1);
  next.onclick = () => host.cycle(1);

  const side = el('div', 'ws-side', '', root);
  const action = (icon, label) => {
    const b = button('ws-act ws-glass', label, side, icon);
    b.title = label;
    b.setAttribute('aria-label', label);
    return b;
  };
  const rev = action(REV, t('Gas · W', 'Rev · W')),
    tech = action(TECH, t('Technik · X', 'Cutaway · X')),
    controls = action(CONTROLS, t('Steuerung', 'Controls')),
    reset = action(RESET, t('Serienzustand', 'Reset to stock'));
  const done = button('ws-done', '', root);
  el('span', 'ws-long', t('Zurück auf die Strecke', 'Back to track'), done);
  el('span', 'ws-short', t('Fertig', 'Done'), done);
  done.onclick = () => host.close();

  const rail = el('nav', 'ws-rail ws-glass', '', root);
  rail.setAttribute('aria-label', t('Bereiche', 'Categories'));
  const tabs = catalogue.map((c) => {
    const b = button('ws-cat', say(c.name), rail, c.icon);
    b.title = say(c.name);
    el('i', 'ws-dot', '', b);
    b.onclick = () => open('parts', c);
    return b;
  });
  const tuneTab = button('ws-cat ws-tune', t('Feinabstimmung', 'Fine tuning'), rail, TUNE);
  tuneTab.title = t('Feinabstimmung', 'Fine tuning');
  el('i', 'ws-dot', '', tuneTab);
  tuneTab.onclick = () => open('tune');

  const panel = el('div', 'ws-panel ws-glass', '', root),
    body = el('div', 'ws-body', '', panel),
    detail = el('div', 'ws-detail', '', panel);
  const steer = el('div', 'ws-controls steering-panel', '', panel),
    testKeys = host.controls(steer),
    loud = el('label', '', t('Lautstärke', 'Volume'), steer),
    level = el('output', '', '', loud),
    volume = el('input', '', '', loud);
  volume.type = 'range';
  volume.min = 0;
  volume.max = 100;
  volume.oninput = () => {
    host.volume(+volume.value / 100);
    level.textContent = volume.value + ' %';
  };

  el('div', 'ws-stage', '', root);
  const strip = el('div', 'ws-stats ws-glass', '', root),
    warn = el('div', 'ws-warn', '', strip);
  // key of summary(), label, unit, digits, bar from, bar to, which way is better
  const tiles = [
    ['kw', t('Leistung', 'Power'), 'kW', 0, 0, 650, 1],
    ['nm', t('Drehmoment', 'Torque'), 'Nm', 0, 0, 850, 1],
    ['kg', t('Gewicht', 'Weight'), 'kg', 0, 700, 1700, -1],
    ['ratio', t('Pro Tonne', 'Per tonne'), 'kW/t', 0, 0, 520, 1],
    ['grip', t('Haftung', 'Grip'), 'g', 2, 0.9, 1.5, 1],
    ['lock', t('Einschlag', 'Lock'), '°', 0, 20, 70, 1]
  ].map(([key, label, unit, digits, from, to, better]) => {
    const tile = el('div', 'ws-stat', '', strip);
    el('small', '', label, tile);
    const value = el('b', '', '', tile),
      delta = el('em', '', '', tile),
      bar = el('div', 'ws-bar', '', tile),
      base = el('i', 'ws-base', '', bar),
      change = el('i', 'ws-change', '', bar);
    return { key, unit, digits, from, to, better, value, delta, base, change };
  });
  const dyno = el('div', 'ws-dyno ws-glass', '', root),
    revs = el('span', '', '', dyno),
    pressure = el('span', '', '', dyno),
    needle = el('i', '', '', el('div', 'ws-bar', '', dyno));

  // --- what is shown ---
  const build = () => host.build();
  const shown = () => hover || mark;
  function open(nextPane, nextCategory = category) {
    if (pane === 'controls' && nextPane !== 'controls') testKeys.stop();
    pane = nextPane;
    category = nextCategory;
    hover = null;
    mark = pane === 'parts' ? { slot: category.slots[0], part: fitted(build(), category.slots[0]) } : null;
    if (pane === 'controls') {
      testKeys.start();
      volume.value = Math.round(host.volume() * 100);
      level.textContent = volume.value + ' %';
    }
    if (pane === 'parts') host.look(...views[category.view]);
    render();
    body.scrollTop = 0;
  }

  function stats() {
    const now = summary(host.car(), build()),
      look = shown(),
      then = look ? summary(host.car(), fit(build(), look.slot.id, look.part.id)) : now;
    for (const s of tiles) {
      const a = now[s.key],
        b = then[s.key],
        share = (v) => Math.min(1, Math.max(0, (v - s.from) / (s.to - s.from))) * 100,
        diff = +(b - a).toFixed(s.digits);
      s.value.textContent = withUnit(b, s.digits, s.unit) + (s.key === 'kw' ? ' · ' + number(then.ps) + ' PS' : '');
      s.delta.textContent = diff ? signed(diff, s.digits) : '';
      s.delta.className = diff ? (diff * s.better > 0 ? 'ws-up' : 'ws-down') : '';
      s.base.style.width = share(Math.min(a, b)) + '%';
      s.change.style.left = share(Math.min(a, b)) + '%';
      s.change.style.width = Math.abs(share(b) - share(a)) + '%';
      s.change.className = 'ws-change ' + (diff * s.better > 0 ? 'ws-up' : 'ws-down');
    }
    const slips = then.nm > then.holds;
    warn.hidden = !slips;
    if (slips)
      warn.textContent = t(
        `Die Kupplung rutscht: sie hält ${number(then.holds)} Nm, der Motor drückt ${number(then.nm)} Nm.`,
        `The clutch slips: it holds ${number(then.holds)} Nm, the engine makes ${number(then.nm)} Nm.`
      );
  }

  // What a part changes besides the six bars, as short facts with real numbers.
  function facts(slot, part) {
    const a = apply(host.car(), fit(build(), slot.id, 'stock')),
      b = apply(host.car(), fit(build(), slot.id, part.id)),
      list = [];
    const add = (changed, text) => changed && list.push(text);
    const share = (label, x, y, tail = '') => {
      const percent = Math.round((y / x - 1) * 100);
      if (percent) list.push(label + signed(percent) + ' %' + tail);
    };
    const brakes = (f) => (f.brakeFront + f.brakeRear) * f.mass;
    add(a.boost !== b.boost, t('Ladedruck ', 'Boost ') + number(b.boost, 2) + ' bar');
    add(a.clutch !== b.clutch, t('Kupplung hält ', 'Clutch holds ') + number(host.car().peak * b.clutch) + ' Nm');
    share(t('Schwungrad ', 'Flywheel '), a.fly, b.fly);
    add(a.final !== b.final, t('Achse ', 'Final drive ') + number(b.final, 2) + ' : 1');
    add(a.drop !== b.drop, t('Höhe ', 'Ride height ') + signed(-b.drop) + ' mm');
    share(t('Federn ', 'Springs '), a.spring * a.mass, b.spring * b.mass);
    share(t('Lenkung ', 'Steering '), a.rack, b.rack, t(' schneller', ' quicker'));
    share(t('Bremskraft ', 'Brake force '), brakes(a), brakes(b));
    add(a.fade !== b.fade, t('Fading ab ', 'Fade from ') + number(b.fade) + ' °C');
    share(t('Handbremse ', 'Handbrake '), a.hand * a.mass, b.hand * b.mass);
    add(a.spacer !== b.spacer, t('Spur ', 'Track ') + signed(Math.round((b.spacer - a.spacer) * 2000)) + ' mm');
    if (a.gripFront === b.gripFront) share(t('Haftung hinten ', 'Rear grip '), a.gripRear, b.gripRear);
    add(a.mass !== b.mass, signed(b.mass - a.mass) + ' kg');
    add(a.front !== b.front, t('Gewicht vorn ', 'Front weight ') + number(b.front * 100, 1) + ' %');
    add(!!part.tune, t('einstellbar', 'adjustable'));
    return list;
  }

  function parts() {
    el('h3', '', say(category.name), body);
    const now = build();
    for (const slot of category.slots) {
      const box = el('div', 'ws-slot', '', body);
      if (category.slots.length > 1) el('h4', '', say(slot.name), box);
      const row = el('div', 'ws-row', '', box),
        on = fitted(now, slot);
      slot.parts.forEach((part, i) => {
        const b = button('ws-part', '', row);
        const pips = el('span', 'ws-pips', '', b);
        for (let k = 1; k < slot.parts.length; k++) el('i', k <= i ? 'on' : '', '', pips);
        el('b', '', say(part.name), b);
        b.classList.toggle('fitted', part === on);
        b.classList.toggle('marked', mark?.part === part && mark.slot === slot);
        b.classList.toggle('off', !usable(now, part));
        b.setAttribute('aria-pressed', part === on);
        b.onclick = () => {
          const again = mark?.part === part && mark.slot === slot;
          mark = { slot, part };
          hover = null;
          if (again) install();
          else render();
        };
        b.onpointerenter = (e) => {
          if (e.pointerType !== 'mouse') return;
          hover = { slot, part };
          stats();
        };
        b.onpointerleave = () => {
          if (!hover) return;
          hover = null;
          stats();
        };
      });
    }
    if (!mark) return;
    const { slot, part } = mark,
      on = fitted(now, slot) === part,
      can = usable(now, part);
    el('b', '', say(part.name), detail);
    el('p', '', say(part.text), detail);
    const chips = el('div', 'ws-chips', '', detail);
    for (const fact of facts(slot, part)) el('span', '', fact, chips);
    const go = button('ws-fit', on ? t('Eingebaut', 'Fitted') : can ? t('Einbauen', 'Fit') : t('Braucht einen Turbo', 'Needs a turbo'), detail);
    go.disabled = on || !can;
    go.onclick = install;
  }
  function install() {
    if (!mark || !usable(build(), mark.part) || fitted(build(), mark.slot) === mark.part) return;
    change(fit(build(), mark.slot.id, mark.part.id));
  }
  function change(next) {
    undo = null;
    host.fit(next);
    render();
  }

  function tuning() {
    el('h3', '', t('Feinabstimmung', 'Fine tuning'), body);
    const list = sliders(host.car(), build());
    if (!list.length) {
      el(
        'p',
        'ws-empty',
        t(
          'Dieses Auto hat keine einstellbaren Teile. Regler bringen: Gewindefahrwerk, Ladedruckregler, Sperrdifferenzial, Schnellwechsel-Achse, Winkel-Kit, Sport- oder Semi-Slick-Reifen und die große Bremsanlage.',
          'This car has no adjustable parts. These bring sliders: coilovers, a boost controller, a limited-slip differential, a quick-change rear end, an angle kit, sport or semi-slick tyres and the big brake kit.'
        ),
        body
      );
      return;
    }
    let group = null,
      box;
    for (const s of list) {
      if (s.slot !== group) {
        group = s.slot;
        box = el('div', 'ws-slot', '', body);
        el('h4', '', say(s.part.name), box);
      }
      const row = el('label', 'ws-slider', '', box);
      el('span', '', say(s.name), row);
      const out = el('output', '', '', row),
        input = el('input', '', '', row);
      const show = (v) => (out.textContent = withUnit(v, s.digits, say(s.unit)));
      input.type = 'range';
      input.min = s.min;
      input.max = s.max;
      input.step = s.step;
      input.value = s.value;
      show(s.value);
      input.oninput = () => {
        undo = null;
        show(+input.value);
        host.fit(adjusted(build(), s.id, +input.value));
        stats();
      };
      input.ondblclick = () => {
        input.value = s.start;
        input.oninput();
      };
    }
  }

  function render() {
    const now = build();
    title.textContent = host.name();
    root.dataset.pane = pane;
    tabs.forEach((b, i) => {
      b.classList.toggle('active', pane === 'parts' && catalogue[i] === category);
      b.classList.toggle('changed', catalogue[i].slots.some((slot) => fitted(now, slot) !== slot.parts[0]));
    });
    tuneTab.classList.toggle('active', pane === 'tune');
    tuneTab.classList.toggle('changed', sliders(host.car(), now).length > 0);
    controls.classList.toggle('active', pane === 'controls');
    reset.lastChild.textContent = undo ? t('Rückgängig', 'Undo') : t('Serienzustand', 'Reset to stock');
    reset.title = reset.lastChild.textContent;
    reset.setAttribute('aria-label', reset.title);
    reset.disabled = !undo && !Object.keys(now.parts).length;
    body.replaceChildren();
    detail.replaceChildren();
    body.hidden = pane === 'controls';
    steer.hidden = pane !== 'controls';
    if (pane === 'parts') parts();
    if (pane === 'tune') tuning();
    detail.hidden = !detail.children.length;
    stats();
  }

  controls.onclick = () => open(pane === 'controls' ? 'parts' : 'controls');
  reset.onclick = () => {
    const before = build();
    if (undo) host.fit(undo);
    else host.fit(stockBuild());
    undo = undo ? null : before;
    if (mark) mark.part = fitted(build(), mark.slot);
    render();
  };
  tech.onclick = () => tech.classList.toggle('active', host.tech());
  rev.onpointerdown = (e) => {
    e.preventDefault();
    rev.setPointerCapture(e.pointerId);
    host.rev(true);
  };
  rev.onlostpointercapture = rev.onpointerup = rev.onpointercancel = () => host.rev(false);
  rev.onkeydown = rev.onkeyup = (e) => {
    if (e.code === 'Space' || e.code === 'Enter') host.rev(e.type === 'keydown');
  };
  const measure = () => (stage = null);
  window.addEventListener('resize', measure);

  return {
    show(controlsFirst) {
      root.hidden = false;
      undo = null;
      tech.classList.remove('active');
      measure();
      open(controlsFirst ? 'controls' : 'parts', catalogue[0]);
      root.focus({ preventScroll: true });
    },
    hide() {
      testKeys.stop();
      host.rev(false);
      root.hidden = true;
    },
    // The car changed: the same category, with this car's parts.
    refresh() {
      if (root.hidden) return;
      undo = null;
      if (mark) mark.part = fitted(build(), mark.slot);
      render();
    },
    // The part of the screen the panels leave free, for the camera: its centre from the middle of the screen
    // (in half screens; right and up are positive) and its share of the screen.
    stage() {
      if (!stage) {
        const r = root.querySelector('.ws-stage').getBoundingClientRect(),
          w = innerWidth,
          h = innerHeight;
        stage = { x: (2 * r.left + r.width) / w - 1, y: 1 - (2 * r.top + r.height) / h, w: Math.max(0.2, r.width / w), h: Math.max(0.2, r.height / h) };
      }
      return stage;
    },
    key(e) {
      return pane === 'controls' && testKeys.key(e);
    },
    tech(on) {
      tech.classList.toggle('active', on);
    },
    meter(rpm, limit, boost) {
      const text = number(Math.round(rpm / 10) * 10) + ' rpm';
      if (revs.textContent !== text) revs.textContent = text;
      const bar = boost > 0.005 ? number(boost, 2) + ' bar' : '';
      if (pressure.textContent !== bar) pressure.textContent = bar;
      needle.style.width = Math.min(100, (100 * rpm) / limit) + '%';
      dyno.classList.toggle('on', rpm > limit * 0.16);
    }
  };
}
