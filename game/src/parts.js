// Part factories for Girder Grove. Every buildable thing is a small assembly
// of physics points and constraints, so the engine treats a bridge, a wheel
// and a balloon the same way: points that move, constraints that hold.
import { addPoint, addConstraint, pointDistance } from './physics.js';

export const GRID = 20; // placement snap, pixels
export const PART_KINDS = ['beam', 'plank', 'wheel', 'balloon', 'rope', 'erase'];

let nextPartId = 1;

export function resetPartIds() {
  nextPartId = 1;
}

function makePart(kind, points, constraints, meta = {}) {
  return { id: nextPartId++, kind, points, constraints, meta };
}

// A beam or plank between two existing joints (anchors, beam ends, crate
// corners). The joints are shared: erasing one beam leaves the joint for
// the beams still attached to it.
export function beamBetween(world, aId, bId, kind = 'beam') {
  const c = addConstraint(world, aId, bId, kind);
  const a = world.points[aId];
  const b = world.points[bId];
  return makePart(kind, [aId, bId], [c], { ax: a.x, ay: a.y, bx: b.x, by: b.y });
}

// A wooden beam between two points: two joints and one stiff constraint.
export function createBeam(world, ax, ay, bx, by, pinnedA = false, pinnedB = false) {
  const a = addPoint(world, ax, ay, { r: 3, pinned: pinnedA });
  const b = addPoint(world, bx, by, { r: 3, pinned: pinnedB });
  const c = addConstraint(world, a, b, 'beam');
  return makePart('beam', [a, b], [c], { ax, ay, bx, by });
}

// A plank: like a beam but wider on screen and a little harder to snap.
export function createPlank(world, ax, ay, bx, by, pinnedA = false, pinnedB = false) {
  const a = addPoint(world, ax, ay, { r: 3, pinned: pinnedA });
  const b = addPoint(world, bx, by, { r: 3, pinned: pinnedB });
  const c = addConstraint(world, a, b, 'plank');
  return makePart('plank', [a, b], [c], { ax, ay, bx, by });
}

// A wheel: a centre that rolls plus a ring of rim joints held by spokes.
// It is free: place it anywhere and it rolls away on its own.
export function createWheel(world, x, y) {
  const center = addPoint(world, x, y, { r: 15 });
  const rim = [];
  const cons = [];
  const RIM = 6;
  for (let i = 0; i < RIM; i++) {
    const ang = (i / RIM) * Math.PI * 2;
    rim.push(addPoint(world, x + Math.cos(ang) * 13, y + Math.sin(ang) * 13, { r: 3 }));
  }
  for (let i = 0; i < RIM; i++) {
    cons.push(addConstraint(world, rim[i], rim[(i + 1) % RIM], 'spoke'));
    cons.push(addConstraint(world, center, rim[i], 'spoke'));
  }
  return makePart('wheel', [center, ...rim], cons, { x, y });
}

// A balloon: a lifting point tied by a rope to an existing joint. The lift
// pulls the whole structure up; too many balloons and it flies away.
export function createBalloon(world, attachId) {
  const at = world.points[attachId];
  const top = addPoint(world, at.x, at.y - 46, { r: 6, lift: 0.95 });
  const rope = addConstraint(world, attachId, top, 'rope');
  return makePart('balloon', [top], [rope], { attach: attachId });
}

// A rope between two existing joints. It pulls but never pushes, and it
// almost never snaps.
export function createRope(world, aId, bId) {
  const c = addConstraint(world, aId, bId, 'rope');
  return makePart('rope', [aId, bId], [c], {});
}

// The test cart: a chassis on two driven wheels. Built by the game, not by
// the player, when a test run starts.
export function createCart(world, x, y) {
  const back = addPoint(world, x, y, { r: 4 });
  const front = addPoint(world, x + 44, y, { r: 4 });
  const top = addPoint(world, x + 22, y - 16, { r: 4 });
  // Wheels hang well below the chassis: the chassis rides 24 px above the
  // wheel centres, so even when the cart pitches on landing its belly
  // cannot touch the ground and drag.
  const wb = addPoint(world, x + 4, y + 24, { r: 14 });
  const wf = addPoint(world, x + 40, y + 24, { r: 14 });
  const cons = [
    addConstraint(world, back, front, 'chassis'),
    addConstraint(world, back, top, 'chassis'),
    addConstraint(world, front, top, 'chassis'),
    // Each wheel hangs from TWO chassis joints, so the wheel and the
    // chassis form a rigid triangle: the wheel cannot swing fore or aft
    // on a single strut like a pendulum, which used to tilt the struts
    // flat, drop the chassis onto the ground and turn the cart into a
    // sled dragging its belly.
    addConstraint(world, back, wb, 'strut'),
    addConstraint(world, top, wb, 'strut'),
    addConstraint(world, front, wf, 'strut'),
    addConstraint(world, top, wf, 'strut'),
  ];
  const cart = { body: [back, front, top], wheels: [wb, wf] };
  world.cart = cart;
  return makePart('cart', [back, front, top, wb, wf], cons, { x, y });
}

// A crate: four corner joints with edge and diagonal constraints. Heavy
// crates pull harder on whatever holds them.
export function createCrate(world, x, y, size = 34, heavy = false) {
  const h = size / 2;
  const ids = [
    addPoint(world, x - h, y - h, { r: 4 }),
    addPoint(world, x + h, y - h, { r: 4 }),
    addPoint(world, x + h, y + h, { r: 4 }),
    addPoint(world, x - h, y + h, { r: 4 }),
  ];
  const cons = [
    addConstraint(world, ids[0], ids[1], 'strut'),
    addConstraint(world, ids[1], ids[2], 'strut'),
    addConstraint(world, ids[2], ids[3], 'strut'),
    addConstraint(world, ids[3], ids[0], 'strut'),
    addConstraint(world, ids[0], ids[2], 'strut'),
  ];
  const crate = { points: ids, heavy, size };
  world.crate = crate;
  return makePart('crate', ids, cons, { x, y, size, heavy });
}

// Remove a part: its constraints snap away and its points are marked dead.
// Points shared with other parts stay alive when another part still uses them.
export function removePart(world, part, allParts) {
  for (const cid of part.constraints) world.constraints[cid].dead = true;
  for (const pid of part.points) {
    const stillUsed = allParts.some(
      (other) => other !== part && !other.removed && other.points.includes(pid),
    );
    if (!stillUsed) world.points[pid].dead = true;
  }
  part.removed = true;
}

// Nearest live joint within maxDist of (x, y), for snapping and attaching.
export function nearestPoint(world, x, y, maxDist = 16) {
  let best = -1;
  let bestD = maxDist;
  world.points.forEach((p, i) => {
    if (p.dead) return;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

// Nearest part whose any joint is within maxDist of (x, y), for the eraser.
export function partAt(world, parts, x, y, maxDist = 18) {
  let best = null;
  let bestD = maxDist;
  for (const part of parts) {
    if (part.removed || part.kind === 'cart' || part.kind === 'crate') continue;
    for (const pid of part.points) {
      const p = world.points[pid];
      if (p.dead) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) {
        bestD = d;
        best = part;
      }
    }
    // Beams and planks are long: also test distance to the segment itself.
    if ((part.kind === 'beam' || part.kind === 'plank') && part.points.length === 2) {
      const a = world.points[part.points[0]];
      const b = world.points[part.points[1]];
      const d = distanceToSegment(x, y, a.x, a.y, b.x, b.y);
      if (d < bestD) {
        bestD = d;
        best = part;
      }
    }
  }
  return best;
}

export function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function snapToGrid(v) {
  return Math.round(v / GRID) * GRID;
}

// Length of a beam/plank part right now (its two joints may have moved).
export function partLength(world, part) {
  if (part.points.length < 2) return 0;
  return pointDistance(world, part.points[0], part.points[1]);
}
