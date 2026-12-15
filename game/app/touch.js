// What a touch screen needs beside the pedals: "back on the track", the action a keyboard has on F and a controller on X. The button presses that
// same key through the controller's way (ui/padui.js), so there is one action and the page stays on "touch". It is there only while the car drives.
import { tap } from '../ui/padui.js';
import { feature, on } from './registry.js';

feature('touch', {
  join(game) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'backBtn';
    b.hidden = true;
    b.textContent = game.de ? 'Zurück auf die Strecke' : 'Back on the track';
    b.onclick = () => {
      b.blur();
      tap('KeyF');
    };
    document.getElementById('touch').append(b);
    on('shot', () => {
      const away = game.state() !== 'race';
      if (b.hidden !== away) b.hidden = away;
    });
  }
});
