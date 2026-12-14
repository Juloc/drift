# Changelog

Versions follow SemVer. The version stands in `Directory.Build.props`.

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
