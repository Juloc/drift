# Plan: the Sakura pass becomes drift's game

Decision: the look route of 13 December (`DECISIONS.md`); the owner's verdict of 14 December: the picture and the technique of the Sakura pass are far better than drift's own, and it shall become a real game. The concept for games on base is [CONCEPT-GAMES.md](CONCEPT-GAMES.md).

**The owner's rule of 14 December: the game is exactly the Sakura pass as built in the study.** Its look, world, cars, physics, camera, effects, HUD and garage are kept as they are; nothing of drift's old game page (its world, cars, look or driving) is carried over or mixed in. What drift keeps is only what the pass does not have: the server (accounts, guests, the relay, races, boards).

## Where it stands

- The pass runs inside drift from its own sources: the page `game/sakura.html` (`/play/sakura.html`; the old address `/play/sakura/` leads there) and the plain ES modules in `game/sakura/` (`race.js` is the entry), ported by the study's author. No bundle and no build step; three.js is the vendored one, and cars, sounds, the panorama and the credits come from `game/assets/` and `game/data/credits.json` (listed in `ASSETS.md`). No inline code, so it runs under the app's content policy.
- It shares three small files with the rest of the game: `view/steering.js` and `view/steering.css` (the keyboard steering settings), `view/speed.js`, and it plays its engines through `view/sound.js`. The port's changes to `sim/keys.js` (stored steering rates, the reverse rate carried through the centre), `view/camera.js` (the chase lens opens with speed) and `view/sound.js` are taken over.
- **Step 1 is done** by the author's port. Not measured yet: frame time, draw calls and triangles on the phone tier and wide. Not taken over from the port, because they change the old game page and not the pass: the old page opening the pass by default, the pass as a card in the mode picker, the steering panel in the lobby, and the removal of `lab-mock`.
- **The garage has thirteen cars, all from whole models.** The two packed cars of the study (AE86 Black Limited, BMW M3 E96) are unchanged; the eleven others (Silvia S13, Skyline R34 GT-R, RX-7 FD, MX-5 NA, 180SX, 911 Turbo 930, Sileighty, Onevia, BMW M3 E30, Honda NSX, Fairlady 300ZX Z32) are the downloads imported whole by `tools/cars` (`game/assets/cars/real/<key>.glb`, listed in `ASSETS.md`), exactly as their authors made them: every mesh, material, texture and wheel of the file is kept and nothing is reduced or repainted. The pass adds three things only: the reflections of its own sky on these materials (one small cube made once from the sky picture, set on the cars' materials and never as the scene's environment, so the world and the two packed cars are drawn as before), its paint shader in the model's own paint colour where the paint has no texture, and a glow on the lamps the import named (`light_rear`, `light_front`), in the lamp's own picture. Glass keeps the author's tint and transparency but not the refraction, which would draw the whole world twice in every frame. The study's reduced cars (S14, RX-7 FC, AE86 Trueno, S15 test) are no longer in the pass; their files stay for the old game page until step 7.
- **One car table:** `game/sakura/cars.js` holds every figure of a car (name, file, mass, weight split, power, torque, gearing, sound, engine drawing, body size, exhaust); nothing else is keyed by a car's number. Wheelbase, track and wheel radius come from the wheel nodes of the loaded model. E30, NSX and 300ZX are set from the real cars by the factors of the R34 row; the four S-chassis cars start from the old S14 row. The six models under CC BY-NC 4.0 carry `licence: 'by-nc'`, and `nonCommercial` in the same file takes them out of the garage in one place.
- Open in the garage: a saved car choice and saved tuning are kept by the car's place in the garage: the kept cars have their old places, and the choice of a removed car lands on the car that took its place (S14 on the S13, RX-7 FC on the 180SX, AE86 Trueno on the Sileighty, S15 test on the Onevia); the number keys 1 to 0 reach the first ten cars only; the brake calipers of the whole models turn with the wheels; the E30 is heavy (272 000 triangles, the others 25 000 to 100 000); the six cars of the grid are 184 draw calls and 275 000 triangles when all are in view (measured in a frame after the start, shadow pass included: 290 to 320 draw calls and 370 000 to 380 000 triangles, against 260 to 290 and 273 000 to 285 000 with the reduced cars); frame time on a phone is not measured.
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
- **Free drive** is the meeting place, the start lobby where everybody online sees each other (`meet.js`, see below). The **Practice ground** registers itself (`practice.js`, see below).
- Keys: arrows (or W A S D) choose, Enter starts, Esc goes back; no key reaches the game while the menu is open. Mouse and touch work the same entries; every target is at least 48 px high.

**Modes** (`game/sakura/modes.js`, tested in `modes.test.mjs`): the one interface between the menu and the modules that own a mode. A module calls `register(id, { title, text, start, stop, available, order })` (`title` and `text` are a string or `{ de, en }`) and never edits the menu; the menu shows `list()` and calls `start(id)`; a mode calls `leave()` to go back to the main menu (its `stop` runs first); `current()` names the running mode, `watch(fn)` hears every change, `changed()` tells the menu that an `available` answer is different now. The menu registers `race` and `garage` itself and holds `free` and `practice` as placeholders. `setPlayer({ name, guest })` in `menu.js` sets the name shown top right; served by the app, the menu asks `/api/auth/me` for the name and the version.

`race.js` has one block for all of this, at its end: the hooks the menu needs (state, reset, garage, sound level, quality, and the menu's look at the car).

**Later:** these menus move onto base's game kit with a "Sakura" theme when it exists (step 5); the modes interface stays. Online races and lobbies become further cards of the Race flow (step 4).

Screenshots (made-up data): `docs/screenshots/sakura-menu-wide.png` (1440×900), `sakura-menu-landscape.png` (812×375), `sakura-menu-portrait.png` (375×812), `sakura-menu-portrait-390.png` (390×844).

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

**What is on it** (`game/sakura/meet.json` says where, `meet-plan.js` reads it, `meet-place.js` draws it from the pass's own parts and materials; no new assets):

- **24 marked bays**: 16 in a row along the viewpoint edge, nose to the rail and the sunset, 8 along the east edge; a wheel stop each. Five of them hold **parked cars** of the car table (the bots of the race: standing, lights on, solid), so the place never looks dead; the other 19 are for players.
- A **drift square** of 32 m with a tall lamp post in its middle to circle, two painted rings (5 and 10 m) and tyre stacks at its corners.
- The **viewpoint**: the pass's guard rail with its lamps along the south edge, the land falling away behind it, benches and the place's name sign; tall lamps between the bays.
- A **garage front** (two roller doors, one half open with the light on) and a **roofed stand** (kiosk, counter, striped roof, lanterns) on the west edge, three **vending machines** beside them.
- An **island with a big cherry tree**, tyre stacks, a parking sign; cherry trees, pines, bushes, rocks and flowers on the banks round the place (the mountain in the west and north, a low bank towards the pass).
- The **gate** in the north edge with the sign "Zum Pass", its lane in a rock cutting that runs into a tunnel mouth, and beside it the **board** that lists what one can start from here.

**How the mode works** (`meet.js`; `race.js` has one import and one `attachMeet` line for it, and `introSmoke` no longer needs a rival):

- The place is a `site` like the practice ground: a flat ground (`flatGround`) whose walls hold the long sides and the south end; the north edge, the lane's sides and everything that stands on the place are solid boxes held by the cars' own contact rule (`contact.js`), so a touch pushes and turns the car as another car would.
- **Arriving:** the car is put into the first bay in arrival order that nobody stands in (the middle of the viewpoint row first; the others' cars of this world and the parked cars count as taken). F ("back to track") and R put it back into its bay. The drift score runs as on the pass; the race position and the best lap are hidden.
- **The others** are the people of the same world of the pass's relay (16 a world, `remote.js`): the place has no socket of its own. A remote car on the place is drawn level on it. The nearest eight are drawn, as on the pass.
- **Leaving:** driving through the gate puts the car onto the pass's start line in free drive, still rolling: the pass without rivals and without laps, in the same world. The board at the gate offers the same as buttons when the car is near it and slow: Pass, Practice ground, Race (the menu's modes). Pause has "Main menu", as everywhere.
- **Signs of the lobby:** the horn (key B, a touch button) and a headlight flash (key L, a touch button). The page sends `{"t":"sign","k":"horn"}` or `"flash"` on the pass's socket; the hub passes on to the others of the room, and only them, `{"t":"sign","k":...,"id":<the sender's number in the world>}` (the word is one of the two and written by the hub, the number comes from the socket; tested in `PassTests`). A flash shows as two glows at the nose of the car, a horn is heard within 90 m, quieter with distance. The horn's sound is `horn(level)` of `exhaust.js` (the sound work brings it; until then the horn is silent).
- **A far jump:** the relay refuses a pose more than 64 m from the last one unless it is a respawn on the grid, and the bays are 70 to 110 m from the grid. So `net.js` joins the world again when the game puts the car more than 60 m away and not onto the grid: the first pose of a new socket may be anywhere (tested in `net.test.mjs`). Going out through the gate is a respawn on the grid, as a restart always was.

**Numbers** (headless Chromium with the software renderer): in a bay of the viewpoint row at 1280x720: 167 draw calls and 434,000 triangles (the pass at its start line: 228 to 354 draw calls, 435,000 to 466,000 triangles). The numbers of the pass with the place in its scene are not measured yet.

**Not checked:** the place from above and from the gate in pictures, the phone sizes (812x375, 375x812), the board's buttons, two browsers on the place together, the horn's sound, a real phone.

## Open for the owner

- The panorama covers about a third of the circle; a 360-degree sky (made with the same tool), drift's 3D far land behind it, or a route that mostly faces the sun.
- Real brand names and logos on the cars (Toyota, BMW) before the game goes public beyond the family.
- Which car is the first car of a new player.
