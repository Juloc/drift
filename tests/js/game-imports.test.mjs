// GAME-06: imports go one way. `sim/` is pure (GAME-02): it imports only itself and `data/`, never three.js, a page element or the network. `view/`, `ui/` and
// `net/` import `sim/` and `data/` and never each other; `view/` may also use the delivered modules (`kit/`) and three.js. Only the joining code (`app.js` and the
// features' joining modules in `app/`) knows all parts. This test reads the import lines of every module under game/ (not the tests) and fails on a crossing.
// A crossing that could not be untangled yet stands in ALLOWED with its reason (the list is docs/GAME-RULES-DEBT.md in short): a new one fails, and an entry
// that no longer exists fails too, so the list only shrinks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const ROOT = 'game';
const MAY = {
  sim: ['sim', 'data'],
  data: ['data'],
  view: ['view', 'sim', 'data', 'kit', 'three'],
  ui: ['ui', 'sim', 'data'],
  net: ['net', 'sim', 'data'],
  kit: ['kit', 'three'],
  app: ['app', 'sim', 'view', 'ui', 'net', 'data', 'kit', 'three']
};
// 'from -> to': why it is still there
const ALLOWED = {
  'sim/road.js -> three': 'the road is a three.js spline (CatmullRomCurve3) and hands out its Vector3; the rules need a spline and a vector of their own',
  'view/remote.js -> net/net.js': 'the remote cars open the link to the hub themselves; the link belongs to app/, which hands the poses to the view',
  'ui/account.js -> net/net.js': 'the account panel asks identify() directly; app/ should hand the panel the answers',
  'ui/lobby.js -> net/net.js': 'the lobby panel asks identify() directly and holds the rooms client; the client belongs to net/',
  'ui/workshop.js -> view/workshop/look.js': 'the panel asks the view which kit parts a car can carry; that table belongs to data/ or sim/'
};
// what a pure module must not name in its body (GAME-02), and the files that still do
const IMPURE = /\b(document|window|navigator|location)\.|\bfetch\(|\blocalStorage\b|\bWebSocket\b|\bDate\.now\(|\bMath\.random\(/;
const IMPURE_ALLOWED = {
  'sim/tuning.js': 'keeps the builds in localStorage; the keeping belongs to the one module of GAME-17'
};

const walk = (dir, out = []) => { for (const n of readdirSync(dir)) { const p = join(dir, n); if (statSync(p).isDirectory()) { if (n !== 'assets') walk(p, out); } else out.push(p); } return out; };
const modules = walk(ROOT).filter((f) => /\.(js|mjs)$/.test(f) && !/\.test\.mjs$/.test(f)).map((f) => relative(ROOT, f).replaceAll('\\', '/'));
const partOf = (file) => (file === 'app.js' ? 'app' : file.includes('/') ? file.split('/')[0] : null);   // forward.js (the old address) belongs to no part
const importsOf = (file) => {
  const src = readFileSync(join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const from = [...src.matchAll(/^\s*(?:import|export)\s[^'";]*?\bfrom\s*['"]([^'"]+)['"]/gm)], bare = [...src.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm)], late = [...src.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]/g)];
  return [...from, ...bare, ...late].map((m) => m[1]);
};

test('game: every module lies in one of the parts (GAME-01)', () => {
  const strays = modules.filter((f) => f !== 'forward.js' && !MAY[partOf(f)]);
  assert.deepEqual(strays, []);
});

test('game: imports go one way (GAME-06) and sim/ imports nothing but itself and data/ (GAME-02)', () => {
  const found = new Set(), bad = [];
  for (const file of modules) {
    const part = partOf(file); if (!MAY[part]) continue;
    for (const spec of importsOf(file)) {
      let to, name;
      if (!spec.startsWith('.')) { to = spec.startsWith('node:') ? 'node' : 'outside'; name = spec; }
      else {
        const target = relative(resolve(ROOT), resolve(ROOT, dirname(file), spec)).replaceAll('\\', '/');
        if (target.startsWith('../vendor/three/')) { to = 'three'; name = 'three'; }
        else if (target.startsWith('..')) { to = 'outside'; name = target; }
        else { to = partOf(target) ?? 'outside'; name = target; }
      }
      if (to === part || MAY[part].includes(to)) continue;
      if (to === 'node' && /\.mjs$/.test(file)) continue;   // a script for node (a rig, a compiler of place files) may read files
      const key = `${file} -> ${name}`;
      if (ALLOWED[key]) found.add(key); else bad.push(key);
    }
  }
  assert.deepEqual(bad, [], 'a new crossing: untangle it, or name it in ALLOWED and in docs/GAME-RULES-DEBT.md with its reason');
  assert.deepEqual(Object.keys(ALLOWED).filter((k) => !found.has(k)), [], 'these crossings are gone: take them off the list');
});

test('game: a module of sim/ names no page, no network, no clock and no random number of its own (GAME-02)', () => {
  const bad = [], found = new Set();
  for (const file of modules.filter((f) => partOf(f) === 'sim' && f.endsWith('.js'))) {
    const src = readFileSync(join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    if (!IMPURE.test(src)) continue;
    if (IMPURE_ALLOWED[file]) found.add(file); else bad.push(file);
  }
  assert.deepEqual(bad, []);
  assert.deepEqual(Object.keys(IMPURE_ALLOWED).filter((k) => !found.has(k)), [], 'these files are pure now: take them off the list');
});
