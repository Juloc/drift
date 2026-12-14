import test from 'node:test';
import assert from 'node:assert/strict';
import { plan, tidy, TIMES, WEATHERS, SEASONS, RAIN_GRIP, rgb, blend } from './mood-plan.mjs';
import { MOODS } from '../../maps/place.mjs';

test('the pass as it always was is plain: nothing is touched', () => {
  const p = plan({});
  assert.equal(p.plain, true);
  assert.deepEqual([p.fog, p.density, p.sun, p.power, p.hemi, p.grip, p.wet], [0xe38da3, 0.011, 0xffab5d, 2.95, 1.96, 1, 0]);
  assert.equal(plan({ time: 'sunset', weather: 'clear', season: 'winter' }).plain, true);
});

test('every mood gives whole numbers and colours', () => {
  for (const time of TIMES)
    for (const weather of WEATHERS)
      for (const season of SEASONS) {
        const p = plan({ time, weather, season });
        for (const k of ['top', 'low', 'fog', 'sky', 'ground', 'sun', 'fill', 'leaf', 'grass']) assert.ok(Number.isInteger(p[k]) && p[k] >= 0 && p[k] <= 0xffffff, `${time} ${weather} ${k}`);
        for (const k of ['density', 'hemi', 'power', 'lift', 'side', 'grip', 'wet', 'rain']) assert.ok(Number.isFinite(p[k]), `${time} ${weather} ${k}`);
        assert.equal(p.plain, time === 'sunset' && weather === 'clear');
      }
});

test('every mood a place file can name is known', () => {
  for (const time of MOODS.time) assert.equal(tidy({ time }).time, time);
  for (const season of MOODS.season) assert.equal(tidy({ season }).season, season);
  assert.deepEqual(MOODS.weather.map((weather) => tidy({ weather }).weather), ['clear', 'fog', 'rain']);
  assert.deepEqual(tidy({ time: 'noon', weather: 'hail' }), { time: 'sunset', season: 'blossom', weather: 'clear' });
});

test('rain is the only thing that takes grip, fog is thicker than clear, night switches the lamps on', () => {
  for (const time of TIMES) {
    assert.equal(plan({ time, weather: 'rain' }).grip, RAIN_GRIP);
    assert.equal(plan({ time, weather: 'fog' }).grip, 1);
    assert.ok(plan({ time, weather: 'fog' }).density > plan({ time }).density * 1.5);
    assert.equal(plan({ time }).lamps, time === 'night' ? 1 : 0);
  }
  assert.ok(RAIN_GRIP > 0.6 && RAIN_GRIP < 1);
});

test('colours mix and split', () => {
  assert.deepEqual(rgb(0xff0080), [1, 0, 128 / 255]);
  assert.equal(blend(0x000000, 0xffffff, 0.5), 0x808080);
  assert.equal(blend(0x123456, 0xabcdef, 0), 0x123456);
});
