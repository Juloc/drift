# drift: the game concept

The owner's decisions of 14 December 2026, taken in one question round, and the build order that follows from them. The game is the Sakura pass as its study builds it (`PLAN-SAKURA.md`); this page says what the game becomes. Online details: `PLAN-SAKURA-ONLINE.md`. Games on base: `CONCEPT-GAMES.md`.

## 1. What drift is

**A drift meet with friends.** You open the game and stand at a meeting place in the mountains, see the others' cars, drive out onto a pass together, slide side by side, and start a race or a battle on the spot. Around that core: a workshop where real parts are fitted, a career of credits and levels in the style of Forza, and many places built with our own map builder.

| Question | Decision |
|---|---|
| The core | Cruising and drifting together; races and battles start from the lobby |
| Driving | Simcade: real physics underneath, forgiving enough for keyboard and phone; parts change the car noticeably |
| For whom | Family and friends: accounts, guest links, private lobbies. No public world for now |
| Devices | Phone and PC count the same: touch, keyboard and gamepad for every feature |
| Models | Never simplified or repainted; every original is kept in `assets-original/` |

## 2. Progress (Forza style)

- **Credits**, earned by drift points in free driving (more in tandem), by races and battles (more online than against bots), by the practice ground's exercises (once each, harder ones pay more) and by daily and weekly tasks.
- **Driver level** with a reward at each level (credits, a part, a car, a paint).
- **An own garage:** cars are bought and owned, each with its own build and look. A new player starts with one cheap car.
- **Performance classes:** every car gets a class from its build (D to S); a race or a lobby may ask for a class, so it stays fair.
- Guests and visitors without an account keep nothing.
- The server keeps credits, level, cars and builds, and decides what is earned: a page never tells the server how much it earned (same rule as the scores, `PLAN-SAKURA-ONLINE.md` section 3).

## 3. The workshop and the showroom

- **A real workshop as a 3D room** in the pass's style (lift, tool wall, an open door with the mountains outside); the car stands in it and the parts are seen on the car.
- **Real parts in stages**, by group: engine, forced induction, exhaust, drivetrain, suspension, steering, brakes, tyres, wheels, weight, body. **A slider appears only for fine tuning a fitted part that is adjustable in real life** (coilovers: height, camber, damping; boost controller: boost; adjustable differential: lock; brake kit: bias). A stock car has no sliders.
- **Stat bars** show the change before buying.
- **A showroom** to look at and buy cars.
- **The look of a car:** paint (colours and kinds), wheels from a catalogue, body kits and spoilers, visible lowering, and an editor for stickers, numbers and whole designs that can be shared.
- **Damage, light and visible only:** scratches, dirt, a hanging bumper, worn tyres; the car drives on almost as before; one click repairs it.

## 4. Modes

1. **Free drive** from the meeting place: everybody in the lobby is on the same roads.
2. **Tandem / drift battle:** one leads, one chases, then they swap; points for closeness, angle and line.
3. **Drift attack:** one run for points with clipping zones; a board per place and class.
4. **Lap race:** a grid, against bots or players.
5. **Touge duel:** two cars downhill; the leader must pull a gap, the chaser must close it.
6. **Practice ground:** exercises (donuts, the eight, slalom, a marked drift course, things to knock over).

## 5. Online

- **The start lobby is a meeting place of its own** (a car park or lay-by on the mountain) with a small drift area; from it one drives onto the pass, to the practice ground, or starts a race.
- **Size:** first 16 a lobby with real contact, done well; then the technique for 32 and more (each device gets only the cars near it).
- **Contact always**, also in free driving. **Ghost mode for accidents:** whoever rams hard, drives the wrong way or stands in the road can be driven through for some seconds; the lobby's owner can remove a player.
- **Private lobbies** by code or link; **guests come in with the link** (nothing is kept for them).
- **Signs in the lobby:** horn, headlight flash, emotes; voice chat is a later question.

## 6. Places and the map builder

- **Next places:** the meeting place and the practice ground, finished. New roads come from the builder.
- **The builder is first our tool, later every player's** (so it is built from the start with a save format, checks and touch in mind).
- **Draw a line, the rest is made:** the road is a curve of points seen from above (width, height, banking per point); mountain, rails, trees, signs and lamps are made automatically in the chosen style and can be touched up.
- **Kinds of place:** mountain pass (loop or A to B), drift ground / car park (free cones, tyre stacks, lines, zones), race track (kerbs, run-off, pit lane), city or harbour at night (needs new parts in the pass's style).
- **Every place chooses its mood:** time of day (sunset, night, morning), season (cherry blossom, autumn, winter), weather (clear, mist, rain), all in the pass's drawing style.
- One place file is read by the page (picture and driving) and by the server (laps, gates, grid, bounds), as `track.json` of the pass already is.

## 7. Sound

- A real engine voice per car by engine kind (four, straight six, V6, rotary, boxer, V8), with turbo whistle and overrun pops by the parts fitted.
- Tyres by surface and angle, wind, rail contact, other cars heard with direction.
- Music in the menu and while driving, own or licence-free, can be switched off.

## 8. Build order

The owner wants everything, with six agents at a time. So the work runs in six tracks side by side; inside a track the order is fixed, and a step is done when it was played at phone size and wide and its numbers are written down.

| Track | Now | Next | Later |
|---|---|---|---|
| **A. Online core** | rooms, private lobbies, score judge (built); security fixes | races in a room (plan slices 5a to 8), contact between players with ghost mode | tandem, touge duel, 32 and more a lobby |
| **B. Workshop and career** | workshop with real parts (in work) | credits, level, owned cars and classes on the server; the workshop room in 3D | showroom, daily and weekly tasks |
| **C. Places** | practice ground (in work) | the meeting place; the place file format | the map builder (ours), then moods, then the builder for players |
| **D. Look of the cars** | real models with their own materials (in work) | paint, wheels, kits | sticker and design editor, light damage |
| **E. Menus and phone** | main menu (in work) | touch controls and gamepad for every screen, measured on a real phone | menus on base's game kit |
| **F. Sound** | (two recorded engines today) | engine voices by kind, tyres and surroundings | music, horn and emotes |

What blocks what: the career (B) needs the server judging scores (A, built). The builder (C) needs the place file format, which the practice ground and the meeting place define. Contact between players (A) needs the car sizes of the car table (D, built).

## 9. Open questions

- Prices and pay: how long a new player drives for the first car upgrade and for a second car.
- Which car a new player starts with.
- Real brand names and logos on cars and parts.
- Voice chat: yes or no, and through what.
- Where the music comes from (own, licence-free, which style).
- A 360-degree sky for the pass (the panorama covers about a third of the circle).

## 10. Added on 14 December: gamepad and two players on one device

- **Gamepad** on PC and phone (any controller the browser knows, the owner uses a PS5 controller): analogue steering, throttle and brake on the triggers, handbrake, gears, camera, and every menu.
- **Local co-op, split screen:** two controllers (or one controller and the keyboard) at one PC, two pictures, each with its own camera and display, both cars in the same world with real contact. For free drive, tandem, battle and race. Not on phones (two pictures cost about twice the drawing). Going online together comes later: the second player rides as a guest of the first one's account and keeps nothing.
