# Hand-over: feat/mapbuilder (the map builder)

- **Done and checked in node:** the place format `game/maps/place.mjs`, the geometry `game/maps/geometry.mjs` (curve, samples, checks, `compile`), the script `game/maps/compile.mjs`, the four compiled places `game/maps/*.json` (the pass as a place gives `track.json` again), their tests `game/maps/*.test.mjs`, `docs/MAPS.md`, the line in `docs/DECISIONS.md`.
- **Written, checked only as far as said in the last commit message:** the editor page `tools/maps/` (`index.html`, `editor.js`, `model.mjs`, `draw.js`, `editor.css`, `selftest.js`) and `tests/js/maps-editor.test.mjs` for its rules.
- **How to check:** node tests through `devq` in the node:26 container (`node --test "game/**/*.test.mjs" "tests/js/*.test.mjs"`); the page with `python3 -m http.server` and headless Chromium: `index.html?selftest=1` with `--dump-dom` writes what held into `<body data-selftest>`, and screenshots of `?place=sakura-pass&select=12` at 1440x900 and 390x844.
- **Next step when the page is not yet seen in a browser:** run the self-check and the screenshots, fix what overlaps, put one picture into `docs/screenshots/map-builder.png`.
- **Later slices:** the 3D scenery generator from a place file and the place loader in the game (docs/MAPS.md, last section, also what the hand-built places would need).
