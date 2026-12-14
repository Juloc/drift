export function settings(id) {
  let o = {};
  try {
    o = JSON.parse(localStorage.getItem('sakura.tune.' + id)) || {};
  } catch {}
  const limit = (v, n) => (Number.isInteger(v) ? Math.max(0, Math.min(v, n)) : 0);
  return { drift: o.drift === true, wide: o.wide === true, drop: limit(o.drop, 65), pipe: limit(o.pipe, 2), turbo: limit(o.turbo, 2) };
}
export function spool(engine, setup, dt, throttle, free) {
  const rpm = engine.rpm / engine.spec.limit;
  const target =
    [0, 0.57, 1.08][setup.turbo] *
    Math.min(1, Math.max(0, (rpm - 0.19) / (setup.turbo === 1 ? 0.36 : 0.52))) *
    throttle *
    (free ? 0.73 : 1);
  engine.boost += (target - engine.boost) * (1 - Math.exp(-dt * (target < engine.boost ? 13 : setup.turbo === 2 ? 3 : 6)));
  return 1 + 0.29 * engine.boost;
}
