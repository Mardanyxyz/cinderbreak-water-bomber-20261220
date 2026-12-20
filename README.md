# Cinderbreak — Alpine Water Bomber

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Mardanyxyz/cinderbreak-water-bomber-20261220/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Mardanyxyz/cinderbreak-water-bomber-20261220/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

![License: MIT](https://img.shields.io/badge/license-MIT-green)
![No build step](https://img.shields.io/badge/build-none-blue)
![Offline](https://img.shields.io/badge/plays-offline-orange)
![Node 22](https://img.shields.io/badge/node-22%2B-brightgreen)

Pilot the CB-9 Pelican, an amphibious water bomber, over the valley of Lake
Miren. Skim the lake to scoop six tonnes of water, thread the smoke columns,
and lay the load exactly on the fireline before the front reaches the village
of Brighthollow. Wind drifts your plume, a full tank raises the stall, heat
over the column chews the hull, and fuel turns every sortie into decisions:
another pass, or put her on the strip and patch up.

Built for the make.fun bounty
[Make the best flight game](https://make.fun/c/best-flight-game-20261219-1200).

## Play

Open `game/index.html` in a desktop browser — no build step, no network.
Or serve it locally:

```sh
node serve.ts        # http://localhost:8080
```

## Controls

| Input | Action |
| --- | --- |
| Mouse / ← → | bank and turn |
| Mouse / ↑ ↓ | pitch |
| W / S or Shift / Ctrl | throttle |
| Space / click | drop the load |
| Fly low over the lake | scoop (probes bite by themselves) |
| Touch down gently | land on the strip or lake to refuel + repair |
| C | camera: chase / cockpit |
| P | pause |
| M | mute |
| R | restart sortie |

## Sorties

1. **First Smoke** — five cells on the east ridge; learn the scoop.
2. **The Village Line** — seven cells walking toward Brighthollow; hold the line.
3. **Ember Storm** — nine cells at dusk, gusting wind, short fuel.

Each sortie grades S/A/B/C on score, accuracy, time, fuel and hull.

## How it is built

Plain ES modules, Canvas 2D, procedural WebAudio, zero assets:

- `game/src/config.js` — aircraft numbers, palettes, the three sorties
- `game/src/terrain.js` — analytic valley heightfield, lake, strip, village, fire cells
- `game/src/flight-model.js` — energy flight model, scoop/drop/landing rules
- `game/src/missions.js` — sortie director: wind, fire spread, scoring, grades
- `game/src/renderer.js` — chase-camera terrain mesh, forest, fire, target ring
- `game/src/aircraft-art.js` — the Pelican and cockpit frame, drawn vectorially
- `game/src/hud-instruments.js` — lit gauges, tapes, heading ribbon, minimap
- `game/src/particles.js` — smoke, flame, embers, spray, drop plume
- `game/src/input.js`, `game/src/audio.js`, `game/src/boot.js`

## Tests

```sh
node test/sim-test.mjs   # deterministic flight-model + director tests
node main.ts             # hand-in: copies game/ + screenshots/, writes dossier.json
```

## License

MIT — see [LICENSE](LICENSE).
