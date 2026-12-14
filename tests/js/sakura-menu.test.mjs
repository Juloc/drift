// The Sakura pass's page and its main menu: the page runs under the app's content policy (script-src 'self'; style-src 'self'), so it has no inline script
// or style (SEC-02), and the menu's files are linked and wired in. The menu's texts exist in German and English.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXT } from '../../game/sakura/menu.js';

const html = readFileSync('game/sakura.html', 'utf8');

test('sakura page: no inline script, style or event handler', () => {
  assert.ok(!/<script(?![^>]*\ssrc=)[^>]*>/i.test(html), 'a script without src');
  assert.ok(!/<style/i.test(html), 'a style element');
  assert.ok(!/\sstyle\s*=/i.test(html), 'a style attribute');
  assert.ok(!/\son[a-z]+\s*=/i.test(html), 'an event handler attribute');
  assert.ok(!/javascript:/i.test(html), 'a javascript: address');
});

test('sakura page: links the menu style, has the menu layer, and the race script starts the menu', () => {
  assert.match(html, /<link rel="stylesheet" href="sakura\/menu\.css"/);
  assert.match(html, /<link rel="stylesheet" href="sakura\/pass\.css"/);
  assert.ok(html.indexOf('sakura/pass.css') < html.indexOf('sakura/menu.css'), 'menu.css comes after pass.css, whose look it builds on');
  assert.match(html, /<div id="menu" hidden><\/div>/);
  assert.match(html, /<script type="module" src="sakura\/race\.js"><\/script>/);
  const race = readFileSync('game/sakura/race.js', 'utf8');
  assert.match(race, /import \{ mainMenu \} from '\.\/menu\.js';/);
  assert.match(race, /^mainMenu\(\{/m);
});

test('sakura menu: every text is there in German and English, and the script and style carry no page markup of their own', () => {
  for (const [key, pair] of Object.entries(TEXT)) assert.ok(Array.isArray(pair) && pair.length === 2 && pair.every((s) => typeof s === 'string' && s.trim()), `text ${key}`);
  for (const key of ['free', 'practice', 'race', 'garage', 'settings', 'back', 'sound', 'language', 'assist', 'quality', 'menu', 'soon']) assert.ok(TEXT[key], `text ${key} is missing`);
  const js = readFileSync('game/sakura/menu.js', 'utf8');
  assert.ok(!/innerHTML|insertAdjacentHTML|\.style\.|cssText|document\.write/.test(js), 'menu.js builds elements, sets no inline style and writes no markup');
  assert.ok(!/@import|url\(/.test(readFileSync('game/sakura/menu.css', 'utf8')), 'menu.css loads nothing from elsewhere');
});

test('sakura page: the controller is wired in, and its files carry no page markup and load nothing from elsewhere', () => {
  assert.match(html, /<link rel="stylesheet" href="sakura\/pad\.css"/);
  assert.ok(html.indexOf('sakura/menu.css') < html.indexOf('sakura/pad.css'), 'pad.css comes after menu.css, whose entries it marks');
  const race = readFileSync('game/sakura/race.js', 'utf8');
  assert.match(race, /import \{ pads \} from '\.\/padui\.js';/);
  assert.match(race, /^pads\.join\(\{/m);
  assert.match(race, /^\s*pads\.drive\(c\);/m, 'the pad is asked once per physics step, after the keys');
  assert.ok(!/@import|url\(/.test(readFileSync('game/sakura/pad.css', 'utf8')), 'pad.css loads nothing from elsewhere: the signs are letters and shapes');
  assert.ok(!/innerHTML|insertAdjacentHTML|cssText|document\.write/.test(readFileSync('game/sakura/padui.js', 'utf8')), 'padui.js builds elements and writes no markup');
  for (const key of ['rumble', 'controls', 'pad', 'action', 'keyboard']) assert.ok(TEXT[key], `text ${key} is missing`);
});

test('sakura page: two players are wired in, the second HUD is a copy of the first, and every text has both languages', () => {
  assert.match(html, /<link rel="stylesheet" href="sakura\/coop\.css"/);
  const race = readFileSync('game/sakura/race.js', 'utf8'),
    coop = readFileSync('game/sakura/coop.js', 'utf8');
  assert.match(race, /import \{ duo \} from '\.\/coop\.js';/);
  assert.match(race, /^duo\.join\(\{/m);
  assert.match(race, /integrate\(r, r\.human \? r\.drive\(\) : pilot\(r, dt\), dt\)/, 'the second person drives its car where a bot has its pilot');
  assert.match(race, /if \(duo\.active\) \{\s*pendingPaint = false;\s*return duo\.draw\(dt\);/, 'two pictures are drawn in place of the one');
  assert.match(coop, /\$\('hud'\)[\s\S]{0,80}cloneNode\(true\)/, 'the second HUD is the markup of the first, cloned');
  assert.match(coop, /register\('duo',/);
  assert.ok(!/innerHTML|insertAdjacentHTML|cssText|document\.write|setAttribute\('style'/.test(coop), 'coop.js builds elements and writes no markup');
  assert.ok(!/@import|url\(/.test(readFileSync('game/sakura/coop.css', 'utf8')), 'coop.css loads nothing from elsewhere');
  const texts = coop.slice(coop.indexOf('const TEXT = {'), coop.indexOf('\n};', coop.indexOf('const TEXT = {')));
  const rows = texts.split('\n').slice(1);
  assert.ok(rows.length > 10);
  for (const row of rows) assert.match(row, /^\s+\w+: \['[^']+', '[^']+'\],?$/, 'a text with German and English: ' + row);
});

test('sakura page: the account is a panel of the menu, and the menu has no way out to the app\'s pages', () => {
  assert.match(html, /<link rel="stylesheet" href="sakura\/account\.css"/);
  assert.ok(html.indexOf('sakura/menu.css') < html.indexOf('sakura/account.css'), 'account.css comes after menu.css, whose panel it fills');
  const menu = readFileSync('game/sakura/menu.js', 'utf8'),
    account = readFileSync('game/sakura/account.js', 'utf8');
  assert.match(menu, /import \{ accountPanel \} from '\.\/account\.js';/);
  assert.match(menu, /toAccount\.onclick = who\.onclick = \(\) => view\(account\.el\);/, 'the Konto button and the chip top right open the panel');
  assert.ok(!/href: '\/#\//.test(menu), 'the menu no longer links to the app\'s pages');
  assert.match(readFileSync('game/sakura/race.js', 'utf8'), /^  online, /m, 'the menu gets the link to the others, so a sign-in drives on without a reload');
  assert.ok(!/innerHTML|insertAdjacentHTML|\.style\.|cssText|document\.write/.test(account), 'account.js builds elements, sets no inline style and writes no markup');
  assert.ok(!/@import|url\(/.test(readFileSync('game/sakura/account.css', 'utf8')), 'account.css loads nothing from elsewhere');
  // the only doors the panel asks: the ones the app's own pages use
  const asked = [...new Set([...account.matchAll(/'(\/api\/[a-z/]+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(asked, ['/api/auth/hub/begin', '/api/auth/login', '/api/auth/logout', '/api/auth/me', '/api/games/challenge', '/api/games/export', '/api/games/login', '/api/games/logout', '/api/games/me', '/api/games/password', '/api/games/signup', '/api/guest/me']);
});
