// Skylark Ridge Run — input. One job: keyboard and mouse, turned into one
// clean control state the flight model reads every frame.

/** Create an input state bound to the window. Call attach() once. */
export function createInput() {
  const keys = new Set();
  const state = {
    pitch: 0, // -1 (nose down) .. +1 (nose up)
    bank: 0, // -1 (left) .. +1 (right)
    throttle: 0, // -1 (slower) .. +1 (faster)
    boost: false,
    mouseSteer: false,
    mouseX: 0.5, // 0..1 across the screen
    mouseY: 0.5, // 0..1 down the screen
    anyKey: false,
  };

  let attached = false;
  function attach() {
    if (attached) return;
    attached = true;
    window.addEventListener('keydown', (event) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) {
        event.preventDefault();
      }
      keys.add(event.key.toLowerCase());
      state.anyKey = true;
    });
    window.addEventListener('keyup', (event) => {
      keys.delete(event.key.toLowerCase());
    });
    window.addEventListener('blur', () => keys.clear());
    window.addEventListener('pointermove', (event) => {
      state.mouseX = event.clientX / window.innerWidth;
      state.mouseY = event.clientY / window.innerHeight;
      state.mouseSteer = true;
    });
    window.addEventListener('pointerdown', (event) => {
      state.mouseX = event.clientX / window.innerWidth;
      state.mouseY = event.clientY / window.innerHeight;
      state.mouseSteer = true;
      state.boost = true;
      state.anyKey = true;
    });
    window.addEventListener('pointerup', () => {
      state.boost = false;
    });
  }

  /** Recompute pitch/bank/throttle from the keys held this frame. */
  function poll() {
    const up = keys.has('arrowup') || keys.has('w');
    const down = keys.has('arrowdown') || keys.has('s');
    const left = keys.has('arrowleft') || keys.has('a');
    const right = keys.has('arrowright') || keys.has('d');
    const faster = keys.has('shift') || keys.has('e');
    const slower = keys.has('control') || keys.has('q');

    state.pitch = (up ? 1 : 0) - (down ? 1 : 0);
    state.bank = (right ? 1 : 0) - (left ? 1 : 0);
    state.throttle = (faster ? 1 : 0) - (slower ? 1 : 0);

    // Mouse steering blends in gently when the pointer has moved recently
    // and no arrow key is steering that axis.
    if (state.mouseSteer) {
      if (state.pitch === 0) state.pitch = (0.5 - state.mouseY) * 1.6;
      if (state.bank === 0) state.bank = (state.mouseX - 0.5) * 1.8;
    }
    state.pitch = Math.max(-1, Math.min(1, state.pitch));
    state.bank = Math.max(-1, Math.min(1, state.bank));
    return state;
  }

  function pressed(key) {
    return keys.has(key.toLowerCase());
  }

  return { state, attach, poll, pressed, keys };
}
