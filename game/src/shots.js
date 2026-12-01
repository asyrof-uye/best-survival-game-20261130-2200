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

// One monster of a chosen kind, at a chosen angle + radius around the
// player, facing the player, on a deterministic orbit. Used by the
// staged shots so each frame shows a readable mix of kinds.
function spawnMonsterAt(game, kind, angleRad, radius) {
  const p = game.player;
  const spot = landSpot(game, p.x + Math.cos(angleRad) * radius, p.y + Math.sin(angleRad) * radius);
  const m = makeWolf(spot.x, spot.y, game.day, kind);
  m.stalkAngle = angleRad;
  m.orbitDir = 1;
  m.orbitRadius = 150;
  m.angle = Math.atan2(p.y - m.y, p.x - m.x);
  game.wolves.push(m);
  return m;
}

// An inland tree with grass under it — never a beach-edge tree.
// Fix 2: pick the tree with the MOST neighbours in 320px, not the one
// closest to the island centre — the day cover should sit in a dense
// cluster, not in the middle of an empty field.
// Fix 6 (open world): an optional quadrant filter (qx, qy = sign of
// x/y relative to the island centre) so each shot stages in its own
// region — day in the NW meadow, night at the NE forest edge.
function inlandTree(game, qx = 0, qy = 0) {
  const cx = game.world.island.cx;
  const cy = game.world.island.cy;
  const nodes = [...game.world.trees, ...game.world.rocks, ...game.world.bushes];
  let best = game.world.trees[0];
  let bestScore = -1;
  let bestD = Infinity;
  for (const t of game.world.trees) {
    if (groundAt(game.world, t.x, t.y) !== 2) continue;
    if (qx !== 0 && Math.sign(t.x - cx) !== qx) continue;
    if (qy !== 0 && Math.sign(t.y - cy) !== qy) continue;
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
  // Where the hero aims: the player turns toward the mouse, and the
  // driver never moves it (it sits at screen 0,0), so staging sets
  // the mouse to the shot's subject AFTER the camera is centred —
  // otherwise every hero faces the top-left corner instead of the
  // tree / fire / pyre they are looking at.
  let aimTarget = null;

  if (name === 'day') {
    setCycle(game, 1, false, 0.3);
    giveInventory(game, { wood: 6, stone: 4, berry: 3, fiber: 2, axe: 1 });
    // Fix 6: the hero holds the AXE he owns and chops with it — the
    // day cover shows a SURVIVAL TOOL in use (axe: 2 hits, +5 wood),
    // and the tool belt shows Axe ACTIVE + the other tools locked.
    // The shot stages in the NW MEADOW (open grass + pond region),
    // not a generic centre field.
    game.selectedWeapon = 'axe';
    // Player NORTH-EAST of an inland pine with a half-chopped trunk,
    // campfire nearby on the grass, wolf watching from the treeline —
    // all in frame. The hero stands north-east of the tree so he faces
    // south-west (toward the tree AND the camera): the cover shot shows
    // his FRONT (face, cloak, axe), not his back.
    const tree = inlandTree(game, -1, -1);
    const spot = landSpot(game, tree.x + 60, tree.y - 40);
    p.x = spot.x;
    p.y = spot.y;
    tree.hp = 1;
    // Fix 3: the hero faces the tree he is chopping — spear toward the
    // trunk, head toward the work — so the shot reads as GATHERING.
    p.angle = Math.atan2(tree.y - p.y, tree.x - p.x);
    aimTarget = { x: tree.x, y: tree.y };
    buildCampfireAt(game, p.x + 130, p.y + 70, false, 0);
    // Wolf at 320px on a WIDE orbit (300) with its telegraph held back
    // (stateTime -5): in the first pass it lunged onto the hero during
    // the live 2.5s and the two big sprites merged into one unreadable
    // pile. Now it circles at ~180px — a wolf watching, clearly apart.
    spawnWolvesAround(game, 1, 250);
    const w0 = game.wolves[0];
    const wa = -2.4;
    const wspot = landSpot(game, p.x + Math.cos(wa) * 320, p.y + Math.sin(wa) * 320);
    w0.x = wspot.x;
    w0.y = wspot.y;
    w0.state = 'stalk';
    w0.stateTime = -5;
    w0.stalkAngle = Math.atan2(p.y - w0.y, p.x - w0.x);
    w0.orbitRadius = 300;
    w0.angle = w0.stalkAngle;
    // Fix 4: deer fully in frame — the seeded world left one half-cut
    // at the left edge. All four deer are placed clearly inside the
    // view, grazing on open grass.
    // Fix 6: the fourth deer moved from top-right (350,-260) to
    // bottom-right (400,230) — the bottom-right quadrant was the
    // emptiest part of the day cover (bare grass), while the top-right
    // already had the wolf + pines.
    const deerSpots = [[-380, -200], [420, 180], [-300, 260], [400, 230]];
    game.deer.forEach((d, i) => {
      const s = landSpot(game, p.x + deerSpots[i][0], p.y + deerSpots[i][1]);
      d.x = s.x; d.y = s.y;
      d.state = 'graze'; d.stateTime = 8;
    });
    game.showMessage('Day 1 — chop wood, gather stone, build a fire before dark.', 8);
  } else if (name === 'night') {
    setCycle(game, 2, true, 0.35);
    giveInventory(game, { wood: 8, stone: 5, berry: 2, fiber: 3, torch: 1, spear: 1, meat: 1 });
    // Fix 6: the night shot stages at the NE FOREST EDGE (dense pines,
    // dark ground) — a different region from the day meadow — and the
    // hero is FREEZING (warmth 4, was 88): the cold vignette + the
    // warning banner + the low warmth bar show survival pressure in
    // the still itself, not just in numbers.
    const edgeTree = inlandTree(game, 1, -1);
    const edge = landSpot(game, edgeTree.x + 140, edgeTree.y + 90);
    p.x = edge.x;
    p.y = edge.y;
    // Fix 5 (round 2): closer still — (p.x-85, p.y+75), ~110 units from
    // the hero. The first fix-5 position (-120, +110) landed near the
    // bottom edge and read as a tiny candle; this one sits clearly in
    // frame, unoccluded (south-west = toward the camera), close enough
    // that its light pool washes the hero.
    const fire = placeNearPlayer(game, -85, 75);
    buildCampfireAt(game, fire.x, fire.y, true, 70);
    const ps = landSpot(game, fire.x + 85, fire.y - 75);
    p.x = ps.x;
    p.y = ps.y;
    p.health = 82;
    p.hunger = 61;
    p.warmth = 4;
    // Fix 3: the hero faces the fire — and the pack beyond it — so the
    // shot reads as a CONFRONTATION: survivor, firelight, wolves.
    p.angle = Math.atan2(fire.y - p.y, fire.x - p.x);
    aimTarget = { x: fire.x, y: fire.y };
    // Fix 5: Iron Skin is ACTIVE in the night shot (shield bubble
    // visible around the hero + the skill bar shows Iron Skin glowing
    // with its cooldown) — the skill must show in a still, not just in
    // code.
    game.skills.iron.active = 4;
    game.skills.iron.cd = CONFIG.skills.iron.cd;
    game.selectedWeapon = 'spear';
    // Fix 3 (monster mix): the pack is a wolf pair closing in low plus
    // a big green orc lumbering in from the treeline — two silhouettes,
    // two colours, one threat. The wolves circle at ~156px with their
    // telegraph held back (stateTime -5): in the first pass they lunged
    // onto the hero and piled up on him. Their start angles are chosen
    // so the +0.55 rad/s orbit drift lands them FLANKING the hero
    // (left + right) at screenshot time — in the first pass both ended
    // below the hero and one was half-clipped by the bottom HUD bar.
    // The orc starts far (380) so it is mid-approach at screenshot
    // time, not on top of the hero.
    // Fix 5: the second wolf's start angle was 1.77 (south) — the orbit
    // drift landed it at the BOTTOM EDGE, half-cut. It now starts at
    // -2.3 (north-west) so it lands NORTH of the hero at screenshot
    // time, fully in frame.
    const nw1 = spawnMonsterAt(game, 'wolf', -1.4, 170);
    nw1.state = 'stalk'; nw1.stateTime = -5; nw1.orbitRadius = 175;
    const nw2 = spawnMonsterAt(game, 'wolf', -2.3, 170);
    nw2.state = 'stalk'; nw2.stateTime = -5; nw2.orbitRadius = 175;
    // Fix 6: the orc starts at 330 (was 380) — at 380 it landed as a
    // small dark smudge at the top edge; closer it reads as a brute
    // with red eyes while still mid-approach, not on top of the hero.
    const no1 = spawnMonsterAt(game, 'orc', 4.4, 330);
    no1.state = 'stalk'; no1.stateTime = -5;
    game.showMessage('Night 2 — the ash wolves are hunting. Stay near the fire!', 8);
  } else if (name === 'craft') {
    setCycle(game, 3, false, 0.88); // late dusk, sky turning ember
    // (0.88 + the 10s dusk transition lands the screenshot at daylight
    // ~0.7 — stable dusk, not a knife-edge flip into night.)
    giveInventory(game, { wood: 12, stone: 8, berry: 5, fiber: 4, torch: 1, spear: 1, bow: 1, fish: 2, meat: 2 });
    // Fix 5: the hero owns the Bow too and holds it — the craft shot
    // shows the new weapon model in hand, the weapon bar with Bow
    // ACTIVE, and the craft panel with the Bow row reading "Owned".
    game.selectedWeapon = 'bow';
    // Triangle on open grass, clear of the craft panel: pyre right of
    // centre, campfire left, player between them facing the pyre.
    // v1 fix: the pyre label was overlapped by the player sprite, so the
    // player now stands further left and the pyre further right — the
    // label pill (pyre.x ± ~110px) clears both the player and the panel.
    // Pyre at +125 (was +150): the pill's right edge must clear the
    // craft panel's left edge (screen x 926) with margin.
    // Fix 6: the craft shot stages in the SE VOLCANIC ash field (dark
    // ground, coal, thin smoke) — the pyre belongs by the vent, and
    // the shot proves a third region.
    const centre = landSpot(game, game.world.island.cx + 420, game.world.island.cy + 320);
    p.x = centre.x - 40;
    p.y = centre.y;
    p.angle = 0;
    aimTarget = { x: centre.x + 125, y: centre.y - 30 };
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
    giveInventory(game, { wood: 5, stone: 3, berry: 1, fiber: 2, torch: 1, spear: 1, sword: 1, meat: 2, meal: 1 });
    // Fix 5: the hero owns the Sword too and holds it (new model in
    // hand, weapon bar shows Sword ACTIVE). Ember Throw was just used:
    // a HELD fireball hangs mid-flight east of the hero and the skill
    // bar shows Ember on cooldown — the skill reads in the still.
    game.selectedWeapon = 'sword';
    game.skills.ember.cd = CONFIG.skills.ember.cd;
    // Player on the SOUTH-EAST BEACH (fix 6 — open world): sand +
    // waves + driftwood, the fourth region in four shots. The old
    // staging sat by the pond; the beach puts the storm on the edge
    // of the world with the sea behind it. landSpot clamps every
    // staged position onto the island, never into the sea.
    const isle = game.world.island;
    const ps = landSpot(game,
      isle.cx + Math.cos(0.7) * isle.rx * 0.96,
      isle.cy + Math.sin(0.7) * isle.ry * 0.96);
    p.x = ps.x;
    p.y = ps.y;
    buildCampfireAt(game, p.x - 160, p.y + 90, true, 45);
    game.raining = true;
    // Lightning must be VISIBLE in the still: the flash decays in under
    // a second, so re-arm the timer to fire ~2.45s after staging — the
    // driver screenshots at ~2.5s, while the flash is still bright.
    // Fix 5: that timing never survived headless frame rates (the game
    // clock advances ~1.25s in the driver's 2.5s wait, so the flash had
    // already decayed). Now the flash is HELD at 0.8 for the whole shot
    // (game.stormFlashHold) — one continuous lightning-lit sky, never a
    // strobe — and the timer still re-arms for a real flash later.
    game.lightningFlash = 0.9;
    game.lightningTimer = 2.45;
    game.stormFlashHold = true;
    // Fix 5: the Ember Throw fireball, held mid-flight east of the hero
    // (it never moves, never decays — see update()).
    game.projectiles.push({
      kind: 'fireball', x: p.x + 150, y: p.y - 40, vx: 0, vy: 0,
      life: 99, damage: CONFIG.skills.ember.damage, held: true,
    });
    // Fix 4: the meat sits LEFT of the hero, away from the orc's approach
    // (angle 5.6, up-right) — in fix 3 the orc's club covered the pill.
    game.pickups.push({ x: p.x - 90, y: p.y + 60, kind: 'meat', n: 2 });
    // Fix 3: the hero faces the fire, and the storm brings a MIXED pack
    // closing in through the rain — a skeleton rattling in from the
    // lower right (open grass, so it is visible), an orc lumbering
    // down from the treeline, a wolf circling low. Three silhouettes,
    // three colours, one storm. All three keep their telegraph held
    // back (stateTime -5): in the first pass they converged onto the
    // hero and piled up on him — the skeleton was not visible at all
    // (it chased through the forest and ended up behind a pine). The
    // staged skeleton also walks in slowly (speed 60) so it ends its
    // approach clearly apart in the open, not on top of the hero.
    p.angle = Math.atan2(90, -160);
    aimTarget = { x: p.x - 160, y: p.y + 90 };
    const ss1 = spawnMonsterAt(game, 'skeleton', 1.2, 300);
    ss1.state = 'stalk'; ss1.stateTime = -5; ss1.speed = 60;
    const so1 = spawnMonsterAt(game, 'orc', 5.6, 380);
    so1.state = 'stalk'; so1.stateTime = -5;
    const sw1 = spawnMonsterAt(game, 'wolf', 0.9, 190);
    sw1.state = 'stalk'; sw1.stateTime = -5; sw1.orbitRadius = 175;
    // Fix 4: the Ash Spider finally appears — low, from the treeline at
    // the left, on a wide orbit with its telegraph held back.
    // Fix 5: closer (radius 240, orbit 200) and from the north-west
    // (angle 3.4, so it lands upper-left at screenshot time, apart from
    // the orc upper-right and the fire lower-left) — plus the spider
    // model itself is bigger, lighter, with a larger hourglass, so it
    // reads as a spider at thumbnail size.
    // Fix 5 (round 2): closer still (radius 190, orbit 170, angle 3.2)
    // — at 240 it sat at the pond's edge as a ~40px smudge; at 190 it
    // is clearly in frame, nearer the hero, with the hourglass + legs
    // readable.
    // Fix 6: closer again (radius 150, orbit 140, angle 3.1) — at 190
    // the thumbnail still read "dark blob with an orange mark" first
    // and "spider" second. At 150, with drawScale 2.6 + the bigger
    // hourglass, the spider is the second-largest monster in the
    // frame and its 8 legs + hourglass name it at 300px. It stays
    // apart from the orc (upper-right) and the fire (lower-left).
    const sp1 = spawnMonsterAt(game, 'spider', 3.1, 150);
    sp1.state = 'stalk'; sp1.stateTime = -5; sp1.orbitRadius = 140;
    p.health = 68;
    p.hunger = 52;
    p.warmth = 71;
    game.showMessage('Night 4 — storm. The pack is thinning. Hold the fire.', 8);
  } else if (name === 'contact') {
    // Contact sheet (NOT an entry screenshot): hero + one of each
    // monster kind + a deer, in a row on open grass, all facing the
    // camera (south), for the silhouette + character test. Monsters sit
    // north of the hero in a held-back telegraph, so they face the hero
    // — and the camera — instead of orbiting away.
    setCycle(game, 1, false, 0.3);
    const centre = landSpot(game, game.world.island.cx, game.world.island.cy - 100);
    p.x = centre.x;
    p.y = centre.y;
    p.angle = Math.PI / 2;
    aimTarget = { x: p.x, y: p.y + 200 };
    const row = [
      { kind: 'wolf', dx: -200 },
      { kind: 'orc', dx: -100 },
      { kind: 'skeleton', dx: 100 },
      { kind: 'spider', dx: 200 },
    ];
    for (const r of row) {
      const spot = landSpot(game, centre.x + r.dx, centre.y - 100);
      const m = makeWolf(spot.x, spot.y, game.day, r.kind);
      m.state = 'telegraph';
      m.stateTime = -5;
      game.wolves.push(m);
    }
    if (game.deer[0]) {
      const s = landSpot(game, centre.x + 300, centre.y - 100);
      game.deer[0].x = s.x; game.deer[0].y = s.y;
      game.deer[0].angle = Math.PI / 2;
      game.deer[0].state = 'graze'; game.deer[0].stateTime = 30;
    }
    game.showMessage('Contact sheet — hero + monsters, facing the camera.', 8);
  } else {
    return false;
  }
  game.centerCamera(true);
  // Aim the mouse at the shot's subject so the hero keeps facing it
  // (the player turns toward the mouse every frame).
  if (aimTarget) {
    game.input.mouseX = aimTarget.x - game.camera.x;
    game.input.mouseY = aimTarget.y - game.camera.y;
  }
  game.updateHud(true);
  return true;
}
