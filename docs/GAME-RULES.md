# Game rules (GAME): how a three.js game of the family is built

Status: written on 2026-12-15 on the owner's order ("make a concept for games in general, after our base concept and rules, and then build it; without needless complexity, but not too simple"). He reads and confirms it; until then it holds for drift as its working rule. It is meant to move into the family's rules (chapter GAME) so every game and every build brief gets it. It builds on [CONCEPT-GAMES.md](CONCEPT-GAMES.md) (two layers: base outside the game, the game's own world inside).

Every rule has a number that never changes. **MUST** has no exception without changing this page; **SHOULD** is the normal case, a deviation is named with its reason.

## Structure

- **GAME-01 (MUST)** A game is four parts and one file that joins them: `sim/` (the rules), `view/` (the 3D picture), `ui/` (menus and HUD), `net/` (everything that talks to a server), joined by `app.js`. Beside them only `data/` (tables), `assets/` (models, pictures, sound), `kit/` (modules the owner or an artist delivers, never edited), `tools/` (pages and scripts for building, not shipped to players). *Why:* everybody finds a thing by what it is, and a new look replaces `view/` and the theme, not the rules.
- **GAME-02 (MUST)** `sim/` is pure: no three.js, no DOM, no network, no clock and no random number it was not handed. It runs in node and on the server unchanged. Every file in it has a test. *Why:* the server must check a result with the very rules the page played by, and pure rules are the only part a test can prove.
- **GAME-03 (MUST)** `view/` only draws. It reads the state of `sim/` and never changes it; no rule of the game lives in it (no score, no grip, no lap). *Why:* a picture that also decides cannot be replaced or switched off on a slow phone.
- **GAME-04 (MUST)** `ui/` is the menus and the HUD as page elements. It shows state and sends commands ("start", "choose car"); it draws nothing in 3D and holds no rule. Every text goes through the text function in German and English. *Why:* menus change most often and must not be able to break the driving.
- **GAME-05 (MUST)** `net/` is the only place with `fetch`, sockets and storage on the server. The rest of the game asks it through named functions. *Why:* one place to secure, to switch off for playing alone, and to test with a stand-in.
- **GAME-06 (MUST)** Imports go one way: `view/`, `ui/` and `net/` may import `sim/` and `data/`; they never import each other; only `app.js` knows all four. A test reads the import lines and fails on a crossing. *Why:* a rule nobody checks is broken within a week when ten agents build at once.
- **GAME-07 (MUST)** A feature joins the game by registering itself (a mode, a place, a panel, a part of the HUD) with a small registry; it does not add lines inside a shared main file. `app.js` stays under 300 lines. *Why:* the main file of drift grew to 1 476 lines with a hook from every feature and was the place of nearly every merge conflict.
- **GAME-08 (SHOULD)** A source file stays under 500 lines and does one thing; a folder gets a subfolder when it passes about twelve files. *Why:* files that fit on a few screens are read whole, and a flat folder of forty files hides what belongs together.

## Address, data, assets

- **GAME-09 (MUST)** The game has one address, the folder's `index.html`. Modes, places and rooms are told in the query or the fragment and are listed in the docs. No page is named after a look, a study or a stage of work. *Why:* links are passed on and kept; `sakura.html` showed a building site in the address.
- **GAME-10 (MUST)** What is content is data: cars, parts, prices, classes, places, texts lie in `data/` as tables, each with a test that checks its shape, and the server reads the same file. *Why:* a price or a car changed in one place must not need a second edit on the server.
- **GAME-11 (MUST)** Every outside or delivered file is listed with its source and licence before it is committed, and the credits are built from that list. Originals stay untouched; a delivered module (`kit/`) is used as it is, and what does not fit is corrected in the game's own joining code or reported to its maker. *Why:* a licence is checked once, and a module edited here cannot take the maker's next delivery.
- **GAME-12 (MUST)** No build step and no new package: plain modules, three.js vendored with its checksums. *Why:* the same reason as for every app of the family (C-13), and a page that needs no build can be read and fixed on any machine.

## Playing

- **GAME-13 (MUST)** The simulation runs in fixed steps and gives the same result for the same inputs. Recorded runs are kept as tests. *Why:* without that the server cannot replay a run, two players do not see the same thing, and a physics change cannot be judged.
- **GAME-14 (MUST)** Every way to steer (keyboard, touch, controller) is turned into the same named actions in one input module; features read actions, never keys. *Why:* a feature built for keys only is broken on a phone, the device it must feel best on.
- **GAME-15 (MUST)** Phone first, with numbers: every visible change is looked at upright (375 px), sideways (812 x 375) and wide; draw calls, triangles and frame time of each place are written down, and quality steps down by itself on a slow device. *Why:* a game that stutters on the phone is not played, and nobody notices a cost that is not written.
- **GAME-16 (MUST)** Online the page sends what the player does and where the car is; what counts (a result, a score, credits) is decided on the server with `sim/`. Message layouts have a version and change only together with the server. *Why:* a result the page only claims is worth nothing on a board.
- **GAME-17 (MUST)** One module keeps what a player owns and has set: on the server for an account, on the device for a guest, with the same shape. *Why:* a garage that lives in three places is lost in one of them.
- **GAME-18 (SHOULD)** Sound is its own module with one volume and one mute for everything, silent until the player has touched the page. *Why:* browsers demand it, and a game that blares in a quiet room is closed.

## The game and base

- **GAME-19 (MUST)** Inside the game the look is the game's own (full screen, no base shell); the player crosses to base's pages only when entering and when leaving. The rules that protect people hold inside the game too (SEC, AUTH, DATA, I18N, MOBILE-01, A11Y); the rules of the office look (UI, SHELL, COLOR) do not. *Why:* a player must never fall out of the world into an office page, and safety is not a matter of look.
- **GAME-20 (MUST)** When several agents build at once, each owns a folder or a registered feature, never lines in a shared file; one page (`docs/STATE.md`) hands the work over. *Why:* this is what made the night of 14 December slow: the work was fast, the joining was not.

## How drift maps onto it

| Part | In drift |
|---|---|
| `sim/` | driving physics, contact, drift score, laps and gates, bots, the car table's numbers, career and class rules, the pure plans of places and exercises |
| `view/` | world and places, cars with paint, glass and lamps, the workshop room, tuning parts on the car, mood (time and weather), smoke, camera |
| `ui/` | main menu, HUD, pause, workshop panels, lobby panel, account panel, tracks list, touch controls' buttons |
| `net/` | link to the hub, remote cars' poses, rooms and places, garage and career on the server, identity |
| `kit/` | the delivered fitment kit and material modules |
| `tools/` | the map builder until it becomes a part of the game, picture and probe scripts |
