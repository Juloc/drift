// The performance class beside the car's name in the HUD's car switcher. The workshop shows its own badge (ui/workshop.js).
import { cars } from '../sim/cars.js';
import { build } from '../sim/tuning.js';
import { summary } from '../sim/build.js';
import { classOf } from '../sim/performance.js';
import { classBadge } from '../ui/classbadge.js';
import { feature, on } from './registry.js';

feature('classes', {
  attach(game) {
    const badge = classBadge(game.de);
    document.getElementById('model').after(badge.el);
    let car = null,
      fitted = null;
    // asked before every picture: worked out again only when the player has another car or another build (tuning.js hands out a new one then)
    on('shot', () => {
      const id = game.session.model,
        now = build(id);
      if (id === car && now === fitted) return;
      car = id;
      fitted = now;
      badge.show(classOf(summary(cars[id], now)));
    });
  }
});
