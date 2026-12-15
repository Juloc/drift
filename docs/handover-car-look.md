# Hand-over: the cars' look (branch feat/car-look)

What this branch does: every car's materials are treated at load time as what they are on a car (paint, glass, lamps, rims, tyres, trim). The model files are untouched.

## Files

- `game/sakura/carlook.js`: plain data and functions, no three.js: which material of which car is what (`kinds`), the figures of each kind (`recipes`, `lamps`), the paint finish per car (`paints`). Tested in `carlook.test.mjs` against the real model files.
- `game/sakura/carshine.js`: three.js: the paint from the owner's module (`paint`, `finish`), glass, lamps, metal (`dress`), what the cars mirror (`surroundings`, `ambience`).
- `game/sakura/materials/drift-materials.js`: the owner's paint module, unchanged.
- `game/sakura/fleet.js`: the material part of `stock()` asks carlook.js and carshine.js; `cut()` takes faces out of a mesh by where they are (tail lamps of MX-5 and 300ZX, windows of the RX-7).
- `game/sakura/motors.js`: the two packed cars take the same paint and glass; `enamel` stays exported, unused.
- `game/sakura/race.js`: three lines: `ambience('room')` when the workshop opens, `ambience('pass')` when it closes.

## Head lamps

`car.heads` are the head lamps' materials with their part; `headLamps(car, on)` (carshine.js) switches them between the faint day glow and the full one. `race.js` calls it for every car it shows: on when `lightsOn(mood())` (carlook.js: night, overcast, rain), off in the workshop. The cars of other players (remote.js) are not switched yet.

## Kept for the others

- `car.shiny` is still the list of paints (the parts of `workshop/visual` read it); each has a `uniforms.sun` nobody uses, so `race.js` and `garage-room.js` run unchanged. New: `car.paint` is the car's one paint material, `car.look` says which kind every material got.
- `car.lamps` are the tail lamps; `race.js` and `remote.js` set their `emissiveIntensity` as before.
- A paint must never be cloned (the module's shader is lost).

## State

See the end of the section "Car look" in `PLAN-SAKURA.md` for what was looked at and measured, and what was not.

## Open (the work was cut short on 15 December)

- Lamps, glass, the tail lamp search on MX-5 and 300ZX and the RX-7's windows are built and tested as logic, but were not judged car by car in pictures; the figures in `recipes` and `lamps` of `carlook.js` are first values.
- `finish()` (carbon, brushed, titanium for parts) exists and is not used by anybody yet.
- Not done: glossier tyre sidewalls, brake calipers that stand still, a frame-time sweep on a phone.
- What the places must give: the workshop room a PMREM cube of its own light through `ambience({ env, level })` on entering (a dark room with a few large bright warm areas overhead reads best on paint), and a fresh shadow map when the lift moves (the car casts a shadow now); the pass's pack light (`?light=pack`) should call `ambience({ env: scene.environment })` when it goes on and `ambience('pass')` when it goes off.
- The head lamp's lit inside is too bright on the R34 (first value `lamps.front.inner`), and the under-body dark was not seen on the workshop's lift.
