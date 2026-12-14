# Security review: the Sakura pass online (14 December 2026)

Read-only review of `PassEndpoint.cs`, `PassRooms.cs`, `PassHub.cs`, `PassResults.cs`, `PassTrack.cs`, migrations 019 and 020, `net.js`, `remote.js` on `dev`, before slice 4b. No high finding.

| # | Severity | Where | Attack | Fix | State |
|---|---|---|---|---|---|
| 1 | Medium | `server/Relay/RelayEndpoint.cs` (kick), used by `PassEndpoint.cs`, `PassHub.cs` | A socket the relay kicks is never closed by the server when the client ignores the close: open-door slots stay taken (all 96 in a few minutes from one address), a ghost member stays in the hub and the room count is one too high | End the receive when the relay closes the peer (cancel shortly after the close, or abort the socket). Same as relay review H1 of 13 December | fixed: 43ecca3 (merge of `fix/relay`: a closed socket is aborted after 5 s, one send takes 10 s at most), 86e1713, test at the pass's door fbb8265 |
| 2 | Low | `PassHub.cs` text handling | `{"t":"\ud800"}` makes `GetString()` throw an exception that is not caught: an error log per try, the handler dies | Catch `InvalidOperationException` too | fixed: e842ecf |
| 3 | Low | `OpenPlay.cs` through `PassEndpoint.cs` | On the open door the id comes from the client; whoever knows a person's id can push that person's pass socket out | Do not register open visitors under a client id on the pass | fixed: 1c17ad4 (an id made by the server for each socket; the old lobby's derived key came with 43ecca3) |
| 4 | Low | `PassRooms.cs` | Ended rooms are never removed: one account can add about 14 000 rows a day | Delete the owner's dead rooms inside the create transaction | fixed: d26bc9c |
| 5 | Low | `PassRooms.cs` | Nine self-registered games accounts can hold all 27 rooms | A share of the 27 for games accounts, or a create limit per address | fixed: 0f2338f (at most 6 live rooms made from one address) |
| 6 | Low | `PassEndpoint.cs` | No socket door asks the ban list: a banned address reconnects through the open door | Check the ban before serving, answer 403 | fixed: c2bedbf (the pass's four doors; the old lobby's and the race's doors do not ask yet) |

Found sound: the session on every door; the owner from the session and named in every statement; the origin check on the upgrade; room limits under one lock; join tries counted before the lookup with one answer for unknown, ended and foreign; hub messages only to the room's members, no client text relayed; text limits; names drawn on a canvas, not as markup; no secrets or personal data in logs.

Not looked at: the `?room=` socket side (slice 4b), `race.js`, the proxy and forwarded-address setup, the relay's pose checks.

## Fixed (14 December, branch `fix/pass-online`)

Each finding has a test that fails without its fix (run once with the six fixes switched off: the eight tests below failed, with them 295 of 295 pass): 1 `A_dropped_driver_whose_page_never_answers_the_close_leaves_the_room_and_frees_the_place` and `A_closed_visitor_whose_page_never_answers_the_close_frame_still_ends_within_the_grace_and_leaves`; 2 `A_text_that_breaks_the_parser_is_dropped_and_the_hub_never_throws` and the half character in `A_text_is_read_only_small_and_well_formed_and_says_nothing_about_who_sent_it`; 3 `On_the_pass_a_visitor_without_an_account_is_never_known_by_an_id_its_page_sent`; 4 `Making_a_room_removes_the_owners_rooms_that_are_no_longer_live_and_nobody_elses`; 5 `Rooms_made_from_one_address_are_limited_whoever_makes_them`; 6 `A_banned_address_gets_no_pass_socket_through_any_door`. Finding 1 was also tried against the small local server (Kestrel) with a client that never answers: Bye and the close frame at 30 s of silence, the connection ended by the server 5 s later.

**The `?room=` side (slice 4b), looked at for the same six kinds:** the ban check and the 5 s end of a dropped socket cover its doors (both tests above go through `?room=`); the room's id is only a question to the database and never a key from the page; a guest and a visitor without an account get 404; nothing a hostile address can raise goes uncaught. Left as it is, and no security problem: a person whose own old socket still counts in a **full** room is told "full" (409) until that socket ends (at once for a page that answers, 5 s for one that does not, up to 35 s for a connection that died silently), because the count is asked before the old socket is replaced.

**Seen next to it, not fixed here (the old lobby, outside this review):** `RaceHub.OnLobbyText` and `ChallengeTracker.OnText` read the type with `GetString()` after catching only `JsonException`, so finding 2 holds for the old lobby's socket too; and finding 6 holds for the old lobby's and the race's socket doors.
