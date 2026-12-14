// The pictures of the README (docs/screenshots/readme/): the game as it is now, driving, on the phone, a result card, the touge pass. No app, no database, no account:
// the repository is served by a tiny static server of its own and the game page is opened alone (made-up player name "Mika"). Nothing of the look is changed here.
// Usage: node tools/readme-shots.mjs [--out=docs/screenshots/readme] [--tier=low] [--only=drive-wide,result] [--connect=<port of a running Chromium with --remote-debugging-port>]
// Without --connect the tool starts headless Chromium itself (CHROME=/path to override). Needs Node 22+ (global WebSocket and fetch).
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { GL_FLAGS } from './chrome.mjs';
import { writeFileSync, mkdirSync, rmSync, readFileSync, statSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const t = a.replace(/^--/, ''), i = t.indexOf('='); return i < 0 ? [t, true] : [t.slice(0, i), t.slice(i + 1)]; }));
const root = fileURLToPath(new URL('..', import.meta.url)), out = opt.out ?? 'docs/screenshots/readme', tier = opt.tier ?? 'low', only = opt.only ? String(opt.only).split(',') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.glb': 'model/gltf-binary', '.webp': 'image/webp' };
const stops = []; process.on('exit', () => stops.forEach((f) => f()));
const web = createServer((req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, ''), f = join(root, p);
  if (!f.startsWith(root) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }); res.end(readFileSync(f));
}).listen(0, '127.0.0.1'); await new Promise((r) => web.once('listening', r)); stops.push(() => web.close());
const wp = web.address().port;
let port = opt.connect ? +opt.connect : 22000 + Math.floor(Math.random() * 6000);
if (!opt.connect) {
  const profile = `${process.env.TMPDIR ?? '/tmp'}/drift-readme-shots-${port}`;
  const chrome = process.env.CHROME ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : `${homedir()}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`);
  const proc = spawn('nice', ['-n', '10', chrome, '--headless=new', '--no-sandbox', ...GL_FLAGS, `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--hide-scrollbars', 'about:blank'], { stdio: 'ignore', detached: true });
  stops.push(() => { try { process.kill(-proc.pid, 'SIGKILL'); } catch {} rmSync(profile, { recursive: true, force: true }); });
}
let target; for (let i = 0; i < 60 && !target; i++) { await sleep(300); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
if (!target) throw new Error('no browser');
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(), logs = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') logs.push(JSON.stringify(m.params).slice(0, 200)); };
const send = (method, params = {}) => new Promise((res) => { const n = ++id; pending.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send('Runtime.enable'); await send('Page.enable'); mkdirSync(out, { recursive: true });

// A scene: size, touch or not, the page's query, JS to run once the game is up, a wait after it. Each is a JPEG at the size given (the phone picture is landscape, 812x375: in portrait the game asks to turn the phone).
const base = `lang=en&tier=${tier}`;
const CARD = `(() => { __drift.showSummary({ ms: 83450, points: 18420, clips: 7, of: 9, best: 21300 }); return true; })()`;   // made-up numbers
const scenes = [
  { name: 'drive-wide', w: 1280, h: 720, q: `map=touge&shot=kehre&${base}`, wait: 2500 },
  { name: 'drive-phone', w: 812, h: 375, touch: true, q: `map=touge&shot=kehre&run=1&touch=1&${base}`, wait: 5000 },
  { name: 'result', w: 1280, h: 720, q: `map=touge&shot=tal&${base}`, js: CARD, wait: 2500 },
  { name: 'touge-pass', w: 1280, h: 720, page: 'lab-touge.html', q: `tier=${tier}`, ready: '!!window.__ready', wait: 6000 },
];
for (const s of scenes) {
  if (only && !only.includes(s.name)) continue;
  await send('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: 1, mobile: !!s.touch });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!s.touch, maxTouchPoints: 5 });
  await send('Page.navigate', { url: `http://127.0.0.1:${wp}/game/${s.page ?? 'index.html'}?${s.q}` });
  await sleep(1500);
  await ev(`try { localStorage.setItem('drift.name', 'Mika'); } catch {} true`);
  let ok = false; for (let i = 0; i < 900 && !(ok = await ev(s.ready ?? '!!window.__drift && __drift.info.frames > 30')); i++) await sleep(500);
  if (!ok) { console.log(s.name, 'did not start', logs.slice(0, 2)); continue; }
  if (s.js) console.log(s.name, 'js:', JSON.stringify(await ev(s.js)));
  await sleep(s.wait ?? 2000);
  const file = `${out}/${s.name}.jpg`; writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })).result.data, 'base64'));
  console.log(s.name, file, statSync(file).size, 'bytes');
}
console.log('errors:', logs.length, logs.slice(0, 2));
ws.close(); stops.forEach((f) => f()); process.exit(0);
