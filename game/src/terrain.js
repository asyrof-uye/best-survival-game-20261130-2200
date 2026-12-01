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
  const seaMat = new THREE.MeshStandardMaterial({ color: 0x1a5a8a, roughness: 0.35, metalness: 0.05 });
  const sea = new THREE.Mesh(new THREE.CircleGeometry(2600, 48), seaMat);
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
  const pondMat = new THREE.MeshStandardMaterial({ color: 0x2a7a9a, roughness: 0.25, metalness: 0.05 });
  const pondMesh = new THREE.Mesh(new THREE.CircleGeometry(pond.r, 32), pondMat);
  pondMesh.geometry.rotateX(-Math.PI / 2);
  pondMesh.position.set(pond.x, GRASS_Y + 0.4, pond.y);
  pondMesh.receiveShadow = true;
  group.add(pondMesh);
  const lilyMat = new THREE.MeshStandardMaterial({ color: 0x3a7a2e, roughness: 0.9 });
  const lilies = instanced(new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2), lilyMat, world.lilyPads.length);
  world.lilyPads.forEach((lp, i) => setInstance(lilies, i, lp.x, GRASS_Y + 0.7, lp.y, lp.rot, 14 * lp.s, 1, 10 * lp.s));
  group.add(lilies);

  // --- grass patches: two tones of flat discs, for ground variation ---
  const patchGeo = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
  const patchLight = instanced(patchGeo, new THREE.MeshStandardMaterial({ color: 0x5a9a4a, roughness: 0.95 }), world.grassPatches.length, { receive: true });
  world.grassPatches.forEach((pt, i) => setInstance(patchLight, i, pt.x, GRASS_Y + 0.15, pt.y, pt.rot, pt.r, 1, pt.r * 0.7));
  group.add(patchLight);
  const patchDark = instanced(patchGeo, new THREE.MeshStandardMaterial({ color: 0x3a7a34, roughness: 0.95 }), world.grassPatchesDark.length, { receive: true });
  world.grassPatchesDark.forEach((pt, i) => setInstance(patchDark, i, pt.x, GRASS_Y + 0.25, pt.y, pt.rot, pt.r, 1, pt.r * 0.7));
  group.add(patchDark);

  // --- trees: trunk + two foliage cones, one InstancedMesh each ---
  const treeGeo = {
    trunk: new THREE.CylinderGeometry(3.2, 4.2, 16, 8),
    low: new THREE.ConeGeometry(11, 20, 8),
    high: new THREE.ConeGeometry(8, 14, 8),
  };
  const treeMesh = {
    trunk: instanced(treeGeo.trunk, MAT.trunk, world.trees.length, { shadow: true }),
    low: instanced(treeGeo.low, MAT.leaf, world.trees.length, { shadow: true }),
    high: instanced(treeGeo.high, MAT.leafDark, world.trees.length, { shadow: true }),
  };
  const placeTree = (t, i, scale) => {
    const gy = groundHeightAt(world, t.x, t.y);
    setInstance(treeMesh.trunk, i, t.x, gy + 8 * scale, t.y, t.rot, scale, scale, scale);
    setInstance(treeMesh.low, i, t.x, gy + 22 * scale, t.y, t.rot, scale, scale, scale);
    setInstance(treeMesh.high, i, t.x, gy + 34 * scale, t.y, t.rot, scale, scale, scale);
  };
  world.trees.forEach((t, i) => placeTree(t, i, t.s));
  group.add(treeMesh.trunk, treeMesh.low, treeMesh.high);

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
  const grassTuftMesh = instanced(new THREE.ConeGeometry(2.5, 9, 5), new THREE.MeshStandardMaterial({ color: 0x558f45, roughness: 0.95 }), world.grassTufts.length);
  world.grassTufts.forEach((t, i) => {
    const gy = groundHeightAt(world, t.x, t.y);
    setInstance(grassTuftMesh, i, t.x, gy + 4 * t.s, t.y, t.rot, t.s, t.s, t.s);
  });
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

  return { group, syncNodes, motes, moteMat };
}
