// The three challenges of Girder Grove. Each level defines its terrain
// (static ground segments), its anchor joints (pinned points a beam can grab),
// where the cart or crate starts, and what counts as a win.
import { addPoint } from './physics.js';
import { createCart, createCrate } from './parts.js';

export const LEVELS = [
  {
    id: 1,
    name: '跨河桥',
    title: '第一关 · 跨河桥',
    goal: '搭一座桥，让货车开过小河，到达右岸的旗帜。',
    hint: '梁可以搭在两岸的锚点上；三角形桁架最结实。',
    budget: 12,
    seed: 11,
    // Left bank, right bank, the riverbed below the gap, and the two
    // channel walls so nothing can fall into the void under a bank edge.
    ground: [
      { x1: -40, y1: 520, x2: 380, y2: 520 },
      { x1: 580, y1: 520, x2: 1000, y2: 520 },
      { x1: 380, y1: 600, x2: 580, y2: 600 },
      { x1: 380, y1: 520, x2: 380, y2: 600 },
      { x1: 580, y1: 520, x2: 580, y2: 600 },
    ],
    river: { x1: 380, x2: 580, y: 520 },
    anchors: [
      { x: 380, y: 520 },
      { x: 580, y: 520 },
      { x: 340, y: 520 },
      { x: 620, y: 520 },
    ],
    cartStart: { x: 120, y: 480 },
    flag: { x: 880, y: 520 },
    crateStart: null,
    platform: null,
    win: 'cart',
    timeLimit: 30,
  },
  {
    id: 2,
    name: '气球吊货',
    title: '第二关 · 气球吊货',
    goal: '用气球把货箱吊到黄色目标线以上，并稳住 3 秒。',
    hint: '点货箱附近挂气球；两个气球吊不动，三个刚好，太多会飞走。',
    budget: 10,
    seed: 22,
    ground: [{ x1: -40, y1: 520, x2: 1000, y2: 520 }],
    river: null,
    anchors: [{ x: 120, y: 520 }],
    cartStart: null,
    flag: null,
    crateStart: { x: 480, y: 480 },
    platform: null,
    win: 'crate',
    timeLimit: 45,
    holdHeight: 300, // crate centre must stay above this y
    holdSteps: 180, // ... for 3 seconds
  },
  {
    id: 3,
    name: '高塔承重',
    title: '第三关 · 高塔承重',
    goal: '搭一座高塔，把重货箱顶在 300 高度以上，坚持 5 秒不垮。',
    hint: '塔底要宽、越往上越窄；绳索可以拉住塔身防止倾倒。',
    budget: 16,
    seed: 33,
    ground: [{ x1: -40, y1: 520, x2: 1000, y2: 520 }],
    river: null,
    anchors: [
      { x: 420, y: 520 },
      { x: 540, y: 520 },
    ],
    cartStart: null,
    flag: null,
    crateStart: { x: 480, y: 470 },
    platform: null,
    win: 'tower',
    timeLimit: 60,
    towerHold: 300, // steps the crate must stay high
    towerHeight: 320, // crate centre must stay above this y
  },
];

// Build a level into a fresh world: terrain, anchors, cart or crate.
// Returns the list of parts the level itself owns (cart / crate).
export function setupLevel(world, level) {
  world.ground = level.ground.map((g) => ({ ...g }));
  // Platform is a ground segment too, so the crate can rest on it.
  if (level.platform) {
    const p = level.platform;
    world.ground.push({ x1: p.x, y1: p.y, x2: p.x + p.w, y2: p.y });
  }
  const owned = [];
  world.anchorIds = [];
  for (const a of level.anchors) {
    world.anchorIds.push(addPoint(world, a.x, a.y, { pinned: true, r: 4 }));
  }
  if (level.cartStart) {
    owned.push(createCart(world, level.cartStart.x, level.cartStart.y));
  }
  if (level.crateStart) {
    owned.push(createCrate(world, level.crateStart.x, level.crateStart.y, 34, level.id === 3));
  }
  return owned;
}

// Crate centre right now, or null when the level has no crate.
export function crateCentre(world) {
  if (!world.crate) return null;
  let x = 0;
  let y = 0;
  let n = 0;
  for (const pid of world.crate.points) {
    const p = world.points[pid];
    if (p.dead) continue;
    x += p.x;
    y += p.y;
    n += 1;
  }
  if (n === 0) return null;
  return { x: x / n, y: y / n };
}

// Cart front (chassis centre) right now, or null.
export function cartCentre(world) {
  if (!world.cart) return null;
  let x = 0;
  let y = 0;
  let n = 0;
  for (const pid of world.cart.body) {
    const p = world.points[pid];
    if (p.dead) continue;
    x += p.x;
    y += p.y;
    n += 1;
  }
  if (n === 0) return null;
  return { x: x / n, y: y / n };
}

// Check the win/lose state of a test run. state carries the run's own
// counters (steps run, steps the crate has held high). Returns an object
// describing the outcome, or {status:'playing'} while it is undecided.
export function checkLevel(world, level, state) {
  const cart = cartCentre(world);
  const crate = crateCentre(world);
  if (level.win === 'cart') {
    if (cart && level.flag && cart.x >= level.flag.x - 10) {
      return { status: 'won', detail: '货车过河了！' };
    }
    if (cart && cart.y > 560) {
      return { status: 'lost', detail: '货车掉进河里了。' };
    }
  }
  if (level.win === 'crate') {
    if (crate && crate.y < level.holdHeight) {
      state.hold += 1;
      if (state.hold >= level.holdSteps) {
        return { status: 'won', detail: '货箱升到目标高度并稳住了！' };
      }
    } else {
      state.hold = 0;
    }
    if (crate && crate.y < -60) {
      return { status: 'lost', detail: '气球太多，货箱飞出画面了。' };
    }
  }
  if (level.win === 'tower') {
    if (crate && crate.y < level.towerHeight) {
      state.hold += 1;
      if (state.hold >= level.towerHold) {
        return { status: 'won', detail: '高塔撑住了重货箱！' };
      }
    } else {
      state.hold = 0;
    }
    if (crate && crate.y > 540) {
      return { status: 'lost', detail: '货箱掉下来了，塔垮了。' };
    }
  }
  if (state.steps > level.timeLimit * 60) {
    return { status: 'lost', detail: '时间到了，还没完成目标。' };
  }
  return { status: 'playing' };
}
