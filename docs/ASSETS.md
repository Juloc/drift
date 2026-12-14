# Assets: where every model, picture and library comes from

Rule: an outside file is committed only after it is listed here with source and licence.

## Models and pictures

The world and the five first cars are **our own code** (rounded boxes, cylinders and blobs merged by `game/core/build.js`).
Pictures in `docs/screenshots/` are made by the game itself. Car models from outside are listed below; each one also has
its line in `game/data/credits.json` (the text the game shows; CC BY needs the author named).

### Tuning kit for the workshop (the owner's own)

Made by the owner with his own tool for this game: his own work, free to use here and to publish with the game. Brought in on 2026-12-15 as it came, nothing changed.

- **Fitting code** `game/sakura/workshop/fit/`: `workshop.js` (nine slots, 41 parts, each on its own and freely combined; hides the stock part a kit part replaces), `profiles.js` (the mounting points of twelve cars: wheel centres, arches, lip, sills, tail, tail pipe, boot lid), `fairings.js` (the short infill pieces between a part and the body), `ae86.js` (an adapter for the black AE86's packed data; kept with the kit, the game reads that car with its own `motors.js`), `EINBAU.md` (the kit's own fitting notes, German). Plain ES modules without outside imports.
- **Part models** `game/assets/parts/*.glb` (41 files, 3.7 MB together, procedural PBR models, glTF 2.0, no pictures inside; metres, Y up). A model is fetched only when a build asks for it.

| Files | What | Triangles each |
|---|---|---|
| `rim-black-five`, `rim-triple-split`, `rim-gt-sweep`, `rim-five`, `rim-six`, `rim-multi`, `rim-mesh`, `rim-deep`, `rim-turbine` | nine rims without tyre (axle X, face +X, diameter 1, width 0.45) | 2132 to 2928 |
| `brake-disc`, `brake-normal`, `brake-large` | drilled disc, compact and big caliper (material `caliper`) | 2992, 1184, 1184 |
| `exhaust-stock`, `-large`, `-twin`, `-heatcut`, `-oval`, `-quad`, `-trapezoid`, `-upturn` | eight tail pipe tips (fixed at Z 0, mouth +Z) | 1344 to 2752 |
| `wing-flush`, `-ducktail`, `-sport`, `-bridge`, `-gt`, `-swan` | six rear wings (width 1, feet on Y 0) | 260 to 944 |
| `lip`, `lip-club`, `lip-track` | front lips | 778 to 826 |
| `skirt`, `skirt-club`, `skirt-track` | side skirts (length 1, left one mirrored) | 674 |
| `rear`, `rear-club`, `rear-track` | rear aprons | 848 to 896 |
| `diffuser`, `diffuser-club`, `diffuser-track` | diffusers with 3, 5, 7 fins | 504 to 568 |
| `flare`, `flare-club`, `flare-track` | smooth arch flares without rivets (left one mirrored) | 1526 |

Paintable faces carry the material `paint` (the game passes the car's own paint in). The names without a suffix are the level "street".

### Downloaded car models

| File | Title | Author | Source | Licence | Changed |
|---|---|---|---|---|---|
| `game/assets/cars/rx7.glb`, `rx7-hi.glb` | Mazda RX-7 FD | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/mazda-rx-7-fd-d35ff630df614771b82e7b2f59035b1e (Sketchfab UID d35ff630df614771b82e7b2f59035b1e) | CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/), stated in the download's `license.txt` and in the glTF's `asset.extras` | verändert: verkleinert, Materialien ersetzt (scaled to the real car's length, all materials replaced by the game's slots, emblems and lettering removed, reduced to 14 000 / 36 000 triangles), by `tools/blender/car_normalize.py` with `tools/blender/cars/rx7.json` |
| `game/assets/cars/ae86.glb`, `ae86-hi.glb` | Toyota Corolla AE86 Trueno | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/toyota-corolla-ae86-trueno-fe02fba6302e450ea8424591493341ea (Sketchfab UID fe02fba6302e450ea8424591493341ea) | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), stated in the download's `license.txt` and in the glTF's `asset.extras` | verändert: verkleinert, Materialien zusammengefasst (scaled to the real car's length, its own materials and textures kept, the flat ones combined in one palette texture, the paint takes the garage colour, number plates and door lettering removed, 13 890 / 25 552 triangles), by `tools/blender/car_normalize.py` with `tools/blender/cars/ae86.json` |
| `game/assets/cars/r34.glb`, `r34-hi.glb` | Nissan Skyline R34 GT-R | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/nissan-skyline-r34-gt-r-ff8fb2251dfa4bb9979e7022c5a6666c (Sketchfab UID ff8fb2251dfa4bb9979e7022c5a6666c) | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), stated in the download's `license.txt` and in the glTF's `asset.extras` | verändert: verkleinert, Materialien ersetzt (scaled to the real car's length, all materials replaced by the game's slots, emblems, lettering and the number plate removed, reduced to 13 997 / 39 994 triangles), by `tools/blender/car_normalize.py` with `tools/blender/cars/r34.json` |
| `game/assets/cars/s14.glb`, `s14-hi.glb` | Nissan 200SX Silvia S14 | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/nissan-200sx-silvia-s14-f2a917a924734a89a020e7f970e55e7c (Sketchfab UID f2a917a924734a89a020e7f970e55e7c) | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), stated in the download's `license.txt` and in the glTF's `asset.extras` | verändert: verkleinert, Materialien ersetzt (scaled to the real car's length, all materials replaced by the game's slots, the number plates and their lettering removed, reduced to 12 577 / 15 077 triangles), by `tools/blender/car_normalize.py` with `tools/blender/cars/s14.json` |
| `game/assets/cars/fc.glb`, `fc-hi.glb` | Mazda RX-7 FC | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/mazda-rx-7-fc-8ac0df459f514950ab83ac37109a06ab (Sketchfab UID 8ac0df459f514950ab83ac37109a06ab) | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), stated in the download's `license.txt` and in the glTF's `asset.extras` | verändert: verkleinert, Materialien ersetzt (scaled to the real car's length, all materials replaced by the game's slots, the lettering front and rear and a ground plane removed, reduced to 13 995 / 39 995 triangles), by `tools/blender/car_normalize.py` with `tools/blender/cars/fc.json` |
| `game/assets/cars/mx5.glb`, `mx5-hi.glb` | Mazda Miata MX-5 NA | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/mazda-miata-mx-5-na-d51fcd44b74f4daf8012c41e0400c041 (Sketchfab UID d51fcd44b74f4daf8012c41e0400c041) | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), stated in the download's `license.txt` and in the glTF's `asset.extras` | verändert: verkleinert, Materialien ersetzt (scaled to the real car's length, all materials replaced by the game's slots, reduced to 13 994 / 39 994 triangles), by `tools/blender/car_normalize.py` with `tools/blender/cars/mx5.json` |
| `game/assets/cars/mx5-full/` (`scene.gltf`, `scene.bin`, `textures/Material.012_baseColor.png`, `license.txt`) | Mazda Miata MX-5 NA, the file as its author uploaded it (51k triangles, the lamp picture) | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/mazda-miata-mx-5-na-d51fcd44b74f4daf8012c41e0400c041 | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) | unchanged; the game brings it into its own space and materials when it loads (`game/mock/car.js loadCarSource`). Used by the mock stage and the touge test page. **Not checked for emblems or lettering** (the reduced files had theirs removed in Blender) |
| `game/assets/cars/p930.glb`, `p930-hi.glb` | Porsche 911 (930) Turbo 1975 | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/porsche-911-930-turbo-1975-de1ffd344c41481892511f7fd332c136 (Sketchfab UID de1ffd344c41481892511f7fd332c136) | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), stated in the download's `license.txt` and in the glTF's `asset.extras` | verändert: verkleinert, Materialien ersetzt (scaled to the real car's length, all materials replaced by the game's slots, the lettering of the rear reflector (a texture) removed, reduced to 13 995 / 39 997 triangles), by `tools/blender/car_normalize.py` with `tools/blender/cars/p930.json` |

Checked for the cars after the RX-7 (2026-11-26): each download's `license.txt` and the glTF's `asset.extras` agree
(CC-BY-4.0, author, source); all are Sketchfab exports of Blender scenes with default object names, no sign of a game rip, **not
provable from the files alone**. Emblems, lettering and number plates were removed and looked for in a render with one colour
per material (`tools/blender/matcolours.py`). The downloads stay on the GPU PC. **Not used because of their licence**
(non-commercial, share-alike): 1991 BMW M3 E30 (OUTPISTON, CC BY-NC-SA 4.0), Honda Integra Type-R DB8 (Lexyc16, CC BY-NC
4.0), 2025 BMW M3 CS Touring (OUTPISTON, CC BY-NC-SA 4.0). Of two AE86 downloads the "Toyota Corolla AE86 Trueno" was taken;
"Toyota AE86 LOW POLY" (IvOfficial, CC BY 4.0) is one atlas texture with little shape and was not used.

Checked for the RX-7 (2026-11-25): the licence file and the glTF metadata both say CC-BY-4.0 with author and source; the
scene looks self-made in Blender (default object names like Plane, Circle, Cylinder, own materials), no sign of a game rip;
**not provable from the file alone**. The download itself (`mazda_rx-7_fd.zip`) stays on the GPU PC, not in the repository.

### Car models imported whole

Imported by `tools/cars/import_car.py` (see `tools/cars/README.md`): all triangles, the author's materials and the original
texture files are kept; the car is only turned, scaled, put on the ground and its wheels hung on four nodes. Author, source and
licence are copied from each download's `license.txt`; they also stay inside each file (`asset.extras`). Emblems, lettering and
number plates of the downloads are **still on these models** (the reduced files above had theirs removed).

| File | Title | Author | Source | Licence | Changed |
|---|---|---|---|---|---|
| `game/assets/cars/real/r34.glb` | Nissan Skyline R34 GT-R | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/nissan-skyline-r34-gt-r-ff8fb2251dfa4bb9979e7022c5a6666c | CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/) | changed: turned, scaled to the real length, wheels on their own nodes, role materials renamed; nothing reduced, 62468 triangles, 4.68 MB (`tools/cars/configs/r34.json`) |
| `game/assets/cars/real/mx5.glb` | Mazda Miata MX-5 NA | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/mazda-miata-mx-5-na-d51fcd44b74f4daf8012c41e0400c041 | CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/) | changed: turned, scaled to the real length, wheels on their own nodes, role materials renamed; nothing reduced, 51316 triangles, 1.61 MB (`tools/cars/configs/mx5.json`) |
| `game/assets/cars/real/nsx.glb` | Honda NSX 1990 | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/honda-nsx-1990-1cc15628a00a4739a6b6c01128927c8d | CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/) | changed: turned, scaled to the real length, wheels on their own nodes, role materials renamed; nothing reduced, 100362 triangles, 5.99 MB (`tools/cars/configs/nsx.json`) |
| `game/assets/cars/real/rx7.glb` | Mazda RX-7 FD | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/mazda-rx-7-fd-d35ff630df614771b82e7b2f59035b1e | CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/) | changed: turned, scaled to the real length, wheels on their own nodes, role materials renamed; nothing reduced, 37112 triangles, 5.01 MB (`tools/cars/configs/rx7.json`) |
| `game/assets/cars/real/p930.glb` | Porsche 911 (930) Turbo 1975 | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/porsche-911-930-turbo-1975-de1ffd344c41481892511f7fd332c136 | CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/) | changed: turned, scaled to the real length, wheels on their own nodes, role materials renamed; nothing reduced, 61218 triangles, 4.24 MB (`tools/cars/configs/p930.json`) |
<!-- cars imported whole: rows above -->

Six more models are **CC BY-NC 4.0** (non-commercial, attribution). The owner decided on 14 December 2026 to use them:
drift is a private game that earns no money. They are marked `licence: 'by-nc'` in the game's car table, so they can be
switched off in one place if that ever changes. Their files are `game/assets/cars/real/<key>.glb`, made from these configs:

| Config | Title | Author | Source | Licence |
|---|---|---|---|---|
| `tools/cars/configs/s13.json` | Nissan Silvia S13 [Updated] | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/nissan-silvia-s13-updated-e398ad20e83d42e581ab43438d5b6e49 | CC BY-NC 4.0 (http://creativecommons.org/licenses/by-nc/4.0/) |
| `tools/cars/configs/180sx.json` | Nissan 180SX 1989 [Updated] | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/nissan-180sx-1989-updated-562b13e0e8ff40ecb39202b57811b5ef | CC BY-NC 4.0 (http://creativecommons.org/licenses/by-nc/4.0/) |
| `tools/cars/configs/onevia.json` | Nissan Onevia [Updated] | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/nissan-onevia-updated-2fdfe3d9551d4ed088fc1173498456ed | CC BY-NC 4.0 (http://creativecommons.org/licenses/by-nc/4.0/) |
| `tools/cars/configs/sileighty.json` | Nissan SilEighty [Updated] | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/nissan-sileighty-updated-4d0987132bcc4aa9b5609dc3f979b8e7 | CC BY-NC 4.0 (http://creativecommons.org/licenses/by-nc/4.0/) |
| `tools/cars/configs/300zx.json` | Nissan Fairlady 300ZX (Z32) 1989 | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/nissan-fairlady-300zx-z32-1989-8c04336a4ed84f6f836760db8256f9f0 | CC BY-NC 4.0 (http://creativecommons.org/licenses/by-nc/4.0/) |
| `tools/cars/configs/e30.json` | BMW M3 Coupe (E30) 1986 | Lexyc16 (https://sketchfab.com/Lexyc16) | https://sketchfab.com/3d-models/bmw-m3-coupe-e30-1986-8fa21fe97a6042a2a09e0b09fd546b91 | CC BY-NC 4.0 (http://creativecommons.org/licenses/by-nc/4.0/) |

### Downloaded models for the world

Downloaded by the chief chat with the owner's yes (2026-11-26, only CC0 or CC BY); author, licence and source checked against the model page and the
glTF's `asset.extras`. Changed into our own files by a conversion in the browser (GLTFLoader and GLTFExporter, a scratch page, not kept): the meshes merged per
material, scaled to 1 m high standing on y = 0, every texture but the colour one dropped, the colour texture reduced to 512 x 512 JPEG. Used only on
the high tier, the lantern at the hairpins and beside the torii on the plaza, the rocks on every tier (`look.models`, `game/view/look/models.js`); the phone keeps our own shapes.

| File | Title | Author | Source | Licence | Changed |
|---|---|---|---|---|---|
| `game/assets/env/lantern.glb` | Old Japanese Lamp | MarcHoogkamp (https://sketchfab.com/MarcHoogkamp) | https://sketchfab.com/3d-models/old-japanese-lamp-2d95746c71724633baf24d8066ecf8db | CC BY 4.0 | merged per material, scaled, normal and roughness maps dropped, colour map 512 px; our own warm light in its window |
| `game/assets/env/rocks.glb` | Ghibli-esque rocks | erinnorris (https://sketchfab.com/erinnorris); after a model originally designed by martynagrek (https://martynagrek.artstation.com/), as the model page says | https://sketchfab.com/3d-models/ghibli-esque-rocks-d3b0c4ba2571498ea4d1e02ae8ef6cd3 | CC BY 4.0 | the mesh scaled to 1 m high and standing on y = 0, normal/occlusion/specular maps dropped, colour map 256 px; in the game only its light and dark are used, the colour comes from the look (grey-violet rock, moss on faces that look up) |

Downloaded and **not used** (2026-11-26), because they did not bring the picture closer to the mockup: "Stylized Cedar trees" (Mandrake,
CC BY 4.0; thin see-through branch cards and 4k textures, the mockup's cedars are dense and soft) and "Low Poly Pink Cherry Blossom Tree 3D
Model" (emaanrazarizvi, CC BY 4.0; hard facets, 3.8k triangles). The downloads stay outside the repository (`drift-mockups/assets-download/`).

## Sound and music

Downloaded 2026-11-26 with the owner's yes, each into its own folder outside the repository (`~/projects/drift-mockups/assets-download/audio-2026-11-26/`);
only the files made from them are committed. Made by `tools/sound/work.js` in headless Chromium (no encoder program: the browser's Opus encoder,
`tools/sound/oggopus.js` packs the Ogg file).

| File | Title | Author | Source | Licence | Changed |
|---|---|---|---|---|---|
| `game/assets/sound/ae86-engine.ogg`, `.json` | 2002-Honda-F20C.ogg (a 2.0 l four revving, recorded in the engine bay) | Tyler Riddle (Wikimedia user Triddle) | https://commons.wikimedia.org/wiki/File:2002-Honda-F20C.ogg | CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/) | ten stretches cut out (five revs, rising and falling), each warped in time to a steady firing frequency, closed into a loop, levelled, mono Opus 48 kbps |
| `game/assets/sound/squeal.ogg`, `.json` | Car tire squeal skid loop (3 s loop, 96 kHz 24 bit mono) | Tom Haigh (audible-edge; submitted to OpenGameArt by qubodup) | https://opengameart.org/content/car-tire-squeal-skid-loop | CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/) | seam closed with a 40 ms crossfade, levelled, mono Opus 40 kbps; played at a pitch that follows the slip, with a chirp at the start |
| `game/assets/music/nightdrive.ogg` | Chillwave Nightdrive | Bogart VGM (https://www.facebook.com/BogartVGM/, the link the author asks for) | https://opengameart.org/content/chillwave-nightdrive | CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/) | levelled, 30 ms fades at both ends, Opus 48 kbps (from MP3) |
| `game/assets/music/chill-lofi.ogg` | Chill lofi inspired | omfgdude | https://opengameart.org/content/chill-lofi-inspired | CC0 | levelled, fades, Opus 48 kbps |
| `game/assets/music/lofi-again.ogg` | Lofi again | omfgdude | https://opengameart.org/content/lofi-again | CC0 | levelled, fades, mono Opus |
| `game/assets/music/snow-wave.ogg` | Lost in the Snow Wave (the lower bass lead mix) | hatmix | https://opengameart.org/content/lost-in-the-snow-wave | CC0 | levelled, fades, Opus 48 kbps |

In the game every track is named with its author and licence when it starts, and all of them are on the credits page (`game/data/credits.json`).

## Packs

None used.

## Own code copied from the owner's website project

`game/core/{build,bake,rng,materials,quality}.js` come from the website project `src/core/` (same owner, own code).
Changes: imports point to `vendor/three/` by relative path; the rounded box is `game/core/roundbox.js` (own, replaces
three.js's addon).

## Cars and names (licences)

The owner states that he holds licences for the vehicles and their names (2026-11-25); the proofs are with the owner, not in this repository. Brand and model names may appear in the garage. **Update 2026-11-26:** the owner confirms that his licences also cover **brands and logos**. Logos and emblems may therefore appear in the game; they are planned **later, as stickers** (a part of shaping the car, see `docs/VISION.md`), not baked into the car models, and the proofs stay with the owner, not in this repository. Until the sticker feature exists the models still show shapes only. All car models of the code path remain our own code. **The models stay without logos or emblems** (they are removed when a download has them).

## Libraries (not assets)

three.js 0.187.0 (MIT), vendored in `vendor/three/` with licence and checksums (including `RoomEnvironment.js`, one import line changed, both hashes in the table), see [../vendor/README.md](../vendor/README.md).

## Model-file loading (GLTFLoader)

`GLTFLoader.js`, its helpers `BufferGeometryUtils.js` and `SkeletonUtils.js`, and `GLTFExporter.js` (Node tool only) are vendored from `three@0.187.0` next to three itself, each with its one changed import line and both hashes in `vendor/README.md`. Meshopt/KTX2/Draco decoders are not vendored. The test models `game/assets/cars/s15-test*.glb` are written by our own `tools/export-s15.mjs` from the code model (own work, no outside file). The rules for real models are in `docs/CAR-MODELS.md`.

## Nature kit (small models, CC0)

"Stylized Nature MegaKit" (free version, 68 of 116 models) by Quaternius, CC0 1.0 (public domain dedication, https://creativecommons.org/publicdomain/zero/1.0/), from https://opengameart.org/content/stylized-nature-megakit.
The kit was unpacked outside the repository (it stays in the chief's download folder with its licence file); the files below (48 of them: every tree, bush, fern, plant, grass, flower and pebble that converts cleanly; the sheet is `docs/screenshots/sim2/nature-kit-sheet.png`) are made from it by `tools/make-nature.mjs`. Used for the training place's green platform (`game/view/look/nature.js`).

| File | Model | Author | Source | Licence | Changes |
|---|---|---|---|---|---|
| `game/assets/env/bush-a.glb` | Bush (Bush_Common) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/bush-b.glb` | Bush with flowers (Bush_Common_Flowers) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/fern.glb` | Fern (Fern_1) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/plant-a.glb` | Plant (Plant_1) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/plant-b.glb` | Clover (Clover_2) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/grass-a.glb` | Grass, common, short (Grass_Common_Short) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/grass-b.glb` | Grass, wispy, tall (Grass_Wispy_Tall) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/flowers-a.glb` | Flowers, group 3 (Flower_3_Group) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/flowers-b.glb` | Flowers, group 4 (Flower_4_Group) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/tree-a.glb` | Common tree 5 (CommonTree_5) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, 7.0 m, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/tree-b.glb` | Common tree 3 (CommonTree_3) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, 9.4 m, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/tree-c.glb` | Common tree 4 (CommonTree_4) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, 9.4 m, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pebble-a.glb` | Pebble, round 1 (Pebble_Round_1) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, 0.5 m, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pebble-b.glb` | Pebble, square 3 (Pebble_Square_3) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, 0.37 m, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/commontree-1.glb` | CommonTree 1 (CommonTree_1) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/commontree-2.glb` | CommonTree 2 (CommonTree_2) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/deadtree-1.glb` | DeadTree 1 (DeadTree_1) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/deadtree-2.glb` | DeadTree 2 (DeadTree_2) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/deadtree-3.glb` | DeadTree 3 (DeadTree_3) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/deadtree-4.glb` | DeadTree 4 (DeadTree_4) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/deadtree-5.glb` | DeadTree 5 (DeadTree_5) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pine-1.glb` | Pine 1 (Pine_1) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pine-2.glb` | Pine 2 (Pine_2) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pine-3.glb` | Pine 3 (Pine_3) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pine-4.glb` | Pine 4 (Pine_4) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pine-5.glb` | Pine 5 (Pine_5) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/twistedtree-1.glb` | TwistedTree 1 (TwistedTree_1) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/twistedtree-2.glb` | TwistedTree 2 (TwistedTree_2) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/twistedtree-3.glb` | TwistedTree 3 (TwistedTree_3) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/twistedtree-4.glb` | TwistedTree 4 (TwistedTree_4) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/twistedtree-5.glb` | TwistedTree 5 (TwistedTree_5) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/clover-1.glb` | Clover 1 (Clover_1) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/plant-1-big.glb` | Plant 1 Big (Plant_1_Big) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/plant-7.glb` | Plant 7 (Plant_7) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/plant-7-big.glb` | Plant 7 Big (Plant_7_Big) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/grass-common-tall.glb` | Grass Common Tall (Grass_Common_Tall) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/grass-wispy-short.glb` | Grass Wispy Short (Grass_Wispy_Short) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/flower-3-single.glb` | Flower 3 Single (Flower_3_Single) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/flower-4-single.glb` | Flower 4 Single (Flower_4_Single) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, 1 m high, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pebble-round-2.glb` | Pebble Round 2 (Pebble_Round_2) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pebble-round-3.glb` | Pebble Round 3 (Pebble_Round_3) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pebble-round-4.glb` | Pebble Round 4 (Pebble_Round_4) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pebble-round-5.glb` | Pebble Round 5 (Pebble_Round_5) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pebble-square-1.glb` | Pebble Square 1 (Pebble_Square_1) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pebble-square-2.glb` | Pebble Square 2 (Pebble_Square_2) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pebble-square-4.glb` | Pebble Square 4 (Pebble_Square_4) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pebble-square-5.glb` | Pebble Square 5 (Pebble_Square_5) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |
| `game/assets/env/pebble-square-6.glb` | Pebble Square 6 (Pebble_Square_6) | Quaternius (https://quaternius.com) | https://opengameart.org/content/stylized-nature-megakit | CC0 1.0 | cut out of the kit, one file per model, standing on y = 0 and centred, true size, only the colour texture (256 px, WebP or JPEG), no vertex colour, matte (tools/make-nature.mjs) |

## The hero corner (real models, a real sky; all CC0 1.0)

From `~/projects/drift-mockups/assets-download/QUELLEN.md` (downloaded with the owner's yes). Only the files the corner scene loads are kept in the repository (the kits came whole, about 9 MB; now 1.2 MB). Every file is listed one by one in `game/data/credits.json`.

| Files | Title | Author | Source | Licence | Changes |
|---|---|---|---|---|---|
| `game/assets/kit/racing/` (29 files) | Racing Kit 1.2 | Kenney (https://kenney.nl) | https://opengameart.org/content/racing-kit | CC0 1.0 | only the files the scene loads; barriers, grandstand, pylon, fence, flags, lights, pits and a tent |
| `game/assets/kit/nature/` (14 files) | Nature Kit 2.1 | Kenney (https://kenney.nl) | https://opengameart.org/content/nature-kit | CC0 1.0 | only the files the scene loads; palms, bushes, grass, flowers and rocks |
| `game/assets/kit/city/` (8 files) | City Kit (Industrial) 2.0 | Kenney (https://kenney.nl) | https://opengameart.org/content/city-kit-industrial | CC0 1.0 | only the files the scene loads; buildings, a tank, a chimney and shipping containers |
| `game/assets/kit/watercraft/` (6 files) | Watercraft Kit | Kenney (https://kenney.nl) | https://opengameart.org/content/watercraft-pack | CC0 1.0 | only the files the scene loads; cargo ships and a sailing boat |
| `game/assets/sky/the_sky_is_on_fire_{2k,1k}.hdr` | HDRI "The Sky Is On Fire" | Poly Haven (https://polyhaven.com) | https://polyhaven.com/a/the_sky_is_on_fire | CC0 1.0 | 2k unchanged; `the_sky_is_on_fire_1k.hdr` for the phone tier is made from it (2 x 2 texels averaged, `tools/make-sky.mjs`); the other sky of the download was removed |
| `game/assets/tex/asphalt_02_{diff,nor_gl,rough}_1k.jpg` | Asphalt 02 | Poly Haven | https://polyhaven.com/a/asphalt_02 | CC0 1.0 | none (1k versions) |
| `game/assets/fx/smoke-puffs.png` | Particle Pack (smoke_04, 06, 07, 08) | Kenney | https://opengameart.org/content/particle-pack-80-sprites | CC0 1.0 | made grey, 256 px each, four side by side in one file |
| `game/assets/skfb/palm-chunky.glb` | Palm tree | galaxxxy (https://sketchfab.com/galaxxxy) | https://sketchfab.com/3d-models/95cd1a77789241ee82a960bad5dfe809 | CC BY 4.0 | pictures shrunk to 512 px, other maps dropped (79 KB, was 4.5 MB; tools/make-quay-assets.mjs); used with `?style=mock` |
| `game/assets/env/nature.json` | list of the converted Quaternius files | own list | (see the nature kit section) | CC0 1.0 | made by tools/make-nature.mjs |

**three.js addons for the corner scene** (MIT like the vendored core, r187; each has its import of `three` changed to `../../three.module.js`; hashes in `vendor/README.md`): `postprocessing/{EffectComposer,RenderPass,GTAOPass,UnrealBloomPass,OutputPass,ShaderPass,MaskPass,Pass}.js`, `shaders/{CopyShader,GTAOShader,LuminosityHighPassShader,OutputShader,PoissonDenoiseShader}.js`, `math/SimplexNoise.js`, `loaders/HDRLoader.js`.

## The quay (Sketchfab models, CC BY 4.0)

Downloaded with the owner's yes (2026-11-27), listed in `~/projects/drift-mockups/assets-download/QUELLEN.md`; the repository holds only what `view/look/quay.js` loads, made by `tools/make-quay-assets.mjs` from the raw downloads (raw 50 MB of which the quay uses 39 MB; kept 8.0 MB). CC BY 4.0: the authors are named in the game's credits (`game/data/credits.json`).

| File | Title | Author | Source | Licence | Changes |
|---|---|---|---|---|---|
| `game/assets/skfb/barriers.glb` | Stylized Concrete Barriers, Game Ready | Skipperino (https://sketchfab.com/skipperino) | https://sketchfab.com/3d-models/stylized-concrete-barriers-game-ready-f6086995b6e94790b1932d8aa4e51275 | CC BY 4.0 | only one barrier of the set, pictures made smaller (1024 px, JPEG), made by tools/make-quay-assets.mjs |
| `game/assets/skfb/fence-set.glb` | Modular Chain Link Fence Set | FrodoUndead (https://sketchfab.com/FrodoUndead) | https://sketchfab.com/3d-models/modular-chain-link-fence-set-bd85a8005ff0403cab2f1e9845016b8f | CC BY 4.0 | only the first panel (with barbed wire), pictures made smaller (1024 px, the alpha kept lossless), made by tools/make-quay-assets.mjs |
| `game/assets/skfb/crowd.glb` | Low Detail Animated Crowd | Shahriar Shahrabi (https://sketchfab.com/shahriyarshahrabi) | https://sketchfab.com/3d-models/low-detail-animated-crowd-4fe76fdec12d456f9b0db06b45cc53d6 | CC BY 4.0 | unchanged (the figures are frozen in a pose at load and drawn as copies) |
| `game/assets/skfb/crane.glb` | Ship To Shore Crane | JakeBradley (https://sketchfab.com/JakeBradley) | https://sketchfab.com/3d-models/401069fccf814da7a4f9ce5a51487548 | CC BY 4.0 | the camera and light nodes removed (no pictures in the file) |
| `game/assets/skfb/ship.glb` | Container Ship | LavaWave (https://sketchfab.com/lavawave) | https://sketchfab.com/3d-models/4f7cf10593824061bfe2e36ffd823cde | CC BY 4.0 | picture made smaller (512 px) |
| `game/assets/skfb/lighthouse.glb` | Lighthouse | Nabil Rahman (https://sketchfab.com/stnabeal) | https://sketchfab.com/3d-models/9cc7e0ae47824e198ad5dd296644c125 | CC BY 4.0 | pictures made smaller (512 px), material form kept |
| `game/assets/skfb/palm-pack.glb` | Palm Tree Pack LOWPOLY | sixonetwo (https://sketchfab.com/evan4129) | https://sketchfab.com/3d-models/fd439b0f82c34497aabb21c68ad2fb34 | CC BY 4.0 | pictures made smaller (512 px, the fronds' alpha lossless) |
| `game/assets/skfb/container.glb` | Free Ship Container | JonhGillessen (https://sketchfab.com/JonhGillessen) | https://sketchfab.com/3d-models/a6ac735a49054dd78c1d3a8a50235f0b | CC BY 4.0 | pictures made smaller (512 px) |
| `game/assets/skfb/stand.glb` | Race Track/ Stadium Viewing Stand and Seating | william.p7 (https://sketchfab.com/william.p7) | https://sketchfab.com/3d-models/f47b51bcda6e449495795c66eb7089a9 | CC BY 4.0 | pictures made smaller (256 px, the adverts 512 px) |

## The Sakura pass (`game/sakura.html`, `game/sakura/`, added 2026-12-14)

The owner's playable study of the pass (built with an AI coding assistant on his order; the code is the owner's), taken over as drift's new look (decision of 2026-12-13 in `DECISIONS.md`). Its credits list reads `game/data/credits.json`, the same file as the rest of the game.

- **Sunset panorama** `game/assets/sky/sakura.png`: made by the owner with an AI image tool (OpenAI image generation, 13 December 2026) from his own reference picture; used under the tool's terms.
- **"Toyota AE86 Black Limited Kouki"** by Martin Trafas (https://sketchfab.com/Bexxie), https://sketchfab.com/3d-models/toyota-ae86-black-limited-kouki-80854ba302034431b517f523db328129, CC BY 4.0; converted into the game's own format `game/assets/cars/ae-black.json`.
- **"bmw_m3_e96_drift_car"** by deepa.gurnani.ntpc (https://sketchfab.com/deepa.gurnani.ntpc), https://sketchfab.com/3d-models/bmw-m3-e96-drift-car-3330c19e0cde4429b1903329558ca731, CC BY 4.0; converted into `game/assets/cars/bmw-m3.json`.
- **V8 engine sound** `game/assets/sound/v8-engine.ogg`: cut from "MAC3.OGG (V8 exhaust)" by Mustangworld, https://commons.wikimedia.org/wiki/File:MAC3.OGG, CC BY-SA 3.0 (the cut file stays under CC BY-SA 3.0).
- Every other car, sound and texture the pass loads is drift's own file under `game/assets/`, already listed above.
- The models were scaled and simplified, their textures compressed, materials replaced, and wheels, brakes and steering separated; the V8 recording was cut into twelve load and overrun loops (`game/assets/sound/v8-engine.json`).
- three.js is the vendored one (`vendor/three/`, MIT), as for the rest of the game; the pass has no bundle of its own any more.
