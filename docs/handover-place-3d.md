# Hand-over: feat/place-3d (built places in 3D, and the mood)

State of the branch, kept current while building. What is checked says how; everything else is not checked.

## What there is

| File | What it is |
| --- | --- |
| `game/sakura/place/mood-plan.mjs` | Time of day, season and weather as numbers (sky, light, fog, wet, grip). Pure, tested in node. |
| `game/sakura/place/mood.js` | The mood on the screen, over any place: the pass, the meeting place, the practice ground, a built place. `sakura.html?time=night|day|morning|overcast|sunset&weather=clear|fog|rain`. The sunset with clear weather touches nothing. |
| `game/sakura/place/build.mjs` | A place file into triangle lists and the physics ground: `layout()`, `ground()`, `build()`. Pure, tested in node. |
| `game/sakura/place/scene.js` | The triangle lists as meshes with the pass's materials, trees as instances, glows as points. |
| `game/sakura/place/tracks.js` | The loader and the mode "Strecken / Tracks": `sakura.html?place=maple-descent`, free drive, laps by the gates. `&view=top` looks at the whole place from above (for pictures). |
| `game/assets/sky/sky-{night,day,overcast,rain}.png` | The four painted skies (docs/ASSETS.md). |

Touched outside `place/`: `dynamics.js` (a ground may bring `height(s, x)`, `wall(s, x)`, `cross(s)` and `grip`; `setGrip()` for the weather; all off for the pass, whose recorded runs are the same to the last bit), `race.js` (the mood's frame hook, the tracks' hooks, `?place=`, the pass's finish line only on the pass), `pass.css` (the tracks list; the sunset's glow and veil hidden in another mood).

## How to check again

- Node: `devq nice -n 10 docker run --rm --label agent.chat=drift-chief -v "$PWD":/w -w /w node:26 node --test "game/**/*.test.mjs" "tests/js/*.test.mjs"`.
- Browser: `python3 -m http.server 8261 --bind 127.0.0.1`, then `game/sakura.html?place=harbour-ring` (or `?mode=race&time=night&weather=rain`). Headless pictures were taken with Chromium on SwiftShader over the DevTools protocol.
