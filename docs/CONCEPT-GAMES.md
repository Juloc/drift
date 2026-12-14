# Games on base: a concept (draft, waits for the owner)

drift is the first game of the app family. Base is built for apps of work and home: one look (UI-01), the base shell round every page (SHELL-01), colours only from base's tokens (COLOR-01). A game needs a world of its own: its menus, garage, pause and results must look like the game, and the player must never fall out of that world into an office page while playing. This page proposes how both fit together. Nothing here is a rule until the owner says yes (C-16); the base parts are base's to build (C-14).

## 1. Two layers

| Layer | What is in it | Look |
|---|---|---|
| **Outside the game** (base) | sign-in, the account, the group and friends, privacy and imprint, the administrator's pages, the app in the hub's list | base's look, base shell, as every app |
| **Inside the game** (the game world) | start screen, garage, map and mode choice, lobby, race, pause, results, boards, the game's own settings (controls, picture, sound), invitations | the game's own style, full screen, no base shell |

The player crosses the border at two fixed places only: entering the game (after sign-in or through a guest link) and leaving it (one "Exit" in the pause menu, back to the hub or the account). Everything during play stays inside.

## 2. What base gives every game (parts, not look)

- **Who plays:** the session of the signed-in person for the game page; guest links; player names shown only within the person's group (base groups).
- **Saves:** no base part of their own: garage, cars, settings and progress are the game's normal data, its own tables with the owner named (DATA-03), searchable like all data.
- **Scores and boards:** base keeps them and shows them (a board per mode, only the person's group); whether a result is valid stays the game's own logic (`sim/` run on the server), never a time or score the page only claims.
- **Play together:** the realtime relay (worlds, rooms, interest areas, limits per address), invitations, notifications ("your friend beat your time").
- **Assets and credits:** one way to bring in outside models, textures and sounds with source and licence, and the credits page built from it.
- **Input and devices:** keyboard, touch and gamepad mapping, quality tiers for phone and computer, full screen and landscape on phones.
- **Texts:** German and English through base's text system (I18N), also inside the game.

## 3. The game's own style: a game kit

Base gets a small **game kit**: the parts every game menu needs (screen, panel, button, slider, switch, list, card, dialog, toast, HUD frame, loading screen). Base builds their **structure and behaviour** (focus, keyboard and gamepad navigation, 44 px touch targets (MOBILE-01), accessibility, texts); each game gives them their **look** through one theme file (colours, fonts, corners, glass and glow, sounds of the menu). So a second game gets working menus at once and only paints them.

The rules of base that are about the frame and the office look (UI-01, UI-10 to UI-16, SHELL-01, COLOR-01) do not apply inside the game; the rules that protect people (SEC, AUTH, DATA, MOBILE-01, A11Y, I18N) do.

Order in base (the base chief, 14 December): the game kit first (drift waits for it), then input and full screen, the realtime relay last (base first checks what its live channel already does). Who may play without an account (guest links) is an AUTH question the base chief puts to the owner. Base writes the plan in its `docs/PLAN-GAMES.md`.

## 3b. Games and normal apps never get in each other's way

The owner's condition (14 December): games must not disturb the normal apps, and the normal base must not disturb games. So the game parts are an **optional module inside the base repository**, not part of base's core and not a repository of their own:

- **Own module, opt-in:** the game parts live in their own project and folder of base (for example `Base.Games` and `ui/games/`). Only an app that says it is a game (in its contract, CONTRACT) loads them. A normal app neither ships nor loads a single file of them, so nothing it shows or how fast it starts changes.
- **Core stays as it is:** the module uses base's core only through its public parts (session, people and groups, data, files, notifications, texts). Nothing in the core changes for games except, where needed, a new public part that every app may use.
- **Own rules:** one new chapter of rules, GAME, that holds only for game pages. The office-look rules (UI, SHELL, COLOR) stay untouched for every other app.
- **Own tests and catalogue page:** the game kit has its own tests and its own page in the catalogue. Base's check runs both, so a change in the core that would break a game is seen at once, and a change in the game kit cannot reach a normal app.
- **Why not a repository of its own:** then base would no longer know every part (C-14), and two repositories would drift apart. **Why not in the core:** every app would carry and load parts it never uses.

## 4. How a game is built (so the front can change easily)

- `sim/`: the rules of the game, pure logic, no picture: physics, scoring, laps, bots. The server checks results with the same rules.
- `view/`: the 3D picture: world, cars, light, smoke, camera.
- `ui/`: the menus and HUD from the game kit with the game's theme.
- `net/`: the link to base: session, saves, boards, relay.
- The four parts talk through small, named interfaces; a new look replaces `view/` and the theme, not the rules.

## 5. drift with Sakura-Pass

The owner's verdict of 14 December: the picture and the technique of Sakura-Pass (built with GPT) are far better than drift's. Proposal: Sakura-Pass becomes drift's game page (picture, cars, driving, garage, technique view), split into the four parts above; drift keeps its server side (accounts and guests, lobby and relay, races checked by the server, boards). Steps, each its own branch:

1. Take Sakura-Pass apart into `sim/`, `view/`, `ui/` once GPT has finished its current round (its files stay untouched until then).
2. Put its driving and scoring under the server's checks (same rules on both sides).
3. Its menus onto the game kit with a "Sakura" theme. Base builds the game kit first; drift does steps 1, 2 and 4 meanwhile and builds no menu parts of its own (C-14).
4. Online: lobby, races and boards through drift's server.
5. Assets: the car models with their credits; brand names and logos are checked before anything goes public.
