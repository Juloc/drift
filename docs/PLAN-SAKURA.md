# Plan: the Sakura pass becomes drift's game

Decision: the look route of 13 December (`DECISIONS.md`); the owner's verdict of 14 December: the picture and the technique of the Sakura pass are far better than drift's own, and it shall become a real game. The concept for games on base is [CONCEPT-GAMES.md](CONCEPT-GAMES.md).

**The owner's rule of 14 December: the game is exactly the Sakura pass as built in the study.** Its look, world, cars, physics, camera, effects, HUD and garage are kept as they are; nothing of drift's old game page (its world, cars, look or driving) is carried over or mixed in. What drift keeps is only what the pass does not have: the server (accounts, guests, the relay, races, boards).

## Where it stands (0.8.0)

- The study runs inside drift as its own page, `/play/sakura/` (`game/sakura/`): the owner's one-file build split into `index.html`, `sakura.css`, `sakura.js` and its assets, so it runs under the app's content policy with no inline code. Cars, sounds and textures that drift already has are loaded from `game/assets/`; the two new car models, the panorama and the V8 sound are its own files (listed in `ASSETS.md`).
- The garage and the landing page have a "Sakura Pass" button. The lobby, races, boards and guests of drift are not connected to it yet: it is a single-player pass with bot cars.
- `sakura.js` is the study's built bundle (three.js r160 inside it). It is not yet split into modules, so it is replaced as a whole when the owner's study changes.

## Steps (each its own branch, in this order)

1. **Sources instead of the bundle.** Take the study's own source files unchanged into `game/sakura/` as plain ES modules; no build step (CLAUDE.md rule 7). The picture must stay exactly as in the study: if moving from its three.js r160 to the vendored 0.187 changes anything visible, the study's version is vendored instead. Measure frame time, draw calls and triangles on the phone tier and wide.
2. **The four parts.** Sort the study's code, without changing what it does or shows, into `sim/` (driving, scoring, laps, bots: pure logic with tests), `view/` (world, cars, light, smoke, camera), `ui/` (menus, HUD, garage), `net/` (the link to the server), as in CONCEPT-GAMES.md section 4.
3. **One set of rules.** The pass's own scoring and laps become the rules the server checks (`src/Drift/Race` is changed to match the pass, not the other way round), so a result on a board is never only what the page claims.
4. **Online.** drift's server (lobby, relay, races with a grid, boards, guest links) is connected to the pass. The pass's own lobby link becomes the way in; drift's old maps are not carried over.
   - **Built (first slice, branch `feat/sakura-online`):** people on the pass see each other drive, in a world of its own on drift's relay (signed in, a games account, a guest of a link, or without an account), and a finished race is posted to the server and kept per person (`ARCHITECTURE.md` section 11). The pass still runs alone when there is no server.
   - **Open:** the server does not check the posted result (that is step 3), so no board shows it; no lobby, no grid and no race between people on the pass; other people's cars have no smoke, no tyre marks and no sound, are not on the minimap and do not count for the position; cars pass through each other.
5. **Menus on base's game kit.** When base has built its game kit (base `docs/PLAN-GAMES.md`), the pass's menus move onto it with a "Sakura" theme; until then drift builds no menu parts of its own (C-14).
6. **Phone.** Touch controls, landscape, the quality tiers, played on a real phone (`PHONE-TEST.md`).
7. **The old pages go.** Right after step 4 the pass becomes `/play`; the old game page, its world, its cars and the lab pages are removed.

## Open for the owner

- The panorama covers about a third of the circle; a 360-degree sky (made with the same tool), drift's 3D far land behind it, or a route that mostly faces the sun.
- Real brand names and logos on the cars (Toyota, BMW) before the game goes public beyond the family.
- Which car is the first car of a new player.
