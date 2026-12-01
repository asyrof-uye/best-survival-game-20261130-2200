// Screenshot staging: ?shot=day|night|craft|storm puts the live game
// into a composed, deterministic state and then lets it run normally,
// so every screenshot is a real render of the game's own code —
// nothing is drawn for the camera that the game cannot do.
//   day   — morning of day 1: gathering wood by the pines, fire built.
//   night — night of day 2: campfire lit, three wolves closing in.
//   craft — dusk of day 3: pyre built, crafting panel open, rain starting.
//   storm — night of day 4: lightning storm, spear out, wolf driven off.
import { CONFIG } from './config.js';
import { makeWolf } from './entities.js';
import { dist } from './random.js';
import { clampToIsland, groundAt } from './world.js';

// Every staged position must sit on land — never in the sea.
function landSpot(game, x, y) {
  return clampToIsland(game.world, x, y, 20);
}

function placeNearPlayer(game, dx, dy) {
  const p = game.player;
  return landSpot(game, p.x + dx, p.y + dy);
}

function giveInventory(game, inv) {
  Object.assign(game.player.inventory, inv);
}

function buildCampfireAt(game, x, y, lit, fuel) {
  const spot = landSpot(game, x, y);
  game.structures.push({ kind: 'campfire', x: spot.x, y: spot.y, lit, fuel });
}

function spawnWolvesAround(game, count, radius) {
  const p = game.player;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.5;
    const spot = landSpot(game, p.x + Math.cos(a) * radius, p.y + Math.sin(a) * radius * 0.8);
    game.wolves.push(makeWolf(spot.x, spot.y, game.day));
  }
}

// An inland tree with grass under it — never a beach-edge tree.
// Fix 2: pick the tree with the MOST neighbours in 320px, not the one
// closest to the island centre — the day cover should sit in a dense
// cluster, not in the middle of an empty field.
function inlandTree(game) {
  const cx = game.world.island.cx;
  const cy = game.world.island.cy;
  const nodes = [...game.world.trees, ...game.world.rocks, ...game.world.bushes];
  let best = game.world.trees[0];
  let bestScore = -1;
  let bestD = Infinity;
  for (const t of game.world.trees) {
    if (groundAt(game.world, t.x, t.y) !== 2) continue;
    let neighbours = 0;
    for (const n of nodes) {
      if (n !== t && dist(t.x, t.y, n.x, n.y) < 320) neighbours++;
    }
    const d = dist(t.x, t.y, cx, cy);
    if (neighbours > bestScore || (neighbours === bestScore && d < bestD)) {
      best = t; bestScore = neighbours; bestD = d;
    }
  }
  return best;
}

function setCycle(game, day, isNight, fracIntoPhase) {
  game.day = day;
  const phaseLen = isNight ? CONFIG.nightLengthSec : CONFIG.dayLengthSec;
  game.cycleTime = isNight
    ? CONFIG.dayLengthSec + fracIntoPhase * phaseLen
    : fracIntoPhase * phaseLen;
  game.updateDaylight();
}

export function applyShot(game, name) {
  // Start from a fresh world each time so shots are repeatable.
  // NOTE: game.player is replaced by reset(), so grab it AFTER reset.
  game.reset();
  const p = game.player;
  game.state = 'playing';
  document.getElementById('title-screen').classList.add('hidden');
  document.getElementById('end-screen').classList.add('hidden');

  if (name === 'day') {
    setCycle(game, 1, false, 0.3);
    giveInventory(game, { wood: 6, stone: 4, berry: 3, fiber: 2 });
    // Player beside an inland pine with a half-chopped trunk, campfire
    // nearby on the grass, wolf watching from the treeline — all in frame.
    const tree = inlandTree(game);
    const spot = landSpot(game, tree.x + 60, tree.y + 40);
    p.x = spot.x;
    p.y = spot.y;
    tree.hp = 1;
    buildCampfireAt(game, p.x + 130, p.y + 70, false, 0);
    // Wolf closer than v1 (330) so it is inside the frame and readable,
    // not a dark blob on the far treeline.
    spawnWolvesAround(game, 1, 250);
    game.wolves[0].state = 'stalk';
    game.showMessage('Day 1 — chop wood, gather stone, build a fire before dark.', 8);
  } else if (name === 'night') {
    setCycle(game, 2, true, 0.35);
    giveInventory(game, { wood: 8, stone: 5, berry: 2, fiber: 3, torch: 1, spear: 1, meat: 1 });
    const fire = placeNearPlayer(game, 90, 60);
    buildCampfireAt(game, fire.x, fire.y, true, 70);
    const ps = landSpot(game, fire.x - 70, fire.y + 40);
    p.x = ps.x;
    p.y = ps.y;
    p.health = 82;
    p.hunger = 61;
    p.warmth = 88;
    // Wolves closer than v1 (215) so all three sit inside the fire's
    // light pool and read as a threat, not as dark smudges.
    spawnWolvesAround(game, 3, 165);
    game.wolves.forEach((w, i) => { w.state = i === 0 ? 'telegraph' : 'stalk'; w.stateTime = 0.4; });
    game.showMessage('Night 2 — the ash wolves are hunting. Stay near the fire!', 8);
  } else if (name === 'craft') {
    setCycle(game, 3, false, 0.88); // late dusk, sky turning ember
    // (0.88 + the 10s dusk transition lands the screenshot at daylight
    // ~0.7 — stable dusk, not a knife-edge flip into night.)
    giveInventory(game, { wood: 12, stone: 8, berry: 5, fiber: 4, torch: 1, spear: 1, fish: 2, meat: 2 });
    // Triangle on open grass, clear of the craft panel: pyre right of
    // centre, campfire left, player between them facing the pyre.
    // v1 fix: the pyre label was overlapped by the player sprite, so the
    // player now stands further left and the pyre further right — the
    // label pill (pyre.x ± ~110px) clears both the player and the panel.
    // Pyre at +125 (was +150): the pill's right edge must clear the
    // craft panel's left edge (screen x 926) with margin.
    const centre = landSpot(game, game.world.island.cx + 80, game.world.island.cy - 60);
    p.x = centre.x - 40;
    p.y = centre.y;
    p.angle = 0;
    game.structures.push({ kind: 'pyre', x: centre.x + 125, y: centre.y - 30, lit: false });
    buildCampfireAt(game, centre.x - 200, centre.y + 70, true, 55);
    p.health = 94;
    p.hunger = 74;
    p.warmth = 90;
    game.raining = true;
    game.setCraftOpen(true);
    game.showMessage('Dusk — the pyre stands. Light it tonight with your torch.', 8);
  } else if (name === 'storm') {
    setCycle(game, 4, true, 0.5);
    giveInventory(game, { wood: 5, stone: 3, berry: 1, fiber: 2, torch: 1, spear: 1, meat: 2, meal: 1 });
    // Player by the pond, spear raised, a slain wolf's meat on the ground.
    // Fix 2: staged ~120px further south than v1 so the camera top
    // lands on grass/beach instead of open sea — the top of the frame
    // was a ~30% empty dark band. The pond stays in frame, top-left.
    const ps = landSpot(game, game.world.pond.x + game.world.pond.r + 60, game.world.pond.y + 160);
    p.x = ps.x;
    p.y = ps.y;
    buildCampfireAt(game, p.x - 160, p.y + 90, true, 45);
    game.raining = true;
    // Lightning must be VISIBLE in the still: the flash decays in under
    // a second, so re-arm the timer to fire ~2.45s after staging — the
    // driver screenshots at ~2.5s, while the flash is still bright.
    game.lightningFlash = 0.9;
    game.lightningTimer = 2.45;
    game.pickups.push({ x: p.x + 70, y: p.y + 30, kind: 'meat', n: 2 });
    // Wolves closer than v1 (250) so both are in frame by the pond.
    spawnWolvesAround(game, 2, 190);
    p.health = 68;
    p.hunger = 52;
    p.warmth = 71;
    game.showMessage('Night 4 — storm. The pack is thinning. Hold the fire.', 8);
  } else {
    return false;
  }
  game.centerCamera(true);
  game.updateHud(true);
  return true;
}
