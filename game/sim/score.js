// The drift score of the Sakura pass, as a pure module: no page, no three.js. race.js steps it once per physics step and shows the numbers;
// the server has the same formula in C# (src/Drift/Race/PassScore.cs). Both read tests/vectors/pass-score.json, so the two cannot drift apart.
//
// A car drifts while its slip angle is between MIN_SLIP and MAX_SLIP (more is a spin), it is faster than MIN_SPEED, rolls forward faster than
// MIN_FORWARD, is in no impact and its rear slides. While it drifts the chain grows with time x angle and lifts the combo (to MAX_COMBO);
// GRACE seconds without drifting, or any hit, end the chain. The order of the multiplications is part of the formula: the numbers must stay
// the ones the page gave before this module existed (score.test.mjs holds a copy of that code).
export const MIN_SLIP = 0.188,
  MAX_SLIP = 1.36,
  MIN_SPEED = 7,
  MIN_FORWARD = 3,
  MIN_SKID = 2.3,
  GRACE = 1.36,
  CHAIN_GAIN = 0.94,
  MAX_COMBO = 5,
  RATE = 27;

export const newScore = () => ({ score: 0, chain: 0, combo: 1, grace: 0 });

/** Is this car drifting? car: { slip (rad, signed), v (m/s), forward (m/s), impact (s left of an impact), skidding (how hard the rear slides) }. */
export function drifting(car) {
  const angle = Math.abs(car.slip);
  return angle > MIN_SLIP && angle < MAX_SLIP && car.v > MIN_SPEED && car.forward > MIN_FORWARD && car.impact <= 0 && car.skidding > MIN_SKID;
}

/** One step of dt seconds: the state after it (a new object; { score, chain, combo, grace }). */
export function scoreStep(state, car, dt) {
  if (drifting(car)) {
    const angle = Math.abs(car.slip),
      chain = state.chain + dt * angle,
      combo = Math.min(MAX_COMBO, 1 + chain * CHAIN_GAIN);
    return { score: state.score + dt * car.v * angle * combo * RATE, chain, combo, grace: GRACE };
  }
  const grace = Math.max(0, state.grace - dt);
  return grace === 0 ? { score: state.score, chain: 0, combo: 1, grace } : { score: state.score, chain: state.chain, combo: state.combo, grace };
}

/** A hit (a barrier, another car) or "back on track": the chain ends at once, the score stays. */
export const chainEnded = (state) => ({ score: state.score, chain: 0, combo: 1, grace: 0 });
