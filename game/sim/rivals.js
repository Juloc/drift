// A driver's preferences are constant throughout a race, including rematches.
// Name, pace, drift angle (rad), braking estimate (m/s²), following time (s).
const drivers = [
  ['Haru', 1.00, 0.30, 7.4, 0.34],
  ['Sora', 0.98, 0.41, 7.0, 0.38],
  ['Rei',  1.02, 0.25, 7.8, 0.30],
  ['Aki',  0.96, 0.34, 7.1, 0.42],
  ['Rin',  0.99, 0.38, 7.5, 0.32],
  ['Nao',  0.97, 0.27, 7.6, 0.33],
  ['Yuki', 1.01, 0.36, 7.2, 0.36]
];

export function rivalStyle(i, drift = false) {
  const [name, pace, angle, braking, gap] = drivers[i];
  return { name, pace, angle: drift ? angle + 0.09 : angle, braking, gap };
}

// Test both sides against all nearby cars before committing. A slow car must
// not invite a move through a second car already alongside.
export function passLane(r, leader, traffic, width, limit, preferred) {
  const previous = r.passSide;
  let best = -Infinity, choice = r.x, chosen = 0;
  for (const sign of [preferred, -preferred]) {
    const target = Math.max(-limit, Math.min(limit, leader.x + sign * (width + 0.72)));
    if (Math.abs(target - leader.x) < width) continue;
    let score = (sign === preferred ? 1 : 0) - 0.2 * Math.abs(target - r.x);
    if (previous === sign && r.passing === leader.i) score += 2;
    for (const { car, d, clearance } of traffic) {
      if (car === leader || d < -6 || d > 20) continue;
      const separation = Math.abs(car.x - target);
      if (separation < clearance) score -= (clearance - separation + 1) * (d < 8 ? 5 : 2);
      if (d < 8 && (car.x - target) * (car.x - r.x) <= 0) score -= 20;
    }
    if (score > best) {
      best = score;
      choice = target;
      chosen = sign;
    }
  }
  r.passing = leader.i;
  r.passSide = chosen;
  return best < -4 ? r.x : choice;
}
