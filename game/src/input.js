// Mouse and keyboard input for Girder Grove. The canvas reports pointer
// positions in world coordinates; the game decides what a click or a drag
// means for the selected tool. Keyboard shortcuts mirror the toolbar.
import { snapToGrid, nearestPoint } from './parts.js';

// Attach pointer handlers to the canvas. cb receives events:
//   down(pos), move(pos), up(pos), leave()
export function attachPointer(canvas, cb) {
  const toWorld = (e) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    cb.down(toWorld(e));
  });
  canvas.addEventListener('pointermove', (e) => {
    cb.move(toWorld(e));
  });
  canvas.addEventListener('pointerup', (e) => {
    cb.up(toWorld(e));
  });
  canvas.addEventListener('pointerleave', () => {
    cb.leave();
  });
  return { toWorld };
}

// Snap a pointer position to the build grid, preferring a nearby joint.
export function snapPosition(world, pos) {
  const near = nearestPoint(world, pos.x, pos.y, 18);
  if (near >= 0) {
    const p = world.points[near];
    return { x: p.x, y: p.y, joint: near };
  }
  return { x: snapToGrid(pos.x), y: snapToGrid(pos.y), joint: -1 };
}

// Keyboard shortcuts. onKey receives the action name.
export function attachKeyboard(onKey) {
  const toolKeys = { 1: 'beam', 2: 'plank', 3: 'wheel', 4: 'balloon', 5: 'rope', 6: 'erase' };
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (toolKeys[e.key]) {
      onKey({ action: 'tool', tool: toolKeys[e.key] });
      return;
    }
    if (e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      onKey({ action: 'test' });
      return;
    }
    if (e.key === 'r' || e.key === 'R') {
      onKey({ action: 'restart' });
      return;
    }
    if (e.key === 'Escape') {
      onKey({ action: 'cancel' });
    }
  });
}
