// A self-check of the page, run with index.html?selftest=1: it works the real page with made-up pointer, wheel
// and key events (set points, close the loop, drag, undo, things, zones, zoom, a pinch, a value's plus button,
// an example) and writes what held into the page's title and into <body data-selftest>. For a headless browser:
//   chromium --headless=new --virtual-time-budget=8000 --dump-dom '<url>/tools/maps/index.html?selftest=1'
import { peek } from './editor.js';
import { at } from '../../game/sim/maps/geometry.mjs';
import { toScreen } from './model.mjs';

export async function run() {
  const map = document.getElementById('map'),
    out = [],
    frame = () => new Promise((done) => requestAnimationFrame(() => done())),
    say = (name, ok) => out.push((ok ? 'ok   ' : 'FAIL ') + name),
    fire = (type, x, y, more = {}) => {
      const box = map.getBoundingClientRect();
      map.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: box.left + x, clientY: box.top + y, bubbles: true, cancelable: true, ...more }));
    },
    click = (x, y) => (fire('pointerdown', x, y), fire('pointerup', x, y)),
    pull = (x0, y0, x1, y1) => {
      fire('pointerdown', x0, y0);
      for (let i = 1; i <= 5; i++) fire('pointermove', x0 + ((x1 - x0) * i) / 5, y0 + ((y1 - y0) * i) / 5);
      fire('pointerup', x1, y1);
    },
    tool = (name) => document.querySelector(`[data-tool="${name}"]`).click(),
    key = (k, more = {}) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more })),
    screen = (x, z) => toScreen(peek().view, peek().size, x, z),
    onRoad = (s, out = 0) => {
      const c = at(peek().line, s);
      return screen(c.x + c.rx * out, c.z + c.rz * out);
    };
  try {
    document.getElementById('new').click();
    const { w, h } = peek().size,
      corners = [[0.3, 0.7], [0.3, 0.3], [0.7, 0.3], [0.7, 0.7]].map(([a, b]) => [w * a, h * b]);
    say('a new place is empty and the point tool is taken', peek().place.points.length === 0 && peek().tool === 'point');
    for (const c of corners) click(...c);
    say('four clicks set four points, the last one chosen', peek().place.points.length === 4 && peek().choice?.index === 3 && !!peek().line);
    click(...corners[0]);
    say('a click on the first point closes the loop', peek().place.closed === true && peek().place.points.length === 4);
    const x0 = peek().place.points[2].x;
    pull(...corners[2], corners[2][0] + 40, corners[2][1]);
    const moved = peek().place.points[2].x - x0;
    say('a drag moves a point by what the pointer moved', Math.abs(moved - 40 / peek().view.k) < 0.11 && peek().choice?.index === 2);
    document.getElementById('undo').click();
    say('undo puts it back', peek().place.points[2].x === x0 && peek().canRedo);
    document.getElementById('redo').click();
    say('redo moves it again', Math.abs(peek().place.points[2].x - x0 - moved) < 1e-9);
    click(...onRoad(peek().line.length * 0.6));
    say('a click on the road puts a point in between', peek().place.points.length === 5);
    tool('cone');
    click(w * 0.5, h * 0.5);
    tool('lamp');
    click(w * 0.5, h * 0.4);
    say('the palette sets things down', peek().place.objects.length === 2 && peek().place.objects[1].type === 'lamp' && peek().choice?.kind === 'object');
    tool('zone');
    click(...onRoad(30, 5));
    say('a click beside the road makes a zone on that side', peek().place.zones.length === 1 && peek().place.zones[0].side === 'right' && peek().choice?.kind === 'zone');
    tool('clip');
    click(w * 0.45, h * 0.55);
    say('a clip is set down', peek().place.clips.length === 1);
    tool('start');
    const knot = peek().line.knots[1];
    click(...onRoad(knot));
    say('the start tool moves the start line, also onto a point of the road', Math.abs(peek().place.start.s - knot) <= 1 && peek().choice?.kind === 'start');
    tool('select');
    click(...screen(peek().place.points[1].x, peek().place.points[1].z));
    say('select chooses a point and opens its values', peek().choice?.kind === 'point' && peek().choice.index === 1 && peek().tab === 'chosen' && document.querySelectorAll('#sheet .dial').length === 3);
    const width = peek().place.points[1].width;
    document.querySelectorAll('#sheet .dial')[1].querySelector('button:last-child').click();
    say('the plus button of Width adds half a metre', Math.abs(peek().place.points[1].width - width - 0.5) < 1e-9);
    const bar = document.querySelectorAll('#sheet .dial')[2].querySelector('input');
    bar.value = 4;
    bar.dispatchEvent(new Event('input', { bubbles: true }));
    bar.dispatchEvent(new Event('change', { bubbles: true }));
    say('the bar of Banking sets the banking', peek().place.points[1].bank === 4);
    key('Delete');
    say('the Delete key takes the chosen point away', peek().place.points.length === 4);
    key('z', { ctrlKey: true });
    say('Ctrl+Z brings it back', peek().place.points.length === 5);
    const k = peek().view.k;
    map.dispatchEvent(new WheelEvent('wheel', { deltaY: -300, clientX: map.getBoundingClientRect().left + w / 2, clientY: map.getBoundingClientRect().top + h / 2, bubbles: true, cancelable: true }));
    say('the wheel zooms in', peek().view.k > k * 1.3);
    click(w * 0.5, h * 0.9);
    say('a tap on nothing lets go of what was chosen', peek().choice === null);
    const vx = peek().view.x;
    pull(w * 0.5, h * 0.9, w * 0.5 + 60, h * 0.9);
    say('a drag on nothing moves the map', Math.abs(peek().view.x - (vx - 60 / peek().view.k)) < 1e-6);
    // two fingers: the first one sets a point down with the point tool, the second one makes it a pinch and takes the point back
    tool('point');
    const n = peek().place.points.length,
      k2 = peek().view.k,
      touch = { pointerType: 'touch' };
    fire('pointerdown', w * 0.2, h * 0.9, { ...touch, pointerId: 11 });
    fire('pointerdown', w * 0.4, h * 0.9, { ...touch, pointerId: 12 });
    fire('pointermove', w * 0.6, h * 0.9, { ...touch, pointerId: 12 });
    fire('pointerup', w * 0.6, h * 0.9, { ...touch, pointerId: 12 });
    fire('pointerup', w * 0.2, h * 0.9, { ...touch, pointerId: 11 });
    say('a pinch zooms and leaves no point behind', peek().place.points.length === n && Math.abs(peek().view.k / k2 - 2) < 0.01);
    document.querySelector('[data-tab="place"]').click();
    [...document.querySelectorAll('#sheet .chips button')].find((b) => b.textContent === 'night').click();
    say('the mood is chosen in the place tab', peek().place.mood.time === 'night');
    document.querySelector('[data-tab="checks"]').click();
    say('the checks tab lists the figures', document.querySelectorAll('#sheet .facts dt').length >= 6);
    say('the place can be saved', !document.getElementById('save').disabled);
    const pick = document.getElementById('examples');
    pick.value = 'sakura-pass';
    pick.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 200 && peek().place.id !== 20; i++) await new Promise((done) => setTimeout(done, 25));
    await frame();
    say('the Sakura pass loads as an example, with nothing for the checks to find', peek().place.id === 20 && peek().place.points.length === 33 && peek().issues.length === 0 && peek().made.gates.length === 8);
    document.getElementById('undo').click();
    say('loading can be undone', peek().place.id !== 20 && peek().place.points.length === 5);
  } catch (error) {
    out.push('FAIL threw: ' + (error?.stack ?? error));
  }
  const failed = out.filter((l) => l.startsWith('FAIL')).length;
  document.body.dataset.selftest = out.join('\n');
  document.title = `selftest: ${out.length - failed} ok, ${failed} failed`;
}
