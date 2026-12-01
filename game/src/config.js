// ASHLIGHT — every tuning value lives in this one file.
// Change a number here and the whole game retunes; no magic numbers
// are scattered through the other modules.
export const CONFIG = {
  // World + view — fix 6: OPEN WORLD. 2400x1800 read as a diorama
  // seen whole from above; 3400x2600 with five regions (forest NE,
  // meadow+pond NW, volcanic SE, rocky hill SW, beach ring) reads as a
  // world to explore. All layout is derived from these two numbers.
  worldWidth: 3400,
  worldHeight: 2600,
  viewWidth: 1280,
  viewHeight: 720,
  seed: 20261130,

  // Day / night rhythm (seconds). One full day is day + night.
  dayLengthSec: 75,
  nightLengthSec: 55,
  daysToWin: 5,
  dawnHour: 6, // clock shown in the HUD starts at 06:00

  // Player
  playerRadius: 18, // collision radius — NEVER change the draw scale here
  playerDrawScale: 2.2, // visual-only sprite scale (thumbnail readability) — fix 3: hero must read as a person at 300px; fix 6: 2.0 -> 2.2, +10% on screen, collision radius untouched
  wolfDrawScale: 2.7, // visual-only wolf scale (collision radius stays 16) — fix 3: wolves must read as animals, not pebbles; fix 7: 1.9 -> 2.7 — a wolf's back was ~40 units, ankle height next to the 114-unit hero; ~57 now, a real wolf's shoulder
  playerSpeed: 175,
  playerDashSpeed: 540,
  playerDashTimeSec: 0.16,
  playerDashCooldownSec: 1.1,
  playerMaxHealth: 100,
  playerMaxHunger: 100,
  playerMaxWarmth: 100,
  hungerDrainPerSec: 0.55, // day
  hungerDrainPerSecNight: 0.85,
  starveHealthDrainPerSec: 2.5, // while hunger is 0
  warmthDrainPerSecNight: 2.2, // at night, away from firelight
  warmthRegenPerSecNearFire: 14,
  // Rain makes you WET (fix 6, survival loop): warmth drains faster
  // in rain at night (x1.5) and slowly even by day (0.4/s) unless you
  // are near fire — weather is a survival threat, not just visuals.
  rainWetFactor: 1.5,
  dayRainWarmthDrainPerSec: 0.4,
  // Hunger slows you down (fix 6): below 25 hunger you move at 75%,
  // starving (0) at 60%. Dash is unaffected — it is a burst, not a walk.
  hungerSlowBelow: 25,
  hungerSlowFactor: 0.75,
  hungerStarveFactor: 0.6,
  fireWarmRadius: 190,
  torchWarmRadius: 120,
  gatherRange: 78,
  chopRange: 92,
  attackRange: 96,
  attackArcRadians: 1.1,
  attackCooldownSec: 0.38,
  gatherCooldownSec: 0.45,
  wolfBiteDamage: 9,
  wolfBiteCooldownSec: 1.1,
  spearDamage: 34,
  axeDamage: 12, // bare hands / uncrafted swing

  // TOOLS, not weapons (fix 6 — user correction 16:35 WIB). The tool
  // belt is a survival kit: each slot has a REAL use in the world.
  // Axe = chop (2 hits, +5 wood vs 3 hits / +3 bare-handed). Rod =
  // fish at the pond (cast, wait ~2.5s, +2 fish). Hoe = till a plot,
  // plant a berry, harvest +3 berries. Bow/Sword/Spear = HUNTING
  // tools (ranged / close / mid-range) — deer give meat, monsters can
  // still be fought, but their identity is hunting, not war. Damage
  // numbers are kept (they still hit), but the belt shows the USE.
  // Spear decision: KEPT as a hunting tool (mid-range hunt) — it is
  // the only long-reach melee hunt tool and the day shot stages it;
  // retiring it would leave a 4-slot belt with a hole in the middle.
  weapons: {
    bow: { damage: 16, range: 420, arc: 0.35, cooldown: 0.55, ranged: true, label: 'Bow', use: 'buru jauh', icon: '🏹' },
    sword: { damage: 20, range: 82, arc: 1.0, cooldown: 0.25, ranged: false, label: 'Sword', use: 'buru dekat', icon: '⚔️' },
    spear: { damage: 34, range: 112, arc: 0.9, cooldown: 0.45, ranged: false, label: 'Spear', use: 'buru sedang', icon: '🔱' },
    axe: { damage: 45, range: 96, arc: 1.5, cooldown: 0.7, ranged: false, label: 'Axe', use: 'tebang pohon', icon: '🪓' },
    rod: { damage: 0, range: 0, arc: 0, cooldown: 0, ranged: false, label: 'Rod', use: 'pancing di kolam', icon: '🎣' },
    hoe: { damage: 0, range: 0, arc: 0, cooldown: 0, ranged: false, label: 'Hoe', use: 'buat ladang', icon: '🌱' },
  },
  // Tool belt order (Tab cycles in this order): gather tools first,
  // then hunting tools. `weapons` keeps its name so swing()/probe
  // call sites do not change; rod/hoe have damage 0 and are never
  // swung — E is their use key.
  weaponOrder: ['bow', 'sword', 'spear', 'axe'],
  toolOrder: ['axe', 'rod', 'hoe', 'bow', 'sword', 'spear'],
  arrowSpeed: 700,
  arrowLifeSec: 0.6,
  // Hero skills (fix 5) — cooldowns only, no mana/energy resource.
  // Dash is the existing Shift dash, formalised here so the skill bar
  // can show its cooldown. R = Power Strike while playing; R = restart
  // on the won/lost screen (state-gated, never both at once).
  skills: {
    dash: { label: 'Dash', short: 'Dash', key: 'Shift', cd: 1.1 },
    ember: { label: 'Ember Throw', short: 'Ember', key: 'Q', cd: 8, damage: 14, burnDps: 3, burnSec: 3, speed: 550, life: 0.9 },
    power: { label: 'Power Strike', short: 'Power', key: 'R', cd: 10, mult: 2, armSec: 8 },
    iron: { label: 'Iron Skin', short: 'Iron', key: 'F', cd: 20, durSec: 4, reduction: 0.5 },
  },

  // Resources — node counts scale with the bigger open world (fix 6:
  // 2400x1800 -> 3400x2600, ~2x area) so density, not just size, grows.
  treeWoodYield: 3,
  axeWoodYield: 5, // chopping with the axe: more wood per tree
  treeHits: 3, // bare hands: 3 hits; axe: 2 hits (hitNode, game.js)
  rockStoneYield: 3,
  rockHits: 3,
  bushBerryYield: 2,
  fiberYield: 2,
  fishYield: 1, // hand-caught (legacy) — rod fishing gives fishRodYield
  fishRodYield: 2, // one cast with the rod
  fishWaitSec: 2.5, // seconds from cast to bite
  plotGrowSec: 20, // seconds per growth stage (sprout -> grown -> ready)
  plotHarvestYield: 3, // berries from one harvested plot
  counts: { trees: 100, rocks: 56, bushes: 40, fiberTufts: 48, deer: 4 },
  // Decorative-only props (visual density, NOT gatherable — no economy
  // change): flowers, mushrooms, driftwood, pebbles, shells.
  decor: { flowers: 64, mushrooms: 36, driftwood: 18, pebbles: 48, shells: 28 },
  grassTuftCount: 750, // was 480 — the bigger world needs denser ground
  grassPatchCount: 150, // was 110 — more ground-tone variation
  grassPatchDarkCount: 70, // darker patches, second ground tone

  // Crafting costs
  recipes: {
    campfire: { wood: 5, stone: 3 },
    torch: { wood: 2, fiber: 1 },
    bow: { wood: 3, fiber: 2 },
    sword: { wood: 2, stone: 3 },
    spear: { wood: 3, stone: 2 },
    axe: { wood: 4, stone: 2 },
    rod: { wood: 2, fiber: 2 },
    hoe: { wood: 2, stone: 2 },
    meal: { berry: 2, meat: 1 },
    pyre: { wood: 10, stone: 5 },
  },
  campfireFuelSec: 90,
  campfireFuelPerWoodSec: 30,
  campfireLightRadius: 230, // gameplay: wolf burn radius uses this * 0.8
  nightGlowRadius: 300, // visual-only light hole around a lit fire at night
  nightWideGlowRadius: 430, // soft wide halo around a lit fire at night
  nightDarknessAlpha: 0.55, // was 0.72 — night must stay dark, but readable
  playerLightRadius: 185, // visual-only light hole around the player
  torchLightRadius: 150,
  torchLightHoleRadius: 170, // visual-only torch hole (slightly wider)
  fireDamageToWolvesPerSec: 6, // wolves standing in firelight burn a little

  // Food
  berryHunger: 14,
  fishHunger: 18,
  mealHunger: 42,
  meatHungerRaw: 6,

  // Wolves — escalation per day (kept as the wolf's own stats; the
  // full monster table below holds every kind).
  wolvesPerNight: [0, 1, 2, 3, 4, 5], // index = day number (totals; see nightSpawns for the mix)
  wolfSpeed: 132,
  wolfSpeedPerDay: 9,
  wolfHealth: 60,
  wolfStalkRadius: 260,
  wolfLungeRange: 150,
  wolfLungeSpeed: 330,
  wolfLungeTelegraphSec: 0.55,
  wolfFearOfFireRadius: 150, // wolves will not enter this radius of a lit fire
  wolfMeatDrop: 2,

  // Monsters — every kind has its own silhouette, colour, HP, speed
  // and behaviour, so each reads instantly at thumbnail size:
  // wolf = fast + lunge, orc = slow + heavy smash, skeleton = fast
  // fragile swarmer, spider = slow orbit + long-telegraph lunge.
  monsters: {
    wolf: { health: 60, speed: 132, speedPerDay: 9, lungeRange: 150, telegraphSec: 0.55, lungeSpeed: 330, biteDamage: 9, biteCooldownSec: 1.1, meatDrop: 2, drawScale: 2.7 },
    orc: { health: 140, speed: 85, speedPerDay: 4, lungeRange: 110, telegraphSec: 0.8, lungeSpeed: 180, biteDamage: 18, biteCooldownSec: 1.6, meatDrop: 3, drawScale: 1.9 },
    skeleton: { health: 35, speed: 125, speedPerDay: 4, lungeRange: 130, telegraphSec: 0.35, lungeSpeed: 300, biteDamage: 6, biteCooldownSec: 0.7, meatDrop: 0, drawScale: 1.9 },
    spider: { health: 80, speed: 100, speedPerDay: 4, lungeRange: 170, telegraphSec: 0.85, lungeSpeed: 300, biteDamage: 12, biteCooldownSec: 1.3, meatDrop: 2, drawScale: 2.6 },
  },
  // Night spawn mix per day (index = day). Totals match wolvesPerNight.
  nightSpawns: [
    [],
    ['wolf'],
    ['wolf', 'wolf'],
    ['wolf', 'wolf', 'skeleton'],
    ['wolf', 'orc', 'skeleton', 'wolf'],
    ['wolf', 'orc', 'skeleton', 'skeleton', 'spider'],
  ],
  // Kill quests: slay N of a kind for a +30 HP second wind. The win
  // condition is unchanged (light the pyre, survive to dawn).
  quests: [
    { kind: 'wolf', target: 5, label: 'Ash Wolves' },
    { kind: 'orc', target: 3, label: 'Orcs' },
    { kind: 'skeleton', target: 2, label: 'Skeletons' },
    { kind: 'spider', target: 2, label: 'Ash Spiders' },
  ],
  questRewardHp: 30,

  // Weather
  rainChancePerDayFrom: 3, // rain squalls from day 3 on
  rainSlowFactor: 0.88,
  lightningEverySecNight: 9,
  lightningFlashDecayPerSec: 1.6, // was 2.2 — flash must survive long enough to read

  // Fireflies / ash motes (visual only)
  moteCount: 160, // was 90 — night frames need more lit points
  moteSizeMax: 3.0,

  // Camera + feel
  cameraDamping: 5.2, // higher = snappier follow
  cameraLead: 0.22, // fraction of velocity added as look-ahead
  shakeOnBite: 7,
  shakeOnChop: 2,

  // Juice
  pickupFloatTextMs: 900,
  ghostTrailMs: 180,
  hitParticleCount: 10,
};

// Costs shown in the crafting panel, in display order.
// Tools are grouped together (bow / sword / spear / axe / rod / hoe).
export const RECIPE_ORDER = ['campfire', 'torch', 'bow', 'sword', 'spear', 'axe', 'rod', 'hoe', 'meal', 'pyre'];

export const RECIPE_INFO = {
  campfire: { name: 'Campfire', desc: 'Warmth + light. Wolves keep their distance.', icon: 'fire' },
  torch: { name: 'Torch', desc: 'Carry light with you. Warms you a little.', icon: 'torch' },
  bow: { name: 'Bow', desc: 'Hunt deer from afar — arrows fly far.', icon: 'bow', weapon: true },
  sword: { name: 'Sword', desc: 'Hunt up close — fast slashes.', icon: 'sword', weapon: true },
  spear: { name: 'Spear', desc: 'Hunt at mid range — long reach.', icon: 'spear', weapon: true },
  axe: { name: 'Axe', desc: 'Chop trees: 2 hits, +5 wood (bare hands: 3 hits, +3).', icon: 'axe', weapon: true },
  rod: { name: 'Fishing Rod', desc: 'Cast at the pond (E) — wait for the bite, +2 Fish.', icon: 'rod', weapon: true },
  hoe: { name: 'Hoe', desc: 'Till a plot (E), plant a berry, harvest +3 berries.', icon: 'hoe', weapon: true },
  meal: { name: 'Cooked Meal', desc: 'Needs a lit campfire nearby. Restores 42 hunger.', icon: 'meal' },
  pyre: { name: 'Signal Pyre', desc: 'Light it with a torch on any night to win.', icon: 'pyre' },
};

// Starting inventory (deliberately empty: everything is earned).
export function freshInventory() {
  return { wood: 0, stone: 0, fiber: 0, berry: 0, fish: 0, meat: 0, torch: 0, bow: 0, sword: 0, spear: 0, axe: 0, rod: 0, hoe: 0, meal: 0 };
}

export const ITEM_INFO = {
  wood: { name: 'Wood', color: '#b07a3e' },
  stone: { name: 'Stone', color: '#9aa3ad' },
  fiber: { name: 'Fiber', color: '#c9d47a' },
  berry: { name: 'Berry', color: '#e5484d' },
  fish: { name: 'Fish', color: '#7fb8d8' },
  meat: { name: 'Meat', color: '#d88a7a' },
  torch: { name: 'Torch', color: '#ffb347' },
  bow: { name: 'Bow', color: '#c9a86a' },
  sword: { name: 'Sword', color: '#d8d8dc' },
  spear: { name: 'Spear', color: '#d8cdb8' },
  axe: { name: 'Axe', color: '#b07a3e' },
  rod: { name: 'Rod', color: '#8a6a4a' },
  hoe: { name: 'Hoe', color: '#7a8a5a' },
  meal: { name: 'Meal', color: '#f2c14e' },
};
