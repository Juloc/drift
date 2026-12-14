// The Sakura pass's page is written in German; in English race.js swaps every text of it by its table `labels`.
// A text of the page without a row there stays German, so every text is either in the table, the same in both
// languages, or made by the script.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync('game/sakura.html', 'utf8');
const race = readFileSync('game/sakura/race.js', 'utf8');
const labels = new Function('return {' + race.match(/const labels = \{([\s\S]*?)\n\};/)[1] + '}')();
// the same in German and English
const same = ['Drift-Score', 'Position', 'km/h', 'Drift', 'Pause', 'Garage', 'Garage · O', 'P Pause', 'Sakura Pass …'];
// translated by the rules behind the table, or written again by the script when the page runs
const byRule = [/^Runde /, /^ZEITLUPE/, /^Übungen$/];

test('sakura page: every German text of the HUD has its English', () => {
  const game = html.slice(html.indexOf('<div id="game">'), html.indexOf('<script'));
  const texts = [...game.matchAll(/>([^<>]+)</g)]
    .map((m) => m[1].replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((text) => /\p{L}{2}/u.test(text)); // words, not numbers or signs
  assert.ok(texts.length > 20, 'the page has its texts');
  const missing = texts.filter((text) => !(text in labels) && !same.includes(text) && !byRule.some((rule) => rule.test(text)));
  assert.deepEqual(missing, []);
});

test('sakura page: a text broken over two lines is still found in the table', () => {
  // race.js looks a text up with its white space made single: the hint line is wrapped in the page's source
  assert.match(race, /function translate\(text\) \{\s*text = text\.replace\(\/\\s\+\/g, ' '\);/);
  assert.ok(/O Garage und\s*\n\s*Lenkung/.test(html) ? 'O Garage und Lenkung' in labels : true);
});
