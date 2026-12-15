# Changelog

Versions follow SemVer. The version stands in `Directory.Build.props`.

## 0.14.3 (2026-12-15)

- A new start screen: the game picture, a progress bar with percent, and what is loading right now.

## 0.14.2 (2026-12-15)

- Two players at one screen: the second player's engine and hits are heard wherever that car is, on its own side, not only near the first player.
- Two players at one screen: each controller rumbles only for its own car.

## 0.14.1 (2026-12-15)

- The radio button no longer lies over the list of tracks; while the list is open the radio is changed in the settings.

## 0.14.0 (2026-12-15)

- Build a track: the map builder is in the menu for everybody, and a drawn track can be driven at once on this device.
- The game loads faster: its files come compressed (about a quarter less to download).

## 0.13.0 (2026-12-15)

- Quick play with one to seven rivals, three difficulty levels, car and course selection, weather, time of day and rematches.
- Race or score drifts on Sakura Pass and Harbour Ring, or sprint down Maple Descent. The new grid lights, camera moves and results table show the whole field in quick play.
- Seven drivers have different braking, following and drift preferences. They check both sides before passing and reduce drift angle in traffic.
- Local split screen now offers all three routes with optional rivals. The main menu separates quick play, online, split screen, free drive and garage.

## 0.12.0 (2026-12-15)

- The harbour ring lies by the sea: moving water with the sun on it, a quay all round, ships, lamp masts, pallets and a forklift.
- On the pass, trees, rocks and lanterns no longer stand inside each other.
- The land at the edge of the pass and the meeting place runs out into the haze of the valley instead of ending.

## 0.11.0 (2026-12-15)

- Radio: the game composes its own music, three stations that follow the driving.
- The first car is your choice: AE86, MX-5 or 180SX.
- Performance classes D to S, as a badge beside the car's name and in the workshop.
- Others online see the parts you fitted.
- Visitors without an account can open a private room too.
- New cherry trees, pines, bushes, rocks and stone lanterns along the pass.
- Cars have one shadow: the painted one no longer lies under the real one.
- On a phone: a button back onto the track, larger lists, and a key line that can be read on bright ground.

## 0.10.3 (2026-12-15)

- Nothing new to see: the game's files were put in order (rules, picture, menus and server link apart), so that later changes are safer and faster.

## 0.10.2 (2026-12-15)

- The game has one address: it opens directly under `/play/`. Old links (`sakura.html`, the former game, guest and games pages) lead into the game.
- The former game is removed; the download is smaller.
- Tuning parts: the dark trim of body kits no longer glows orange in the evening light; on the AE86 a kit wing replaces the stock spoiler and the rear apron meets the bumper; wheels sit flush in wide arches.
- Head lamps come on at night, under an overcast sky and in rain.

## 0.10.1 (2026-12-15)

- Fixed: with the new "Strecken" card the menu was taller than the screen on a laptop and on a phone held sideways, and the row with public/private, settings and account was cut off.
- The harbour ring is named in German where the game speaks German; long part names in the workshop no longer break in the middle of a word on a phone.

## 0.10.0 (2026-12-15)

- **Cars touch each other online.** People on the pass can bump and rub; a ghost mode lets others drive through you. Before, only the computer's cars could be touched.
- **Public or private everywhere:** at the pass, the meeting place and the practice ground you choose the public world or a private room. A guest can enter a private room with a link or a code. The practice ground is now shared: you see the others there.
- **The account inside the game:** signing in and out, a new game account and a new password open as a panel in the game's menu. The address always leads into the game.
- **Twelve cars.** The old M3 and the old models are gone; the eleven real models and the black AE86 stay. Somebody who had the M3 selected drives their first car instead.
- **New paint, glass and lamps:** metallic paint with a clear coat that mirrors the surroundings, see-through windows, lamps of glass that get brighter when braking, shadows under the cars.
- **A new workshop hall** with a lift, tools and warm light, and **41 parts to see on the car:** rims, brakes, exhaust tips, wings, wheel-arch flares, front lips, side skirts, rear aprons and diffusers, each to choose on its own and saved per car.
- **Places and weather:** three more places to drive (a harbour circuit, a night descent, a car park) under "Strecken", and day, night, morning, overcast, fog and rain, on the pass too.
- Meeting place: the picture moves from the first moment, and the car stands still with the handbrake on until you drive off.
- When updating: the database is changed once on start (stored pass results follow their cars to the new list of twelve).

## 0.9.4 (2026-12-14)

- Fixed: at the meeting place nobody saw the others (it sent and drew nothing).
- **Phone and tablet:** the page can no longer be zoomed with two fingers or a double tap, and with the first touch the game takes the whole screen, lying down where the device allows it.
- Workshop: the button for the next car no longer lies under another button at some window sizes; the camera looks at the group of parts that is chosen.
- Practice ground on a phone: the pause button and the picker no longer cover the exercises. English texts in the driving display.

## 0.9.3 (2026-12-14)

- **The address opens the game at once.** No page in between: the game's own menu is the first thing a visitor sees. The app's pages (account, settings) are reached through "Konto" in the game's menu.

## 0.9.2 (2026-12-14)

- **"Drive" opens the Sakura pass.** The start page and the garage page of the app led to the old game; they now open the new one. The old game stays reachable by its address only.

## 0.9.1 (2026-12-14)

- **A workshop with real parts:** parts in stages for engine, boost, exhaust, drivetrain, suspension, steering, brakes, tyres, wheels, weight and body, and a tuning tab with big sliders, plus and minus. The car stands in a 3D workshop hall.
- **The meeting place:** "Freie Fahrt" opens a car park where everybody online gathers, with a gate onto the pass, a horn and a flash.
- **Controller:** a gamepad drives the car and the menus. **Two players at one screen** drive in split screen (needs a wide window).
- **Sound:** the volume slider works on everything, no sound in pause or in a hidden tab, no click when changing cars; made engine voices for the cars from real models.
- **Career on the server:** credits, level, owned cars and parts per player. The server side of a race in a lobby (grid, countdown, judged result, pay) is in; the game has no page for buying or for the lobby race yet, so nothing is earned by playing yet.
- **A map builder** (a tool for now, `tools/maps/`): draw a line from above, set height, width and edges; no 3D place is made from it yet.
- Fixed: online knew ten of the thirteen cars; the practice ground was part of the pass's online world.

## 0.9.0 (2026-12-14)

- **The game is the Sakura pass.** It opens in a main menu of its own (practice ground, race, garage, settings), built for the phone first.
- **Thirteen cars from real models,** with their own rims, tyres, glass and lamps, each with its own weight, power and gearing.
- **Online on the pass:** players see each other drive. The server side of private lobbies (a code or a link, also for guests) and of the judged drift score is in; the menu has no entry for lobbies yet, and the card for free drive is still a placeholder.
- **A practice ground:** a marked drift course, donut circles, a figure eight, a slalom and things to knock over, with exercises.
- Security: a connection that stops answering is ended by the server, a banned address gets no socket on the pass, a visitor's id is made by the server, and one address can open six lobbies at most.

## 0.8.0 (2026-12-14)

- **The Sakura pass:** the new look of drift as a playable page of its own (`/play/sakura/`): a painted sunset panorama, cherry trees and a low-poly pass, a race over three laps against bot cars, drift score, a garage with steering settings, a technique view, two new car models (credited). A "Sakura Pass" button in the garage and on the landing page.
- README as a product page with pictures; a ten-minute checklist for testing on a real phone.
- three.js 0.187.0 (was 0.186.0).
- Security: the transitive package Microsoft.Bcl.Cryptography is pinned to 10.0.16 (10.0.2 had a high advisory and stopped every build).

## 0.2.3

- Look probe rounds 9 to 14: the road on a drawn height profile with a deep valley (view only, physics unchanged), painted car style, detailed road and surroundings, painted billow smoke.

## 0.2.2

- Reverse works: the brake brakes while the car rolls forward and becomes reverse at a stop; the camera stays behind the car.
- Finer control on the PC: keyboard throttle, brake and steering as smooth ramps (tap to hold half throttle or a steering angle), "direct" as a setting; the mouse as a throttle lever (optional).

## 0.2.1

- The first real car: the Mazda RX-7 FD ("Mazda RX-7 FD" by Lexyc16, CC BY 4.0, scaled, materials replaced, emblems removed), with the pipeline that normalises downloaded models; the credits page lists it.
- The look probe "sunset" from the owner's mockup as its own page (`/play/lookprobe.html`): meeting place, mountain road, valley, the mockup's HUD; not yet the game's look.

## 0.2.0

- The first preview of the public game: the open lobby (64 per world, interest areas), races and boards, the Juloc Games account (open registration, closed until the owner's privacy and imprint texts are in), tandem, challenges with stars, Arcade and Pro feel, controller, cameras, sound, collision and damage, model files (test model only).
- A production stack (`deploy/stack/docker-compose.yml`) and a release workflow for `ghcr.io/juloc/drift:<version>`.

## 0.1.0

- Made from base 0.3.4 with `new-app.sh`.
