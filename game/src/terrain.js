// ASHLIGHT 3D terrain — the island itself, built once from the seeded
// world data (generateWorld). The layout is NEVER changed here: every
// prop reads its position from world.js, so the 2D gameplay layout,
// spawn, nodes and pond are exactly the ones the game logic uses.
// Identical meshes share one InstancedMesh (grass / trees / rocks /
// decor) so the whole island is ~16 draw calls; materials are shared.
//
// Heights: sea 0, beach top 6, grass top 12. The grass is a flat-topped
// mesa with a bevelled edge down to the sand ring, and the sand bevels
// into the sea — groundHeightAt() matches that profile exactly, so
// characters stand on the visible ground instead of floating or sinking.
import * as THREE from 'three';
import { MAT } from './models.js';

const GRASS_Y = 12;
const BEACH_Y = 6;

// Ellipse fraction of a point (0 = centre, 1 = island edge).
function ellipseFrac(world, x, y) {
  const { island } = world;
  const dx = (x - island.cx) / island.rx;
  const dy = (y - island.cy) / island.ry;
  return Math.hypot(dx, dy);
}

// Height of the visible ground at a world point (matches the meshes).
export function groundHeightAt(world, x, y) {
  const f = ellipseFrac(world, x, y);
  if (f <= 0.93) return GRASS_Y;
  if (f <= 0.96) return GRASS_Y - ((f - 0.93) / 0.03) * (GRASS_Y - BEACH_Y);
  if (f <= 0.99) return BEACH_Y;
  if (f <= 1.06) return BEACH_Y - ((f - 0.99) / 0.07) * BEACH_Y;
  return 0;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

function setInstance(mesh, i, x, y, z, rotY, sx, sy, sz) {
  _e.set(0, rotY, 0);
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  _m.compose(_p, _q, _s);
  mesh.setMatrixAt(i, _m);
}

function instanced(geo, mat, count, { shadow = false, receive = true } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, count);
  m.castShadow = shadow;
  m.receiveShadow = receive;
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false; // the island is always in view; culling math on 480 instances costs more than it saves
  return m;
}

export function buildTerrain(world) {
  const group = new THREE.Group();
  const { island, pond } = world;

  // --- sea: one big disc; fog + the horizon do the rest ---
  // Radius scales with the world (fix 6: the 2600 disc no longer
  // covers a 3400-wide island's corners).
  const seaMat = new THREE.MeshStandardMaterial({ color: 0x1a5a8a, roughness: 0.35, metalness: 0.05 });
  const sea = new THREE.Mesh(new THREE.CircleGeometry(Math.max(island.rx, island.ry) * 1.9, 48), seaMat);
  sea.geometry.rotateX(-Math.PI / 2);
  sea.position.set(island.cx, 0, island.cy);
  sea.receiveShadow = true;
  group.add(sea);

  // --- beach ring: bevelled cylinder, sand top at y=6 ---
  const sandMat = new THREE.MeshStandardMaterial({ color: 0xd8c090, roughness: 0.95 });
  const beach = new THREE.Mesh(new THREE.CylinderGeometry(island.rx * 0.99, island.rx * 1.06, BEACH_Y, 48), sandMat);
  beach.scale.z = island.ry / island.rx;
  beach.position.set(island.cx, BEACH_Y / 2, island.cy);
  beach.receiveShadow = true;
  group.add(beach);

  // --- grass mesa: flat top at y=12, bevelled edge down to the sand ---
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x4a8a3f, roughness: 0.95 });
  const grass = new THREE.Mesh(new THREE.CylinderGeometry(island.rx * 0.93, island.rx * 0.99, GRASS_Y, 48), grassMat);
  grass.scale.z = island.ry / island.rx;
  grass.position.set(island.cx, GRASS_Y / 2, island.cy);
  grass.receiveShadow = true;
  group.add(grass);

  // --- pond: still blue disc on the grass + lily pads ---
  // Fix 6: the pond read as a flat blue sticker. Now it is WATER:
  // a slightly glossier surface + a sand rim grounding it + three
  // expanding ripple rings + a slow-drifting sun glint, all animated
  // in syncSway() so the water moves while the hero walks past it.
  const pondMat = new THREE.MeshStandardMaterial({ color: 0x2a7a9a, roughness: 0.15, metalness: 0.1 });
  const pondMesh = new THREE.Mesh(new THREE.CircleGeometry(pond.r, 32), pondMat);
  pondMesh.geometry.rotateX(-Math.PI / 2);
  pondMesh.position.set(pond.x, GRASS_Y + 0.4, pond.y);
  pondMesh.receiveShadow = true;
  group.add(pondMesh);
  // Sand rim: the water meets the grass through a beach edge, not a cut.
  const pondRim = new THREE.Mesh(
    new THREE.RingGeometry(pond.r * 0.98, pond.r + 14, 32).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xd8c090, roughness: 0.95 }),
  );
  pondRim.position.set(pond.x, GRASS_Y + 0.3, pond.y);
  pondRim.receiveShadow = true;
  group.add(pondRim);
  // Ripple rings: three rings expanding from small to pond-size, fading
  // out, looped with phase offsets — the water is always moving.
  const rippleMat = new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false });
  const pondRipples = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 32).rotateX(-Math.PI / 2), rippleMat.clone());
    ring.position.set(pond.x, GRASS_Y + 0.55, pond.y);
    ring.visible = true;
    group.add(ring);
    pondRipples.push(ring);
  }
  // Sun glint: a soft additive ellipse drifting slowly across the
  // surface — the shine that says "water" at a glance.
  const pondGlint = new THREE.Mesh(
    new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  pondGlint.scale.set(46, 1, 20);
  pondGlint.position.set(pond.x, GRASS_Y + 0.6, pond.y);
  group.add(pondGlint);
  const lilyMat = new THREE.MeshStandardMaterial({ color: 0x3a7a2e, roughness: 0.9 });
  const lilies = instanced(new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2), lilyMat, world.lilyPads.length);
  world.lilyPads.forEach((lp, i) => setInstance(lilies, i, lp.x, GRASS_Y + 0.7, lp.y, lp.rot, 14 * lp.s, 1, 10 * lp.s));
  group.add(lilies);

  // --- region ground patches (fix 6, open world): one InstancedMesh
  // of flat discs, per-instance colour = the region's ground tint.
  // Forest dark green, meadow bright green, volcanic dark ash, hill
  // grey-brown — a shot alone must say which region the hero is in.
  const regionPatchMesh = instanced(
    new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }),
    world.regionPatches.length, { receive: true },
  );
  world.regionPatches.forEach((pt, i) => {
    setInstance(regionPatchMesh, i, pt.x, GRASS_Y + 0.1, pt.y, 0, pt.r, 1, pt.r * 0.75);
    regionPatchMesh.setColorAt(i, new THREE.Color(pt.color));
  });
  regionPatchMesh.instanceColor.needsUpdate = true;
  group.add(regionPatchMesh);

  // --- landmarks (fix 6): one recognisable orientation point per
  // region, built from the same primitives as everything else.
  const lm = world.landmarks;
  // Dead tree (forest): a tall bare trunk + three bare branches, no
  // leaves at all — it reads as dead from any angle.
  {
    const gy = groundHeightAt(world, lm.deadTree.x, lm.deadTree.y);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(4, 7, 70, 8), MAT.woodDark);
    trunk.position.set(lm.deadTree.x, gy + 35, lm.deadTree.y);
    trunk.castShadow = true; trunk.receiveShadow = true;
    group.add(trunk);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.5;
      const br = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.4, 26, 6), MAT.woodDark);
      br.position.set(lm.deadTree.x + Math.cos(a) * 10, gy + 62, lm.deadTree.y + Math.sin(a) * 10);
      br.rotation.z = Math.cos(a) * 0.9;
      br.rotation.x = -Math.sin(a) * 0.9;
      br.castShadow = true;
      group.add(br);
    }
  }
  // Stone circle (hill): eight standing stones in a ring.
  {
    const gy = groundHeightAt(world, lm.stoneCircle.x, lm.stoneCircle.y);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(7, 0), MAT.rock);
      st.position.set(lm.stoneCircle.x + Math.cos(a) * 42, gy + 7, lm.stoneCircle.y + Math.sin(a) * 42);
      st.scale.set(1, 1.9, 1);
      st.rotation.y = a;
      st.castShadow = true; st.receiveShadow = true;
      group.add(st);
    }
  }
  // Volcanic vent (ash field): a dark cone with an ember ring at its
  // base; the smoke itself is particles spawned by game.js.
  {
    const gy = groundHeightAt(world, lm.vent.x, lm.vent.y);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(30, 34, 10),
      new THREE.MeshStandardMaterial({ color: 0x2a2422, roughness: 1 }),
    );
    cone.position.set(lm.vent.x, gy + 17, lm.vent.y);
    cone.castShadow = true; cone.receiveShadow = true;
    group.add(cone);
    const ember = new THREE.Mesh(
      new THREE.RingGeometry(26, 34, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff7010, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
    );
    ember.position.set(lm.vent.x, gy + 1, lm.vent.y);
    group.add(ember);
  }
  // Old pier (south beach): six weathered planks reaching into the sea.
  {
    for (let k = 0; k < 6; k++) {
      const px = lm.pier.x + (k - 2.5) * 0; // single-file pier, south
      const py = lm.pier.y + k * 22;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(34, 3, 18), MAT.woodDark);
      plank.position.set(px, 7, py);
      plank.castShadow = true; plank.receiveShadow = true;
      group.add(plank);
    }
    // Two posts at the pier's end, in the water.
    for (const dx of [-14, 14]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 16, 6), MAT.woodDark);
      post.position.set(lm.pier.x + dx, 8, lm.pier.y + 5 * 22);
      post.castShadow = true;
      group.add(post);
    }
  }

  // --- grass patches: two tones of flat discs, for ground variation ---
  const patchGeo = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
  const patchLight = instanced(patchGeo, new THREE.MeshStandardMaterial({ color: 0x5a9a4a, roughness: 0.95 }), world.grassPatches.length, { receive: true });
  world.grassPatches.forEach((pt, i) => setInstance(patchLight, i, pt.x, GRASS_Y + 0.15, pt.y, pt.rot, pt.r, 1, pt.r * 0.7));
  group.add(patchLight);
  const patchDark = instanced(patchGeo, new THREE.MeshStandardMaterial({ color: 0x3a7a34, roughness: 0.95 }), world.grassPatchesDark.length, { receive: true });
  world.grassPatchesDark.forEach((pt, i) => setInstance(patchDark, i, pt.x, GRASS_Y + 0.25, pt.y, pt.rot, pt.r, 1, pt.r * 0.7));
  group.add(patchDark);

  // --- trees: trunk + two foliage cones + a crown ball, one
  // InstancedMesh each ---
  // Fix 6: the two stacked cones read as flat stickers from the 45°
  // camera — every tree the same silhouette. Now each tree has a
  // THIRD canopy volume (a crown ball on top, offset to one side so
  // the crown is asymmetric) and per-instance colour variation (three
  // greens, seeded), so no two trees match. The crown + high cone
  // also sway gently in syncSway(); the trunk + low cone stay put.
  const treeGeo = {
    trunk: new THREE.CylinderGeometry(3.2, 4.2, 16, 8),
    low: new THREE.ConeGeometry(11, 20, 8),
    high: new THREE.ConeGeometry(8, 14, 8),
    crown: new THREE.SphereGeometry(6.5, 10, 8),
  };
  const leafLight = new THREE.MeshStandardMaterial({ color: 0x3f8040, roughness: 0.95 });
  const treeMesh = {
    trunk: instanced(treeGeo.trunk, MAT.trunk, world.trees.length, { shadow: true }),
    low: instanced(treeGeo.low, MAT.leaf, world.trees.length, { shadow: true }),
    high: instanced(treeGeo.high, MAT.leafDark, world.trees.length, { shadow: true }),
    crown: instanced(treeGeo.crown, leafLight, world.trees.length, { shadow: true }),
  };
  // Per-instance greens: the material colour is the base; the instance
  // colour multiplies it, so the three tints below are subtle shifts,
  // never a different tree species.
  const treeTints = [new THREE.Color(0xffffff), new THREE.Color(0xd8e8c8), new THREE.Color(0xc0d8b0)];
  const placeTree = (t, i, scale) => {
    const gy = groundHeightAt(world, t.x, t.y);
    setInstance(treeMesh.trunk, i, t.x, gy + 8 * scale, t.y, t.rot, scale, scale, scale);
    setInstance(treeMesh.low, i, t.x, gy + 22 * scale, t.y, t.rot, scale, scale, scale);
    setInstance(treeMesh.high, i, t.x, gy + 34 * scale, t.y, t.rot, scale, scale, scale);
    // Crown ball: offset to one side (+X, rotated by the tree's own
    // rot) so the silhouette is asymmetric, never a centred lollipop.
    const cox = Math.cos(t.rot) * 3 * scale;
    const coz = Math.sin(t.rot) * 3 * scale;
    setInstance(treeMesh.crown, i, t.x + cox, gy + 42 * scale, t.y + coz, t.rot, scale, scale * 0.85, scale);
  };
  world.trees.forEach((t, i) => {
    placeTree(t, i, t.s);
    const tint = treeTints[Math.floor(t.hue * treeTints.length) % treeTints.length];
    treeMesh.low.setColorAt(i, tint);
    treeMesh.high.setColorAt(i, tint);
    treeMesh.crown.setColorAt(i, tint);
  });
  treeMesh.low.instanceColor.needsUpdate = true;
  treeMesh.high.instanceColor.needsUpdate = true;
  treeMesh.crown.instanceColor.needsUpdate = true;
  group.add(treeMesh.trunk, treeMesh.low, treeMesh.high, treeMesh.crown);

  // --- rocks: grey dodecahedrons ---
  const rockMesh = instanced(new THREE.DodecahedronGeometry(9, 0), MAT.rock, world.rocks.length, { shadow: true });
  const placeRock = (r, i, scale) => {
    const gy = groundHeightAt(world, r.x, r.y);
    setInstance(rockMesh, i, r.x, gy + 4 * scale, r.y, r.rot, scale, scale * 0.75, scale);
  };
  world.rocks.forEach((r, i) => placeRock(r, i, r.s));
  group.add(rockMesh);

  // --- bushes: squashed spheres + red berries on top ---
  const bushMesh = instanced(new THREE.SphereGeometry(9, 10, 8), MAT.leafDark, world.bushes.length, { shadow: true });
  const berryMesh = instanced(new THREE.SphereGeometry(1.8, 8, 6), new THREE.MeshStandardMaterial({ color: 0xe5484d, roughness: 0.6 }), world.bushes.length * 5);
  const placeBush = (b, i, show) => {
    const gy = groundHeightAt(world, b.x, b.y);
    setInstance(bushMesh, i, b.x, gy + 5 * b.s, b.y, 0, b.s, b.s * 0.7, b.s);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + 0.6;
      const s = show ? 1 : 0;
      setInstance(berryMesh, i * 5 + k, b.x + Math.cos(a) * 6.5 * b.s, gy + (7 + (k % 2) * 3) * b.s, b.y + Math.sin(a) * 6.5 * b.s, 0, s, s, s);
    }
  };
  world.bushes.forEach((b, i) => placeBush(b, i, b.berries > 0));
  group.add(bushMesh, berryMesh);

  // --- fiber tufts: 3 pale cones per tuft ---
  const fiberMesh = instanced(new THREE.ConeGeometry(2.5, 10, 6), new THREE.MeshStandardMaterial({ color: 0xc9d47a, roughness: 0.9 }), world.fiberTufts.length * 3);
  const placeFiber = (f, i, scale) => {
    const gy = groundHeightAt(world, f.x, f.y);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + f.rot;
      setInstance(fiberMesh, i * 3 + k, f.x + Math.cos(a) * 3, gy + 5 * scale, f.y + Math.sin(a) * 3, a, scale, scale, scale);
    }
  };
  world.fiberTufts.forEach((f, i) => placeFiber(f, i, f.s));
  group.add(fiberMesh);

  // --- grass tufts: 480 small cones, the ground's texture ---
  // Fix 6: one flat green + no motion read as a printed carpet. Now
  // three greens (per-instance colour) + a gentle wind sway in
  // syncSway(). The cone geometry is translated so its BASE sits at
  // the origin — the sway tilts each tuft around its foot, never
  // around its middle (a tuft that wobbles around its centre looks
  // broken, not windy).
  const tuftGeo = new THREE.ConeGeometry(2.5, 9, 5).translate(0, 4.5, 0);
  const grassTuftMesh = instanced(tuftGeo, new THREE.MeshStandardMaterial({ color: 0x558f45, roughness: 0.95 }), world.grassTufts.length);
  const tuftTints = [new THREE.Color(0xffffff), new THREE.Color(0xc8e8b0), new THREE.Color(0x9ac888)];
  world.grassTufts.forEach((t, i) => {
    const gy = groundHeightAt(world, t.x, t.y);
    setInstance(grassTuftMesh, i, t.x, gy, t.y, t.rot, t.s, t.s, t.s);
    grassTuftMesh.setColorAt(i, tuftTints[i % tuftTints.length]);
  });
  grassTuftMesh.instanceColor.needsUpdate = true;
  group.add(grassTuftMesh);

  // --- decor: flowers, mushrooms, driftwood, pebbles, shells ---
  const flowerColors = [0xe86a9a, 0xf2c14e, 0xffffff, 0xff8a4a, 0xc080ff];
  const flowerStem = instanced(new THREE.CylinderGeometry(0.5, 0.5, 6, 5), MAT.leafDark, world.flowers.length);
  const flowerHead = instanced(new THREE.SphereGeometry(2.2, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), world.flowers.length);
  world.flowers.forEach((f, i) => {
    const gy = groundHeightAt(world, f.x, f.y);
    setInstance(flowerStem, i, f.x, gy + 3, f.y, 0, 1, 1, 1);
    setInstance(flowerHead, i, f.x, gy + 7, f.y, 0, 1, 1, 1);
    flowerHead.setColorAt(i, new THREE.Color(flowerColors[Math.floor(f.hue * flowerColors.length) % flowerColors.length]));
  });
  flowerHead.instanceColor.needsUpdate = true;
  group.add(flowerStem, flowerHead);

  const mushStem = instanced(new THREE.CylinderGeometry(1.6, 2.2, 5, 6), MAT.white, world.mushrooms.length);
  const mushCap = instanced(new THREE.SphereGeometry(3.4, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc23a2e, roughness: 0.8 }), world.mushrooms.length);
  world.mushrooms.forEach((m, i) => {
    const gy = groundHeightAt(world, m.x, m.y);
    setInstance(mushStem, i, m.x, gy + 2.5 * m.s, m.y, 0, m.s, m.s, m.s);
    setInstance(mushCap, i, m.x, gy + 5 * m.s, m.y, m.rot, m.s, m.s, m.s);
  });
  group.add(mushStem, mushCap);

  const driftMesh = instanced(new THREE.CylinderGeometry(1.8, 1.4, 16, 6), MAT.woodDark, world.driftwood.length);
  world.driftwood.forEach((d, i) => {
    const gy = groundHeightAt(world, d.x, d.y);
    _e.set(Math.PI / 2 - 0.15, d.rot, 0);
    _q.setFromEuler(_e);
    _p.set(d.x, gy + 1.5, d.y);
    _s.set(d.s, d.s, d.s);
    _m.compose(_p, _q, _s);
    driftMesh.setMatrixAt(i, _m);
  });
  group.add(driftMesh);

  const pebbleMesh = instanced(new THREE.DodecahedronGeometry(2.5, 0), MAT.rockDark, world.pebbles.length);
  world.pebbles.forEach((p, i) => {
    const gy = groundHeightAt(world, p.x, p.y);
    setInstance(pebbleMesh, i, p.x, gy + 1.2, p.y, p.rot, p.s, p.s * 0.6, p.s);
  });
  group.add(pebbleMesh);

  const shellMesh = instanced(new THREE.SphereGeometry(2.5, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2d8c8, roughness: 0.7 }), world.shells.length);
  world.shells.forEach((sh, i) => {
    const gy = groundHeightAt(world, sh.x, sh.y);
    setInstance(shellMesh, i, sh.x, gy + 1, sh.y, sh.rot, sh.s, sh.s * 0.5, sh.s);
  });
  group.add(shellMesh);

  // --- fireflies / ash motes: one Points cloud, seeded positions ---
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(world.motes.length * 3);
  world.motes.forEach((mo, i) => {
    motePos[i * 3] = mo.x;
    motePos[i * 3 + 1] = groundHeightAt(world, mo.x, mo.y) + 16 + (i % 5) * 9;
    motePos[i * 3 + 2] = mo.y;
  });
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({ color: 0xffd9a0, size: 3.2, sizeAttenuation: true, transparent: true, opacity: 0.65, depthWrite: false });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  group.add(motes);

  // --- node sync: chopped nodes vanish (scale 0), regrown ones return.
  // Only writes matrices when a node's state actually changed.
  const last = {
    trees: world.trees.map((t) => t.hp),
    rocks: world.rocks.map((r) => r.hp),
    bushes: world.bushes.map((b) => b.berries),
    fiber: world.fiberTufts.map((f) => f.hp),
  };
  function syncNodes() {
    let dirty = false;
    world.trees.forEach((t, i) => {
      if (t.hp !== last.trees[i]) {
        last.trees[i] = t.hp;
        placeTree(t, i, t.hp > 0 ? t.s : 0);
        treeMesh.trunk.instanceMatrix.needsUpdate = true;
        treeMesh.low.instanceMatrix.needsUpdate = true;
        treeMesh.high.instanceMatrix.needsUpdate = true;
        treeMesh.crown.instanceMatrix.needsUpdate = true;
        dirty = true;
      }
    });
    world.rocks.forEach((r, i) => {
      if (r.hp !== last.rocks[i]) {
        last.rocks[i] = r.hp;
        placeRock(r, i, r.hp > 0 ? r.s : 0);
        rockMesh.instanceMatrix.needsUpdate = true;
        dirty = true;
      }
    });
    world.bushes.forEach((b, i) => {
      if (b.berries !== last.bushes[i]) {
        last.bushes[i] = b.berries;
        placeBush(b, i, b.berries > 0);
        berryMesh.instanceMatrix.needsUpdate = true;
        dirty = true;
      }
    });
    world.fiberTufts.forEach((f, i) => {
      if (f.hp !== last.fiber[i]) {
        last.fiber[i] = f.hp;
        placeFiber(f, i, f.hp > 0 ? f.s : 0);
        fiberMesh.instanceMatrix.needsUpdate = true;
        dirty = true;
      }
    });
    return dirty;
  }

  // --- wind + water motion (fix 6): the world must feel ALIVE while
  // the hero walks, not like a printed carpet. Called every frame from
  // render.js with the game time. Cheap: ~540 matrix composes + 3
  // small instance uploads per frame; the sway is a tilt around each
  // tuft's foot and a slide of each crown (the trunk never moves).
  // Chopped trees (hp 0) are skipped — syncNodes owns their zero scale.
  function setInstanceTilt(mesh, i, x, y, z, rotX, rotY, rotZ, sx, sy, sz) {
    _e.set(rotX, rotY, rotZ);
    _q.setFromEuler(_e);
    _p.set(x, y, z);
    _s.set(sx, sy, sz);
    _m.compose(_p, _q, _s);
    mesh.setMatrixAt(i, _m);
  }
  function syncSway(time) {
    // Tree crowns drift in the wind (high cone + crown ball only).
    world.trees.forEach((t, i) => {
      if (t.hp <= 0) return;
      const gy = groundHeightAt(world, t.x, t.y);
      const ox = Math.sin(time * 0.8 + t.sway) * 1.3 * t.s;
      const oz = Math.cos(time * 0.7 + t.sway) * 0.9 * t.s;
      setInstance(treeMesh.high, i, t.x + ox, gy + 34 * t.s, t.y + oz, t.rot, t.s, t.s, t.s);
      const cox = Math.cos(t.rot) * 3 * t.s;
      const coz = Math.sin(t.rot) * 3 * t.s;
      setInstance(treeMesh.crown, i, t.x + cox + ox, gy + 42 * t.s, t.y + coz + oz, t.rot, t.s, t.s * 0.85, t.s);
    });
    treeMesh.high.instanceMatrix.needsUpdate = true;
    treeMesh.crown.instanceMatrix.needsUpdate = true;
    // Grass tufts tilt around their foot, each on its own phase.
    world.grassTufts.forEach((t, i) => {
      const gy = groundHeightAt(world, t.x, t.y);
      const rz = Math.sin(time * 1.3 + t.rot) * 0.06;
      const rx = Math.cos(time * 1.1 + t.rot) * 0.04;
      setInstanceTilt(grassTuftMesh, i, t.x, gy, t.y, rx, t.rot, rz, t.s, t.s, t.s);
    });
    grassTuftMesh.instanceMatrix.needsUpdate = true;
    // Pond ripples: three rings expanding and fading, looped.
    for (let i = 0; i < pondRipples.length; i++) {
      const ph = (time * 0.22 + i / 3) % 1;
      const s = pond.r * (0.15 + 0.85 * ph);
      pondRipples[i].scale.set(s, 1, s);
      pondRipples[i].material.opacity = 0.32 * (1 - ph);
    }
    // Sun glint drifts slowly across the water.
    pondGlint.position.x = pond.x + Math.sin(time * 0.12) * 40;
    pondGlint.position.z = pond.y + Math.cos(time * 0.09) * 25;
    pondGlint.material.opacity = 0.14 + 0.05 * Math.sin(time * 0.5);
  }

  return { group, syncNodes, syncSway, motes, moteMat };
}
