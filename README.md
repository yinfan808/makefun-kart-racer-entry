# Palm Drift Kart GP

[![make.fun competition](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/yinfan808/makefun-kart-racer-entry/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/yinfan808/makefun-kart-racer-entry/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

A complete kart racer in plain static files: eight karts, three laps of the
Palm Coast circuit, drift mini-turbos, item boxes (Turbo Can, Bubble Shield,
Banana Peel, Seeker Orb, Triple Turbo), boost pads, seven AI rivals with
rubber-banding, live standings, a minimap, synthesized engine and jingle
sound, and a podium results board. No build step and no network requests —
everything the game loads lives under `game/`.

An entry in the [make.fun kart racer competition](https://make.fun/bounty/best-kart-racer-game-20261222-1600).

## Play

Open `game/index.html` in a desktop browser, or serve it:

```
node serve.ts        # http://localhost:8080
```

- Drive: arrow keys or WASD (or hold the mouse and steer with the pointer)
- Drift: hold Shift through corners, release for a mini-turbo
- Item: Space / E / click — the back of the pack draws stronger items
- Pause P · Restart R · Sound M

## Layout

- `game/` — the playable game (`index.html` + ES modules under `src/`:
  `track.js` circuit geometry, `kart.js` handling and AI drivers,
  `items.js` item rules, `render.js` all drawing and HUD,
  `audio.js` WebAudio synth, `main.js` race direction)
- `screenshots/` — frames of the game running (first by name is the cover)
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`
- `shots.json` — the deterministic scenes the screenshots were taken from
