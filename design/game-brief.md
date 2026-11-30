# ASHLIGHT — Survive the Ember Isle

## Title
ASHLIGHT — Survive the Ember Isle

## One-sentence pitch
A top-down 2D survival game on a volcanic island: gather by day, keep a fire
alive by night, and build a signal pyre to be rescued before the ash wolves
and the cold finish you.

## First 60 seconds
You wake on a black-sand beach at dawn with an empty belly. A prompt tells
you: WASD to move, E to gather, click to chop. You grab berries from a bush
(+hunger), chop a pine for wood, pick up a stone. The sun meter in the HUD
slides toward noon. By 0:45 a hint appears: "Night comes — build a campfire
(5 wood + 3 stone, press C)". You place your first fire just as the sky
turns ember-orange.

## Core loop
Gather (wood / stone / fiber / berries / fish) → craft (torch, spear,
campfire, cooked meal, signal pyre) → survive the night (wolves hunt in the
dark, cold bites without firelight) → spend the next day gathering more →
light the signal pyre on night 5 and be rescued at dawn.

## Escalation
- Day 1: 1 wolf at night, slow. Day 2: 2 wolves. Day 3: 3 wolves + rain.
  Day 4: 4 wolves, faster, lightning storms. Day 5: a 5-wolf pack + the
  coldest night; the pyre must already be built.
- Hunger drains faster every night; wolves get +8% speed each day.
- Rain dims campfires (smaller light radius, faster fuel burn) and slows
  the player slightly; lightning flashes reveal wolves at the screen edge.

## Features
- Day/night cycle with a sun/moon dial, warm dawn and cold blue night light.
- Health + hunger + warmth meters; hunger at 0 drains health.
- Inventory bar (Wood, Stone, Fiber, Berry, Fish, Meat, Torch, Spear) with
  counts; keys 1–4 use food/torch.
- Crafting panel (C): Campfire, Torch, Spear, Cooked Meal, Signal Pyre —
  each with a real cost and a real answer to a danger (fire = warmth +
  wolf ward, spear = fight, meal = hunger, pyre = win).
- Ash wolves with glowing eyes that stalk, circle, then lunge; a spear
  kill drops meat; meat cooked at a fire becomes a meal.
- Weather: drifting ash, rain squalls, lightning, fog at dawn.
- Juice: dash (Shift) with a ghost trail, hit particles, floating pickup
  text, screen shake on bite, damage vignette, fire crackle audio.
- Synthesized WebAudio sounds only (chop, pickup, growl, crackle, chime,
  win fanfare) — no audio files.
- Seeded world (mulberry32): same seed, same island, every run.

## Win condition
Build the Signal Pyre (10 wood + 5 stone) and light it with E while holding
a torch, on any night; survive until dawn — a rescue skiff arrives and the
win screen shows days survived, wolves driven off, and meals cooked.

## Lose conditions
- Health reaches 0: mauled by wolves, frozen in the dark, or starved.
  (Hunger at 0 drains health; warmth at 0 at night without firelight
  drains health too.)
- The island does not kill you for running out of wood — it kills you for
  running out of time: each night is strictly more dangerous than the last.

## Art bible (≤9 lines)
- Palette: charcoal black sand, ember orange (#ff7a2f), pine teal-green,
  cold night blue (#16233f), bone-white moon, ash grey.
- Style: chunky flat-shaded 2D vector shapes drawn in code, soft round
  forms, thick dark outlines, no photorealism, no emoji as art.
- Light: warm radial glow around every fire; night is a blue multiply
  overlay with a light-hole cut around the player and fires.
- Mood: lonely, warm-against-cold — one small fire in a big dark island.
- Weather: drifting ash motes by day, rain streaks + lightning by night.
- HUD in the same art: dark wood panels, ember-orange accents, chunky bars.
- Creatures: ash wolves (dark grey, ember eyes, ragged tails), distinct
  from the pale drift-deer that flee and drop nothing.
- BANS: no copied commercial game art/names/music; no emoji art; no
  network assets; no text smaller than 14px in the HUD.

## Keep / Avoid
- KEEP: dense readable screenshots (HUD + world + threat in every shot);
  one config file for all tuning; deterministic seed; 16.67 ms frame
  budget; every action gives instant visual + audio feedback.
- AVOID: straight-line slides / teleports (all movement eased along
  paths); camera snaps (damped follow, leads the run direction); flat
  static compositions (ash, fire flicker, wolf circling in every shot);
  submitting the kit starter unchanged; any paid or network dependency.
