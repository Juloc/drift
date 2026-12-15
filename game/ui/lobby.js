// Public or private, everywhere a player drives (docs/PLAN-SAKURA.md, "Public or private"): one choice for the pass, the meeting place and the
// practice ground. Public: everybody at this place sees each other. Private: only the people with my link or code, at whichever place they are.
//
// This module owns where the pass's link (net.js, PassLink) is connected to: it follows the running mode (modes.js) and the choice and puts the
// link's socket into the world of that place and visibility (`?place=`, `?room=`; the server makes the world from them and checks the room).
// The upper half is pure logic and runs in node (lobby.test.mjs); the panel at the end is the only part that touches the page.
//
//   attach({ de, link, query })   race.js, once: the link of remote.js; starts the choice kept on the device or the room of the address (#room=<code>)
//   button()                      menu.js: the entry of the main menu (the pause panel gets its own by itself)
//   there(place)                  practice.js: true once the server has said that this page's socket is at that place
import { identify } from '../net/net.js';
import { current, watch } from '../sim/modes.js';

// every text of the panel: [German, English]
export const TEXT = {
  title: ['Wer sieht dich?', 'Who sees you?'],
  public: ['Öffentlich', 'Public'],
  private: ['Privat', 'Private'],
  publicText: ['Alle, die hier fahren, sehen sich.', 'Everybody driving here sees each other.'],
  privateText: ['Nur wer deinen Link oder Code hat.', 'Only people with your link or code.'],
  code: ['Code', 'Code'],
  copy: ['Link kopieren', 'Copy link'],
  copied: ['Link kopiert', 'Link copied'],
  linkHere: ['Link zum Weitergeben', 'Link to pass on'],
  friend: ['Code eines Freundes', "A friend's code"],
  join: ['Beitreten', 'Join'],
  done: ['Fertig', 'Done'],
  here: ['Hier', 'Here'],
  room: ['Im Raum', 'In the room'],
  alone: ['Noch niemand sonst', 'Nobody else yet'],
  connecting: ['Verbinde …', 'Connecting …'],
  offline: ['Ohne Verbindung fährst du allein.', 'Without a connection you drive alone.'],
  needCode: ['Gib den Code eines Freundes ein oder mach einen eigenen Raum auf.', "Enter a friend's code or open a room of your own."],
  make: ['Eigenen Raum aufmachen', 'Open a room of my own'],
  pass: ['Pass', 'Pass'],
  meet: ['Treffpunkt', 'Meeting place'],
  practice: ['Übungsplatz', 'Practice ground'],
  errCode: ['Ein Code hat sechs Zeichen.', 'A code has six characters.'],
  errUnknown: ['Diesen Raum gibt es nicht (mehr).', 'This room does not exist (any more).'],
  errFull: ['Dieser Raum ist voll.', 'This room is full.'],
  errLimit: ['Gerade sind keine weiteren Räume frei.', 'No more rooms are free right now.'],
  errWait: ['Zu viele Versuche. Warte kurz.', 'Too many tries. Wait a moment.'],
  errEnded: ['Der Raum wurde beendet. Du fährst wieder öffentlich.', 'The room has ended. You drive in public again.'],
  errNet: ['Das hat nicht geklappt. Versuch es noch einmal.', 'That did not work. Try again.']
};
const ERRORS = { code: 'errCode', room_unknown: 'errUnknown', room_full: 'errFull', room_limit: 'errLimit', too_many: 'errWait', ended: 'errEnded' };
/** The text of a failure: the server's code (or one of this module's), anything else is "try again". */
export const errorText = (code, lang = 'de') => TEXT[ERRORS[code] ?? 'errNet'][lang === 'en' ? 1 : 0];

export const PLACES = ['pass', 'meet', 'practice'];
/** The place a mode drives at: the meeting place (`free`), the practice ground, and the pass for everything else (the race, the garage, the main menu). */
export const placeOf = (mode) => (mode === 'free' ? 'meet' : mode === 'practice' ? 'practice' : 'pass');

const CODE = /^[2-9A-HJ-NP-Z]{6}$/;
/** A room's code as somebody typed or pasted it (small letters, blanks and dashes are fine); null when it is none (PassRoomStore.Alphabet: no 0, 1, I, O). */
export function codeOf(text) {
  if (typeof text !== 'string' || text.length > 40) return null;
  const code = text.replace(/[\s-]/g, '').toUpperCase();
  return CODE.test(code) ? code : null;
}
/** The code of a room in the page's address: `#room=<code>` (what "copy link" makes: a fragment reaches no server log) or `?room=<code>`. */
export function codeFromAddress({ hash = '', search = '' } = {}) {
  for (const part of [hash.replace(/^#/, ''), search.replace(/^\?/, '')]) {
    let v = null;
    try { v = new URLSearchParams(part).get('room'); } catch { /* no address */ }
    const code = codeOf(v);
    if (code) return code;
  }
  return null;
}
/** The link somebody else opens to come into the room: this page with nothing but the language, the code in the fragment. */
export function inviteLink(href, code, lang = 'de') {
  const url = new URL(href);
  return url.origin + url.pathname + (lang === 'en' ? '?lang=en' : '') + '#room=' + code;
}

const UUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
/**
 * The socket address of a place and a room: the address `identify` gave (who plays, the language, a guest link's world) with `place` for the meeting
 * place or the practice ground and `room` for a private lobby's id. A room comes before a link's world. Anything that is no place or no id is left out.
 */
export function socketFor(socket, { room = null, place = 'pass' } = {}) {
  const url = new URL(socket);
  url.searchParams.delete('room'); url.searchParams.delete('place');
  if (typeof room === 'string' && UUID.test(room)) { url.searchParams.delete('world'); url.searchParams.set('room', room.toLowerCase()); }
  if (place === 'meet' || place === 'practice') url.searchParams.set('place', place);
  return url.toString();
}

/** Where the rooms of this kind of player are listed and ended: with an account only. Making one (`makePath`) and the door by code are there for everybody. */
export const roomsPath = (kind) => (kind === 'person' ? '/api/sakura/rooms' : kind === 'games' ? '/api/games/sakura/rooms' : null);
export const makePath = (kind) => roomsPath(kind) ?? '/api/open/sakura/rooms';
export const joinPath = (kind) => makePath(kind) + '/join';

const name = (v) => (typeof v === 'string' ? v.slice(0, 40) : '');
/**
 * The server's `room` message as the panel shows it: the kind, the place, how many are in this world and fit, their names, and for a private lobby
 * everybody of it (`all`) with the ones at another place (`away`). Null for anything else; names are text and are only ever shown as text.
 */
export function roomView(m) {
  const count = (v) => Number.isInteger(v) && v >= 0 && v <= 255;
  if (!m || typeof m !== 'object' || m.t !== 'room' || !['lobby', 'private', 'link'].includes(m.kind) || !count(m.n) || !count(m.max)) return null;
  const names = Array.isArray(m.names) ? m.names.slice(0, 16).map(name).filter(Boolean) : [];
  const away = Array.isArray(m.away)
    ? m.away.slice(0, 16).filter((a) => a && typeof a === 'object' && name(a.name)).map((a) => ({ name: name(a.name), place: PLACES.includes(a.place) ? a.place : 'pass' }))
    : [];
  return { kind: m.kind, place: PLACES.includes(m.place) ? m.place : null, n: m.n, max: m.max, names, all: count(m.all) ? m.all : m.n, away };
}

/** What the device keeps: the choice and the code of the room. Anything else in the storage is "public". */
export function recall(text) {
  try {
    const v = JSON.parse(text ?? 'null'), code = codeOf(v?.code);
    return v?.mode === 'private' && code ? { mode: 'private', code } : { mode: 'public', code };
  } catch { return { mode: 'public', code: null }; }
}

/** The words on the button: "Öffentlich · 3", "Privat · K7QM2P · 2"; no number while nothing is known. */
export function label(state, lang = 'de') {
  return labelParts(state, lang).filter(Boolean).join(' · ');
}
/** The same in its parts: the choice, the code (null when public) and the number (null while nothing is known), so a narrow button can leave the code out. */
export function labelParts(state, lang = 'de') {
  const i = lang === 'en' ? 1 : 0, n = state.room ? (state.mode === 'private' ? state.room.all : state.room.n) : 0;
  return [TEXT[state.mode === 'private' ? 'private' : 'public'][i], (state.mode === 'private' && state.code) || null, n > 0 ? String(n) : null];
}

const KEY = 'sakura.lobby';

/**
 * The choice and the link's world. `env`: `link` (PassLink), `who()` (resolves to what `identify` answers, or null: no server), `fetch`, `storage`,
 * `mode()` (the running mode, modes.js) and `changed()` (something to show changed). Every method is safe without a server: the choice is kept and
 * nothing is sent.
 */
export class Lobby {
  constructor(env) {
    this.env = env;
    this.link = env.link;
    this.who = null;        // who plays, with the socket address of the public pass
    this.ready = false;     // `who` has been asked
    this.state = { mode: 'public', code: null, roomId: null, room: null, busy: false, error: null, place: placeOf(env.mode?.()) };
    this.wanted = null;     // the socket address the link should have
    this.checking = false;
    const next = this.link.onMessage;
    this.link.onMessage = (m) => { next?.(m); this.heard(m); };
  }
  changed() { this.env.changed?.(this.state); }
  keep() { try { this.env.storage?.setItem(KEY, JSON.stringify({ mode: this.state.mode, code: this.state.code })); } catch { /* not kept */ } }

  /** Once, when the page opens: who plays, then the room of the address (`code`), or the choice the device kept. */
  async start(code = null) {
    let kept = { mode: 'public', code: null };
    try { kept = recall(this.env.storage?.getItem(KEY)); } catch { /* no storage */ }
    this.state.code = kept.code;
    try { this.who = (await this.env.who()) ?? null; } catch { this.who = null; }
    this.ready = true;
    const wish = code ?? (kept.mode === 'private' ? kept.code : null);
    if (!wish || !(await this.enter(wish))) {
      if (!code) this.state.error = null;   // a kept room that is gone needs no word; an invitation that leads nowhere says so
      this.state.mode = 'public';
      this.apply();
    }
    this.changed();
  }

  async ask(method, path, body) {
    try {
      const r = await this.env.fetch(path, {
        method, headers: { Accept: 'application/json', 'X-Base': '1', ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }),
      });
      let json = null;
      try { json = await r.json(); } catch { /* no body */ }
      return r.ok ? { ok: true, json } : { ok: false, code: typeof json?.error === 'string' ? json.error : 'net' };
    } catch { return { ok: false, code: 'net' }; }
  }

  /** Into the room of a code (a friend's, the address's, the kept one). False with `state.error` when there is no such room, it is full, or there is no server. */
  async enter(text) {
    const code = codeOf(text);
    if (!code) return this.fail('code');
    if (!this.who) return this.fail('net');
    this.state.busy = true; this.changed();
    const r = await this.ask('POST', joinPath(this.who.kind), { code });
    this.state.busy = false;
    if (!r.ok || typeof r.json?.id !== 'string' || !UUID.test(r.json.id)) return this.fail(r.ok ? 'net' : r.code);
    return this.inRoom(code, r.json.id);
  }

  inRoom(code, id) {
    Object.assign(this.state, { mode: 'private', code, roomId: id, error: null });
    this.keep(); this.apply(); this.changed();
    return true;
  }

  fail(code) {
    this.state.error = code;
    this.changed();
    return false;
  }

  /** Does this player keep rooms (an account)? Somebody without one opens a room with `makeOwn`, and it lives while somebody is in it. */
  get canMake() { return !!roomsPath(this.who?.kind); }

  /**
   * Private: back into the room the device kept while it lives, else (with an account) the first room I have, else a new one. Without an account
   * the choice is private with no room yet: the panel asks for a friend's code or offers a room of one's own, and the link stays where it is.
   */
  async goPrivate() {
    if (this.state.roomId) return true;
    this.state.error = null;
    if (this.state.code && (await this.enter(this.state.code))) return true;
    this.state.error = null;
    const path = roomsPath(this.who?.kind);
    if (!path) { this.state.mode = 'private'; this.state.code = null; this.changed(); return false; }
    this.state.busy = true; this.changed();
    const mine = await this.ask('GET', path);
    let room = mine.ok && Array.isArray(mine.json?.rooms) ? mine.json.rooms.find((r) => codeOf(r?.code) && typeof r.id === 'string' && UUID.test(r.id)) : null;
    if (!room) {
      const made = await this.ask('POST', path, {});
      if (!made.ok || !codeOf(made.json?.code) || !UUID.test(String(made.json?.id))) { this.state.busy = false; return this.fail(made.ok ? 'net' : made.code); }
      room = made.json;
    }
    this.state.busy = false;
    return this.inRoom(codeOf(room.code), room.id);
  }

  /** A new room for somebody without an account (the server counts them per address and removes the room once it is empty). */
  async makeOwn() {
    if (this.state.roomId) return true;
    if (!this.who) return this.fail('net');
    if (this.state.busy) return false;
    this.state.busy = true; this.state.error = null; this.changed();
    const made = await this.ask('POST', makePath(this.who.kind), {});
    this.state.busy = false;
    if (!made.ok || !codeOf(made.json?.code) || !UUID.test(String(made.json?.id))) return this.fail(made.ok ? 'net' : made.code);
    return this.inRoom(codeOf(made.json.code), made.json.id);
  }

  /** Public again. The code stays on the device, so "private" leads back into the same room while it lives. */
  goPublic(error = null) {
    Object.assign(this.state, { mode: 'public', roomId: null, error });
    this.keep(); this.apply(); this.changed();
  }

  /**
   * Somebody else plays now: a sign-in, a sign-out or a guest's new name in the account panel (account.js). `who` is what `identify` answers for the new
   * player (null: no server). A private room was the other player's, so the link goes to the public world of this place under the new identity.
   */
  playAs(who) {
    this.who = who?.socket ? who : null;
    if (!this.who) { this.link.close(); this.link.join(null, this.link.model); }
    this.goPublic();
  }

  /** The mode changed (modes.js): the link moves to the world of the new place. */
  moved() {
    const place = placeOf(this.env.mode?.());
    if (place === this.state.place) return;
    this.state.place = place;
    this.apply(); this.changed();
  }

  /** Puts the link where the choice and the place say. It is asked again and again (`tick`), so whoever else joins the link is corrected. */
  apply() {
    if (!this.who?.socket) { this.wanted = null; return; }
    const { roomId: room, place } = this.state;
    this.wanted = socketFor(this.who.socket, { room, place });
    if (this.link.who?.socket === this.wanted) return;
    this.state.room = null;
    const who = { ...this.who, socket: this.wanted };
    if (room) who.room = room; else delete who.room;
    this.link.join(who, this.link.model);
  }

  heard(m) {
    if (m?.t !== 'room') return;
    const room = roomView(m);
    if (!room) return;
    this.state.room = room; this.changed();
  }

  /** Has the server said that this page's socket is at that place, in the world the choice asks for? (An older server names no place: never.) */
  there(place) { return !!this.wanted && this.link.who?.socket === this.wanted && !!this.link.room && this.state.room?.place === place; }

  /**
   * Every half second: the link is where it should be; a room message of a socket that closed is forgotten; a room the server ended (`ended`), or
   * that refuses the socket twice in a row (gone or full; the door by code says which), sends the player back to the public world with a word.
   */
  tick() {
    if (!this.ready) return;
    if (this.state.room && !this.link.room) { this.state.room = null; this.changed(); }
    if (this.state.roomId && this.link.who?.socket === this.wanted) {
      if (this.link.ended) return this.goPublic('ended');
      if (this.link.refused >= 2 && !this.checking) {
        this.checking = true;
        this.ask('POST', joinPath(this.who.kind), { code: this.state.code }).then((r) => {
          this.checking = false;
          if (!r.ok && this.state.roomId) this.goPublic(r.code === 'room_full' ? 'room_full' : r.code === 'room_unknown' ? 'ended' : 'net');
        });
      }
    }
    this.apply();
  }
}

// ---- the page: one lobby, its button in the main menu and in the pause panel, and its panel

let shared = null, paint = () => {}, open = () => {};
export const there = (place) => !!shared?.there(place);
/** The account panel's word that somebody else plays now (`Lobby.playAs`); false while the page has no lobby, so the caller moves the link itself. */
export const playAs = (who) => (shared ? (shared.playAs(who), true) : false);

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
const buttons = [];
/** A button that shows the choice and opens the panel: one for the main menu (menu.js), one for the pause panel. */
export function button(props = {}) {
  const b = el('button', { type: 'button', ...props, class: 'lb-open ' + (props.class ?? '') });
  b.onclick = () => open(b);
  buttons.push(b);
  paint();
  return b;
}

export function attach({ de, link, query }) {
  if (shared || typeof document === 'undefined') return shared;
  const lang = de ? 'de' : 'en', t = (key) => TEXT[key][de ? 0 : 1];
  let storage = null;
  try { storage = localStorage; } catch { /* no storage */ }
  const ask = (from) => identify({
    fetch: (...a) => fetch(...a), from, world: query.get('world'), lang, host: location.host, secure: location.protocol === 'https:', storage,
  });
  const code = codeFromAddress(location);
  shared = new Lobby({
    link, storage, fetch: (...a) => fetch(...a), mode: current, changed: () => paint(),
    async who() {
      if (!location.protocol.startsWith('http')) return null;
      const who = await ask(query.get('from'));
      // an invitation is opened without `from`: somebody signed in with a games account still comes in as that account
      return who?.kind === 'open' && !query.get('from') ? ((await ask('games.html')) ?? who) : who;
    },
  });
  const lobby = shared, state = lobby.state;

  // ---- the panel
  const pick = { public: el('button', { type: 'button' }, t('public')), private: el('button', { type: 'button' }, t('private')) },
    hint = el('p', { class: 'lb-hint' }),
    codeText = el('strong', { class: 'lb-code' }),
    copy = el('button', { type: 'button', class: 'lb-btn' }, t('copy')),
    linkText = el('input', { class: 'lb-link', type: 'text', readOnly: true, hidden: true, 'aria-label': t('linkHere') }),
    mine = el('div', { class: 'lb-mine' }, el('span', { class: 'lb-label' }, t('code')), codeText, copy, linkText),
    field = el('input', { class: 'lb-field', type: 'text', maxLength: 12, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'K7QM2P', 'aria-label': t('friend') }),
    join = el('button', { type: 'submit', class: 'lb-btn' }, t('join')),
    friend = el('form', { class: 'lb-friend' }, el('span', { class: 'lb-label' }, t('friend')), field, join),
    make = el('button', { type: 'button', class: 'lb-btn' }, t('make')),
    error = el('p', { class: 'lb-error', role: 'alert' }),
    count = el('span', { class: 'lb-label' }),
    people = el('ul', { class: 'lb-people' }),
    done = el('button', { type: 'button', class: 'lb-done' }, t('done')),
    panel = el('section', { class: 'lb-panel glass', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('title') },
      el('h2', {}, t('title')),
      el('div', { class: 'lb-switch', role: 'group', 'aria-label': t('title') }, pick.public, pick.private),
      hint, mine, make, friend, error, el('div', { class: 'lb-who' }, count, people), done),
    layer = el('div', { id: 'lobbyPanel', class: 'lb-layer', hidden: true }, panel);
  (document.getElementById('game') ?? document.body).append(layer);

  let from = null, copied = 0;
  paint = () => {
    const [mode, inRoom, n] = labelParts(state, lang);
    for (const b of buttons) {
      b.replaceChildren(el('span', {}, mode), ...(inRoom ? [el('span', { class: 'lb-c' }, ' · ' + inRoom)] : []), ...(n ? [el('span', {}, ' · ' + n)] : []));
      b.setAttribute('aria-label', label(state, lang));
      b.classList.toggle('private', state.mode === 'private');
    }
    if (layer.hidden) return;
    const priv = state.mode === 'private', online = !!lobby.who;
    pick.public.setAttribute('aria-pressed', String(!priv));
    pick.private.setAttribute('aria-pressed', String(priv));
    hint.textContent = !lobby.ready ? t('connecting') : !online ? t('offline') : priv ? (state.roomId ? t('privateText') : state.busy ? t('connecting') : t('needCode')) : t('publicText');
    mine.hidden = !(priv && state.roomId);
    codeText.textContent = state.code ?? '';
    copy.textContent = performance.now() - copied < 2500 ? t('copied') : t('copy');
    friend.hidden = !priv || !online;
    make.hidden = !priv || !online || lobby.canMake || !!state.roomId;
    make.disabled = state.busy;
    error.textContent = state.error ? errorText(state.error, lang) : '';
    error.hidden = !state.error;
    const room = state.room, kind = priv && state.roomId ? t('room') : t('here');
    count.textContent = room ? `${kind} · ${priv ? room.all : room.n} / ${room.max}` : online && lobby.ready ? t('connecting') : '';
    const rows = room ? [...room.names.map((n) => [n, '']), ...room.away.map((a) => [a.name, t(a.place)])] : [];
    people.replaceChildren(...rows.map(([n, where]) => el('li', {}, el('span', {}, n), ...(where ? [el('em', {}, where)] : []))));
    if (room && rows.length <= 1) people.append(el('li', { class: 'lb-none' }, t('alone')));
  };
  open = (opener) => {
    from = opener ?? null;
    layer.hidden = false;
    state.error = null;
    linkText.hidden = true;
    paint();
    (state.mode === 'private' ? pick.private : pick.public).focus({ preventScroll: true });
  };
  const close = () => {
    layer.hidden = true;
    from?.focus?.({ preventScroll: true });
  };
  pick.public.onclick = () => lobby.goPublic();
  pick.private.onclick = () => lobby.goPrivate().then((ok) => { if (!ok && !state.roomId && !layer.hidden) field.focus({ preventScroll: true }); });
  make.onclick = () => lobby.makeOwn().then((ok) => { if (ok && !layer.hidden) copy.focus({ preventScroll: true }); });
  friend.onsubmit = (e) => {
    e.preventDefault();
    lobby.enter(field.value).then((ok) => { if (ok) field.value = ''; });
  };
  copy.onclick = async () => {
    const url = inviteLink(location.href, state.code, lang);
    try {
      await navigator.clipboard.writeText(url);
      copied = performance.now();
      setTimeout(paint, 2600);
    } catch {
      // no clipboard here (an old browser, no permission): the link is shown, marked and ready to copy by hand
      linkText.hidden = false; linkText.value = url; linkText.focus(); linkText.select();
    }
    paint();
  };
  done.onclick = close;
  layer.addEventListener('pointerdown', (e) => { if (e.target === layer) close(); });
  // While the panel is open no key reaches the menu or the game (this listener is added when the module loads, before theirs): Esc closes, the
  // arrows walk through the panel (a controller presses them too, padui.js), every other key is the field's or the button's own.
  const keys = (e) => {
    if (layer.hidden) return;
    e.stopImmediatePropagation();
    if (e.type !== 'keydown' || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.code === 'Escape') { e.preventDefault(); close(); return; }
    if (e.code !== 'ArrowDown' && e.code !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...panel.querySelectorAll('button, input')].filter((n) => !n.closest('[hidden]') && !n.hidden), at = all.indexOf(document.activeElement);
    all[(at + (e.code === 'ArrowDown' ? 1 : all.length - 1) + all.length) % all.length]?.focus({ preventScroll: true });
  };
  window.addEventListener('keydown', keys, true);
  window.addEventListener('keyup', keys, true);

  // the pause and finish panel gets the same button
  document.getElementById('actions')?.after(button({ id: 'toLobby' }));

  watch(() => lobby.moved());
  setInterval(() => lobby.tick(), 500);
  lobby.start(code).then(() => { if (code && state.error) open(null); });   // an invitation that leads nowhere says so
  paint();
  return lobby;
}
