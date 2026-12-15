// A controller joins the game (ui/padui.js): its buttons press the keys of the main file; these hooks are for what a key cannot say. Once per
// physics step the pad is asked after the keys: the larger pedal wins, a moved stick is the steering.
import { pads } from '../ui/padui.js';
import { feature, on } from './registry.js';

feature('gamepad', {
  join(game) {
    pads.join({
      de: game.de,
      state: game.state,
      manual: () => !game.session.automatic,
      car: () => game.driver,
      turn: game.turn, // the camera round the car
      pause: game.pause
    });
    on('drive', (c) => pads.drive(c));
  }
});
