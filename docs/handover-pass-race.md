# Hand-over: feat/pass-race (slice 5a, a race in a room on the server)

- **Done and committed:** the race of a room in `src/Drift/Race/PassHub.Race.cs` (invitation, grid, countdown with the start check, racing, finishing, result, back, time limit, leaving), judged results stored as `checked = true` (`PassResults.cs`), the failure texts, the `net.js` helpers, `tests/Drift.Tests/PassRaceTests.cs`, `ARCHITECTURE.md` section 11 and the plan row. dev was merged in twice (0.9.0; career, workshop, gamepad).
- **The payout:** the hub calls `PassHub.RacePay` beside the store (once per stored result: the race's name, the judged drift points, the place; never a guest). The page's result post pays nothing.
- **Wired:** `Program.cs` gives the hub `PassEndpoint.Pays(career)` = `Career.EarnRaceAsync(person, race, driftPoints, place, online: true)`; a test with the real career and the real store proves the ledger lines of a finished race and none for a guest. Not covered by a test: the one line in `Program.cs` that passes it.
- **Open:** runs alone and the boards (slice 5b), the race on the page (slice 6).
- **Checks:** `devq nice -n 10 scripts/test.sh` and the JS tests (commands in the brief). Nothing was pushed.
