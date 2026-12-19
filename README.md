# Skybound: Lantern Run

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/2wsdgv/skybound-lantern-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/2wsdgv/skybound-lantern-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

An entry for the [make.fun "Make the best flight game" bounty](https://make.fun/bounty/best-flight-game-20261219-1200).

Golden hour over an island archipelago. You are the dusk courier pilot of
**SKY-1**, a cream-and-crimson prop plane. Fly the twelve gold rings strung
around the islands — over the harbour town, past the wind turbines, through
the crater gate of Mount Ember — gathering floating paper lanterns as you
go. Every ring buys back a little daylight; the light is always going.
Land back on runway 36 before dark to light the lanterns and win.

## Play

Open `game/index.html` in a desktop browser — it runs offline, even from
`file://`, with no build step and no network requests. Or serve the folder:

```sh
node serve.ts   # then open http://localhost:8080
```

### Controls

| Input | Action |
| --- | --- |
| Mouse (offset from centre) | bank & pitch — the mouse is your stick |
| `A`/`D` or `←`/`→` | bank and turn |
| `W`/`S` or `↑`/`↓` | climb and dive |
| `Shift`/`Ctrl`, `R`/`F`, mouse wheel | throttle |
| Hold mouse button or `Space` | boost |
| `C` | chase / cockpit camera |
| `P` or `Esc` | pause |
| `M` | mute |
| `Enter` | take off / fly again |

## The sortie

- **Twelve rings, in order.** The next gate is gold, with a beacon pillar,
  a compass diamond and an off-screen arrow. Dead-centre passes and
  combos score more; each ring adds 9 seconds of dusk light.
- **Lanterns** float between rings: +150 points and a splash of fuel.
- **Fuel, hull, daylight** are your three clocks. Land on the strip any
  time to refuel and repair, then rotate and fly on — but a bounced,
  fast or crooked arrival bends the aeroplane, and the sea is unforgiving.
- **Real flight feel:** banked turns, stall with nose-drop, overspeed
  airframe stress, veering dusk wind, PAPI glidepath lights, a windsock,
  and a ground shadow to judge the flare.
- **Win** by flying all twelve rings and landing home; your grade runs
  from D (home safe) to S (Lantern Legend). **Lose** to a crash, a
  ditching, a break-up, or darkness over the water.

## How it is built

No libraries, no images, no audio files — a hand-rolled software 3D
pipeline on a 2D canvas, and WebAudio synthesis for the engine, wind and
chimes.

- `game/src/world.js` — the archipelago: island heightfield, runway shelf,
  ring course, lanterns, seeded scenery (pines, harbour houses, turbines,
  boats, clouds, lighthouse).
- `game/src/logic.js` — pure flight model and mission rules (take-off,
  stall, ring detection, touchdown judgement, win/lose), shared with the
  Node tests.
- `game/src/render.js` — painter-sorted terrain, chase plane, cockpit
  instruments, HUD (compass tape, speed/altitude tapes, minimap).
- `game/src/audio.js` — synthesised radial engine, slipstream, chimes.
- `game/src/main.js` — keyboard/mouse input, frame loop, screenshot states.
- `main.ts` + `vendor/makefun-game.ts` — the make.fun entry point that
  builds the dossier (`MAKEFUN_OUTPUT_DIR=out node main.ts`).

## Tests

```sh
node tests/logic.test.mjs
```

24 checks: terrain and course sanity, take-off, banked turn, stall, fuel
and dusk clocks, ring hit/miss, lantern pickup, gentle/hard/ditched
landings, win and loss paths.

## License

MIT — see [LICENSE](LICENSE).
