# Hand-over: feat/sakura-gamepad (gamepad and split screen on the Sakura pass)

1. **Done:** the gamepad (`game/sakura/pad.js`, `padui.js`, `pad.css`, the Controls page and the rumble setting in `menu.js`) and two players at one screen (`coop.js`, `coop.css`, `split.js`; small edits in `race.js`, `dynamics.js`, `world.js`, `dome.js`, `fleet.js`). How both are built, the mapping and what is not done: `docs/PLAN-SAKURA.md`, section "Gamepad and two players".
2. **Checked:** the node tests; in headless Chromium with made-up pads: every menu, driving, pause, the start screen of two players, two pictures at 1920x1080 and 1280x720, leaving to the menu. **Not checked:** a real controller (the owner has to try it), the finish panel after three laps in the browser (its parts are tested in node), a real graphics card's frame time.
3. **Next step, if any:** the owner's try with a DualSense; then what he finds.
4. **How it was looked at:** a throwaway server that puts a script with made-up pads in front of the page (`navigator.getGamepads` replaced, frames run from a timer because headless virtual time gives few frames); it is not in the repository.
