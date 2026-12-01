// ASHLIGHT — game state, main loop, day/night, combat, gathering,
// crafting placement, win/lose, camera and the DOM HUD.
// The world itself is drawn by render.js; this file decides what happens.
import { CONFIG, RECIPE_INFO, ITEM_INFO } from './config.js';
import { clamp, damp, easeInOutCubic, dist } from './random.js';
import { generateWorld, nearestNode, inPond, groundAt, clampToIsland, allNodes } from './world.js';
import {
  makePlayer, makeWolf, makeDeer, updatePlayer, updateWolf, updateDeer,
  spawnParticles, updateParticles, spawnFloatText, updateFloatTexts,
} from './entities.js';
import { createInput, consumeEdges } from './input.js';
import { craft, recipeList, eatItem } from './crafting.js';
import { Renderer } from './render.js';
import { SoundBank } from './audio.js';

const $ = (id) => document.getElementById(id);

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.input = createInput(canvas);
    this.sounds = new SoundBank();
    this.state = 'title'; // title | playing | paused | won | lost
    this.time = 0;
    this.frameTimes = [];
    this.renderTimes = [];
    this.frameCount = 0;
    this.reset();
    this.bindHud();
    this.hitStop = 0; // game-feel hit-stop timer (seconds, real time)
    this.attackBuffer = 0; // input buffering: discrete presses live 0.15s
    this.interactBuffer = 0;
    // Loop driver (threejs-scene-setup r187): setAnimationLoop + the
    // renderer's THREE.Timer — never THREE.Clock, never rAF timestamps.
    this.renderer.webgl.setAnimationLoop(() => this.loop());
  }

  reset() {
    const world = generateWorld(CONFIG.seed);
    // Patchy grass for texture (seeded positions): a lighter tone and
    // a darker tone, so no stretch of ground is one flat colour.
    world.grassPatches = [];
    world.grassPatchesDark = [];
    const rng = world.rng;
    for (let i = 0; i < CONFIG.grassPatchCount; i++) {
      world.grassPatches.push({
        x: world.island.cx + (rng() - 0.5) * world.island.rx * 1.7,
        y: world.island.cy + (rng() - 0.5) * world.island.ry * 1.7,
        r: 40 + rng() * 90, rot: rng() * Math.PI,
      });
    }
    for (let i = 0; i < CONFIG.grassPatchDarkCount; i++) {
      world.grassPatchesDark.push({
        x: world.island.cx + (rng() - 0.5) * world.island.rx * 1.7,
        y: world.island.cy + (rng() - 0.5) * world.island.ry * 1.7,
        r: 30 + rng() * 60, rot: rng() * Math.PI,
      });
    }
    this.world = world;
    this.player = makePlayer(world.spawn.x, world.spawn.y);
    this.player.inventory = this.freshInventory();
    this.wolves = [];
    this.deer = [];
    for (let i = 0; i < CONFIG.counts.deer; i++) {
      this.deer.push(makeDeer(
        world.island.cx + (rng() - 0.5) * 900,
        world.island.cy + (rng() - 0.5) * 700,
      ));
    }
    this.structures = []; // campfires + pyres
    this.pickups = []; // dropped meat
    this.particles = [];
    this.floatTexts = [];
    this.projectiles = []; // arrows + ember fireballs (pooled render, no alloc/shot)
    // Hero skills (fix 5): cooldowns only, no mana. Dash mirrors the
    // player's dash cooldown; the rest tick down here.
    this.skills = {
      dash: { cd: 0, cdMax: CONFIG.skills.dash.cd },
      ember: { cd: 0, cdMax: CONFIG.skills.ember.cd },
      power: { cd: 0, cdMax: CONFIG.skills.power.cd, armed: false, armT: 0 },
      iron: { cd: 0, cdMax: CONFIG.skills.iron.cd, active: 0 },
    };
    this.selectedWeapon = null; // null = unarmed (fists); else 'bow'|'sword'|'spear'|'axe'
    this.stormFlashHold = false; // storm staging: hold the lightning flash for the still
    this.rainDrops = [];
    for (let i = 0; i < 110; i++) {
      this.rainDrops.push({ x: Math.random() * CONFIG.viewWidth, y: Math.random() * CONFIG.viewHeight });
    }
    this.cycleTime = 0; // seconds into the current day+night cycle
    this.day = 1;
    this.daylight = 1;
    this.isNight = false;
    this.raining = false;
    this.rainTimer = 20 + rng() * 25;
    this.lightningTimer = 6;
    this.lightningFlash = 0;
    this.camera = { x: 0, y: 0 };
    this.message = '';
    this.messageTimer = 0;
    this.hintTimer = 0;
    this.smokeTimer = 0;
    this.hitStop = 0;
    this.attackBuffer = 0;
    this.interactBuffer = 0;
    this.wolvesSlain = 0;
    // Kill quests: one counter per monster kind, live in the HUD.
    // Completing one heals +30 HP (a second wind); the win condition
    // is unchanged (light the pyre, survive to dawn).
    this.quests = CONFIG.quests.map((q) => ({ ...q, count: 0, done: false }));
    this.mealsCooked = 0;
    this.pyreLitAt = -1;
    this.craftOpen = false;
    this.stats = { gathered: 0, crafted: 0 };
    this.centerCamera(true);
    this.updateHud(true);
  }

  freshInventory() {
    return { wood: 0, stone: 0, fiber: 0, berry: 0, fish: 0, meat: 0, torch: 0, bow: 0, sword: 0, spear: 0, axe: 0, meal: 0 };
  }

  // --- HUD wiring ---

  bindHud() {
    $('start-btn').addEventListener('click', () => this.startGame());
    $('restart-btn').addEventListener('click', () => this.startGame());
    $('craft-close').addEventListener('click', () => this.setCraftOpen(false));
    $('mute-btn').addEventListener('click', () => this.toggleMute());
    $('craft-btn').addEventListener('click', () => this.setCraftOpen(!this.craftOpen));
    $('title-screen').addEventListener('click', (e) => {
      if (e.target.id === 'title-screen') this.startGame();
    });
    // Weapon + skill bars: one delegated listener each (the slots are
    // re-rendered by updateHud, so per-slot listeners would not survive).
    $('weapon-bar').addEventListener('click', (e) => {
      if (this.state !== 'playing') return;
      const slot = e.target.closest('[data-weapon]');
      if (!slot) return;
      const id = slot.dataset.weapon;
      if ((this.player.inventory[id] || 0) <= 0) { this.sounds.denied(); return; }
      this.selectWeapon(this.selectedWeapon === id ? null : id);
    });
    $('skill-bar').addEventListener('click', (e) => {
      if (this.state !== 'playing') return;
      const slot = e.target.closest('[data-skill]');
      if (!slot) return;
      this.trySkill(slot.dataset.skill);
    });
  }

  toggleMute() {
    this.sounds.setMuted(!this.sounds.muted);
    $('mute-btn').textContent = this.sounds.muted ? 'Sound: OFF (M)' : 'Sound: ON (M)';
  }

  startGame() {
    this.sounds.unlock();
    this.reset();
    this.state = 'playing';
    $('title-screen').classList.add('hidden');
    $('end-screen').classList.add('hidden');
    this.showMessage('Day 1 — Gather wood, stone and berries before dark.', 5);
    this.sounds.dawnChime();
  }

  setCraftOpen(open) {
    this.craftOpen = open;
    $('craft-panel').classList.toggle('hidden', !open);
    // While the panel is open it covers the bottom-right of the screen;
    // hide the footer hint bar so its text is never clipped behind it.
    document.body.classList.toggle('craft-open', open);
    if (open) this.renderCraftPanel();
  }

  renderCraftPanel() {
    const list = $('craft-list');
    const nearFire = this.nearLitFire() !== null;
    list.innerHTML = '';
    // Every recipe uses the same compact two-line row (fix 5, round 3):
    // name + cost + button on one line, the short desc below. The
    // first attempt kept the tall 3-line layout for non-weapons and the
    // 8 rows + note overflowed the panel (Signal Pyre below the fold).
    for (const r of recipeList(this.player.inventory, nearFire)) {
      const cost = Object.entries(r.cost).map(([k, n]) => `${n} ${ITEM_INFO[k].name}`).join(' + ');
      const row = document.createElement('div');
      row.className = 'craft-row' + (r.ok ? '' : ' disabled');
      row.innerHTML = `<div class="craft-wline"><b>${r.name}</b><i>${cost}</i>` +
        `<button ${r.ok ? '' : 'disabled'}>${r.ok ? 'Craft' : r.reason}</button></div><span>${r.desc}</span>`;
      row.querySelector('button').addEventListener('click', () => this.tryCraft(r.id));
      list.appendChild(row);
    }
  }

  tryCraft(id) {
    const nearFire = this.nearLitFire() !== null;
    const res = craft(this.player.inventory, id, nearFire);
    if (!res.ok) {
      this.sounds.denied();
      this.showMessage(res.reason, 2);
      this.renderCraftPanel();
      return;
    }
    this.stats.crafted++;
    this.sounds.craft();
    this.feedback('medium');
    if (res.placed === 'campfire') {
      const spot = this.freeSpotNearPlayer(70);
      this.structures.push({ kind: 'campfire', x: spot.x, y: spot.y, lit: false, fuel: 0 });
      this.showMessage('Campfire built! Press E beside it with wood to light it.', 4);
      spawnParticles(this.particles, spot.x, spot.y - 10, '#ffb347', 12);
    } else if (res.placed === 'pyre') {
      const spot = this.freeSpotNearPlayer(110);
      this.structures.push({ kind: 'pyre', x: spot.x, y: spot.y, lit: false });
      this.showMessage('Signal pyre built! Light it with E while holding a torch, at night.', 5);
      spawnParticles(this.particles, spot.x, spot.y - 10, '#ffb347', 14);
    } else {
      if (id === 'meal') this.mealsCooked++;
      this.showMessage(`${RECIPE_INFO[id].name} crafted.`, 2.5);
      spawnFloatText(this.floatTexts, this.player.x, this.player.y - 30, `+1 ${RECIPE_INFO[id].name}`, '#ffe9a8');
      // A crafted weapon goes straight into the hand.
      if (CONFIG.weapons[id]) {
        this.selectedWeapon = id;
        this.showMessage(`${RECIPE_INFO[id].name} crafted — selected. Press Tab to switch weapons.`, 3);
      }
    }
    this.renderCraftPanel();
    this.updateHud(true);
  }

  freeSpotNearPlayer(distAhead) {
    const p = this.player;
    const spot = clampToIsland(this.world,
      p.x + Math.cos(p.angle) * distAhead,
      p.y + Math.sin(p.angle) * distAhead, 30);
    return { x: spot.x, y: spot.y };
  }

  nearLitFire() {
    for (const s of this.structures) {
      if (s.kind === 'campfire' && s.lit && s.fuel > 0) return s;
    }
    return null;
  }

  nearFireForWarmth() {
    const p = this.player;
    for (const s of this.structures) {
      if (s.kind === 'campfire' && s.lit && s.fuel > 0) {
        if (dist(p.x, p.y, s.x, s.y) < CONFIG.fireWarmRadius) return true;
      }
      if (s.kind === 'pyre' && s.lit && dist(p.x, p.y, s.x, s.y) < 260) return true;
    }
    if (p.inventory.torch > 0) return true;
    return false;
  }

  showMessage(text, seconds = 3) {
    this.message = text;
    this.messageTimer = seconds;
    $('hud-message').textContent = text;
    $('hud-message').classList.remove('hidden');
  }

  // --- main loop ---

  loop() {
    this.renderer.timer.update();
    const dt = Math.min(0.05, this.renderer.timer.getDelta());
    this.time += dt;
    this.frameTimes.push(dt * 1000);
    if (this.frameTimes.length > 120) this.frameTimes.shift();
    this.frameCount++;

    // Hit-stop (game-feel): freeze the game update, not the render, for
    // a beat (0.05-0.12s). Trauma still decays in real time and input
    // stays buffered, because the edges are NOT consumed while frozen.
    const frozen = this.hitStop > 0;
    if (frozen) this.hitStop -= dt;

    if (this.state === 'title') {
      // Attract mode: slow camera drift over the island behind the title.
      this.cycleTime = (this.cycleTime + dt * 0.2) % (CONFIG.dayLengthSec + CONFIG.nightLengthSec);
      this.updateDaylight();
      this.centerCamera(false, dt);
      this.timeRender(() => this.renderer.render(this.snapshot(), this.time, dt));
    } else if (this.state === 'playing') {
      if (frozen) this.timeRender(() => this.renderer.render(this.snapshot(), this.time, dt));
      else this.timeRender(() => { this.update(dt); this.renderer.render(this.snapshot(), this.time, dt); });
    } else if (this.state === 'paused') {
      this.timeRender(() => this.renderer.render(this.snapshot(), this.time, dt));
    }
    // won / lost keep the last rendered frame under the end screen.

    if (!frozen) {
      // Edge-triggered keys that work in every state.
      if (this.input.restart && (this.state === 'won' || this.state === 'lost')) this.startGame();
      if (this.input.muteToggle) this.toggleMute();
      if (this.input.pauseToggle && this.state === 'playing') {
        this.state = 'paused';
        $('pause-banner').classList.remove('hidden');
      } else if (this.input.pauseToggle && this.state === 'paused') {
        this.state = 'playing';
        $('pause-banner').classList.add('hidden');
      }
      consumeEdges(this.input);
    }
  }

  snapshot() {
    return {
      world: this.world,
      player: this.player,
      wolves: this.wolves,
      deer: this.deer,
      structures: this.structures,
      pickups: this.pickups,
      particles: this.particles,
      floatTexts: this.floatTexts,
      projectiles: this.projectiles,
      weapon: this.selectedWeapon,
      ironActive: this.skills.iron.active > 0,
      powerArmed: this.skills.power.armed,
      rainDrops: this.rainDrops,
      camera: this.camera,
      daylight: this.daylight,
      raining: this.raining,
      lightningFlash: this.lightningFlash,
    };
  }

  centerCamera(snap, dt = 0.016) {
    const p = this.player;
    const tx = clamp(p.x + p.vx * CONFIG.cameraLead - CONFIG.viewWidth / 2, 0, CONFIG.worldWidth - CONFIG.viewWidth);
    const ty = clamp(p.y + p.vy * CONFIG.cameraLead - CONFIG.viewHeight / 2, 0, CONFIG.worldHeight - CONFIG.viewHeight);
    if (snap) { this.camera.x = tx; this.camera.y = ty; }
    else {
      // Frame-rate independent damping (1 - exp(-rate * dt)) with the
      // REAL dt — never a fixed per-frame factor.
      this.camera.x = damp(this.camera.x, tx, CONFIG.cameraDamping, dt);
      this.camera.y = damp(this.camera.y, ty, CONFIG.cameraDamping, dt);
    }
  }

  updateDaylight() {
    const cycle = CONFIG.dayLengthSec + CONFIG.nightLengthSec;
    const t = this.cycleTime;
    const dawn = 6, dusk = 10; // seconds of smooth transition
    // Dusk is 10s (was 6s): the dusk window is wide enough that a
    // staged dusk screenshot lands in it reliably instead of flipping
    // to night on a few hundred ms of load jitter.
    if (t < CONFIG.dayLengthSec - dusk) this.daylight = 1;
    else if (t < CONFIG.dayLengthSec) {
      this.daylight = 1 - easeInOutCubic((t - (CONFIG.dayLengthSec - dusk)) / dusk);
    } else if (t < CONFIG.dayLengthSec + CONFIG.nightLengthSec - dawn) this.daylight = 0;
    else {
      this.daylight = easeInOutCubic((t - (cycle - dawn)) / dawn);
    }
    this.isNight = this.daylight < 0.5;
  }

  update(dt) {
    const p = this.player;
    const wasNight = this.isNight;
    this.cycleTime += dt;
    const cycle = CONFIG.dayLengthSec + CONFIG.nightLengthSec;
    if (this.cycleTime >= cycle) {
      this.cycleTime -= cycle;
      this.day++;
      this.showMessage(`Day ${this.day} — the nights grow hungrier.`, 4);
      this.sounds.dawnChime();
    }
    this.updateDaylight();

    // Dusk: wolves arrive. Dawn: survivors leave.
    if (!wasNight && this.isNight) {
      this.sounds.duskChime();
      this.spawnNightWolves();
      this.showMessage(`Night ${this.day} — ash wolves are hunting. Stay near fire!`, 5);
    }
    if (wasNight && !this.isNight) {
      this.wolves = [];
      if (this.pyreLitAt >= 0) this.winGame();
    }

    // Weather: rain squalls from day 3, lightning at night.
    this.rainTimer -= dt;
    if (this.rainTimer <= 0) {
      this.raining = this.day >= CONFIG.rainChancePerDayFrom ? !this.raining : false;
      this.rainTimer = this.raining ? 14 + Math.random() * 14 : 18 + Math.random() * 26;
    }
    if (this.raining) {
      for (const d of this.rainDrops) {
        d.y += 620 * dt;
        d.x -= 60 * dt;
        if (d.y > CONFIG.viewHeight + 20) { d.y = -20; d.x = Math.random() * (CONFIG.viewWidth + 100); }
        if (d.x < -20) d.x = CONFIG.viewWidth + 10;
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * CONFIG.lightningFlashDecayPerSec);
    if (this.isNight) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = CONFIG.lightningEverySecNight + Math.random() * 6;
        this.lightningFlash = 1;
        this.sounds.thunder();
      }
    }
    // Storm staging: hold the flash at full brightness for the still —
    // a momentary flash decays before the driver screenshots, so the
    // staged storm keeps its lightning lit (still ≤3 flashes/s: it is
    // one continuous lit sky, never a strobe).
    if (this.stormFlashHold) this.lightningFlash = 0.8;

    // Skill cooldowns tick down (dash mirrors the player's own timer).
    const sk = this.skills;
    sk.dash.cd = p.dashCooldown;
    sk.ember.cd = Math.max(0, sk.ember.cd - dt);
    sk.power.cd = Math.max(0, sk.power.cd - dt);
    sk.iron.cd = Math.max(0, sk.iron.cd - dt);
    sk.iron.active = Math.max(0, sk.iron.active - dt);
    if (sk.power.armed) {
      sk.power.armT -= dt;
      if (sk.power.armT <= 0) sk.power.armed = false; // armed strike expires unused
    }

    // Aim: mouse position converted to world coordinates.
    const inp = this.input;
    inp.aimX = this.camera.x + inp.mouseX;
    inp.aimY = this.camera.y + inp.mouseY;

    const nearFire = this.nearFireForWarmth();
    updatePlayer(p, inp, this.world, dt, this.isNight, this.raining, nearFire);
    if (nearFire && this.nearLitFire()) this.sounds.startCrackle();
    else this.sounds.stopCrackle();

    // Fires burn fuel; rain burns it faster.
    for (const s of this.structures) {
      if (s.kind === 'campfire' && s.lit) {
        s.fuel -= dt * (this.raining ? 1.6 : 1);
        if (s.fuel <= 0) {
          s.lit = false;
          s.fuel = 0;
          this.showMessage('Your campfire went out! Add wood with E.', 3);
        }
      }
    }

    // Nodes regrow 90s after being stripped (survival-crafting: a map
    // must not stay bare); the pyre smokes as a golden-path landmark.
    for (const n of allNodes(this.world)) {
      if (n.hp <= 0 && n.regrowAt !== undefined && this.time >= n.regrowAt) {
        n.hp = n.maxHp;
        if (n.kind === 'bush') n.berries = CONFIG.bushBerryYield;
        n.regrowAt = undefined;
      }
    }
    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = 0.4;
      for (const s of this.structures) {
        if (s.kind === 'pyre' && !s.lit) spawnParticles(this.particles, s.x, s.y - 20, 'rgba(200,200,200,0.5)', 1, 20);
      }
    }

    // Wolves hunt, bite, burn in firelight.
    const litFires = this.structures.filter((s) => s.kind === 'campfire' && s.lit && s.fuel > 0);
    for (let i = this.wolves.length - 1; i >= 0; i--) {
      const w = this.wolves[i];
      updateWolf(w, p, dt, litFires, this.time);
      // Ember burn (DoT from the Ember Throw skill): ticks down here,
      // with a wisp of flame so the burn reads on the monster.
      if (w.burnT > 0) {
        w.burnT -= dt;
        w.health -= w.burnDps * dt;
        if (Math.random() < dt * 8) spawnParticles(this.particles, w.x, w.y, '#ff7010', 1, 40);
      }
      if (dist(w.x, w.y, p.x, p.y) < 30 && w.state === 'lunge' && w.biteCooldown <= 0) {
        w.biteCooldown = w.biteCooldownSec;
        // Iron Skin halves the bite that lands while it is active.
        const bite = this.skills.iron.active > 0
          ? Math.round(w.biteDamage * (1 - CONFIG.skills.iron.reduction))
          : w.biteDamage;
        p.health -= bite;
        p.hurtFlash = 0.7;
        this.renderer.addShake(CONFIG.shakeOnBite);
        this.sounds.bite();
        this.feedback('medium');
        spawnParticles(this.particles, p.x, p.y, '#e5484d', 12);
        spawnFloatText(this.floatTexts, p.x, p.y - 30, `-${bite} HP`, '#ff6b6b');
      }
      // Standing in firelight burns wolves.
      if (litFires.some((f) => dist(w.x, w.y, f.x, f.y) < CONFIG.campfireLightRadius * 0.8)) {
        w.health -= CONFIG.fireDamageToWolvesPerSec * dt;
      }
      if (w.health <= 0) {
        this.wolves.splice(i, 1);
        this.wolvesSlain++;
        this.sounds.wolfDie();
        this.feedback('large');
        spawnParticles(this.particles, w.x, w.y, '#8a8f98', 16);
        if (w.meatDrop > 0) {
          this.pickups.push({ x: w.x, y: w.y, kind: 'meat', n: w.meatDrop });
        }
        const slainText = { wolf: 'Wolf driven off!', orc: 'Orc slain!', skeleton: 'Skeleton shattered!', spider: 'Spider squashed!' }[w.kind] || 'Monster slain!';
        spawnFloatText(this.floatTexts, w.x, w.y - 24, slainText, '#ffe9a8');
        this.onMonsterSlain(w);
      }
    }

    for (const d of this.deer) updateDeer(d, p, this.world, dt);
    updateParticles(this.particles, dt);
    updateFloatTexts(this.floatTexts, dt);

    // Pickups: walk over meat to collect it.
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      if (dist(p.x, p.y, pk.x, pk.y) < 34) {
        p.inventory.meat += pk.n;
        this.stats.gathered += pk.n;
        spawnFloatText(this.floatTexts, pk.x, pk.y - 20, `+${pk.n} Meat`, '#d88a7a');
        this.sounds.pickup();
        this.feedback('small');
        this.pickups.splice(i, 1);
      }
    }

    // Projectiles: arrows + ember fireballs fly straight (eased by
    // their fixed speed, never teleported), hit the first monster in
    // their path, and expire. Held projectiles (storm staging) stay
    // frozen mid-flight with ember wisps, so the still shows the throw.
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      if (pr.held) {
        if (Math.random() < dt * 10) spawnParticles(this.particles, pr.x, pr.y, '#ff7010', 1, 30);
        continue;
      }
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (pr.kind === 'arrow' && Math.random() < 0.6) {
        spawnParticles(this.particles, pr.x, pr.y, 'rgba(255,233,176,0.8)', 1, 12);
      } else if (pr.kind === 'fireball') {
        spawnParticles(this.particles, pr.x, pr.y, '#ff7010', 1, 40);
      }
      let hit = null;
      for (const w of this.wolves) {
        if (dist(pr.x, pr.y, w.x, w.y) < 28) { hit = w; break; }
      }
      if (hit) {
        hit.health -= pr.damage;
        hit.hurtFlash = 0.4;
        this.sounds.hit();
        this.feedback('medium');
        spawnParticles(this.particles, hit.x, hit.y, '#ffb347', CONFIG.hitParticleCount);
        spawnFloatText(this.floatTexts, hit.x, hit.y - 26, `-${pr.damage}`, '#ffd166');
        if (pr.kind === 'fireball') {
          hit.burnT = CONFIG.skills.ember.burnSec;
          hit.burnDps = CONFIG.skills.ember.burnDps;
          spawnParticles(this.particles, hit.x, hit.y, '#ff7010', 12, 120);
          spawnFloatText(this.floatTexts, hit.x, hit.y - 44, 'Burning!', '#ff9a30');
        }
        this.projectiles.splice(i, 1);
        continue;
      }
      if (pr.life <= 0) this.projectiles.splice(i, 1);
    }

    this.handleActions(dt);
    this.centerCamera(false, dt);

    if (this.messageTimer > 0) {
      this.messageTimer -= dt;
      if (this.messageTimer <= 0) $('hud-message').classList.add('hidden');
    }
    // Early hint: nudge a fresh player toward the first campfire.
    if (this.day === 1 && !this.isNight && this.structures.length === 0 && this.cycleTime > 40) {
      this.showMessage('Night is coming — press C and build a Campfire (5 wood + 3 stone).', 4);
      this.hintTimer = 12;
    }

    if (p.health <= 0) this.loseGame();
    this.updateHud(false);
  }

  // Game-feel: one entry point for discrete-event juice. Tier small =
  // pickup/chop (trauma 0.15), medium = a hit or a bite (trauma 0.4 +
  // 0.05s hit-stop), large = a kill or the pyre catching (trauma 0.8 +
  // 0.12s hit-stop). Particles stay at their call sites.
  feedback(tier) {
    if (tier === 'small') this.renderer.addTrauma(0.15);
    else if (tier === 'medium') { this.renderer.addTrauma(0.4); this.hitStop = Math.max(this.hitStop, 0.05); }
    else if (tier === 'large') { this.renderer.addTrauma(0.8); this.hitStop = Math.max(this.hitStop, 0.12); }
  }

  handleActions(dt) {
    const p = this.player;
    const inp = this.input;

    if (inp.craftToggle) this.setCraftOpen(!this.craftOpen);

    // Weapon switching: Tab cycles owned weapons (+ unarmed); 1/2/3
    // stay consumables (the old 1–4 weapon plan conflicted with them).
    if (inp.weaponCycle) this.cycleWeapon();
    // Skills: Q / R / F while playing. (R also restarts, but only on
    // the won/lost screen — see loop(); the two never fire together.)
    if (inp.skillEmber) this.trySkill('ember');
    if (inp.skillPower) this.trySkill('power');
    if (inp.skillIron) this.trySkill('iron');

    if (inp.eatSlot > 0) {
      const gained = eatItem(p.inventory, inp.eatSlot);
      if (gained > 0) {
        p.hunger = clamp(p.hunger + gained, 0, CONFIG.playerMaxHunger);
        this.sounds.eat();
        spawnFloatText(this.floatTexts, p.x, p.y - 30, `+${gained} hunger`, '#a8e6a1');
        spawnParticles(this.particles, p.x, p.y - 10, '#a8e6a1', 6, 60);
        this.feedback('small');
      } else {
        this.sounds.denied();
      }
      this.updateHud(true);
    }

    // Input buffering (input-systems): a discrete press lives 0.15s of
    // game time, so a click landing during the attack cooldown still
    // fires when the cooldown ends. One press = one action.
    if (inp.attack) this.attackBuffer = 0.15;
    if (inp.interact) this.interactBuffer = 0.15;
    this.attackBuffer = Math.max(0, this.attackBuffer - dt);
    this.interactBuffer = Math.max(0, this.interactBuffer - dt);
    if (this.attackBuffer > 0 && p.attackCooldown <= 0) { this.attackBuffer = 0; this.swing(); }
    if (this.interactBuffer > 0) { this.interactBuffer = 0; this.interact(); }
  }

  // --- weapons + skills (fix 5) ---

  ownedWeapons() {
    return CONFIG.weaponOrder.filter((w) => (this.player.inventory[w] || 0) > 0);
  }

  // Tab cycles: unarmed -> owned weapons in order -> unarmed again.
  // Clicking a slot selects it; clicking the selected slot deselects.
  cycleWeapon() {
    const owned = this.ownedWeapons();
    if (owned.length === 0) {
      this.sounds.denied();
      this.showMessage('No weapon yet — craft one (C).', 2.5);
      return;
    }
    const cur = this.selectedWeapon ? owned.indexOf(this.selectedWeapon) : -1;
    const next = cur >= owned.length - 1 ? null : owned[cur + 1];
    this.selectWeapon(next);
  }

  selectWeapon(id) {
    if (id && (this.player.inventory[id] || 0) <= 0) return; // cannot select an unowned weapon
    this.selectedWeapon = id;
    if (id) {
      this.showMessage(`${CONFIG.weapons[id].label} selected.`, 1.5);
      this.sounds.pickup();
    }
    this.updateHud(true);
  }

  trySkill(name) {
    const sk = this.skills[name];
    const cfg = CONFIG.skills[name];
    if (sk.cd > 0) {
      this.sounds.denied();
      this.showMessage(`${cfg.label} is on cooldown (${Math.ceil(sk.cd)}s).`, 1.5);
      return;
    }
    const p = this.player;
    if (name === 'ember') {
      this.fireEmber();
      sk.cd = cfg.cd;
    } else if (name === 'power') {
      sk.armed = true;
      sk.armT = cfg.armSec;
      sk.cd = cfg.cd;
      this.sounds.swing();
      this.showMessage('Power Strike ready — your next hit deals double damage!', 2.5);
      spawnFloatText(this.floatTexts, p.x, p.y - 34, 'POWER STRIKE!', '#ffd166');
      spawnParticles(this.particles, p.x, p.y, '#ffd166', 10, 90);
    } else if (name === 'iron') {
      sk.active = cfg.durSec;
      sk.cd = cfg.cd;
      this.sounds.craft();
      this.showMessage('Iron Skin — you take half damage for 4 seconds!', 2.5);
      spawnFloatText(this.floatTexts, p.x, p.y - 34, 'IRON SKIN!', '#9fd4ff');
      spawnParticles(this.particles, p.x, p.y, '#9fd4ff', 12, 90);
    }
    this.updateHud(true);
  }

  // Bow: loose an arrow toward the aim point (pooled projectile).
  fireArrow() {
    const p = this.player;
    const cfg = CONFIG.weapons.bow;
    const a = Math.atan2(this.input.aimY - p.y, this.input.aimX - p.x);
    this.projectiles.push({
      kind: 'arrow',
      x: p.x + Math.cos(a) * 34, y: p.y + Math.sin(a) * 34,
      vx: Math.cos(a) * CONFIG.arrowSpeed, vy: Math.sin(a) * CONFIG.arrowSpeed,
      life: CONFIG.arrowLifeSec, damage: cfg.damage,
    });
    p.swingAnim = 1;
    this.sounds.swing();
  }

  // Ember Throw: a fireball toward the aim point; on hit it deals
  // damage and sets the monster burning (DoT in update()).
  fireEmber() {
    const p = this.player;
    const cfg = CONFIG.skills.ember;
    const a = Math.atan2(this.input.aimY - p.y, this.input.aimX - p.x);
    this.projectiles.push({
      kind: 'fireball',
      x: p.x + Math.cos(a) * 34, y: p.y + Math.sin(a) * 34,
      vx: Math.cos(a) * cfg.speed, vy: Math.sin(a) * cfg.speed,
      life: cfg.life, damage: cfg.damage,
    });
    p.swingAnim = 1;
    this.sounds.fireIgnite();
    spawnParticles(this.particles, p.x + Math.cos(a) * 34, p.y + Math.sin(a) * 34, '#ff7010', 8, 100);
  }

  interact() {
    const p = this.player;
    if (p.gatherCooldown > 0) return;

    // 1) Structures first: pyre, then campfire.
    for (const s of this.structures) {
      if (dist(p.x, p.y, s.x, s.y) > 84) continue;
      if (s.kind === 'pyre' && !s.lit) {
        if (p.inventory.torch <= 0) {
          this.showMessage('You need a torch to light the pyre. Craft one (2 wood + 1 fiber).', 4);
          this.sounds.denied();
          return;
        }
        s.lit = true;
        this.pyreLitAt = this.day;
        this.sounds.fireIgnite();
        this.feedback('large');
        spawnParticles(this.particles, s.x, s.y - 20, '#ffb347', 22, 180);
        this.showMessage('The pyre is lit! Survive until dawn and the skiff will find you.', 5);
        return;
      }
      if (s.kind === 'campfire') {
        if (p.inventory.wood <= 0) {
          this.showMessage('No wood. Chop a pine first.', 3);
          this.sounds.denied();
          return;
        }
        p.inventory.wood--;
        s.fuel += CONFIG.campfireFuelPerWoodSec;
        if (!s.lit) {
          s.lit = true;
          this.sounds.fireIgnite();
          this.showMessage('Campfire lit — warmth and safety.', 3);
        } else {
          this.showMessage('Added wood to the fire.', 2);
        }
        spawnParticles(this.particles, s.x, s.y - 10, '#ffb347', 8);
        p.gatherCooldown = CONFIG.gatherCooldownSec;
        this.updateHud(true);
        return;
      }
    }

    // 2) Fishing at the pond edge.
    if (inPond(this.world, p.x, p.y) || dist(p.x, p.y, this.world.pond.x, this.world.pond.y) < this.world.pond.r + 40) {
      p.inventory.fish += CONFIG.fishYield;
      this.stats.gathered++;
      p.gatherCooldown = CONFIG.gatherCooldownSec;
      this.sounds.pickup();
      spawnFloatText(this.floatTexts, p.x, p.y - 30, `+${CONFIG.fishYield} Fish`, '#7fb8d8');
      spawnParticles(this.particles, p.x, p.y, '#7fb8d8', 8, 80);
      this.updateHud(true);
      return;
    }

    // 3) Gather the nearest node: berry bush / fiber first, then chop.
    const node = nearestNode(this.world, p.x, p.y, CONFIG.gatherRange);
    if (node) {
      this.hitNode(node);
      p.gatherCooldown = CONFIG.gatherCooldownSec;
      return;
    }
    this.showMessage('Nothing to gather here. Move closer to a tree, rock or bush.', 2.5);
  }

  swing() {
    const p = this.player;
    // The swing goes where the player aimed, right now — the click must
    // read instantly, not wait for the facing to catch up over frames.
    const aimAngle = Math.atan2(this.input.aimY - p.y, this.input.aimX - p.x);
    p.angle = aimAngle;
    // Bow is ranged: a click looses an arrow instead of swinging.
    if (this.selectedWeapon === 'bow') {
      p.attackCooldown = CONFIG.weapons.bow.cooldown;
      this.fireArrow();
      return;
    }
    const stat = this.selectedWeapon ? CONFIG.weapons[this.selectedWeapon] : null;
    const range = stat ? stat.range : CONFIG.attackRange;
    const arc = stat ? stat.arc : CONFIG.attackArcRadians;
    p.attackCooldown = stat ? stat.cooldown : CONFIG.attackCooldownSec;
    p.swingAnim = 1;
    this.sounds.swing();
    // Power Strike: the next hit deals double damage + double knockback.
    let mult = 1;
    if (this.skills.power.armed) {
      mult = CONFIG.skills.power.mult;
      this.skills.power.armed = false;
      this.skills.power.armT = 0;
    }
    const baseDmg = stat ? stat.damage : CONFIG.axeDamage;
    const dmg = baseDmg * mult;

    // Wolves first: nearest wolf inside range and the aim arc.
    let bestWolf = null;
    let bestD = range;
    for (const w of this.wolves) {
      const d = dist(p.x, p.y, w.x, w.y);
      if (d > bestD) continue;
      const a = Math.atan2(w.y - p.y, w.x - p.x);
      let diff = Math.abs(a - aimAngle);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff < arc) { bestWolf = w; bestD = d; }
    }
    if (bestWolf) {
      bestWolf.health -= dmg;
      bestWolf.hurtFlash = 0.4;
      this.renderer.addShake(CONFIG.shakeOnChop);
      this.sounds.hit();
      this.feedback(mult > 1 ? 'large' : 'medium');
      spawnParticles(this.particles, bestWolf.x, bestWolf.y, '#ffb347', CONFIG.hitParticleCount + (mult > 1 ? 8 : 0));
      spawnFloatText(this.floatTexts, bestWolf.x, bestWolf.y - 26, mult > 1 ? `-${dmg}!` : `-${dmg}`, '#ffd166');
      // Knock the wolf back along the swing (axe hits harder, power
      // strikes double it).
      const kb = (this.selectedWeapon === 'axe' ? 40 : 26) * mult;
      bestWolf.x += Math.cos(p.angle) * kb;
      bestWolf.y += Math.sin(p.angle) * kb;
      return;
    }

    // Otherwise chop the nearest node in range.
    const node = nearestNode(this.world, p.x, p.y, CONFIG.chopRange);
    if (node) {
      this.hitNode(node);
      return;
    }
    // A whiff still shows the swing.
    spawnParticles(this.particles, p.x + Math.cos(p.angle) * 40, p.y + Math.sin(p.angle) * 40, 'rgba(255,255,255,0.5)', 3, 50);
  }

  hitNode(node) {
    const p = this.player;
    node.hp -= 1;
    if (node.hp <= 0) node.regrowAt = this.time + 90;
    this.renderer.addShake(CONFIG.shakeOnChop);
    this.sounds.chop();
    this.feedback('small');
    spawnParticles(this.particles, node.x, node.y - 10, '#d8cdb8', 8, 90);
    if (node.hp > 0) return;
    // Node exhausted: pay out its yield.
    if (node.kind === 'tree') {
      p.inventory.wood += CONFIG.treeWoodYield;
      this.stats.gathered += CONFIG.treeWoodYield;
      spawnFloatText(this.floatTexts, node.x, node.y - 30, `+${CONFIG.treeWoodYield} Wood`, '#e8b06a');
    } else if (node.kind === 'rock') {
      p.inventory.stone += CONFIG.rockStoneYield;
      this.stats.gathered += CONFIG.rockStoneYield;
      spawnFloatText(this.floatTexts, node.x, node.y - 30, `+${CONFIG.rockStoneYield} Stone`, '#c8ccd2');
    } else if (node.kind === 'bush') {
      const n = node.berries;
      p.inventory.berry += n;
      this.stats.gathered += n;
      spawnFloatText(this.floatTexts, node.x, node.y - 30, `+${n} Berry`, '#ff8a94');
      node.berries = 0;
    } else if (node.kind === 'fiber') {
      p.inventory.fiber += CONFIG.fiberYield;
      this.stats.gathered += CONFIG.fiberYield;
      spawnFloatText(this.floatTexts, node.x, node.y - 30, `+${CONFIG.fiberYield} Fiber`, '#d8e69a');
    }
    this.sounds.pickup();
    this.updateHud(true);
  }

  spawnNightWolves() {
    // Night spawn mix per day: the same total as wolvesPerNight, but
    // the kinds vary — wolves early, then skeletons, orcs, spiders.
    const kinds = CONFIG.nightSpawns[Math.min(this.day, CONFIG.nightSpawns.length - 1)];
    const count = kinds.length;
    const p = this.player;
    for (let i = 0; i < count; i++) {
      // Spawn at the island edge, off-screen, from a random direction —
      // clamped onto the island, never in the sea.
      const a = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.8;
      const spot = clampToIsland(this.world,
        p.x + Math.cos(a) * 620, p.y + Math.sin(a) * 620, 30);
      this.wolves.push(makeWolf(spot.x, spot.y, this.day, kinds[i]));
    }
    if (count > 0) this.sounds.growl();
  }

  // A monster died: count it toward its kill quest. Finishing a quest
  // heals +30 HP (a second wind) and shows it in the HUD — the win
  // condition (light the pyre) never changes.
  onMonsterSlain(w) {
    const q = this.quests.find((qq) => qq.kind === w.kind);
    if (!q) return;
    if (q.done) return;
    q.count++;
    if (w.meatDrop > 0) {
      this.showMessage(`${q.label} slain — it dropped meat. Cook it at a fire.`, 3);
    }
    if (q.count >= q.target) {
      q.done = true;
      const p = this.player;
      p.health = clamp(p.health + CONFIG.questRewardHp, 0, CONFIG.playerMaxHealth);
      this.sounds.dawnChime();
      spawnFloatText(this.floatTexts, p.x, p.y - 30, `Quest complete! +${CONFIG.questRewardHp} HP`, '#a8e6a1');
      this.showMessage(`Quest complete: ${q.label} — second wind, +${CONFIG.questRewardHp} HP!`, 4);
    }
    this.updateHud(true);
  }

  winGame() {
    this.state = 'won';
    this.sounds.winFanfare();
    this.sounds.stopCrackle();
    $('end-title').textContent = 'RESCUED AT DAWN';
    $('end-stats').textContent =
      `You survived ${this.day} day${this.day > 1 ? 's' : ''} on the Ember Isle — ` +
      `${this.stats.gathered} resources gathered, ${this.stats.crafted} things crafted, ` +
      `${this.wolvesSlain} monsters slain, ${this.mealsCooked} meals cooked. The skiff saw your pyre.`;
    $('end-screen').classList.remove('hidden');
  }

  loseGame() {
    this.state = 'lost';
    this.sounds.loseDrone();
    this.sounds.stopCrackle();
    $('end-title').textContent = 'THE ISLE CLAIMS YOU';
    $('end-stats').textContent =
      `You lasted ${this.day} day${this.day > 1 ? 's' : ''} — ${this.stats.gathered} resources gathered, ` +
      `${this.wolvesSlain} monsters slain. Press R to try again.`;
    $('end-screen').classList.remove('hidden');
  }

  // --- HUD ---

  clockText() {
    // 06:00 at cycle start; a full cycle is 24h of island time.
    const cycle = CONFIG.dayLengthSec + CONFIG.nightLengthSec;
    const hours = (6 + (this.cycleTime / cycle) * 24) % 24;
    const hh = Math.floor(hours);
    const mm = Math.floor((hours - hh) * 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  updateHud(force) {
    const p = this.player;
    const setBar = (id, v, max) => {
      const el = $(id);
      const pct = Math.round((v / max) * 100);
      if (el.style.width !== `${pct}%`) el.style.width = `${pct}%`;
      el.parentElement.title = `${pct}%`;
      // Warn at 25-30% (survival-crafting): pulse the row red long
      // before the bar empties — never an instant death.
      el.parentElement.parentElement.classList.toggle('low', v / max < 0.3);
    };
    setBar('hud-health-fill', p.health, CONFIG.playerMaxHealth);
    setBar('hud-hunger-fill', p.hunger, CONFIG.playerMaxHunger);
    setBar('hud-warmth-fill', p.warmth, CONFIG.playerMaxWarmth);
    $('hud-health-num').textContent = Math.ceil(p.health);
    $('hud-hunger-num').textContent = Math.ceil(p.hunger);
    $('hud-warmth-num').textContent = Math.ceil(p.warmth);
    $('hud-day').textContent = `Day ${this.day} / ${CONFIG.daysToWin}`;
    $('hud-clock').textContent = this.clockText() + (this.isNight ? '  Night' : '  Day');
    $('hud-clock').className = this.isNight ? 'night' : 'day';

    const pyre = this.structures.find((s) => s.kind === 'pyre');
    const fire = this.structures.find((s) => s.kind === 'campfire');
    let obj = 'Gather wood + stone, then press C to build a Campfire.';
    if (pyre && pyre.lit) obj = 'Pyre lit! Survive until dawn — rescue is coming.';
    else if (pyre) obj = 'Pyre built — light it with E (needs a torch) at night.';
    else if (fire && fire.lit) obj = 'Fire lit. Build the Signal Pyre (10 wood + 5 stone) to win.';
    else if (fire) obj = 'Campfire built — press E beside it with wood to light it.';
    else if (this.day >= CONFIG.daysToWin) obj = 'Final night — light the pyre or fall trying.';
    $('hud-objective').textContent = 'Goal: ' + obj;

    // Inventory bar: one chip per item with a count.
    const bar = $('inventory-bar');
    let html = '';
    for (const [key, info] of Object.entries(ITEM_INFO)) {
      const n = p.inventory[key] || 0;
      html += `<div class="inv-chip${n > 0 ? '' : ' empty'}" title="${info.name}"><span class="inv-dot" style="background:${info.color}"></span>${info.name} <b>${n}</b></div>`;
    }
    if (bar.dataset.html !== html) {
      bar.innerHTML = html;
      bar.dataset.html = html;
    }
    // Quest tracker: one SEPARATE progress bar per mission (fix 5) —
    // a thin bar under each quest line, filling with kills. Each bar
    // has its own colour (matching its dot) plus the count label, so
    // colour is never the only signal. Re-rendered only when the HTML
    // changes, like the inventory bar.
    const qlist = $('quest-list');
    const qcolors = { wolf: '#8a8f98', orc: '#6a8f5f', skeleton: '#e8e4d8', spider: '#8a6aa8' };
    let qhtml = '';
    for (const q of this.quests) {
      const pct = Math.round((q.count / q.target) * 100);
      const col = qcolors[q.kind] || '#888';
      qhtml += `<div class="quest-row${q.done ? ' done' : ''}"><span class="quest-dot" style="background:${col}"></span>` +
        `Slay ${q.target} ${q.label} <b>(${q.count}/${q.target})</b>${q.done ? ' ✓' : ''}</div>` +
        `<div class="quest-bar"><div class="quest-fill" style="width:${pct}%;background:${col}"></div></div>`;
    }
    if (qlist.dataset.html !== qhtml) {
      qlist.innerHTML = qhtml;
      qlist.dataset.html = qhtml;
    }
    // Weapon bar: 4 slots (Bow / Sword / Spear / Axe). Unowned = locked
    // and dark; owned = bright; selected = bright border + glow. The
    // state is shown by border/opacity only (no state text — the slot
    // is too narrow for icon + name + state).
    // Built ONCE; classes updated in place afterwards — re-rendering
    // innerHTML every frame would detach the slot under a player's
    // click (found by the fix-5 probe: Playwright could not click a
    // skill slot while its cooldown re-rendered the bar each frame).
    const wbar = $('weapon-bar');
    if (!wbar.dataset.built) {
      const wicons = { bow: '🏹', sword: '⚔️', spear: '🔱', axe: '🪓' };
      let whtml = '';
      for (const id of CONFIG.weaponOrder) {
        whtml += `<div class="wslot" data-weapon="${id}" title="${CONFIG.weapons[id].label}">` +
          `<span class="wslot-icon">${wicons[id]}</span><span class="wslot-name">${CONFIG.weapons[id].label}</span></div>`;
      }
      wbar.innerHTML = whtml;
      wbar.dataset.built = '1';
    }
    for (const id of CONFIG.weaponOrder) {
      const slot = wbar.querySelector(`[data-weapon="${id}"]`);
      const owned = (p.inventory[id] || 0) > 0;
      const sel = this.selectedWeapon === id;
      slot.classList.toggle('locked', !owned);
      slot.classList.toggle('selected', sel);
      slot.title = `${CONFIG.weapons[id].label}${owned ? (sel ? ' — selected' : ' — owned') : ' — not crafted yet'}`;
    }
    // Skill bar: 4 slots (Dash / Ember / Power / Iron Skin) with their
    // key labels. A slot on cooldown shows a dark overlay that shrinks
    // + the seconds left; the active skill (Iron Skin running, Power
    // armed) glows. Dash mirrors the player's own dash cooldown.
    // Built ONCE like the weapon bar (same detach reason); only the
    // overlay height, the seconds number and the classes update.
    const sbar = $('skill-bar');
    if (!sbar.dataset.built) {
      const sicons = { dash: '💨', ember: '🔥', power: '💥', iron: '🛡️' };
      const skeys = { dash: 'Shift', ember: 'Q', power: 'R', iron: 'F' };
      let shtml = '';
      for (const id of ['dash', 'ember', 'power', 'iron']) {
        const cfg = CONFIG.skills[id];
        shtml += `<div class="sslot" data-skill="${id}" title="${cfg.label} (${skeys[id]})">` +
          `<span class="sslot-icon">${sicons[id]}</span><span class="sslot-name">${cfg.short}</span>` +
          `<span class="sslot-key">${skeys[id]}</span>` +
          `<div class="cd-overlay"></div><span class="cd-num"></span></div>`;
      }
      sbar.innerHTML = shtml;
      sbar.dataset.built = '1';
    }
    for (const id of ['dash', 'ember', 'power', 'iron']) {
      const slot = sbar.querySelector(`[data-skill="${id}"]`);
      const sk = this.skills[id];
      const cfg = CONFIG.skills[id];
      const skeys = { dash: 'Shift', ember: 'Q', power: 'R', iron: 'F' };
      const active = (id === 'iron' && sk.active > 0) || (id === 'power' && sk.armed);
      slot.classList.toggle('cooling', sk.cd > 0);
      slot.classList.toggle('active', active);
      const pct = sk.cdMax > 0 ? Math.round((sk.cd / sk.cdMax) * 100) : 0;
      slot.querySelector('.cd-overlay').style.height = sk.cd > 0 ? `${pct}%` : '0%';
      slot.querySelector('.cd-num').textContent = sk.cd > 0 ? String(Math.ceil(sk.cd)) : '';
      slot.title = `${cfg.label} (${skeys[id]})${sk.cd > 0 ? ` — ${Math.ceil(sk.cd)}s cooldown` : ''}`;
    }
    // Sun/moon dial.
    const dial = $('hud-dial');
    const cycle = CONFIG.dayLengthSec + CONFIG.nightLengthSec;
    const frac = this.cycleTime / cycle;
    dial.style.setProperty('--dial-rot', `${frac * 360}deg`);
    dial.textContent = this.isNight ? '☾' : '☀';
  }

  // Perf + test hooks (read by the Playwright self-check).
  // renderMs is the measured cost of update+draw per frame — the honest
  // number for the 16.67 ms budget (frame dt also includes idle time
  // when the browser throttles rAF below 60 Hz).
  timeRender(fn) {
    const t0 = performance.now();
    fn();
    this.renderTimes.push(performance.now() - t0);
    if (this.renderTimes.length > 120) this.renderTimes.shift();
  }

  perfStats() {
    if (this.frameTimes.length === 0) return { avgMs: 0, maxMs: 0, frames: this.frameCount };
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    const renderAvg = this.renderTimes.length
      ? this.renderTimes.reduce((a, b) => a + b, 0) / this.renderTimes.length : 0;
    return { avgMs: avg, maxMs: Math.max(...this.frameTimes), frames: this.frameCount, renderAvgMs: renderAvg, renderMaxMs: this.renderTimes.length ? Math.max(...this.renderTimes) : 0 };
  }
}
