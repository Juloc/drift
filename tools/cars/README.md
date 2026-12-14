# Importing a car without changing it

`import_car.py` turns an original download (`scene.gltf`, `scene.bin`, `textures/`) into one `.glb` the game can load.
Nothing of the model is reduced or repainted: all triangles, the author's materials and the original PNG/JPEG bytes stay.
Python 3 standard library only.

1. Look at the download: `python3 tools/cars/inspect_car.py <source dir>` (sizes, materials with colour and box, meshes;
   `--pieces <material>` lists the connected pieces of one material).
2. Write `tools/cars/configs/<key>.json`:
   - `length`: the real car's length in metres (the model is scaled to it); `front` and `up`: the axes of the download
     (`"+z"`, `"-x"`, ...; the output always has the front at +z and up at +y).
   - `roles`: original material name -> `paint`, `glass`, `light_rear`, `light_front`, `rubber` or `plastic`. The output
     name becomes `<role>__<original name>`; the game replaces these. Every other material keeps its name and its look.
   - `wheels.nodes`: names of nodes that are wheels (`*` allowed), and/or `wheels.materials`: materials used only by the
     wheels (all four in one mesh is fine: the connected pieces are sorted into the four corners), and `wheels.shared`:
     materials used by wheels and body (only pieces inside a wheel's box go to the wheel).
   - `drop.nodes`, `drop.materials`: things to leave out, such as a ground plane.
3. Import: `python3 tools/cars/import_car.py <source dir> tools/cars/configs/<key>.json game/assets/cars/real/<key>.glb`.
   It prints triangles (read and written must agree), size, the four wheel centres, wheelbase and track. Four equal
   wheels and a wheelbase close to the real car mean the split is right.
4. Look at it: serve the repository root (`python3 -m http.server 8000`) and open
   `tools/cars/view.html?file=/game/assets/cars/real/<key>.glb&view=front&wheels=1` (`view=rear|side|top|low`,
   `roles=1` shows the replaced materials in loud colours). Check: whole, upright, wheels in the arches, textures right.
5. List the car in `docs/ASSETS.md` (author, source and licence from its `license.txt`) before the file is committed.

The output stands on y = 0, centred between its wheels; a wheel the download shows steered is turned straight (and reported). As in the older files `wheel_fl` is at -x with the front at +z;
line primitives (loose edges of the export) are left out and reported.
