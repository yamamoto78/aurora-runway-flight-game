// Keyboard and mouse, translated into one control frame per step.
// Arrows/WASD fly, Shift/Ctrl (or +/−) work the throttle, the mouse drags
// the stick and the wheel trims power — every route feels the same.
import { clamp } from './config.js';

export function createInput(canvas) {
  const keys = new Set();
  const input = {
    keys, pitch: 0, roll: 0, throttleDelta: 0, brake: false,
    mouseSteer: null, pressed: new Set(), clicks: [],
  };
  const press = (code) => { if (!keys.has(code)) input.pressed.add(code); keys.add(code); };

  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    press(event.code);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  let dragging = null;
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * 1280;
    const y = (event.clientY - rect.top) / rect.height * 720;
    dragging = { x, y, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * 1280;
    const y = (event.clientY - rect.top) / rect.height * 720;
    const dx = x - dragging.x, dy = y - dragging.y;
    if (Math.hypot(dx, dy) > 6) dragging.moved = true;
    if (dragging.moved) {
      // Drag right to bank right, drag up to climb: the stick follows the hand.
      input.mouseSteer = { roll: clamp(dx / 190, -1, 1), pitch: clamp(-dy / 170, -1, 1) };
    }
  });
  const endDrag = (event) => {
    if (dragging && !dragging.moved) {
      const rect = canvas.getBoundingClientRect();
      input.clicks.push({
        x: (event.clientX - rect.left) / rect.width * 1280,
        y: (event.clientY - rect.top) / rect.height * 720,
      });
    }
    dragging = null; input.mouseSteer = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', () => { dragging = null; input.mouseSteer = null; });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    input.wheelThrottle = (input.wheelThrottle || 0) - Math.sign(event.deltaY) * 0.09;
  }, { passive: false });

  /** Fold held keys and mouse into this step's control frame. */
  input.poll = () => {
    const down = (...codes) => codes.some((c) => keys.has(c));
    input.pitch = (down('ArrowUp', 'KeyW') ? 1 : 0) - (down('ArrowDown', 'KeyS') ? 1 : 0);
    input.roll = (down('ArrowRight', 'KeyD') ? 1 : 0) - (down('ArrowLeft', 'KeyA') ? 1 : 0);
    if (input.mouseSteer) {
      input.pitch = input.mouseSteer.pitch;
      input.roll = input.mouseSteer.roll;
    }
    input.throttleDelta = (down('ShiftLeft', 'ShiftRight', 'Equal', 'NumpadAdd') ? 0.55 : 0)
      - (down('ControlLeft', 'ControlRight', 'Minus', 'NumpadSubtract') ? 0.55 : 0);
    if (input.wheelThrottle) {
      input.throttleDelta += input.wheelThrottle * 4;
      input.wheelThrottle = 0;
    }
    input.brake = down('Space');
    return input;
  };
  /** One-shot keys pressed since the last frame (toggles, menus). */
  input.takePressed = () => {
    const taken = new Set(input.pressed);
    input.pressed.clear();
    return taken;
  };
  input.takeClicks = () => input.clicks.splice(0);
  return input;
}
