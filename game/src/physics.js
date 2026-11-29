// A tiny Verlet point-and-constraint physics engine, written for Girder Grove.
// Points carry position and previous position (velocity is implicit); distance
// constraints hold structures together and can snap under strain; circles
// (wheels, crate corners) collide with the ground segments. One fixed step is
// 1/60 s, so the same inputs always replay the same motion.
import { makeRng } from './random.js';

export const GRAVITY = 0.35;
export const STEP = 1 / 60;

// How far a constraint may stretch past its rest length before it snaps.
const BREAK_STRAIN = {
  beam: 0.22,
  plank: 0.3,
  strut: 0.25,
  spoke: 0.35,
  rope: 0.9,
  chassis: 0.35,
};

export function createWorld(seed = 1) {
  return {
    seed,
    rng: makeRng(seed),
    points: [], // {x,y,px,py,pinned,r,lift,dead}
    constraints: [], // {a,b,rest,kind,dead}
    ground: [], // {x1,y1,x2,y2} static segments
    particles: [], // {x,y,vx,vy,life,color,size}
    events: [], // per-step events: {type:'break'|'splash'|'land', ...}
    time: 0, // steps simulated
    breaks: 0, // total snapped constraints
    cart: null, // {body:[ids], wheels:[ids]} when a cart exists
    crate: null, // {points:[ids]} when a crate exists
  };
}

// Add a point. r is its collision radius (0 = a bare joint). lift is an
// upward acceleration for balloons (negative gravity). Returns the point id.
export function addPoint(world, x, y, opts = {}) {
  const id = world.points.length;
  world.points.push({
    x,
    y,
    px: x,
    py: y,
    pinned: !!opts.pinned,
    r: opts.r ?? 0,
    lift: opts.lift ?? 0,
    dead: false,
  });
  return id;
}

// Add a distance constraint between two points. kind picks its snap strain.
// Beams and planks also carry a stress meter: contacts load them, and the
// load stays in the beam until it is unloaded, so a bridge that holds a
// cart for too long snaps even though no single step strains it far.
export function addConstraint(world, a, b, kind = 'beam') {
  const pa = world.points[a];
  const pb = world.points[b];
  const rest = Math.hypot(pb.x - pa.x, pb.y - pa.y);
  const id = world.constraints.length;
  world.constraints.push({ a, b, rest, kind, dead: false, stress: 0 });
  return id;
}

export function pointOf(world, id) {
  return world.points[id];
}

// Distance between two points right now.
export function pointDistance(world, a, b) {
  const pa = world.points[a];
  const pb = world.points[b];
  return Math.hypot(pb.x - pa.x, pb.y - pa.y);
}

// Snap a constraint: mark it dead, record the event and throw debris.
function breakConstraint(world, c) {
  if (c.dead) return;
  c.dead = true;
  world.breaks += 1;
  const pa = world.points[c.a];
  const pb = world.points[c.b];
  world.events.push({ type: 'break', x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2, kind: c.kind });
  spawnDebris(world, (pa.x + pb.x) / 2, (pa.y + pb.y) / 2, c.kind);
}

// How much sustained load a beam or plank takes before it snaps. A plank
// is the stronger piece; a beam is the cheap one.
const STRESS_LIMIT = { beam: 40, plank: 70 };

function solveConstraint(world, c) {
  const pa = world.points[c.a];
  const pb = world.points[c.b];
  if (pa.dead || pb.dead) return;
  let dx = pb.x - pa.x;
  let dy = pb.y - pa.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return;
  // A rope only pulls when stretched; it never pushes.
  if (c.kind === 'rope' && dist <= c.rest) return;
  const strain = Math.abs(dist - c.rest) / c.rest;
  const limit = BREAK_STRAIN[c.kind] ?? 0.25;
  // Only tension snaps a constraint: a beam or strut under compression is
  // just pushed back to length by the solver. Counting compression as a
  // break makes every landing snap the cart's struts — the wheels stop on
  // the ground while the chassis still carries its falling speed.
  if (dist > c.rest && strain > limit) {
    breakConstraint(world, c);
    return;
  }
  const diff = (dist - c.rest) / dist;
  const wa = pa.pinned ? 0 : 1;
  const wb = pb.pinned ? 0 : 1;
  const sum = wa + wb;
  if (sum === 0) return;
  const ox = (dx * diff * wa) / sum;
  const oy = (dy * diff * wa) / sum;
  pa.x += ox;
  pa.y += oy;
  pb.x -= (dx * diff * wb) / sum;
  pb.y -= (dy * diff * wb) / sum;
}

function collidePointGround(world, p) {
  for (const g of world.ground) {
    const dx = g.x2 - g.x1;
    const dy = g.y2 - g.y1;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) continue;
    let t = ((p.x - g.x1) * dx + (p.y - g.y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = g.x1 + t * dx;
    const cy = g.y1 + t * dy;
    let nx = p.x - cx;
    let ny = p.y - cy;
    const d = Math.hypot(nx, ny);
    const minDist = p.r;
    if (d < minDist) {
      if (d === 0) {
        nx = 0;
        ny = -1;
      } else {
        nx /= d;
        ny /= d;
      }
      p.x = cx + nx * minDist;
      p.y = cy + ny * minDist;
      // Kill the velocity component into the ground, keep the rest (friction).
      const vx = p.x - p.px;
      const vy = p.y - p.py;
      const vn = vx * nx + vy * ny;
      if (vn < 0) {
        p.px = p.x - (vx - vn * nx) * 0.94;
        p.py = p.y - (vy - vn * ny) * 0.94;
      }
    }
  }
}

function collidePointSegments(world) {
  // Wheels, crate corners and cart joints (r >= 4) can rest on beams, planks
  // and struts: a beam is a solid segment, not just a line. Part of the push
  // goes into the segment's own endpoints, so a heavy cart really loads the
  // bridge it drives over — and a weak bridge sags until it snaps.
  for (let pi = 0; pi < world.points.length; pi++) {
    const p = world.points[pi];
    if (p.dead || p.r < 4) continue;
    for (const c of world.constraints) {
      if (c.dead) continue;
      if (c.kind !== 'beam' && c.kind !== 'plank' && c.kind !== 'strut') continue;
      const a = world.points[c.a];
      const b = world.points[c.b];
      if (a.dead || b.dead) continue;
      // A point never collides with a segment it is an endpoint of: that
      // is its own strut or edge, and pushing against it injects energy.
      if (c.a === pi || c.b === pi) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      if (len2 === 0) continue;
      let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const cx = a.x + t * dx;
      const cy = a.y + t * dy;
      let nx = p.x - cx;
      let ny = p.y - cy;
      const d = Math.hypot(nx, ny);
      if (d < p.r) {
        if (d === 0) {
          nx = 0;
          ny = -1;
        } else {
          nx /= d;
          ny /= d;
        }
        const push = p.r - d;
        p.x = cx + nx * p.r;
        p.y = cy + ny * p.r;
        // A heavy wheel resting on a beam loads it: the load goes into the
        // beam's stress meter, a little each step, and the beam sheds it
        // when unloaded. A beam under a cart for a few seconds snaps; a
        // light crate corner barely loads a beam at all, so a tower built
        // to hold a crate can stand as long as it is stable.
        if ((c.kind === 'beam' || c.kind === 'plank') && !c.dead) {
          c.stress = (c.stress ?? 0) + (p.r >= 10 ? 0.35 : 0.1);
        }
        // Load the beam: press both endpoints a little along the normal.
        // The push is a real share of the contact — a cart rolling over a
        // beam loads its joints, and a joint with nothing bracing it sags
        // until the beam stretches past its snap strain.
        const load = push * 0.45;
        if (!a.pinned) {
          a.x -= nx * load;
          a.y -= ny * load;
        }
        if (!b.pinned) {
          b.x -= nx * load;
          b.y -= ny * load;
        }
        const vx = p.x - p.px;
        const vy = p.y - p.py;
        const vn = vx * nx + vy * ny;
        if (vn < 0) {
          p.px = p.x - (vx - vn * nx) * 0.94;
          p.py = p.y - (vy - vn * ny) * 0.94;
        }
      }
    }
  }
}

function collideCircles(world) {
  const pts = world.points;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    if (a.dead || a.r < 6) continue;
    for (let j = i + 1; j < pts.length; j++) {
      const b = pts[j];
      if (b.dead || b.r < 6) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const min = a.r + b.r;
      if (dist > 0 && dist < min) {
        const push = (min - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        if (!a.pinned) {
          a.x -= nx * push;
          a.y -= ny * push;
        }
        if (!b.pinned) {
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }
}

function spawnDebris(world, x, y, kind) {
  const colors = kind === 'plank' ? ['#c98f4e', '#a9743a'] : ['#8a5a2b', '#6e451f'];
  for (let i = 0; i < 6; i++) {
    world.particles.push({
      x,
      y,
      vx: (world.rng() - 0.5) * 4,
      vy: -world.rng() * 3,
      life: 40 + Math.floor(world.rng() * 20),
      color: colors[i % colors.length],
      size: 2 + world.rng() * 3,
    });
  }
}

function stepParticles(world) {
  for (const pt of world.particles) {
    pt.vy += GRAVITY * 0.6;
    pt.x += pt.vx;
    pt.y += pt.vy;
    pt.life -= 1;
  }
  world.particles = world.particles.filter((pt) => pt.life > 0 && pt.y < 640);
}

// One fixed physics step. drive is an optional per-step horizontal push
// applied to the cart's wheel points (0 when not driving).
export function stepWorld(world, drive = 0) {
  world.events = [];
  const pts = world.points;
  for (const p of pts) {
    if (p.dead || p.pinned) continue;
    let vx = (p.x - p.px) * 0.995;
    let vy = (p.y - p.py) * 0.995;
    // Balloons rise gently: cap their speed so a lifted load floats
    // instead of rocketing off the top of the screen.
    if (p.lift > 0) {
      const sp = Math.hypot(vx, vy);
      if (sp > 1.6) {
        vx = (vx / sp) * 1.6;
        vy = (vy / sp) * 1.6;
      }
    }
    // Cap every step's travel: a point may never jump clean over the
    // collision radius of the ground or a beam in a single step, or fast
    // falls tunnel straight through the floor.
    const sp = Math.hypot(vx, vy + GRAVITY - p.lift);
    const cap = 3.9;
    if (sp > cap) {
      const k = cap / sp;
      vx *= k;
      vy = (vy + GRAVITY - p.lift) * k - (GRAVITY - p.lift);
    }
    p.px = p.x;
    p.py = p.y;
    p.x += vx;
    p.y += vy + GRAVITY - p.lift;
  }
  if (drive !== 0 && world.cart) {
    // The motor drives the wheels; the cart's triangulated struts carry
    // the push to the chassis, so the whole cart rolls as one rigid body.
    for (const wid of world.cart.wheels) {
      const w = pts[wid];
      if (w.dead || w.pinned) continue;
      // Only push while the cart is below its cruising speed.
      if (w.x - w.px < 2.2) w.px -= drive;
    }
  }
  // Relax constraints several times for a stiff structure.
  for (let iter = 0; iter < 4; iter++) {
    for (const c of world.constraints) {
      if (!c.dead) solveConstraint(world, c);
    }
  }
  for (const p of pts) {
    if (!p.dead) collidePointGround(world, p);
  }
  collidePointSegments(world);
  collideCircles(world);
  // Beams and planks shed a little stress whenever they are unloaded, and
  // snap once a sustained load pushes them past their rating.
  for (const c of world.constraints) {
    if (c.dead) continue;
    if (c.kind !== 'beam' && c.kind !== 'plank') continue;
    c.stress = Math.max(0, (c.stress ?? 0) - 0.1);
    const limit = STRESS_LIMIT[c.kind];
    if (limit !== undefined && c.stress > limit) breakConstraint(world, c);
  }
  // Safety net: nothing may fall below the world.
  for (const p of pts) {
    if (p.dead) continue;
    if (p.y > 620) {
      p.y = 620;
      p.py = p.y;
    }
    if (p.x < -40) p.x = -40;
    if (p.x > 1000) p.x = 1000;
  }
  stepParticles(world);
  world.time += 1;
}

// Deep snapshot of the dynamic state, so a test run can be rewound.
export function snapshotWorld(world) {
  return JSON.stringify({
    points: world.points.map((p) => ({ x: p.x, y: p.y, px: p.px, py: p.py, dead: p.dead })),
    constraints: world.constraints.map((c) => ({ dead: c.dead, stress: c.stress ?? 0 })),
    breaks: world.breaks,
    time: world.time,
  });
}

export function restoreWorld(world, snap) {
  const data = JSON.parse(snap);
  data.points.forEach((sp, i) => {
    const p = world.points[i];
    p.x = sp.x;
    p.y = sp.y;
    p.px = sp.px;
    p.py = sp.py;
    p.dead = sp.dead;
  });
  data.constraints.forEach((sc, i) => {
    world.constraints[i].dead = sc.dead;
    world.constraints[i].stress = sc.stress ?? 0;
  });
  world.breaks = data.breaks;
  world.time = data.time;
  world.particles = [];
  world.events = [];
}
