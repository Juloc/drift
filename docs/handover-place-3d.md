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

## State of 15 December (after the graphics pack)

- Green: commit `f00bb4a`, full JS run 511 of 511 (dev with the twelve cars merged in).
- In since the first hand-over: the pass's ranges and lake over every painted sky (`mood.js`, the ridge line is traced by hand in `RIDGE`); models round a circuit or city (`PROPS` and `surroundings` in `build.mjs`, instances near and far in `scene.js`); roadside by `plantVerge` (`W.verge` is its `sample`); retaining wall; start line of 0.32 m squares; shadows on the road (`shadeRoad`), cars cast shadows; wider headlight cone, lamp pools; `?light=pack` for the pack's evening light; `?stats=1` gives `moodProbe()` and `placeProbe()`.
- Looked at (1280 x 720, headless Chromium, software rendering): pass at sunset, night, rain, night with rain, day; harbour ring and maple descent driving; harbour ring from above.
- Open: see "Known faults" and "Not built yet" in `docs/MAPS.md`; nothing was looked at on a real phone, in Firefox or Safari, in the garage, on the meeting place or the practice ground with the new shadows; 812 x 375 not looked at again; the city kind only in the node test; `asphalt-wet.png`, `stickers.png` and `street-lamp` are unused.

## Stopped on 15 December (budget)

- Open: the car's cast shadow. The shadow-only pass on the road (`shadeRoad` in `mood.js`) and `castShadow` on the cars are in, but no picture proves the shadow: the game switches shadows off after 90 slow pictures (`race.js`), which every headless run is, and from the chase camera the shadow falls behind or in front of the car. Next step: a debug link that keeps shadows on and a side view, then look.
- Open: the harbour ring's ground. In: hall and crane at the start, barrels and tyres at the kerb, sea line with ships and cranes, snow picture sampled twice, start squares of 0.2 m, lamp pools. Not judged in a final picture; the models were not shown in the view from above.
- Last full JS run: 523 of 523 on commit "Harbour ring: hall and crane at the start ..."; the merge of dev after it was not run.
