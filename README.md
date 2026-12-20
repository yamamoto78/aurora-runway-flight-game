# Aurora Runway — Dawn Courier

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/yamamoto78/aurora-runway-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/yamamoto78/aurora-runway-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A complete, original flight game that runs offline in a desktop browser from
its own files. One little low-wing courier plane, one coastal valley at dawn —
sea and harbour to the west, the river and Emberwick town to the east,
mountains on the rim, and the aurora still burning overhead. Everything is
drawn and synthesised in code: a shaded 3D terrain mesh, a faceted aircraft,
lit instruments, engine and wind audio. No network, no external assets.

## How to play

Serve the folder and open the game:

```sh
node serve.ts        # then open the local address it prints
```

Pick a contract on the board (keys **1–4**, weather with **D**, or click),
then fly it and land back on the runway to finish.

### Contracts

1. **Dawn Ring Run** — thread all 8 aurora rings over the valley, then land
   for a bonus. Centred, fast passes score more.
2. **Courier Drops** — drop a crate (**B**) into each glowing yard: Emberwick,
   the harbour pier, North Hollow. You carry 6 crates for 3 yards; low and
   slow drops land closer to centre.
3. **Greased Landing** — you start on final in a crosswind. Touch down gently
   on the yellow marks (watch the PAPI lights: two white, two red), stop on
   the runway, and get graded.
4. **Free Flight** — no contract. Chase the aurora, buzz the town, practise.

Three weathers (Calm dawn / Sea breeze / Aurora storm) trade wind, gusts and
starting fuel against a score bonus. Fuel burns with throttle; park on the
apron by the hangars and the crew refuels and patches the airframe while the
clock runs. Bend her too hard — gear-up arrivals, stalled drops, mountain
sides — and the contract is lost.

### Controls

| Input | Action |
| --- | --- |
| ↑ / ↓ or W / S | Pitch (climb / descend) |
| ← / → or A / D | Bank and turn (rudder on the ground) |
| Shift / Ctrl or + / − | Throttle up / down |
| Mouse drag / wheel | Steer / throttle |
| F | Flaps |
| G | Landing gear |
| Space | Airbrake (wheel brakes on the ground) |
| B | Drop cargo crate |
| C | Chase / cockpit camera |
| P or Esc | Pause |
| R | Restart contract |
| M | Mute |

The HUD carries airspeed and altitude tapes, a heading ribbon, an artificial
horizon, throttle/fuel/airframe gauges, a mission panel and a valley minimap.
Take off by opening the throttle (Shift), rotating gently past ~65 knots, and
remembering the gear (G) once you are climbing away.

## Tech

Plain ES modules under `game/src/`, one job per file: `config` (tuning and
contracts), `world` (analytic terrain height field and set dressing),
`physics` (flight model, ground contact, landing grades), `missions` (rules
and scoring), `aircraft` (faceted 3D model and cockpit), `render` (pinhole
camera, painter-sorted terrain, sky, runway, rings), `hud` (instruments and
screens), `input`, `audio` (synthesised engine/wind/chimes), `shots`
(deterministic screenshot scenes and the scripted self-test), `main` (loop
and screen flow).

Screenshot scenes: `?shot=cover|rings|landing|mission`.
Self-test: `?autotest=1` runs scripted takeoff, ring, drop, landing, crash
and fuel checks and reports into the page title and console.

`main.ts` hands the game in: it copies `game/` and `screenshots/` to the
output directory and writes `dossier.json` with the vendored make.fun library.
