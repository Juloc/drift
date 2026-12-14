# Plan: the Sakura pass becomes drift's game

Decision: the look route of 13 December (`DECISIONS.md`); the owner's verdict of 14 December: the picture and the technique of the Sakura pass are far better than drift's own, and it shall become a real game. The concept for games on base is [CONCEPT-GAMES.md](CONCEPT-GAMES.md).

**The owner's rule of 14 December: the game is exactly the Sakura pass as built in the study.** Its look, world, cars, physics, camera, effects, HUD and garage are kept as they are; nothing of drift's old game page (its world, cars, look or driving) is carried over or mixed in. What drift keeps is only what the pass does not have: the server (accounts, guests, the relay, races, boards).

## Where it stands

- The pass runs inside drift from its own sources: the page `game/sakura.html` (`/play/sakura.html`; the old address `/play/sakura/` leads there) and the plain ES modules in `game/sakura/` (`race.js` is the entry), ported by the study's author. No bundle and no build step; three.js is the vendored one, and cars, sounds, the panorama and the credits come from `game/assets/` and `game/data/credits.json` (listed in `ASSETS.md`). No inline code, so it runs under the app's content policy.
- It shares three small files with the rest of the game: `view/steering.js` and `view/steering.css` (the keyboard steering settings), `view/speed.js`, and it plays its engines through `view/sound.js`. The port's changes to `sim/keys.js` (stored steering rates, the reverse rate carried through the centre), `view/camera.js` (the chase lens opens with speed) and `view/sound.js` are taken over.
- **Step 1 is done** by the author's port. Not measured yet: frame time, draw calls and triangles on the phone tier and wide. Not taken over from the port, because they change the old game page and not the pass: the old page opening the pass by default, the pass as a card in the mode picker, the steering panel in the lobby, and the removal of `lab-mock`.
- The garage and the landing page have a "Sakura Pass" button. The lobby, races, boards and guests of drift are not connected to it yet: it is a single-player pass with bot cars.

## Steps (each its own branch, in this order)

1. **Sources instead of the bundle.** Take the study's own source files unchanged into `game/sakura/` as plain ES modules; no build step (CLAUDE.md rule 7). The picture must stay exactly as in the study: if moving from its three.js r160 to the vendored 0.187 changes anything visible, the study's version is vendored instead. Measure frame time, draw calls and triangles on the phone tier and wide.
2. **The four parts.** Sort the study's code, without changing what it does or shows, into `sim/` (driving, scoring, laps, bots: pure logic with tests), `view/` (world, cars, light, smoke, camera), `ui/` (menus, HUD, garage), `net/` (the link to the server), as in CONCEPT-GAMES.md section 4.
3. **One set of rules.** The pass's own scoring and laps become the rules the server checks (`src/Drift/Race` is changed to match the pass, not the other way round), so a result on a board is never only what the page claims.
4. **Online.** drift's server (lobby, relay, races with a grid, boards, guest links) is connected to the pass. The pass's own lobby link becomes the way in; drift's old maps are not carried over.
   - **Built (first slice, branch `feat/sakura-online`):** people on the pass see each other drive, in a world of its own on drift's relay (signed in, a games account, a guest of a link, or without an account), and a finished race is posted to the server and kept per person (`ARCHITECTURE.md` section 11). The pass still runs alone when there is no server.
   - **Open:** the server does not check the posted result (that is step 3), so no board shows it; no lobby, no grid and no race between people on the pass; other people's cars have no smoke, no tyre marks and no sound, are not on the minimap and do not count for the position; cars pass through each other.
5. **Menus on base's game kit.** When base has built its game kit (base `docs/PLAN-GAMES.md`), the pass's menus move onto it with a "Sakura" theme. Until then the pass has its own main menu (the owner's order of 14 December, see "Menus" below); it is the one menu part drift builds itself, and it is replaced by the kit, not kept beside it (C-14).
6. **Phone.** Touch controls, landscape, the quality tiers, played on a real phone (`PHONE-TEST.md`).
7. **The old pages go.** Right after step 4 the pass becomes `/play`; the old game page, its world, its cars and the lab pages are removed.

## Menus

The player never leaves the game world to choose what to do: the page opens in the pass's own main menu, a layer over the live picture in the look of the HUD (`game/sakura/menu.js`, `menu.css`). The world, the driving and the HUD are untouched; the HUD is only hidden while the menu is open.

**Screen flow**

- Page load → **main menu**: the title, who plays (top right: the signed-in name, else "Guest"), the modes as cards, "Settings" and "Back to drift" (the app's own page, `../`), the version at the bottom. Behind it the car stands on the pass without the start smoke and the camera sways slowly; the menu puts the car where the cards are not (above them on an upright phone, on the right half on a phone on its side, right of the column on a wide screen).
- **Race** → the start line with the car picker and "press to start", exactly as the page opened before → the race → Esc or P → the pause panel, which has a **Main menu** button (so has the finish panel). Esc at the start line, or the pause button there on a phone, also leads back to the main menu.
- **Garage** → today's garage; closing it leads back to the main menu. The garage opened inside the race (key O, the pause panel) goes back to the race as before.
- **Settings** (inside the menu): sound level, language (German or English, through the page's `?lang=`, so the page loads again), steering help, picture quality (high, or low: fewer pixels and no shadows). The steering help and the quality are kept on the device (`sakura.assist`, `sakura.quality`); the pass may still lower the quality by itself on a slow device, as before.
- **Free drive** (the start lobby where everybody online sees each other) and **Practice ground** hold their place as "coming with this build" until their modules register them.
- Keys: arrows (or W A S D) choose, Enter starts, Esc goes back; no key reaches the game while the menu is open. Mouse and touch work the same entries; every target is at least 48 px high.

**Modes** (`game/sakura/modes.js`, tested in `modes.test.mjs`): the one interface between the menu and the modules that own a mode. A module calls `register(id, { title, text, start, stop, available, order })` (`title` and `text` are a string or `{ de, en }`) and never edits the menu; the menu shows `list()` and calls `start(id)`; a mode calls `leave()` to go back to the main menu (its `stop` runs first); `current()` names the running mode, `watch(fn)` hears every change, `changed()` tells the menu that an `available` answer is different now. The menu registers `race` and `garage` itself and holds `free` and `practice` as placeholders. `setPlayer({ name, guest })` in `menu.js` sets the name shown top right; served by the app, the menu asks `/api/auth/me` for the name and the version.

`race.js` has one block for all of this, at its end: the hooks the menu needs (state, reset, garage, sound level, quality, and the menu's look at the car).

**Later:** these menus move onto base's game kit with a "Sakura" theme when it exists (step 5); the modes interface stays. Online races and lobbies become further cards of the Race flow (step 4).

Screenshots (made-up data): `docs/screenshots/sakura-menu-wide.png` (1440×900), `sakura-menu-landscape.png` (812×375), `sakura-menu-portrait.png` (375×812), `sakura-menu-portrait-390.png` (390×844).

## Open for the owner

- The panorama covers about a third of the circle; a 360-degree sky (made with the same tool), drift's 3D far land behind it, or a route that mostly faces the sun.
- Real brand names and logos on the cars (Toyota, BMW) before the game goes public beyond the family.
- Which car is the first car of a new player.
