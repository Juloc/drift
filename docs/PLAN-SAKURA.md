# Plan: the Sakura pass becomes drift's game

Decision: the look route of 13 December (`DECISIONS.md`); the owner's verdict of 14 December: the picture and the technique of the Sakura pass are far better than drift's own, and it shall become a real game. The concept for games on base is [CONCEPT-GAMES.md](CONCEPT-GAMES.md).

**The owner's rule of 14 December: the game is exactly the Sakura pass as built in the study.** Its look, world, cars, physics, camera, effects, HUD and garage are kept as they are; nothing of drift's old game page (its world, cars, look or driving) is carried over or mixed in. What drift keeps is only what the pass does not have: the server (accounts, guests, the relay, races, boards).

## Where it stands

- The pass runs inside drift from its own sources: the page `game/sakura.html` (`/play/sakura.html`; the old address `/play/sakura/` leads there) and the plain ES modules in `game/sakura/` (`race.js` is the entry), ported by the study's author. No bundle and no build step; three.js is the vendored one, and cars, sounds, the panorama and the credits come from `game/assets/` and `game/data/credits.json` (listed in `ASSETS.md`). No inline code, so it runs under the app's content policy.
- It shares three small files with the rest of the game: `view/steering.js` and `view/steering.css` (the keyboard steering settings), `view/speed.js`, and it plays its engines through `view/sound.js`. The port's changes to `sim/keys.js` (stored steering rates, the reverse rate carried through the centre), `view/camera.js` (the chase lens opens with speed) and `view/sound.js` are taken over.
- **Step 1 is done** by the author's port. Not measured yet: frame time, draw calls and triangles on the phone tier and wide. Not taken over from the port, because they change the old game page and not the pass: the old page opening the pass by default, the pass as a card in the mode picker, the steering panel in the lobby, and the removal of `lab-mock`.
- **The garage has twelve cars, all from whole models.** The packed car of the study (AE86 Black Limited) is unchanged (the study's second packed car, a BMW M3 E96, left the garage on 2026-12-15: `DECISIONS.md`); the eleven others (Silvia S13, Skyline R34 GT-R, RX-7 FD, MX-5 NA, 180SX, 911 Turbo 930, Sileighty, Onevia, BMW M3 E30, Honda NSX, Fairlady 300ZX Z32) are the downloads imported whole by `tools/cars` (`game/assets/cars/real/<key>.glb`, listed in `ASSETS.md`), exactly as their authors made them: every mesh, material, texture and wheel of the file is kept and nothing is reduced or repainted. The pass adds three things only: the reflections of its own sky on these materials (one small cube made once from the sky picture, set on the cars' materials and never as the scene's environment, so the world and the two packed cars are drawn as before), its paint shader in the model's own paint colour where the paint has no texture, and a glow on the lamps the import named (`light_rear`, `light_front`), in the lamp's own picture. Glass keeps the author's tint and transparency but not the refraction, which would draw the whole world twice in every frame. The study's reduced cars (S14, RX-7 FC, AE86 Trueno, S15 test) are no longer in the pass; their files stay for the old game page until step 7.
- **One car table:** `game/sim/cars.js` holds every figure of a car (name, file, mass, weight split, power, torque, gearing, sound, engine drawing, body size, exhaust); nothing else is keyed by a car's number. Wheelbase, track and wheel radius come from the wheel nodes of the loaded model. E30, NSX and 300ZX are set from the real cars by the factors of the R34 row; the four S-chassis cars start from the old S14 row. The six models under CC BY-NC 4.0 carry `licence: 'by-nc'`, and `nonCommercial` in the same file takes them out of the garage in one place.
- A saved car choice is kept by the car's key since 2026-12-15 (`cars.js` `saved`): a choice kept before by the car's row in the table of thirteen is read as the same car, and the choice of a car that is gone gives the first car. Open in the garage: the number keys 1 to 0 reach the first ten cars only; the brake calipers of the whole models turn with the wheels; the E30 is heavy (272 000 triangles, the others 25 000 to 100 000); the six cars of the grid are 184 draw calls and 275 000 triangles when all are in view (measured in a frame after the start, shadow pass included: 290 to 320 draw calls and 370 000 to 380 000 triangles, against 260 to 290 and 273 000 to 285 000 with the reduced cars); frame time on a phone is not measured.
- The garage and the landing page have a "Sakura Pass" button. The lobby, races, boards and guests of drift are not connected to it yet: it is a single-player pass with bot cars.

## Steps (each its own branch, in this order)

1. **Sources instead of the bundle.** Take the study's own source files unchanged into `game/sakura/` as plain ES modules; no build step (CLAUDE.md rule 7). The picture must stay exactly as in the study: if moving from its three.js r160 to the vendored 0.187 changes anything visible, the study's version is vendored instead. Measure frame time, draw calls and triangles on the phone tier and wide.
2. **The four parts.** Sort the study's code, without changing what it does or shows, into `sim/` (driving, scoring, laps, bots: pure logic with tests), `view/` (world, cars, light, smoke, camera), `ui/` (menus, HUD, garage), `net/` (the link to the server), as in CONCEPT-GAMES.md section 4.
3. **One set of rules.** The pass's own scoring and laps become the rules the server checks (`src/Drift/Race` is changed to match the pass, not the other way round), so a result on a board is never only what the page claims.
4. **Online.** drift's server (lobby, relay, races with a grid, boards, guest links) is connected to the pass. The pass's own lobby link becomes the way in; drift's old maps are not carried over.
   - **Built (first slice, branch `feat/sakura-online`):** people on the pass see each other drive, in a world of its own on drift's relay (signed in, a games account, a guest of a link, or without an account), and a finished race is posted to the server and kept per person (`ARCHITECTURE.md` section 11). The pass still runs alone when there is no server.
   - **Open:** the server does not check the posted result (that is step 3), so no board shows it; no lobby, no grid and no race between people on the pass (contact between people: see "Online contact" below); other people's cars have no smoke, no tyre marks and no sound, are not on the minimap and do not count for the position; cars pass through each other.
5. **Menus on base's game kit.** When base has built its game kit (base `docs/PLAN-GAMES.md`), the pass's menus move onto it with a "Sakura" theme. Until then the pass has its own main menu (the owner's order of 14 December, see "Menus" below); it is the one menu part drift builds itself, and it is replaced by the kit, not kept beside it (C-14).
6. **Phone.** Touch controls, landscape, the quality tiers, played on a real phone (`PHONE-TEST.md`).
7. **The old pages go.** Right after step 4 the pass becomes `/play`; the old game page, its world, its cars and the lab pages are removed.

## Workshop (branch `feat/sakura-workshop`)

The garage of the pass is a workshop as in a car game: the player fits parts to the car, and a slider exists only for a fitted part that is adjustable in real life. A stock car has no slider at all. Key O, the Garage button of the car picker and the pause menu open it; `openWorkshop()` and `closeWorkshop()` of `workshop/ui.js` are the way in for other modules (the main menu). Every part is free for now.

- **Files:** `game/data/parts.js` (the catalogue, plain data), `build.js` (pure logic: `apply(carRow, build)` gives the figures the physics reads, `summary(carRow, build)` the numbers of the stat bars, `sliders()`, `fit()`, `migrate()`, `clean()`), `ui.js` and `workshop.css` (the screen), `icons.svg` (own icons, used as a CSS mask). `tuning.js` keeps one build per car under `sakura.build.<car key>`; `race.js` only hands the screen what touches the race.
- **The screen:** the car stands free in the picture (the camera looks where the chosen category is and sways a little; a drag takes it over); around it glass panels: the car switch, the actions (rev, cutaway, controls, reset to stock with undo, back), a rail of the eleven categories, the panel, and the six figures under the car with before and after for the part looked at. The panel has two tabs at every size, **Parts** and **Tuning**. A part is looked at with one tap (the figures show the change) and fitted with the button; a fitted adjustable part has the button "Tune" that jumps to its values. A value has its own control: the value in its unit, a thick track with ticks, a mark where a stock car stands, a large thumb, minus and plus for one exact step, and the way back to the value the part came with. The screen does not know where the car stands: `race.js` parks it at the place's `site.park`, so another place (a workshop room) can take over without a change here.
- **Three layouts** (`workshop.css`): wide from 960 px of width above 700 px of height (rail and panel on the left, the figures under the car; the actions show their words from 1440 px, the way back its long name from 1100 px); lying (up to 700 px of height, from 640 px of width: a phone lying down); upright for everything else (car, figures, categories, panel below each other). The rev counter is the last figure of the strip.
- **Pictures** (made-up builds): `docs/screenshots/sakura-workshop-wide.png`, `-landscape.png`, `-portrait.png` (parts) and `sakura-workshop-tuning-wide.png`, `-landscape.png`, `-portrait.png` (tuning).
- **A build** is `{ v: 2, parts: { slot: part }, tune: { slider: value } }`. A missing slot holds its stock part. Slider values stay stored when their part is taken off and count again when it comes back.
- **The old setup** (`sakura.tune.<number>`: drift kit, widebody, lowering, exhaust, turbo) is read when a car has no build yet and becomes parts with the same figures: drift kit = angle kit stage 2, widebody = wide arches, lowering = coilovers at that height with the old slider's spring and damper rates (to the slider's step, under 2 % off), exhaust and turbo as they were. The old entry is not deleted.
- **A stock car drives exactly as before.** `apply()` with a stock build returns the numbers that stood in `dynamics.js`; a run of every car with two bot cars over 2400 steps gave bit for bit the same positions, speeds, revs and tyre states as the code before the workshop (checked once by hand, not a test). The bot cars keep the angle kit stage 2 they always had.

### The catalogue and what each part changes

| Category | Slot: parts | In the physics |
| --- | --- | --- |
| Engine | Intake: stock, sport filter, cold-air intake. Camshafts: stock, fast-road 264°, race 280°. ECU: stock, stage 1 to 3 | factors on `power` (the cap at high revs) and `peak` (the torque curve): intake +2/+4 % power, cams +5/+9 % power and −1/−3 % torque, ECU +3/+6/+9 % both |
| Forced induction | Turbo: none, small (0.57 bar, early), big (1.08 bar, late). Boost controller: none, electronic (needs a turbo) | `boost`, `spool`, `lag` of `tuning.js` `spool()`: torque x (1 + 0.29 x boost), as before |
| Exhaust | stock, cat-back, straight pipe. Tail pipe: the model's own or one of eight tips | `pipe` 0/1/2: sound of `exhaust.js`, +1.3 % torque a step, as before; the tip is for the eye only |
| Drivetrain | Clutch and flywheel: stock, sport, twin-plate. Final drive: stock, short (+10 %), quick-change (adjustable). Differential: factory viscous, open, 1.5-way, 2-way, welded | `clutch`: the torque the clutch holds, as a multiple of the stock engine's peak (1.5 / 2.2 / 3.2), **new**: a tuned engine can make a stock clutch slip, the stat strip warns. `fly` x0.82 / x0.62. `final`. `diff`: coupling of the rear wheels under power and on overrun and its limit (stock 29 / 29 / 365 Nm, as before; open 0; welded 250 / 8000), **new**: two rates instead of one |
| Suspension | stock, sport springs (−25 mm, +20 %), coilovers (adjustable) | `drop`, `spring`, `damper` (stock 184 and 17.6, the old lowering formula's base), camber and toe |
| Steering | stock (38°), angle kit stage 1 (48°), stage 2 (60°) | `lock`, `rack` (speed), `quick`, `fast` (angle at speed), `ackermann`, `wheel`: the two old cases plus one between |
| Brakes | Brake system: stock, sport pads, big brake kit. Handbrake: cable, hydraulic | `brakeFront`, `brakeRear` (stock 0.395 / 0.236), `fade` (485 / 600 / 700 °C), `hand` (0.68 / 0.95), `handRate` (22 / 40) |
| Tyres | Compound: street, sport (+5 %), semi-slick (+10 %). Width: stock, rear +20 mm, all round +20 mm | `grip` (factor on the chassis grip), `gripFront`, `gripRear` (+3 %) |
| Wheels | Rim: the model's own, or one of nine. Brake look: the model's own, drilled disc, caliper, big caliper. Spacers: none, 10 mm, 20 mm a wheel | `spacer`: the track; rim and brake look are for the eye only (section Visible parts) |
| Weight | stock, stripped interior (−45 kg), full strip (−110 kg) | `mass`, yaw inertia with it, `front` (+0.5 / +1.2 points); springs, dampers and brakes act more strongly on the lighter car |
| Body | Wide body: stock, wide. Arches, front lip, skirts, rear apron, diffuser: none, Street, Club, Track. Rear wing: the model's own or one of six | wide body: `wide`, `spacer` +75 mm, body half width +95 mm, as before; the rest is for the eye only |
| Lights | Underglow: off or one of eight colours | none |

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

## Visible parts (branch `feat/visual-parts`)

What the player fits is seen on the car. The car models are never changed (their files stay as they are): parts are own objects beside the model, and a stock part is only hidden while a kit part replaces it.

- **The kit is the owner's** (`game/sakura/workshop/fit/`, `game/assets/parts/`, see docs/ASSETS.md): nine slots with 41 parts: 9 rims, 3 brake looks, 8 tail pipe tips, 6 wings, and front lip, skirts, rear apron, diffuser and arch flares in the levels Street, Club and Track. Each part is picked on its own and combines freely; the build is saved per car like every other part (`sakura.build.<car>`).
- **All twelve cars** have mounting points in the kit (`profiles.js`): the eleven of `game/assets/cars/real` and the black AE86. A car without a row would have its kit tiles greyed ("Not for this car"); the underglow needs no row.
- **Joining the kit to the game** is `workshop/visual/fit.js` (`dress(car, r, build)`, called once a frame from `race.js` `showChassis`; it works only when the build changes). The kit is given the loaded model itself (or a seat in the hull for the packed AE86) and the car's own paint. The kit builds its wheels in the body; the game's wheels are not in the body, so after each fitting the kit's rim, tyre and disc are moved into the game's own turning node of the wheel and the caliper into its steering node. Steering, camber, travel and spin are then the game's, and `shop.pose` is not needed. A part model is fetched when a build first asks for it.
- **A part's look** is a field of the catalogue (`look: { rim: 'mesh' }`: a slot and part of the kit) beside its physics; `workshop/visual/look.js` gathers a build's looks. Parts for the eye change no figure (a test holds a fully dressed car against the stock car). The physics' own parts (exhaust system, brake pads and kit, tyre width) show nothing by themselves; the wide body (track +150 mm) shows the Club flare unless another flare is picked.
- **Track under a flare:** with a kit rim and a flare the kit moves the wheel out to the flare (at most 81 mm); the picture uses the larger of that and the physics' spacer.
- **Rim size** is the kit's: rim diameter 1.516 of the wheel's radius (75.8 % of the wheel), the tyre's outer size is the car's own, so speed and ride height do not change. The owner finds the rims too small next to the stock ones (15 Dec); the factor is in the kit's `workshop.js`, which is brought in unchanged: to be set there by the owner's tool.
- **Underglow** (the game's own, the kit has none): a faint picture of light on the road under the car and two thin strips under the sills, eight colours, off by default, no lamp. Kept low on purpose (opacity 0.34).
- **Other players** see the fitted visible parts. The whole look fits in 27 bits (`look.js` `pack`/`unpack`: nine kit slots and the underglow, each as its place in the list, 0 = stock), four bytes. `net.js` sends it as `{"t":"look","v":n}` once after joining and when the build changes (not in the poses), the server checks the range and tells the room every car that wears something (`{"t":"looks","of":{"<id>":n}}`, also to whoever comes later), and `remote.js` fits the parts to the nearest four cars; a phone draws the others stock.
- **Prices** of the new parts in `game/data/career.json` (rims 1200 to 2200, brake looks 300 to 900, tips 150 to 700, wings 400 to 2500, lip, skirts, apron, diffuser 500 to 1500, flares 1200 to 2000, underglow 400; none counts for the class) are guesses for the owner to set.

### Numbers

Measured in the workshop (headless Chromium, 1280x720) on the R34 with all nine kit slots and the underglow fitted: the kit adds 73 draw calls and 49 304 triangles to the car (the four wheels with rim, tyre, disc and caliper are most of it); the whole frame is 118 draw calls and 136 926 triangles against 64 and 117 299 with the stock car. Only the player's own car carries a kit. This is over what a phone should carry for more than one car: for other players' cars a lighter set (no disc, shared tyre) would be needed first. Not measured: a phone, the road.

## Workshop room

The garage is a place of its own: a tuner's hall on the mountain. The hall is the owner's model `game/assets/garage/workshop.glb` (12 x 9 m, a two-post lift, tool wall, bench, rim stand, a neon sign and a mural on its show wall); the car stands between the lift's posts, nose to the open door, and outside the door is the pass's own evening: its sky, its sun, its guard rail with lamps, cherry trees and pines. Opening the garage (main menu, the Garage button at the start line, key O, the pause menu) shows the car there instead of on the road; closing it goes back to where one came from. The workshop screen lies over it unchanged.

![The workshop room with the workshop screen](screenshots/sakura-garage-room.png)
![On a lying phone](screenshots/sakura-garage-room-landscape.png)

A hall made in code in the pass's drawing style (14 x 10 m, a scissor lift, the car at a slant with the sunset behind it) is shown while the model loads and when it does not come; `?hall=own` in the address shows it for comparison:

![The hall made in code](screenshots/sakura-garage-room-own.png)
![The hall made in code, wheels category](screenshots/sakura-garage-room-wheels.png)
![The hall made in code on an upright phone](screenshots/sakura-garage-room-portrait.png)

- **The model in the room.** The file is loaded by its path (a newer file of the same name takes its place; a device with a coarse pointer, a phone, loads the lighter `game/assets/lod1/garage/workshop.glb` with 35 040 instead of 53 362 triangles, and `?hall=far` shows that one anywhere) and used unchanged: turned half round and set so that its door stands in the room's door wall, in front of the same yard. Its node `lift` goes up with the car and is drawn in along the car, so the pads stand between the wheels of a short car and not in them; a post of the lift that would stand between the eye and the car is not drawn, with its carriage (three clip planes round that post, `postHides` in `garage-view.js`). The lift keeps its shadow when a post is left out.
- **The model hall's light** is a workshop's, not the pass's flat evening: one warm key light (a wide cone from 7 m up on the bench's side, 4.2, with a 2048 shadow map, 1024 on a phone, that starts level under the roof) throws the shadows of the car, the lift and the hall's things on the floor; the car's parts cast only while it stands here, and the shadow maps are drawn only when the lift, the car or its parts changed. Little light comes from all round (the sky's 0.22, the hall's own surroundings at 0.4), a weak cool light from the door side (0.3), three warm lamps with a short reach at the sign, the bench and the tyres, and the pass's sun through the door at 0.4 of its strength on the road. Under the car lies a dark of its own (deepest under the body and at the tyres, fading half a metre outside the outline, lighter and wider when the lift is up); the road's painted shadow is put away meanwhile. The picture is tone mapped (ACES, exposure 1.08) while the model hall is shown, and the sky's pink veil is off. The floor mirrors the room softly (`gloss` 0.9). The hall made in code keeps its own light without tone mapping.
- **What shiny things mirror in the hall.** `studio()` of `garage-room.js` gives a PMREM texture made from the room's light: four long soft boxes under the roof, the window bands, the evening in the door, dim walls, a dark floor, turned as the hall stands in the world and seen from the car's place. Its numbers are kept low enough that a paint lit by it alone at intensity 1 is not overlit (the boxes 3.2, the door 1.9, walls about 0.15). While the room is open it is `scene.environment` (put back on leaving), so a material without an `envMap` of its own (the package's paints) mirrors the hall; the cars' present materials carry the pass's sky as their own `envMap` and keep it. The cars' plain paint is the pass's own unlit shader (`enamel` in `motors.js`): it takes no light, no shadow and no tone mapping from the room, which is why such a car still looks flat in the hall; that is the paint's matter, not the room's.
- **Where the camera can be in the model.** Beside the lift the hall is narrow (the rim stand 2.75 m and the tool cart 2.5 m from the middle of the car, the compressor and the bench behind it), so the camera's space is a lane along the car that goes on through the door 2.6 m into the yard. The first look is from the door at 0.42 rad off the nose with the show wall behind the car; from the side and from behind the whole car does not fit (the lens widens by 45 % and the rest is cut), and the looks at the whole car are all from the front. The sunset is seen behind the car in the views of the tail.
- **Files:** `game/view/garage/room.js` (the room in the scene, its light, the floor's mirror, the camera), `garage-parts.js` (everything that stands in the hall and outside the door, built from the pass's `Batch`, materials, rail and tree builders; no outside asset, no brand, no logo), `garage-view.js` (the camera's numbers without three.js: the hall's measures, the space the camera may be in, the views, the framing; tested in `garage-view.test.mjs`).
- **The interface** of `garage-room.js`: `enter(car)`, `show(dt, car)` once a frame after the cars are posed, `leave()`; `focus(group)` moves the camera to a group of parts: `car`, `body`, `weight`, `engine`, `boost`, `exhaust`, `rear`, `drivetrain`, `suspension`, `side`, `steering`, `brakes`, `tyres`, `wheels` (the workshop's category ids are among them; an unknown name shows the whole car; `focus(null, turn, rise)` takes a side as the pass's camera counts it); `orbit(turn, rise, zoom)` for a stick; `cover({ left, right, top, bottom })` tells which shares of the screen a panel hides when there is no workshop screen to measure; `open()`. `race.js` calls it in four places (open, close, draw, the workshop's `look`). The workshop screen passes its category's id to `look`, so choosing a category moves the camera to that group.
- **The hall made in code** is 14 x 10 m with a saddle roof (4.2 m at the eaves, 5.9 m at the ridge): a roller door 6.6 m wide in the right half of the sunset wall, a window beside it, three skylights; trusses, columns, a painted concrete floor (bay lines, wheel marks, a walkway, hazard stripes in the door, the cars' way and tyre marks, cherry petals blown in). In it: the scissor lift, the workbench with a vice and a pegboard of tools, a spray-can shelf, a clock, a sofa with a crate table, posters as plain coloured panels, a calendar, a tyre rack and a stack of tyres with rims, shelves with parts boxes, oil drums with a funnel, a compressor with its hose, a rolling tool chest with a radio, a spoiler on hooks, pennants, the lift's pump, an engine on a stand, a trolley jack, a stool, an oil pan, a fuse box with conduits, an extinguisher, a shelf of oil cans, helmets, a broom. Light: the pass's sun through the door, window and skylights (with its shadows), four strip lights, four work lamps, three paper lanterns in the door, a neon cherry blossom; three point lamps (warm over the car, pink at the neon, warm at the bench). Outside: a forecourt, the guard rail with lamps, two flags, the falling slope, cherry trees, pines, shrubs and rocks from the pass's own tree builder.
- **How it is joined to the pass.** The room stands 300 m above the pass's origin and is turned so that the door looks at the pass's sun; the camera sees 230 m, so neither place is drawn in the other, and the sky, the sun lamp and its shadow map are the pass's own. The car is not copied or changed: its root is put on the lift each frame after the cars are posed (levelled when it was parked on a slope), and its paint gets the room's light direction. Inside, the sky's light is turned down and the fill lamp dimmed (both put back on leaving); the sun's shadow box is drawn tight around the hall and its map is static. The sky's pink veil over the page (`#shade`) is thinned while the room is shown (`#game.room`).
- **The floor's mirror.** The scene is drawn once more from under the floor into the lower left quarter of the canvas at half size, copied into a texture, and laid over the floor by a small shader (stronger at a flat angle, weaker where the floor is worn). It is off in the low quality step, where the sun is dimmed too because nothing shades it.
- **The camera** turns around the car by drag or touch drag, comes nearer by wheel or pinch (0.55 to 1.45 of the framed distance), rises to 54 degrees, and never leaves a space of planes inside the walls (nine in the hall made in code, eight in the model). The whole car is framed exactly from its box, in the part of the screen the workshop screen leaves free (its `.ws-stage`): on an upright phone the car stands in the upper part, on a lying phone and a wide screen on the right. Where a wall stops the camera, the lens widens (at most 45 %). A view lifts the car when it helps (wheels 0.55 m, drivetrain 0.75 m). When nobody touches it for 2.5 s the camera sways a little; not with `prefers-reduced-motion`. A double click goes back to the whole car.
- **Numbers** (headless Chromium, software GL, 1280 x 720, one frame, `renderer.info`): the room with the R34 108 to 123 draw calls and 217 000 to 219 000 triangles, with the AE86 172 and 407 000, with the NSX 149 and 296 000; the pass at the start line with the R34 296 draw calls and 406 000 triangles. The room's figures hold both passes of a frame (the picture and the floor's mirror), so the cars count twice; the sun's shadow map is drawn only when the room opens. Frame time was not measured (no real GPU here).
- **Not there yet:** the right stick is not wired (`orbit()` is ready for `pad.js`); other people's cars are not shown in the room; the lift's arms do not show in every view because the car hides them.

## Menus

The player never leaves the game world to choose what to do: the page opens in the pass's own main menu, a layer over the live picture in the look of the HUD (`game/ui/menu.js`, `menu.css`). The world, the driving and the HUD are untouched; the HUD is only hidden while the menu is open.

**Screen flow**

- Page load → **main menu**: the title, who plays (top right: the signed-in name, a guest's name or "Guest"; the chip opens the account panel), the modes as cards, "Settings" and "Account" (a panel of the menu, see "Account in the game"), the version at the bottom (left out on a phone on its side, where six cards need the height). Behind it the car stands on the pass without the start smoke and the camera sways slowly; the menu puts the car where the cards are not (above them on an upright phone, on the right half on a phone on its side, right of the column on a wide screen).
- **Race** → the start line with the car picker and "press to start", exactly as the page opened before → the race → Esc or P → the pause panel, which has a **Main menu** button (so has the finish panel). Esc at the start line, or the pause button there on a phone, also leads back to the main menu.
- **Garage** → today's garage; closing it leads back to the main menu. The garage opened inside the race (key O, the pause panel) goes back to the race as before.
- **Settings** (inside the menu): sound level, language (German or English, through the page's `?lang=`, so the page loads again), steering help, picture quality (high, or low: fewer pixels and no shadows). The steering help and the quality are kept on the device (`sakura.assist`, `sakura.quality`); the pass may still lower the quality by itself on a slow device, as before.
- **Free drive** is the meeting place, the start lobby where everybody online sees each other (`meet.js`, see below). The **Practice ground** registers itself (`practice.js`, see below).
- Keys: arrows (or W A S D) choose, Enter starts, Esc goes back; no key reaches the game while the menu is open. Mouse and touch work the same entries; every target is at least 48 px high.

**Modes** (`game/sim/modes.js`, tested in `modes.test.mjs`): the one interface between the menu and the modules that own a mode. A module calls `register(id, { title, text, start, stop, available, order })` (`title` and `text` are a string or `{ de, en }`) and never edits the menu; the menu shows `list()` and calls `start(id)`; a mode calls `leave()` to go back to the main menu (its `stop` runs first); `current()` names the running mode, `watch(fn)` hears every change, `changed()` tells the menu that an `available` answer is different now. The menu registers `race` and `garage` itself and holds `free` and `practice` as placeholders. `setPlayer({ name, guest })` in `menu.js` sets the name shown top right; served by the app, the menu asks `/api/auth/me` for the name and the version.

`race.js` has one block for all of this, at its end: the hooks the menu needs (state, reset, garage, sound level, quality, and the menu's look at the car).

**Later:** these menus move onto base's game kit with a "Sakura" theme when it exists (step 5); the modes interface stays. Online races and lobbies become further cards of the Race flow (step 4).

Screenshots (made-up data): `docs/screenshots/sakura-menu-wide.png` (1440×900), `sakura-menu-landscape.png` (812×375), `sakura-menu-portrait.png` (375×812), `sakura-menu-portrait-390.png` (390×844).

## Account in the game

A player never sees a page of the app around the game: the address `/` opens the game, and the menu's **Konto** button and the chip top right open a panel of the menu (`game/ui/account.js`, `account.css`; menu.js treats it as one of its panels). The app's pages stay for what is not a player's business.

**The sign-in ways this app has** (found in `src/Drift/wwwroot/app.js`, `base/ui/auth.js`, `wwwroot/games/games.js`, `wwwroot/play/boot*.js`, `game/net/net.js`):

| Who | How | Doors the pages use |
| --- | --- | --- |
| Visitor without an account | nothing to sign in; a name kept on the device (`drift.name`), shown as "Name (Gast)" | `/api/open/sakura/ws?name=` |
| Game account | a name and a password; a new account needs a small puzzle (the worker `/games/pow.js`) and open legal pages | `GET /api/games/me`, `GET /api/games/challenge`, `POST /api/games/signup`, `/login`, `/logout`, `/password`, `/delete`, `GET /api/games/export` |
| Account of the app (base) | user name, password and the code of the authenticator (or a recovery code); made by the first setup or an invitation | `GET /api/auth/me`, `POST /api/auth/login`, `/logout`; setup `/api/setup/*`, invitation `/api/invite/*` |
| Central sign-in (hub) | a redirect the server begins, when an administrator switched it on; it comes back to `/` (or `/?hub_error=<code>`) | `POST /api/auth/hub/begin`, `GET /api/auth/hub/callback` |
| Guest of a link | the link's page `/g/` makes a guest session for a few hours | `POST /api/guest/join`, `GET /api/guest/me` |

**In the panel:** who plays (guest, or the name and the kind of account); for a guest the name the others see; sign in and sign out with a game account; a new game account (name, password twice, the puzzle; the legal pages open in a new tab); a game account's new password, also the forced one after a reset by the operator; "download my data"; sign in and out with an account of the app (three fields); the button of the central sign-in when it is switched on. The panel only asks the doors above (a test lists them); it writes no cryptography; a password lives in its field and in the body of the one request, and every password field is emptied after each answer. A refusal is shown in the panel's own words, chosen by the server's code, never in the server's (AUTH-08). An address the server names (the central sign-in, its sign-out) is followed only when it is http(s).

**Without a reload:** after a sign-in or sign-out the panel asks the doors who plays, `setPlayer` puts the name on the chip, and the pass's link (`net.js` `identify`, `PassLink.join`) joins again under the new identity; a result then goes where that player keeps it. `identify` now asks the games door too when the page was opened by the plain address and nobody of the app is signed in, so a game account is still itself after a reload (before, only `?from=games.html` did that). The lobby (`lobby.js`) decides which world the link is in and keeps who plays, so the panel hands it the new player (`playAs`): a sign-in leaves a private lobby and the link joins the public world of the place under the new identity.

**The central sign-in comes back into the game:** it returns to `/`, which opens the game. A failure returns to `/?hub_error=<code>`; `app.js` sends the code on into the game, whose panel opens with the fixed text for it.

**The app's page for somebody who is not signed in** no longer shows a card of its own: every address of the app's page leads into the game, except the first setup, an invitation link (`/#invite=…`) and the app's own sign-in form (`/#signin`).

**What stays on the app's pages** (old look, reached by a link in the panel or by its address): the first setup and invitations (`/`), the settings of an account of the app with its administration (`/#/settings`: password, authenticator, devices, history, people, guest links, game accounts, the central sign-in), deleting a game account (`/games/`, "Konto verwalten"), the guest link's page (`/g/`), the old garage of the app (`/#/`: car, colour, underglow, tuning, statistics; the pass has its own garage).

**The nickname:** a guest's name can be changed in the panel. A signed-in player is shown everywhere with the account's name (`Who.AccountName`, `GarageStore.DisplayName`): the garage's nickname is stored but shown nowhere, and a game account has no door for a new name. So the panel offers no nickname for accounts; that is a question for the owner (below).

**Keys and controller:** in a text field the keys are letters (W A S D, Space and the arrows left and right are not the menu's there); up and down move between the entries, Enter sends the form, Esc goes one step back. The controller moves through the panel like through the other panels; typing needs a keyboard (the system's own on a phone or console).

## Practice ground

A second place in the pass's picture: a flat paved ground of 144 x 206 m to train drifting, with the same sky, light, fog, trees, rails and HUD, the same car and physics, and no other cars. It is the mode `practice` of the main menu; `?mode=practice` opens it past the menu. F (the existing recover) puts the car back into the start box and stands everything knocked over up again.

![The practice ground from the start box, looking back at the pits](screenshots/sakura-practice.png)
![The whole ground from above](screenshots/sakura-practice-top.png)
![A drift on the start straight](screenshots/sakura-practice-drift.png)

**How the place and the physics are joined.** The physics (`dynamics.js`) drove on one fixed list of route samples. It now drives on a `ground` object `{ path, N, step, half, ends?, open? }`: the pass is the default, and `setGround()` swaps it. The practice ground is a straight, level line of samples (`flatGround` in `drills.js`) with walls 72 m to each side (`half`), two end walls (`ends`, the pass's own wall code turned a quarter) and `open: true`, which takes the lane term out of the steering aid, because an open ground has no lane to follow. No number of tyres, engine or steering changed: a recorded 14 s drive on the pass with the bots is equal to nine decimal places before and after, and after a visit to the ground (both tested in `drills.test.mjs`). `race.js` runs on a `site` (`frame`, `curvature`, `stream`, `park`, and for a mode `ground`, `reset`, `step`, `map`, `title`); `travel(site)` changes the place. The bots are taken out of the shared list while the mode runs and put back when it stops.

**What is on the ground** (`practice-ground.js` draws it from the pass's own parts and materials; no new assets):

- A marked **drift course** of 538 m: start straight, a long sweeper (radius 41 m), a long left (18 m), an S (11 m and 23 m), a hairpin (12 m), a box section with a second hairpin (12 m) and the last hairpin (11 m) back to the line. Edge lines, kerbs on the inside of the corners, arrows, a chequered line; nine outside **zones** (bars along the outside line) and seven inside **clips** (boxes with a cone); tyre walls and light barriers on the outside of the corners, cone stacks at the turn-in points, barrels at the zones.
- The **open pad** beside it: four posts with painted rings (5, 7.5, 10 and 15 m) for donuts, a built **figure eight** (two islands with kerb, tyre stack and pole, the eight painted round them), a **slalom** of six cones, ten pylons to bowl over.
- **Things fall**: cones, pylons, poles, tyres, barrels and barriers (390 pieces) are knocked over by the car's box, slide on with the car's speed, stop at the walls, and come back with F. Cheap rules in `drills.js` (a flag, a slide, a short fall), one instanced mesh per shape; they do not push back on the car.
- The edge: kerb, verge and the pass's guard rail with its lamps all round, a tyre wall at the far end, a ring of cherry trees, pines, bushes and rocks on a low bank, tall lamps, banners, and pits behind the start (two tents, tyre racks, barrels).

**Exercises** (the glass panel top right ticks them off; rules in `drills.js`, tested in node):

| Goal | Rule |
| --- | --- |
| Hold 20° for 5 s | a drift angle of 20° or more while moving (above 11 km/h) and not in a wall; a dip shorter than 0.3 s is forgiven |
| Two donuts at a post | the car turns twice round itself inside a post's ring while the rear slides |
| One clean figure eight | three quarters round one island one way, then round the other the other way, within 17 m of the islands, with what stands on them still standing (the line counts, sliding is not asked for) |
| Slalom without a cone | past all six cones on alternating sides, inside the lane, from either end, no cone down |
| Course: one lap | from the line round to the line, on the course; leaving it for 1.5 s or driving 8 m back behind the line ends the run; the lap time is shown |
| Course: zones and clips | 10 of the 16 marks in one lap: the rear in a zone, the nose at a clip, both only while sliding |

The goal was "hold 30°" at first; with the steering aid on, the cars hold 22 to 28° at full lock on the flat ground, so 20° is the angle a player can keep.

**Numbers** (headless Chromium with the software renderer, 1280x720): at the start box 219 draw calls and 349,000 triangles; while driving 205 to 243 calls and 319,000 to 384,000 triangles; at 812x375 252 calls and 379,000 triangles; the pass at its start line for comparison 228 to 354 calls and 435,000 to 466,000 triangles. Frame time was not measured (no real GPU in the check).

**Not checked:** not played by hand and not on a real phone (driven by scripted keys only); the touch controls on the ground; a whole lap driven in the browser (the lap rule is tested in node with a model line); other cars than the first.

## Meeting place

The start lobby (concept section 5): a paved car park of 60 x 90 m on the mountain beside the pass, in the pass's picture, with the same sky, light, fog, trees, rails, lamps and HUD and the same car and physics. It is the mode `free` ("Freie Fahrt") of the main menu and takes the card that waited for it; `?mode=free` opens it past the menu.

![In a bay of the viewpoint row](screenshots/sakura-meet.png)

**Where it lies.** West of the pass's start straight, 5 m above the start line and behind the ridge the pass draws on its left, at least 26 m from the middle of the road everywhere (tested), so nothing of the pass's own picture changes: the start picture and the first corner look as before. It has the direction of the pass at the start line, so the sun stands ahead and to the right of a car in its bay exactly as in the pass's start picture. From the pass one sees it for the last hundred metres of a lap, as a wooded terrace with lamps on the left. It is always in the scene (the people standing on it must not float for somebody on the pass), in four parts that are only drawn when the camera sees them, with the light trees while the player is not on it.

**What is on it** (`game/data/meet.json` says where, `meet-plan.js` reads it, `meet-place.js` draws it from the pass's own parts and materials; no new assets):

- **24 marked bays**: 16 in a row along the viewpoint edge, nose to the rail and the sunset, 8 along the east edge; a wheel stop each. Five of them hold **parked cars** of the car table (the bots of the race: standing, lights on, solid), so the place never looks dead; the other 19 are for players.
- A **drift square** of 32 m with a tall lamp post in its middle to circle, two painted rings (5 and 10 m) and tyre stacks at its corners.
- The **viewpoint**: the pass's guard rail with its lamps along the south edge, the land falling away behind it, benches and the place's name sign; tall lamps between the bays.
- A **garage front** (two roller doors, one half open with the light on) and a **roofed stand** (kiosk, counter, striped roof, lanterns) on the west edge, three **vending machines** beside them.
- An **island with a big cherry tree**, tyre stacks, a parking sign; cherry trees, pines, bushes, rocks and flowers on the banks round the place (the mountain in the west and north, a low bank towards the pass).
- The **gate** in the north edge with the sign "Zum Pass", its lane in a rock cutting that runs into a tunnel mouth, and beside it the **board** that lists what one can start from here.

**How the mode works** (`meet.js`; `race.js` has one import and one `attachMeet` line for it, and `introSmoke` no longer needs a rival):

- The place is a `site` like the practice ground: a flat ground (`flatGround`) whose walls hold the long sides and the south end; the north edge, the lane's sides and everything that stands on the place are solid boxes held by the cars' own contact rule (`contact.js`), so a touch pushes and turns the car as another car would.
- **Arriving:** the car is put into the first bay in arrival order that nobody stands in (the middle of the viewpoint row first; the others' cars of this world and the parked cars count as taken). The place is live at once, without a first key press as at the pass's start line, so the others are seen standing and driving from the first moment; the car stands with the handbrake on until the first touch of throttle or brake. F ("back to track") and R put the car back into its bay. The drift score runs as on the pass; the race position and the best lap are hidden.
- **The others** are the people of the same world of the pass's relay (16 a world, `remote.js`): the place has no socket of its own. A remote car on the place is drawn level on it. The nearest eight are drawn, as on the pass.
- **Leaving:** driving through the gate puts the car onto the pass's start line in free drive, still rolling: the pass without rivals and without laps, in the same world. The board at the gate offers the same as buttons when the car is near it and slow: Pass, Practice ground, Race (the menu's modes). Pause has "Main menu", as everywhere.
- **Signs of the lobby:** the horn (key B, a touch button) and a headlight flash (key L, a touch button). The page sends `{"t":"sign","k":"horn"}` or `"flash"` on the pass's socket; the hub passes on to the others of the room, and only them, `{"t":"sign","k":...,"id":<the sender's number in the world>}` (the word is one of the two and written by the hub, the number comes from the socket; tested in `PassTests`). A flash shows as the two lamps glowing and a soft fan of light on the ground ahead, twice within 0.65 s; a horn is heard within 90 m, quieter with distance. The horn's sound is `horn(level)` of `exhaust.js`.
- **A far jump:** the relay refuses a pose more than 64 m from the last one unless it is a respawn on the grid, and the bays are 70 to 110 m from the grid. So `net.js` joins the world again when the game puts the car more than 60 m away and not onto the grid: the first pose of a new socket may be anywhere (tested in `net.test.mjs`). Going out through the gate is a respawn on the grid, as a restart always was.

**Numbers** (headless Chromium with the software renderer, `renderer.info`, 1280x720 unless said; the pass is measured on the same build, with and without `meet.json`):

| Where | Draw calls | Triangles |
| --- | --- | --- |
| The pass's start picture without the place | 368 | 547,059 |
| The pass's start picture with the place in the scene | 381 | 566,205 |
| In a bay of the viewpoint row | 167 | 474,180 |
| The same on a lying phone (812x375) | 194 | 484,442 |
| The same on an upright phone (375x812) | 144 | 404,443 |
| Free drive on the pass, a few seconds after the gate | 173 | 288,047 |

So the place costs the pass 13 draw calls and 19,000 triangles (3.5 %) in its heaviest picture, and standing on the place is lighter than the pass's start.

![The gate and the board](screenshots/sakura-meet-gate.png)
![Garage front, stand and vending machines](screenshots/sakura-meet-stand.png)
![The whole place from above the viewpoint, the pass on the left](screenshots/sakura-meet-above.png)
![A headlight flash](screenshots/sakura-meet-flash.png)

**Tested in node:** the plan of the place (`game/sim/meet-plan.test.mjs`: bays, solid things, the gate, the way out), and the place as it is built (`tests/js/sakura-meet-place.test.mjs`: the builder runs beside a stand-in for the world, `tests/js/stubs/sakura-world.mjs`, and every point of every mesh, every plant and every lamp must be a real number; a painted line of no length once gave points that were none, and three.js complained at every load).

**Checked in the browser** (scripted keys, headless): landing in a bay beside the parked cars; driving across the place to the gate; the board's buttons appear near the gate, and "Rennen" starts the race with its rivals; through the gate the car is on the pass's start line in "Freie Fahrt" and drives on; the pass's start picture looks as before; the two touch buttons at 812x375 and 375x812 with a touch pointer; the own headlight flash; German and English.

**Not checked:** two browsers on the place together (the others' cars standing level on it, a horn heard, a flash seen) and the far jump against the real server; the horn by ear; a real phone and a real GPU; the place played by hand. Known limits: the nearest eight of the others are drawn, as on the pass; two people who arrive in the same moment can be given the same bay (the cars then push apart); the wheel stops are painted, a car rolls over them to the rail; the tyre stacks' shape is drawn here a second time because the practice ground keeps its own private.

## Gamepad and two players

Concept: [CONCEPT-GAME.md](CONCEPT-GAME.md) section 10. **No real controller was in the build agent's hands: everything below ran with made-up pads in a headless browser and in node tests. The owner has to try it with his controller.**

**Gamepad** (`game/sim/pad.js`: the mapping as pure functions, tested in `pad.test.mjs`; `padui.js`: the page side; `pad.css`: the signs). Any controller the browser gives the standard layout (the Gamepad API needs a secure page: `https` or `localhost`); a pad without it gets a toast "not recognised". The keyboard and the pad work together: the larger pedal wins, a moved stick is the steering. The world, the HUD and how the car answers the keyboard are unchanged.

| Controller (PlayStation / Xbox) | Does | Keyboard |
|---|---|---|
| Left stick | Steer. The stick's place is the wanted steering, without the keys' ramp: dead zone 8 %, curve 1.4 (half the stick is about 40 % of the lock) | A / D |
| R2 / RT | Throttle, analogue (rest under 5 % is no pedal) | W |
| L2 / LT | Brake, analogue; reverse when stopped | S |
| Cross / A | Handbrake | Space |
| Circle / B | Clutch | Shift |
| Triangle / Y | Automatic or manual gearbox | G |
| L1, R1 / LB, RB | Gear down, up; only while the gearbox is manual | Q / E |
| Right stick | Turn the camera round the car | Drag the mouse |
| R3 (press the right stick) | Reset the camera | C |
| Square / X | Back onto the road | F |
| Options / Menu | Pause; at the start line: back to the main menu | P / Esc |
| D-pad left, right | At the start line: choose the car | 1 – 0 |
| D-pad or left stick, Cross / A, Circle / B | Menus: move, confirm, back. Left and right change a slider or a list; in the garage R2 revs the engine | Arrows, Enter, Esc |

- A button that does what a key does **presses that key** (`KEYS` in `pad.js`), so pad and keyboard cannot drift apart. Only the analogue values and the camera stick go through hooks: `pads.drive(control)` once per physics step in `raceStep`, and one small block at the end of `race.js` (`pads.join`).
- **Menus:** the main menu, settings, the pause and finish panel and the garage are moved through by focus, as with the keyboard: a held direction steps at once, then after 0.36 s every 0.13 s.
- **Hot-plug:** a pad that comes or goes shows a glass toast ("Controller verbunden" / "Controller connected"); a pad that goes during a race pauses it. With one player the pad used last drives.
- **Hints by device:** `#game` carries `data-input` (`keys`, `touch` or `pad`, the device used last) and `data-pad` (`ps` or `xbox`, from the pad's name); the hint line at the start and the foot of the main menu show the fitting signs. The signs are drawn in CSS from letters and plain shapes, no picture files.
- **Rumble** (where the browser has `vibrationActuator` with `dual-rumble`): gentle on the light motor while the rear slides, one short push on the heavy motor at a hit. Settings → "Vibration" switches it off (`sakura.rumble` on the device).
- **Settings → Controls** shows this table in the game.

**Not done:** remapping of buttons; a steering wheel; the left stick as analogue input in the garage's steering test; touch controls and the pad are not shown together; the rumble on triggers (DualSense) is not used.
## Sound

Branch `feat/sound`. **Nobody has heard any of this**: it was built and measured in a headless browser with the audio muted. What the numbers can show (pitch, level, clicks, leaks) is shown below; whether an engine sounds good is the owner's ear.

**How it is made.** Your own engine: the car of the study (AE86 Black Limited) keeps its recorded loop (`view/sound.js`); the eleven real-model cars are made from the firing order (`sakura/voice.js`: the numbers, `sakura/voicegraph.js`: the Web Audio graph, `sakura/exhaust.js`: the mix per frame). An engine cycle is two crank turns, so two oscillators run at rpm / 120 with a table of 64 harmonics each (harmonic k = engine order k / 2), one table on load and one off load, crossfaded by the throttle; induction noise chopped at the firing frequency, a low-pass that opens with load and revs, a peak that rides above the firing frequency (the howl), a 15 Hz stutter at the limiter. Both the recorded and the made engine go through the pipe's colour, then with everything else into one limiter, and behind it the volume.

| Kind | Cars | Recipe |
| --- | --- | --- |
| inline four | S13, 180SX, Sileighty, Onevia, MX-5, M3 E30 | 2nd order and its octave, slow fall of the harmonics (buzzy), almost nothing between; MX-5 brighter, E30 harder |
| straight six | R34 | 3rd order, fast fall (smooth), nothing between, the strongest howl with the revs |
| V6 | 300ZX, NSX | 3rd order with the 1.5th and 4.5th mixed in (rough); NSX: a third of that, brighter, more howl |
| rotary | RX-7 | 2nd order with the slowest fall and nothing between on load (an even, bright buzz); off load and at idle the half orders come in (the lope) |
| flat six | 930 | 3rd order over half, first and 1.5th order (the burble) |
| V8 | no car of the garage now (the packed M3 had it) | 4th order with 2nd, 1st and 3rd |

The M3 E30 is a four in the car table (2.3 l), so it has the four's voice, not a six's.

**Parts.** `partsOf(r)` in `exhaust.js` is the one place that reads what is fitted: `{ turbo: 0 | 1 | 2, exhaust: 0 | 1 | 2 }` from `r.setup` (the workshop writes the same two figures). A turbo part whistles with the boost of the physics (the big one lower and breathier) and vents at a lift or a shift; the cars with a factory turbo (S13, 180SX, Sileighty, Onevia, R34, RX-7, 930, 300ZX) whistle quietly without a part, from a boost that exists only for the ear. A sport or straight pipe pops at a lift, the straight one also crackles on the overrun.

**Tyres, wind, hits.** The recorded squeal still follows the heat of the slide; on top `tyreMix` gives a dull scrub at small slip angles, a second squeal tone whose pitch falls as the angle grows, and a low howl far past the limit or with hard wheelspin, all weighted by wheel load. Wind grows with the square of the speed. A hit thuds by its closing speed (`r.thud`, set by `dynamics.js`).

**Other cars.** The nearest four of bots and other players (`nearestFour`), one oscillator and one filter each, with distance and side. Players' revs are guessed from their speed. They have no tyre sound.

**Hooks in `race.js`:** one line, `audioUpdate()` hands `online.link.remotes()` to `mixSound`. `exhaust.js` exports `horn(level)` for the meeting place.

### What was wrong with the sound as it was (each with its cause and its commit)

1. **The volume slider did next to nothing in its upper half, and the level pumped.** The slider set the gain in front of a limiter with a threshold of -22 dB and a ratio of 20; the engine alone sat about 10 dB above it, so more volume only pushed harder into the limiter, and every squeal, pop or hit pressed the engine down. Now the level in front of the limiter is fixed, the limiter is gentler (-14 dB, ratio 8, soft knee), and the slider (as loudness, squared) sits behind it.
2. **The garage kept sounding in a hidden tab.** Only a running race was paused on `visibilitychange`. Now the audio clock is suspended in pause, when muted and whenever the tab is hidden.
3. **The first press of the rev button started with a different engine and clicked.** Opening the garage with the mouse did not wake the audio; the first press of the button did, the recorded loops were still loading, a stand-in played and was cut off when they arrived. Now the first gesture anywhere wakes the audio, and a change of loops fades (item 4).
4. **A click when switching between the two recorded engines.** The playing loops were stopped at full level. They now fade out in a few milliseconds and their nodes are taken off the graph.
5. **The recorded loops ticked at every turn.** The manifests round the start of a loop to a millisecond and its length to a tenth, so the cut is up to a few samples off and the last sample does not lead into the first (measured: a step at the seam of up to 2.5 times the largest step inside the loop, V8 off-load at 4600 rpm). `seamless()` fades the end of each loop into what stands before its start in the file.
6. **Every real-model car had one of two voices at the wrong pitch.** Eleven cars played the AE86 or the V8 recording, pitched by a factor per car (0.69 to 1.06), so a four sounded 12 % below the revs on the dial and a six was a slowed V8. They now have the voices above, at the revs shown.
7. **Wheelspin from a standstill was silent.** The tyre sound was scaled by the car's speed. The made layers take the slip ratio without it.
8. **A hit could thud again after a pause, and every hit sounded alike.** The thud was triggered by the hit timer rising and scaled by the car's speed; the timer memory was cleared in pause. It is now triggered once per hit by its closing speed.
9. **The two layers of the AE86 recording are out of tune with each other** (see the numbers). Not fixed in the files; see below.

Still as it was: the two recorded cars crossfade between loops recorded at different revs, whose phases do not match (a slight flanging while the revs cross from one loop to the next); a phone that cannot decode Ogg Opus plays a made stand-in for the two recorded cars and the made squeal.

### Numbers

`game/lab-voice.html` renders every voice without a loudspeaker and measures it (with `?report` it posts the numbers to its own server, for a headless run). Measured on 14 December in headless Chromium, through the stock pipe and the limiter, at full volume (the default slider of 56 % is 10 dB below):

| Car | Kind | Firing order | Strongest line at idle / 3000 / 6000 rpm (order) | Peak idle / 3000 / 6000 | Peak in the sweep | Largest step in the sweep / steady at 6000 |
| --- | --- | --- | --- | --- | --- | --- |
| S13, 180SX, Sileighty, Onevia | four | 2 | 2.04 / 1.99 / 2.01 | 0.12 / 0.28 / 0.28 | 0.31 | 0.060 / 0.042 |
| MX-5 | four | 2 | 2.04 / 1.99 / 2.01 | 0.11 / 0.26 / 0.26 | 0.29 | 0.054 / 0.038 |
| M3 E30 | four | 2 | 2.04 / 1.99 / 2.01 | 0.12 / 0.28 / 0.28 | 0.31 | 0.060 / 0.041 |
| R34 | six | 3 | 2.97 / 2.99 / 3.00 | 0.07 / 0.25 / 0.29 | 0.33 | 0.047 / 0.033 |
| RX-7 | rotary | 2 | 2.04 / 1.99 / 2.01 | 0.09 / 0.26 / 0.25 | 0.28 | 0.071 / 0.048 |
| 930 | flat six | 3 | 2.97 / 2.99 / 3.00 | 0.06 / 0.28 / 0.26 | 0.29 | 0.051 / 0.036 |
| NSX | V6 | 3 | 2.97 / 2.99 / 3.00 | 0.07 / 0.25 / 0.29 | 0.32 | 0.068 / 0.047 |
| 300ZX | V6 | 3 | 2.97 / 2.99 / 3.00 | 0.07 / 0.27 / 0.29 | 0.31 | 0.057 / 0.040 |

- The strongest line is the firing order for every car at all three points (the small deviations are the width of an FFT bin). No sample is NaN; the mean (DC) is at most 0.0009; nothing comes near clipping (1.0).
- The sweep runs up through the revs with two gear changes and into the limiter. Its largest step between two samples is at most 1.5 times that of the steady tone at 6000 rpm; a click would be several times that.
- The cheap voice of another car at 4000 rpm and full nearness peaks at 0.07 to 0.08, with the firing order as its strongest line (V8: 4.00). Tyres at the limit, wind at 40 m/s and a turbo at full boost together, without an engine, peak at 0.11.
- Recorded loops, step at the seam before and after `seamless()`, against the largest step inside the loop: V8 off load 4600 rpm 0.123 -> 0.045 (inside 0.048), V8 on load 3650 rpm 0.078 -> 0.022 (0.055), V8 off load 1900 rpm 0.078 -> 0.023 (0.031), AE86 off load 6300 rpm 0.027 -> 0.011 (0.030). Before, seven of the twelve V8 loops stepped harder at the seam than anywhere inside; now none of the 22 loops does.
- Tuning of the AE86 recording (an estimate from the spectrum, 1.00 = the revs on its label): on load 0.98 / 1.00 / 1.00 / 1.00 / 1.00 at 1500 / 2600 / 3800 / 5000 / 6300 rpm, off load 0.98 / 0.95 / 1.04 / 1.07 / 1.00. Between 2600 and 5000 rpm the off-load layer is 4 to 7 % away from the on-load layer, so at part throttle, where both play, two pitches are heard. Left as it is: the fix is a new cut of the recording (`tools/sound/work.js`), judged by ear.
- Node tests: `voice.test.mjs` (the numbers), `voicegraph.test.mjs` (a fake AudioContext: the graph is made once, 600 frames with car switches and other cars coming and going create no node, a blow-off and the horn take their nodes apart when they end, every source reaches the output), `sound.test.mjs` (the seam).

**Not checked:** the sound by ear, by anybody; a phone; the levels of the two recorded cars through the new limiter (their loops are not part of the offline render); the split screen (the sound follows the first car only).

**Two players at one screen** (`game/app/coop.js`, `coop.css`; the parts without a page in `split.js`, tested in `split.test.mjs`). The mode "Zu zweit / Two players" is a card of the main menu (`register('duo', ...)`); it is only registered on a device whose screen is big enough (never on a phone), and the card says what is missing: a window of at least 960 x 400 px (stacked: 480 x 960) and one controller. Player 1 has the keyboard or the first pad, player 2 the next pad.

- **Flow:** the card → both cars stand side by side at the line, each picture shows its car picker and "Player n · ready?" → each picks a car with their own device (pad: d-pad or stick left and right; keyboard: A / D), up and down choose "Race · 3 laps" or "Free drive", Triangle / Y (key G) switches the five bot cars on (off by default), Cross / A (Enter) says ready → a count 3, 2, 1 → driving. Pause (either player) opens the pass's own pause panel; "Restart" leads back to the start screen. The race ends when the first player has finished three laps: the finish panel names the winner, the time, how far the other was behind, and both drift scores. A free drive has no end. Nothing of this is sent to the server.
- **The second car** is one more entry of the pass's `enemies`, marked `human`: `dynamics.js` gives it the player's physics (steering help, reverse, its own gearbox in `r.own`, hits told to `r.onHit`) instead of a bot's, and `raceStep` asks its `drive()` instead of the bot pilot. Contact between the two is the pass's own car-to-car contact; smoke, tyre marks, the sound of the other car and the dots of the map come along because it is in that list. The model may be the one player 1 drives (`vehicle(index, detail, copy)` in `fleet.js` gives a second copy).
- **The place** is the pass with coop's own start, laps and lap title: a `site` handed to `travel()`, as the practice ground is one.
- **The second picture:** one renderer, two viewports with scissor. Each picture is drawn by the pass's own camera, smoke, petal, HUD and map code (`hooks.view`). For the second picture the two cars trade what they are doing for the length of that call (`hooks.seat` in `race.js`, `trade()` in `split.js`), together with the numbers the camera and HUD read (camera angles, score, lap, place, the map's canvas). The second HUD is the first one's markup, cloned once into a `.seat` container together with the shade and the sun's glow; while the second picture is drawn, `$()` looks ids up in that copy first (`within()` in `world.js`). So there is one HUD code and one camera code. Smoke, tyre marks and petals exist once in the world; the smoke grows older once per frame, not once per picture.
- **Edits in shared files**, all small: `race.js` (three imports, `r.human` in four lines of the race step and the smoke, `duo.sees` in `showCars`, the place as "n / cars" instead of "n / 6", `ctx` as `let`, three lines at the top of `draw`, the hook block `duo.join` at the end), `dynamics.js` (`isBot`, `own`), `world.js` (`$` and `within`), `dome.js` (one line), `fleet.js` (`copy`).

![Two players at one screen: each picture with its own camera and HUD](screenshots/sakura-coop.png)

The picture is from headless Chromium at 1920 x 1080 with two made-up controllers (no real one was connected): player 1 in the AE86 on the left, player 2 in the S13 on the right, a few seconds after the start.

**Cost of the second picture** (headless Chromium with the software renderer, window 1920 x 1080, a busy machine, made-up pads, a scripted drive; `renderer.info` summed over one frame, shadow pass included):

| | draw calls | triangles | the page's own work per frame (median) |
|---|---|---|---|
| one picture (race with the five bots) | 105 to 145 | 280,000 to 360,000 | about 8 ms |
| two pictures (two cars, no bots) | 350 to 640 | 600,000 to 930,000 | about 14 ms |

The time is the main thread's work for a frame (physics, both cameras and HUDs, the commands to the renderer), not the drawing itself: the software renderer draws elsewhere and says nothing about a graphics card, so a real frame time on the owner's PC is not known. Smoke moves the draw calls most (every puff is drawn once per picture). Nothing was lowered for two pictures: each picture has half the pixels, so the pixel work stays about the same; what doubles is the geometry and the shadow pass (one per picture, because the sun's shadow follows each car). If it stutters on a real machine, the first candidates are the second shadow pass (one shadow map around both cars while they are near each other) and fewer smoke puffs per car; single player stays as it is either way.

**Not done:** player 2 on the keyboard (two people at one keyboard); more than two players; the garage and tuning inside the mode (each car drives with the tune stored for its model); a tandem or battle score between the two; the race does not wait for the second car to finish; the best lap is not kept per player; each player hears the mix of player 1 (one sound for both pictures); the mouse turns only the first picture's camera; going online together (the second player as a guest of the first one's account) comes later (CONCEPT-GAME.md section 10). Cleaner than trading the two cars would be one object per player for everything `race.js` keeps in loose variables: that is a larger change of a file many branches edit, so it waits until the file is quiet.

## Online contact

Contact between people on the pass (`game/sim/netcontact.js`; the owner's word after playing it online: the contact "is still crap").

### What was measured (before)

Measured with the rig (`game/net/netrig.mjs`, run by `netcontact.test.mjs`): two pages of the pass in one process, each with the pass's own physics and the real link (`net.js`, `world.js`, the real frames), a relay like drift's between them (the newest pose of each, a snapshot 15 times a second) and a wire with a delay each way of 50, 120 and 250 ms plus up to 30 % jitter.

- **How often poses go out:** 15 a second while the car moves, 2 a second standing, none in a hidden tab; the relay sends everybody the newest pose of each other car 15 times a second. A pose carries place, heading, forward speed, slip angle, steering and flags: the speed over the ground follows from it, the turn rate does not.
- **How the others were drawn:** 140 ms behind the relay's clock, a Hermite curve between the two snapshots around that moment, at most 250 ms driven on when a snapshot is late. Nothing looked ahead.
- **How old the picture was:** the 140 ms, plus the way up of the other page, the relay's wait for its next snapshot (0 to 66 ms) and the way down. The picture of a car at 35 m/s was **10 m** behind the real car at 50 ms, **18 m** at 120 ms, **29 m** at 250 ms; at 20 m/s 6, 11 and 17 m.
- **What happened on contact:** nothing. The contact loop of `dynamics.js` knew the page's own car and the bots; the cars of other people were pictures only (`remote.js` drew them, nothing asked where they are). In all nine cases of the rig the cars drove **through each other to the full depth** (1.3 to 1.7 m, half a car's width and more), nobody was pushed, nobody felt a hit. So the cause was none of pushing twice, late pushes or jitter: there was no contact between people at all, and had the picture been made solid as it was, a car would have been hit 6 to 29 m behind where its driver sees it.

### How it works now

Every page stays the only authority over its own car; the server computes no physics and no frame changed.

1. **A body where the car is now.** Each other car nearer than 60 m is a body on this page: its newest pose driven on by its age and by the way over the wire (`lead`), along its speed, at most 0.7 s. The nose turns on at the turn rate (the difference of the headings of the last three poses, no pose carries it); the way the car goes turns with it, but never faster than tyres can bend it (10 m/s2 across), so a rough rate turns the picture and does not throw it sideways. The way over the wire is measured: with somebody else in the world the link asks the server "what is my room" every 4 s (a message the hub already answers at once) and takes the quickest of the last five answers plus half a relay tick. Nobody tells a page the other one's way up, so its own way stands for both.
2. **The pass's own contact rule, with both weights.** The own car and a body meet in the contact loop of `dynamics.js` by `resolveContact` (the size and weight of the other car are its model's stock build). The own car keeps its share. The body's share is this page's guess of what the other page does to its own car at the same moment, by the same rule against its picture of us. Nobody is a wall and nobody is pushed twice.
3. **After a hit the body drives on alone** (`hold`, twice the lead plus 0.1 s) by what the hit gave it, until the other page's answer can be here; the other car's impact flag in a pose ends the wait early. Then it follows the wire again at no more than 15 m/s: a correction is a slide, never a jump.
4. **A hit only one page felt.** The two pictures are never the same, so at a small closing speed one page can feel a hit a moment before the other would. When a car beside us says "I was just hit" (the impact flag, new in a pose) and this page felt nothing, the own car takes its side of that hit once: what the other car won along the line between the two, by the weights.
5. **Drawn where it can be touched.** Nearer than 35 m a car is drawn at its body, further than 55 m at the old smooth picture, mixed in between.
6. **Ghost mode** (the owner's decision: contact always on, a ghost after accidents). A page decides it for its own car and says so in a free bit of the pose's flags (bit 5, value 32; the relay passes flags on untouched, the frame is the same). A ghost touches nobody and is drawn pale and half transparent, on its own page too. A car is a ghost: for 3 s after a hit at 8 m/s closing or more; while it stands in the road (under 1.5 m/s for 2.5 s), stands across it (more than 40 degrees off, under 4 m/s, for 0.8 s) or drives against the road (1.2 s), and 1.5 s longer; while nobody drives it (start picture, pause, garage). It never becomes solid inside another car: its own page waits until it is clear, and every other page waits as well, also for a car that just arrived or was put somewhere else (a restart, back to track). On the meeting place the standing rules do not apply (a parked car is solid).

### Numbers (the rig, after)

| delay each way | case | deepest on a page's screen | deepest in truth | picture off the real car | hits over 1 m/s felt per page | speed taken / given (m/s) |
|---|---|---|---|---|---|---|
| 50 ms | 5 m/s from behind | 0 m | 0 m | 0.7 m | 1 / 1 | -2.7 / +3.5 |
| 50 ms | 20 m/s from behind | 0 m | 0 m | 1.2 m | 1 / 1 | -9.7 / +9.8 |
| 50 ms | 20 m/s head-on | 0 m | 0 m | 0.4 m | 1 / 1 | -10.8 / +10.8 |
| 50 ms | rubbing side by side for 5 s | 0 m | 0.1 m | 0.7 m | 1 / 3 | -1.4 / +1.4 |
| 120 ms | 5 m/s from behind | 0 m | 0 m | 1.3 m | 1 / 1 | -2.7 / +2.8 |
| 120 ms | 20 m/s from behind | 0 m | 0 m | 2.3 m | 1 / 1 | -9.7 / +9.9 |
| 120 ms | 20 m/s head-on | 0 m | 0 m | 0.7 m | 1 / 1 | -10.8 / +10.9 |
| 120 ms | rubbing side by side for 5 s | 0 m | 0.2 m | 1.4 m | 4 / 6 | -1.7 / +1.6 |
| 250 ms | 5 m/s from behind | 0 m | 0.5 m | 1.3 m | 1 / 1 | -2.6 / +3.1 |
| 250 ms | 20 m/s from behind | 0 m | 0 m | 0.8 m | 1 / 1 | -9.8 / +8.2 |
| 250 ms | 20 m/s head-on | 0 m | 0.3 m | 0.5 m | 1 / 1 | -10.8 / +10.9 |
| 250 ms | rubbing side by side for 5 s | 0 m | 0.4 m | 0.8 m | 0 / 3 | 0 / +1.2 |

The share of a hit between two equal cars is 1.065 x closing / 2: 2.7 m/s at 5, 10.7 at 20. "In truth" is both real cars at the same moment, which no page ever sees. The largest step of a drawn body in one picture beyond its own driving was 0.33 m. Side by side the two cars drive lanes 2.5 m apart through the bends at 20 m/s and really touch (without contact code they are 0.6 m in one another); no rub was harder than 2.7 m/s. Before the turn of a pose was limited to what tyres can do (step 1), the same rub gave hits of up to 8 m/s at 250 ms: a rough turn rate, driven on for 0.6 s, had sent the picture sideways into the car.

### Tests (`node --test game/net/netcontact.test.mjs`)

The nine hits above (never deeper than 5 cm on a screen, 0.2 m in truth up to 120 ms and 0.6 m at 250 ms; one hit per page; each car between 0.7 and 1.4 of its share; no step over 0.4 m), the rub side by side (no hit over 4 m/s, nobody a ghost, both still at speed), the same hits without the contact code (the cars drive through: the "before"), a light car against a heavy one, ghost mode starting and ending on both pages at the three delays, no ghost after a light hit, the ghost rules one by one, a car appearing inside another, the flag in the pose, a hit only the other page felt.

### Not done, not checked

- **Not played by two people on two devices**, and not looked at in a browser: the feel on a real wire is the owner's to judge. The rig's cars drive straight; a hit in the middle of a drift (the picture of a sliding car driven on for half a second) is not measured.
- The time to the server and back is measured with the room question; that the hub answers it at once is read from `PassHub.cs`, not measured on the deployed server.
- The other car's weight is its model's stock build: a car built much lighter or heavier in the workshop takes or gives a little too much.
- Bots are not sent over the wire, so another person's car goes through this page's bots. The second player of a split screen meets the others, but has no ghost mode of its own.
- The server does not check contact or the ghost bit: a changed page can call itself a ghost for ever (it then touches nobody, which harms nobody), or ignore contact.
- The lobby's owner removing a player (CONCEPT-GAME.md section 5) is not part of this.
## Public or private

The owner's words (14 December 2026): "Mach halt easy privat oder öffentlich überall", and he expected to see others on the practice ground too. So everywhere a player drives there is one choice, and it is the same one everywhere:

- **Public:** everybody who is at this place sees each other.
- **Private:** only the people with my link or my code, at whichever place they are.

**One world per place and visibility.** The places are the pass (the race, the start line, the garage and the main menu: `pass`), the meeting place (the mode `free`: `meet`) and the practice ground (`practice`). They overlap on the map (the practice ground lies on the pass's start grid, the meeting place leads onto the pass through its gate), so nobody may be drawn at one place who drives at another. Each is therefore a world of its own on the pass's relay:

| | pass | meeting place | practice ground |
|---|---|---|---|
| public | the relay's public worlds (as before) | `place:meet:0..3` | `place:practice:0..3` |
| private lobby | `room:<id>` (as before) | `room:<id>:meet` | `room:<id>:practice` |
| a guest link's world | `<link>` (as before) | `<link>:meet` | `<link>:practice` |

A private lobby stays **one room with one code** over all three places: its size counts everybody in it wherever they drive, its code and link do not change when somebody changes the place, and its members are told who of the room is where ("Ben, on the practice ground"). Changing the place is a new socket to the same room with another `?place=`.

**What the server needs** (built, `PassEndpoint.cs`, `PassHub.cs`, `PassRooms.cs`; no migration, the rooms' table is unchanged):

- The pass's sockets read `?place=meet|practice` (anything else is the pass) and make the world key from it (`PassHub.KeyOf`); a key is only ever made on the server from the two words and a checked room or link. A public meeting place or practice ground has up to 4 worlds of 16; the first with room is taken.
- **The relay class and every frame layout are unchanged.** A place is a world key, which the relay already had; the relay's options go from 40 to 120 worlds (the world number is one byte of `WELCOME`).
- The hub counts a private lobby over its places (`PassHub.Count("room:<id>")`), so "full" is one number, and its `room` message (a JSON text, not a relay frame) gets four more fields after the old ones: `place`, `names` (who drives in this world), `all` (everybody of the room or link at any place) and `away` (`[{name, place}]`, the ones elsewhere; always empty for a public place). A join or leave is told to the room's other places too.
- **Everybody with the code comes in**, also a guest of a link and a visitor without an account (this answers question 3 of [PLAN-SAKURA-ONLINE.md](PLAN-SAKURA-ONLINE.md) with "yes"): their sockets take `?room=<id>` now, and `POST /api/open/sakura/rooms/join {code}` is their door by code, with the same limit of 10 tries a minute per address. Making, listing and ending a room stay with an account (3 live rooms a person).
- No race starts from the practice ground (`race.start` is not answered there): the grid lies under it.

**On the page** (`game/ui/lobby.js` with `lobby.css`; the only edits elsewhere are one line each in `menu.js`, `race.js`, `practice.js` and `sakura.html`): a button in the main menu and in the pause panel shows the choice ("Öffentlich · 3" or "Privat · K7QM2P · 2") and opens a small panel: the switch Public / Private; private shows the code, "copy link" (`sakura.html#room=<code>`: in the fragment, so no server log sees it; `?room=<code>` is read too), a field for a friend's code and who is in the room. Opening the game with the link joins that room. The choice and the code are kept on the device (`sakura.lobby`), so the next visit is in the same room while it lives. `lobby.js` owns where the link's socket goes: it follows the running mode (`modes.js`) and puts the pass's link into the world of the place and the choice. The practice ground stays apart (nothing drawn, nothing sent) until the server has said that this socket is on the practice ground, so an older server or a slow change never mixes it into the pass.

**Not in it:** a visitor without an account cannot make a room, only enter one; the room has no host rights (nobody can remove somebody); a room's race from the meeting place puts its racers on the pass's grid as on the pass.

## Open for the owner

- The panorama covers about a third of the circle; a 360-degree sky (made with the same tool), drift's 3D far land behind it, or a route that mostly faces the sun.
- Real brand names and logos on the cars (Toyota, BMW) before the game goes public beyond the family.
- Which car is the first car of a new player.
- The account in the game: a signed-in player is shown with the account's name; the garage's nickname is stored but shown nowhere, and a game account cannot be renamed (the plan in ACCOUNTS-GAMES.md section 5 says once in 30 days, no door exists). Show the nickname again, build the rename, or leave it. And whether deleting a game account and the settings of an account of the app (password, authenticator, devices) should move into the game's panel too.
- The workshop: every part is free. Whether parts cost credits earned by driving, are unlocked by level, or stay free; and whether a board separates built cars from stock ones.

## Car look

The cars' materials are decided when a car is loaded; the model files stay as their authors made them (nothing in `game/assets/cars/real/` is changed).

- **Paint:** every paint of the twelve cars (materials named `paint__…` and `body_paint2` on the eleven whole models, the two paints of the AE86) is a material of the owner's paint module (`game/kit/materials/drift-materials.js`, unchanged): `metallic` or `pearl` per car (`paints` in `carlook.js`), in the car's own colour, with the module's clear coat. One material per car and colour: `car.paint` (also first in `car.shiny`), which the tuning parts take; it must never be cloned (the module's shader is lost). The cars one does not drive (`vehicle(i, false)`) get a plain stand-in without the second gloss layer.
- **What a car mirrors:** one small cube per place, made in code by `surroundings()` in `carshine.js` (the pass: dark road and hills, a bright band of evening sky, warm towards the sun and cool away from it, the sun as a hot spot; the hall: dark roof with strips of warm light). It is set on the cars' materials only. `ambience('room' | 'pass')` switches it (called by `race.js` when the workshop opens and closes); a place with its own light calls `ambience({ env, level })` with its PMREM cube, and a `scene.environment` is taken when there is one.
- **Every other material** gets a kind from its name, its figures and where its faces lie (`kinds` in `carlook.js`, tested against the real files): glass, lenses, head and tail lamps, the lit reflector behind a lens, chrome, rims, tyres, discs, trim. Glass and lenses are dark and glossy with the reflection laid over in full, no refraction (it would draw the world twice). Tail lamps are in `car.lamps` and follow the brake as before.
- **Found without names:** the MX-5 and the 300ZX have one lamp picture for all lamps: its faces behind the rear axle are cut out as the tail lamps (`cut` in `fleet.js`). The RX-7's windows are an opaque black shared with the trim in the file: the faces of the cabin are cut out as glass.
- **On the ground:** every car's meshes cast and take the sun's shadow; under the body lies a soft dark box and under each tyre a dark patch (`settle` in `carshine.js`); the tail lamps throw a red light on the road that follows the brake.
- **Looked at** (15 December, headless Chromium with SwiftShader, 1280x720): RX-7 and R34 in the workshop and on the pass, front and rear quarter, against the state before. The last change of figures (darker pearl paint, calmer glass, redder tail lens, weaker hall reflections) was made after those pictures and has not been looked at. The other ten cars, a phone, and the pass's pack light (`?light=pack`) were not looked at.
- **Numbers** (the start of a race with six cars, same run before and after): 308 draw calls and 383 000 triangles before, 474 and 601 000 after (the cars are now drawn into the sun's shadow map as well, and `dev` moved in between); the time from frame to frame stayed at the display's 16.7 ms in this headless run, so it says nothing about a phone: that is not measured.
