# Plan: the Sakura pass becomes drift's game

Decision: the look route of 13 December (`DECISIONS.md`); the owner's verdict of 14 December: the picture and the technique of the Sakura pass are far better than drift's own, and it shall become a real game. The concept for games on base is [CONCEPT-GAMES.md](CONCEPT-GAMES.md).

## Where it stands (0.8.0)

- The study runs inside drift as its own page, `/play/sakura/` (`game/sakura/`): the owner's one-file build split into `index.html`, `sakura.css`, `sakura.js` and its assets, so it runs under the app's content policy with no inline code. Cars, sounds and textures that drift already has are loaded from `game/assets/`; the two new car models, the panorama and the V8 sound are its own files (listed in `ASSETS.md`).
- The garage and the landing page have a "Sakura Pass" button. The lobby, races, boards and guests of drift are not connected to it yet: it is a single-player pass with bot cars.
- `sakura.js` is the study's built bundle (three.js r160 inside it). It is not yet split into modules, so it is replaced as a whole when the owner's study changes.

## Steps (each its own branch, in this order)

1. **Sources instead of the bundle.** Take the study's source files (its own modules: world, car, physics, race, camera, effects, HUD, sound, garage) into `game/sakura/` as plain ES modules on drift's vendored three.js (0.187); no build step (CLAUDE.md rule 7). Measure frame time, draw calls and triangles on the phone tier and wide.
2. **The four parts.** Sort them into `sim/` (driving, scoring, laps, bots: pure logic with tests), `view/` (world, cars, light, smoke, camera), `ui/` (menus, HUD, garage), `net/` (the link to the server), as in CONCEPT-GAMES.md section 4.
3. **One set of rules.** The pass's scoring and laps become the rules the server checks (`src/Drift/Race`), so a result on a board is never only what the page claims.
4. **Online.** The lobby, the shared world (relay), races with a grid, boards and guest links of drift drive the pass: the touge of drift is replaced by the Sakura pass, drift's other maps follow in the same style later.
5. **Menus on base's game kit.** When base has built its game kit (base `docs/PLAN-GAMES.md`), the pass's menus move onto it with a "Sakura" theme; until then drift builds no menu parts of its own (C-14).
6. **Phone.** Touch controls, landscape, the quality tiers, played on a real phone (`PHONE-TEST.md`).
7. **The old pages go.** When the pass carries everything, the old game page and the lab pages that only served the old look are removed.

## Open for the owner

- The panorama covers about a third of the circle; a 360-degree sky (made with the same tool), drift's 3D far land behind it, or a route that mostly faces the sun.
- Real brand names and logos on the cars (Toyota, BMW) before the game goes public beyond the family.
- Which car is the first car of a new player.
