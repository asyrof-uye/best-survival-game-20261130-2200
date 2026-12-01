// Everything that moves: the survivor, the ash wolves, the drift-deer,
// plus particles and floating pickup text. Movement is path-based:
// each creature steers toward a moving target point with eased speed
// and turns toward its tangent — never a straight slide, never a teleport.
import { CONFIG } from './config.js';
import { clamp, damp, angleDelta, dist, angleTo, easeInOutCubic } from './random.js';
import { clampToIsland, inPond } from './world.js';

export function makePlayer(x, y) {
  return {
    x, y, vx: 0, vy: 0, angle: -Math.PI / 2, // facing up (north)
    radius: CONFIG.playerRadius,
    health: CONFIG.playerMaxHealth,
    hunger: CONFIG.playerMaxHunger,
    warmth: CONFIG.playerMaxWarmth,
    speed: CONFIG.playerSpeed,
    dashTime: 0, dashCooldown: 0, dashDirX: 0, dashDirY: 1,
    attackCooldown: 0, gatherCooldown: 0,
    swingAnim: 0, hurtFlash: 0, moving: false,
    // Ghost-trail entries left behind while dashing (motion-blur equivalent).
    trail: [],
  };
}

export function makeWolf(x, y, day, kind = 'wolf') {
  // One factory for every monster kind: each kind carries its own
  // stats from CONFIG.monsters, so behaviour differs per kind.
  const spec = CONFIG.monsters[kind] || CONFIG.monsters.wolf;
  return {
    x, y, vx: 0, vy: 0, angle: 0,
    kind,
    radius: 16,
    maxHealth: spec.health,
    health: spec.health,
    speed: spec.speed + spec.speedPerDay * (day - 1),
    lungeRange: spec.lungeRange,
    telegraphSec: spec.telegraphSec,
    lungeSpeed: spec.lungeSpeed,
    biteDamage: spec.biteDamage,
    biteCooldownSec: spec.biteCooldownSec,
    meatDrop: spec.meatDrop,
    state: 'stalk', // stalk -> telegraph -> lunge -> recover -> stalk
    stateTime: 0,
    stalkAngle: Math.random() * Math.PI * 2,
    biteCooldown: 0,
    hurtFlash: 0,
    // The wolf circles on a slowly drifting orbit, not a straight chase.
    orbitRadius: 190,
    orbitDir: Math.random() < 0.5 ? 1 : -1,
    targetX: x, targetY: y,
  };
}

export function makeDeer(x, y) {
  return {
    x, y, angle: 0, radius: 13, speed: 95,
    state: 'graze', stateTime: 2 + Math.random() * 4,
    targetX: x, targetY: y, fleeX: 0, fleeY: 0,
  };
}

// --- particles + floating text (juice that reads instantly) ---

export function spawnParticles(list, x, y, color, count, speed = 120) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.4 + Math.random() * 0.8);
    list.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30,
      life: 0.5 + Math.random() * 0.4, maxLife: 0.9,
      size: 2 + Math.random() * 4, color,
    });
  }
}

export function updateParticles(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life -= dt;
    if (p.life <= 0) { list.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 160 * dt;
    p.vx *= 1 - 2.4 * dt;
  }
}

export function spawnFloatText(list, x, y, text, color = '#ffe9b0') {
  list.push({ x, y, text, color, life: CONFIG.pickupFloatTextMs / 1000, maxLife: CONFIG.pickupFloatTextMs / 1000 });
}

export function updateFloatTexts(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const f = list[i];
    f.life -= dt;
    f.y -= 34 * dt;
    if (f.life <= 0) list.splice(i, 1);
  }
}

// --- player ---

export function updatePlayer(player, input, world, dt, isNight, raining, nearFire) {
  const cfg = CONFIG;
  player.attackCooldown = Math.max(0, player.attackCooldown - dt);
  player.gatherCooldown = Math.max(0, player.gatherCooldown - dt);
  player.dashCooldown = Math.max(0, player.dashCooldown - dt);
  player.hurtFlash = Math.max(0, player.hurtFlash - dt);
  player.swingAnim = Math.max(0, player.swingAnim - dt * 2.4);

  // Movement input: WASD / arrows. Diagonal movement is normalized.
  let mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let my = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  const mag = Math.hypot(mx, my);
  if (mag > 0) { mx /= mag; my /= mag; }
  player.moving = mag > 0;

  let speed = player.speed * (raining ? cfg.rainSlowFactor : 1);
  // Hunger slows you down (fix 6 — survival must be FELT): below 25
  // hunger you walk at 75%, starving at 60%. Dash is a burst and is
  // unaffected (it uses playerDashSpeed directly, below).
  if (player.hunger <= 0) speed *= cfg.hungerStarveFactor;
  else if (player.hunger < cfg.hungerSlowBelow) speed *= cfg.hungerSlowFactor;

  // Dash: a short eased burst along the current (or facing) direction,
  // leaving a fading ghost trail — the motion-blur equivalent.
  if (input.dash && player.dashCooldown <= 0 && player.dashTime <= 0) {
    player.dashTime = cfg.playerDashTimeSec;
    player.dashCooldown = cfg.playerDashCooldownSec;
    player.dashDirX = mag > 0 ? mx : Math.cos(player.angle);
    player.dashDirY = mag > 0 ? my : Math.sin(player.angle);
  }
  if (player.dashTime > 0) {
    player.dashTime -= dt;
    const t = 1 - Math.max(0, player.dashTime) / cfg.playerDashTimeSec;
    const eased = easeInOutCubic(Math.min(1, t));
    const ds = cfg.playerDashSpeed * (1 - eased * 0.55);
    player.x += player.dashDirX * ds * dt;
    player.y += player.dashDirY * ds * dt;
    player.trail.push({ x: player.x, y: player.y, life: cfg.ghostTrailMs / 1000 });
  } else {
    // Smooth acceleration toward the target velocity (no snaps).
    const tx = mx * speed;
    const ty = my * speed;
    player.vx = damp(player.vx, tx, 12, dt);
    player.vy = damp(player.vy, ty, 12, dt);
    player.x += player.vx * dt;
    player.y += player.vy * dt;
  }
  for (let i = player.trail.length - 1; i >= 0; i--) {
    player.trail[i].life -= dt;
    if (player.trail[i].life <= 0) player.trail.splice(i, 1);
  }

  // Face the mouse when aiming, otherwise face the walk direction.
  if (input.aimX !== null && input.aimY !== null) {
    const want = Math.atan2(input.aimY - player.y, input.aimX - player.x);
    player.angle += angleDelta(player.angle, want) * Math.min(1, 14 * dt);
  } else if (mag > 0) {
    const want = Math.atan2(my, mx);
    player.angle += angleDelta(player.angle, want) * Math.min(1, 10 * dt);
  }

  const clamped = clampToIsland(world, player.x, player.y, player.radius);
  player.x = clamped.x;
  player.y = clamped.y;

  // Hunger always drains; starvation eats health. Cold bites at night
  // away from firelight; firelight restores warmth. Rain makes you
  // WET (fix 6): warmth drains x1.5 in rain at night, and slowly even
  // by day in rain, unless you are near fire.
  const hungerRate = isNight ? cfg.hungerDrainPerSecNight : cfg.hungerDrainPerSec;
  player.hunger = clamp(player.hunger - hungerRate * dt, 0, cfg.playerMaxHunger);
  if (player.hunger <= 0) player.health -= cfg.starveHealthDrainPerSec * dt;
  if (isNight && !nearFire) {
    const wet = raining ? cfg.rainWetFactor : 1;
    player.warmth = clamp(player.warmth - cfg.warmthDrainPerSecNight * wet * dt, 0, cfg.playerMaxWarmth);
  } else if (!isNight && raining && !nearFire) {
    player.warmth = clamp(player.warmth - cfg.dayRainWarmthDrainPerSec * dt, 0, cfg.playerMaxWarmth);
  } else if (nearFire) {
    player.warmth = clamp(player.warmth + cfg.warmthRegenPerSecNearFire * dt, 0, cfg.playerMaxWarmth);
  }
  if (player.warmth <= 0) player.health -= cfg.starveHealthDrainPerSec * 0.8 * dt;
  player.health = clamp(player.health, 0, cfg.playerMaxHealth);
}

// --- wolves ---

export function updateWolf(wolf, player, dt, firesLit, time) {
  wolf.biteCooldown = Math.max(0, wolf.biteCooldown - dt);
  wolf.hurtFlash = Math.max(0, wolf.hurtFlash - dt);
  wolf.stateTime += dt;

  const d = dist(wolf.x, wolf.y, player.x, player.y);
  const inFirelight = firesLit.some((f) => dist(wolf.x, wolf.y, f.x, f.y) < CONFIG.wolfFearOfFireRadius);

  // Wolves fear lit fire: they circle outside it and never lunge from inside it.
  if (inFirelight && wolf.state !== 'recover') {
    wolf.state = 'stalk';
    wolf.stateTime = 0;
  }

  if (wolf.state === 'stalk') {
    if (wolf.kind === 'orc' || wolf.kind === 'skeleton') {
      // Orcs and skeletons chase straight at the player — no orbit.
      // The orc lumbers; the skeleton jerks side to side as it runs,
      // a stiff, rattling gait.
      steerToward(wolf, player.x, player.y, wolf.speed, dt);
      if (wolf.kind === 'skeleton') {
        const a = angleTo(wolf.x, wolf.y, player.x, player.y) + Math.PI / 2;
        const wob = Math.sin(time * 7 + wolf.x * 0.1) * 30;
        wolf.x += Math.cos(a) * wob * dt;
        wolf.y += Math.sin(a) * wob * dt;
      }
    } else {
      // Wolves and spiders circle the player on a drifting orbit,
      // closing slowly.
      wolf.stalkAngle += wolf.orbitDir * 0.55 * dt;
      wolf.orbitRadius = damp(wolf.orbitRadius, 150, 0.6, dt);
      const tx = player.x + Math.cos(wolf.stalkAngle) * wolf.orbitRadius;
      const ty = player.y + Math.sin(wolf.stalkAngle) * wolf.orbitRadius;
      steerToward(wolf, tx, ty, wolf.speed * 0.55, dt);
    }
    if (d < wolf.lungeRange && !inFirelight && wolf.stateTime > 1.2) {
      wolf.state = 'telegraph';
      wolf.stateTime = 0;
    }
  } else if (wolf.state === 'telegraph') {
    // Crouch, glow, then lunge — the player sees the danger coming.
    wolf.vx = damp(wolf.vx, 0, 8, dt);
    wolf.vy = damp(wolf.vy, 0, 8, dt);
    wolf.x += wolf.vx * dt;
    wolf.y += wolf.vy * dt;
    wolf.angle += angleDelta(wolf.angle, angleTo(wolf.x, wolf.y, player.x, player.y)) * Math.min(1, 10 * dt);
    if (wolf.stateTime > wolf.telegraphSec) {
      wolf.state = 'lunge';
      wolf.stateTime = 0;
      wolf.targetX = player.x;
      wolf.targetY = player.y;
    }
  } else if (wolf.state === 'lunge') {
    const a = angleTo(wolf.x, wolf.y, wolf.targetX, wolf.targetY);
    const t = Math.min(1, wolf.stateTime / 0.45);
    const sp = wolf.lungeSpeed * (1 - easeInOutCubic(t) * 0.5);
    wolf.x += Math.cos(a) * sp * dt;
    wolf.y += Math.sin(a) * sp * dt;
    wolf.angle = a;
    if (wolf.stateTime > 0.45 || d < 26) {
      wolf.state = 'recover';
      wolf.stateTime = 0;
    }
  } else {
    // recover: lope away a short distance, then stalk again.
    const away = angleTo(player.x, player.y, wolf.x, wolf.y);
    steerToward(wolf, wolf.x + Math.cos(away) * 120, wolf.y + Math.sin(away) * 120, wolf.speed * 0.5, dt);
    if (wolf.stateTime > 1.1) {
      wolf.state = 'stalk';
      wolf.stateTime = 0;
      wolf.stalkAngle = angleTo(player.x, player.y, wolf.x, wolf.y);
      wolf.orbitRadius = 210;
    }
  }
  wolf.x = clamp(wolf.x, 40, CONFIG.worldWidth - 40);
  wolf.y = clamp(wolf.y, 40, CONFIG.worldHeight - 40);
}

function steerToward(e, tx, ty, speed, dt) {
  const a = angleTo(e.x, e.y, tx, ty);
  // Turn smoothly toward the target, then ease speed along the tangent.
  e.angle += angleDelta(e.angle, a) * Math.min(1, 6 * dt);
  const wantVx = Math.cos(e.angle) * speed;
  const wantVy = Math.sin(e.angle) * speed;
  e.vx = damp(e.vx, wantVx, 6, dt);
  e.vy = damp(e.vy, wantVy, 6, dt);
  e.x += e.vx * dt;
  e.y += e.vy * dt;
}

// --- deer (harmless, flees; makes the island feel alive) ---

export function updateDeer(deer, player, world, dt) {
  deer.stateTime -= dt;
  const d = dist(deer.x, deer.y, player.x, player.y);
  if (deer.state === 'graze') {
    if (d < 130 || deer.stateTime <= 0) {
      deer.state = 'flee';
      deer.stateTime = 1.6 + Math.random() * 1.4;
      const a = angleTo(player.x, player.y, deer.x, deer.y);
      deer.fleeX = deer.x + Math.cos(a) * 320;
      deer.fleeY = deer.y + Math.sin(a) * 320;
    }
  } else {
    steerToward(deer, deer.fleeX, deer.fleeY, deer.speed * 1.5, dt);
    if (deer.stateTime <= 0) {
      deer.state = 'graze';
      deer.stateTime = 3 + Math.random() * 4;
    }
  }
  const c = clampToIsland(world, deer.x, deer.y, deer.radius);
  deer.x = c.x;
  deer.y = c.y;
}

export { inPond };
