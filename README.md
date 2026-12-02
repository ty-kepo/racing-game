# Ember Peak GP — a three-lap volcano grand prix

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/ty-kepo/racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/ty-kepo/racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

An entry for the make.fun bounty [Make the best racing game](https://make.fun/bounty/best-racing-game-20261202-2000).

Six cars, three laps, one live volcano. Ember Peak GP is a top-down
grand prix around two original circuits: the fast, flowing **Ember Peak
Ring** with its mean hairpin, and the tight **Lagoon Serpent** where
grip beats top speed. Pick one of three cars that genuinely drive
differently, brake early for the corners that demand it, drift to
charge your turbo, and keep five rubber-banded rivals honest all the
way to the chequered flag.

## How to play

Serve the game locally, then open it in a desktop browser:

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network: `game/` is plain static files.

| Input | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake · reverse |
| A D / ← → | Steer |
| Space | Handbrake drift (charges turbo) |
| Shift / X | Turbo boost |
| Hold mouse | Steer toward the pointer |
| Mouse click | Pick car / circuit · start · results buttons |
| R | Reset car to the track |
| P / Esc | Pause |
| M | Mute |
| Enter | Start race · race again |

## The race in ten seconds

- **Lights out:** three reds, then green. You start P4 of 6 — the
  first corner is busy.
- **Lap counter, position, timing tower** sit at the top; the
  **speedometer** (km/h dial + turbo meter) bottom right; the
  **minimap** bottom left shows the whole circuit and every car.
- **Corners reward early braking:** a BRAKE warning flashes when you
  arrive too hot, kerbs and tire stacks mark the apexes, and braking
  boards (100 / 50) guard the hairpin.
- **Drift to go faster:** handbrake drifts lay smoke and skid marks
  and charge the turbo meter. Boost down the straights.
- **Grass is slow, walls scrape:** runoffs forgive, the barrier
  doesn't. Wrong-way and off-track warnings keep you honest.
- **The field stays close:** five named rivals with different cars and
  braking nerve, plus a gentle rubber band, keep the fight alive for
  all three laps. Results show full standings, gaps and best laps.

## The cars

- **Kestrel GT** — balanced coupe. Brakes late, forgives early throttle.
- **Banteng R** — muscle brute. Fastest on the straight, tail-happy in corners.
- **Cendera Rally** — rally hatch. Huge grip, launches out of hairpins.

## Layout

- `game/` — the playable game: `index.html`, `style.css`, and one
  module per job under `game/src/` (config, random, track, physics,
  ai, world, input, audio, render, shots, main).
- `main.ts` — hands the entry in: copies `game/` and `screenshots/`
  to the output and writes `dossier.json` with the vendored library.
- `screenshots/` — four real frames of the game: a lap-2 battle at the
  finish line, a hairpin drift, the start grid under the lights, and
  the results table.
- `serve.ts` — a tiny local static server for play-testing.

All art is drawn in code, all sound is synthesized with WebAudio, and
the game makes no network request.
