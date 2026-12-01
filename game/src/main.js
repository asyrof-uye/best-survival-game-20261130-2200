// ASHLIGHT boot: creates the game, wires the test hooks the Playwright
// self-check reads, and applies ?shot= staging when asked.
// No network, no build step: index.html loads this module directly.
import { Game } from './game.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game-canvas');
const game = new Game(canvas);

// Test + screenshot hooks. The game is fully playable without them;
// they only expose state so an automated check can prove it responds.
window.__game = game;
window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => window.__errors.push('rejection: ' + String(e.reason)));

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  // Let the first frames render, then stage the shot.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const ok = applyShot(game, shot);
    window.__shotApplied = ok;
    document.title = `ASHLIGHT — shot:${shot}`;
  }));
}
// Silhouette test (?silhouette=1): black shapes on white, for the
// character test (a stranger must name the hero from the silhouette).
if (params.get('silhouette') === '1') {
  game.renderer.setSilhouette(true);
}
