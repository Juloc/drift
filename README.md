# Drift

A small online **drift racing game** for the browser. Slide a car through mountain bends, chase points for angle, speed and chains, and race your friends.

![Drifting on the Sakura pass at sunset](docs/screenshots/readme/sakura-pass.jpg)

## What it does

- **Real drifting, on a phone too.** The car has tyres that slip, a handbrake and a counter-steer aid, in an *Arcade* and a *Pro* feel. Touch buttons, keyboard and game controller all work.
- **A drift score that rewards style:** points for angle, speed and long chains, and a bonus when two cars slide together in tandem.
- **An open lobby:** everybody who is online drives in the same world. Start a race on the spot, with a grid, laps, results and boards.
- **The Sakura pass:** a sunset mountain pass with cherry trees, a race over three laps, a garage with steering settings and a technique view that shows the car's chassis and tyres at work.
- **Places to drive:** several maps, from a car park to a mountain pass, several cars, three cameras, damage you can switch off, and a creative mode with no scores.
- **Play alone or invite friends:** time trial, training against your own best lap, challenges with stars, and guest links so a friend needs no account.
- **Nothing to install for players:** it runs in the browser, with engine and tyre sound made on the spot.

<p>
  <img src="docs/screenshots/readme/drive-phone.jpg" alt="Driving on a phone in landscape with the touch controls" width="480">
  <img src="docs/screenshots/readme/result.jpg" alt="The result card after a run" width="480">
</p>
<p>
  <img src="docs/screenshots/readme/drive-wide.jpg" alt="Drifting a hairpin on the touge pass" width="480">
  <img src="docs/screenshots/readme/touge-pass.jpg" alt="The touge pass, climbing in the evening light" width="480">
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

To try only the game, with no server and no account, serve the repository folder with any static file server and open `game/index.html`, for example `python3 -m http.server 8150` and then `http://127.0.0.1:8150/game/index.html`.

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
- **The code has no licence file yet.** Until one is added, all rights are reserved: looking is welcome, copying is not.

Contributions are not being taken at the moment.
