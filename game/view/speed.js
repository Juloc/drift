// Metres per second. Blend slowly at the ends to keep the horizon stable.
export function speedFactor(speed) {
  const x = Math.min(1, Math.max(0, (Math.abs(speed) - 4) / 31));
  return x * x * (3 - 2 * x);
}
export function passLens(speed, model, aspect) {
  const fast = speedFactor(speed);
  const vertical = 35 + 30 * fast;
  return {
    fov: (360 / Math.PI) * Math.atan(Math.tan((vertical * Math.PI) / 360) * Math.max(1, 1.42 / aspect)),
    distance: (model === 1 ? 9.91 : 9.12) * (1 - 0.446 * fast),
    pitch: 0.087 + 0.11 * fast,
    fast
  };
}
