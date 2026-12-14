# Hand-over: feat/sound (14 December)

- Done, tested in node and merged into dev once (8989b02): the sound's bug fixes, made engine voices for the eleven real-model cars, turbo, pops, tyres, wind, thud, the nearest four other cars, `horn(level)`. What was wrong, the recipes and the measured numbers: `docs/PLAN-SAKURA.md`, section "Sound".
- Measured headless with `game/lab-voice.html?report` (pitch, level, DC, steps, loop seams). Nobody has heard any of it.
- Half done: a headless run of `sakura.html` itself (console errors, the marker `data-sound` on the page) was started; see the report of the build agent.
- Next: the owner listens; then levels and recipes by his ear. The AE86 recording's off-load layer is 4 to 7 % out of tune between 2600 and 5000 rpm and needs a new cut (`tools/sound/work.js`).
- Open: other cars have no tyre sound; with two seats the sound follows the first car only (`r.thud` is set per car, `mixSound` reads the driver's).
