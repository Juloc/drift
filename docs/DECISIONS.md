# Decisions

One line per decision, newest last, with its reason. Larger plans live in their own pages.

- **2026-12-13, look route: the "Sakura Pass" study becomes drift's look** (owner). The owner built a playable one-file study of the pass: a painted sunset panorama as the far backdrop, a low-poly near world (cherry trees, conifers, rocks, rails, chevron boards, lanterns), a light shader tuned to the picture's colours, tyre smoke and a glass HUD. Its parts move as modules into drift's touge; drift's network, track system and races stay. One map and one car first, then more. *Why:* it matches the owner's mockups better than anything drift has drawn so far, and it is route A (painted panorama far, 3D near) already working. **Not now:** the owner wants it written down only; nothing is built until drift is started again after the base apps. The plan is in [STATE.md](STATE.md) under "Look plan: Sakura".

- 2026-12-14: The game is exactly the Sakura pass as the owner's study builds it; nothing of drift's old game page is carried over, only the server (accounts, guests, relay, races, boards) stays. Reason: the owner judges the study's picture and technique far better than the old game.
- 2026-12-14: Downloaded cars are imported whole by `tools/cars/import_car.py` into `game/assets/cars/real/` (all triangles, the author's materials and textures; only turned, scaled, grounded, wheels on four nodes; front at +z and `wheel_fl` at -x as in the older files). Reason: the reduced and repainted imports looked broken. Files of CC BY-NC downloads are not committed until the owner decides (docs/ASSETS.md).

- 2026-12-14: Six car models under CC BY-NC 4.0 (S13, 180SX, Onevia, Sileighty, 300ZX, M3 E30) are used and committed, marked as non-commercial in the car table. Reason: the owner's yes; drift is private and earns no money, and the mark lets them be removed in one place if that changes.
