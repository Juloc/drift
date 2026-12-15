// The free first car joins the game (ui/firstcar.js): when the garage opens, the server is asked for the player's career, and a new player picks one of the
// three first cars (career.json start.cars). Guests and visitors have no career, so nobody asks them. The garage opens by several ways (the menu, the
// buttons, a key), and all of them set the class `in-shop` on the page's root: that is what is watched here.
import { careerClient, loadCatalogue } from '../net/career.js';
import { identify } from '../net/net.js';
import { cars } from '../sim/cars.js';
import { firstCars } from '../sim/career.js';
import { firstCarPanel } from '../ui/firstcar.js';
import { turnWorkshop } from '../ui/workshop.js';
import { feature } from './registry.js';

const indexOf = (key) => cars.findIndex((car) => car.key === key);

feature('firstcar', {
  join(game) {
    const root = document.getElementById('game');
    let close = null,
      visit = 0,
      inside = false;
    const get = (...a) => fetch(...a);
    async function ask(mine) {
      const who = await identify({ fetch: get, from: game.query.get('from'), host: location.host });
      const client = careerClient({ fetch: get, kind: who?.kind ?? null });
      if (!client.writes) return;
      const now = await client.load();
      if (!now.ok || !now.career.choose) return;
      const catalogue = await loadCatalogue(get);
      if (mine !== visit || !inside) return; // the player has left the garage meanwhile
      const choice = firstCars(catalogue).map((car) => ({ ...cars[indexOf(car.key)], ...car }));
      close = firstCarPanel({
        de: game.de,
        cars: choice,
        credits: catalogue.start.credits,
        show: (key) => turnWorkshop(indexOf(key) - game.session.model),
        take: async (key) => {
          const r = await client.chooseStart(key);
          return r.ok ? null : r.code;
        }
      });
    }
    new MutationObserver(() => {
      const open = root.classList.contains('in-shop');
      if (open === inside) return;
      inside = open;
      visit++;
      close?.();
      close = null;
      if (open) ask(visit).catch(() => {}); // no server: no career, and the garage works as before
    }).observe(root, { attributes: true, attributeFilter: ['class'] });
  }
});
