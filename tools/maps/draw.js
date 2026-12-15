// The map builder's pictures: the map seen from above and the height strip under it. Plain 2D canvas; what is
// drawn comes from the place and from game/sim/maps/geometry.mjs, nothing is kept in here.
import { at, edges, sceneryStretches } from '../../game/sim/maps/geometry.mjs';
import { gridStep, toScreen, toWorld } from './model.mjs';

const { PI, hypot, min, max, floor, ceil, sin, cos } = Math;
const TAU = 2 * PI;

// The look of a mood: the time of day colours the ground and the road, the season the trees, the weather the road.
const TIMES = { sunset: ['#3a2140', '#6f6179', '#4b2c50'], night: ['#141a33', '#4b5069', '#1d2443'], morning: ['#34485c', '#7f8c99', '#40566b'] };
const TREES = { blossom: '#ffa9c8', autumn: '#f2913a', winter: '#eaf3f8' };
const INK = { cream: '#ffdea7', white: '#fff9fc', soft: '#fff5f5b0', faint: '#fff5f52e', pink: '#ff417e', bad: '#ff6a3d', warn: '#ffcb63', zone: '#5fe0d0', dark: '#241026' };
const OBJECT = { cone: '#ff8a3c', tyres: '#2a2530', barrel: '#62a8ff', sign: '#fff9fc', lamp: '#ffe9a0' };

/** The colours the map is drawn with for a mood. */
export function look(mood) {
  const [ground, road, pad] = TIMES[mood.time] ?? TIMES.sunset;
  return { ground, road: mood.weather === 'rain' ? shade(road, 0.78) : road, pad, tree: TREES[mood.season] ?? TREES.blossom, mist: mood.weather === 'mist' };
}
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((c) => floor(c * f).toString(16).padStart(2, '0')).join('');
}

/** The colour a tool's mark has on the map (the palette shows the same). */
export const colourOf = (type) => OBJECT[type] ?? INK.white;

/**
 * The map: ground and metre grid, the road with its edges and scenery, the checks' marks, zones, gates and grid,
 * clips, things, the control points and what is chosen. `s` is { place, line, issues, made: { gates, grid }, choice }.
 */
export function drawMap(ctx, size, view, s) {
  const { place, line } = s,
    colours = look(place.mood),
    k = view.k,
    P = (x, z) => toScreen(view, size, x, z),
    path = (pts, close = false) => {
      ctx.beginPath();
      pts.forEach(([x, z], i) => {
        const [sx, sy] = P(x, z);
        if (i) ctx.lineTo(sx, sy);
        else ctx.moveTo(sx, sy);
      });
      if (close) ctx.closePath();
    },
    ring = (x, z, r) => {
      const [sx, sy] = P(x, z);
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
    };
  ctx.setLineDash([]);
  ctx.fillStyle = colours.ground;
  ctx.fillRect(0, 0, size.w, size.h);

  if (place.ground) {
    const g = place.ground;
    path([[g.x0, g.z0], [g.x1, g.z0], [g.x1, g.z1], [g.x0, g.z1]], true);
    ctx.fillStyle = colours.pad;
    ctx.fill();
    ctx.strokeStyle = INK.soft;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // the metre grid: every fifth line stronger, with its metres written at the top and the left
  const step = gridStep(k),
    [wx0, wz0] = toWorld(view, size, 0, 0),
    [wx1, wz1] = toWorld(view, size, size.w, size.h);
  ctx.font = '600 11px "Segoe UI", Arial, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillStyle = INK.soft;
  for (const strong of [false, true]) {
    ctx.beginPath();
    for (let x = ceil(wx0 / step) * step; x <= wx1; x += step) {
      if ((Math.round(x / step) % 5 === 0) !== strong) continue;
      const sx = Math.round(P(x, 0)[0]) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, size.h);
      if (strong) ctx.fillText(Math.round(x) + ' m', sx + 4, 4);
    }
    for (let z = ceil(wz0 / step) * step; z <= wz1; z += step) {
      if ((Math.round(z / step) % 5 === 0) !== strong) continue;
      const sy = Math.round(P(0, z)[1]) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(size.w, sy);
      if (strong && sy > 66 && sy < size.h - 44) ctx.fillText(Math.round(z) + ' m', 4, sy + 3); // not under the line of figures, not in the scale
    }
    ctx.strokeStyle = strong ? '#fff5f538' : '#fff5f514';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  if (line) {
    const { pts, N, closed } = line,
      e = edges(line),
      pieces = closed ? N : N - 1,
      hints = sceneryStretches(place, line);
    // the road: one four-sided patch for every metre
    ctx.beginPath();
    for (let i = 0; i < pieces; i++) {
      const j = (i + 1) % N,
        a = P(...e.left[i]),
        b = P(...e.left[j]),
        c = P(...e.right[j]),
        d = P(...e.right[i]);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(c[0], c[1]);
      ctx.lineTo(d[0], d[1]);
      ctx.closePath();
    }
    ctx.fillStyle = ctx.strokeStyle = colours.road;
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    ctx.fill();
    ctx.stroke();

    // the edges, drawn as the scenery of their stretch says: rail, wall, kerb or open
    const style = {
      rail: () => ((ctx.strokeStyle = '#e9e2ee'), (ctx.lineWidth = max(1.2, 0.35 * k)), ctx.setLineDash([])),
      wall: () => ((ctx.strokeStyle = '#b9a3b8'), (ctx.lineWidth = max(2.6, 0.9 * k)), ctx.setLineDash([])),
      kerb: () => ((ctx.strokeStyle = '#ff5a4d'), (ctx.lineWidth = max(2, 0.8 * k)), ctx.setLineDash([max(4, 2 * k), max(4, 2 * k)])),
      open: () => ((ctx.strokeStyle = INK.soft), (ctx.lineWidth = 1), ctx.setLineDash([2, 5]))
    };
    for (const side of ['left', 'right']) {
      let i = 0;
      while (i < pieces) {
        const kind = hints[pts[i].piece][side],
          run = [e[side][i]];
        while (i < pieces && hints[pts[i].piece][side] === kind) run.push(e[side][(++i) % N]);
        if (kind === 'kerb') {
          path(run);
          ctx.setLineDash([]);
          ctx.strokeStyle = '#fff9fc';
          ctx.lineWidth = max(2, 0.8 * k);
          ctx.stroke();
        }
        path(run);
        style[kind]();
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);

    // trees and lamps beside the road, when a metre is big enough to see them
    if (k >= 0.7) {
      const dots = (every, out, r, colour, key) => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        for (let d = every / 2; d < line.length; d += every) {
          const c = at(line, d),
            where = hints[pts[min(N - 1, floor(c.s / line.step))].piece][key];
          for (const dir of [-1, 1]) {
            if (where !== 'both' && where !== (dir < 0 ? 'left' : 'right')) continue;
            const o = dir * (c.width / 2 + out),
              [sx, sy] = P(c.x + c.rx * o, c.z + c.rz * o);
            ctx.moveTo(sx + r, sy);
            ctx.arc(sx, sy, r, 0, TAU);
          }
        }
        ctx.fill();
      };
      ctx.globalAlpha = 0.8;
      dots(13, 6.5, max(2, 2.2 * k), colours.tree, 'trees');
      ctx.globalAlpha = 1;
      dots(36, 1.8, max(1.6, 0.6 * k), OBJECT.lamp, 'lamps');
    }

    // the centre line and arrows in the direction of travel
    path(pts.map((p) => [p.x, p.z]), closed);
    ctx.strokeStyle = INK.cream;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 7]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = INK.cream;
    for (let d = 70 / k / 2; d < line.length; d += max(70 / k, 12)) {
      const c = at(line, d),
        [sx, sy] = P(c.x, c.z);
      ctx.beginPath();
      ctx.moveTo(sx + c.fx * 7, sy + c.fz * 7);
      ctx.lineTo(sx - c.fx * 4 + c.rx * 5, sy - c.fz * 4 + c.rz * 5);
      ctx.lineTo(sx - c.fx * 4 - c.rx * 5, sy - c.fz * 4 - c.rz * 5);
      ctx.fill();
    }

    // a stretch along the line, `out` metres to the right of it
    const along = (from, to, out = 0) => {
      const list = [],
        span = from <= to ? to - from : line.length - from + to;
      for (let d = 0; d <= span; d += 1) {
        const c = at(line, from + d),
          o = out * (c.width / 2) + Math.sign(out) * 1.6;
        list.push([c.x + c.rx * o, c.z + c.rz * o]);
      }
      return list;
    };

    // the drift zones: a band along the outside edge
    place.zones.forEach((zone, i) => {
      if (zone.from > line.length) return;
      path(along(zone.from, min(zone.to, line.length), zone.side === 'left' ? -1 : 1));
      ctx.strokeStyle = INK.zone;
      ctx.globalAlpha = s.choice?.kind === 'zone' && s.choice.index === i ? 1 : 0.75;
      ctx.lineWidth = max(4, 2.6 * k);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineCap = 'butt';
    });

    // what the checks found: stretches in red (an error) or amber (a warning)
    for (const issue of s.issues) {
      if (issue.from == null) continue;
      path(along(issue.from, issue.to));
      ctx.strokeStyle = issue.level === 'error' ? INK.bad : INK.warn;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = max(5, at(line, issue.at ?? issue.from).width * k * 0.8);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineCap = 'butt';
    }

    // the gates (the first is the start line) and the grid
    s.made.gates.forEach((g, i) => {
      path([g.a, g.b]);
      ctx.strokeStyle = i ? INK.soft : INK.white;
      ctx.lineWidth = i ? 1.5 : 3;
      ctx.setLineDash(i ? [5, 4] : []);
      ctx.stroke();
      ctx.setLineDash([]);
      if (k > 0.25) {
        // the gate's name at its outer end (the left one in a right-hand bend), a little past it
        const outer = at(line, g.s).k > 0 ? -1 : 1,
          [sx, sy] = P(...(outer < 0 ? g.a : g.b)),
          words = i ? 'G' + i : 'START';
        ctx.fillStyle = i ? INK.soft : INK.white;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.fillText(words, sx - g.d[1] * outer * (10 + words.length * 3), sy + g.d[0] * outer * 12);
        ctx.textAlign = 'left';
      }
    });
    if (k > 0.5)
      for (const slot of s.made.grid) {
        const [sx, sy] = P(slot.x, slot.z);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(Math.atan2(sin(slot.h), -cos(slot.h)));
        ctx.strokeStyle = INK.white;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-0.9 * k, -2.2 * k, 1.8 * k, 4.4 * k);
        ctx.restore();
      }
  }

  // spots the checks name: a cross where the line crosses itself, a ring elsewhere
  for (const issue of s.issues) {
    if (issue.x == null) continue;
    const [sx, sy] = P(issue.x, issue.z);
    ctx.strokeStyle = issue.level === 'error' ? INK.bad : issue.level === 'warning' ? INK.warn : INK.soft;
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (issue.code === 'crossing' || issue.code === 'bridge') {
      ctx.moveTo(sx - 9, sy - 9);
      ctx.lineTo(sx + 9, sy + 9);
      ctx.moveTo(sx + 9, sy - 9);
      ctx.lineTo(sx - 9, sy + 9);
    } else ctx.arc(sx, sy, 13, 0, TAU);
    ctx.stroke();
  }

  // the clips: the point and the ring a drift is counted in
  place.clips.forEach((c, i) => {
    const picked = s.choice?.kind === 'clip' && s.choice.index === i;
    ring(c.x, c.z, max(6, (c.r ?? 9) * k));
    ctx.strokeStyle = picked ? INK.pink : INK.warn;
    ctx.lineWidth = picked ? 2.5 : 1.5;
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    ring(c.x, c.z, 4);
    ctx.fillStyle = INK.warn;
    ctx.fill();
  });

  // the things: each kind its own mark, at least big enough to hit
  place.objects.forEach((o, i) => {
    const [sx, sy] = P(o.x, o.z),
      r = max(5, 0.7 * k),
      hx = sin(o.h),
      hy = cos(o.h);
    ctx.fillStyle = OBJECT[o.type];
    ctx.strokeStyle = INK.white;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (o.type === 'cone') {
      ctx.moveTo(sx, sy - r * 1.2);
      ctx.lineTo(sx + r, sy + r * 0.8);
      ctx.lineTo(sx - r, sy + r * 0.8);
      ctx.closePath();
    } else if (o.type === 'sign') ctx.rect(sx - r, sy - r * 0.7, 2 * r, 1.4 * r);
    else ctx.arc(sx, sy, o.type === 'tyres' ? r * 1.15 : r, 0, TAU);
    ctx.fill();
    ctx.stroke();
    if (o.type === 'tyres') {
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.45, 0, TAU);
      ctx.stroke();
    }
    if (o.type === 'sign' || o.type === 'lamp') {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + hx * r * 2.4, sy + hy * r * 2.4);
      ctx.strokeStyle = OBJECT[o.type];
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (s.choice?.kind === 'object' && s.choice.index === i) {
      ctx.beginPath();
      ctx.arc(sx, sy, r + 6, 0, TAU);
      ctx.strokeStyle = INK.pink;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  });

  // the control points; the first one has a second ring, the chosen one is pink
  place.points.forEach((p, i) => {
    const picked = s.choice?.kind === 'point' && s.choice.index === i;
    ring(p.x, p.z, picked ? 8 : k < 0.4 ? 4 : 5.5);
    ctx.fillStyle = picked ? INK.pink : INK.white;
    ctx.fill();
    ctx.strokeStyle = picked ? INK.white : INK.dark;
    ctx.lineWidth = picked ? 2.5 : 1.5;
    ctx.stroke();
    if (!i) {
      ring(p.x, p.z, 10.5);
      ctx.strokeStyle = INK.white;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  });
  if (s.choice?.kind === 'start' && line) {
    const c = at(line, place.start.s);
    ring(c.x, c.z, 12);
    ctx.strokeStyle = INK.pink;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  if (colours.mist) {
    ctx.fillStyle = '#ffffff14';
    ctx.fillRect(0, 0, size.w, size.h);
  }

  // the scale, bottom left
  const bar = gridStep(k, 70),
    y = size.h - 14;
  ctx.strokeStyle = ctx.fillStyle = INK.white;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(12, y - 5);
  ctx.lineTo(12, y);
  ctx.lineTo(12 + bar * k, y);
  ctx.lineTo(12 + bar * k, y - 5);
  ctx.stroke();
  ctx.textBaseline = 'bottom';
  ctx.fillText(bar + ' m', 18, y - 3);
}

/**
 * How the height strip maps the line: `x(s)` and `y(height)` in pixels, and back. The heights get at least 12 m of
 * room so a flat road is a flat line, not noise.
 */
export function profileScale(line, size, places) {
  let low = Infinity,
    high = -Infinity;
  for (const p of line.pts) {
    low = min(low, p.y);
    high = max(high, p.y);
  }
  for (const p of places || []) {
    low = min(low, p.y);
    high = max(high, p.y);
  }
  const room = max(12, (high - low) * 1.25),
    mid = (low + high) / 2,
    left = 44,
    right = 10,
    top = 8,
    bottom = 8,
    w = size.w - left - right,
    h = size.h - top - bottom;
  return {
    low: mid - room / 2,
    high: mid + room / 2,
    x: (s) => left + (s / line.length) * w,
    y: (height) => top + (1 - (height - (mid - room / 2)) / room) * h,
    height: (sy) => mid - room / 2 + (1 - (sy - top) / h) * room,
    s: (sx) => ((sx - left) / w) * line.length
  };
}

/** The height strip: the road's height along its way, steep stretches in amber, the control points as dots. */
export function drawProfile(ctx, size, s, scale) {
  ctx.clearRect(0, 0, size.w, size.h);
  const { line, place } = s;
  ctx.font = '600 11px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = INK.soft;
  ctx.textBaseline = 'middle';
  if (!line) {
    ctx.fillText('The height of the road along its way shows here.', 12, size.h / 2);
    return;
  }
  const sc = scale ?? profileScale(line, size);
  ctx.fillText(Math.round(sc.high) + ' m', 6, 12);
  ctx.fillText(Math.round(sc.low) + ' m', 6, size.h - 12);
  ctx.beginPath();
  ctx.moveTo(sc.x(0), size.h);
  for (const p of line.pts) ctx.lineTo(sc.x(p.s), sc.y(p.y));
  ctx.lineTo(sc.x(line.pts[line.N - 1].s), size.h);
  ctx.fillStyle = '#fff5f51f';
  ctx.fill();
  ctx.beginPath();
  line.pts.forEach((p, i) => (i ? ctx.lineTo(sc.x(p.s), sc.y(p.y)) : ctx.moveTo(sc.x(p.s), sc.y(p.y))));
  ctx.strokeStyle = INK.cream;
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const issue of s.issues) {
    if (issue.code !== 'steep' || issue.from > issue.to) continue;
    ctx.beginPath();
    for (const p of line.pts) if (p.s >= issue.from && p.s <= issue.to) ctx.lineTo(sc.x(p.s), sc.y(p.y));
    ctx.strokeStyle = INK.warn;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  // the start line
  const start = sc.x(min(place.start.s, line.length));
  ctx.strokeStyle = INK.white;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(start, 4);
  ctx.lineTo(start, size.h - 4);
  ctx.stroke();
  place.points.forEach((p, i) => {
    const picked = s.choice?.kind === 'point' && s.choice.index === i,
      sx = sc.x(line.knots[i] ?? line.length),
      sy = sc.y(p.y);
    ctx.beginPath();
    ctx.arc(sx, sy, picked ? 6.5 : 3.5, 0, TAU);
    ctx.fillStyle = picked ? INK.pink : INK.white;
    ctx.fill();
    if (picked) {
      ctx.strokeStyle = INK.white;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });
}

/** The length of a pinch: how far two fingers are apart. */
export const apart = (a, b) => hypot(a.x - b.x, a.y - b.y);
