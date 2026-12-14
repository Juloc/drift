# Hand-over: feat/garage-room (the workshop room of the Sakura pass)

- **Done:** the garage shows the car in a tuner's hall with the pass's evening behind the open door; the camera, its views and the phone layouts are described in `docs/PLAN-SAKURA.md`, section "Workshop room" (files, interface, numbers, pictures).
- **Checked by running** (headless Chromium, software GL): entering from the main menu and from the start line, leaving back to each, the next car in the room, drag, wheel and pinch, the wheels category with the car lifted, 1280 x 720, 375 x 812 and 812 x 375; AE86, R34 and NSX. JS tests green after merging `dev`.
- **Not checked:** a real phone and a real GPU (frame time, the hitch when the room's three lamps compile their shaders at the first opening), touch on a device, the low quality step's look (its code path ran, the picture was not looked at), light and dark of the page do not apply (the game has one look).
- **Open:** the right stick (`orbit()` is ready for `pad.js`); other people's cars are not shown in the room; a console warning about NaN positions comes from the pass's tyre marks (`markTyres` in `race.js`), also on `dev` without the room.
- **Not touched:** `docs/STATE.md`, `base/`, the workshop UI's files, the car models and their materials; nothing pushed.
