# Quick play and desktop UI handover

## Branch and release

- Branch `feat/quickplay` starts at `37854a0` (0.12.0). Both dev and main were there at the last fetch.
- `c900f15` adds the quick play menu, event simulation, shared course loader, selectable bots and split-screen course selection.
- `a702677` is the published tag `v0.13.0`. It adds driver styles, traffic checks, the start lights, camera and results. The release workflow published image 0.13.0. No deployment was performed.
- Changes after that tag are UI only. Use the branch tip for review. Integrate the whole branch if starting at 0.12.0. If the release is already integrated, compare against `v0.13.0` to avoid applying the same work twice. A new tag and version are needed to ship the UI. Do not reuse the existing image tag.

## Code map

- `game/ui/menu.js` and `game/ui/quick.js` own menu navigation and event selection. `game/app/quick.js` owns the countdown, grid, rematch and restoring the original cars. `game/app/course.js` uses the site exported by `game/app/tracks.js`. Preserve the site export and rival map dots when combining with the map builder.
- `game/app/coop.js` shares the course loader. Split screen requires a large enough window and a controller for player two. The pass and harbour are circuits. Maple Descent ends at its last gate. Car Park Eight remains a free-drive ground.
- `game/sim/rivals.js` and the pilot in `game/sim/dynamics.js` provide named preferences, passing choices and traffic margins. `game/sim/quick.js` scores the event and freezes standings. `game/ui/finish.js` displays results at the player's finish, including metres remaining for other drivers.
- `game/ui/layout.css` is the last stylesheet in `game/index.html`. The desktop rules target fine pointers at 960 × 600 or larger. `game/app.js` exports the HUD scale to CSS. `game/ui/radio.js` keeps the radio in settings and on the road in sync.
- `game/app/menu.js` connects the scene hook to `game/ui/scene.js`. Keep the oversized animated curtain inside its clipped wrapper. Without that wrapper focusing the visibility dialog could scroll the game and expose blank edges.

## Verification

Run `node --test "game/**/*.test.mjs" "tests/js/*.test.mjs"` from the repository root with Node 26. All 375 tests passed. The server suite passed 355 tests for 0.13.0 and was not repeated for the UI changes.

In headless Chrome with static files, German UI and 1366 × 768 and 1920 × 1080 viewports, opened settings, controls, guest account, visibility, quick play, free drive, race, pause, garage, practice, tracks and the meeting place. Checked that game and page scroll offsets stayed zero throughout, notably after leaving visibility. The radio no longer covers the last exercise. Verify the same sequence if changing dialog focus or scene animation.

Touch emulation included short drives, an advanced finish or timeout, rematch and return. Opening samples below show draw calls, triangles and mean interval across ten animation frames. These are local browser observations, not device benchmarks.

| View | Calls | Triangles | Interval |
| --- | ---: | ---: | ---: |
| Harbour Ring, night rain, 7 bots, 812 × 375 | 728 | 1,163,784 | 12.2 ms |
| Maple Descent, 1 bot, 375 × 667 | 279 | 437,152 | 10.3 ms |

## Remaining checks

Check physical controllers, real mobile browsers, reduced motion, signed-in accounts and live multiplayer before claiming coverage. No live network throughput was measured. Previous split-screen checks used a simulated controller. The static browser tests did not include a complete human-driven race. Network race integration and deployment remain separate.
