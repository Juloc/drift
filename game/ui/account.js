// The account inside the game (docs/PLAN-SAKURA.md, "Account in the game"): a panel of the main menu that says who plays and lets the player sign in,
// make a game account, sign out and, as a guest, choose the name the others see. menu.js shows and hides it like its own panels; nobody has to leave
// the game for the app's pages.
//
// What protects is the server's, and this file only asks its existing doors (the same ones the pages /games/ and / use): the game accounts
// (/api/games: name and password, a small puzzle before a new account), the app's own accounts (/api/auth: user name, password and the code of the
// authenticator) and the central sign-in (a redirect the server begins). A password lives only in its field and in the body of the one request to its
// door; nothing of it is kept, logged or put into an address. The puzzle is the page's existing worker (/games/pow.js). Every text shown for a failure
// is one of this file's own, chosen by the server's code: what the server writes is never shown (AUTH-08: a refused sign-in does not say which part
// was wrong).
//
// The upper half has no DOM and runs in node (account.test.mjs); the panel is the lower half.
import { identify } from '../net/net.js';
import { playAs } from './lobby.js';

// every text of the panel: [German, English]
export const TEXT = {
  title: ['Konto', 'Account'],
  guest: ['Gast', 'Guest'],
  asGuest: ['Du fährst als Gast.', 'You drive as a guest.'],
  asGuestText: ['Ohne Konto bleiben Zeiten und Garage nicht erhalten.', 'Without an account your times and garage are not kept.'],
  asLink: ['Du fährst als Gast über einen Link.', 'You drive as a guest of a link.'],
  signedIn: ['Angemeldet als', 'Signed in as'],
  games: ['Spielkonto', 'Game account'],
  person: ['Konto der App', 'App account'],
  viaHub: ['über die Zentrale', 'through the centre'],
  guestName: ['Dein Name als Gast', 'Your name as a guest'],
  guestHint: ['Alle sehen dich als „Name (Gast)“. Leer: der Server wählt einen.', 'Everybody sees you as "Name (Guest)". Empty: the server picks one.'],
  driver: ['Dein Fahrername', 'Your driver name'],
  driverHint: ['3 bis 16 Zeichen. Das sehen die anderen, nie deinen Kontonamen. Leer: „{name}“.', '3 to 16 characters. This is what the others see, never your account name. Empty: "{name}".'],
  save: ['Speichern', 'Save'],
  saved: ['Gespeichert.', 'Saved.'],
  signIn: ['Anmelden', 'Sign in'],
  signUp: ['Konto anlegen', 'Create account'],
  signOut: ['Abmelden', 'Sign out'],
  signedOut: ['Abgemeldet.', 'Signed out.'],
  welcome: ['Angemeldet.', 'Signed in.'],
  hub: ['Mit {name} anmelden', 'Sign in with {name}'],
  hubWait: ['Weiter zu {name} …', 'Going to {name} …'],
  family: ['Mit Code anmelden', 'Sign in with a code'],
  familyText: ['Für Konten der App mit Authenticator.', 'For accounts of the app with an authenticator.'],
  name: ['Name', 'Name'],
  user: ['Benutzername', 'User name'],
  password: ['Passwort', 'Password'],
  repeat: ['Passwort wiederholen', 'Repeat password'],
  code: ['Code', 'Code'],
  codeHint: ['Sechs Ziffern aus der Authenticator-App oder ein Wiederherstellungscode.', 'Six digits from the authenticator app, or a recovery code.'],
  nameHint: ['3 bis 16 Zeichen. Nur zum Anmelden: die anderen sehen deinen Fahrernamen.', '3 to 16 characters. Only for signing in: the others see your driver name.'],
  passwordHint: ['Mindestens 8 Zeichen. Wer es vergisst, fragt den Betreiber.', 'At least 8 characters. Whoever forgets it asks the one who runs the game.'],
  forgot: ['Passwort vergessen? Der Betreiber setzt es zurück.', 'Forgot the password? The one who runs the game resets it.'],
  legal: ['Mit dem Konto stimmst du zu:', 'With an account you agree to:'],
  privacy: ['Datenschutz', 'Privacy'],
  imprint: ['Impressum', 'Imprint'],
  working: ['Ein kleines Rätsel läuft …', 'A small puzzle is running …'],
  changePassword: ['Passwort ändern', 'Change password'],
  mustChange: ['Der Betreiber hat dein Passwort zurückgesetzt. Wähle jetzt ein neues.', 'Your password was reset. Choose a new one now.'],
  current: ['Aktuelles Passwort', 'Current password'],
  next: ['Neues Passwort', 'New password'],
  download: ['Meine Daten laden', 'Download my data'],
  manage: ['Konto verwalten', 'Manage account'],
  settings: ['Sicherheit und Verwaltung', 'Security and administration'],
  setup: ['Die App ist noch nicht eingerichtet.', 'The app is not set up yet.'],
  setupGo: ['Einrichten', 'Set up'],
  alone: ['Kein Server: Die Vorschau läuft allein, ohne Konten.', 'No server: the preview runs alone, without accounts.'],
  back: ['Zurück', 'Back'],
  seconds: ['{n} Sekunden', '{n} seconds'],
  minutes: ['{n} Minuten', '{n} minutes']
};

// The texts for what a door refuses, by the server's code (a field's code first). A code without a text here is shown as `failed`.
export const PROBLEMS = {
  failed: ['Das hat nicht geklappt. Versuch es noch einmal.', 'That did not work. Try again.'],
  network: ['Der Server ist nicht erreichbar. Prüfe die Verbindung.', 'The server cannot be reached. Check the connection.'],
  login: ['Name oder Passwort stimmt nicht.', 'Name or password is wrong.'],
  'auth.failed': ['Anmeldung fehlgeschlagen. Benutzername, Passwort und Code prüfen.', 'Sign-in failed. Check user name, password and code.'],
  too_many: ['Zu viele Versuche. Warte einen Moment.', 'Too many tries. Wait a moment.'],
  too_many_wait: ['Zu viele Versuche. Warte {time}.', 'Too many tries. Wait {time}.'],
  banned: ['Diese Adresse ist gerade gesperrt.', 'This address is blocked for now.'],
  pow: ['Das kleine Rätsel hat nicht geklappt. Versuch es noch einmal.', 'The small puzzle did not work out. Try again.'],
  signup_limit: ['Von hier wurden heute genug Konten angelegt. Versuch es morgen.', 'Enough accounts were made from here today. Try tomorrow.'],
  signup_busy: ['Gerade melden sich viele an. Versuch es in ein paar Minuten.', 'Many people are signing up right now. Try again in a few minutes.'],
  signup_closed: ['Neue Konten sind noch nicht freigeschaltet.', 'New accounts are not open yet.'],
  name_taken: ['Dieser Name ist vergeben.', 'This name is taken.'],
  taken: ['Dieser Name ist vergeben.', 'This name is taken.'],
  too_short: ['Zu kurz.', 'Too short.'],
  too_long: ['Zu lang.', 'Too long.'],
  invalid: ['Dieses Zeichen ist nicht erlaubt.', 'This character is not allowed.'],
  reserved: ['Dieser Name ist reserviert.', 'This name is reserved.'],
  not_allowed: ['Dieser Name ist nicht erlaubt.', 'This name is not allowed.'],
  required: ['Bitte alle Felder ausfüllen.', 'Please fill in every field.'],
  'password.short': ['Das Passwort braucht mindestens 8 Zeichen.', 'The password needs at least 8 characters.'],
  'password.long': ['Das Passwort ist zu lang.', 'The password is too long.'],
  'password.contains_name': ['Das Passwort darf deinen Namen nicht enthalten.', 'The password must not contain your name.'],
  'password.simple': ['Das Passwort ist zu einfach.', 'The password is too simple.'],
  'password.common': ['Dieses Passwort ist zu bekannt.', 'This password is too well known.'],
  password_wrong: ['Das Passwort stimmt nicht.', 'The password is wrong.'],
  mismatch: ['Die Passwörter sind verschieden.', 'The passwords differ.'],
  'hub.off': ['Die Anmeldung über die Zentrale ist ausgeschaltet.', 'Sign-in through the centre is switched off.'],
  'hub.unreachable': ['Die Zentrale ist nicht erreichbar.', 'The centre cannot be reached.'],
  'hub.state': ['Die Anmeldung war abgelaufen oder gehörte zu einem anderen Browser. Bitte noch einmal beginnen.', 'The sign-in had run out or belonged to another browser. Please start again.'],
  'hub.denied': ['Die Zentrale hat die Anmeldung abgelehnt.', 'The centre refused the sign-in.'],
  'hub.no_access': ['Kein Zugang: Die Zentrale hat dir keine Rolle in diesem Spiel gegeben.', 'No access: the centre gave you no role in this game.'],
  'hub.failed': ['Die Anmeldung über die Zentrale ist fehlgeschlagen. Bitte noch einmal versuchen.', 'Signing in through the centre failed. Please try again.']
};

const text = (v, max = 64) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : '');
const own = (table, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);

/**
 * A guest's name as the server will read it (OpenPlay.GuestName): no control characters, trimmed, at most 20 characters; '' when fewer than 2 are
 * left (the server then picks a colour and an animal). The server cleans it again: this is only so the page shows what the others will see.
 */
export function guestName(v) {
  const t = [...(typeof v === 'string' ? v : '')].filter((c) => !/\p{Cc}/u.test(c)).join('').trim();
  const cut = t.length > 20 ? t.slice(0, 20).trimEnd() : t;
  return cut.length < 2 ? '' : cut;
}

/**
 * Who plays, from what the doors answered, in the order net.js identify() uses (so the panel and the socket never disagree): a guest of a link on the
 * link's page, a game account on the game accounts' page, else the app's signed-in person, else a game account, else a visitor without an account.
 * Every answer is data: only a plain short name counts.
 * @param {{from?: string|null, me?: object|null, games?: object|null, guest?: object|null, stored?: string|null}} a  `me` /api/auth/me, `games` /api/games/me,
 *   `guest` /api/guest/me (null: refused or not asked), `stored` the visitor's name kept on the device
 * @returns {{kind: 'guest'|'games'|'person'|'open', name: string, mustChange?: boolean, viaHub?: boolean, admin?: boolean}}
 */
export function whoOf({ from = null, me = null, games = null, guest = null, stored = '' } = {}) {
  const account = text(games?.name) ? { kind: 'games', name: games.name, mustChange: games.mustChange === true } : null;
  if (from === 'guest.html' && text(guest?.name)) return { kind: 'guest', name: guest.name };
  if (from === 'games.html' && account) return account;
  if (from !== 'games.html' && from !== 'guest.html' && text(me?.user))
    return { kind: 'person', name: me.user, viaHub: me.viaHub === true, admin: Array.isArray(me.roles) && me.roles.includes('admin') };
  if (!from && account) return account;
  return { kind: 'open', name: guestName(stored) };
}

/**
 * What a door refused, as a code this file has a text for: a wrong field's code first (`name`, `password`, then any other), else the answer's own
 * code without the game accounts' prefix; a status 429 without a known code is `too_many`. `wait` is the server's wait in seconds, when it named one.
 */
export function problemOf(status, body) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {},
    fields = b.fields && typeof b.fields === 'object' && !Array.isArray(b.fields) ? b.fields : {},
    field = ['name', 'password', ...Object.keys(fields)].find((k) => own(PROBLEMS, fields[k])),
    named = typeof b.error === 'string' ? b.error.replace(/^games\./, '') : '';
  const code = field ? fields[field] : own(PROBLEMS, named) && named !== 'invalid' ? named : status === 429 ? 'too_many' : status === 0 ? 'network' : 'failed';
  const wait = Number.isFinite(b.retryAfter) && b.retryAfter > 0 ? Math.ceil(b.retryAfter) : 0;
  return { code, ...(field && { field }), ...(wait && { wait }) };
}

/** The text for a problem (`problemOf`, or just a code) in German or English; a wait is told in seconds or minutes. Never the server's own words. */
export function problemText(problem, de = true) {
  const i = de ? 0 : 1,
    code = own(PROBLEMS, problem?.code) ? problem.code : 'failed';
  if (code === 'too_many' && problem.wait > 0) {
    const time = problem.wait < 90 ? TEXT.seconds[i].replace('{n}', problem.wait) : TEXT.minutes[i].replace('{n}', Math.ceil(problem.wait / 60));
    return PROBLEMS.too_many_wait[i].replace('{time}', time);
  }
  return PROBLEMS[code][i];
}

/** The central sign-in sends a failure back as a code in the address (`?hub_error=`): one of its few fixed codes, anything else is `hub.failed`. */
export function hubProblem(code) {
  return { code: ['hub.off', 'hub.state', 'hub.denied', 'hub.no_access', 'hub.unreachable'].includes(code) ? code : 'hub.failed' };
}

/** An address the page may go to: an absolute http(s) address, as the server names the central sign-in. Null for anything else (a script address, a path, no text). */
export function safeAddress(v) {
  if (typeof v !== 'string' || v.length > 4096) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

/** The page's address without what was only meant for one arrival (`hub_error`, and `from` when the account behind it is gone). */
export function tidyAddress(href, dropFrom = false) {
  const u = new URL(href);
  u.searchParams.delete('hub_error');
  if (dropFrom) u.searchParams.delete('from');
  return u.href;
}

/**
 * The doors, as the panel asks them. Every call resolves (it never throws) to `{ ok: true, ... }` or `{ ok: false, code, field?, wait? }` (`problemOf`).
 * A changing request carries the header the server's guard asks of its own page (SEC-04) and its secret only in the body.
 * @param {{fetch?: Function, solve?: (challenge: {salt: string, difficulty: number}, name: string) => Promise<string>}} env  `solve` does the sign-up puzzle
 */
export function accountClient({ fetch = (...a) => globalThis.fetch(...a), solve = null } = {}) {
  const json = (r) => (r.headers?.get?.('content-type') || '').includes('json');
  const garageOf = (kind) => (kind === 'games' ? '/api/games/garage' : '/api/garage');
  const ask = async (url, body, method = 'POST') => {
    let r;
    try {
      r = await fetch(url, body === undefined
        ? { headers: { Accept: 'application/json' } }
        : { method, headers: { Accept: 'application/json', 'X-Base': '1', ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) });
    } catch {
      return { ok: false, status: 0, ...problemOf(0, null) };
    }
    let data = null;
    if (r.status !== 204 && json(r)) data = await r.json().catch(() => null);
    return r.ok ? { ok: true, status: r.status, data } : { ok: false, status: r.status, ...problemOf(r.status, data) };
  };
  const post = (url, body = null) => ask(url, body);
  return {
    /**
     * Who plays (`whoOf`) and what the app offers somebody who is not signed in: `hub` the name of the central sign-in (when it is switched on),
     * `setup` the app has no account yet, `server` false when no drift server answered (a static preview).
     */
    async who(from = null, stored = '') {
      const me = await ask('/api/auth/me');
      if (!me.ok || !me.data) return { server: false, hub: '', setup: false, ...whoOf({ stored }) };
      const guest = from === 'guest.html' ? await ask('/api/guest/me') : null,
        games = from === 'games.html' || (!from && !text(me.data.user)) ? await ask('/api/games/me') : null;
      return { server: true, hub: text(me.data.hub?.name), setup: me.data.setupNeeded === true, ...whoOf({ from, me: me.data, games: games?.data, guest: guest?.data, stored }) };
    },
    /** Signs a game account in. */
    signIn: (name, password) => post('/api/games/login', { name, password }),
    /** Makes a game account: the server's challenge, the puzzle (`solve`), then the sign-up. A closed sign-up is told before any work. */
    async signUp(name, password) {
      const c = await ask('/api/games/challenge');
      if (!c.ok) return c;
      if (!c.data?.open) return { ok: false, status: 403, code: 'signup_closed' };
      let nonce;
      try {
        nonce = await solve(c.data.challenge, name);
      } catch {
        return { ok: false, status: 0, code: 'pow' };
      }
      return post('/api/games/signup', { name, password, challenge: c.data.challenge?.challenge, nonce });
    },
    /** Whether new game accounts are open at all (the legal pages are the owner's). */
    async signUpOpen() {
      const c = await ask('/api/games/challenge');
      return c.ok && c.data?.open === true;
    },
    /** Signs one of the app's own accounts in: user name, password and the code of the authenticator (or a recovery code). */
    familySignIn: (user, password, code) => post('/api/auth/login', { user, password, code }),
    /** Ends the session of this kind of player. `to` is where the central sign-in wants the page to go afterwards (its own sign-out), when it does. */
    async signOut(kind) {
      const r = await post(kind === 'games' ? '/api/games/logout' : '/api/auth/logout');
      return r.ok ? { ok: true, to: safeAddress(r.data?.hubLogoutUrl) } : r;
    },
    /** The name the others see (`nick`, empty: the server's neutral `name`), kept in the garage of the account. */
    driver: (kind) => ask(garageOf(kind)),
    /** Keeps a new one. The garage is saved whole, so the rest goes back as it was read just now. */
    async saveDriver(kind, nick) {
      const now = await ask(garageOf(kind));
      if (!now.ok || !now.data) return now.ok ? { ok: false, code: 'failed' } : now;
      const { car, colour, glow } = now.data;
      return ask(garageOf(kind), { car, colour, glow, nick }, 'PUT');
    },
    /** A game account's new password; the current one is asked every time. */
    newPassword: (current, next) => post('/api/games/password', { current, next }),
    /** Begins the central sign-in: the server answers the address to go to (it comes back to `/`, which opens the game). */
    async hubBegin() {
      const r = await post('/api/auth/hub/begin');
      if (!r.ok) return r;
      const to = safeAddress(r.data?.url);
      return to ? { ok: true, to } : { ok: false, status: r.status, code: 'hub.failed' };
    }
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------
// The panel. menu.js calls accountPanel(hooks) once and treats `el` as one of its panels:
//   root        the menu's element (the panel is put before the menu's footer)
//   de          true for German
//   online      the pass's link to the others (remote.js passOnline), so a new sign-in drives on under its name without a reload; may be missing
//   setPlayer   menu.js's own setPlayer: the name on the chip top right
//   choose(n)   focuses an entry the menu's way
//   open()      shows this panel, back() shows the menu's first screen again
// Returns { el, show(on) }: show(true) is called when the panel becomes the menu's visible one, show(false) when another does.

let live = null; // the panel, once it is built: the key handler below asks it
// Set up when this file loads, so it stands before the menu's own key handler (which takes W A S D, the arrows and Space for moving through the menu
// and lets no key through to the game): in a text field of this panel the keys are letters. Up and Down still move, Esc goes one step back.
if (typeof window !== 'undefined')
  window.addEventListener(
    'keydown',
    (e) => {
      if (!live || live.el.hidden || live.el.closest('[hidden]') || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        live.escape();
      } else if (e.target?.matches?.('.m-account input') && !['ArrowUp', 'ArrowDown'].includes(e.code)) e.stopImmediatePropagation(); // typed, not steered: neither the menu nor the game hears it
    },
    true
  );

export function accountPanel(hooks) {
  const i = hooks.de ? 0 : 1,
    t = (key, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replace('{' + k + '}', v), TEXT[key][i]);
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k in n) n[k] = v;
      else n.setAttribute(k, v);
    }
    n.append(...kids.filter((k) => k !== null && k !== false));
    return n;
  };
  const query = new URLSearchParams(location.search);
  let storage = null;
  try {
    storage = localStorage;
  } catch {} // no storage: a guest's name lasts as long as the page
  const kept = () => {
    try {
      return storage?.getItem('drift.name') ?? '';
    } catch {
      return '';
    }
  };
  // the sign-up puzzle: the games page's own worker (proof of work, docs/ACCOUNTS-GAMES.md section 3). A challenge lasts 60 s.
  const solve = (c, name) =>
    new Promise((resolve, reject) => {
      const w = new Worker('/games/pow.js', { type: 'module' }),
        end = (fn, v) => {
          clearTimeout(timer);
          w.terminate();
          fn(v);
        },
        timer = setTimeout(() => end(reject, new Error('too slow')), 55000);
      w.onmessage = (e) => end(resolve, String(e.data));
      w.onerror = (e) => end(reject, e);
      w.postMessage({ salt: c.salt, key: name, bits: c.difficulty });
    });
  const doors = accountClient({ solve });

  let me = { server: null, hub: '', setup: false, kind: 'open', name: '' }, // who plays, as the doors answered last (server null: not asked yet)
    from = query.get('from'),
    shown = 'home',
    busy = false,
    asked = 0;

  const root = el('section', { class: 'm-view m-options m-account glass', hidden: true, 'aria-label': t('title') }),
    note = el('p', { class: 'a-note', role: 'status', hidden: true }),
    error = el('p', { class: 'a-error', role: 'alert', hidden: true }),
    body = el('div', { class: 'a-body' });
  root.append(el('h2', {}, t('title')), note, error, body);
  hooks.root.querySelector('.m-foot')?.before(root);

  const say = (text) => {
    note.textContent = text ?? '';
    note.hidden = !text;
  };
  const fail = (problem) => {
    error.textContent = problem ? problemText(problem, hooks.de) : '';
    error.hidden = !problem;
  };
  const button = (label, onclick, kind = '') => el('button', { class: 'a-btn' + (kind ? ' ' + kind : ''), type: 'button', onclick }, label);
  const link = (label, href, more = {}) => el('a', { class: 'a-btn', href, ...more }, label);
  const field = (label, props, hint = '') => {
    const input = el('input', { class: 'a-input', spellcheck: false, autocapitalize: 'none', ...props });
    return Object.assign(el('label', { class: 'a-field' }, el('span', {}, label), input, hint ? el('small', {}, hint) : null), { input });
  };
  const secret = (label, autocomplete, hint = '') => field(label, { type: 'password', maxLength: 256, autocomplete, required: true }, hint);
  // A form: while its request runs nothing can be sent twice; afterwards every password field is empty again, whatever the answer was.
  const form = (kids, send) => {
    const f = el('form', { class: 'a-form', noValidate: true }, ...kids);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      fail(null);
      say('');
      // an empty field is told here: a door counts every refused try, and a slip of the thumb is none
      const empty = [...f.querySelectorAll('input[required]')].find((n) => !n.value.trim());
      if (empty) {
        fail({ code: 'required' });
        return hooks.choose(empty);
      }
      busy = true;
      for (const b of f.querySelectorAll('button')) b.disabled = true;
      let r;
      try {
        r = await send();
      } catch {
        r = { ok: false, code: 'failed' };
      }
      busy = false;
      for (const b of f.querySelectorAll('button')) b.disabled = false;
      if (r && !r.ok) {
        for (const p of f.querySelectorAll('input[type=password]')) p.value = '';
        fail(r);
        hooks.choose(f.querySelector(r.field === 'name' ? 'input' : 'input[type=password]') ?? f.querySelector('input'));
      }
    });
    return f;
  };
  const submit = (label) => el('button', { class: 'a-btn a-main', type: 'submit' }, label);
  const back = () => button(t('back'), () => view('home'));

  // The socket and the chip follow who plays now: the link asks the doors again and joins under the new name; a result goes where that player keeps it.
  async function follow() {
    hooks.setPlayer?.(me.kind === 'open' || me.kind === 'guest' ? (me.name ? { name: me.name, guest: true } : null) : { name: me.name });
    const online = hooks.online?.link;
    if (!online || !location.protocol.startsWith('http')) return;
    const who = await identify({
      fetch: (...a) => fetch(...a), from, world: query.get('world'), lang: hooks.de ? 'de' : 'en', host: location.host, secure: location.protocol === 'https:', storage
    }).catch(() => null);
    // the lobby (lobby.js) decides which world the link is in and keeps who plays: it gets the new player; a page without a lobby moves the link here
    if (playAs(who)) return;
    online.close();
    online.join(who, online.model);
  }
  async function refresh() {
    const turn = ++asked,
      now = await doors.who(from, kept());
    if (turn !== asked) return me; // a later question was answered first
    me = now;
    return me;
  }
  // after a door let somebody in or out: the address forgets the page it came from, the doors say who plays now, the game follows
  async function changed(text) {
    if (from) {
      from = null;
      history.replaceState(null, '', tidyAddress(location.href, true));
    }
    await refresh();
    await follow();
    const forced = me.kind === 'games' && me.mustChange;
    view(forced ? 'password' : 'home');
    say(forced ? '' : text); // "signed in" is not said while a new password is still asked for
  }

  const views = {
    home() {
      const signedIn = me.kind === 'games' || me.kind === 'person';
      const who = el('p', { class: 'a-who' + (signedIn ? '' : ' guest') });
      if (signedIn) who.append(t('signedIn') + ' ', el('strong', {}, me.name), el('small', {}, me.kind === 'games' ? t('games') : t('person') + (me.viaHub ? ' · ' + t('viaHub') : '')));
      else who.append(me.kind === 'guest' ? t('asLink') + ' ' : t('asGuest') + ' ', me.kind === 'guest' ? el('strong', {}, me.name) : el('small', {}, t('asGuestText')));
      const rows = [who];
      if (me.server === false) rows.push(el('p', { class: 'a-hint' }, t('alone')));
      if (me.kind === 'open' && me.server) {
        const name = field(t('guestName'), { type: 'text', maxLength: 20, autocomplete: 'off', value: me.name }, t('guestHint'));
        rows.push(form([name, el('button', { class: 'a-btn', type: 'submit' }, t('save'))], async () => {
          const next = guestName(name.input.value);
          name.input.value = next;
          try {
            if (next) storage?.setItem('drift.name', next);
            else storage?.removeItem('drift.name');
          } catch {} // not kept
          me = { ...me, name: next };
          await follow();
          say(t('saved'));
          return { ok: true };
        }));
      }
      if (signedIn && me.server) {
        const nick = field(t('driver'), { type: 'text', maxLength: 16, autocomplete: 'off' }),
          hint = el('small', {}),
          filled = (data) => {
            if (!data) return;
            nick.input.value = data.nick ?? '';
            hint.textContent = t('driverHint', { name: data.nick ? '…' : data.name });
          };
        nick.append(hint);
        doors.driver(me.kind).then((r) => { if (r.ok && !nick.input.value) filled(r.data); });
        rows.push(form([nick, el('button', { class: 'a-btn', type: 'submit' }, t('save'))], async () => {
          const r = await doors.saveDriver(me.kind, nick.input.value.trim());
          if (!r.ok) return r;
          filled(r.data);
          const link = hooks.online?.link;
          if (link?.who?.socket) link.open(); // a new socket: the others read the name when somebody joins
          say(t('saved'));
          return r;
        }));
      }
      const actions = el('div', { class: 'a-actions' });
      if (me.server && !signedIn) {
        actions.append(button(t('signIn'), () => view('signin'), 'a-main'), button(t('signUp'), () => view('signup')));
        if (me.hub) {
          const go = button(t('hub', { name: me.hub }), async () => {
            if (busy) return;
            busy = true;
            fail(null);
            go.disabled = true;
            const r = await doors.hubBegin();
            busy = false;
            if (r.ok) {
              go.textContent = t('hubWait', { name: me.hub });
              location.assign(r.to);
            } else {
              go.disabled = false;
              fail(r);
            }
          });
          actions.append(go);
        }
        actions.append(button(t('family'), () => view('family')));
        if (me.setup) actions.append(link(t('setupGo'), '/'));
      }
      if (me.kind === 'games') actions.append(button(t('changePassword'), () => view('password')), link(t('download'), '/api/games/export', { download: 'my-games-data.json' }), link(t('manage'), '/games/'));
      if (me.kind === 'person') actions.append(link(t('settings'), '/#/settings'));
      if (signedIn)
        actions.append(button(t('signOut'), async () => {
          if (busy) return;
          busy = true;
          fail(null);
          const r = await doors.signOut(me.kind);
          busy = false;
          if (!r.ok) return fail(r);
          if (r.to) return location.assign(r.to); // the central sign-in ends its own session and tells the other apps
          await changed(t('signedOut'));
        }));
      actions.append(button(t('back'), () => hooks.back()));
      rows.push(actions);
      return rows;
    },
    signin() {
      const name = field(t('name'), { type: 'text', maxLength: 16, autocomplete: 'username', required: true }),
        password = secret(t('password'), 'current-password');
      return [form([name, password, submit(t('signIn')), back(), el('p', { class: 'a-hint' }, t('forgot'))], async () => {
        const r = await doors.signIn(name.input.value.trim(), password.input.value);
        if (r.ok) await changed(t('welcome'));
        return r;
      })];
    },
    signup() {
      const name = field(t('name'), { type: 'text', maxLength: 16, autocomplete: 'username', required: true }, t('nameHint')),
        password = secret(t('password'), 'new-password', t('passwordHint')),
        repeat = secret(t('repeat'), 'new-password'),
        go = submit(t('signUp'));
      const legal = el('p', { class: 'a-hint' }, t('legal') + ' ',
        el('span', { class: 'a-links' }, el('a', { href: '/legal/privacy.html', target: '_blank', rel: 'noopener' }, t('privacy')), el('a', { href: '/legal/imprint.html', target: '_blank', rel: 'noopener' }, t('imprint'))));
      doors.signUpOpen().then((open) => {
        if (open || shown !== 'signup') return;
        go.disabled = true;
        go.setAttribute('aria-disabled', 'true');
        fail({ code: 'signup_closed' });
      });
      return [form([name, password, repeat, go, back(), legal], async () => {
        if (password.input.value !== repeat.input.value) return { ok: false, code: 'mismatch' };
        say(t('working'));
        const r = await doors.signUp(name.input.value.trim(), password.input.value);
        say('');
        if (r.ok) await changed(t('welcome'));
        return r;
      })];
    },
    family() {
      const user = field(t('user'), { type: 'text', maxLength: 64, autocomplete: 'username', required: true }),
        password = secret(t('password'), 'current-password'),
        code = field(t('code'), { type: 'text', maxLength: 32, inputMode: 'numeric', autocomplete: 'one-time-code', required: true }, t('codeHint'));
      return [el('p', { class: 'a-hint' }, t('familyText')), form([user, password, code, submit(t('signIn')), back()], async () => {
        const r = await doors.familySignIn(user.input.value.trim(), password.input.value, code.input.value.trim());
        if (r.ok) await changed(t('welcome'));
        else code.input.value = '';
        return r;
      })];
    },
    password() {
      const current = secret(t('current'), 'current-password'),
        next = secret(t('next'), 'new-password', t('passwordHint'));
      const leave = me.mustChange ? button(t('signOut'), async () => (await doors.signOut('games')).ok && changed(t('signedOut'))) : back();
      return [me.mustChange ? el('p', { class: 'a-hint' }, t('mustChange')) : null, form([current, next, submit(t('save')), leave], async () => {
        const r = await doors.newPassword(current.input.value, next.input.value);
        if (r.ok) await changed(t('saved'));
        return r;
      })];
    }
  };
  function view(name) {
    shown = name;
    fail(null);
    say('');
    body.replaceChildren(...views[name]().filter(Boolean));
    root.dataset.view = name;
    if (!root.hidden) hooks.choose(body.querySelector(name === 'home' ? '.a-main, .a-actions .a-btn' : 'input'));
  }

  live = {
    el: root,
    escape() {
      if (shown !== 'home' && !(me.kind === 'games' && me.mustChange)) view('home');
      else hooks.back();
    }
  };

  // The first look: the chip gets the name of a game account too, and a failed central sign-in (the app's page sends its code on) is told in the panel.
  const hubError = query.get('hub_error');
  if (hubError !== null) history.replaceState(null, '', tidyAddress(location.href));
  if (location.protocol.startsWith('http'))
    refresh().then(() => {
      if (me.server && (me.kind !== 'open' || me.name)) hooks.setPlayer?.(me.kind === 'open' || me.kind === 'guest' ? { name: me.name, guest: true } : { name: me.name });
      if (hubError !== null && !hooks.root.hidden && me.kind !== 'person') {
        hooks.open();
        fail(hubProblem(hubError));
      } else if (me.kind === 'games' && me.mustChange && !hooks.root.hidden) hooks.open();
    });

  return {
    el: root,
    /** menu.js: this panel is the visible one now (true), or another is (false). Shown, it asks the doors again: a session may have ended meanwhile. */
    show(on) {
      root.hidden = !on;
      if (!on) return;
      view(me.kind === 'games' && me.mustChange ? 'password' : 'home');
      const before = JSON.stringify(me);
      refresh().then(() => {
        if (root.hidden || busy || JSON.stringify(me) === before) return; // nothing new: what is being typed stays
        follow();
        view(me.kind === 'games' && me.mustChange ? 'password' : 'home');
      });
    }
  };
}
