// The modes of the Sakura pass: one small registry between the main menu (menu.js) and the modules that own a mode (the race, the garage, free drive, the
// practice ground). A module adds its mode with register() and never edits the menu; the menu shows list() and calls start(). Pure logic, no page, so it is
// tested in node (modes.test.mjs).
//
//   register('practice', {
//     title: { de: 'Übungsplatz', en: 'Practice ground' },   // or one plain string
//     text: { de: 'Driften üben', en: 'Practise drifting' }, // one line under the title
//     start() { ... },                                       // the menu has closed already; set the mode up
//     stop() { ... },                                        // optional: the player goes back to the main menu; tidy up
//     available: () => true,                                 // optional: false (or a function giving false) shows the card switched off
//     order: 20                                              // optional: place in the list (free 10, practice 20, race 30, garage 40; others follow)
//   });
//   leave();                                                 // from inside a mode: back to the main menu
//
// A mode registered with `placeholder: true` only holds the place: it is shown as "coming with this build", cannot be started, and is replaced by the
// first real register() of the same id, in whichever order the modules load.

const PLACES = { free: 10, practice: 20, race: 30, garage: 40 };

export function registry() {
  const modes = new Map(),
    watchers = new Set();
  let running = null,
    serial = 0;
  const tell = () => {
    for (const fn of [...watchers]) fn();
  };
  const open = (m) => !m.placeholder && !!(typeof m.available === 'function' ? m.available() : m.available);

  function register(id, def = {}) {
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id)) throw new TypeError('a mode id is lowercase letters, digits and dashes');
    const placeholder = !!def.placeholder,
      old = modes.get(id);
    if (!placeholder && typeof def.start !== 'function') throw new TypeError(`the mode ${id} needs a start function`);
    if (placeholder && old) return false; // a placeholder never takes the place of anything
    modes.set(id, {
      id,
      title: def.title ?? id,
      text: def.text ?? '',
      start: def.start,
      stop: def.stop,
      available: def.available ?? true,
      placeholder,
      order: def.order ?? old?.order ?? PLACES[id] ?? 100 + serial++
    });
    tell();
    return true;
  }

  // What the menu shows, in order. `available` is worked out now, so call list() again when it may have changed (or tell the menu with changed()).
  function list() {
    return [...modes.values()]
      .sort((a, b) => a.order - b.order)
      .map((m) => ({ id: m.id, title: m.title, text: m.text, available: open(m), placeholder: m.placeholder }));
  }

  // Starts a mode: false when there is no such mode or it is switched off. A mode that was running is stopped first.
  function start(id, ...args) {
    const m = modes.get(id);
    if (!m || !open(m)) return false;
    if (running && running !== id) modes.get(running)?.stop?.();
    running = id;
    tell();
    try {
      m.start(...args);
    } catch (err) {
      running = null;
      tell();
      throw err;
    }
    return true;
  }

  // Back to the main menu: false when no mode was running.
  function leave() {
    if (!running) return false;
    const m = modes.get(running);
    running = null;
    try {
      m?.stop?.();
    } finally {
      tell();
    }
    return true;
  }

  const current = () => running;
  // fn() runs after every register, start, leave and changed(); the answer takes the watcher away again.
  function watch(fn) {
    watchers.add(fn);
    return () => watchers.delete(fn);
  }
  return { register, list, start, leave, current, watch, changed: tell };
}

// A title or text in the page's language: a plain string, or { de, en }.
export function say(value, lang = 'de') {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  return String(value[lang] ?? value.en ?? value.de ?? '');
}

// The page's one registry.
const shared = registry();
export const register = shared.register;
export const list = shared.list;
export const start = shared.start;
export const leave = shared.leave;
export const current = shared.current;
export const watch = shared.watch;
export const changed = shared.changed;
