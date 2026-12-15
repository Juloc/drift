// The workshop screen: the car stands in the picture, the player fits parts from the catalogue (parts.js) and
// fine-tunes the ones that are adjustable. This file only draws and listens; what a build does to the car is
// build.js, and everything that touches the race (the car, the camera, the sound) comes in as `host` from race.js.
import { catalogue } from '../data/parts.js';
import { has } from '../view/workshop/look.js';
import { apply, summary, sliders, fit, adjusted, fitted, usable, stockBuild } from '../sim/build.js';
import { classOf } from '../sim/performance.js';
import { classBadge } from './classbadge.js';

let hooks = null;
// The one way in and out for other modules (the main menu's garage mode).
export function openWorkshop() {
  hooks?.open();
}
export function closeWorkshop() {
  hooks?.close();
}
// Another car on the lift, so many places further in the garage (the first car's choice, app/firstcar.js).
export function turnWorkshop(step) {
  if (step) hooks?.cycle(step);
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
    badge = classBadge(de),
    next = button('', '›', car);
  title.after(badge.el);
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
    const b = button('ws-cat', '', rail, c.icon);
    el('span', 'ws-lab ws-full', say(c.name), b);
    el('span', 'ws-lab ws-brief', say(c.short || c.name), b);
    b.title = say(c.name);
    el('i', 'ws-dot', '', b);
    b.onclick = () => open('parts', c);
    return b;
  });

  // The panel: on top the two things a workshop does, fitting parts and tuning them.
  const panel = el('div', 'ws-panel ws-glass', '', root),
    switcher = el('div', 'ws-tabs', '', panel),
    partsTab = button('ws-tab', t('Teile', 'Parts'), switcher, 0),
    tuneTab = button('ws-tab', 'Tuning', switcher, TUNE);
  el('small', '', t('Einbauen', 'Upgrades'), partsTab.lastChild);
  el('small', '', t('Feinabstimmung', 'Fine tuning'), tuneTab.lastChild);
  el('i', 'ws-dot', '', tuneTab);
  partsTab.onclick = () => open('parts');
  tuneTab.onclick = () => open('tune');
  const body = el('div', 'ws-body', '', panel),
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
  // the rev counter is the last figure of the strip: revs, boost when a turbo blows, and the needle as its bar
  const dyno = el('div', 'ws-stat ws-dyno', '', strip);
  el('small', '', t('U/min', 'rpm'), dyno);
  const revs = el('b', '', '', dyno),
    pressure = el('em', '', '', dyno),
    needle = el('i', '', '', el('div', 'ws-bar', '', dyno));

  // --- what is shown ---
  const build = () => host.build();
  const shown = () => hover || mark;
  function open(nextPane, nextCategory = category, group) {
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
    if (pane === 'parts') host.look(...views[category.view], category.id); // the id tells a place with its own camera (the workshop room) which part of the car is meant
    render();
    body.scrollTop = 0;
    if (group) body.querySelector(`[data-slot="${group}"]`)?.scrollIntoView({ block: 'start' });
  }

  function stats() {
    const now = summary(host.car(), build()),
      look = shown(),
      then = look ? summary(host.car(), fit(build(), look.slot.id, look.part.id)) : now;
    badge.show(classOf(then)); // with the part looked at, as the figures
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
        `Kupplung rutscht: hält ${number(then.holds)} Nm, Motor ${number(then.nm)} Nm`,
        `Clutch slips: holds ${number(then.holds)} Nm, engine makes ${number(then.nm)} Nm`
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
      el('h4', '', say(slot.name), box);
      const row = el('div', 'ws-row', '', box),
        on = fitted(now, slot);
      slot.parts.forEach((part, i) => {
        const b = button('ws-part', '', row);
        const pips = el('span', 'ws-pips', '', b);
        if (!slot.pick) for (let k = 1; k < slot.parts.length; k++) el('i', k <= i ? 'on' : '', '', pips);
        el('b', '', say(part.name), b);
        b.classList.toggle('fitted', part === on);
        b.classList.toggle('marked', mark?.part === part && mark.slot === slot);
        b.classList.toggle('off', !usable(now, part) || has(host.car().key, part.look));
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
      own = has(host.car().key, part.look), // the fitting kit has no row for this car: nothing to fit
      can = usable(now, part) && !own;
    el('b', '', say(part.name), detail);
    el('p', '', say(part.text), detail);
    const chips = el('div', 'ws-chips', '', detail);
    for (const fact of facts(slot, part)) el('span', '', fact, chips);
    // A fitted part with sliders leads straight to them.
    const dials = on ? sliders(host.car(), now).filter((s) => s.from === slot.id) : [];
    const go = button('ws-fit', dials.length ? t('Einstellen', 'Tune') : on ? t('Eingebaut', 'Fitted') : can ? t('Einbauen', 'Fit') : own ? t('Nicht für dieses Auto', 'Not for this car') : part.needs[2] ? say(part.needs[2]) : t('Braucht einen Turbo', 'Needs a turbo'), detail);
    go.classList.toggle('ws-go', dials.length > 0);
    go.disabled = (on && !dials.length) || !can;
    go.onclick = dials.length ? () => open('tune', category, dials[0].slot) : install;
  }
  function install() {
    if (!mark || !usable(build(), mark.part) || has(host.car().key, mark.part.look) || fitted(build(), mark.slot) === mark.part) return;
    change(fit(build(), mark.slot.id, mark.part.id));
  }
  function change(next) {
    undo = null;
    host.fit(next);
    render();
  }

  // One value of a part: a thick track with ticks, a mark where a stock car stands, a big thumb, the value in
  // its unit, minus and plus for one exact step, and the way back to the value the part came with.
  function dial(s, box) {
    const wrap = el('div', 'ws-dial', '', box),
      head = el('div', 'ws-dial-head', '', wrap);
    el('span', '', say(s.name), head);
    const out = el('output', '', '', head),
      back = button('ws-round ws-back', '', head, RESET),
      row = el('div', 'ws-dial-row', '', wrap),
      less = button('ws-round', '−', row),
      run = el('div', 'ws-run', '', row),
      more = button('ws-round', '+', row),
      line = el('div', 'ws-line', '', run),
      ticks = el('i', 'ws-ticks', '', line),
      fill = el('i', 'ws-fill', '', line),
      mark = el('i', 'ws-stock', '', line),
      thumb = el('i', 'ws-thumb', '', line);
    const steps = Math.round((s.max - s.min) / s.step),
      every = [1, 2, 5, 10, 20, 25, 50, 100].find((k) => steps / k <= 22),
      share = (v) => ((v - s.min) / (s.max - s.min)) * 100;
    let value = s.value;
    back.title = t('Zurück auf den Ausgangswert', 'Back to the starting value');
    back.setAttribute('aria-label', back.title);
    less.setAttribute('aria-label', say(s.name) + t(': weniger', ': less'));
    more.setAttribute('aria-label', say(s.name) + t(': mehr', ': more'));
    run.tabIndex = 0;
    run.setAttribute('role', 'slider');
    run.setAttribute('aria-label', say(s.name));
    run.setAttribute('aria-valuemin', s.min);
    run.setAttribute('aria-valuemax', s.max);
    ticks.style.backgroundSize = (100 * every) / steps + '% 100%';
    mark.hidden = s.stock === undefined;
    mark.title = t('Serie', 'Stock');
    if (!mark.hidden) mark.style.left = share(s.stock) + '%';
    const paint = () => {
      out.textContent = withUnit(value, s.digits, say(s.unit));
      fill.style.width = thumb.style.left = share(value) + '%';
      back.classList.toggle('idle', value === s.start);
      less.disabled = value <= s.min;
      more.disabled = value >= s.max;
      run.setAttribute('aria-valuenow', value);
      run.setAttribute('aria-valuetext', out.textContent);
    };
    const set = (v) => {
      v = +Math.min(s.max, Math.max(s.min, s.min + Math.round((v - s.min) / s.step) * s.step)).toFixed(s.digits);
      if (v === value) return;
      value = v;
      undo = null;
      paint();
      host.fit(adjusted(build(), s.id, v));
      stats();
    };
    const point = (e) => {
      const r = line.getBoundingClientRect();
      set(s.min + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (s.max - s.min));
    };
    run.onpointerdown = (e) => {
      run.setPointerCapture(e.pointerId);
      point(e);
    };
    run.onpointermove = (e) => run.hasPointerCapture(e.pointerId) && point(e);
    run.onkeydown = (e) => {
      const move = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5 }[e.code];
      if (move) set(value + move * s.step);
      else if (e.code === 'Home') set(s.min);
      else if (e.code === 'End') set(s.max);
      else return;
      e.preventDefault();
    };
    less.onclick = () => set(value - s.step);
    more.onclick = () => set(value + s.step);
    back.onclick = () => set(s.start);
    paint();
  }

  function tuning() {
    const list = sliders(host.car(), build());
    if (!list.length) {
      el(
        'p',
        'ws-empty',
        t(
          'Dieses Auto hat noch kein einstellbares Teil. Einstellbar sind: Gewindefahrwerk, Ladedruckregler, Sperrdifferenzial, Schnellwechsel-Achse, Winkel-Kit, Sport- oder Semi-Slick-Reifen und die große Bremsanlage.',
          'This car has no adjustable part yet. Adjustable are: coilovers, a boost controller, a limited-slip differential, a quick-change rear end, an angle kit, sport or semi-slick tyres and the big brake kit.'
        ),
        body
      );
      button('ws-fit', t('Zu den Teilen', 'To the parts'), body).onclick = () => open('parts');
      return;
    }
    let group = null,
      box;
    for (const s of list) {
      if (s.slot !== group) {
        group = s.slot;
        box = el('div', 'ws-slot', '', body);
        box.dataset.slot = s.slot;
        const head = el('h4', '', '', box);
        el('span', 'ws-ico i' + catalogue.find((c) => c.slots.some((slot) => slot.id === s.slot)).icon, '', head);
        el('span', '', say(s.part.name), head);
      }
      dial(s, box);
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
    partsTab.classList.toggle('active', pane === 'parts');
    tuneTab.classList.toggle('active', pane === 'tune');
    tuneTab.classList.toggle('changed', sliders(host.car(), now).length > 0);
    stage = null;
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
      const text = number(Math.round(rpm / 10) * 10);
      if (revs.textContent !== text) revs.textContent = text;
      const bar = boost > 0.005 ? number(boost, 2) + ' bar' : '';
      if (pressure.textContent !== bar) pressure.textContent = bar;
      needle.style.width = Math.min(100, (100 * rpm) / limit) + '%';
      dyno.classList.toggle('on', rpm > limit * 0.16);
    }
  };
}
