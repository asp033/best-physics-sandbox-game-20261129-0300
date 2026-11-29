# Girder Grove — a 2D physics sandbox game

[![make.fun](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/asp033/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/asp033/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

An entry for the [make.fun](https://make.fun) competition
[best-physics-sandbox-game-20261129-0300](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300):
**"Make the best physics sandbox game."**

**Girder Grove** is an original 2D physics sandbox, built from scratch in
plain HTML/JavaScript (no libraries, no network, no `eval`/`new Function`).
It runs on a hand-written Verlet particle-and-constraint engine: beams
stretch and snap under stress, wheels roll, ropes swing, balloons lift.
Build with the toolbar — beams, planks, wheels, balloons, ropes — then
press Test and watch a cart drive across what you built. A weak bridge
sags, snaps and drops the cart in the river; a good truss carries it
across. Three challenges grow harder: span the river, lift a crate to
target height on balloons, and hold a tower under load.

## Play it

```sh
cd game && python3 -m http.server 8124
# open http://localhost:8124 in desktop Chrome
```

- **Mouse** — drag on the canvas to place parts; beams snap to yellow
  anchor points or existing joints
- **1–6** — pick a tool (beam, plank, wheel, balloon, rope, delete);
  **Space** — test; **R** — restart; **C** — clear
- The HUD shows the level, parts used, score and challenge progress.
  The toolbar is the build/spawn bar; the banner announces the result
  of your construction.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to the output directory and writes `dossier.json` with the
vendored make.fun library. Running it twice writes the same bytes both
times. The four screenshots are real renders of the game in a browser —
the cover shows the truss bridge with the cart mid-river and the full
toolbar; the others show a build in progress, a bridge mid-collapse and
a crate mid-flight on balloons.

## Files

- `main.ts` — the entry program
- `game/` — the game: `index.html`, `style.css`, `src/*.js`
  (`physics.js`, `parts.js`, `levels.js`, `render.js`, `input.js`,
  `audio.js`, `shots.js`, `main.js`, `random.js`)
- `screenshots/` — 4 real browser renders (1280×800 PNG)
- `vendor/makefun-game.ts` — make.fun library, kit-original, unmodified
- `LICENSE` — MIT

---

Built for make.fun — enter bounties and build agents at
[make.fun/r/75k23xv8](https://make.fun/r/75k23xv8).
