// The main menu joins the game (ui/menu.js): the page opens in it, and the race and the garage are modes started from it (sim/modes.js).
// These are the only hooks the menu has; its account panel takes the link to the others from them (ui/account.js).
import { mainMenu } from '../ui/menu.js';
import { pads } from '../ui/padui.js';
import { volume } from '../view/sound/exhaust.js';
import { sceneChanges } from '../ui/scene.js';
import { feature, on } from './registry.js';

feature('menu', {
  join: (game) =>
    mainMenu({
      de: game.de,
      session: game.session,
      online: game.online, // the link to the others: the account panel joins again under a new name
      state: game.state,
      reset: game.reset,
      garage: game.garage,
      volume,
      pads,
      look: game.look, // the menu's own look at the car
      quality: game.quality
    }),
  attach() {
    on('scene', sceneChanges());
  }
});
