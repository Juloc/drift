# State: where drift stands (hand-over page)

Every session updates this page at the end of its work. Short on purpose; the full log up to 2026-12-07 (car models, features, every milestone, the look and physics work, all numbers and "not checked" lists) is in the history file at the end. Other pages refer to numbers "in STATE.md" (the 64-driver relay numbers, the measured tyre-picture choice, driving-model and frame-time tables): they are in the history file.

## Hand-over 13 Dec 18:20 (work moves to the dev VM)

**Branches on GitHub** (all from `dev` 3dba796 unless said):
- `wip/dev-pending-check`: `dev` plus checked work waiting for one last check: README as product page with pictures (`build/readme-phone`), `docs/PHONE-TEST.md`, three.js 0.187.0 (`build/three-187`), the review of 13 Dec (`docs/reviews/2026-12-13-*.md`; fix list and slice order in `2026-12-13-FIXES.md`). Checked: node tests 286 of 286 (node:26 image), privacy grep. Not checked: the pages in a browser (game/index.html, lab-touge.html, lab-mock.html at 375 and 1440 px, light and dark) and the .NET tests. **Next step:** run those, then merge this branch into `dev` and push.
- `fix/relay` (8 commits, from 3dba796-based dev f513c85): relay fixes H1, M1, M2, M3, M4, L1 and more from the review. Builder stopped before it reported; not tested, not reviewed.
- `fix/accounts` (one WIP commit): accounts and guests fixes, unfinished, not built, not tested.
- `fix/sim` (one WIP commit): simulation fixes, unfinished, not tested.
- Each `fix/*` branch: finish the slice against `docs/reviews/2026-12-13-FIXES.md`, test, read the diff, then merge into `dev`. After them: `fix/races`, then `fix/ui-view` (they share files; order in FIXES.md).
- `build/readme-phone`, `build/three-187`: merged into `wip/dev-pending-check`; delete after that is merged.

**Waiting for the owner:** the look route (A painted panorama far + 3D near, B one asset pack, C keep the current look); deleting the eight old look/car branches; the licence; the feel and rule items in FIXES.md. The look stays stopped (owner, 27 Nov) until he picks a route.

**Only on the old desktop PC, not on GitHub:** the folder `drift-mockups` (the owner's mockups and the route plan, private, outside the repository); the old chat histories. No keys, test data or deploys were set up for drift there.

**Ready for release:** nothing; no release while fix slices are open. Live is still 0.7.24. Base is 0.3.4 in drift; the switch to base 2 is a later step of its own.

## Where it stands

- **The app (`src/Drift/`) is on the base 0.3.4** (copy in `base/`, `check-app.sh` clean); app version 0.2.3 in `Directory.Build.props`. All five milestones of SCOPE.md are built: milestone 1 driving alone (static `game/` page, drift model, five cars, touch and keys, score), 2 the app on the base (garage, lobby of the signed-in people on `/api/play/ws`, the game under `/play`), 3 races and best times, 4/5 five maps (car park as lobby, harbour, mountain pass, desert, winter) and guests by link (own door `/api/guest`), plus the Juloc Games account (`src/Drift/GameAccounts/`, door `/api/games`, proof of work, name filter, emotes, delete and export; sign-up stays closed while the marker `[[OWNER-TEXT]]` is in the legal pages), tandem (in two runs), challenges with stars, open-world network for 32+ with interest areas, collision and damage, sound, creative mode, modes (Drift attack, Time attack, training with a ghost), private sessions by link, play without an account (`/api/open`), practice ground map (`/play/?map=practice`), and the touge as the lobby with zone scoring.
- **Track system and physics:** the road is a baked track (`track.js`), the driving model "sim2" feels hills (2.5D) behind a switch; the old flat model is still the default; boards are kept apart by `drift_best_time.ver` (1 old road, 2 flat model on the track system, 3 hills; migration 018) and the page's `phys`/`feel`. Merge gate: `scripts/premerge.sh` and the hooks in `.githooks/` (turn on once per clone with `git config core.hooksPath .githooks`); `tests/js/pages.test.mjs` parses every script and import.
- **Look and assets work (latest, 2026-11-27):** the quay scene (`game/lab-drive.html?scene=quay`, a test page, not the game) with downloaded CC0/credited models (credits test; the quay's Sketchfab set is 8.06 MiB, limit 8.5 MB); the mock stage and the touge uphill in the mockup's look (`game/lab-mock.html`, `game/lab-touge.html`); the roadster (Mazda MX-5 NA, as its author uploaded it, CC BY 4.0, credited) brought into the game's space on load; the evening light by measurement (a light model with true surface colours); `game/lab-still.html` builds the pass after the owner's picture part by part. Finding: the owner's picture's perspective is not one real camera's, so no real-size world lies pixel on pixel under it: either the picture stays as a fixed backdrop or the real drivable world matches it in light, colour, materials and parts. See [HANDOVER-WORKSHOP.md](HANDOVER-WORKSHOP.md) for the look and asset work on another machine.
- Last recorded numbers (quay slide, 0.7.22, best of 40 renders, Intel ADL GT2, shared machine, `adapt=0`): high 1280x720 14.6 ms (111 calls, 749k triangles), high 844x390 12.0 (108, 743k), low 1280x720 12.1 (100, 322k), low 844x390 5.5 (91, 321k); black frames 0 of 127. The touge page with the roadster on a desk PC (RTX 5070 Ti): 2.0 ms, 104 calls, 1.08 M triangles. **Not phone numbers.**
- Last recorded tests: node 222 pass, .NET 249 pass (slice 7 of the track system); on the Windows machine `node --test` fails 4 tests with and without recent work (paths `E:\E:\...` in the credits test, a `\r` in the page tests).

## Next step

1. Pick up the look/asset order the owner agreed after "it does not look like evening": (2) take the grass tufts and busy detail back, large clean faces; (3) road, rail and boards with textures and relief (the asphalt texture in `game/assets/tex` is not used yet); (4) smoke as solid faceted lumps; (5) the car (a detailed S15 file would have to be downloaded by the owner; the roadster is in); (6) the far land (silhouette trees, mist between the ridges, cloud shapes). Finish and put the owner's chosen look into the game itself (so far only test pages use it).
2. Track system slice 7 is not closed: the owner decides after driving both models whether the old flat switch goes (then the bots' flat settings, `lineBot` on the touge and board 2 can go); the play check is red in one point until the look draws the road with its side tilt (slice 3); the garage's board page shows the flat board on the new road and needs a switch once both boards have rows.
3. Physics, sound and smoke: the chief wanted a realistic simulation with assists (sim2 test pages exist, rounds 1 to 3); work was stopped on the owner's word on 2026-11-26. Not done from then: a scorer independent of the pose rate (time instead of samples, one function for page and server), cheaper clouds (+2 ms on PC high), per-mode card pictures, two guests in a link round in a browser.
4. Deploy and release stay the orchestrator's with the owner's yes (see DEPLOY.md).

## How to start, test, publish

- Serve the repository root: `python3 -m http.server 8150`, open `http://127.0.0.1:8150/game/index.html` (options: `?debug=1`, `?tier=low|medium|high`, `?touch=1`, `?demo=orbit&t=6`, `?car=0..4`, `?lang=de`). Look probe: `game/lookprobe.html`; fixed shots: `?shot=tal|kehre|platz`.
- Tests: `node --test game/ tests/js`; server: `scripts/test.sh` (throwaway PostgreSQL in Docker, runs `tests/Drift.Tests`); `scripts/premerge.sh` before a merge (also run by hand before a fast-forward or a release). Tools: `node tools/measure.mjs` (driving numbers), `node tools/shoot-probe.mjs <w> <h> <name>`, `node tools/play.mjs`, `tools/playcheck.mjs` (runs `trackcheck` and `drivecheck`), `tandemcheck.mjs`, `ghostcheck.mjs`; the map JSON by `node tools/make-map.mjs`. Tools start Chromium with the machine's GPU when `/dev/dri/renderD128` opens (`DRIFT_GL=software|gpu` forces one).
- Heavy runs go through `devq` on the Debian machine. Drift against the base: `~/projects/base/scripts/check-app.sh .`.
- Deploy: [DEPLOY.md](DEPLOY.md) (stack `drift` from `deploy/stack/docker-compose.yml`, image `ghcr.io/juloc/drift:X.Y.Z` from the release workflow on a tag equal to `<Version>`, port 8110 behind the proxy, first account by the setup code in the log, back up the volume `data`). No push without the owner's yes.

## Known deviations and open points

- The old commits carry a placeholder author (`drift builder`) from a machine without a git identity: the owner or orchestrator may set one and rewrite the author.
- A page from before the road version hello (`road`) cannot be told to reload; it keeps getting corrections at the new walls until reloaded. Pages that say nothing are not dropped on purpose.
- Open lows from the look work: the lake is hardly seen from the road; the S14's rear lamp is one panel (the MX-5 has the proper lamps); no roadside props beyond trees, rocks, rails, boards, lanterns; smoke greyer and smaller than the mockups; the BRZ file (SketchUp export, 58 flat meshes, no wheel nodes) was looked at, not built; the roadster's brake lamp lights the whole lamp picture, not only its part; the touge's plaza has little to practise on; the finish of a run on the touge test page only stops the clock; the map's tyre stacks and cones are not drawn or hit there.
- The games account has no page for the tuning sliders (garage: car, colour, nickname only), no invitation links, and the administrator's list, block, reset and reports are API only; the legal texts are placeholders (the owner's).
- Open design questions from ARCHITECTURE.md section 9: where the game runs inside the hub (iframe or new tab; new tab for now), closing sockets when a session ends (done for the signed-in lobby).
- The 64-driver relay load numbers and the memory and CPU of the container under load were produced in tests, not on the live stack.

## Not verified

A real phone (frame rate, thumbs, safe areas, notch, browser gestures; no phone number exists for any scene), tablets, Safari and iOS, Firefox; how driving feels (nobody has driven the physics with a keyboard or thumbs: camera, steering assist, handbrake, score numbers are guesses; sim2 and the hills model need the owner's drive); sound by ear; sign-in through the hub; HTTPS with the `__Host-` cookies behind the real proxy; the account page at phone size; English texts in new pages; dark mode; `prefers-reduced-motion`, forced colours, screen readers; a whole climb of the touge by a person; full races on the new maps and modes to the result card in a browser (the built-in browser has no WebGL; software rendering runs the sim too slowly to score tandem); the quay page's drive display on a real phone (at 667x375 the map card and the drift-score card touch); a restore of the volume; the content policy on every lab page (some were served by a plain file server).

## For the security review

Doors and guards are covered by tests (guest links, games accounts, open door, relay limits, session close of sockets); reviews of milestones 2 and 3 and of the games accounts are worked off (history file: "Security review of M2 and M3", "Review of the games accounts"). Points a next review should read: the relay (`server/Relay/`, kept compatible with the website's copy), the three sockets and their origin and session checks, per-address limits (`X-Forwarded-For` only from the trusted proxy), guest-link secrets (hash only; the private world key is the link's id, not the secret), the games account module and its proof of work, name filter and bans, the page set under the app's content policy (no inline script or style, no import map).

## Open questions for the owner

- Whether the old flat physics switch can go after he drives both models; which look the game takes (the mockup's evening, the picture as a backdrop, or a real world close to it); the choice of the S15/BRZ model files; the legal texts so sign-up can open; a git identity for the repository's commits; a release and deployment (his yes).

Older history: [docs/history/STATE-until-2026-12-07.md](history/STATE-until-2026-12-07.md)
