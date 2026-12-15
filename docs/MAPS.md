# Places and the map builder

A place is one file: what a person draws (a road as a line of points seen from above, things, zones, a mood) and, made from it, what the server reads (loop length, gates, grid, bounds), as `game/data/track.json` of the pass already is. The builder is part of the game for every player (docs/CONCEPT-GAME.md, section 6), so it has a strict format, checks and touch from the start.

The format, the geometry and the 2D editor came first; since then the game drives a built place (the section "A built place in the game"). What is still missing is listed at the end.

![The map builder with the Sakura pass loaded](screenshots/map-builder.png)

| File | What it is |
| --- | --- |
| `game/sim/maps/place.mjs` | The format: names, limits, `validate()`, `strip()`, `text()` (how a place is saved), `serverReads()` (what the server's reader needs). |
| `game/sim/maps/geometry.mjs` | The road's sums: curve, even samples, bends, edges, corners, the checks, `compile()`. |
| `game/sim/maps/compile.mjs` | `node game/sim/maps/compile.mjs [file ...]`: fills the generated part of the place files and prints figures and findings. |
| `game/maps/*.json` | The pass as a place (`sakura-pass.json`) and three examples: `maple-descent.json` (a short downhill touge from A to B), `harbour-ring.json` (a small drift circuit), `car-park-eight.json` (a car park with a figure eight). |
| `game/ui/maps/` | The editor page: `index.html`, `editor.js` (the page), `model.mjs` (every change as a plain function), `draw.js` (the pictures), `editor.css`, `selftest.js`. |

## The place file (format 1)

Metres everywhere. `x` and `z` lie on the ground, `y` is the height; seen from above `x` runs to the right and `z` down the page, as in the game's world. A heading `h` is `atan2(dx, dz)` in radians, as on the wire. `s` is the way along the line, measured on the road with its climbs, as `road.js` measures the pass.

**The source part** (what a person makes; an unknown field is an error):

| Field | Meaning |
| --- | --- |
| `format` | `1`. |
| `id` | A whole number, the map id the server knows the place by. The pass is 20, the old maps 0 to 9; the examples use 101 to 103. |
| `name` | 1 to 60 letters. |
| `kind` | `pass`, `ground`, `circuit` or `city`. A `ground` is flat: its line may cross itself (a figure eight). |
| `closed` | `true` is a loop, `false` a road from A to B (the server then ends the run at the last gate). |
| `laps` | 1 to 99. |
| `mood` | `time`: `sunset`, `night`, `morning`; `season`: `blossom`, `autumn`, `winter`; `weather`: `clear`, `mist`, `rain`. |
| `points` | The control points of the road, in driving order, at most 400: `x`, `z`, `y` (height), `width` (3 to 30 m), `bank` (degrees, -15 to 15, positive leans the road to the right), and optionally `scenery` for the stretch from this point to the next. |
| `start` | `s`: where the start line is; `gateEvery`: a gate about every so many metres (300 when left out); `slots`: grid slots (8); `lane`: how far from the centre line a slot stands (a quarter of the road when left out). |
| `ground` | Optional `x0`, `z0`, `x1`, `z1`: the rectangle of a ground. It becomes the bounds, and the road may not leave it. |
| `scenery` | The hints for every stretch that says nothing else: `left` and `right` edge (`rail`, `wall`, `kerb`, `open`), `trees` and `lamps` (`none`, `left`, `right`, `both`). A point's own `scenery` changes any of the four for its stretch. |
| `objects` | Things: `type` (`cone`, `tyres`, `barrel`, `sign`, `lamp`), `x`, `z`, `h`. At most 2000. |
| `zones` | Drift zones, bands along the outside edge: `from`, `to` (ways along the line; on a loop `from` may be larger than `to`), `side` (`left`, `right`). |
| `clips` | Clipping points: `x`, `z` and optionally `r`, the radius of the ring a drift is counted in (the server takes 9 m without one). The server reads this field as it is. |

**The generated part** (written by `compile()`; the same names and shapes as `track.json`):

| Field | Meaning |
| --- | --- |
| `loopLength` | The length of the line. |
| `halfWidth` | Half the width of the narrowest place. |
| `startS` | The way of the start line. |
| `bounds` | Four corners `[x, z]`: the ground's rectangle, or the line with 30 m around it. |
| `gates` | `s`, the two ends `a` and `b`, the direction of travel `d`. Gate 0 is the start line. A loop shares its length evenly among the gates; from A to B the last gate is the finish, 30 m before the end. A gate reaches 12 m to each side (more on a road wider than 10 m), or only 3 m past the edges where another stretch runs close. |
| `grid` | Rows of two behind the line, 7 m apart: `x`, `z`, `h` for the wire, `s` and `side` for the page. Slot 0 is the front right. |
| `centre` | 256 points `[x, z]` of the centre line. |

The server's reader (`RaceTrack.FromJson`) takes `id`, `name`, `laps`, `closed`, `loopLength`, `bounds`, `gates`, `grid` and `clips` from a place file unchanged. It also knows `walls`, `obstacles`, `lobbySpawn` and `track`; the format does not use these names, so nothing of a place can be mistaken for them.

A place is saved with one point, thing, gate and slot a line (`text()`), so a changed road is a readable diff. `examples.test.mjs` fails when a committed place is not what `compile.mjs` writes.

## The line

The curve through the points is the pass's own: a centripetal Catmull-Rom curve with the same sums as three.js's `CatmullRomCurve3`, heights included, closed for a loop. It is measured with four points a metre and sampled evenly about a metre apart; the direction at `s` is taken from `s` ± 1.6 m, the bend from the circle through `s` - 3 m, `s` and `s` + 3 m (positive to the right). Width and banking ease from one point to the next without overshooting.

**The format carries the real pass.** `sakura-pass.json` holds the 33 control points of `game/sim/road.js`. Its line lies within 5 mm of the road the page draws (the lengths differ by 2 mm on 2448.76 m), and compiling it gives `track.json` again: the same id, laps, half width, start and bounds, the same loop length, the 8 gates and the 8 grid slots to the written centimetre (a slot's heading to 0.0001), the 256 centre points to 1 cm (`examples.test.mjs` holds it to 3 cm and prints the measured numbers).

## The checks

`check(place)` returns findings with a level. An **error** keeps a place from being used, a **warning** is worth a look, a **note** is only said. The numbers are `RULES` in `geometry.mjs`.

| Finding | Rule |
| --- | --- |
| `tight` (error) | The centre line bends tighter than half the road's width plus 3.5 m (the inner edge keeps 3.5 m of radius). A road of 6.2 m needs 6.6 m, one of 10 m needs 8.5 m. |
| `crossing` (error) | The road crosses itself. On a `ground` it is a note; with 5 m of height between the two it is a `bridge` (warning: the scenery cannot build one yet). |
| `near` (error) | Two stretches that are not neighbours (further apart along the line than three times the distance they must keep) come closer than their half widths plus 2 m between the edges. Not checked on a `ground`; a stretch 5 m higher or lower is over or under, not beside. |
| `steep` (warning) | Steeper than 18 %. |
| `spacing` (warning) | Two control points in a row closer than 2 m: the line kinks. |
| `start`, `grid`, `short` (error) | The start line lies past the end; from A to B there is no room for the grid behind it, or less than 50 m to the finish; a loop is too short for its grid; the road is too narrow at the start for two cars. |
| `gate` (error) | Another stretch runs through a gate even when it is made narrow. |
| `outside` | The road leaves its ground (error); a thing or a clip stands outside the bounds (warning). |
| `zone`, `clip` (warning) | A zone lies past the end of the line; a clip is more than 20 m from the road. |

Also there: `corners()` (stretches bending one way tighter than 80 m for at least 9 m), `tightest()`, `figures()` (length, corners, tightest radius, heights, steepest climb, widths), `edges()`, `locate()` (where a point on the ground is on the line) and `sceneryStretches()` (every stretch with its hints and its ways from and to).

**Limits of the checks.** The bend is measured over 6 m, so a kink shorter than that reads a little wider than it is. The checks look at the centre line and the widths on the ground: they do not know walls, the slope beside the road or what the scenery will need. Banking and width are only kept inside their limits, not judged. Whether a place is fun or even drivable at speed is not checked: that needs a car on it.

## The tool

In the game it is "Strecken bauen" / "Build a track" in the menu page of Free drive, next to "Strecken" / "Tracks" (page `/play/ui/maps/index.html`; the pause menu's Esc brings back from the game). **Test** keeps the drawn place on this device (`game/ui/maps/own.js`, one place, replaced by the next test) and opens the game on it (`?place=own`); it then stands first in the list of tracks. The place goes through `validate()`, `check()` and `compile()` when it is kept and again when the game reads it; a place with an error is not driven, nor a road longer than 12 km. Nothing goes to the server. The page speaks German, with `?lang=en` English (`words.js`).

Serve the repository and open the page:

```
python3 -m http.server 8000 --bind 127.0.0.1
http://127.0.0.1:8000/game/ui/maps/index.html
```

Nothing is sent to a server. A place is saved as a JSON file on the device and opened from one; a draft is kept in the browser. `?place=sakura-pass` (or `maple-descent`, `harbour-ring`, `car-park-eight`) opens an example, `&select=<n>` chooses point n, `&tab=chosen|place|checks` opens a tab.

- **The map:** seen from above with a metre grid and a scale. Drag to move it, wheel or pinch to zoom, Fit shows the whole place.
- **Point:** a click sets a point after the chosen one; a click on the road puts one in between; a drag moves a point; a click on the first point, coming from the last, closes the loop. The chosen point's height, width and banking are values in the panel (a thick bar with ticks, the value in big, minus and plus), with the scenery of its stretch below.
- **Start, Zone, Clip, Cone, Tyres, Barrel, Sign, Lamp:** click to set down, drag to move, values in the panel. Delete takes the chosen thing away (also the Delete key; the arrow keys move it by a metre, with Shift by 10 cm).
- **Place tab:** kind, A to B or loop, laps, the mood, the start line, gates and grid, the scenery of the whole place, a ground's rectangle, the number of the place, and the road turned the other way.
- **Checks tab:** the figures and what the checks found; a click on a finding shows it on the map. Findings are drawn on the map as they happen: a red stretch for too tight or too near, amber for steep, a cross where the road crosses itself. The line under the bar says length, corners and the tightest radius.
- **The height strip** under the map shows the road's height along its way; a click near a point chooses it, a drag up or down changes its height.
- **Undo and redo** (also Ctrl+Z, Ctrl+Y), 200 steps; loading a file or an example is a step too.
- **Save** writes the file with its generated part. A place with errors is saved too, and the page says so.

The page is plain files with no inline script or style, in the Sakura look (glass panels, pink only for what is chosen and for Save). `index.html?selftest=1` works the real page with made-up pointer, wheel and key events (25 checks: points, closing the loop, drag, undo, things, zone, clip, start, values, keys, zoom, a pinch, the mood, an example) and writes what held into the title.

**Not checked on the page:** a real finger on a real phone (touch is only played with made-up events, at 1440x900), saving and opening a file through the browser's own dialogs, the drag in the height strip, Firefox and Safari, a phone lying down.

## A built place in the game

`game/sakura.html?place=maple-descent` (or `harbour-ring`, `car-park-eight`) loads the place file from `game/maps/` and drives on it; the main menu lists the three under "Strecken / Tracks". It is free drive without other cars; the gates count the laps (a road from A to B ends at its last gate). `&view=top` shows the whole place from above.

| File | What it does |
| --- | --- |
| `game/sim/place/build.mjs` | Pure numbers, tested in node. `layout(place)`: for every metre of the line the half width, the heights of both edges, what stands at each edge and where the car is stopped. `ground(layout)`: the ground for `dynamics.js`. `build(place, mood)`: the meshes as triangle lists in chunks of 96 m of road. |
| `game/view/place/scene.js` | The lists as meshes with the pass's own materials (its road shader and texture, the lit land, the glowing signs), the pass's trees as instances, the models round a circuit or city as instances (near and far), the lamps' glow as points. |
| `game/app/tracks.js` | The loader, the mode, the laps and the small map. |
| `game/sim/place/mood-plan.mjs`, `mood.js` | The mood (below). |

**What is made from the line.**

- **The road:** two triangles a metre, as wide as the line says. Banking leans the road as one plane from edge to edge (positive: the right edge is lower); beyond an edge the ground is level at the edge's height. The pass's texture brings the edge lines and the centre line.
- **The edges**, for each side of each stretch: a `rail` is the pass's guard rail and a `wall` a retaining wall of 2.4 m (a dark foot, two courses of stone that lean back, a light cap, a rib every 6 m), both 0.88 m beyond the edge, and the car is stopped 0.64 m beyond the edge (the pass's own measures). A `kerb` has 6 m of level grass and then a low red and white barrier, an `open` edge 8 m and then marker posts. Every edge has the pass's painted shoulder. Where a wide run-off meets a rail it closes in by 0.6 m a metre; the inside of a bend has no more run-off than its radius; a stretch close by takes half of the room between the two.
- **The land** is a grid of heights (cells of 4 to 9 m, by the size of the place) that lies 0.8 m under the road wherever the road covers it and is joined to the road by a skirt on each side. On a `pass` the land rises behind a wall and falls behind a rail, so the edges a person chooses shape the mountain; a `circuit` is rolling ground, a `city` level ground, a `ground` its rectangle of asphalt with the road painted on it and a kerb all round.
- **What stands round it** (`PROPS` in `build.mjs`, the models of `game/assets/props/`): a `circuit` is a harbour with containers in stacks of one to three in six colours, halls and cranes; a `city` has tower blocks, and vending machines and neon signs at the road. A seeded rule sets them every 7 m of road on both sides: each stands a clear metre behind where the car is stopped, measured with the circle round the model so that no corner reaches the road, and clear of the others. The same place always gets the same surroundings. Each kind of model is drawn as instances, the near model within about 34 m and the lighter one up to 330 m, and only those in the picture. A `pass` has its mountain instead.
- **The horizon** (`mood.js`): a `pass` has the mountain ranges and the lake of the Sakura pass, turned by the place's number; a `circuit` has the sea to the horizon; a `city` and a `ground` have the sky alone.
- **Trees and lamps** stand where the stretch says: trees 3 to 19 m behind the edge (a city: a row at the kerb), a lamp on the rail every 8 m as on the pass, a street lamp every 24 m at the other edges.
- **Things:** cone, tyre stack, barrel, arrow board and street lamp at their places and headings. They are scenery: the car is not stopped by them.
- **From the compiled part:** a chequered line (squares of 0.32 m, three rows) at the start (and at the finish of a road from A to B), a post at each side of every gate, the grid's boxes, a pink band along a drift zone.
- **The physics** (`dynamics.js`, `setGround`): a road place is the line's samples with `height(s, x)` (the same sum as the mesh: they differ by less than a millimetre at the samples), `wall(s, x)` (where the car is stopped on its side), `cross(s)` (the lean, which pulls the car down the banking) and `ends` for a road from A to B (one metre inside both ends, where a barrier stands). A `ground` is its rectangle, level, with walls at its sides.

**The mood** of the place file is the picture's: `time` (the sky, the light; at night the headlights and the lamps), `season` (blossom: the pass's trees; autumn: orange leaves and dry grass; winter: snow on the land, with the snow picture `assets/tex/snow-ground.png`, and frosted trees), `weather` (mist: thick fog; rain: the rain sky, falling rain, a wet road that mirrors, and 0.82 of the grip). The same module lays a mood over the pass, the meeting place and the practice ground: `sakura.html?time=night|day|morning|overcast|sunset&weather=clear|fog|rain`; a word in the link wins over the place's own. The painted skies of night, day, overcast and rain are sky and clouds only, so the land at the horizon is the world's own: the mountain ranges and the lake painted into the sunset are laid over every other sky in the mood's colours (dark blue at night, grey in rain and under cloud, blue-grey and clear by day). The sunset itself is not touched.

**The numbers** are in the table at the end of this section (triangles of the whole place as built, and what one picture draws).

| Place | Road | Lit | Glowing | Land | Trees of the file | Models round it | One picture at 1280 x 720 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `maple-descent` (pass, night, autumn, mist) | 1 354 | 35 246 | 1 424 | 12 972 | 124 | 0 | 122 draw calls, 397 000 triangles |
| `harbour-ring` (circuit, morning, winter) | 1 088 | 13 794 | 1 456 | 9 992 | 0 | 132 (127 containers, 4 halls, 1 crane) | 100 draw calls, 262 000 triangles |
| `car-park-eight` (ground, night, rain) | 88 | 2 992 | 1 654 | 16 | 0 | 0 | 108 draw calls, 184 000 triangles (measured before the shadows below) |
| the Sakura pass itself, for comparison | | | | | | | sunset 429 draw calls, 616 000 triangles; night 419 and 616 000; rain 379 and 568 000 |

The first five columns are triangles of the whole place as built (node test `build.test.mjs` prints them). A picture counts everything the renderer drew, the car (about 150 000 triangles) and the shadow pass included. Measured in headless Chromium with software rendering (`?stats=1`, `moodProbe().draw`); the time a picture takes there (0.2 to 3 s on a busy machine) says nothing about a phone and is not written down. Not measured: a real phone, and 812 x 375 after the models, the roadside and the shadows came (before them: maple 131 calls and 333 000 triangles, harbour 75 and 187 000, car park 62 and 175 000).

**Shadows and lights** (`mood.js`): the road's shader knows no lights, so every piece of road, on the pass and on a built place, is drawn a second time with a material that shows only the shadows cast on it; the cars cast shadows now. That cost the pass about 130 draw calls and 150 000 triangles a picture at sunset (296 and 467 000 before). At night the own car's headlights are a spot light for everything lit and a cone on the road in the road's shader, the lamps on the rail light the road under them every 8 m, and a wet road mirrors the lamps as streaks and the tail lights.

**The evening light of the graphics pack** (`game/kit/materials/pass-light.js`, unchanged) is built in behind `?light=pack`: its sky with ranges fixed to the world, its sun and shadows, its reflections, ACES tone mapping at exposure 1.055, the painted sky and the world's own sun off. It is not the default: in the first picture (the pass at 1280 x 720) its sky was pale, without the lake and without a visible sun behind the score panel, clearly behind the painted sunset. The owner decides which of the two is the sunset; the switch is one line (`eveningWanted` in `mood.js`). `plantVerge` of the same module plants the roadside of built places.

**Known faults:** the view from above (`&view=top`) does not show the models round a place; the snow picture shows its repeat from above; street lamps at a kerb glow but do not light the ground; the pass itself has no trees of the pack (its world has no ground height to ask, and it was not to be changed).

**Not built yet:** other cars on a built place (bots follow the pass's lane rules), things that stop or fall over, a bridge, the place on the server (results, other people).

## What the game still needs

1. **The server learns a place:** the page drives a built place (above), but the server still loads exactly `game/data/track.json`, map 20 (`PassTrack`): a place's id and file, its results and the other people on it are missing.
2. **Other cars and things that stop:** bots on a built place, and cones, tyres and barrels as things the car can hit.
3. **Zones on the server:** the server pays for `clips`; drift zones along the edge are only in the file so far.
4. **Players' places:** where they are stored, who may see them, a size limit on upload. `validate()` and `check()` are the gate for that.

**The places built by hand** (the practice ground, `drills.js`; the meeting place on its branch) are not place files yet. To carry them the following would have to change:

- They use their own measure: `x` across and `s` along the ground from an origin with a yaw, and a `turn` in degrees. A place file uses the world's `x`, `z` and `h`. Either they are written once in world numbers, or the format gets an optional frame (origin and yaw) for a ground.
- Their ground is `half`, `from`, `to` in that measure; the format's `ground` is a rectangle along the world's axes.
- The practice ground's course fits as it is: a loop of points with one width; its zones and clips are made from the bends by `buildCourse()`, where a place file names them.
- They have things the format does not: posts with painted rings, barriers, pylons, parked rows and bays, benches, vending machines, a building, painted lines and squares. These need new object types, and for rows and bays something other than a grid behind a start line.
- The meeting place has no line at all, and its id and name are a word and a pair of texts. A place without a road needs the format to allow no points and the server not to need gates.
