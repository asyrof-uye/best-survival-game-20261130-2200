// Keyboard + mouse, in one place. The game reads this state; render
// and game logic never touch DOM events directly.
export function createInput(canvas) {
  const input = {
    up: false, down: false, left: false, right: false,
    dash: false, // Shift — edge-triggered, consumed by the game loop
    attack: false, // mouse click — edge-triggered
    interact: false, // E — edge-triggered
    craftToggle: false, // C — edge-triggered
    eatSlot: 0, // 1/2/3 — edge-triggered
    pauseToggle: false, // P
    muteToggle: false, // M
    restart: false, // R — restart on won/lost; Power Strike while playing (state-gated)
    skillEmber: false, // Q — Ember Throw, edge-triggered
    skillPower: false, // R — Power Strike while playing, edge-triggered
    skillIron: false, // F — Iron Skin, edge-triggered
    weaponCycle: false, // Tab — cycle to the next owned weapon, edge-triggered
    aimX: null, aimY: null, // world coordinates of the mouse
    mouseX: 0, mouseY: 0, // screen coordinates of the mouse
    anyKey: false,
  };

  const keyMap = {
    KeyW: 'up', ArrowUp: 'up',
    KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
  };

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    input.anyKey = true;
    const dir = keyMap[e.code];
    if (dir) { input[dir] = true; e.preventDefault(); return; }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.dash = true;
    if (e.code === 'KeyE') input.interact = true;
    if (e.code === 'KeyC') input.craftToggle = true;
    if (e.code === 'KeyP') input.pauseToggle = true;
    if (e.code === 'KeyM') input.muteToggle = true;
    if (e.code === 'KeyR') { input.restart = true; input.skillPower = true; }
    if (e.code === 'KeyQ') input.skillEmber = true;
    if (e.code === 'KeyF') input.skillIron = true;
    if (e.code === 'Tab') { input.weaponCycle = true; e.preventDefault(); }
    if (e.code === 'Digit1') input.eatSlot = 1;
    if (e.code === 'Digit2') input.eatSlot = 2;
    if (e.code === 'Digit3') input.eatSlot = 3;
    if (e.code === 'Enter' || e.code === 'Space') input.anyKey = true;
  });
  window.addEventListener('keyup', (e) => {
    const dir = keyMap[e.code];
    if (dir) input[dir] = false;
  });
  window.addEventListener('blur', () => {
    input.up = input.down = input.left = input.right = false;
  });

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouseX = e.clientX - r.left;
    input.mouseY = e.clientY - r.top;
  });
  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) input.attack = true;
    input.anyKey = true;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return input;
}

// Called once per frame after the game has read the edge triggers.
export function consumeEdges(input) {
  input.dash = false;
  input.attack = false;
  input.interact = false;
  input.craftToggle = false;
  input.eatSlot = 0;
  input.pauseToggle = false;
  input.muteToggle = false;
  input.restart = false;
  input.skillEmber = false;
  input.skillPower = false;
  input.skillIron = false;
  input.weaponCycle = false;
  input.anyKey = false;
}
