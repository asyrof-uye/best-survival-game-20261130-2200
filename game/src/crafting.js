// Crafting + inventory: every recipe, its cost, and whether it can be
// made right now. Gathering leads to crafting that answers a danger:
// fire answers cold and wolves, spear answers wolves, meal answers hunger,
// pyre answers the whole game.
import { CONFIG, RECIPE_ORDER, RECIPE_INFO } from './config.js';

export function canCraft(inv, recipeId, nearLitFire) {
  const cost = CONFIG.recipes[recipeId];
  if (!cost) return { ok: false, reason: 'Unknown recipe.' };
  // Tools are one per player: a second copy is a wasted craft.
  if (CONFIG.toolOrder.includes(recipeId) && (inv[recipeId] || 0) > 0) {
    return { ok: false, reason: 'Owned.' };
  }
  for (const [item, n] of Object.entries(cost)) {
    if ((inv[item] || 0) < n) return { ok: false, reason: `Need ${n} ${item}.` };
  }
  if (recipeId === 'meal' && !nearLitFire) {
    return { ok: false, reason: 'Cook at a lit campfire.' };
  }
  return { ok: true, reason: '' };
}

export function craft(inv, recipeId, nearLitFire) {
  const check = canCraft(inv, recipeId, nearLitFire);
  if (!check.ok) return check;
  const cost = CONFIG.recipes[recipeId];
  for (const [item, n] of Object.entries(cost)) inv[item] -= n;
  if (recipeId === 'campfire' || recipeId === 'pyre') {
    // Structures are placed in the world by game.js, not the inventory.
    return { ok: true, reason: '', placed: recipeId };
  }
  inv[recipeId] = (inv[recipeId] || 0) + 1;
  return { ok: true, reason: '', placed: null };
}

export function recipeList(inv, nearLitFire) {
  return RECIPE_ORDER.map((id) => {
    const info = RECIPE_INFO[id];
    const check = canCraft(inv, id, nearLitFire);
    return { id, ...info, cost: CONFIG.recipes[id], ...check };
  });
}

// Eating: keys 1-3. Returns the hunger restored (0 = nothing to eat).
export function eatItem(inv, slot) {
  if (slot === 1 && inv.berry > 0) { inv.berry--; return CONFIG.berryHunger; }
  if (slot === 2 && inv.meal > 0) { inv.meal--; return CONFIG.mealHunger; }
  if (slot === 3 && inv.fish > 0) { inv.fish--; return CONFIG.fishHunger; }
  return 0;
}

export function inventoryTotal(inv) {
  return Object.values(inv).reduce((a, b) => a + b, 0);
}
