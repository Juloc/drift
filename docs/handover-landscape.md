# Hand-over: landscape and harbour (15 Dec 2026)

For the agent that goes on. The owner's order: fit the delivered assets in, and make the landscape at the edges better; the mountains look broken and things stand inside each other. Base: branch `dev` (0.11.0). Work on your own branch `feat/landscape`.

## 1. Things inside each other on the pass (first)

- All plants and rocks of the pass are set in `game/view/world.js`, function `section(j)` (rocks, pines, cherries) and `verge()` (shrubs), by seeded random numbers, with **no check against each other**. Each is an entry in `b.instances` (kind, matrices).
- `game/view/roadside.js` then puts the delivered models in the same places; which plant becomes which model is the pure `game/view/roadside-plan.js` (test beside it). The delivered crowns are about 6 to 8 m wide, wider than the old ones, so they cut into rocks, the wall and each other more.
- Suggested: in `spotsOf()` take all plants of a section, rocks included, give each kind a radius, keep the larger one and drop or shrink what overlaps; keep trunks out of rocks. Pure and testable: no two trees closer than the sum of their trunk radii plus a margin. Neighbouring sections overlap too, so check across the seam. Do not change the order of `rand()` calls in `world.js`: every player must see the same world.

## 2. Mountains and edges

- The far ranges, lake and sky are painted in one sky shader in `game/view/place/mood.js` (`RIDGE`, `land`, `hill`, `far`, `sea`); the dome is `game/view/dome.js`. The near land is built in `section()`.
- What looks broken to the owner has not been pinned down: take pictures first (race, free, day, night, rain; look left and right, not only ahead), then fix what is seen: hard edges between near land and painted ranges, gaps, land that ends in the air.

## 3. Harbour (`?place=harbour-ring`)

- Delivered, not in the repository yet: `water.js` (`createWater(T, { width, length, level, quality })` gives `{ mesh, update(seconds), setMood(mood), dispose() }`) and seven models (quay wall, bollard, container ship, fishing boat, lamp mast, pallets and barrels, forklift), with its own installation page. Read that page first.
- Put the module unchanged in `game/kit/harbour/`, the models in `game/assets/harbour/`, an entry in `game/data/credits.json` (see `roadside-kit`).
- Join it in `raise()` of `game/view/place/scene.js`, only when the place's horizon is the sea (`game/app/tracks.js`: kind `circuit`): the water outside the place's `bounds`, below the land, `update()` from `stream()`, colours from the mood, `dispose()` with the place, `quality: 'low'` on a phone. The quay wall along the bounds, so that no edge of the land shows. Props the game sets by a seeded rule are in `game/sim/place/build.mjs` (`PROPS`, `surroundings()`, which already keeps things clear of the road and each other): add the small ones there.

## Rules

- `docs/GAME-RULES.md`. Files in `game/kit/`, car models and `base/` are never edited. No new package, no inline script or style, no build step. A model loader needs the `drift_plain_images` plugin (copy from `game/view/roadside.js`), or a test fails and pictures are blocked by the content policy.
- Driving physics, sound and the road itself stay as they are.
- Tests: `node --test "game/**/*.test.mjs" "tests/js/*.test.mjs"` (node 26). Nothing private in the repository.
- Pictures: headless Chromium shows only the opening picture of `?mode=race`, taken before models that load later arrive. To see them, wait for the models in a throwaway copy before the first picture.
- Push `feat/landscape`, do not merge into `main`, no version tag: the release is the owner's word.

## Done when

No tree, rock or lantern stands inside another on the whole pass; the land meets the mountains without a visible edge; the harbour has water and a quay; before and after pictures of the pass (race, free, night) and the harbour; tests green.
