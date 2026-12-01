// ASHLIGHT 3D renderer — Three.js r187 (module build, vendored).
// One job: turn the game state into a lit 3D frame. The game logic
// (game.js) never touches Three.js; this file never touches game rules.
//
// Pipeline (threejs-scene-setup r187): WebGLRenderer, pixel ratio capped
// at 1.5, PerspectiveCamera ~50°, setAnimationLoop + THREE.Timer for the
// loop (no THREE.Clock — deprecated since r183), dt clamped, resize
// handler, renderer + scene exposed on window for smoke checks.
//
// Lighting (threejs-materials-lighting r187): MeshStandardMaterial
// everywhere, HemisphereLight fill + ONE directional key light at
// intensity 2-3 (physical lighting since r155), real shadow maps in
// three places (renderer + light + meshes), ACES filmic tone mapping,
// fire/torch as emissive + point light WITHOUT shadow (a point-light
// shadow renders the scene six times).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { clamp, damp, lerp } from './random.js';
import { groundHeightAt, buildTerrain } from './terrain.js';
import {
  MAT, makeHero, animateHero,
  makeWolfModel, makeOrcModel, makeSkeletonModel, makeSpiderModel, makeDeerModel,
  animateMonster, makeCampfireModel, makePyreModel, makeMeatModel,
} from './models.js';

const VIEW_W = 1280;
const VIEW_H = 720;
const CAM_H = 400; // camera height above the view centre (fix 6: was
// 560 — the high camera made the island a diorama and the hero ~22px
// at thumbnail; 400 brings the hero to ~36px and puts the camera
// INSIDE the world, with foreground + background layers and depth)
const CAM_D = 400; // camera horizontal offset behind the view centre
const CAM_FOV = 50;
const DEER_SCALE = 2.0; // fix 7: was 1.4 — the deer stood ~56 units tall, a small dog next to the 114-unit hero; ~80 now, a real deer's head height
const MAX_PARTICLES = 256;

// Reused temps — the render loop allocates nothing per frame.
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
const _c3 = new THREE.Color();

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    // Prove the pipeline with a lit scene; a black canvas means the
    // camera is inside/behind an object or a lit material has no light.
    this.webgl = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.webgl.setSize(VIEW_W, VIEW_H, false);
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.0;
    this.webgl.shadowMap.enabled = true;
    this.webgl.shadowMap.type = THREE.PCFShadowMap;
    this.timer = new THREE.Timer();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9ab8d8);
    this.scene.fog = new THREE.Fog(0x9ab8d8, 1800, 4200);
    this.camera = new THREE.PerspectiveCamera(CAM_FOV, VIEW_W / VIEW_H, 1, 6000);

    // --- light rig: hemisphere fill + ONE directional key light ---
    this.hemi = new THREE.HemisphereLight(0xbfd9ff, 0x4a7a3a, 0.9);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffe0b3, 2.6);
    this.sun.castShadow = true;
    // Fix 7 (PERF): the 6x trees made the shadow pass the bottleneck —
    // a 2048 map + ±700 frustum rendered ~650ms/frame in SwiftShader
    // (fix-6 baseline in the same environment: ~127ms). 1024 + ±600
    // restores ~50-90ms with no visible loss: the frustum still covers
    // the ~±470-wide frame at the view centre, and the softer 1024 map
    // suits the low-poly look. Do NOT raise this back without measuring
    // renderAvgMs in SwiftShader first.
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -600;
    this.sun.shadow.camera.right = 600;
    this.sun.shadow.camera.top = 600;
    this.sun.shadow.camera.bottom = -600;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 3200;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 1.5;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    // --- rim light (fix 5): a cool directional from the north (behind
    // the subjects from the camera's south-side view), NO shadow — it
    // rims the hero's orange cloak + every monster's edge at night so
    // nothing dissolves into a black silhouette. Intensity follows the
    // day/night blend in updateLighting; it follows the view centre.
    this.rim = new THREE.DirectionalLight(0xbdd0ff, 0);
    this.scene.add(this.rim);
    this.scene.add(this.rim.target);

    // --- lightning bolt light (fix 6, user correction 16:25 WIB):
    // the storm shot's light was LACKING — fix 5's flash was a flat
    // even wash (hemi + sky + white overlay all lifted together, so
    // the scene went pale grey with no contrast). A real lightning
    // strike is a POOL of cold light on the subjects against a dark
    // storm: this SpotLight hangs high north-west of the view centre
    // and fires ONLY with the flash (intensity = flash * 4), so the
    // hero + monsters + ground near them go bright while the sky and
    // the far ground stay dark. decay 0 = the cone shape (not distance)
    // decides the pool. Round 2 (audit of the fix-6 storm still): angle
    // 0.6 lit the WHOLE frame — a ~630-unit pool is the entire view,
    // so the still was a flat bright wash again, not a strike. Angle
    // 0.35 narrows the pool to ~290 units around the view centre: the
    // hero + staged monsters sit inside it, the frame edges fall back
    // to dark storm. The rim surge keeps subjects outside the pool
    // edge-lit, so nothing dissolves into black.
    this.bolt = new THREE.SpotLight(0xdfe8ff, 0, 0, 0.35, 0.5, 0);
    this.scene.add(this.bolt);
    this.scene.add(this.bolt.target);

    // --- camera follow state (camera-systems): exp smoothing with a
    // real dt (rate ~8), deadzone, eased look-ahead from game.js's
    // velocity lead, view clamped by game.js, hard-cut on big jumps ---
    // Debug camera zoom (?zoom=1): a closer view for the contact sheet /
    // character test. Never used by the entry screenshots.
    const _params = new URLSearchParams(window.location.search);
    this.camScale = _params.get('zoom') === '1' ? 0.55 : 1;
    this.camH = CAM_H * this.camScale;
    this.camD = CAM_D * this.camScale;
    this.camTarget = new THREE.Vector3(1200, 0, 900);
    this.camTargetInit = false;
    this.trauma = 0; // game-feel: shake = trauma^2, decays 1.2/s real time

    // --- terrain (built lazily from the first snapshot's world) ---
    this.terrain = null;

    // --- hero (one model, reused for the whole session) ---
    this.heroGroup = makeHero();
    this.heroGroup.scale.setScalar(CONFIG.playerDrawScale);
    this.scene.add(this.heroGroup);

    // --- Iron Skin ring (fix 5, round 2): the first attempt was a big
    // translucent SPHERE around the hero — it read as a hamster ball
    // and dominated the night shot. Now it is a flat glowing RING on
    // the ground under the hero (a magic circle) + a steel-blue tint
    // on the cloak (see animateHero's iron param). Visible only while
    // Iron Skin is active. The ring lives inside heroGroup (draw scale
    // 2.0), so its local radii 34/44 land at 68/88 world units.
    this.ironShield = new THREE.Mesh(
      new THREE.RingGeometry(34, 44, 32),
      new THREE.MeshBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.ironShield.rotation.x = -Math.PI / 2;
    this.ironShield.position.y = 3;
    this.ironShield.visible = false;
    this.heroGroup.add(this.ironShield);

    // --- projectile pool (fix 5): 10 arrows + 4 fireballs, prebuilt,
    // zero alloc per shot — the game only moves them, never creates one
    this.arrowPool = [];
    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 20, 6), MAT.woodDark);
      shaft.rotation.z = Math.PI / 2;
      shaft.castShadow = true;
      g.add(shaft);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4, 6), MAT.steelHero);
      tip.rotation.z = -Math.PI / 2;
      tip.position.x = 12;
      tip.castShadow = true;
      g.add(tip);
      g.visible = false;
      this.scene.add(g);
      this.arrowPool.push(g);
    }
    this.firePool = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      // Big enough to read at game scale (fix 5, round 2): the first
      // fireball (r=5) was a ~6px dot in the storm still. (Fix 6:
      // core 9 -> 11, inner 5 -> 6.5 — at thumbnail the held fireball
      // was a 3px dot.)
      const core = new THREE.Mesh(new THREE.SphereGeometry(11, 10, 8), MAT.flame);
      g.add(core);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(6.5, 8, 6), MAT.flameInner);
      g.add(inner);
      g.visible = false;
      this.scene.add(g);
      this.firePool.push(g);
    }

    // --- pooled dynamic objects (keyed by the game object) ---
    this.monsterGroups = new Map();
    this.deerGroups = new Map();
    this.structureGroups = new Map();
    this.pickupGroups = new Map();
    this.plotGroups = new Map(); // farm plots (fix 6): tilled earth + sprouts by stage

    // --- fishing bobber (fix 6): a red/white float + ripple ring,
    // shown only while a line is cast (state.fishing). One mesh, reused.
    this.bobber = new THREE.Group();
    const bobTop = new THREE.Mesh(new THREE.SphereGeometry(4.5, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe5484d, roughness: 0.5 }));
    const bobBottom = new THREE.Mesh(new THREE.SphereGeometry(4.5, 10, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
    this.bobber.add(bobTop, bobBottom);
    const bobRipple = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    bobRipple.position.y = -2;
    this.bobber.add(bobRipple);
    this.bobberRipple = bobRipple;
    this.bobber.visible = false;
    this.scene.add(this.bobber);

    // --- dash ghost trail: 8 fading spheres, motion-blur equivalent ---
    this.ghosts = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(14, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0, depthWrite: false }),
      );
      m.visible = false;
      this.scene.add(m);
      this.ghosts.push(m);
    }

    // --- particles: one Points cloud, preallocated, zero alloc/frame ---
    this.pGeo = new THREE.BufferGeometry();
    this.pPos = new Float32Array(MAX_PARTICLES * 3);
    this.pCol = new Float32Array(MAX_PARTICLES * 3);
    this.pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    this.pGeo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
    this.pGeo.setDrawRange(0, 0);
    this.pMat = new THREE.PointsMaterial({ size: 4.5, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, sizeAttenuation: true });
    this.pPoints = new THREE.Points(this.pGeo, this.pMat);
    this.pPoints.frustumCulled = false;
    this.scene.add(this.pPoints);
    this.pColorCache = new Map();

    // --- rain: one LineSegments cloud around the camera ---
    this.rainCount = 110;
    this.rainPos = new Float32Array(this.rainCount * 6);
    this.rainDrops = [];
    for (let i = 0; i < this.rainCount; i++) {
      this.rainDrops.push({ x: (Math.random() - 0.5) * 1400, y: Math.random() * 320, z: (Math.random() - 0.5) * 1000 });
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainLines = new THREE.LineSegments(this.rainGeo, new THREE.LineBasicMaterial({ color: 0xaac8e0, transparent: true, opacity: 0.35 }));
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // --- DOM layers: labels, lightning flash, hurt vignette ---
    this.labelsLayer = document.getElementById('labels-layer');
    this.flashEl = document.getElementById('lightning-flash');
    this.hurtEl = document.getElementById('hurt-vignette');
    this.coldEl = document.getElementById('cold-vignette');
    this.labelPool = [];
    this.labelUsed = 0;
    this.hpPool = [];
    this.hpUsed = 0;

    this.silhouette = false;
    this.frameCount = 0;

    // Smoke-check hooks (read by the Playwright self-check).
    window.__renderer = this;
    window.__three = { renderer: this.webgl, scene: this.scene, camera: this.camera };
    window.addEventListener('resize', () => this.onResize());
  }

  onResize() {
    // Fixed 1280x720 entry: keep the aspect honest if the page is ever
    // embedded at another size.
    this.camera.aspect = VIEW_W / VIEW_H;
    this.camera.updateProjectionMatrix();
    this.webgl.setSize(VIEW_W, VIEW_H, false);
  }

  // Game-feel: trauma-based shake. addShake keeps the old call sites
  // working (they pass a 0..10 magnitude); trauma is 0..1.
  addTrauma(amount) {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }
  addShake(magnitude) {
    this.addTrauma(magnitude / 10);
  }

  setSilhouette(on) {
    this.silhouette = on;
    this.scene.overrideMaterial = on ? MAT.black : null;
    document.getElementById('game-wrap').classList.toggle('silhouette', on);
  }

  // Lighting probe (threejs-materials-lighting verification): lights,
  // shadow state, casters, and any non-sRGB colour map (none — the game
  // uses no textures at all).
  lightProbe() {
    const lights = [];
    let casters = 0;
    this.scene.traverse((o) => {
      if (o.isLight) lights.push({ type: o.type, intensity: +o.intensity.toFixed(2), castShadow: !!o.castShadow });
      if (o.isMesh && o.castShadow) casters++;
    });
    return {
      shadowMap: this.webgl.shadowMap.enabled,
      shadowType: this.webgl.shadowMap.type === THREE.PCFShadowMap ? 'PCFShadowMap' : String(this.webgl.shadowMap.type),
      lights,
      casters,
      colorMapsNotSRGB: [],
      toneMapping: this.webgl.toneMapping === THREE.ACESFilmicToneMapping ? 'ACESFilmic' : String(this.webgl.toneMapping),
      exposure: this.webgl.toneMappingExposure,
    };
  }

  // --- main frame ---
  render(state, time, dt = 0.016) {
    this.frameCount++;
    if (!this.terrain && state.world) {
      this.terrain = buildTerrain(state.world);
      this.scene.add(this.terrain.group);
    }
    if (this.terrain) {
      this.terrain.syncNodes(state.world);
      this.terrain.syncSway(time); // wind + water motion (fix 6)
    }

    this.updateLighting(state, time);
    this.updateCamera(state, dt, time);
    if (this.terrain) {
      // Fix 7b (occlusion): trees whose canopy covers the hero or a
      // nearby monster shrink away — see terrain.fadeTrees. Runs
      // after updateCamera (it needs the current camera) and before
      // the frame renders. Focus points: the hero + wolves within
      // 600 units (the combat zone); topY values are the probe-7
      // world heights (hero head 129, wolf 57, orc 133, skel 106,
      // spider 49).
      const p = state.player;
      const gy = groundHeightAt(state.world, p.x, p.y);
      const focuses = [{ x: p.x, y: p.y, gy, topY: 129 }];
      const MON_TOP = { wolf: 57, orc: 133, skeleton: 106, spider: 49 };
      for (const w of state.wolves || []) {
        if (Math.hypot(w.x - p.x, w.y - p.y) > 600) continue;
        focuses.push({ x: w.x, y: w.y, gy: groundHeightAt(state.world, w.x, w.y), topY: MON_TOP[w.kind] || 60 });
      }
      this.terrain.fadeTrees((x, y, z) => this.project(x, y, z), this.camera.position.x, this.camera.position.z, focuses);
    }
    this.syncHero(state, time, dt);
    this.syncGhosts(state);
    this.syncProjectiles(state, time);
    this.syncMonsters(state, time, dt);
    this.syncDeer(state, time, dt);
    this.syncStructures(state, time, dt);
    this.syncPlots(state, time);
    this.syncFishing(state, time);
    this.syncPickups(state, time);
    this.syncParticles(state);
    this.syncRain(state, dt);
    this.syncMotes(state, time);
    this.syncLabels(state, time);
    this.syncOverlays(state, time);
    this.applySilhouetteVisibility();

    this.webgl.render(this.scene, this.camera);
  }

  applySilhouetteVisibility() {
    // Silhouette test: only the characters render (black, via
    // overrideMaterial) on a white field. The sea + grass discs are
    // so large they fill the whole frame — if left visible they
    // render black and swallow the silhouettes entirely (that was
    // the all-black first attempt). Hide everything except hero /
    // monsters / deer; the per-frame syncs restore the rest when the
    // mode is off (the terrain group is restored here, since it is
    // not re-synced per frame).
    if (this.terrain) this.terrain.group.visible = !this.silhouette;
    if (this.silhouette) {
      for (const { outer } of this.structureGroups.values()) outer.visible = false;
      for (const { outer } of this.pickupGroups.values()) outer.visible = false;
      for (const { outer } of this.plotGroups.values()) outer.visible = false;
      this.bobber.visible = false;
      this.pPoints.visible = false;
      this.rainLines.visible = false;
      for (const g of this.ghosts) g.visible = false;
      this.ironShield.visible = false;
      for (const g of this.arrowPool) g.visible = false;
      for (const g of this.firePool) g.visible = false;
    }
  }

  updateLighting(state, time) {
    const d = state.daylight; // 1 = noon, 0 = deep night
    const flash = state.lightningFlash || 0;
    // Sun by day, moon by night — the SAME single directional key light,
    // repositioned + recoloured, with its shadow camera following the
    // view centre (never a huge frustum).
    _c1.setHex(0xffe0b3).lerp(_c2.setHex(0x8aa0ff), 1 - d);
    this.sun.color.copy(_c1);
    // Storm darkening (fix 6 round 2): while rain falls AND a lightning
    // flash is live, the storm cloud hides the moon — the ambient base
    // drops so the bolt pool + rim ARE the light, not a wash on top of
    // an already-bright night. Scales with the flash envelope, so real
    // gameplay flashes read as a strike, not a strobe; the held 0.8
    // flash in the storm still keeps the base dark for the whole shot.
    // Craft (rain, no flash) and night (no rain) are untouched.
    const stormDark = state.raining ? flash : 0;
    // Night floor lifted again (fix 5): the moon must stay a real key
    // light (1.15, not 1.0) or the monsters dissolve into black
    // silhouettes and the night/storm shots fail the character test.
    this.sun.intensity = lerp(1.15, 2.6, d) * (1 - 0.7 * stormDark);
    this.sun.position.set(
      this.camTarget.x + lerp(-300, 400, d),
      lerp(600, 700, d),
      this.camTarget.z + lerp(-200, 300, d),
    );
    this.sun.target.position.set(this.camTarget.x, 0, this.camTarget.z);
    this.sun.target.updateMatrixWorld();
    // Rim light: cool edge light from the north, strong at night (1.35,
    // fix 6: was 1.15 — night monster bodies needed a touch more edge),
    // a whisper by day (0.15). It follows the view centre so the hero
    // and the monsters near him are always rimmed, whichever way the
    // camera looks. During a lightning flash it surges (+flash*0.7):
    // every subject's edge goes bright white-blue while the storm stays
    // dark — that edge surge is what makes the flash read as lightning
    // striking the scene, not as the sky merely getting brighter.
    // (Round 2: surge was +flash*1.4 — a 2.47 directional rim floods
    // the GROUND too, so the storm still washed bright. 0.7 keeps the
    // edges lit and lets the ground fall dark.)
    this.rim.intensity = lerp(1.35, 0.15, d) + flash * 0.7;
    this.rim.position.set(this.camTarget.x - 180, 240, this.camTarget.z - 320);
    this.rim.target.position.set(this.camTarget.x, 0, this.camTarget.z);
    this.rim.target.updateMatrixWorld();
    // Lightning bolt: a cold pool of light around the view centre,
    // ONLY while the flash is live. Positioned high north-west so it
    // rakes across the subjects (front-lit faces, long shadows on the
    // ground read as depth). At flash 0 it is exactly 0 — day, dusk
    // and calm-night frames are untouched.
    this.bolt.intensity = flash * 4.0;
    this.bolt.position.set(this.camTarget.x + 350, 800, this.camTarget.z - 300);
    this.bolt.target.position.set(this.camTarget.x, 0, this.camTarget.z);
    this.bolt.target.updateMatrixWorld();
    // Hemisphere fill follows the same day/night blend. The flash adds
    // only +0.05 now (fix 6 round 2: +0.2 still lifted the whole ground
    // toward day-bright in the held storm still — the bolt + rim do the
    // flash work, the fill stays low so the dark stays dark).
    _c1.setHex(0xbfd9ff).lerp(_c2.setHex(0x1a2a4a), 1 - d);
    this.hemi.color.copy(_c1);
    _c1.setHex(0x4a7a3a).lerp(_c2.setHex(0x1a2416), 1 - d);
    this.hemi.groundColor.copy(_c1);
    this.hemi.intensity = lerp(0.62, 0.9, d) * (1 - 0.65 * stormDark) + flash * 0.05;
    // Fog + background: day haze, night dark blue. Lightning lifts both
    // only a little now (fix 6: white lerp 0.35 -> 0.03 — the fix-5 sky
    // went pale and the storm read as overcast day; the sky must stay
    // a dark storm while the SUBJECTS go bright. Note the lerp runs in
    // linear space, so even 0.08 landed as a mid-grey sky in sRGB.)
    _c1.setHex(0x9ab8d8).lerp(_c2.setHex(0x0d1626), 1 - d);
    if (flash > 0) _c1.lerp(_c3.setHex(0xffffff), flash * 0.01);
    if (stormDark > 0) _c1.lerp(_c3.setHex(0x0a0f1a), stormDark * 0.45);
    if (this.silhouette) {
      this.scene.background.setHex(0xffffff);
      this.scene.fog = null; // fog would grey the black silhouettes
    } else {
      this.scene.background.copy(_c1);
      this.scene.fog = this.scene.fog || new THREE.Fog(0x9ab8d8, 1800, 4200);
      this.scene.fog.color.copy(_c1);
      this.scene.fog.near = lerp(900, 1800, d);
      this.scene.fog.far = lerp(2600, 4200, d);
    }
  }

  updateCamera(state, dt, time) {
    // Desired view centre comes from game.js's camera (damped follow +
    // velocity look-ahead, clamped to the island).
    _v1.set(state.camera.x + VIEW_W / 2, 0, state.camera.y + VIEW_H / 2);
    if (!this.camTargetInit) {
      this.camTarget.copy(_v1);
      this.camTargetInit = true;
    }
    const dist = Math.hypot(_v1.x - this.camTarget.x, _v1.z - this.camTarget.z);
    if (dist > 400) {
      this.camTarget.copy(_v1); // hard-cut + reset smoothing (teleport/respawn)
    } else if (dist > 12) {
      // Deadzone: inside 12 units the camera holds still; outside it
      // follows with 1 - exp(-rate * dt), rate ~8.
      this.camTarget.x = damp(this.camTarget.x, _v1.x, 8, dt);
      this.camTarget.z = damp(this.camTarget.z, _v1.z, 8, dt);
    }
    // Trauma shake: trauma^2, summed sines (never random per frame),
    // decay 1.2/s in REAL time (it keeps decaying during hit-stop,
    // because render keeps running). Only the camera OFFSET moves;
    // at trauma 0 the camera is exactly at its rest value.
    this.trauma = Math.max(0, this.trauma - 1.2 * dt);
    const sh = this.trauma * this.trauma * 26;
    const shX = sh * (Math.sin(time * 61.7) + Math.sin(time * 34.1) * 0.5) / 1.5;
    const shY = sh * (Math.sin(time * 47.3 + 1.7) + Math.sin(time * 29.9) * 0.5) / 1.5;
    this.camera.position.set(this.camTarget.x + shX, this.camH + shY, this.camTarget.z + this.camD);
    this.camera.lookAt(this.camTarget.x, 0, this.camTarget.z - 40);
  }

  // Project a world point to screen pixels; returns null when behind
  // the camera or far outside the frame.
  project(x, y, z) {
    _v2.set(x, y, z).project(this.camera);
    if (_v2.z > 1) return null;
    const sx = (_v2.x * 0.5 + 0.5) * VIEW_W;
    const sy = (-_v2.y * 0.5 + 0.5) * VIEW_H;
    if (sx < -60 || sx > VIEW_W + 60 || sy < -60 || sy > VIEW_H + 60) return null;
    return { sx, sy };
  }

  syncHero(state, time, dt) {
    const p = state.player;
    const gy = groundHeightAt(state.world, p.x, p.y);
    this.heroGroup.position.set(p.x, gy, p.y);
    this.heroGroup.rotation.y = -p.angle;
    this.heroGroup.userData.baseY = gy;
    const speed = Math.hypot(p.vx, p.vy);
    animateHero(this.heroGroup, dt, time, p.moving, Math.min(1, speed / CONFIG.playerSpeed), p.swingAnim, p.hurtFlash);
    const parts = this.heroGroup.userData.parts;
    parts.torch.visible = (p.inventory.torch || 0) > 0;
    parts.torchLight.intensity = parts.torch.visible ? lerp(3.6, 0.8, state.daylight) : 0;
    // Selected tool: only the chosen one shows in the right hand.
    // Unarmed (null) holds nothing — the hero chops with bare hands.
    const w = state.weapon || null;
    parts.spear.visible = w === 'spear';
    parts.bow.visible = w === 'bow';
    parts.sword.visible = w === 'sword';
    parts.axe.visible = w === 'axe';
    parts.rod.visible = w === 'rod';
    parts.hoe.visible = w === 'hoe';
    // Iron Skin: a glowing ring on the ground under the hero, pulsing
    // gently while active so the skill reads in a still.
    this.ironShield.visible = !!state.ironActive;
    if (this.ironShield.visible) {
      this.ironShield.material.opacity = 0.4 + 0.15 * Math.sin(time * 6);
    }
    // Power Strike armed: the held weapon glows ember-hot.
    MAT.steelHero.emissive.setRGB(state.powerArmed ? 0.55 : 0, state.powerArmed ? 0.2 : 0, 0);
  }

  syncProjectiles(state, time) {
    const list = state.projectiles || [];
    let ai = 0;
    let fi = 0;
    for (const pr of list) {
      if (pr.kind === 'arrow' && ai < this.arrowPool.length) {
        const g = this.arrowPool[ai++];
        const gy = groundHeightAt(state.world, pr.x, pr.y);
        g.position.set(pr.x, gy + 22, pr.y);
        g.rotation.y = -Math.atan2(pr.vy, pr.vx);
        g.visible = true;
      } else if (pr.kind === 'fireball' && fi < this.firePool.length) {
        const g = this.firePool[fi++];
        const gy = groundHeightAt(state.world, pr.x, pr.y);
        const pulse = 1 + Math.sin(time * 18) * 0.15;
        g.position.set(pr.x, gy + 30, pr.y);
        g.scale.setScalar(pulse);
        g.visible = true;
      }
    }
    for (let i = ai; i < this.arrowPool.length; i++) this.arrowPool[i].visible = false;
    for (let i = fi; i < this.firePool.length; i++) this.firePool[i].visible = false;
  }

  syncGhosts(state) {
    const trail = state.player.trail || [];
    for (let i = 0; i < this.ghosts.length; i++) {
      const g = this.ghosts[i];
      if (i < trail.length) {
        const t = trail[i];
        const gy = groundHeightAt(state.world, t.x, t.y);
        g.position.set(t.x, gy + 30, t.y);
        g.material.opacity = (t.life / 0.18) * 0.28;
        g.visible = true;
      } else {
        g.visible = false;
      }
    }
  }

  // Pool helpers: one outer group (draw scale) around the animated inner
  // model (scale ~1, animated by animateMonster). Removing an entity
  // disposes its geometries (materials are shared, never disposed).
  syncPool(map, list, factory, scaleFn) {
    for (const item of list) {
      if (!map.has(item)) {
        const inner = factory(item);
        const outer = new THREE.Group();
        outer.add(inner);
        outer.scale.setScalar(scaleFn(item));
        this.scene.add(outer);
        map.set(item, { outer, inner });
      }
    }
    for (const [item, { outer, inner }] of map) {
      if (!list.includes(item)) {
        this.scene.remove(outer);
        inner.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
        map.delete(item);
      }
    }
  }

  syncMonsters(state, time, dt) {
    const factory = (w) => {
      if (w.kind === 'orc') return makeOrcModel();
      if (w.kind === 'skeleton') return makeSkeletonModel();
      if (w.kind === 'spider') return makeSpiderModel();
      return makeWolfModel();
    };
    this.syncPool(this.monsterGroups, state.wolves, factory, (w) => CONFIG.monsters[w.kind].drawScale);
    for (const w of state.wolves) {
      const { outer, inner } = this.monsterGroups.get(w);
      const gy = groundHeightAt(state.world, w.x, w.y);
      outer.position.set(w.x, gy, w.y);
      outer.rotation.y = -w.angle;
      inner.userData.baseY = 0;
      const speed = Math.hypot(w.vx, w.vy);
      animateMonster(inner, w.kind, dt, time, speed > 15, Math.min(1, speed / 132), w.state, w.stateTime, w.telegraphSec, w.hurtFlash);
    }
  }

  syncDeer(state, time, dt) {
    this.syncPool(this.deerGroups, state.deer, () => makeDeerModel(), () => DEER_SCALE);
    for (const d of state.deer) {
      const { outer, inner } = this.deerGroups.get(d);
      const gy = groundHeightAt(state.world, d.x, d.y);
      outer.position.set(d.x, gy, d.y);
      outer.rotation.y = -d.angle;
      inner.userData.baseY = 0;
      animateMonster(inner, 'deer', dt, time, d.state === 'flee', d.state === 'flee' ? 1 : 0, d.state, d.stateTime, 0, 0);
    }
  }

  syncStructures(state, time) {
    const factory = (s) => (s.kind === 'pyre' ? makePyreModel() : makeCampfireModel());
    this.syncPool(this.structureGroups, state.structures, factory, () => 1);
    for (const s of state.structures) {
      const { outer, inner } = this.structureGroups.get(s);
      const gy = groundHeightAt(state.world, s.x, s.y);
      outer.position.set(s.x, gy, s.y);
      const parts = inner.userData.parts;
      const lit = !!s.lit && (s.kind !== 'campfire' || s.fuel > 0);
      // Flame flicker (eased, never a snap) + light, only when lit.
      parts.flame.visible = lit;
      // Campfire flame enlarged (fix 5): the night shot's fire must
      // read as a fire, not a candle next to the torch.
      parts.flame.scale.setScalar(s.kind === 'campfire' ? 1.3 : 1);
      if (lit) {
        const f = 1 + Math.sin(time * 11 + s.x * 0.13) * 0.16 + Math.sin(time * 23 + s.y * 0.07) * 0.08;
        parts.flameOut.scale.set(f, 1 + Math.sin(time * 13 + s.x) * 0.2, f);
        parts.flameIn.scale.set(f, 1 + Math.sin(time * 17) * 0.24, f);
        // Campfire light lifted (fix 5): the night shot's fire must read
        // as a pool of light, not a candle next to the torch.
        parts.light.intensity = (s.kind === 'pyre' ? 4.5 : 3.8) * (0.9 + 0.2 * Math.sin(time * 12 + s.x));
      } else {
        parts.light.intensity = 0;
      }
      // Warm ring (fix 6): the visible safe zone — a soft glowing disc
      // on the ground while the fire burns, pulsing gently so it reads
      // as living warmth, not a painted circle. Dark when unlit.
      if (parts.warmRing) {
        parts.warmRing.visible = lit;
        if (lit) parts.warmRing.material.opacity = 0.11 + 0.04 * Math.sin(time * 2 + s.x * 0.05);
      }
      // Fuel bar (campfire only): billboarded by yaw, shrinks from the right.
      if (parts.fuelBar) {
        parts.fuelBar.visible = lit;
        if (lit) {
          const frac = clamp(s.fuel / CONFIG.campfireFuelSec, 0, 1);
          parts.fuelFill.scale.x = Math.max(0.02, frac);
          parts.fuelFill.position.x = -(1 - frac) * 28; // fix 7: bar is 56 wide now
          parts.fuelBar.rotation.y = Math.atan2(this.camera.position.x - s.x, this.camera.position.z - s.y);
        }
      }
    }
  }

  // Farm plots (fix 6 — tools): tilled earth + sprouts by stage.
  // Stage 0 = tilled bare earth; 1 = sprouts; 2 = grown bushes;
  // 3 = ready (red berries on top). Three sprout subgroups are built
  // once and toggled by stage — no per-frame allocation.
  syncPlots(state, time) {
    const list = state.plots || [];
    for (const pl of list) {
      if (!this.plotGroups.has(pl)) {
        const outer = new THREE.Group();
        const gy = groundHeightAt(state.world, pl.x, pl.y);
        const earth = new THREE.Mesh(
          new THREE.CircleGeometry(28, 20).rotateX(-Math.PI / 2),
          new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 1 }),
        );
        earth.position.y = 1;
        earth.receiveShadow = true;
        outer.add(earth);
        const stages = {};
        for (const st of [1, 2, 3]) {
          const grp = new THREE.Group();
          const h = st === 1 ? 8 : st === 2 ? 16 : 22;
          for (let k = 0; k < 3; k++) {
            const a = (k / 3) * Math.PI * 2 + 0.7;
            const sx = pl.x * 0 + Math.cos(a) * 12;
            const sz = Math.sin(a) * 12;
            const sprout = new THREE.Mesh(
              new THREE.ConeGeometry(4.5, h, 6),
              new THREE.MeshStandardMaterial({ color: st === 3 ? 0x3a7a2e : 0x5a9a4a, roughness: 0.9 }),
            );
            sprout.position.set(sx, h / 2 + 1, sz);
            sprout.castShadow = true;
            grp.add(sprout);
            if (st === 3) {
              const berry = new THREE.Mesh(
                new THREE.SphereGeometry(2.2, 8, 6),
                new THREE.MeshStandardMaterial({ color: 0xe5484d, roughness: 0.6 }),
              );
              berry.position.set(sx, h + 1, sz);
              grp.add(berry);
            }
          }
          grp.visible = false;
          outer.add(grp);
          stages[st] = grp;
        }
        outer.position.set(pl.x, gy, pl.y);
        this.scene.add(outer);
        this.plotGroups.set(pl, { outer, stages, stage: -1 });
      }
    }
    for (const [pl, { outer, stages }] of this.plotGroups) {
      if (!list.includes(pl)) {
        this.scene.remove(outer);
        outer.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
        this.plotGroups.delete(pl);
        continue;
      }
      const entry = this.plotGroups.get(pl);
      outer.visible = !this.silhouette;
      if (entry.stage !== pl.stage) {
        entry.stage = pl.stage;
        for (const st of [1, 2, 3]) stages[st].visible = pl.stage === st;
      }
    }
  }

  // Fishing bobber (fix 6): floats on the pond at the cast point,
  // bobbing gently; its ripple ring expands and fades in a loop, and
  // dips (scale pulse) in the last half-second before the bite.
  syncFishing(state, time) {
    const f = state.fishing;
    if (!f) { this.bobber.visible = false; return; }
    const gy = groundHeightAt(state.world, f.x, f.y);
    const dip = f.t < 0.5 ? 1 + Math.sin(time * 22) * 0.25 : 1;
    this.bobber.position.set(f.x, gy + 2, f.y);
    this.bobber.scale.setScalar(dip);
    this.bobber.visible = true;
    const ph = (time * 0.5) % 1;
    this.bobberRipple.scale.setScalar(6 + 14 * ph);
    this.bobberRipple.material.opacity = 0.5 * (1 - ph);
  }

  syncPickups(state, time) {
    this.syncPool(this.pickupGroups, state.pickups, () => makeMeatModel(), () => 1);
    state.pickups.forEach((pk, i) => {
      const { outer } = this.pickupGroups.get(pk);
      const gy = groundHeightAt(state.world, pk.x, pk.y);
      outer.position.set(pk.x, gy + 2 + Math.sin(time * 2 + i * 1.7) * 1.5, pk.y);
    });
  }

  syncParticles(state) {
    const list = state.particles;
    const n = Math.min(list.length, MAX_PARTICLES);
    for (let i = 0; i < n; i++) {
      const pt = list[i];
      const gy = groundHeightAt(state.world, pt.x, pt.y);
      // Arc up then down over the particle's life (the 2D version's
      // rise-and-fall, read as height in 3D).
      const t = 1 - pt.life / pt.maxLife;
      const h = gy + 10 + Math.sin(Math.min(1, t) * Math.PI) * 14;
      this.pPos[i * 3] = pt.x;
      this.pPos[i * 3 + 1] = h;
      this.pPos[i * 3 + 2] = pt.y;
      let col = this.pColorCache.get(pt.color);
      if (!col) {
        col = new THREE.Color(pt.color);
        this.pColorCache.set(pt.color, col);
      }
      const fade = clamp(pt.life / pt.maxLife, 0, 1);
      this.pCol[i * 3] = col.r * fade + 0.15;
      this.pCol[i * 3 + 1] = col.g * fade + 0.15;
      this.pCol[i * 3 + 2] = col.b * fade + 0.15;
    }
    this.pGeo.attributes.position.needsUpdate = true;
    this.pGeo.attributes.color.needsUpdate = true;
    this.pGeo.setDrawRange(0, n);
  }

  syncRain(state, dt) {
    if (!state.raining) {
      this.rainLines.visible = false;
      return;
    }
    this.rainLines.visible = true;
    const cx = this.camTarget.x;
    const cz = this.camTarget.z;
    for (let i = 0; i < this.rainCount; i++) {
      const d = this.rainDrops[i];
      d.y -= 620 * dt;
      d.x -= 60 * dt;
      if (d.y < 0) {
        d.y = 300 + Math.random() * 40;
        d.x = (Math.random() - 0.5) * 1400;
        d.z = (Math.random() - 0.5) * 1000;
      }
      if (d.x < -700) d.x = 700;
      const wx = cx + d.x;
      const wz = cz + d.z;
      const gy = groundHeightAt(state.world, wx, wz);
      const top = gy + 12 + d.y;
      this.rainPos[i * 6] = wx;
      this.rainPos[i * 6 + 1] = top;
      this.rainPos[i * 6 + 2] = wz;
      this.rainPos[i * 6 + 3] = wx - 2;
      this.rainPos[i * 6 + 4] = top - 18;
      this.rainPos[i * 6 + 5] = wz;
    }
    this.rainGeo.attributes.position.needsUpdate = true;
  }

  syncMotes(state, time) {
    if (!this.terrain) return;
    // Fireflies read at night, faint by day; one global twinkle.
    this.terrain.moteMat.opacity = 0.25 + 0.45 * (1 - state.daylight) + Math.sin(time * 2) * 0.08;
  }

  // --- DOM labels (pill / HP bar / float text), pooled, zero alloc ---
  pill(text) {
    let div = this.labelPool[this.labelUsed];
    if (!div) {
      div = document.createElement('div');
      div.className = 'lbl';
      this.labelsLayer.appendChild(div);
      this.labelPool.push(div);
    }
    this.labelUsed++;
    div.style.display = '';
    div.style.color = '';
    div.style.opacity = '';
    div.textContent = text;
    return div;
  }

  placePill(div, x, y, z, dy) {
    const p = this.project(x, y + dy, z);
    if (!p) { div.style.display = 'none'; return; }
    div.style.transform = `translate(-50%,-100%) translate(${p.sx.toFixed(1)}px,${p.sy.toFixed(1)}px)`;
  }

  placeHpBar(w, x, y, z, frac) {
    let bar = this.hpPool[this.hpUsed];
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'lbl-hp';
      const fill = document.createElement('div');
      fill.className = 'lbl-hp-fill';
      bar.appendChild(fill);
      this.labelsLayer.appendChild(bar);
      this.hpPool.push(bar);
    }
    this.hpUsed++;
    const p = this.project(x, y, z);
    if (!p) { bar.style.display = 'none'; return; }
    bar.style.display = '';
    bar.firstChild.style.width = `${Math.round(frac * 100)}%`;
    bar.style.transform = `translate(-50%,-100%) translate(${p.sx.toFixed(1)}px,${p.sy.toFixed(1)}px)`;
  }

  syncLabels(state, time) {
    this.labelUsed = 0;
    this.hpUsed = 0;
    if (this.silhouette) {
      for (const div of this.labelPool) div.style.display = 'none';
      for (const bar of this.hpPool) bar.style.display = 'none';
      return;
    }
    const MONSTER_TOP = { wolf: 22, orc: 72, skeleton: 58, spider: 18 }; // fix 6: spider 22 -> 18 — at drawScale 2.6 the old top floated a detached red dash above the body
    for (const s of state.structures) {
      const gy = groundHeightAt(state.world, s.x, s.y);
      if (s.kind === 'campfire' && !s.lit) {
        this.placePill(this.pill('unlit — E to add wood'), s.x, gy, s.y, 68); // fix 7: fire is 2x taller now
      } else if (s.kind === 'pyre') {
        this.placePill(this.pill(s.lit ? 'PYRE LIT — survive till dawn' : 'SIGNAL PYRE — E to light (torch)'), s.x, gy, s.y, 112); // fix 7: pyre is 2x taller now
      }
    }
    for (const pk of state.pickups) {
      const gy = groundHeightAt(state.world, pk.x, pk.y);
      // Above the meat, clear of any monster standing next to it —
      // the pill is DOM, always on top of the canvas.
      this.placePill(this.pill(`Meat x${pk.n}`), pk.x, gy, pk.y, 26);
    }
    for (const w of state.wolves) {
      if (w.health >= w.maxHealth) continue;
      const gy = groundHeightAt(state.world, w.x, w.y);
      const top = (MONSTER_TOP[w.kind] || 22) * CONFIG.monsters[w.kind].drawScale;
      this.placeHpBar(w, w.x, gy + top + 14, w.y, w.health / w.maxHealth);
    }
    for (const f of state.floatTexts) {
      const gy = groundHeightAt(state.world, f.x, f.y);
      const rise = (f.maxLife - f.life) * 34;
      const div = this.pill(f.text);
      div.style.color = f.color;
      this.placePill(div, f.x, gy + 30 + rise, f.y, 0);
      div.style.opacity = clamp(f.life / f.maxLife, 0, 1).toFixed(2);
    }
    for (let i = this.labelUsed; i < this.labelPool.length; i++) this.labelPool[i].style.display = 'none';
    for (let i = this.hpUsed; i < this.hpPool.length; i++) this.hpPool[i].style.display = 'none';
  }

  syncOverlays(state, time) {
    // Lightning: a brief sky flash (weather, ~1 per 9-15s — never a
    // rapid full-screen strobe). The DOM overlay is only a faint lift
    // now (fix 6 round 2: 0.18 -> 0.10 — at the held 0.8 flash the
    // 0.144 opacity was still a visible even white veil over the
    // whole still; the 3D bolt + rim lights do the flash work, the
    // overlay must not white the frame out).
    this.flashEl.style.opacity = ((state.lightningFlash || 0) * 0.10).toFixed(3);
    // Hurt vignette: red pulse on damage + a low-health throb.
    const p = state.player;
    let hurt = (p.hurtFlash || 0) * 0.55;
    if (p.health < 30) hurt = Math.max(hurt, 0.22 + 0.08 * Math.sin(time * 4));
    this.hurtEl.style.opacity = hurt.toFixed(3);
    // Cold vignette (fix 6 — survival must be FELT): a blue edge that
    // closes in as warmth falls below 30 — at warmth 0 the screen is
    // rimmed in ice-blue. A small base (0.08) keeps it visible the
    // moment the threshold is crossed, so the warning is never a
    // number alone.
    let cold = 0;
    if (p.warmth < 30) cold = 0.08 + ((30 - p.warmth) / 30) * 0.65;
    this.coldEl.style.opacity = cold.toFixed(3);
  }
}
