# Hand-over: feat/net-collision (contact between people on the pass)

- **Cause found:** there was no contact between people at all (the contact loop knew only the page's car and the bots), and the picture of another car is 6 to 29 m behind the real one. Measured with the rig; written down in PLAN-SAKURA.md "Online contact".
- **Done:** `game/sakura/netcontact.js` (bodies of the others where they are now, hold after a hit, a hit only one page felt, ghost rules), hooks in `dynamics.js` (`contacts(others)`, `body(model)`), `contact.js` (`overlap`), `net.js` (`latest`, `lead` with the room question, ghost bit in `poseOf`), `remote.js` (cars drawn at their bodies when near, pale look of a ghost), three lines in `race.js`. Rig `game/sakura/netrig.mjs`, tests `game/sakura/netcontact.test.mjs`.
- **Checked:** the whole JS suite (508 tests) is green; the pass's page loads and runs in headless Chromium at 812x375 with the changes (meeting place, no script error).
- **Not checked:** two cars in one browser picture (the pale look of a ghost, the mix between body and smooth picture, a phone, light and dark), nothing was played by two people. .NET tests were not run (no server file changed).
- **Next step:** two browsers against a local server, one throttled; look at the pale car in light and dark; then a hit in a drift in the rig.
- **Check:** `node --test game/sakura/netcontact.test.mjs` through the node container (see CLAUDE.md), then the whole JS suite.
