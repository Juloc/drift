# What the game still owes its rules

The game was moved into the structure of [GAME-RULES.md](GAME-RULES.md) on 2026-12-15 without changing what it does. This page lists where it does not meet a rule yet, and what would have to move. An item leaves this page in the commit that settles it. The crossings of GAME-06 are also the allow-list of `tests/js/game-imports.test.mjs`: a new one fails there.

## Crossings between the parts (GAME-06, in the test's allow-list)

- `sim/road.js` imports three.js: the road of the pass is a `CatmullRomCurve3`, and `V` (three's `Vector3`) goes from here into `sim/dynamics.js`. Needs a spline and a vector of the game's own; the recorded runs (`changes.test.mjs`, `net.test.mjs`) must give the same numbers afterwards.
- `view/remote.js` imports `net/net.js`: the remote cars open the link to the hub themselves. The link and `identify()` belong to a joining module in `app/`, which hands the poses to the view.
- `ui/account.js` and `ui/lobby.js` import `net/net.js` (`identify()`), and each holds a client with `fetch` (`accountClient`, the rooms client). The clients belong to `net/`, the panels get the answers from `app/`.
- `ui/workshop.js` imports `view/workshop/look.js` (which kit parts a car can carry). That table is content: it belongs to `data/` or `sim/`, away from the kit's three.js code.

## Not pure yet (GAME-02, GAME-05, GAME-17)

- `sim/tuning.js` keeps the builds in `localStorage`. With it: `ui/menu.js` (settings), `ui/padui.js` (rumble), `ui/steering.js` (keys), `view/sound/exhaust.js` (volume, mute), `app/coop.js` (the second car), `ui/lobby.js`, `ui/account.js` and `view/remote.js` (names, rooms). GAME-17 wants one module that keeps what a player owns and has set.
- `fetch` outside `net/`: `ui/menu.js` (`/api/auth/me`), `ui/account.js`, `ui/lobby.js`, `view/remote.js` (handed to the link), and the loaders of static files (`data/resources.js`, `view/sound/exhaust.js`, `view/sound/sound.js`).
- `sim/` files without a test file of their own name (GAME-02 wants one each): `career.js` (tested in `net/career.test.mjs`), `dynamics.js`, `netcontact.js` (tested in `net/netcontact.test.mjs`), `rng.js`, `road.js`, `tuning.js`, `maps/compile.mjs`; they are tested through other files only.
- `data/parts.js` (the workshop's catalogue) and `sim/cars.js` (the car table) are modules, not tables the server reads; the server has its own count of cars (`PassEndpoint.Cars`, checked by a test). GAME-10 wants one file for both sides.

## Size (GAME-07, GAME-08)

- `app.js`, the main file, has about 1 430 lines (GAME-07 wants under 300): see the last section.
- Over 500 lines: `view/garage/parts.js`, `sim/place/build.mjs`, `view/meet-place.js`, `view/world.js`, `sim/dynamics.js`, `view/garage/room.js`, `sim/maps/geometry.mjs`, `sim/drills.js`, `data/parts.js`, `ui/account.js`, `view/practice-ground.js`, `view/place/mood.js`.
- `sim/` has more than twelve files flat; the sound's rules (`engine.js`, `enginesynth.js`, `tyresound.js`) and the input (`keys.js`, `gamepad.js`, `pad.js`) would each make a subfolder.
- `view/world.js` builds the whole pass when it is loaded and also holds `$` (the page's elements by id) and `within` (the second player's HUD). The joining modules in `app/` take `$` from there; it belongs to `ui/`.

## Left from the old game

- Assets: only the two old cars were removed. `game/assets/` (env, fx, kit, lod1, mock, music, props, skfb, sky, sound, tex) and `game/data/` (`cars.json`, `maps/`, `maps.json`, `scenes/`, `challenges.json`, `music.json`) were not checked file by file against the game; the server and the app's garage page still read some of them. Each file needs: who reads it, else remove it with its credit.
- `tests/vectors/*.json` (challenge, collision poses, drift score, tandem) are read by the server's tests; the scripts that wrote them left with the old rules.
- The pause panel's link "Zur Lobby" (`app.js`) still points at `index.html` or the page named in `?from=`; both end in the game's menu now. It can become the menu itself.
- `tools/`: `make-map.mjs`, `make-maps.mjs`, `maplib.mjs`, `make-nature.mjs`, `make-quay-assets.mjs`, `make-sky.mjs`, `loadgen.mjs`, `dev-people.mjs`, `tools/sound/` were kept unchecked. `tools/track.mjs` (writes `game/data/track.json` from the road) lies in the repository's `tools/`, not in `game/tools/`, so it is not shipped.
- Server endpoints of the old game that no page reaches any more are listed in [STATE.md](STATE.md).

## The main file (GAME-07)

Joined through the registry (`app/registry.js`, listed in `app/features.js`): practice, the meeting place, the built places, mood, the lobby panel, the menu with the account panel, the controller, two players. `app.js` hands them one object (`game`) and calls the moments `attach`, `join`, `open` and the steps `drive`, `shot`, `two`, `picture`, `sees`.

Still called by name in `app.js`, in the order that seems cheapest:

1. Sound (`view/sound/exhaust.js`): `mixSound` once per frame, `unlock` on the first press, `toggleMute` on a key, `volume` for the workshop's test bench. Needs the steps `audio` and `touched` and a key list.
2. The link to the others (`view/remote.js`, `online`): contact bodies in the physics step, poses and the ghost mode in the frame, the result at the finish. Its answers are needed inside the physics step, so it needs steps that return something (`ask` returns only yes or no) or its own small interface in `app/`.
3. The workshop (`ui/workshop.js`, `view/garage/room.js`, `view/workshop/fit.js`, about 170 lines): it takes over the camera (orbit, elevation, zoom), the state and the car while it is open. Needs the camera as a module of its own first.
4. The core, which is no feature but most of the file: the camera (`shot`), the HUD and the map (`hud`, `minimap`, `telemetry`: they belong to `ui/`), smoke, skid marks and petals (`view/`), the keys and touch buttons (GAME-14: one input module in `sim/` plus `ui/`), the race itself (laps, rank, start, finish: `sim/`), the text table of the HUD (`labels`, `translate`: `ui/`). They share about thirty `let` variables of the file; the `game` object's `take`/`give` name the ones a picture reads. Moving them means giving that state one owner (a `sim/` race state and a `view/` camera state) first.

The `game` object grew by what the two-player feature needs (`shot`, `hud`, `take`, `give`, ...); when the core is split, those become imports of the feature and leave the object.
