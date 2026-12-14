# Plan: the Sakura pass online (lobby, private lobbies, races)

Step 4 of [PLAN-SAKURA.md](PLAN-SAKURA.md), together with the server half of step 3. The owner's order: a start lobby where everybody online sees each other and drives together, private lobbies, races started on the spot, a practice ground, a main menu inside the game. This page is the design for the online part; each numbered slice in section 6 is one build agent's work.

**What this page is built on.** Read on `dev` (25a07ca): `server/Relay/WorldRelay.cs`, `server/Relay/RelayEndpoint.cs`, `src/Drift/Play/`, `src/Drift/Race/RaceHub.cs`, `RaceEndpoints.cs`, `RaceStore.cs` (the other files of `Race/` by their public members only), `src/Drift/Guests/` (public members), `game/net/world.js`, `game/sakura/race.js` (states, scoring, laps), `road.js`, `ARCHITECTURE.md` sections 3 to 6 and 10, the two reviews of 13 December (High findings). Read on branch `feat/sakura-online` (ac0578d, **not merged when this was written**): `game/sakura/net.js`, `src/Drift/Play/PassEndpoint.cs`, `src/Drift/Race/PassResults.cs`, migration `019_pass_result.sql`. Of branch `fix/relay` only the commit subjects were read. **Not read:** the menu, practice and garage branches (no commits yet or not looked at), `Program.cs` `LoadTracks()`, `RaceTrack.FromJson`, the app's text files. Files marked **(new)** do not exist yet.

**Must be on `dev` first:** `feat/sakura-online` (everything below builds on its relay instance and `net.js`) and `fix/relay` (relay review H1: a kicked visitor's socket stays open for ever; its commits say this, the non-dropping queue for control frames, and the reuse of an emptied world are fixed).

## 1. Places and rooms

### What exists

- **A relay instance is a map with its checks.** `WorldRelay` holds bounds, spawn place, top speeds and (optional) walls per instance. Today there are three: the old lobby (`PlayEndpoint.Options`), the old race (keyed `race`) and, on `feat/sakura-online`, the pass (keyed `sakura`: box 540 x 500 m half sizes, spawn at the grid `6.4, -21.99` radius 60 m, one generous top speed of 100 m/s for all ten cars, **16 per world, 8 worlds**, no interest areas).
- **A world inside an instance is a room.** `Join(..., worldKey)`: without a key the visitor lands in the first public world with room, and a new public world opens when all are full; with a key the visitor lands in the private world of that key, made when the first one comes. A public join never lands in a keyed world. `WELCOME` carries the world's number (one byte). Today the only key is a guest link's id (`Player.World`; a signed-in person joins it with `?world=<link id>`).
- **Text next to the frames.** `RelayEndpoint.Serve` hands every text frame of at most 512 bytes to an `onText` callback and a peer can be sent text (`ITextPeer.SendText`). The old lobby uses this for invitations and race messages; `PassEndpoint` passes no `onText` yet.

### The design

| Place | What it is on the relay | Who | Size |
|---|---|---|---|
| **Start lobby** | the pass itself in free drive: the public worlds of the `sakura` instance (no key) | everybody who opens the game: person, games account, visitor without an account | 16 per world; the 17th opens "lobby 2" (the page shows the number from `WELCOME`) |
| **Private lobby** | a keyed world of the same instance, key `room:<room id>` | whoever has the code or the link and an account (question 3 for visitors without one) | 16 (the creator may choose less, 2 to 16) |
| **Guest link's lobby** | a keyed world, key = the link's id (exists) | the guests of that link, and people who join with `?world=` | 16 |
| **Race** | **no room of its own**: the racers stay in their world, on the same socket; the race is an object on the server that follows their poses | up to 8 of one room | 8 |
| **Practice ground** | no room: driven alone, no socket (built by another agent, not read) | one person | 1 |

Why the pass and not the practice ground is the start lobby: the first online slice already puts everybody there, the road is the game, and a race can start where people stand. Why a race needs no room of its own: the old game needed a second socket to a second relay because a race was on another map; on the pass lobby and race are the same road, so the racers keep their socket, nothing reconnects, the others keep driving and see the race (cars pass through each other), and the relay's one-geometry-per-instance limit (`SetBounds`, `SetGeometry`) is never touched.

**No frame changes.** Everything new travels as JSON text frames on the existing socket (section 2), which the relay class already carries and the website's server ignores. What is added, and where:

- `PassEndpoint` (drift only): `onText`, and `joined`/`left` call the new hub; `?room=<id>` becomes the world key after a check that the room is live; `stillValid` also asks whether the room still lives, so an ended room closes its sockets at the next 30 s check (`BYE 7`).
- `PassEndpoint.Options`: `MaxWorlds` from 8 to 40 (8 public = 128 drivers, 5 guest links, up to 27 private rooms). The world number is one byte, so this is far inside the frame. An option, not a change of the class.
- `WorldRelay`: **nothing** in this plan. (If public worlds ever crowd out private ones, a `MaxPublicWorlds` option is the fix; not needed at family size.)

**Limits per room** (all exist): 16 cars; per address 16 connections, 60 joins a minute, 400 frames a second; silent 30 s or not moved 120 s ends the connection (`BYE 4`, `BYE 3`; `net.js` comes back by itself when the person drives again); visitors without an account at most 96 at once over old lobby and pass together (`OpenPlay.Cap`). New: at most 3 live private rooms per person, 27 in all.

**When a room is full.** Public: never, the next world opens; friends who want to be sure to meet use a private lobby. Private: the join endpoint answers `room_full` before any socket (the hub knows who is in each world); the relay's `BYE 5` stays the real gate for a race between two joins, and `net.js` already tries again after 30 s. The page says "this lobby is full (16)" and offers the start lobby.

## 2. Flows

Binary frames are those of `ARCHITECTURE.md` section 10: `POSE` (13 bytes, client), `RESPAWN` (2 bytes, client), `WELCOME`, `ROSTER`, `SNAPSHOT`, `FIX`, `BYE`. Text frames are JSON with a field `t`; client messages stay under 512 bytes.

### A. Enter the game

1. The page opens (`/play/sakura.html`; `/play` after plan step 7). `identify()` in `net.js` asks who plays: `/api/guest/me` (opened from the guest page), `/api/games/garage` (games account), `/api/garage` (person); a JSON 401 means a visitor without an account; no JSON answer means no server, and the pass runs alone.
2. The socket opens on the door of that kind: `/api/play/sakura/ws`, `/api/games/play/sakura/ws`, `/api/guest/sakura/ws` or `/api/open/sakura/ws`, with `?car=0..9`. The server checks `Origin`, finds the person (`PlayEndpoint.WhoAsync`) and joins the relay.
3. Relay to page: `WELCOME` (my id, world number, hue), then `ROSTER` to everybody in the world.
4. **New.** Hub to page: `{"t":"room","kind":"lobby"|"private"|"link","n":5,"max":16,"race":null}`; `race` is `{"phase":"invite"|"grid"|"racing"|"result","laps":3,"ids":[2,5],"ms":4200}` when one is on (`ids` are relay ids, so the page can mark the racers' cars).
5. The page sends `POSE` 15 times a second while driving and 2 times standing (`world.js`), gets `SNAPSHOT` 15 times a second and draws the others (`PassLink.remotes()`). In the menu, the garage and a pause the car is sent standing (`poseOf`).

### B. A race from the lobby

1. Anybody in the room who is in no run sends `{"t":"race.start","laps":3}` (1 or 3; anything else becomes 3). At most one start per person per 30 s; a room has one race at a time and 20 s of rest after a result.
2. Hub, **only to the members of that world**: the starter gets `{"t":"race.wait","laps":3,"ms":10000}`, the others `{"t":"race.invite","by":"<name>","laps":3,"ms":10000}`. A room with a race on answers `{"t":"race.busy","n":4}`.
3. The others answer `{"t":"race.join"}` or `{"t":"race.decline"}`; a joiner gets `{"t":"race.joined"}`. The invitation ends after 10 s, or after 1 s once everybody has answered; at most 8 are in.
4. **Grid.** Hub to each racer: `{"t":"grid","slot":2,"x":..,"z":..,"h":..,"laps":3,"racers":["A","B"],"ids":[2,5]}`; to the rest `race.busy`. The page sends `RESPAWN`, puts its car on the slot with the pass's own `place`, locks the controls and sends the pose. The slots come from the track file (slice 1) and all lie inside the relay's spawn radius. A racer whose pose is not within 3 m of the slot after 10 s is out of the race and stays in the lobby.
5. **Countdown.** `{"t":"count","n":3}`, `2`, `1`, then `{"t":"go"}`. At "go" the hub looks at each racer's last pose: further than 3 m from the slot or faster than 1 m/s marks the run unclean (shown, never stored). This closes races review M8.
6. **Racing.** The page drives as always. For every accepted pose of a racer (`PoseAccepted`) the hub runs the race rules (section 3) and sends `{"t":"lap","lap":1,"of":3,"ms":81234,"pos":2}`, once a second `{"t":"prog","pos":2,"of":5,"lap":2,"laps":3,"ms":95000,"drift":18400}`, and at the end `{"t":"finish","pos":2,"ms":251900}`. The HUD shows the page's own live numbers and takes lap times, position and the final numbers from the server.
7. **Finishing.** After the first finish the others have 20 s. A run also ends at its time limit (laps x loop length at 8 m/s), which replaces the old flat 20 minutes.
8. **Result.** `{"t":"result","laps":3,"rows":[{"pos","name","car","ms","bestLap","drift","points","dnf","clean","newLap","newRace","newDrift"}]}` to the racers, shown 15 s (`[Back now]` possible). Bests are stored first (section 3).
9. **Back to the lobby.** `{"t":"back"}`: the controls are free again where the car stands. No socket closes, nobody reloads.

A **run alone** (time attack, or against the pass's bots) is `{"t":"race.start","laps":3,"solo":true}`: a run object of its own for that person, no invitation, straight to the grid. It blocks nobody.

### C. A private lobby

1. Create: `POST /api/sakura/rooms` gives `{id, code, expires}`. The menu shows the code (6 characters) and "copy link": `/play/sakura.html#room=<code>`; the code is in the fragment so no server log sees it (as guest links, AUTH-11).
2. Join: the page takes the code from the fragment or from the menu's field and posts it to `/api/sakura/rooms/join`; the answer is `{id, max, n}` or a failure code (`room_unknown` for unknown, ended and expired alike; `room_full`).
3. The page opens the pass socket with `&room=<id>`. The server checks the room again; a room that is not live is refused before the upgrade (HTTP 404), never moved to the public lobby without a word. Then flow A from step 3.
4. End: the creator ends it (`DELETE`), or it expires (default 4 h, at most 12 h). The members' sockets close with `BYE 7` within 30 s; the page asks `identify()` again and, still signed in, goes to the start lobby with a line of text.

### D. Leave and reconnect

- **Leave:** closing the tab or "Exit" closes the socket; the relay sends a new `ROSTER`, the hub a new count. In a race, leaving is DNF (the row stays in the result).
- **Hidden tab:** no poses are sent; after 30 s `BYE 4`. A racer is DNF then.
- **Connection lost:** `WorldClient` opens again after 1, 2, 4, 8 s. The new socket is a new relay id for the same person; the old one is replaced (`PersonSockets`, kind `Pass`). The page keeps the room id for the tab, so a private lobby is found again; a public driver lands in the first public world with room. A race is not rejoined in the first version (DNF).
- **`BYE` reasons** as `net.js` handles them today: 2, 3, 4 come back when driving again; 5 tries again after 30 s; 6 (another tab took over) and 7 (session or room ended) stay out.
- **Server restart:** worlds, races and runs are in memory and gone; private rooms are rows and are found again by their id.

### E. What a late joiner sees

`WELCOME`, `ROSTER`, then the snapshots: every car in the room at once, the racers in the middle of their race too. The `room` message says what is on: during an invitation the joiner gets `race.invite` with the time that is left and may join; later it gets `race.busy`, drives freely on the same road and watches. The first pose may be anywhere on the road (the relay does not bind it); the pass starts its car on the grid.

## 3. Who decides what

| Thing | Today | After this plan |
|---|---|---|
| Is a pose possible (rate, size, order, bounds, speed, jump, spin) | relay, with one top speed of 100 m/s for every car | relay, with each car's own top speed (slice 9) |
| Result of a race driven alone | **only stored**: the page posts laps, time, score; `POST /api/sakura/result` checks the range (3 laps, at least 20 s a lap), keeps it in `drift_pass_result` with `checked = false`, on no board | the hub follows the run on the socket (a solo run), so it is checked like any race; the post and its table go (slice 8) |
| Who is in a race, grid, start | nobody (no races on the pass) | hub |
| Laps, lap times, finish time, order | the page (`s >= lap * lengthM + startAt`, 3 laps) | hub: gates crossed in order between two accepted poses, the crossing time interpolated; a lap under `loop / (1.15 x top)` is refused |
| Drift score | the page | hub, from the judged poses with the pass's own formula; the page's number is a live display |
| Bests and boards | none for the pass | hub writes `drift_best_time`; guests, visitors without an account and unclean runs write nothing |
| Cars touching | bots only, on the page | nobody: people's cars pass through each other |

**The pass's rules become the server's (plan step 3).**

- **Laps.** A track file (slice 1) is made from `road.js` by a script and committed: the loop's length, 8 gates across the road (gate 0 at the pass's start line, `s = 23`), 8 grid slots in rows of two behind it, the half width. `RaceTrack` and `RaceRun` are used as they are (their gate, lap and plausibility logic is map-neutral by their members; `FromJson` was not read, the slice checks the fields). A node test proves the file still matches `road.js`.
- **Score.** The pass's formula today (`race.js`): the car drifts while `0.188 < |slip| < 1.36`, speed over 7 m/s, moving forward over 3 m/s, no impact, rear sliding; then `chain += dt x |slip|`, `combo = min(5, 1 + 0.94 x chain)`, `score += dt x v x |slip| x combo x 27`; 1.36 s without drift or any hit ends the chain. The formula moves unchanged into a small pure module, and the server gets the same in C# (`PassScore`), both proven by one vector file. The server cannot see "rear sliding" (not on the wire) and does not need it: it uses the judged slip instead.
- **One judgement of a pose** (`PoseJudge`, the fix the reviews ask for under races H2 and M1): speed = the smallest of the claimed speed, the way between two accepted poses over their time x 1.25 + 1, and 1.15 x top + 2; slip = the smaller of the claimed angle (at most 1.36 rad) and the angle between heading and the direction really travelled + 0.15 rad. Nothing is ever scored on a claimed number alone.

**How the two High findings of the races review are closed.**

- **H1, one global race hub.** The pass's hub has no global phase. It keeps a dictionary of rooms by relay world, each with at most one group race, and a dictionary of solo runs by person; every run has its own `RaceRun`, phase and time limit. `race.busy` only ever answers the members of the room whose race is on. Invitations, counts and results go to one world (this also closes M6). The old `RaceHub` is not changed; it goes with the old page (plan step 7).
- **H2, tandem boards score claimed values.** The pass has no tandem, and `PassEndpoint` does not attach the tandem trackers, so no row of kinds 3 and 4 can come from the pass. Everything the pass scores goes through `PoseJudge` from the first slice. `TandemTracker` and `TandemMatches` are removed with the old page; if tandem comes to the pass later, it is built on `PoseJudge`. Rows of kinds 3 and 4 that exist are the old maps' and are on no board of the pass.

Known edge: the pass's "back on track" moves the car up to 56 m back along the road. With real top speeds the relay's jump budget (about 0.5 s of driving) is smaller than that, so slice 9 must send it as a move the relay accepts or keep the budget wide enough; a move backwards can never win time.

## 4. Data and endpoints

Migration 019 is taken by `feat/sakura-online`. One new script (DATA-02: numbered, never edited afterwards):

```sql
-- 020_pass_room.sql: a private lobby of the Sakura pass. owner_id is a hub person or a games account
-- (no foreign key, as the game's other tables since 008: Drift.Owners deletes and exports by owner).
create table drift_pass_room (
  id          uuid primary key,
  owner_id    uuid not null,
  code        text not null check (code ~ '^[2-9A-HJ-NP-Z]{6}$'),
  max_players smallint not null default 16 check (max_players between 2 and 16),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  ended_at    timestamptz
);
create unique index drift_pass_room_code on drift_pass_room (code) where ended_at is null;
create index drift_pass_room_owner on drift_pass_room (owner_id);
```

The code is 6 characters from 32 without look-alikes, drawn with the platform's `RandomNumberGenerator` (C-13); it is short on purpose and guarded by the rate limit, the room's id (a random uuid) is what the socket carries. `Owners.cs` gets the table in its list (delete and export with the account).

Statements, each naming the owner (DATA-03):

```sql
insert into drift_pass_room (id, owner_id, code, max_players, expires_at) values ($2, $1, $3, $4, $5);          -- create, $1 = ctx.Owner()
select count(*) from drift_pass_room where owner_id = $1 and ended_at is null and expires_at > now();            -- the limit of 3
select id, code, max_players, expires_at from drift_pass_room where owner_id = $1 and ended_at is null and expires_at > now();
update drift_pass_room set ended_at = now() where id = $2 and owner_id = $1 and ended_at is null;                -- end
-- the one read that is not by owner, the door of a shared room (as GuestService.LinkActiveAsync for a link): it returns no owner
select id, max_players from drift_pass_room where code = $1 and ended_at is null and expires_at > now();         -- join by code
select max_players from drift_pass_room where id = $1 and ended_at is null and expires_at > now();               -- socket and the 30 s check
```

Bests need **no new table**: the hub writes through `IBestTimes` into `drift_best_time` with the pass's own map id **20** (the old maps use 0 to 7), kinds `Lap` (0), `Race` (1, only a run of the standard 3 laps) and `Attack` (5, the drift score of one whole clean run of 3 laps, which also closes M9). `GET /api/times?map=20` (exists) is the board once the track is in the dictionary it reads. Wins and podiums go through `IRaceStats` as today.

Endpoints, all under `/api` behind the base's guard and the same again under `/api/games` (the games account's door), as `PassResultEndpoints` does it:

| Endpoint | Does | Rules |
|---|---|---|
| `POST /api/sakura/rooms` `{max?, hours?}` | makes a room; `room_limit` at more than 3 live | SEC-03 (session; person from `ctx.Owner()`), SEC-04 (`X-Base: 1`, `Origin`), `Validator` (max 2..16, hours 1..12), DATA-03 |
| `GET /api/sakura/rooms` | the caller's live rooms, with how many are in each | SEC-03, DATA-03 |
| `DELETE /api/sakura/rooms/{id}` | ends the caller's room, the hub closes its sockets | SEC-03, SEC-04, DATA-03 (owner in the `where`; another person's id gives the same 404 as none) |
| `POST /api/sakura/rooms/join` `{code}` | code to room id; 10 tries a minute per person and per address | SEC-03, SEC-04, `Validator` (the code's pattern), `Error.TooMany` |
| `WS /api/play/sakura/ws?room=<id>` (and the games path) | joins the room's world | SEC-03; the socket's own `Origin` check (`RelayEndpoint.Serve`) |

Guests of a link stay in their link's world and visitors without an account in the start lobby (question 3), so the guest door and the open door get no room endpoints. Failure codes `room_unknown`, `room_full`, `room_limit` are stable codes with a German and an English text (I18N-02; the base's test fails for a code without a text). The texts inside the game go through the pass's own `t()`.

## 5. Wire budget

From the code: `POSE` 13 bytes + 6 bytes WebSocket header (client frames are masked) = 19 bytes, 15 a second moving, 2 standing, none hidden. `SNAPSHOT` 4 + 12 bytes per other car, + 2 bytes header up to 125 bytes of payload, + 4 above; 15 a second. No interest areas on the pass, so everybody gets everybody.

| | 8 in the room | 16 in the room |
|---|---|---|
| Up per player, driving | 19 x 15 = **285 B/s** | 285 B/s |
| Up per player, standing | 19 x 2 = 38 B/s | 38 B/s |
| Snapshot frame | 4 + 12 x 7 + 2 = 90 B | 4 + 12 x 15 + 4 = 188 B |
| Down per player | 90 x 15 = **1.35 KB/s** | 188 x 15 = **2.82 KB/s** |
| Per player and hour (down + up) | 4.9 + 1.0 = 5.9 MB | 10.2 + 1.0 = 11.2 MB |
| Room, server out | 8 x 1.35 = **10.8 KB/s** | 16 x 2.82 = **45.1 KB/s** |
| Room, server in | 8 x 285 = 2.3 KB/s | 16 x 285 = 4.6 KB/s |
| Frames per second, in and out | 120 + 120 | 240 + 240 |

Rare frames: `ROSTER` (2 + about 14 bytes per driver, so about 230 bytes at 16) goes to the whole room at every join and leave; `WELCOME` 4, `FIX` 8, `BYE` 2 bytes. A race adds **no pose traffic** (same socket, same frames), only text: `prog` about 90 bytes once a second per racer (8 racers: 0.7 KB/s for the room), `lap`, `count`, `go`, `finish` a handful per race, `result` about 170 bytes a row, 1.4 KB for 8, once. All eight public worlds full (128 drivers): 8 x 45.1 = 361 KB/s out. Not measured: these are sums from the frame layouts; slice 3 writes the measured numbers of two browsers into `STATE.md`.

## 6. Slices, in build order

`race.js` is also changed by the menu, practice and garage agents: slices that touch it (2, 6, 7) run one after another and after those branches are merged. "Par" names the slices that can run at the same time.

| # | Slice | Files | Tests | Checked by playing | Needs / Par |
|---|---|---|---|---|---|
| 1 | **Track file (built, 14 Dec).** A node script writes the pass's track (loop length, half width, 8 gates, 8 grid slots, bounds, map id 20) from `road.js`; the JSON is committed and loaded as a `RaceTrack` | `game/sakura/track.mjs`, `game/sakura/track.json`, `game/sakura/track.test.mjs` (all new); `src/Drift/Race/PassTrack.cs` (new: the loader, so `Program.cs` gets one line: the track is the keyed service `PassTrack.Key`, not in the old maps' list); `tests/Drift.Tests/PassTrackTests.cs` (new) | node: the file equals the script's output; gate 0 lies at `s = 23`; C#: every slot inside the spawn radius, a driven loop of the centreline counts one lap | nothing visible | none / Par 2, 3, 4a |
| 2 | **Score and judgement (built on `feat/pass-score`; tests green, the played lap is open; see `ARCHITECTURE.md` section 11).** The pass's score formula as a pure module used by `race.js` unchanged in behaviour; `PoseJudge` and `PassScore` in C# | `game/sakura/score.js`, `game/sakura/score.test.mjs`, `tests/vectors/pass-score.json`, `src/Drift/Race/PoseJudge.cs`, `src/Drift/Race/PassScore.cs`, `tests/Drift.Tests/PassScoreTests.cs` (all new); `game/sakura/race.js` (the six lines of the formula) | both sides read the vectors; a standing car claiming 37 m/s and 1.3 rad scores 0; a hit ends the chain | the score of one lap alone reads as before | none / Par 1, 3, 4a |
| 3 | **Rooms and the text channel.** *Built on `feat/pass-rooms-hub` (tests green; the two-browser check and the measured bytes are open; the page can also ask with `{"t":"room"}`, see `ARCHITECTURE.md` section 11).* The hub knows who is in which world and sends `room`; `PassEndpoint` passes `onText`, `joined`, `left`; `net.js` hands JSON in and out | `src/Drift/Race/PassHub.cs` (new), `src/Drift/Play/PassEndpoint.cs`, `src/Drift/Program.cs`, `game/sakura/net.js`, `game/sakura/net.test.mjs`, `tests/Drift.Tests/PassTests.cs` | two sockets in one world both get `room` with n = 2; a keyed world gets its own; a text over 512 bytes is ignored | two browsers: the counter follows joins and leaves; measured bytes per second go into `STATE.md` | sakura-online on dev / Par 1, 2, 4a |
| 4a | **Private rooms, data.** **Built** (branch `feat/pass-rooms-data`; `n` and `room_full` wait for the hub's count in 4b, see `ARCHITECTURE.md` section 11). Migration 020, the store, the four endpoints under both prefixes, `Owners.cs`, the three failure texts | `src/Drift/Migrations/020_pass_room.sql`, `src/Drift/Play/PassRooms.cs` (new: store and endpoints), `src/Drift/Owners.cs`, the app's text files (`wwwroot/i18n/de.js`, `en.js`), `tests/Drift.Tests/PassRoomTests.cs` (new) | another person cannot see or end my room; the fourth live room is `room_limit`; the eleventh join try in a minute is refused; an expired code is `room_unknown`; deleting the account deletes its rooms | none | none / Par 1, 2, 3 |
| 4b | **Private rooms, socket.** **Built** (branch `feat/pass-rooms-socket`; tests green, the two-browser check is open; a full room is also refused on the socket itself, see `ARCHITECTURE.md` section 11). `?room=<id>` becomes the world key; a dead room is refused before the upgrade; an ended room closes its sockets; `room_full` from the hub's count; `MaxWorlds` 40 | `src/Drift/Play/PassEndpoint.cs`, `src/Drift/Play/PassRooms.cs`, `game/sakura/net.js`, tests as in 3 and 4a | two people with the id share a world and a public driver is not in it; ending the room drops both within the check interval | two browsers in a room, a third in the lobby does not see them | 3, 4a |
| 5a | **A race in a room, server.** **Built** (branch `feat/pass-race`; tests green with a test clock and one run over real sockets up to "go"; judged results are kept as `checked = true` in `drift_pass_result`; also `race.leave` and the failure codes, see `ARCHITECTURE.md` section 11). Invitation, grid, countdown, racing, finishing, result, back, per room; the start check; the time limit per run | `src/Drift/Race/PassHub.cs`, `tests/Drift.Tests/PassRaceTests.cs` (new) | with a test clock: two rooms race at the same time; an invitation never reaches another world; a racer not on its slot at "go" is unclean; a silent run ends at its limit | none (no page yet) | 1, 2, 3 / Par 4b |
| 5b | **Runs alone and bests.** `solo` runs as their own objects; bests into `drift_best_time` (map 20) and the stats; nothing for guests, visitors without an account, unclean runs | `src/Drift/Race/PassHub.cs`, `src/Drift/Program.cs`, `tests/Drift.Tests/PassRaceTests.cs` | a solo run does not block the room's race; a 1-lap run writes no race time and no attack score; a guest's finish writes nothing | none | 5a |
| 6 | **The race on the page.** Invitation card, grid (`RESPAWN`, `place`, lock), countdown, laps and position from the server, result, back to free drive; the pass's bots are off in a shared race | `game/sakura/net.js`, `game/sakura/race.js`, `game/sakura.html`, `game/sakura/pass.css` | node: the message handling of `net.js` with a fake socket | two browsers, phone size and wide: start, 1 lap, result, back; a third browser joins late and watches; a tab closed in the race is DNF | 5a, the menu's free-drive state |
| 7 | **Lobby entries in the menu.** Create, code, copy link, join by code or by `#room=`, full, ended, "lobby 2", who is here | the menu agent's files (not read), `game/sakura/net.js` | node: `identify()` with a room | phone and wide, German and English: create on one device, join by link on the other | 4b, the menu |
| 8 | **Boards and the end of the unchecked post.** The board of map 20 in the game; solo runs replace `POST /api/sakura/result`; a script 021 drops `drift_pass_result` | board panel in the menu's files, `net.js`, `PassResults.cs` (removed), a migration (new) | the old endpoint is gone; the board shows only checked rows | a time driven alone appears on the board | 5b, 6 |
| 9 | **Each car's own top speed in the relay.** Measured top speeds of the ten cars instead of 100 m/s; "back on track" as a move the relay accepts | `src/Drift/Play/PassEndpoint.cs`, `game/sakura/net.js`, tests | a pose faster than the car's limit is refused; an honest recorded lap of each car passes | every car driven flat out downhill gets no `FIX` | 6 |

Every server slice with endpoints or sockets (3, 4a, 4b, 5a, 5b) gets the light security review before it is merged.

## 7. Open questions for the owner

1. **Where is the start lobby?** (a) On the pass itself, in free drive (recommended: people already meet there, a race starts where they stand). (b) On the practice ground.
2. **Who may make a private lobby?** (a) Every signed-in person and every games account, at most 3 at once (recommended). (b) Only the administrator, as guest links today.
3. **May visitors without an account enter a private lobby with the link?** (a) No, they drive in the start lobby; friends without an account get a guest link (recommended: fewer doors). (b) Yes.
4. **How many in a room and in a race?** (a) 16 in a room, 8 in a race (recommended: what the relay and the phone budget were sized for). (b) 8 and 6. (c) More than 16, with interest areas switched on.
5. **Where does a race run?** (a) On the same road, the others keep driving and watch, cars pass through each other (recommended: no second connection, nothing reloads). (b) In a hidden room of its own.
6. **The pass's bot cars?** (a) Only when driving alone; none in a shared lobby or race, since every device would see different bots (recommended). (b) Always, each device its own.
7. **Laps of a race?** (a) The starter picks 1 or 3, default 3; only 3-lap runs reach the race board (recommended). (b) Always 3, as the pass today.
8. **Losing the connection in a race?** (a) DNF, as in the old game (recommended for the first version). (b) 15 s to come back.
