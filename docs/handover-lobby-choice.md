# Hand-over: feat/lobby-choice (14 December 2026)

Public or private at every place (the design: [PLAN-SAKURA.md](PLAN-SAKURA.md), "Public or private"; the server: [ARCHITECTURE.md](ARCHITECTURE.md) section 11, "Places").

- **Server (commit "Pass server: a world per place ..."):** `PassEndpoint.cs` reads `?place=meet|practice`, `PassHub.cs` has `KeyOf`, `Split`, `PlaceOf`, counts a room over its places and sends `place`, `names`, `all`, `away` in the `room` message; `PassRooms.cs` has the door by code for people without an account (`/api/open/sakura/rooms/join`); guests and visitors come into a room with `?room=<id>`. No migration, no relay change. Tests: `tests/Drift.Tests/PassPlaceTests.cs`.
- **Page (commit "Lobby panel ..."):** `game/sakura/lobby.js` (logic and panel), `lobby.css`, `lobby.test.mjs`; one line each in `menu.js` (the button), `race.js` (`attachLobby`), `sakura.html` (the style); `practice.js`: `apart` is now "until the server said this socket is on the practice ground", and the others stand level on the pad.
- **Checked / not checked:** see the end of this file; keep it current.

## Open

- A visitor without an account can enter a room but not make one (the rooms' table has an owner). Question for the owner.
- The invitation link has no `from`: somebody with a games account is found by a second ask (`lobby.js`, `who`), everybody else comes as a hub person or as a visitor.
- Not built: a second public world of a place filling up is only covered by the key logic, not driven over sockets (the relay allows 16 sockets per address, so a test cannot open 17).

## State of the checks

- .NET: 340 of 340 green (before the merges of dev of the late evening; `PassPlaceTests` has five tests). JS: 499 of 499 green at the same point.
- After the last merges of dev (twelve cars, online contact) the tests have to run once more; see the report of the build agent.
- Pictures of the panel (375x812, 812x375, 1280x720) are taken with a made-up server (scratch only, not in the repository).
