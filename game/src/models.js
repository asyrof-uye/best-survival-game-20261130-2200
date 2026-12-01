// ASHLIGHT 3D models — every character and prop, built from Three.js
// primitives (low-poly, code-built). One factory per thing, one clear
// job each; the palette, proportions, light direction and detail density
// are shared across the whole family so no asset drifts.
//
// THE HERO IS THE VISUAL TARGET. He must read as an UPRIGHT HUMAN at
// 300px and as a standing person in a blacked-out silhouette — never a
// beetle: head, shoulders, torso, TWO arms, TWO legs that walk, no
// antennae, no side legs, no round shell. Every monster is built AFTER
// the hero, against the same target.
import * as THREE from 'three';

// --- shared palette (one material per colour, reused by every model) ---
export const MAT = {
  cloak: new THREE.MeshStandardMaterial({ color: 0xc96f2e, roughness: 0.85 }),
  cloakDark: new THREE.MeshStandardMaterial({ color: 0x8a4a1c, roughness: 0.9 }),
  skin: new THREE.MeshStandardMaterial({ color: 0xe8b98a, roughness: 0.7 }),
  trouser: new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.95 }),
  boot: new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.9 }),
  pack: new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.95 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xd8d8dc, roughness: 0.35, metalness: 0.7 }),
  steelHero: new THREE.MeshStandardMaterial({ color: 0xd8d8dc, roughness: 0.35, metalness: 0.7 }), // hero weapons only — glows ember-hot while Power Strike is armed
  wood: new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 0.9 }),
  woodDark: new THREE.MeshStandardMaterial({ color: 0x5a4028, roughness: 0.95 }),
  flame: new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff7010, emissiveIntensity: 2.2, roughness: 0.6 }),
  flameInner: new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffc040, emissiveIntensity: 3.0, roughness: 0.5 }),
  wolfFur: new THREE.MeshStandardMaterial({ color: 0x5a5f6a, roughness: 0.95, emissive: 0x0d1118, emissiveIntensity: 1 }),
  wolfDark: new THREE.MeshStandardMaterial({ color: 0x3c4048, roughness: 0.95 }),
  wolfEye: new THREE.MeshStandardMaterial({ color: 0xff8830, emissive: 0xff5500, emissiveIntensity: 3.5 }),
  orcSkin: new THREE.MeshStandardMaterial({ color: 0x6a8f5f, roughness: 0.9, emissive: 0x0e1a10, emissiveIntensity: 1 }),
  orcDark: new THREE.MeshStandardMaterial({ color: 0x4a6a42, roughness: 0.95 }),
  orcEye: new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xcc1100, emissiveIntensity: 4.0 }),
  bone: new THREE.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.8 }),
  boneDark: new THREE.MeshStandardMaterial({ color: 0xb8b4a8, roughness: 0.85 }),
  socket: new THREE.MeshStandardMaterial({ color: 0x14100c, roughness: 1.0 }),
  spiderBody: new THREE.MeshStandardMaterial({ color: 0x7d5fa8, roughness: 0.85, emissive: 0x1a1030, emissiveIntensity: 1 }),
  spiderDark: new THREE.MeshStandardMaterial({ color: 0x463366, roughness: 0.9, emissive: 0x140d28, emissiveIntensity: 1 }),
  spiderEye: new THREE.MeshStandardMaterial({ color: 0xc080ff, emissive: 0x9040ff, emissiveIntensity: 4.0 }),
  hourglass: new THREE.MeshStandardMaterial({ color: 0xff7010, emissive: 0xff4400, emissiveIntensity: 4.0 }),
  deerFur: new THREE.MeshStandardMaterial({ color: 0xc8a878, roughness: 0.95 }),
  deerDark: new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.95 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x2e6b2e, roughness: 0.95 }),
  leafDark: new THREE.MeshStandardMaterial({ color: 0x245524, roughness: 0.95 }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.95 }),
  rock: new THREE.MeshStandardMaterial({ color: 0x8a8f98, roughness: 0.95 }),
  rockDark: new THREE.MeshStandardMaterial({ color: 0x6a6f78, roughness: 0.95 }),
  stone: new THREE.MeshStandardMaterial({ color: 0x7a7f88, roughness: 0.95 }),
  meat: new THREE.MeshStandardMaterial({ color: 0xd88a7a, roughness: 0.8 }),
  white: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }),
  black: new THREE.MeshBasicMaterial({ color: 0x000000 }),
};

// Small helpers so every model reads the same way.
function box(w, h, d, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, mat, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function sph(r, mat, w = 12, h = 10) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, w, h), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cone(r, h, mat, seg = 10) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
// A limb pivoted at its top (shoulder / hip) so a walk swing rotates
// around the joint, never around the limb's middle.
function limbPivot() {
  return new THREE.Group();
}

// ---------------------------------------------------------------------------
// HERO — the visual target. Upright biped, ~52 units tall at scale 1
// (drawn at CONFIG.playerDrawScale 2.0 => ~104 units, same as the 2D
// hero's on-screen height). Forward is +X; rotation.y = -angle turns
// the 2D aim angle into the 3D facing. Parts are named for animation:
// legL/legR pivot at the hips, armL/armR at the shoulders, torso for
// breathing, spear rides the right arm, torch the left.
// ---------------------------------------------------------------------------
export function makeHero() {
  const g = new THREE.Group();
  const parts = {};

  // --- legs: two SEPARATE columns, trousers + boots, hip pivots ---
  const mkLeg = (z) => {
    const hip = limbPivot();
    hip.position.set(0, 27, z);
    const thigh = cyl(3.4, 3.0, 15, MAT.trouser);
    thigh.position.y = -7.5;
    hip.add(thigh);
    const bootM = box(7.5, 4.5, 4.5, MAT.boot);
    bootM.position.set(1.2, -16.5, 0);
    hip.add(bootM);
    g.add(hip);
    return hip;
  };
  parts.legL = mkLeg(-5.2);
  parts.legR = mkLeg(5.2);

  // --- torso: rust-orange cloak, tapered (shoulders wide, waist narrow),
  // NOT a sphere — a vertical form with a clear shoulder line ---
  const torso = new THREE.Group();
  torso.position.y = 27;
  const cloak = cyl(11, 8.5, 19, MAT.cloak, 12);
  cloak.position.y = 9.5;
  torso.add(cloak);
  const shoulders = sph(10.5, MAT.cloak);
  shoulders.scale.set(1.45, 0.55, 0.95);
  shoulders.position.y = 19;
  torso.add(shoulders);
  // Cloak hem + belt so the torso reads as clothing, not a shell.
  const hem = cyl(9.2, 10.2, 3, MAT.cloakDark, 12);
  hem.position.y = 1.5;
  torso.add(hem);
  const belt = cyl(9.6, 9.6, 2.2, MAT.boot, 12);
  belt.position.y = 8;
  torso.add(belt);
  g.add(torso);
  parts.torso = torso;

  // --- backpack: box + bedroll, on the BACK (-X) ---
  const pack = box(6, 12, 10, MAT.pack);
  pack.position.set(-10.5, 37, 0);
  g.add(pack);
  const bedroll = cyl(3, 3, 11, MAT.cloakDark, 8);
  bedroll.rotation.x = Math.PI / 2;
  bedroll.position.set(-10.5, 44.5, 0);
  g.add(bedroll);

  // --- arms: two separate arms at the sides, shoulder pivots ---
  const mkArm = (z) => {
    const sh = limbPivot();
    sh.position.set(0, 45, z);
    const upper = cyl(2.7, 2.4, 14, MAT.cloak);
    upper.position.y = -7;
    sh.add(upper);
    const hand = sph(3.1, MAT.skin);
    hand.position.y = -15;
    sh.add(hand);
    g.add(sh);
    return sh;
  };
  parts.armL = mkArm(-14.5);
  parts.armR = mkArm(14.5);

  // --- spear: long shaft + steel tip, held in the RIGHT hand (parented
  // to the arm so the walk swing and the attack sweep carry it) ---
  const spear = new THREE.Group();
  const shaft = cyl(1.1, 1.1, 46, MAT.wood, 8);
  shaft.position.y = 12;
  spear.add(shaft);
  const tip = cone(2.2, 9, MAT.steelHero, 8);
  tip.position.y = 39;
  spear.add(tip);
  spear.position.set(2, -15, 0);
  spear.rotation.z = -0.5; // tip forward (+X) and up
  spear.rotation.x = 0.12;
  parts.armR.add(spear);
  parts.spear = spear;

  // --- bow: curved limb + string + nocked arrow, in the RIGHT hand ---
  // (Fix 5: the hero holds the SELECTED weapon; render.js toggles
  // spear/bow/sword/axe visibility by game.selectedWeapon.)
  const bow = new THREE.Group();
  const bowLimb = new THREE.Mesh(new THREE.TorusGeometry(15, 1.3, 8, 16, Math.PI * 1.1), MAT.wood);
  bowLimb.castShadow = true;
  bowLimb.rotation.z = Math.PI / 2 - Math.PI * 0.55;
  bow.add(bowLimb);
  const bowString = box(1, 26, 1, MAT.white);
  bowString.position.set(-8.5, 0, 0);
  bow.add(bowString);
  const bowArrow = cyl(0.7, 0.7, 22, MAT.woodDark, 6);
  bowArrow.rotation.z = Math.PI / 2;
  bowArrow.position.set(2, 0, 0);
  bow.add(bowArrow);
  const bowTip = cone(1.4, 4, MAT.steelHero, 6);
  bowTip.rotation.z = -Math.PI / 2;
  bowTip.position.set(14, 0, 0);
  bow.add(bowTip);
  bow.position.set(2, -15, 0);
  bow.rotation.z = -0.15;
  parts.armR.add(bow);
  parts.bow = bow;

  // --- sword: steel blade + guard + grip, in the RIGHT hand ---
  const sword = new THREE.Group();
  const blade = box(3.2, 26, 1.0, MAT.steelHero);
  blade.position.y = 14;
  sword.add(blade);
  const swordTip = cone(1.6, 5, MAT.steelHero, 4);
  swordTip.position.y = 29;
  sword.add(swordTip);
  const guard = box(11, 2.2, 2.6, MAT.woodDark);
  guard.position.y = 1;
  sword.add(guard);
  const grip = cyl(1.4, 1.4, 7, MAT.woodDark, 8);
  grip.position.y = -3.5;
  sword.add(grip);
  sword.position.set(2, -15, 0);
  sword.rotation.z = -0.5;
  parts.armR.add(sword);
  parts.sword = sword;

  // --- axe: long haft + broad steel head, in the RIGHT hand ---
  const axe = new THREE.Group();
  const haft = cyl(1.3, 1.3, 32, MAT.wood, 8);
  haft.position.y = 8;
  axe.add(haft);
  const axeHead = box(11, 9, 2.2, MAT.steelHero);
  axeHead.position.set(5, 22, 0);
  axe.add(axeHead);
  const axeEdge = box(2.5, 9, 2.6, MAT.steelHero);
  axeEdge.position.set(11, 22, 0);
  axe.add(axeEdge);
  axe.position.set(2, -15, 0);
  axe.rotation.z = -0.5;
  parts.armR.add(axe);
  parts.axe = axe;

  // --- fishing rod: long thin shaft + reel + line, in the RIGHT hand
  // (fix 6 — tools, not weapons). The bobber lives in the water, not
  // on the rod: render.js draws it at the cast point while fishing.
  const rod = new THREE.Group();
  const rodShaft = cyl(0.9, 0.7, 52, MAT.wood, 8);
  rodShaft.position.y = 14;
  rod.add(rodShaft);
  const rodReel = new THREE.Mesh(new THREE.TorusGeometry(3.4, 1.1, 8, 12), MAT.steelHero);
  rodReel.position.set(0, -2, 3.5);
  rodReel.castShadow = true;
  rod.add(rodReel);
  const rodLine = box(0.7, 26, 0.7, MAT.white);
  rodLine.position.set(0, 36, 0);
  rodLine.rotation.z = 0.25;
  rod.add(rodLine);
  rod.position.set(2, -15, 0);
  rod.rotation.z = -0.35;
  parts.armR.add(rod);
  parts.rod = rod;

  // --- hoe: long shaft + steel blade, in the RIGHT hand (fix 6).
  // The blade points down-forward: the hero works the ground with it.
  const hoe = new THREE.Group();
  const hoeShaft = cyl(1.2, 1.2, 34, MAT.wood, 8);
  hoeShaft.position.y = 8;
  hoe.add(hoeShaft);
  const hoeBlade = box(10, 8, 1.6, MAT.steelHero);
  hoeBlade.position.set(4, 26, 0);
  hoeBlade.rotation.z = -0.5;
  hoe.add(hoeBlade);
  const hoeNeck = box(3, 6, 2, MAT.woodDark);
  hoeNeck.position.set(1, 22, 0);
  hoe.add(hoeNeck);
  hoe.position.set(2, -15, 0);
  hoe.rotation.z = -0.5;
  parts.armR.add(hoe);
  parts.hoe = hoe;

  // --- torch: short shaft + flame, in the LEFT hand (shown only when
  // the player owns a torch; render.js toggles visibility) ---
  const torch = new THREE.Group();
  const tshaft = cyl(1.3, 1.1, 10, MAT.woodDark, 8);
  torch.add(tshaft);
  const tflame = cone(3.2, 8, MAT.flame, 8);
  tflame.position.y = 8;
  torch.add(tflame);
  const tflameIn = cone(1.7, 5, MAT.flameInner, 8);
  tflameIn.position.y = 7;
  torch.add(tflameIn);
  torch.position.set(2, -15, 0);
  torch.rotation.z = -0.35;
  parts.armL.add(torch);
  parts.torch = torch;
  parts.torchFlame = tflame;
  parts.torchFlameInner = tflameIn;
  // The torch's own point light (no shadow — a point-light shadow
  // renders the scene six times). It rides the torch.
  const torchLight = new THREE.PointLight(0xff9a30, 0, 190, 1.6);
  torchLight.position.set(0, 12, 0);
  torch.add(torchLight);
  parts.torchLight = torchLight;

  // --- head: skin face + pointed hood, face open toward +X ---
  const head = new THREE.Group();
  head.position.set(1.5, 52, 0);
  const skull = sph(6.6, MAT.skin);
  head.add(skull);
  // Hood: a cone over the top and back, leaving the face open.
  const hood = cone(7.6, 13, MAT.cloak, 10);
  hood.position.set(-1.2, 4.5, 0);
  hood.rotation.z = 0.28;
  head.add(hood);
  const hoodRim = new THREE.Mesh(new THREE.TorusGeometry(6.4, 1.6, 8, 14), MAT.cloakDark);
  hoodRim.rotation.y = Math.PI / 2;
  hoodRim.rotation.x = 0.15;
  hoodRim.position.set(1.5, 1.5, 0);
  hoodRim.castShadow = true;
  head.add(hoodRim);
  // Eyes: two dark dots on the +X face.
  for (const z of [-2.4, 2.4]) {
    const eye = sph(0.95, MAT.socket, 8, 6);
    eye.position.set(5.9, 1.2, z);
    head.add(eye);
  }
  g.add(head);
  parts.head = head;

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.parts = parts;
  g.userData.walkPhase = 0;
  return g;
}

// Animate the hero: walk cycle (legs + arms swing opposite, body bob),
// breathing at rest, spear swing on attack, hurt flash on damage.
// `moving` and `speedFrac` come from the player's velocity; `swing`
// is player.swingAnim (1 -> 0); `hurt` is player.hurtFlash.
export function animateHero(g, dt, time, moving, speedFrac, swing, hurt) {
  const p = g.userData.parts;
  if (moving) {
    g.userData.walkPhase += dt * (6 + 7 * speedFrac);
    const s = Math.sin(g.userData.walkPhase);
    p.legL.rotation.z = s * 0.55;
    p.legR.rotation.z = -s * 0.55;
    p.armL.rotation.z = -s * 0.35;
    p.armR.rotation.z = s * 0.35;
    g.position.y = g.userData.baseY + Math.abs(Math.cos(g.userData.walkPhase)) * 1.6;
  } else {
    p.legL.rotation.z *= 0.85;
    p.legR.rotation.z *= 0.85;
    p.armL.rotation.z *= 0.85;
    p.armR.rotation.z *= 0.85;
    g.position.y = g.userData.baseY + Math.sin(time * 2.1) * 0.7;
  }
  // Breathing: the torso swells a touch at rest.
  const breathe = 1 + Math.sin(time * 2.1) * 0.018;
  p.torso.scale.set(1, breathe, 1);
  // Attack: the spear arm sweeps forward (absolute offset, applied
  // fresh each frame so it can never accumulate); the spear rides the arm.
  p.armR.rotation.z -= swing * 1.1;
  p.armR.rotation.x = swing * 0.55;
  // Hurt: the whole figure flashes (emissive lift on the cloak).
  MAT.cloak.emissive.setRGB(hurt * 0.55, hurt * 0.08, hurt * 0.05);
  // Torch flame flicker.
  if (p.torch.visible) {
    const f = 1 + Math.sin(time * 11 + 1.3) * 0.18 + Math.sin(time * 23) * 0.08;
    p.torchFlame.scale.set(f, 1 + Math.sin(time * 13) * 0.22, f);
    p.torchFlameInner.scale.set(f, 1 + Math.sin(time * 17) * 0.25, f);
  }
}

// ---------------------------------------------------------------------------
// MONSTERS — same palette discipline, proportions and light direction as
// the hero. Each kind has its own silhouette + colour + gait, and NONE of
// them may read as an insect: the wolf is a four-legged mammal (long
// body, 4 legs, tail, snout), the orc and skeleton are biped humanoids,
// and ONLY the spider is insect-like — specifically a spider (8 long
// legs + two-part body + hourglass), never a dark blob.
// Forward is +X for all of them; render.js sets rotation.y = -angle.
// ---------------------------------------------------------------------------

// WOLF — quadruped mammal, ~36 long at scale 1 (x1.9 => ~68).
export function makeWolfModel() {
  const g = new THREE.Group();
  const parts = {};
  // Long horizontal body: capsule along X.
  const body = new THREE.Group();
  body.position.y = 13;
  const trunk = cyl(6.5, 6.5, 20, MAT.wolfFur, 10);
  trunk.rotation.z = Math.PI / 2;
  body.add(trunk);
  const chest = sph(6.5, MAT.wolfFur);
  chest.position.x = 10;
  body.add(chest);
  const haunch = sph(6, MAT.wolfFur);
  haunch.position.x = -10;
  body.add(haunch);
  // Darker back stripe so the body reads as an animal, not a tube.
  const stripe = box(22, 2.2, 7, MAT.wolfDark);
  stripe.position.set(0, 5.2, 0);
  body.add(stripe);
  g.add(body);
  parts.body = body;
  // Head: skull + snout + nose + ears + ember eyes, all at the FRONT.
  const head = new THREE.Group();
  head.position.set(15, 15, 0);
  head.add(sph(6, MAT.wolfFur));
  const snout = box(7, 3.6, 4.4, MAT.wolfDark);
  snout.position.set(5.5, -1.2, 0);
  head.add(snout);
  const nose = sph(1.5, MAT.socket, 8, 6);
  nose.position.set(9.2, -0.8, 0);
  head.add(nose);
  for (const z of [-3.4, 3.4]) {
    const ear = cone(2.2, 5, MAT.wolfDark, 6);
    ear.position.set(-1, 5.5, z);
    ear.rotation.x = z > 0 ? -0.25 : 0.25;
    head.add(ear);
    const eye = sph(1.15, MAT.wolfEye, 8, 6);
    eye.position.set(4.2, 1.8, z * 0.85);
    head.add(eye);
  }
  g.add(head);
  parts.head = head;
  // Four legs, hip/shoulder pivots, diagonal trot.
  const mkLeg = (x, z) => {
    const hip = limbPivot();
    hip.position.set(x, 10, z);
    const leg = cyl(1.7, 1.3, 11, MAT.wolfDark, 8);
    leg.position.y = -5.5;
    hip.add(leg);
    g.add(hip);
    return hip;
  };
  parts.legFL = mkLeg(8, 4.2);
  parts.legFR = mkLeg(8, -4.2);
  parts.legBL = mkLeg(-8, 4.2);
  parts.legBR = mkLeg(-8, -4.2);
  // Tail: thin, angled up, wags.
  const tail = new THREE.Group();
  tail.position.set(-15, 15, 0);
  const tailM = cyl(1.4, 2.2, 12, MAT.wolfDark, 8);
  tailM.position.set(-4.5, 3, 0);
  tailM.rotation.z = 0.9;
  tail.add(tailM);
  g.add(tail);
  parts.tail = tail;
  g.userData.parts = parts;
  g.userData.walkPhase = 0;
  return g;
}

// ORC — big biped brute, ~70 tall at scale 1 (x1.9 => ~133).
export function makeOrcModel() {
  const g = new THREE.Group();
  const parts = {};
  const mkLeg = (z) => {
    const hip = limbPivot();
    hip.position.set(0, 25, z);
    const leg = cyl(4.6, 4.0, 22, MAT.orcDark, 10);
    leg.position.y = -11;
    hip.add(leg);
    const foot = box(9, 4, 6, MAT.orcDark);
    foot.position.set(1.5, -23, 0);
    hip.add(foot);
    g.add(hip);
    return hip;
  };
  parts.legL = mkLeg(-6.5);
  parts.legR = mkLeg(6.5);
  // Wide green torso + very wide shoulders.
  const torso = new THREE.Group();
  torso.position.y = 25;
  const chest = cyl(15, 12.5, 24, MAT.orcSkin, 12);
  chest.position.y = 12;
  torso.add(chest);
  const shoulders = box(34, 9, 16, MAT.orcSkin);
  shoulders.position.y = 25;
  torso.add(shoulders);
  // Belly plate: a darker band so the mass reads as armour, not a blob.
  const belt = cyl(13.2, 13.2, 4, MAT.orcDark, 12);
  belt.position.y = 4;
  torso.add(belt);
  g.add(torso);
  parts.torso = torso;
  // Arms: thick, hanging; the right one carries a heavy club.
  const mkArm = (z) => {
    const sh = limbPivot();
    sh.position.set(0, 48, z);
    const arm = cyl(3.6, 3.0, 18, MAT.orcSkin, 10);
    arm.position.y = -9;
    sh.add(arm);
    const fist = sph(4.2, MAT.orcDark);
    fist.position.y = -19;
    sh.add(fist);
    g.add(sh);
    return sh;
  };
  parts.armL = mkArm(-17);
  parts.armR = mkArm(17);
  const club = new THREE.Group();
  const shaft = cyl(3.2, 2.6, 26, MAT.woodDark, 8);
  shaft.position.y = 10;
  club.add(shaft);
  const knob = sph(5.5, MAT.woodDark);
  knob.position.y = 24;
  club.add(knob);
  club.position.set(2, -19, 0);
  club.rotation.z = -0.4;
  parts.armR.add(club);
  parts.club = club;
  // Head: heavy jaw + brow + tusks + red eyes. Clearly a brute, not a bug.
  const head = new THREE.Group();
  head.position.set(2, 58, 0);
  head.add(sph(8.5, MAT.orcSkin));
  const jaw = box(9, 5, 9, MAT.orcDark);
  jaw.position.set(3.5, -5.5, 0);
  head.add(jaw);
  const brow = box(10, 3, 11, MAT.orcDark);
  brow.position.set(2, 3.5, 0);
  head.add(brow);
  for (const z of [-3.2, 3.2]) {
    const tusk = cone(1.3, 4.5, MAT.bone, 6);
    tusk.position.set(6.5, -2.5, z);
    head.add(tusk);
    const eye = sph(1.3, MAT.orcEye, 8, 6);
    eye.position.set(6.8, 1.5, z * 0.8);
    head.add(eye);
  }
  g.add(head);
  parts.head = head;
  g.userData.parts = parts;
  g.userData.walkPhase = 0;
  return g;
}

// SKELETON — thin white biped, ~50 tall at scale 1 (x1.9 => ~95).
export function makeSkeletonModel() {
  const g = new THREE.Group();
  const parts = {};
  const mkLeg = (z) => {
    const hip = limbPivot();
    hip.position.set(0, 25, z);
    const leg = cyl(1.7, 1.4, 23, MAT.bone, 8);
    leg.position.y = -11.5;
    hip.add(leg);
    const foot = box(5, 2.5, 3.5, MAT.bone);
    foot.position.set(1, -23.5, 0);
    hip.add(foot);
    g.add(hip);
    return hip;
  };
  parts.legL = mkLeg(-4.5);
  parts.legR = mkLeg(4.5);
  // Spine + ribs + pelvis: the ribcage is the readable signature.
  const torso = new THREE.Group();
  torso.position.y = 25;
  const spine = cyl(1.8, 1.8, 20, MAT.bone, 8);
  spine.position.y = 10;
  torso.add(spine);
  for (let i = 0; i < 3; i++) {
    const rib = box(11 - i, 1.6, 8, MAT.bone);
    rib.position.y = 8 + i * 5;
    torso.add(rib);
  }
  const pelvis = box(9, 4, 6, MAT.boneDark);
  pelvis.position.y = 1;
  torso.add(pelvis);
  g.add(torso);
  parts.torso = torso;
  const mkArm = (z) => {
    const sh = limbPivot();
    sh.position.set(0, 44, z);
    const arm = cyl(1.5, 1.2, 17, MAT.bone, 8);
    arm.position.y = -8.5;
    sh.add(arm);
    const hand = sph(2.2, MAT.bone);
    hand.position.y = -18;
    sh.add(hand);
    g.add(sh);
    return sh;
  };
  parts.armL = mkArm(-12);
  parts.armR = mkArm(12);
  // Rusty blade in the right hand.
  const blade = box(2, 20, 4.5, MAT.steel);
  blade.position.set(2, -18, 0);
  blade.rotation.z = -0.3;
  parts.armR.add(blade);
  // Skull: white sphere, dark eye sockets, small jaw.
  const head = new THREE.Group();
  head.position.set(1.5, 50, 0);
  head.add(sph(6.2, MAT.bone));
  for (const z of [-2.3, 2.3]) {
    const sock = sph(1.7, MAT.socket, 8, 6);
    sock.position.set(5.2, 1.2, z);
    head.add(sock);
  }
  const jaw = box(5, 2.5, 5, MAT.boneDark);
  jaw.position.set(3.5, -5, 0);
  head.add(jaw);
  g.add(head);
  parts.head = head;
  g.userData.parts = parts;
  g.userData.walkPhase = 0;
  return g;
}

// SPIDER — the ONLY insect-like monster, and specifically a spider:
// two-part body + 8 long jointed legs + ember hourglass + violet eyes.
export function makeSpiderModel() {
  const g = new THREE.Group();
  const parts = {};
  // Abdomen (big rear sphere) + cephalothorax (front sphere).
  const abdomen = sph(9, MAT.spiderBody);
  abdomen.scale.set(1.25, 0.9, 1.0);
  abdomen.position.set(-8, 10, 0);
  g.add(abdomen);
  const ceph = sph(6.5, MAT.spiderDark);
  ceph.position.set(6, 9, 0);
  g.add(ceph);
  parts.abdomen = abdomen;
  // Hourglass: two LARGE ember cones tip-to-tip on the abdomen's top
  // (dorsal, so the 45-degree camera sees it). LAID FLAT along the
  // body (fix 6 round 2): the old vertical cones read as ONE yellow
  // hexagon from above — a cap, not a marking. Lying tip-to-tip
  // horizontally they read as a bowtie / hourglass (two triangles
  // meeting at a point) from the game's top-down camera — the tell
  // that names the spider at thumbnail size. (Fix 5: cones enlarged
  // ~30%; fix 6: enlarged again 4.4/6 -> 5.6/7.5, emissive 4.0.)
  const hgRight = cone(5.6, 7.5, MAT.hourglass, 6);
  hgRight.rotation.z = Math.PI / 2; // apex points -X, toward the centre
  hgRight.position.set(-4.25, 19, 0);
  g.add(hgRight);
  const hgLeft = cone(5.6, 7.5, MAT.hourglass, 6);
  hgLeft.rotation.z = -Math.PI / 2; // apex points +X, toward the centre
  hgLeft.position.set(-11.75, 19, 0);
  g.add(hgLeft);
  // Four violet eyes on the front (larger, so they read at game scale).
  for (const [y, z] of [[11, -2.5], [11, 2.5], [8, -3.5], [8, 3.5]]) {
    const eye = sph(1.5, MAT.spiderEye, 8, 6);
    eye.position.set(12, y, z);
    g.add(eye);
  }
  // Eight legs: upper segment angled up-out, lower segment down to the
  // ground. Four per side, splayed along the body. Round 2: the old
  // hip tilt (0.5 rad from vertical) made the uppers read as vertical
  // PILLARS from the 45-degree camera — the spider looked like a blob
  // with posts. Tilt 1.0 rad splays the uppers wide so 8 legs radiate
  // visibly from the body, and the knee bends further (-1.9) so the
  // lowers reach down-out to the ground instead of dangling.
  const legs = [];
  const legX = [-11, -4, 3, 9];
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 4; i++) {
      const hip = limbPivot();
      hip.position.set(legX[i], 10, side * 5);
      const upper = cyl(1.9, 1.5, 11, MAT.spiderDark, 6);
      upper.position.y = 5.5;
      hip.add(upper);
      const knee = limbPivot();
      knee.position.y = 11;
      const lower = cyl(1.4, 1.0, 12, MAT.spiderDark, 6);
      lower.position.y = -6;
      knee.add(lower);
      hip.add(knee);
      // Splay: front legs reach forward, rear legs reach back.
      hip.rotation.y = side * (0.5 + i * 0.35) * (i < 2 ? 1 : -1) * 0.9;
      hip.rotation.z = side * 1.0;
      knee.rotation.z = side * -1.9;
      g.add(hip);
      legs.push({ hip, knee, phase: i * 0.9 + (side > 0 ? 0.45 : 0) });
    }
  }
  parts.legs = legs;
  g.userData.parts = parts;
  g.userData.walkPhase = 0;
  return g;
}

// DEER — harmless quadruped, long neck + antlers + 4 thin legs.
export function makeDeerModel() {
  const g = new THREE.Group();
  const parts = {};
  const body = sph(9.5, MAT.deerFur);
  body.scale.set(1.7, 0.9, 0.85);
  body.position.y = 15;
  g.add(body);
  parts.body = body;
  // Neck + head + snout + antlers.
  const neck = new THREE.Group();
  neck.position.set(13, 18, 0);
  const neckM = cyl(3.2, 4.2, 14, MAT.deerFur, 8);
  neckM.position.y = 6;
  neckM.rotation.z = -0.5;
  neck.add(neckM);
  const head = new THREE.Group();
  head.position.set(6, 13, 0);
  head.add(sph(4.2, MAT.deerFur));
  const snout = box(5, 2.8, 3.4, MAT.deerDark);
  snout.position.set(4.5, -1, 0);
  head.add(snout);
  for (const z of [-2.2, 2.2]) {
    const ant = new THREE.Group();
    ant.position.set(-1, 3.5, z);
    const main = cyl(0.8, 1.0, 9, MAT.woodDark, 6);
    main.position.y = 4.5;
    ant.add(main);
    const tine = cyl(0.6, 0.7, 4.5, MAT.woodDark, 6);
    tine.position.set(1.5, 6.5, 0);
    tine.rotation.z = -0.7;
    ant.add(tine);
    head.add(ant);
  }
  neck.add(head);
  g.add(neck);
  parts.neck = neck;
  parts.head = head;
  const mkLeg = (x, z) => {
    const hip = limbPivot();
    hip.position.set(x, 12, z);
    const leg = cyl(1.5, 1.1, 12, MAT.deerDark, 8);
    leg.position.y = -6;
    hip.add(leg);
    g.add(hip);
    return hip;
  };
  parts.legFL = mkLeg(9, 3.6);
  parts.legFR = mkLeg(9, -3.6);
  parts.legBL = mkLeg(-9, 3.6);
  parts.legBR = mkLeg(-9, -3.6);
  const tail = cone(1.8, 5, MAT.deerDark, 6);
  tail.position.set(-17, 17, 0);
  tail.rotation.z = 1.1;
  g.add(tail);
  g.userData.parts = parts;
  g.userData.walkPhase = 0;
  return g;
}

// One animator for every monster kind. `state` is the AI state
// (stalk/telegraph/lunge/recover/graze/flee); `stateTime` how long it
// has been in it; `telegraphSec` the kind's telegraph length; `hurt`
// the hurt flash 0..1. Squash & stretch keeps area roughly constant
// (scale 1.3 / 0.7 extremes) and always springs back to rest.
export function animateMonster(g, kind, dt, time, moving, speedFrac, state, stateTime, telegraphSec, hurt) {
  const p = g.userData.parts;
  const w = g.userData;
  if (moving) w.walkPhase += dt * (7 + 6 * speedFrac);
  const s = Math.sin(w.walkPhase);
  const s2 = Math.sin(w.walkPhase + Math.PI);
  g.scale.z = 1; // the hurt squash below multiplies scale — reset it every
  // frame first, or it would compound across frames.
  if (kind === 'wolf') {
    p.legFL.rotation.z = s * 0.5; p.legBR.rotation.z = s * 0.5;
    p.legFR.rotation.z = s2 * 0.5; p.legBL.rotation.z = s2 * 0.5;
    p.tail.rotation.y = Math.sin(time * 3.1) * 0.5;
    p.head.rotation.y = Math.sin(time * 1.7) * 0.12;
    // Telegraph: crouch low + glow the eyes; lunge: stretch long.
    if (state === 'telegraph') {
      const k = Math.min(1, stateTime / Math.max(0.05, telegraphSec));
      g.scale.y = 1 - 0.14 * k;
      g.scale.x = 1 + 0.06 * k;
      MAT.wolfEye.emissiveIntensity = 3.5 + 3.5 * k;
    } else if (state === 'lunge') {
      g.scale.x = 1.18; g.scale.y = 0.92;
      MAT.wolfEye.emissiveIntensity = 3.5;
    } else {
      g.scale.x = 1; g.scale.y = 1;
      MAT.wolfEye.emissiveIntensity = 3.5;
    }
  } else if (kind === 'orc') {
    p.legL.rotation.z = s * 0.4; p.legR.rotation.z = s2 * 0.4;
    p.armL.rotation.z = s2 * 0.25; p.armR.rotation.z = s * 0.25;
    // Heavy stomp bob + side sway; the club drags low.
    g.position.y = g.userData.baseY + Math.abs(Math.cos(w.walkPhase)) * 2.2;
    p.torso.rotation.x = Math.sin(w.walkPhase) * 0.05;
    if (state === 'telegraph') {
      const k = Math.min(1, stateTime / Math.max(0.05, telegraphSec));
      p.armR.rotation.z = -0.4 - 1.1 * k; // club winds up overhead
      p.torso.rotation.x = -0.12 * k;
    } else if (state === 'lunge') {
      p.armR.rotation.z = 0.9; // smash down
    }
  } else if (kind === 'skeleton') {
    p.legL.rotation.z = s * 0.5; p.legR.rotation.z = s2 * 0.5;
    p.armL.rotation.z = s2 * 0.4; p.armR.rotation.z = s * 0.4;
    // Stiff rattling gait: a fast side-to-side shiver on top of the walk.
    g.rotation.z = Math.sin(time * 9) * 0.045;
    p.head.rotation.y = Math.sin(time * 2.3) * 0.2;
  } else if (kind === 'spider') {
    // Legs ripple in a wave while it walks; body bobs low.
    for (const leg of p.legs) {
      const ph = Math.sin(w.walkPhase * 1.4 + leg.phase * 2.4);
      leg.knee.rotation.z = (leg.hip.rotation.z > 0 ? -0.9 : 0.9) + ph * 0.28;
    }
    g.position.y = g.userData.baseY + Math.sin(w.walkPhase * 1.4) * 1.2;
    if (state === 'telegraph') {
      const k = Math.min(1, stateTime / Math.max(0.05, telegraphSec));
      g.scale.y = 1 - 0.18 * k; // rears back, then springs
      g.scale.x = 1 + 0.08 * k;
      MAT.hourglass.emissiveIntensity = 4.0 + 4 * k;
    } else if (state === 'lunge') {
      g.scale.x = 1.15; g.scale.y = 0.95;
      MAT.hourglass.emissiveIntensity = 4.0;
    } else {
      g.scale.x = 1; g.scale.y = 1;
      MAT.hourglass.emissiveIntensity = 4.0;
    }
  } else if (kind === 'deer') {
    p.legFL.rotation.z = s * 0.45; p.legBR.rotation.z = s * 0.45;
    p.legFR.rotation.z = s2 * 0.45; p.legBL.rotation.z = s2 * 0.45;
    // Graze: neck dips to the grass; flee: head up, legs fast.
    if (state === 'graze') {
      p.neck.rotation.z = 0.55 + Math.sin(time * 0.8) * 0.08;
    } else {
      p.neck.rotation.z = 0.05;
    }
  }
  // Hurt: squash (area kept) + a red emissive lift on the kind's fur.
  if (hurt > 0) {
    const q = hurt / 0.4;
    g.scale.y *= 1 - 0.22 * q;
    g.scale.x *= 1 + 0.12 * q;
    g.scale.z *= 1 + 0.12 * q;
  }
}

// ---------------------------------------------------------------------------
// STRUCTURES — campfire, signal pyre, meat pickup. Fires carry their own
// point light (NO shadow — one point-light shadow renders the scene six
// times) and a billboarded fuel bar; render.js flickers the flame and
// aims the bar at the camera every frame.
// ---------------------------------------------------------------------------

// Campfire: stone ring + log teepee + flame + light + fuel bar.
// Fix 7 (SCALE): the old fire stood ~22 units tall — an ankle candle
// next to the 114-unit hero. Everything is 2x now (~44-unit flame, a
// real campfire) EXCEPT the warm ring, which stays 190: the ring shows
// the gameplay warm radius, and that radius did not change.
export function makeCampfireModel() {
  const g = new THREE.Group();
  const parts = {};
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const stone = sph(6.4, MAT.stone, 8, 6);
    stone.position.set(Math.cos(a) * 22, 4, Math.sin(a) * 22);
    stone.scale.y = 0.7;
    g.add(stone);
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const log = cyl(3.2, 3.2, 28, MAT.woodDark, 6);
    log.position.set(Math.cos(a) * 7, 10, Math.sin(a) * 7);
    log.rotation.z = Math.cos(a) * 0.55;
    log.rotation.x = -Math.sin(a) * 0.55;
    g.add(log);
  }
  const flame = new THREE.Group();
  flame.position.y = 8;
  const fOut = cone(11, 26, MAT.flame, 8);
  fOut.position.y = 12;
  flame.add(fOut);
  const fIn = cone(6, 16, MAT.flameInner, 8);
  fIn.position.y = 10;
  flame.add(fIn);
  g.add(flame);
  parts.flame = flame;
  parts.flameOut = fOut;
  parts.flameIn = fIn;
  // Warm pool of light; intensity 0 while unlit.
  const light = new THREE.PointLight(0xff8a2a, 0, 330, 1.2);
  light.position.y = 28;
  g.add(light);
  parts.light = light;
  // Fuel bar: dark backing + orange fill, billboarded by render.js.
  const bar = new THREE.Group();
  bar.position.y = 60;
  const back = box(60, 10, 2, MAT.socket);
  bar.add(back);
  const fill = box(56, 6.8, 2.8, MAT.flame);
  fill.position.z = 0.4;
  bar.add(fill);
  g.add(bar);
  parts.fuelBar = bar;
  parts.fuelFill = fill;
  // Warm ring (fix 6 — survival must be SEEN): a soft additive disc
  // on the ground showing the fire's warm radius (190 = the radius
  // inside which warmth rises). Inside the ring you are safe; outside
  // it the cold bites. Visible only while the fire is lit; render.js
  // pulses its opacity. Additive + no depth write, so it never
  // z-fights the grass — it glows ON it.
  const warmRing = new THREE.Mesh(
    new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xff9a30, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  warmRing.scale.set(190, 1, 190);
  warmRing.position.y = 2;
  warmRing.visible = false;
  g.add(warmRing);
  parts.warmRing = warmRing;
  g.userData.parts = parts;
  return g;
}

// Signal pyre: bigger stone ring + crossed log stack + big flame.
// Fix 7 (SCALE): same 2x as the campfire — the win structure stood
// ~28 units tall, a bonfire the size of a stool. Now ~56, imposing
// beside the vent. The warm ring stays 260 (gameplay radius, unchanged).
export function makePyreModel() {
  const g = new THREE.Group();
  const parts = {};
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const stone = sph(8.4, MAT.stone, 8, 6);
    stone.position.set(Math.cos(a) * 34, 5, Math.sin(a) * 34);
    stone.scale.y = 0.7;
    g.add(stone);
  }
  // Crossed log stack, two layers.
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < 3; i++) {
      const log = cyl(4.4, 4.4, 52, MAT.wood, 8);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = layer * Math.PI / 2 + (i - 1) * 0.22;
      log.position.y = 10 + layer * 9;
      g.add(log);
    }
  }
  const flame = new THREE.Group();
  flame.position.y = 16;
  const fOut = cone(16, 40, MAT.flame, 8);
  fOut.position.y = 20;
  flame.add(fOut);
  const fIn = cone(9, 24, MAT.flameInner, 8);
  fIn.position.y = 16;
  flame.add(fIn);
  g.add(flame);
  parts.flame = flame;
  parts.flameOut = fOut;
  parts.flameIn = fIn;
  const light = new THREE.PointLight(0xff8a2a, 0, 430, 1.2);
  light.position.y = 44;
  g.add(light);
  parts.light = light;
  // Warm ring (fix 6): the pyre is a safe zone too — a 260-radius
  // warm disc (the radius inside which the pyre warms you), visible
  // only while it burns. Same additive glow as the campfire's ring.
  const warmRing = new THREE.Mesh(
    new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xff9a30, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  warmRing.scale.set(260, 1, 260);
  warmRing.position.y = 2;
  warmRing.visible = false;
  g.add(warmRing);
  parts.warmRing = warmRing;
  g.userData.parts = parts;
  return g;
}

// Dropped meat: two pink chunks + a small bone, easy to spot on grass.
export function makeMeatModel() {
  const g = new THREE.Group();
  const c1 = sph(4.5, MAT.meat, 10, 8);
  c1.scale.set(1.2, 0.75, 1.0);
  c1.position.set(-2, 3, 0);
  g.add(c1);
  const c2 = sph(3.8, MAT.meat, 10, 8);
  c2.scale.set(1.1, 0.7, 1.0);
  c2.position.set(3.5, 2.5, 2);
  g.add(c2);
  const bone = cyl(1, 1, 7, MAT.bone, 6);
  bone.rotation.z = Math.PI / 2;
  bone.rotation.y = 0.6;
  bone.position.set(1, 2, -3);
  g.add(bone);
  g.userData.parts = {};
  return g;
}
