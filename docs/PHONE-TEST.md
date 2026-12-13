# Phone test: ten minutes on a real phone

Nobody has played the game on a real phone yet (see "Not checked" in [STATE.md](STATE.md)). This list is for that test. The headless pictures cannot show frame rate, thumb reach or heat.

## What to open

Replace `<host>` with the address of the running app. Open these in the phone's own browser, in portrait first.

1. `https://<host>/play/?tier=low` : the game with the low graphics tier. Sign in or take a guest link (Settings, "Guest link").
2. `https://<host>/play/lab-touge.html?tier=low` : the touge pass test page.
3. Once more with `?tier=medium` on page 1 if page 1 felt smooth.

## What to try (about ten minutes)

1. **Drive:** gas, brake, steer with the arrow buttons. Do the buttons answer at once?
2. **Drift:** at speed, steer hard and hold GAS. Does the car slide and does the score count?
3. **Handbrake:** press HAND in a corner. Can you reach it while holding GAS and an arrow?
4. **Camera:** change chase, bonnet and cockpit (the camera chip).
5. **Race with a guest link:** make a guest link in Settings, open it on a second device or browser, start a race from the lobby, finish it, look at the result card.
6. **Sound:** switch sound on and off with the chip. Is it too loud or too thin on the phone speaker?
7. **Rotate the phone:** portrait to landscape and back. Does the layout follow, and do the buttons stay reachable?
8. **Touge page:** drive a few hundred metres. Does it stay smooth?

## What to note

- Phone model and system version, browser and its version.
- Smooth or not: roughly how many pictures a second, when it stutters (start, smoke, bends).
- Are all buttons reachable with the thumbs? Any button too small, too close to another, or under the notch or the browser bar?
- Does the browser steal a gesture (pull to refresh, back swipe, zoom)?
- The phone's temperature after the ten minutes.
- Anything odd: wrong colours, missing parts, sound that cuts out, texts cut off.

A screenshot of anything odd helps; with `?debug=1` on the page address the game also shows its frame time.

## How to send it back

Write the notes as a short list (one line per point above) and send it, with the screenshots, to whoever asked for the test. Do not put the app's address or any account name into a public place.
