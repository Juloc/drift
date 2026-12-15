// The radio joins the game: the button (ui/radio.js) chooses the station, the player (view/sound/radio.js) makes the music, and after every picture's camera is
// set the state of the driving says how full it is (sim/radio.js).
import { STATIONS, driveIntensity, follow } from '../sim/radio.js';
import { radioButton } from '../ui/radio.js';
import { musicOut } from '../view/sound/exhaust.js';
import { radio } from '../view/sound/radio.js';
import { feature, on } from './registry.js';

feature('radio', {
  join(game) {
    const player = radio(musicOut, { seed: 1 + (Date.now() % 100000) }); // other melodies every time the game is opened
    let level = 0,
      last = performance.now();
    radioButton({ de: game.de, names: STATIONS.map((s) => s.name), tune: player.tune });
    on('shot', () => {
      const now = performance.now(),
        dt = (now - last) / 1000;
      if (dt < 0.1) return; // ten times a second is enough for music
      last = now;
      const car = game.driver,
        racing = game.state() === 'race';
      let gap = Infinity;
      if (racing) for (const r of game.enemies) if (r.v > 3) gap = Math.min(gap, Math.abs(r.s - car.s));
      level = follow(level, racing ? driveIntensity({ speed: car.v, angle: car.slip, combo: game.take().combo, gap }) : 0, Math.min(dt, 1));
      player.level(level);
    });
  }
});
