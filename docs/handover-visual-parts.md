# Hand-over: feat/visual-parts (the build is seen on the car)

- **Goal:** what the player fits in the workshop shows on the car. Since 15 Dec with the owner's own tuning kit: `game/sakura/workshop/fit/` (unchanged) and 41 models in `game/assets/parts/`. The first part set and all own placement code are gone.
- **Own files:** `workshop/visual/fit.js` (joins the kit to the game's car: `dress(car, r, build)`; lazy model loading; moves the kit's wheels into the game's wheel nodes; underglow), `workshop/visual/look.js` (build -> kit choice and underglow; `has`, `kitOf`, `pack`/`unpack` in 27 bits), `workshop/visual/visual.test.mjs`.
- **Changed:** `workshop/parts.js` (slots rim, brake, tips, flare, lip, skirt, rear, diffuser, wing, and Lights/glow; `look` fields; `pick: true`), `workshop/ui.js` (no stage dots on a choice, tiles greyed where the kit has no row for the car), `race.js` (`dress` in `showChassis`, wheel offset from it; `widebody.js` removed), `career.json` (prices, guesses), icons and css for the Lights category.
- **Read:** docs/PLAN-SAKURA.md section "Visible parts"; docs/ASSETS.md "Tuning kit".
- **Open:** rim size is the kit's own factor (owner finds it small); other players see the stock car (the look packs into four bytes, net.js must carry it); the drift M3 has no kit row.
- **How it was looked at:** a probe page in the chat's scratch folder (not in the repository) loads `sakura.html?mode=garage` with a stored build and saves pictures of the built and the stock car side by side.
