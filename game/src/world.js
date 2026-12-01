// The island: one seeded generation pass lays out terrain, water,
// trees, rocks, bushes and fiber. Nothing here moves; entities.js
// owns everything that walks, hunts or burns.
import { CONFIG } from './config.js';
import { makeRng, range, clamp } from './random.js';

export function generateWorld(seed) {
  const rng = makeRng(seed);
  const W = CONFIG.worldWidth;
  const H = CONFIG.worldHeight;
  const cx = W / 2;
  const cy = H / 2;

  // The island is an ellipse of grass ringed by black sand, ringed by sea.
  // Store the ellipse radii so render + movement can test "on land".
  const island = { cx, cy, rx: W * 0.46, ry: H * 0.44, beach: 86 };

  // Pond: a still pool in the north-west grass, where fish are caught.
  const pond = { x: cx - 560, y: cy - 480, r: 130 };

  const scatter = (count, minR, maxR, keepOut) => {
    const out = [];
    let guard = 0;
    while (out.length < count && guard++ < count * 40) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng());
      const x = cx + Math.cos(a) * island.rx * 0.94 * r;
      const y = cy + Math.sin(a) * island.ry * 0.94 * r;
      if (minR && Math.hypot(x - cx, y - cy) < minR) continue;
      if (keepOut && keepOut(x, y)) continue;
      if (Math.hypot(x - pond.x, y - pond.y) < pond.r + 50) continue;
      out.push({ x, y, s: range(rng, 0.85, 1.25), rot: rng() * Math.PI * 2, hue: rng() });
    }
    return out;
  };

  const nearSpawn = (x, y) => Math.hypot(x - cx, y - cy + 620) < 190;

  const trees = scatter(CONFIG.counts.trees, 0, 0, nearSpawn).map((t) => ({
    ...t, kind: 'tree', hp: CONFIG.treeHits, maxHp: CONFIG.treeHits, sway: range(rng, 0, Math.PI * 2),
  }));
  const rocks = scatter(CONFIG.counts.rocks, 0, 0, nearSpawn).map((t) => ({
    ...t, kind: 'rock', hp: CONFIG.rockHits, maxHp: CONFIG.rockHits,
  }));
  const bushes = scatter(CONFIG.counts.bushes, 0, 0, nearSpawn).map((t) => ({
    ...t, kind: 'bush', hp: 1, maxHp: 1, berries: CONFIG.bushBerryYield,
  }));
  const fiberTufts = scatter(CONFIG.counts.fiberTufts, 0, 0, nearSpawn).map((t) => ({
    ...t, kind: 'fiber', hp: 1, maxHp: 1,
  }));

  // --- Open world regions (fix 6): the island is split into four
  // quadrants, each with its own look and its own resources, so
  // gathering is a reason to EXPLORE, not to stand in one place:
  // forest NE (dense trees, wood), meadow NW (open + pond, fiber +
  // fish), volcanic SE (dark ash field by the pyre), rocky hill SW
  // (boulders, stone). Extra clusters bias each resource into its
  // home region on top of the even scatter above.
  const scatterQuad = (count, qx, qy) => {
    const out = [];
    let guard = 0;
    while (out.length < count && guard++ < count * 60) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng());
      const x = cx + Math.cos(a) * island.rx * 0.9 * r;
      const y = cy + Math.sin(a) * island.ry * 0.9 * r;
      if (Math.sign(x - cx) !== qx || Math.sign(y - cy) !== qy) continue;
      if (Math.hypot(x - pond.x, y - pond.y) < pond.r + 50) continue;
      out.push({ x, y, s: range(rng, 0.85, 1.25), rot: rng() * Math.PI * 2, hue: rng() });
    }
    return out;
  };
  // Forest NE: +35 pines, tight together (the dense forest).
  for (const t of scatterQuad(35, 1, -1)) {
    trees.push({ ...t, kind: 'tree', hp: CONFIG.treeHits, maxHp: CONFIG.treeHits, sway: range(rng, 0, Math.PI * 2) });
  }
  // Rocky hill SW: +22 boulders.
  for (const t of scatterQuad(22, -1, 1)) {
    rocks.push({ ...t, kind: 'rock', hp: CONFIG.rockHits, maxHp: CONFIG.rockHits });
  }
  // Meadow NW: +20 fiber tufts (the gathering meadow by the pond).
  for (const t of scatterQuad(20, -1, -1)) {
    fiberTufts.push({ ...t, kind: 'fiber', hp: 1, maxHp: 1 });
  }
  // Volcanic SE: +18 dark rocks (ash field — rendered dark via the
  // region patches below; the rocks themselves stay grey boulders).
  for (const t of scatterQuad(18, 1, 1)) {
    rocks.push({ ...t, kind: 'rock', hp: CONFIG.rockHits, maxHp: CONFIG.rockHits });
  }

  // Region ground patches: big flat discs that tint each quadrant's
  // ground, so a shot alone tells you which region the hero is in.
  // (Rendered by terrain.js; colours are the region's identity.)
  const regionPatches = [];
  const patchIn = (qx, qy, n, color, rMin, rMax) => {
    // Loop until n patches are placed (fix 6: the first version tried
    // n random points and kept only the ~25% that landed in the
    // target quadrant — 5 patches for a 3400x2600 world, invisible).
    let placed = 0, guard = 0;
    while (placed < n && guard++ < 400) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng());
      const x = cx + Math.cos(a) * island.rx * 0.82 * r;
      const y = cy + Math.sin(a) * island.ry * 0.82 * r;
      if (Math.sign(x - cx) !== qx || Math.sign(y - cy) !== qy) continue;
      if (Math.hypot(x - pond.x, y - pond.y) < pond.r + 60) continue;
      regionPatches.push({ x, y, r: rMin + rng() * (rMax - rMin), color });
      placed++;
    }
  };
  patchIn(1, -1, 6, 0x2f6b2a, 120, 260); // forest: deep dark green
  patchIn(-1, -1, 4, 0x6aa854, 120, 240); // meadow: bright open green
  patchIn(1, 1, 6, 0x3a3230, 130, 280); // volcanic: dark ash
  patchIn(-1, 1, 4, 0x7a7268, 120, 240); // hill: grey-brown stone

  // Landmarks: one recognisable orientation point per region, placed
  // deterministically (seeded) so every run finds the same world.
  const quadPoint = (qx, qy, fx, fy) => ({
    x: cx + qx * island.rx * fx,
    y: cy + qy * island.ry * fy,
  });
  const landmarks = {
    deadTree: quadPoint(1, -1, 0.55, 0.55), // big dead tree, forest
    stoneCircle: quadPoint(-1, 1, 0.5, 0.5), // ring of standing stones, hill
    vent: quadPoint(1, 1, 0.55, 0.5), // smoking volcanic vent, ash field
    pier: { x: cx + island.rx * 0.35, y: cy + island.ry * 0.97 }, // old pier, south beach
  };

  // Tufts of dune grass purely for looks, denser near the beach.
  const grassTufts = [];
  for (let i = 0; i < CONFIG.grassTuftCount; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng());
    grassTufts.push({
      x: cx + Math.cos(a) * island.rx * 0.97 * r,
      y: cy + Math.sin(a) * island.ry * 0.97 * r,
      s: range(rng, 0.6, 1.4), rot: rng() * Math.PI * 2,
    });
  }

  // Decorative-only props: visual density with zero gameplay effect.
  // Flowers + pebbles + mushrooms live on grass; driftwood + shells
  // live on the beach ring (ellipse radius fraction 0.93–0.99).
  const onGrass = (x, y) => groundAt({ island }, x, y) !== 2;
  const scatterRing = (count, minF, maxF, keepOut) => {
    const out = [];
    let guard = 0;
    while (out.length < count && guard++ < count * 40) {
      const a = rng() * Math.PI * 2;
      const f = minF + (maxF - minF) * Math.sqrt(rng());
      const x = cx + Math.cos(a) * island.rx * f;
      const y = cy + Math.sin(a) * island.ry * f;
      if (keepOut && keepOut(x, y)) continue;
      if (Math.hypot(x - pond.x, y - pond.y) < pond.r + 40) continue;
      out.push({ x, y, s: range(rng, 0.8, 1.3), rot: rng() * Math.PI * 2, hue: rng() });
    }
    return out;
  };
  const flowers = scatter(CONFIG.decor.flowers, 0, 0, (x, y) => onGrass(x, y) || nearSpawn(x, y));
  const pebbles = scatter(CONFIG.decor.pebbles, 0, 0, (x, y) => onGrass(x, y) || nearSpawn(x, y));
  const driftwood = scatterRing(CONFIG.decor.driftwood, 0.93, 0.99, nearSpawn);
  const shells = scatterRing(CONFIG.decor.shells, 0.93, 0.99, nearSpawn);
  // Mushrooms cluster at the foot of random trees.
  const mushrooms = [];
  for (let i = 0; i < CONFIG.decor.mushrooms; i++) {
    const t = trees[Math.floor(rng() * trees.length)];
    const a = rng() * Math.PI * 2;
    const d = range(rng, 24, 56);
    mushrooms.push({ x: t.x + Math.cos(a) * d, y: t.y + Math.sin(a) * d, s: range(rng, 0.7, 1.2), rot: rng() * Math.PI * 2, hue: rng() });
  }
  // Lily pads on the pond surface (seeded, deterministic).
  const lilyPads = [];
  for (let i = 0; i < 7; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 0.72;
    lilyPads.push({
      x: pond.x + Math.cos(a) * pond.r * r,
      y: pond.y + Math.sin(a) * pond.r * 0.72 * r,
      s: range(rng, 0.7, 1.3), rot: rng() * Math.PI * 2,
    });
  }

  // Fireflies / ash motes drift over the whole island; positions are
  // seeded so the first frame already looks alive.
  const motes = [];
  for (let i = 0; i < CONFIG.moteCount; i++) {
    motes.push({
      x: range(rng, 0, W), y: range(rng, 0, H),
      s: range(rng, 0.7, CONFIG.moteSizeMax), vx: range(rng, -9, 9), vy: range(rng, -14, -4),
      ph: range(rng, 0, Math.PI * 2),
    });
  }

  return {
    island, pond, trees, rocks, bushes, fiberTufts, grassTufts, motes,
    flowers, mushrooms, driftwood, pebbles, shells, lilyPads,
    regionPatches, landmarks,
    // Player wakes on the southern beach.
    spawn: { x: cx, y: cy + 620 },
    rng,
  };
}

// Open-world region of a world point (fix 6): beach ring first, then
// the four quadrants. Used by the probe + shots to prove each frame
// sits in a different region.
export function regionAt(world, x, y) {
  if (groundAt(world, x, y) === 1) return 'beach';
  const { island } = world;
  if (x >= island.cx && y < island.cy) return 'forest';
  if (x < island.cx && y < island.cy) return 'meadow';
  if (x >= island.cx && y >= island.cy) return 'volcanic';
  return 'hill';
}

// 0 = deep sea, 1 = beach sand, 2 = grass. Used by movement + render.
export function groundAt(world, x, y) {
  const { island } = world;
  const dx = (x - island.cx) / island.rx;
  const dy = (y - island.cy) / island.ry;
  const d = Math.hypot(dx, dy);
  if (d > 1) return 0;
  if (d > 1 - island.beach / island.rx) return 1;
  return 2;
}

export function inPond(world, x, y) {
  return Math.hypot(x - world.pond.x, y - world.pond.y) < world.pond.r;
}

// Keep a walker on the island; the sea is a soft wall, not a death pit.
export function clampToIsland(world, x, y, radius) {
  const { island } = world;
  const dx = (x - island.cx) / island.rx;
  const dy = (y - island.cy) / island.ry;
  const d = Math.hypot(dx, dy);
  if (d <= 0.985) return { x, y };
  const s = 0.985 / d;
  return {
    x: island.cx + dx * s * island.rx,
    y: island.cy + dy * s * island.ry,
  };
}

export function allNodes(world) {
  return [...world.trees, ...world.rocks, ...world.bushes, ...world.fiberTufts];
}

export function nearestNode(world, x, y, maxDist, kinds) {
  let best = null;
  let bestD = maxDist;
  for (const n of allNodes(world)) {
    if (n.hp <= 0) continue;
    if (kinds && !kinds.includes(n.kind)) continue;
    const d = Math.hypot(n.x - x, n.y - y);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

export { clamp };
