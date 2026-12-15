# Drift

A small online **drift racing game** for the browser. Slide a car through mountain bends, chase points for angle, speed and chains, and race your friends.

![The main menu of drift on the Sakura pass at sunset](docs/screenshots/readme/menu.png)

## What it does

- **Real drifting, on a phone too.** The car has tyres that slip, a handbrake and a counter-steer aid. Touch buttons and keyboard both work.
- **A drift score that rewards style:** points for angle, speed and long chains, in a race over three laps against other cars.
- **Twelve cars from real models,** from a small hatchback to a mid-engined coupé, each with its own weight, power and gearing, with the rims, glass and lamps their makers gave them.
- **A practice ground:** a marked drift course, donut circles, a figure eight, a slalom and things to knock over, with exercises to tick off.
- **Drive together, public or private:** everybody at a place sees the others drive, with their names, and cars touch each other. A private room with a link works for guests too.
- **A workshop with real parts:** engine, turbo, exhaust, suspension, brakes, tyres and more in stages, then fine tuning with big sliders, with the car standing in a workshop hall. Body kits, rims, wings, exhaust tips and brakes change how the car looks, in a workshop hall with real light.
- **A meeting place:** a car park where everybody who is online gathers, with a gate onto the pass, a horn and a flash of the lights.
- **More places, any weather:** a harbour circuit, a night descent and a car park, by day, at night and in the rain.
- **Controller and two players at one screen:** a gamepad works everywhere, and two can drive side by side in split screen.
- **One menu for everything,** made for a phone held upright or sideways and for a wide screen.
- **Nothing to install for players:** it runs in the browser.

<p>
  <img src="docs/screenshots/readme/race.png" alt="A race on the Sakura pass with the drift score, the lap and the position" width="480">
  <img src="docs/screenshots/readme/practice.png" alt="Sliding around a post on the practice ground, with the list of exercises" width="480">
</p>
<p>
  <img src="docs/screenshots/readme/practice-top.png" alt="The practice ground from above: the drift course, the circles and the figure eight" width="480">
  <img src="docs/screenshots/readme/menu-phone.png" alt="The main menu on a phone held upright" width="240">
</p>
<p>
  <img src="docs/screenshots/readme/workshop.png" alt="The workshop: parts in stages for the chosen car" width="480">
  <img src="docs/screenshots/readme/meet.png" alt="The meeting place, a car park at sunset with the gate onto the pass" width="480">
</p>

The names and numbers in the pictures are made up.

## Install it from nothing

You need Docker with Compose. Everything the server keeps lives in one volume. The Compose file has no variables and no secrets (the database password is made at the first start).

```bash
git clone <this repository>
cd drift
docker compose up -d --build
docker compose logs app          # shows the setup code for the first account
```

Open `http://localhost:8080`, enter the setup code and make the first account (it becomes the administrator). Pick a car in the garage and press *Drive*. A friend gets in through a guest link (Settings). The port is open to this machine only; put a reverse proxy with HTTPS in front of it to let others reach it. To back everything up, back up the `data` volume.

To try only the game, with no server and no account, serve the repository folder with any static file server and open `game/sakura.html`, for example `python3 -m http.server 8150` and then `http://127.0.0.1:8150/game/sakura.html`.

## More

- [Controls](docs/CONTROLS.md): keyboard, controller and touch
- [Architecture](docs/ARCHITECTURE.md): how the game and the server work together
- [Deploying](docs/DEPLOY.md): running it on a server behind a proxy
- [Vision](docs/VISION.md), [Roadmap](docs/ROADMAP.md) and the [current state](docs/STATE.md)
- [Testing on a phone](docs/PHONE-TEST.md)
- [Assets and credits](docs/ASSETS.md)

## Licences and credits

- **three.js** 0.187.0 is used under the **MIT licence**, vendored in `vendor/three/` with its licence file and checksums (`vendor/README.md`).
- Other libraries: Npgsql (PostgreSQL License), Konscious.Security.Cryptography.Argon2 (MIT), .NET and PostgreSQL (see the list).
- Every outside asset is listed with author, source and licence in [`game/data/credits.json`](game/data/credits.json) (the game's *Credits* page shows that file) and [`docs/ASSETS.md`](docs/ASSETS.md).
- The car models come from their makers under Creative Commons licences; six of them allow **non-commercial use only** (CC BY-NC), so this game must not be sold or used to earn money while they are in it.
- **The code has no licence file yet.** Until one is added, all rights are reserved: looking is welcome, copying is not.

Contributions are not being taken at the moment.
