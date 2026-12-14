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
5. **Menus on base's game kit.** When base has built its game kit (base `docs/PLAN-GAMES.md`), the pass's menus move onto it with a "Sakura" theme; until then drift builds no menu parts of its own (C-14).
6. **Phone.** Touch controls, landscape, the quality tiers, played on a real phone (`PHONE-TEST.md`).
7. **The old pages go.** Right after step 4 the pass becomes `/play`; the old game page, its world, its cars and the lab pages are removed.

## Workshop (branch `feat/sakura-workshop`)

The garage of the pass is a workshop as in a car game: the player fits parts to the car, and a slider exists only for a fitted part that is adjustable in real life. A stock car has no slider at all. Key O, the Garage button of the car picker and the pause menu open it; `openWorkshop()` and `closeWorkshop()` of `workshop/ui.js` are the way in for other modules (the main menu). Every part is free for now.

- **Files:** `game/sakura/workshop/parts.js` (the catalogue, plain data), `build.js` (pure logic: `apply(carRow, build)` gives the figures the physics reads, `summary(carRow, build)` the numbers of the stat bars, `sliders()`, `fit()`, `migrate()`, `clean()`), `ui.js` and `workshop.css` (the screen), `icons.svg` (own icons, used as a CSS mask). `tuning.js` keeps one build per car under `sakura.build.<car key>`; `race.js` only hands the screen what touches the race.
- **A build** is `{ v: 2, parts: { slot: part }, tune: { slider: value } }`. A missing slot holds its stock part. Slider values stay stored when their part is taken off and count again when it comes back.
- **The old setup** (`sakura.tune.<number>`: drift kit, widebody, lowering, exhaust, turbo) is read when a car has no build yet and becomes parts with the same figures: drift kit = angle kit stage 2, widebody = wide arches, lowering = coilovers at that height with the old slider's spring and damper rates (to the slider's step, under 2 % off), exhaust and turbo as they were. The old entry is not deleted.
- **A stock car drives exactly as before.** `apply()` with a stock build returns the numbers that stood in `dynamics.js`; a run of every car with two bot cars over 2400 steps gave bit for bit the same positions, speeds, revs and tyre states as the code before the workshop (checked once by hand, not a test). The bot cars keep the angle kit stage 2 they always had.

### The catalogue and what each part changes

| Category | Slot: parts | In the physics |
| --- | --- | --- |
| Engine | Intake: stock, sport filter, cold-air intake. Camshafts: stock, fast-road 264°, race 280°. ECU: stock, stage 1 to 3 | factors on `power` (the cap at high revs) and `peak` (the torque curve): intake +2/+4 % power, cams +5/+9 % power and −1/−3 % torque, ECU +3/+6/+9 % both |
| Forced induction | Turbo: none, small (0.57 bar, early), big (1.08 bar, late). Boost controller: none, electronic (needs a turbo) | `boost`, `spool`, `lag` of `tuning.js` `spool()`: torque x (1 + 0.29 x boost), as before |
| Exhaust | stock, cat-back, straight pipe | `pipe` 0/1/2: sound of `exhaust.js`, tail pipes, +1.3 % torque a step, as before |
| Drivetrain | Clutch and flywheel: stock, sport, twin-plate. Final drive: stock, short (+10 %), quick-change (adjustable). Differential: factory viscous, open, 1.5-way, 2-way, welded | `clutch`: the torque the clutch holds, as a multiple of the stock engine's peak (1.5 / 2.2 / 3.2), **new**: a tuned engine can make a stock clutch slip, the stat strip warns. `fly` x0.82 / x0.62. `final`. `diff`: coupling of the rear wheels under power and on overrun and its limit (stock 29 / 29 / 365 Nm, as before; open 0; welded 250 / 8000), **new**: two rates instead of one |
| Suspension | stock, sport springs (−25 mm, +20 %), coilovers (adjustable) | `drop`, `spring`, `damper` (stock 184 and 17.6, the old lowering formula's base), camber and toe |
| Steering | stock (38°), angle kit stage 1 (48°), stage 2 (60°) | `lock`, `rack` (speed), `quick`, `fast` (angle at speed), `ackermann`, `wheel`: the two old cases plus one between |
| Brakes | Brake system: stock, sport pads, big brake kit. Handbrake: cable, hydraulic | `brakeFront`, `brakeRear` (stock 0.395 / 0.236), `fade` (485 / 600 / 700 °C), `hand` (0.68 / 0.95), `handRate` (22 / 40) |
| Tyres | Compound: street, sport (+5 %), semi-slick (+10 %). Width: stock, rear +20 mm, all round +20 mm | `grip` (factor on the chassis grip), `gripFront`, `gripRear` (+3 %) |
| Wheels | Spacers: none, 10 mm, 20 mm a wheel (the model's own wheels stay) | `spacer`: the track |
| Weight | stock, stripped interior (−45 kg), full strip (−110 kg) | `mass`, yaw inertia with it, `front` (+0.5 / +1.2 points); springs, dampers and brakes act more strongly on the lighter car |
| Body | stock, wide arches (every model: `widebody.js` builds them around its wheels) | `wide`, `spacer` +75 mm, body half width +95 mm, as before |

### Fine tuning

| Slider | Needs | Range | Goes to |
| --- | --- | --- | --- |
| Ride height | coilovers | −65 to 0 mm | `drop` |
| Spring rate | coilovers | 1.0 to 2.3 x the car's stock wheel rate, in N/mm | `spring` |
| Damping | coilovers | 1 to 16 clicks | `damper` x (0.6 + 0.05 x clicks) |
| Front and rear camber | coilovers | −5 to 0° | sideways force x (1 + 0.024c − 0.0048c²), best near 2.5°; lengthways force x (1 − 0.008c); the wheels lean in the picture |
| Front toe-in | coilovers | −0.5 to +0.5° | the angle of each front wheel |
| Boost | boost controller and a turbo | small 0.30 to 0.80 bar, big 0.60 to 1.40 bar | `boost` |
| Lock | 1.5-way or 2-way differential | 20 to 100 % | `diff` (the 1.5-way locks half as much on overrun) |
| Final drive ratio | quick-change rear end | 3.20 to 5.20 | `final` |
| Max lock | angle kit | stage 1: 40 to 52°, stage 2: 52 to 68° | `lock` |
| Pressure | sport or semi-slick tyres | 1.5 to 2.6 bar | `pressure` (the tyre's stiffness, as before) and ±3 % grip a bar |
| Front brake bias | big brake kit | 50 to 75 % | the split of `brakeFront` and `brakeRear` |

### Not modelled

- Money, unlocking, levels: every part is free.
- The rev limit and the shape of the torque curve stay the car's (cams only move power and peak torque); intake and turbo have no sound of their own beyond the existing blow-off; no heat from boost.
- Camber and tyre width act per axle, not per loaded wheel; rear toe, caster, anti-roll bars, bump and rebound apart, and a wear or temperature difference between the compounds are not there.
- The hydraulic handbrake changes little in practice, because the stock handbrake already locks the rear axle at a key press.
- Parts add no weight (a turbo kit, a cage), and nothing changes the look except ride height, camber, toe, spacers, the arches and the tail pipes. The cutaway (X, also in the workshop) draws the same drivetrain for every build.
- Other people on the pass see the car without its build (the wire carries no build); the server knows no builds.

## Open for the owner

- The panorama covers about a third of the circle; a 360-degree sky (made with the same tool), drift's 3D far land behind it, or a route that mostly faces the sun.
- Real brand names and logos on the cars (Toyota, BMW) before the game goes public beyond the family.
- Which car is the first car of a new player.
- The workshop: every part is free. Whether parts cost credits earned by driving, are unlocked by level, or stay free; and whether a board separates built cars from stock ones.
