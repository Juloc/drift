# The map builder

A page to draw a place for the game: a road as a line of points seen from above, with width, height and banking, things,
drift zones, clips and a mood. It saves a place file the game and the server can read. The format, the checks and how
to use the page are in [docs/MAPS.md](../../docs/MAPS.md).

1. Serve the repository root: `python3 -m http.server 8000 --bind 127.0.0.1`.
2. Open `http://127.0.0.1:8000/tools/maps/index.html` (`?place=sakura-pass` opens the pass as an example).
3. Save writes a JSON file to this device; nothing is sent to a server. Keep a place the game should have in `game/maps/`
   and run `node game/sim/maps/compile.mjs` over it.

`index.html?selftest=1` works the page with made-up clicks and writes what held into the title (`selftest.js`).
The page's rules are plain functions in `model.mjs`, tested by `tests/js/maps-editor.test.mjs`.
