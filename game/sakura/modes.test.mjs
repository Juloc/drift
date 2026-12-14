// The mode registry of the Sakura pass (modes.js): what the main menu shows and starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registry, say, register, list, start, leave, current, watch } from './modes.js';

test('modes: registered modes are listed in their order, with title and text', () => {
  const m = registry();
  m.register('garage', { title: 'Garage', start() {} });
  m.register('race', { title: { de: 'Rennen', en: 'Race' }, text: { de: 'Drei Runden', en: 'Three laps' }, start() {} });
  m.register('time-attack', { title: 'Time attack', start() {} });
  m.register('free', { title: 'Free', start() {} });
  assert.deepEqual(m.list().map((x) => x.id), ['free', 'race', 'garage', 'time-attack']);
  assert.deepEqual(m.list()[1], { id: 'race', title: { de: 'Rennen', en: 'Race' }, text: { de: 'Drei Runden', en: 'Three laps' }, available: true, placeholder: false });
  m.register('first', { title: 'First', order: 1, start() {} });
  assert.equal(m.list()[0].id, 'first');
});

test('modes: an id is kebab-case and a real mode needs a start function', () => {
  const m = registry();
  assert.throws(() => m.register('Free Drive', { start() {} }), TypeError);
  assert.throws(() => m.register('', { start() {} }), TypeError);
  assert.throws(() => m.register('race', { title: 'Race' }), TypeError);
  assert.deepEqual(m.list(), []);
});

test('modes: a placeholder holds the place only until a module registers the mode, in either order', () => {
  const a = registry();
  assert.equal(a.register('practice', { placeholder: true, title: 'Practice' }), true);
  assert.deepEqual(a.list().map((x) => [x.id, x.available, x.placeholder]), [['practice', false, true]]);
  assert.equal(a.start('practice'), false);
  let started = 0;
  a.register('practice', { title: 'Practice ground', start: () => started++ });
  assert.deepEqual(a.list().map((x) => [x.title, x.available, x.placeholder]), [['Practice ground', true, false]]);
  assert.equal(a.start('practice'), true);
  assert.equal(started, 1);

  const b = registry();
  b.register('practice', { title: 'Practice ground', start() {} });
  assert.equal(b.register('practice', { placeholder: true, title: 'Practice' }), false);
  assert.deepEqual(b.list().map((x) => [x.title, x.placeholder]), [['Practice ground', false]]);
});

test('modes: start runs the mode and makes it the current one; an unknown or switched-off mode does not start', () => {
  const m = registry();
  const seen = [];
  let on = false;
  m.register('race', { start: (...a) => seen.push(['race', ...a]) });
  m.register('free', { start: () => seen.push(['free']), available: () => on });
  assert.equal(m.current(), null);
  assert.equal(m.start('nothing'), false);
  assert.equal(m.start('free'), false);
  assert.equal(m.list().find((x) => x.id === 'free').available, false);
  assert.equal(m.current(), null);
  assert.equal(m.start('race', 7), true);
  assert.equal(m.current(), 'race');
  on = true;
  assert.equal(m.list().find((x) => x.id === 'free').available, true);
  assert.equal(m.start('free'), true);
  assert.deepEqual(seen, [['race', 7], ['free']]);
});

test('modes: leave stops the running mode and goes back to no mode; starting another mode stops the one before', () => {
  const m = registry();
  const seen = [];
  m.register('race', { start: () => seen.push('race+'), stop: () => seen.push('race-') });
  m.register('practice', { start: () => seen.push('practice+'), stop: () => seen.push('practice-') });
  assert.equal(m.leave(), false);
  m.start('race');
  m.start('practice');
  assert.equal(m.leave(), true);
  assert.equal(m.current(), null);
  assert.equal(m.leave(), false);
  assert.deepEqual(seen, ['race+', 'race-', 'practice+', 'practice-']);
});

test('modes: watchers hear every register, start, leave and changed(), and the mode is already current when they are told', () => {
  const m = registry();
  const seen = [];
  const off = m.watch(() => seen.push(m.current()));
  m.register('race', { start: () => seen.push('started') });
  m.start('race');
  m.leave();
  m.changed();
  off();
  m.start('race');
  assert.deepEqual(seen, [null, 'race', 'started', null, null, 'started']);
});

test('modes: a mode whose start throws is not left as the current one', () => {
  const m = registry();
  m.register('free', { start() { throw new Error('no link'); } });
  assert.throws(() => m.start('free'), /no link/);
  assert.equal(m.current(), null);
});

test('modes: say() gives a title in the page language, with English and then German as the fallback', () => {
  assert.equal(say('Garage', 'en'), 'Garage');
  assert.equal(say({ de: 'Rennen', en: 'Race' }, 'de'), 'Rennen');
  assert.equal(say({ de: 'Rennen', en: 'Race' }, 'en'), 'Race');
  assert.equal(say({ en: 'Race' }, 'de'), 'Race');
  assert.equal(say({ de: 'Rennen' }, 'en'), 'Rennen');
  assert.equal(say(undefined), '');
});

test('modes: the page has one shared registry behind the plain exports', () => {
  const seen = [];
  const off = watch(() => seen.push(current()));
  register('test-mode', { title: 'Test', start() {} });
  assert.ok(list().some((x) => x.id === 'test-mode'));
  assert.equal(start('test-mode'), true);
  assert.equal(leave(), true);
  off();
  assert.deepEqual(seen, [null, 'test-mode', null]);
});
