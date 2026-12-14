# Security review: the Sakura pass online (14 December 2026)

Read-only review of `PassEndpoint.cs`, `PassRooms.cs`, `PassHub.cs`, `PassResults.cs`, `PassTrack.cs`, migrations 019 and 020, `net.js`, `remote.js` on `dev`, before slice 4b. No high finding.

| # | Severity | Where | Attack | Fix | State |
|---|---|---|---|---|---|
| 1 | Medium | `server/Relay/RelayEndpoint.cs` (kick), used by `PassEndpoint.cs`, `PassHub.cs` | A socket the relay kicks is never closed by the server when the client ignores the close: open-door slots stay taken (all 96 in a few minutes from one address), a ghost member stays in the hub and the room count is one too high | End the receive when the relay closes the peer (cancel shortly after the close, or abort the socket). Same as relay review H1 of 13 December | open |
| 2 | Low | `PassHub.cs` text handling | `{"t":"\ud800"}` makes `GetString()` throw an exception that is not caught: an error log per try, the handler dies | Catch `InvalidOperationException` too | open |
| 3 | Low | `OpenPlay.cs` through `PassEndpoint.cs` | On the open door the id comes from the client; whoever knows a person's id can push that person's pass socket out | Do not register open visitors under a client id on the pass | open |
| 4 | Low | `PassRooms.cs` | Ended rooms are never removed: one account can add about 14 000 rows a day | Delete the owner's dead rooms inside the create transaction | open |
| 5 | Low | `PassRooms.cs` | Nine self-registered games accounts can hold all 27 rooms | A share of the 27 for games accounts, or a create limit per address | open |
| 6 | Low | `PassEndpoint.cs` | No socket door asks the ban list: a banned address reconnects through the open door | Check the ban before serving, answer 403 | open |

Found sound: the session on every door; the owner from the session and named in every statement; the origin check on the upgrade; room limits under one lock; join tries counted before the lookup with one answer for unknown, ended and foreign; hub messages only to the room's members, no client text relayed; text limits; names drawn on a canvas, not as markup; no secrets or personal data in logs.

Not looked at: the `?room=` socket side (slice 4b), `race.js`, the proxy and forwarded-address setup, the relay's pose checks.
