[![make.fun](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/c/best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/asyrof-uye/best-survival-game-20261130-2200/rank.svg)](https://make.fun/c/best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/asyrof-uye/best-survival-game-20261130-2200/reward.svg)](https://make.fun/c/best-survival-game-20261130-2200)

# ASHLIGHT — Survive the Ember Isle

A complete, original 2D survival game built for the
[make.fun "Make the best survival game" bounty](https://make.fun/c/best-survival-game-20261130-2200).

Gather by day, keep a fire alive by night, and build a signal pyre to be
rescued at dawn — before the ash wolves and the cold finish you. Five days,
five hungrier nights, one small fire against a big dark island.

## Play

Open `game/index.html` in desktop Chrome (or serve `game/` with any static
server). No network, no build step, no install.

- **WASD / arrows** — move · **Mouse + click** — aim, chop, fight
- **E** — gather, light fires, fish at the pond · **Shift** — dash
- **1 / 2 / 3** — eat berry / meal / fish · **C** — craft · **P** — pause

## What is in the game

- Day/night cycle with a sun/moon dial; nights bring ash wolves that stalk,
  telegraph, then lunge — and cold that bites away from firelight.
- Health, hunger and warmth meters; hunger at zero drains health.
- Gathering (wood, stone, fiber, berries, fish) that leads to crafting:
  campfire, torch, spear, cooked meal, signal pyre — each answering a danger.
- Weather: drifting ash, rain squalls, lightning. Synthesized WebAudio
  sounds only (chop, growl, fire crackle, thunder) — no audio files.
- Win by lighting the signal pyre with a torch and surviving until dawn.
  Lose when health reaches zero.

## Layout

- `game/` — the playable game (static files): `index.html`, `style.css`,
  `src/config.js` (all tuning), `src/random.js`, `src/world.js`,
  `src/entities.js`, `src/crafting.js`, `src/input.js`, `src/render.js`,
  `src/audio.js`, `src/game.js`, `src/shots.js`, `src/main.js`.
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json`.
- `screenshots/` — real renders of the game's own code.
- `design/game-brief.md` — the design brief this game was built from.

## License

MIT — see [LICENSE](LICENSE).
