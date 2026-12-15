// The map builder's page: draw a road as a line of points seen from above, set width, height and banking, place
// things, zones and clips, choose the mood, and save the place as a file the game and the server can read
// (docs/MAPS.md). Nothing is sent anywhere: a place is loaded from and saved to a file on this device, and a draft
// is kept in the browser.
//   index.html?place=sakura-pass|maple-descent|harbour-ring|car-park-eight   opens an example
//   &select=<n> chooses point n, &tab=chosen|place|checks opens a tab, &tool=<name> takes a tool
// The rules of every change are in model.mjs, the pictures in draw.js, the road's sums in game/sim/maps/geometry.mjs.
import { blank, strip, text, validate, EDGES, KINDS, LIMITS, MOODS, OBJECTS, SIDES } from '../../sim/maps/place.mjs';
import { at, check, compile, figures, gates, grid, locate, sample } from '../../sim/maps/geometry.mjs';
import * as M from './model.mjs';
import { handOn, keepOwn, OWN } from './own.js';
import { say, sayPage } from './words.js';
import { apart, drawMap, drawProfile, profileScale } from './draw.js';

// German like the game, English with ?lang=en; the self-check looks for the English words.
const asked = new URLSearchParams(location.search),
  english = asked.get('lang') === 'en' || asked.has('selftest'),
  t = english ? (words) => words : say;
const $ = (id) => document.getElementById(id);
const el = (tag, cls, words) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (words != null) node.textContent = t(words);
  return node;
};
const { round, min, max, abs, atan2, PI } = Math;
const clamp = (v, a, b) => max(a, min(v, b));
const EXAMPLES = ['sakura-pass', 'maple-descent', 'harbour-ring', 'car-park-eight'];
const DRAFT = 'drift-map-builder-draft';
const LISTS = { object: 'objects', zone: 'zones', clip: 'clips' };

const state = { place: blank('pass'), line: null, issues: [], made: { gates: [], grid: [] }, choice: null, tool: 'point', tab: 'place', view: { x: 0, z: 0, k: 3 }, fitted: true, frozen: null };
const steps = M.history();
let pending = null; // the place before a change that is still going on (a drag, a slider being moved)

const map = $('map'),
  ctx = map.getContext('2d'),
  profile = $('profile'),
  pctx = profile.getContext('2d');
let size = { w: 1, h: 1 },
  psize = { w: 1, h: 1 };

// ---- The place and its measures ----

function measure() {
  const { place } = state;
  state.line = sample(place.points, place.closed);
  state.issues = check(place, state.line);
  state.made = state.line && place.start.s <= state.line.length ? { gates: gates(state.line, place).gates, grid: grid(state.line, place) } : { gates: [], grid: [] };
}

const begin = () => (pending ??= state.place);

// A change: `done` false while a drag or a slider is still moving (no step for undo yet).
function edit(next, done = true, rebuild = true) {
  begin();
  state.place = next;
  measure();
  paint();
  if (done) commit(rebuild);
}

function commit(rebuild = true) {
  if (pending && pending !== state.place) {
    steps.commit(pending);
    keep();
  }
  pending = null;
  if (!M.chosen(state.place, state.choice)) state.choice = null;
  if (rebuild) renderPanel();
  syncBar();
}

// Another place in the editor (a file, an example, a new one, a step back): the old one stays in the history.
function show(place, { remember = true, fitIt = true } = {}) {
  if (remember) steps.commit(state.place);
  pending = null;
  state.place = place;
  state.choice = M.chosen(place, state.choice) ? state.choice : null;
  measure();
  if (fitIt) fitView();
  keep();
  renderPanel();
  syncBar();
  paint();
}

function keep() {
  try {
    localStorage.setItem(DRAFT, text(state.place));
  } catch {
    // no storage (a private window): the draft is simply not kept
  }
}

function choose(choice, tab = true) {
  state.choice = choice;
  if (choice && tab) state.tab = 'chosen';
  renderPanel();
  syncBar();
  paint();
}

// Show the whole place. The view stays fitted (also when the page changes its size) until the person moves it.
function fitView() {
  // below the line of figures, which lies over the top of the map
  const top = size.h > 200 ? 50 : 0,
    view = M.fit(M.extent(state.place), { w: size.w, h: size.h - top }, min(size.w, size.h) < 420 ? 24 : 50);
  state.view = { ...view, z: view.z - top / 2 / view.k };
  state.fitted = true;
}
const moveView = (view) => {
  state.view = view;
  state.fitted = false;
};

let noteTimer = 0;
function note(words, bad = false) {
  const box = $('status');
  box.textContent = t(words);
  box.classList.toggle('bad', bad);
  box.hidden = false;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => (box.hidden = true), bad ? 12000 : 5000);
}
addEventListener('error', (e) => note('Error: ' + e.message, true));
addEventListener('unhandledrejection', (e) => note('Error: ' + (e.reason?.message ?? e.reason), true));

// ---- Painting ----

let queued = false;
function draw() {
  queued = false;
  drawMap(ctx, size, state.view, state);
  drawProfile(pctx, psize, state, state.frozen);
  showFigures();
  map.dataset.drawn = `${size.w}x${size.h} at ${state.view.k.toFixed(3)} px/m`;
}
// Draw with the next frame, however many changes came before it.
function paint() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(draw);
}

const metres = (v) => (v < 100 ? v.toFixed(1) : String(round(v))) + ' m';
const count = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);

function showFigures() {
  const box = $('figures'),
    errors = state.issues.filter((i) => i.level === 'error').length,
    warnings = state.issues.filter((i) => i.level === 'warning').length;
  box.replaceChildren();
  if (!state.line) {
    box.append(el('span', '', count(state.place.points.length, 'point') + ' · take Point and click on the map'));
    return;
  }
  const f = figures(state.line);
  box.append(el('b', '', metres(f.length)), el('span', '', count(f.corners, 'corner')), el('span', '', 'tightest ' + (Number.isFinite(f.tightest.radius) ? metres(f.tightest.radius) : 'none')));
  if (errors) box.append(el('span', 'bad', count(errors, 'error')));
  if (warnings) box.append(el('span', 'warn', count(warnings, 'warning')));
  if (!errors && !warnings) box.append(el('span', 'fine', 'checks passed'));
}

function resize() {
  const ratio = min(devicePixelRatio || 1, 2);
  for (const [canvas, context, set] of [
    [map, ctx, (v) => (size = v)],
    [profile, pctx, (v) => (psize = v)]
  ]) {
    const w = max(1, canvas.clientWidth),
      h = max(1, canvas.clientHeight);
    canvas.width = round(w * ratio);
    canvas.height = round(h * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    set({ w, h });
  }
  if (state.fitted) fitView();
  draw(); // at once: a canvas that changed its size is empty, and must not stay so until the next frame
}

// ---- The panel's parts ----

/** One value: its name and the value in big, then minus, a thick bar with ticks, plus. `set(value, done)`. */
function dial(label, value, { lo, hi, step = 1, jump = step, unit = '', digits = 0, hard = [lo, hi] }, set) {
  const box = el('div', 'dial'),
    head = el('div', 'dial-head'),
    out = el('output'),
    row = el('div', 'dial-row'),
    minus = el('button', 'round', '−'),
    plus = el('button', 'round', '+'),
    bar = el('input');
  let now = value;
  const fix = (v) => +(round(v / step) * step).toFixed(4),
    showIt = () => {
      out.textContent = now.toFixed(digits) + unit;
      bar.value = now;
      bar.style.setProperty('--f', String((clamp(now, lo, hi) - lo) / (hi - lo || 1)));
    };
  minus.type = plus.type = 'button';
  minus.setAttribute('aria-label', t(label + ': less'));
  plus.setAttribute('aria-label', t(label + ': more'));
  Object.assign(bar, { type: 'range', min: lo, max: hi, step });
  bar.setAttribute('aria-label', t(label));
  bar.oninput = () => {
    now = fix(+bar.value);
    showIt();
    set(now, false);
  };
  bar.onchange = () => set(now, true);
  const nudge = (dir) => {
    const to = clamp(fix(now + dir * jump), ...hard);
    if (to === now) return;
    now = to;
    showIt();
    set(now, true);
  };
  minus.onclick = () => nudge(-1);
  plus.onclick = () => nudge(1);
  head.append(el('span', '', label), out);
  row.append(minus, bar, plus);
  box.append(head, row);
  showIt();
  return box;
}

/** One choice of a few: a row of buttons, the chosen one marked. `options` are values or [value, words]. */
function chips(label, options, value, set) {
  const box = el('div', 'pick'),
    row = el('div', 'chips');
  for (const option of options) {
    const [v, words] = Array.isArray(option) ? option : [option, option],
      b = el('button', '', words);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(v === value));
    b.onclick = () => {
      for (const other of row.children) other.setAttribute('aria-pressed', String(other === b));
      set(v);
    };
    row.append(b);
  }
  box.append(el('span', 'pick-name', label), row);
  return box;
}

function button(words, act, cls = '') {
  const b = el('button', cls, words);
  b.type = 'button';
  b.onclick = act;
  return b;
}
const row = (...nodes) => {
  const box = el('div', 'buttons');
  box.append(...nodes);
  return box;
};
const heading = (words, small) => {
  const h = el('h2', '', words);
  if (small) h.append(el('small', '', small));
  return h;
};

// The four hints of a stretch's scenery; `own` true lets each one fall back to the place's.
function sceneryPicks(value, own, set) {
  const first = own ? [['', 'as the place']] : [];
  return [
    chips('Left edge', [...first, ...EDGES], value.left ?? '', (v) => set({ left: v || null })),
    chips('Right edge', [...first, ...EDGES], value.right ?? '', (v) => set({ right: v || null })),
    chips('Trees', [...first, ...SIDES], value.trees ?? '', (v) => set({ trees: v || null })),
    chips('Lamps', [...first, ...SIDES], value.lamps ?? '', (v) => set({ lamps: v || null }))
  ];
}

function startDials() {
  const { place, line } = state,
    length = line ? Math.floor(line.length) : 1000;
  return [
    dial('Start line at', min(place.start.s, length), { lo: 0, hi: length, step: 1, jump: 5, unit: ' m' }, (v, done) => edit(M.setStart(state.place, { s: v }), done, false)),
    dial('A gate every', place.start.gateEvery ?? 300, { lo: 50, hi: 1000, step: 10, jump: 50, unit: ' m', hard: LIMITS.gateEvery }, (v, done) => edit(M.setStart(state.place, { gateEvery: v }), done, false)),
    dial('Grid slots', place.start.slots ?? 8, { lo: 2, hi: 16, step: 2 }, (v, done) => edit(M.setStart(state.place, { slots: v }), done, false))
  ];
}

function chosenSheet() {
  const { place, choice, line } = state,
    thing = M.chosen(place, choice),
    out = [];
  if (!thing) {
    out.push(heading('Nothing chosen'));
    for (const words of [
      'Point: click on the map to add a point of the road; click on the road to put one in between. Drag a point to move it.',
      'Click the first point again to close the loop.',
      'Cone, Tyres, Barrel, Sign, Lamp, Clip: click to set one down. Zone: click beside the road.',
      'Select: click a thing to change it here. Drag the map to move it, pinch or use the wheel to zoom.'
    ])
      out.push(el('p', 'hint', words));
    return out;
  }
  const i = choice.index;
  if (choice.kind === 'point') {
    const ys = place.points.map((p) => p.y),
      last = !place.closed && i === place.points.length - 1,
      set = (patch) => (v, done) => edit(M.setPoint(state.place, i, { [patch]: v }), done, false);
    out.push(heading(`Point ${i + 1} of ${place.points.length}`, `x ${thing.x.toFixed(1)} m · z ${thing.z.toFixed(1)} m`));
    out.push(dial('Height', thing.y, { lo: Math.floor(min(...ys) - 20), hi: Math.ceil(max(...ys) + 20), step: 0.1, jump: 0.5, unit: ' m', digits: 1, hard: LIMITS.height }, set('y')));
    out.push(dial('Width', thing.width, { lo: LIMITS.width[0], hi: 20, step: 0.1, jump: 0.5, unit: ' m', digits: 1, hard: LIMITS.width }, set('width')));
    out.push(dial('Banking', thing.bank, { lo: LIMITS.bank[0], hi: LIMITS.bank[1], step: 0.5, jump: 1, unit: '°', digits: 1 }, set('bank')));
    out.push(
      row(
        button('Add a point after', () => {
          const from = line?.knots[i],
            to = line && (i + 1 < line.knots.length ? line.knots[i + 1] : line.length),
            made = line && !last ? M.insertOnLine(place, line, (from + to) / 2) : M.addPoint(place, thing.x + 20, thing.z, i);
          if (made.index < 0) return note('No more points fit in a place.', true);
          state.choice = { kind: 'point', index: made.index };
          edit(made.place);
        }),
        button('Delete', removeChosen)
      )
    );
    if (!last) {
      out.push(heading('From here to the next point'));
      out.push(...sceneryPicks(thing.scenery ?? {}, true, (patch) => edit(M.setPoint(state.place, i, { scenery: patch }), true, false)));
    }
  } else if (choice.kind === 'object') {
    out.push(heading(thing.type[0].toUpperCase() + thing.type.slice(1), `x ${thing.x.toFixed(1)} m · z ${thing.z.toFixed(1)} m`));
    out.push(chips('Kind', OBJECTS, thing.type, (v) => edit(M.setItem(state.place, 'objects', i, { type: v }), true, false)));
    out.push(dial('Heading', round((thing.h * 180) / PI / 5) * 5, { lo: 0, hi: 355, step: 5, jump: 15, unit: '°' }, (v, done) => edit(M.setItem(state.place, 'objects', i, { h: (v * PI) / 180 }), done, false)));
    out.push(row(button('Delete', removeChosen)));
  } else if (choice.kind === 'zone') {
    const length = line ? Math.floor(line.length) : 1000;
    out.push(heading('Drift zone ' + (i + 1), 'a band along the outside edge'));
    out.push(dial('From', min(thing.from, length), { lo: 0, hi: length, step: 1, jump: 5, unit: ' m' }, (v, done) => edit(M.setItem(state.place, 'zones', i, { from: v }), done, false)));
    out.push(dial('To', min(thing.to, length), { lo: 0, hi: length, step: 1, jump: 5, unit: ' m' }, (v, done) => edit(M.setItem(state.place, 'zones', i, { to: v }), done, false)));
    out.push(chips('Side', ['left', 'right'], thing.side, (v) => edit(M.setItem(state.place, 'zones', i, { side: v }), true, false)));
    out.push(row(button('Delete', removeChosen)));
  } else if (choice.kind === 'clip') {
    out.push(heading('Clip ' + (i + 1), `x ${thing.x.toFixed(1)} m · z ${thing.z.toFixed(1)} m`));
    out.push(dial('Radius of its ring', thing.r ?? 9, { lo: LIMITS.clipRadius[0], hi: LIMITS.clipRadius[1], step: 1, unit: ' m' }, (v, done) => edit(M.setItem(state.place, 'clips', i, { r: v }), done, false)));
    out.push(row(button('Delete', removeChosen)));
  } else if (choice.kind === 'start') {
    out.push(heading('Start line', 'the grid stands behind it, gate 1 is on it'));
    out.push(...startDials());
  }
  return out;
}

function placeSheet() {
  const { place } = state,
    set = (patch, rebuild = false) => edit({ ...state.place, ...patch }, true, rebuild),
    mood = (key) => chips(key[0].toUpperCase() + key.slice(1), MOODS[key], place.mood[key], (v) => set({ mood: { ...state.place.mood, [key]: v } })),
    out = [heading('The place')];
  out.push(chips('Kind', KINDS, place.kind, (v) => set({ kind: v }, true)));
  out.push(chips('Shape', [[false, 'A to B'], [true, 'Loop']], place.closed, (v) => {
    if (v && place.points.length < 3) note('A loop needs three points.');
    edit(M.setClosed(state.place, v));
  }));
  out.push(dial('Laps', place.laps, { lo: 1, hi: 20, step: 1, hard: LIMITS.laps }, (v, done) => edit({ ...state.place, laps: v }, done, false)));
  out.push(heading('Mood'), mood('time'), mood('season'), mood('weather'));
  out.push(heading('Start and gates'), ...startDials());
  out.push(heading('Scenery', 'for every stretch that says nothing else'));
  out.push(...sceneryPicks(place.scenery, false, (patch) => set({ scenery: { ...state.place.scenery, ...patch } })));
  if (place.kind === 'ground') {
    out.push(heading('Ground', place.ground ? `${place.ground.x1 - place.ground.x0} × ${place.ground.z1 - place.ground.z0} m` : 'no rectangle of its own'));
    out.push(row(button('Fit it around the line', () => edit(M.fitGround(state.place, 20))), button('None', () => edit(M.fitGround(state.place, null)))));
  }
  out.push(heading('More'));
  out.push(dial('Number of the place', place.id, { lo: 100, hi: 999, step: 1, hard: [0, 2147483647] }, (v, done) => edit({ ...state.place, id: v }, done, false)));
  out.push(row(button('Drive it the other way', () => edit(M.reverse(state.place)))));
  return out;
}

function checksSheet() {
  const { line, place, issues } = state,
    out = [heading('Figures')],
    list = el('dl', 'facts'),
    fact = (name, value) => list.append(el('dt', '', name), el('dd', '', value));
  if (line) {
    const f = figures(line);
    fact('Length', metres(f.length));
    fact('Corners', String(f.corners));
    fact('Tightest', Number.isFinite(f.tightest.radius) ? `${metres(f.tightest.radius)} at ${round(f.tightest.s)} m` : 'no bend');
    fact('Heights', `${f.low.toFixed(1)} to ${f.high.toFixed(1)} m`);
    fact('Steepest', round(f.steep * 100) + ' %');
    fact('Width', f.narrow === f.wide ? metres(f.narrow) : `${f.narrow.toFixed(1)} to ${f.wide.toFixed(1)} m`);
    fact('Gates', String(state.made.gates.length));
    fact('Things', `${place.objects.length} · ${count(place.zones.length, 'zone')} · ${count(place.clips.length, 'clip')}`);
  } else fact('Points', String(place.points.length));
  out.push(list, heading('Checks'));
  const format = validate(place).filter((l) => !l.startsWith('points: at least')),
    all = [...format.map((words) => ({ level: 'error', text: 'The file: ' + words })), ...issues];
  if (!all.length) out.push(el('p', 'issue fine', 'Nothing wrong: this place can be used.'));
  for (const issue of all) {
    const item = button(issue.text, () => {
      const where = issue.x != null ? issue : issue.from != null && line ? at(line, issue.at ?? issue.from) : null;
      if (!where) return;
      moveView({ ...state.view, x: where.x, z: where.z, k: max(state.view.k, 2.5) });
      paint();
    }, 'issue ' + issue.level);
    out.push(item);
  }
  return out;
}

function renderPanel() {
  const sheet = $('sheet'),
    top = sheet.scrollTop,
    same = sheet.dataset.tab === state.tab;
  sheet.replaceChildren(...(state.tab === 'chosen' ? chosenSheet() : state.tab === 'place' ? placeSheet() : checksSheet()));
  sheet.dataset.tab = state.tab;
  sheet.scrollTop = same ? top : 0;
}

function syncBar() {
  const { place, choice } = state,
    errors = state.issues.filter((i) => i.level === 'error').length;
  $('undo').disabled = !steps.canUndo;
  $('redo').disabled = !steps.canRedo;
  $('save').disabled = $('test').disabled = !state.line;
  if (document.activeElement !== $('name')) $('name').value = place.name;
  for (const b of $('tools').children) b.setAttribute('aria-pressed', String(b.dataset.tool === state.tool));
  for (const b of $('tabs').children) {
    b.setAttribute('aria-selected', String(b.dataset.tab === state.tab));
    if (b.dataset.tab === 'chosen') b.textContent = t(!choice ? 'Chosen' : choice.kind === 'point' ? 'Point ' + (choice.index + 1) : choice.kind === 'object' ? place.objects[choice.index]?.type ?? 'Thing' : choice.kind[0].toUpperCase() + choice.kind.slice(1));
    if (b.dataset.tab === 'checks') {
      b.textContent = t(errors ? `Checks (${errors})` : 'Checks');
      b.classList.toggle('bad', errors > 0);
    }
  }
  document.title = place.name + ' · ' + t('Map builder');
}

// ---- Acts ----

function removeChosen() {
  const { place, choice } = state;
  if (!choice || choice.kind === 'start') return;
  if (choice.kind === 'point') {
    state.choice = place.points.length > 1 ? { kind: 'point', index: max(0, choice.index - 1) } : null;
    edit(M.deletePoint(place, choice.index));
  } else {
    state.choice = null;
    edit(M.deleteItem(place, LISTS[choice.kind], choice.index));
  }
  paint();
}

function undo() {
  const back = steps.undo(state.place);
  if (back) show(back, { remember: false, fitIt: false });
}
function redo() {
  const again = steps.redo(state.place);
  if (again) show(again, { remember: false, fitIt: false });
}

function read(json, from, quiet = false) {
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    return note(from + ' is not a JSON file.', true);
  }
  const wrong = validate(data);
  if (wrong.length) return note(`${from} is not a place: ${wrong.slice(0, 3).join('; ')}${wrong.length > 3 ? ` (and ${wrong.length - 3} more)` : ''}`, true);
  state.choice = null;
  state.tool = 'select';
  show(strip(data));
  if (!quiet) note('Loaded: ' + data.name);
}

async function example(name, quiet = false) {
  const answer = await fetch(`../../data/places/${name}.json`);
  if (!answer.ok) return note('Could not load the example ' + name, true);
  read(await answer.text(), name, quiet);
}

function save() {
  if (!state.line) return note('Draw the road first: a place needs its line.', true);
  const place = state.place.name.trim() ? state.place : { ...state.place, name: 'Unnamed place' },
    wrong = validate(place);
  if (wrong.length) return note('Not saved: ' + wrong[0], true);
  const link = el('a'),
    url = URL.createObjectURL(new Blob([text(compile(place))], { type: 'application/json' })),
    errors = state.issues.filter((i) => i.level === 'error').length;
  link.href = url;
  link.download = (place.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'place') + '.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  note(errors ? `Saved ${link.download}, with ${count(errors, 'error')} the checks found: the game will not take it like this.` : 'Saved ' + link.download, errors > 0);
}

// The way back to the game's menu, and the drawn place driven at once: it stays on this device (own.js), the game opens on it.
const GAME = '../../';
function test() {
  const made = keepOwn(state.place.name.trim() ? state.place : { ...state.place, name: t('Unnamed place') });
  if (made.wrong) {
    state.tab = 'checks';
    renderPanel();
    syncBar();
    return note('Not ready to drive: ' + made.wrong, true);
  }
  location.assign(GAME + handOn(location.search, { place: OWN }));
}

// ---- The map under the pointer ----

const fingers = new Map();
let drag = null;
const spot = (e, canvas = map) => {
  const box = canvas.getBoundingClientRect();
  return { x: e.clientX - box.left, y: e.clientY - box.top };
};
const world = (p) => M.toWorld(state.view, size, p.x, p.y);
// Keep getting a pointer's moves when it leaves the canvas (a pointer made up by the self-check cannot be kept).
const capture = (canvas, e) => {
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    // not a real pointer
  }
};

// Undo what the first finger of a pinch did (a point set down by a finger that only wanted to zoom).
function cancelDrag() {
  if (!drag) return;
  if (pending) {
    state.place = pending;
    pending = null;
    measure();
  }
  if (drag.was !== undefined) state.choice = M.chosen(state.place, drag.was) ? drag.was : null;
  drag = null;
  renderPanel();
  syncBar();
}

function press(p, reach) {
  const { place, line, view, tool } = state,
    hit = M.pick(place, line, view, size, p.x, p.y, reach),
    [wx, wz] = world(p),
    was = state.choice,
    grab = (kind, index) => {
      const thing = M.chosen(state.place, { kind, index });
      drag = { kind: 'move', what: kind, index, from: p, moved: false, was, dx: thing.x - wx, dz: thing.z - wz };
      choose({ kind, index });
    },
    full = (made, what) => (made.index < 0 ? (note(`No more ${what} fit in a place.`, true), true) : false);
  // the start and zone tools work on the road, also where a point or a thing lies on it
  if (hit && (hit.kind === 'point' || hit.kind === 'object' || hit.kind === 'clip') && tool !== 'start' && tool !== 'zone') {
    // the point tool on the first point, coming from the last one, closes the loop
    if (tool === 'point' && hit.kind === 'point' && hit.index === 0 && !place.closed && place.points.length >= 3 && was?.kind === 'point' && was.index === place.points.length - 1) {
      state.choice = hit;
      edit(M.setClosed(place, true));
      return note('The loop is closed.');
    }
    return grab(hit.kind, hit.index);
  }
  if (tool === 'select') {
    if (hit && (hit.kind === 'zone' || hit.kind === 'start')) choose({ kind: hit.kind, index: hit.index });
    drag = { kind: 'pan', from: p, last: p, moved: false, hit: hit && hit.kind !== 'line' };
    return;
  }
  const on = line && locate(line, wx, wz),
    onRoad = on && on.distance <= at(line, on.s).width / 2 + reach / view.k;
  if (tool === 'point') {
    const made = onRoad ? M.insertOnLine(place, line, on.s) : M.addPoint(place, wx, wz, was?.kind === 'point' ? was.index : undefined);
    if (full(made, 'points')) return;
    begin();
    state.place = made.place;
    measure();
    grab('point', made.index);
  } else if (tool === 'start') {
    if (!line) return note('Draw the road first.');
    edit(M.setStart(place, { s: on.s }), false);
    drag = { kind: 'start', from: p, moved: true, was };
    choose({ kind: 'start', index: 0 });
  } else if (tool === 'zone') {
    if (!line) return note('Draw the road first.');
    if (on.distance > at(line, on.s).width / 2 + 30) return note('Click beside the road: a zone runs along its edge.');
    const made = M.addZone(place, line, on.s, on.side);
    if (full(made, 'zones')) return;
    state.choice = { kind: 'zone', index: made.index };
    state.tab = 'chosen';
    edit(made.place);
  } else {
    const made = tool === 'clip' ? M.addClip(place, wx, wz) : M.addObject(place, tool, wx, wz, on && on.distance < 40 ? atan2(at(line, on.s).fx, at(line, on.s).fz) : 0);
    if (full(made, tool === 'clip' ? 'clips' : 'things')) return;
    begin();
    state.place = made.place;
    measure();
    grab(tool === 'clip' ? 'clip' : 'object', made.index);
  }
}

map.addEventListener('pointerdown', (e) => {
  if (e.button > 1) return;
  capture(map, e);
  const p = spot(e);
  fingers.set(e.pointerId, p);
  if (fingers.size === 2) {
    cancelDrag();
    const [a, b] = [...fingers.values()];
    drag = { kind: 'pinch', d: max(1, apart(a, b)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    paint();
  } else if (fingers.size === 1) {
    if (e.button === 1) drag = { kind: 'pan', from: p, last: p, moved: false, hit: true };
    else press(p, e.pointerType === 'touch' ? 22 : 10);
  }
});

map.addEventListener('pointermove', (e) => {
  if (!fingers.has(e.pointerId)) return;
  const p = spot(e);
  fingers.set(e.pointerId, p);
  if (!drag) return;
  if (drag.kind === 'pinch') {
    if (fingers.size < 2) return;
    const [a, b] = [...fingers.values()],
      d = max(1, apart(a, b)),
      mx = (a.x + b.x) / 2,
      my = (a.y + b.y) / 2;
    moveView(M.zoomAt(M.panBy(state.view, mx - drag.mx, my - drag.my), size, mx, my, d / drag.d));
    Object.assign(drag, { d, mx, my });
    return paint();
  }
  if (!drag.moved && Math.hypot(p.x - drag.from.x, p.y - drag.from.y) < 4) return; // a tap is not a drag
  drag.moved = true;
  const [wx, wz] = world(p);
  if (drag.kind === 'pan') {
    moveView(M.panBy(state.view, p.x - drag.last.x, p.y - drag.last.y));
    drag.last = p;
    paint();
  } else if (drag.kind === 'move') {
    const to = { x: wx + drag.dx, z: wz + drag.dz };
    edit(drag.what === 'point' ? M.setPoint(state.place, drag.index, to) : M.setItem(state.place, LISTS[drag.what], drag.index, to), false);
  } else if (drag.kind === 'start' && state.line) edit(M.setStart(state.place, { s: locate(state.line, wx, wz).s }), false);
});

function release(e) {
  if (!fingers.delete(e.pointerId)) return;
  if (drag?.kind === 'pinch') {
    if (fingers.size < 2) drag = null;
    return;
  }
  if (!drag || fingers.size) return;
  const done = drag;
  drag = null;
  if (done.kind === 'pan' && !done.moved && !done.hit) state.choice = null; // a tap on nothing
  commit();
  paint();
}
map.addEventListener('pointerup', release);
map.addEventListener('pointercancel', release);
map.addEventListener('wheel', (e) => {
  e.preventDefault();
  const p = spot(e);
  moveView(M.zoomAt(state.view, size, p.x, p.y, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015))));
  paint();
}, { passive: false });

// The height strip: a click near a point chooses it, a drag up or down changes its height.
let lift = null;
profile.addEventListener('pointerdown', (e) => {
  const { line, place } = state;
  if (!line) return;
  const p = spot(e, profile),
    scale = profileScale(line, psize);
  let best = -1,
    near = e.pointerType === 'touch' ? 26 : 14;
  place.points.forEach((_, i) => {
    const d = abs(scale.x(line.knots[i] ?? line.length) - p.x);
    if (d < near) {
      near = d;
      best = i;
    }
  });
  if (best < 0) return;
  capture(profile, e);
  lift = { index: best, scale, from: p.y, moved: false };
  choose({ kind: 'point', index: best });
});
profile.addEventListener('pointermove', (e) => {
  if (!lift) return;
  const p = spot(e, profile);
  if (!lift.moved && abs(p.y - lift.from) < 4) return;
  lift.moved = true;
  state.frozen = lift.scale;
  edit(M.setPoint(state.place, lift.index, { y: lift.scale.height(p.y) }), false);
});
const drop = () => {
  if (!lift) return;
  lift = null;
  state.frozen = null;
  commit();
  paint();
};
profile.addEventListener('pointerup', drop);
profile.addEventListener('pointercancel', drop);

// ---- Buttons and keys ----

$('tools').addEventListener('click', (e) => {
  const tool = e.target.closest('button')?.dataset.tool;
  if (!tool) return;
  state.tool = tool;
  syncBar();
});
$('tabs').addEventListener('click', (e) => {
  const tab = e.target.closest('button')?.dataset.tab;
  if (!tab) return;
  state.tab = tab;
  renderPanel();
  syncBar();
});
$('undo').onclick = undo;
$('redo').onclick = redo;
$('fit').onclick = () => {
  fitView();
  paint();
};
$('new').onclick = () => {
  state.choice = null;
  state.tool = 'point';
  show(blank(state.place.kind));
  note('A new place. Click on the map to set the first point of the road.');
};
$('save').onclick = save;
$('open').onclick = () => $('picker').click();
$('picker').onchange = async () => {
  const file = $('picker').files[0];
  $('picker').value = '';
  if (!file) return;
  if (file.size > 2_000_000) return note(file.name + ' is too big to be a place.', true);
  read(await file.text(), file.name);
};
$('examples').onchange = () => {
  const name = $('examples').value;
  $('examples').value = '';
  if (EXAMPLES.includes(name)) example(name);
};
$('name').oninput = () => edit({ ...state.place, name: $('name').value }, false, false);
$('name').onchange = () => {
  if (!$('name').value.trim()) $('name').value = 'Unnamed place';
  edit({ ...state.place, name: $('name').value.trim() }, true, false);
};

addEventListener('keydown', (e) => {
  if (e.target.closest?.('input[type=text], select, textarea')) return;
  const key = e.key.toLowerCase(),
    cmd = e.ctrlKey || e.metaKey;
  if (cmd && key === 'z') (e.shiftKey ? redo : undo)();
  else if (cmd && key === 'y') redo();
  else if (cmd && key === 's') save();
  else if (key === 'delete' || (key === 'backspace' && e.target.tagName !== 'INPUT')) removeChosen();
  else if (key === 'escape') {
    state.tool = 'select';
    choose(null);
  } else if (key.startsWith('arrow') && e.target.tagName !== 'INPUT' && state.choice && state.choice.kind !== 'zone' && state.choice.kind !== 'start') {
    const thing = M.chosen(state.place, state.choice),
      d = e.shiftKey ? 0.1 : 1,
      to = { x: thing.x + (key === 'arrowright' ? d : key === 'arrowleft' ? -d : 0), z: thing.z + (key === 'arrowdown' ? d : key === 'arrowup' ? -d : 0) };
    edit(state.choice.kind === 'point' ? M.setPoint(state.place, state.choice.index, to) : M.setItem(state.place, LISTS[state.choice.kind], state.choice.index, to));
  } else return;
  e.preventDefault();
});

// ---- Start ----

/** What the page holds right now (for the self-check, selftest.js). */
export const peek = () => ({ ...state, canUndo: steps.canUndo, canRedo: steps.canRedo, size });

async function start() {
  const query = asked;
  document.documentElement.lang = english ? 'en' : 'de';
  if (!english) sayPage(document);
  $('back').href = GAME + handOn(location.search);
  $('test').onclick = test;
  resize();
  new ResizeObserver(resize).observe($('stage'));
  measure();
  if (EXAMPLES.includes(query.get('place'))) await example(query.get('place'), true);
  else {
    let draft = null;
    try {
      draft = JSON.parse(localStorage.getItem(DRAFT));
    } catch {
      // no draft that can be read
    }
    if (draft && validate(draft).every((l) => l.startsWith('points: at least'))) show(strip(draft), { remember: false });
    else show(state.place, { remember: false });
    if (state.place.points.length) state.tool = 'select';
  }
  steps.clear();
  if (['select', 'point', 'start', 'zone', 'clip', ...OBJECTS].includes(query.get('tool'))) state.tool = query.get('tool');
  if (['chosen', 'place', 'checks'].includes(query.get('tab'))) state.tab = query.get('tab');
  const n = Number(query.get('select'));
  if (n >= 1 && n <= state.place.points.length) {
    const p = state.place.points[n - 1];
    state.choice = { kind: 'point', index: n - 1 };
    if (!query.get('tab')) state.tab = 'chosen';
    if (Number(query.get('zoom')) > 0) moveView({ x: p.x, z: p.z, k: clamp(Number(query.get('zoom')), ...M.ZOOM) });
  }
  renderPanel();
  syncBar();
  paint();
  if (query.has('selftest')) (await import('./selftest.js')).run();
}
start();
