// Girder Grove （桁架工坊） — game loop, state machine and wiring.
// Modes: title → build ⇄ test → won / lost. A ?shot= URL parameter stages a
// frozen screenshot scene instead of the title screen.
import { createWorld, stepWorld, snapshotWorld, restoreWorld, addPoint } from './physics.js';
import {
  createWheel, createBalloon,
  beamBetween, removePart, nearestPoint, partAt, snapToGrid,
} from './parts.js';
import { LEVELS, setupLevel, checkLevel } from './levels.js';
import { drawGame, makeClouds, VIEW_W, VIEW_H } from './render.js';
import { attachPointer, attachKeyboard, snapPosition } from './input.js';
import { createAudio } from './audio.js';
import { stageShot, SHOTS } from './shots.js';

const TOOL_NAMES = {
  beam: '梁',
  plank: '木板',
  wheel: '轮子',
  balloon: '气球',
  rope: '绳索',
  erase: '拆除',
};
const MAX_LEN = { beam: 220, plank: 170, rope: 260 };

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const hudLevel = document.getElementById('hud-level');
const hudParts = document.getElementById('hud-parts');
const hudScore = document.getElementById('hud-score');
const hudStatus = document.getElementById('hud-status');
const titleOverlay = document.getElementById('title-overlay');
const resultOverlay = document.getElementById('result-overlay');
const resultTitle = document.getElementById('result-title');
const resultText = document.getElementById('result-text');
const resultScore = document.getElementById('result-score');
const audio = createAudio();

const params = new URLSearchParams(location.search);
const shotParam = params.get('shot');
const seedParam = Number(params.get('seed') ?? 1) || 1;

const game = {
  world: null,
  level: LEVELS[0],
  levelIndex: 0,
  parts: [], // every part, level-owned first, then the player's
  levelParts: [],
  tool: 'beam',
  mode: 'title', // title | build | test | won | lost | frozen
  score: 0,
  testState: { steps: 0, hold: 0 },
  snapshot: null,
  drag: null, // {start:{x,y,joint}, current:{x,y}, tempPoint}
  dragPreview: null, // staged ghost beam for the build shot
  banner: '',
  clouds: [],
  hover: -1,
  shot: SHOTS.includes(shotParam) ? shotParam : null,
  frozen: false,
  brokeDuringTest: false,
};

function playerParts() {
  return game.parts.filter((p) => p.player && !p.removed);
}

function partCount() {
  return playerParts().length;
}

function loadLevel(index) {
  game.levelIndex = index;
  game.level = LEVELS[index];
  game.world = createWorld(game.level.seed);
  game.parts = [];
  game.levelParts = setupLevel(game.world, game.level);
  game.parts.push(...game.levelParts);
  game.clouds = makeClouds(game.level.seed * 7 + seedParam);
  game.mode = 'build';
  game.testState = { steps: 0, hold: 0 };
  game.snapshot = null;
  game.drag = null;
  game.dragPreview = null;
  game.banner = '';
  game.brokeDuringTest = false;
  game.score = 0;
  resultOverlay.classList.add('hidden');
  updateHud();
  updateToolbar();
}

function updateHud() {
  hudLevel.textContent = game.level.title;
  hudParts.textContent = `零件 ${partCount()}/${game.level.budget}`;
  hudScore.textContent = `分数 ${game.score}`;
  const modeText = {
    title: '欢迎来到桁架工坊',
    build: '搭建模式 · 拖动鼠标放置零件',
    test: '测试中 · 看结构撑不撑得住',
    won: '过关！',
    lost: '失败了，再试一次',
    frozen: '截图模式',
  }[game.mode] ?? '';
  hudStatus.textContent = modeText;
}

function updateToolbar() {
  document.querySelectorAll('#toolbar [data-tool]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tool === game.tool);
  });
  const testBtn = document.getElementById('btn-test');
  testBtn.textContent = game.mode === 'test' ? '■ 停止测试' : '▶ 测试 (空格)';
}

function setTool(tool) {
  game.tool = tool;
  game.drag = null;
  updateToolbar();
  audio.click();
}

// --- building ---------------------------------------------------------------

function canAfford() {
  if (partCount() >= game.level.budget) {
    flashBanner(`零件已用完（${game.level.budget} 个上限）`);
    return false;
  }
  return true;
}

let bannerTimer = 0;
function flashBanner(msg) {
  game.banner = msg;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => {
    game.banner = '';
  }, 2200);
}

// Start a drag for beam / plank / rope. Returns the drag state.
function beginDrag(pos) {
  const snapped = snapPosition(game.world, pos);
  let joint = snapped.joint;
  let tempPoint = -1;
  if (joint < 0) {
    tempPoint = addPoint(game.world, snapped.x, snapped.y, { r: 3 });
  }
  return { start: { x: snapped.x, y: snapped.y, joint }, current: { x: snapped.x, y: snapped.y }, tempPoint };
}

function endDrag(pos) {
  const drag = game.drag;
  game.drag = null;
  if (!drag) return;
  const snapped = snapPosition(game.world, pos);
  const startJoint = drag.start.joint >= 0 ? drag.start.joint : drag.tempPoint;
  let endJoint = snapped.joint;
  // Only a freshly created endpoint may be discarded; an existing joint
  // (anchor or beam end) must never be killed by a cancelled drag.
  const endFresh = endJoint < 0;
  if (endFresh) {
    endJoint = addPoint(game.world, snapped.x, snapped.y, { r: 3 });
  }
  const dx = snapped.x - drag.start.x;
  const dy = snapped.y - drag.start.y;
  const len = Math.hypot(dx, dy);
  const kind = game.tool;
  const cleanupTemp = () => {
    if (drag.tempPoint >= 0) {
      const p = game.world.points[drag.tempPoint];
      const used = game.parts.some((part) => !part.removed && part.points.includes(drag.tempPoint));
      if (!used) p.dead = true;
    }
  };
  const dropFreshEnd = () => {
    if (endFresh) game.world.points[endJoint].dead = true;
  };
  if (startJoint === endJoint || len < 30) {
    // A click, not a drag: drop the loose joint and do nothing.
    dropFreshEnd();
    cleanupTemp();
    return;
  }
  if (len > MAX_LEN[kind]) {
    flashBanner(`${TOOL_NAMES[kind]}太长了（最多 ${MAX_LEN[kind]}）`);
    dropFreshEnd();
    cleanupTemp();
    return;
  }
  if (!canAfford()) {
    dropFreshEnd();
    cleanupTemp();
    return;
  }
  const part = beamBetween(game.world, startJoint, endJoint, kind);
  addPlayerPart(part);
  audio.place();
  updateHud();
}

function addPlayerPart(part) {
  part.player = true;
  game.parts.push(part);
}

function handleClick(pos) {
  const tool = game.tool;
  if (tool === 'wheel') {
    if (!canAfford()) return;
    const snapped = { x: snapToGrid(pos.x), y: snapToGrid(pos.y) };
    addPlayerPart(createWheel(game.world, snapped.x, snapped.y));
    audio.place();
    updateHud();
    return;
  }
  if (tool === 'balloon') {
    const joint = nearestPoint(game.world, pos.x, pos.y, 26);
    if (joint < 0) {
      flashBanner('气球要挂在零件的节点上');
      return;
    }
    if (!canAfford()) return;
    addPlayerPart(createBalloon(game.world, joint));
    audio.pop();
    updateHud();
    return;
  }
  if (tool === 'erase') {
    const part = partAt(game.world, game.parts, pos.x, pos.y, 20);
    if (!part) return;
    removePart(game.world, part, game.parts);
    audio.click();
    updateHud();
    return;
  }
}

// --- test runs --------------------------------------------------------------

function startTest() {
  if (game.mode === 'test') {
    stopTest();
    return;
  }
  if (game.mode !== 'build') return;
  game.snapshot = snapshotWorld(game.world);
  game.testState = { steps: 0, hold: 0 };
  game.brokeDuringTest = false;
  game.mode = 'test';
  audio.unlock();
  updateHud();
  updateToolbar();
}

function stopTest() {
  if (game.snapshot) restoreWorld(game.world, game.snapshot);
  game.mode = 'build';
  updateHud();
  updateToolbar();
}

function finishTest(won, detail) {
  game.mode = won ? 'won' : 'lost';
  const used = partCount();
  const base = won ? 1000 : 0;
  const bonus = won ? Math.max(0, (game.level.budget - used) * 40) : 0;
  const timeBonus = won ? Math.max(0, 300 - Math.floor(game.testState.steps / 60) * 10) : 0;
  game.score += base + bonus + timeBonus;
  resultTitle.textContent = won ? '🎉 过关！' : '💥 失败了';
  resultText.textContent = detail + (won ? '' : ' 调整结构再试一次吧。');
  resultScore.textContent = `本关得分 ${base + bonus + timeBonus}（零件奖励 ${bonus} · 时间奖励 ${timeBonus}）· 总分 ${game.score}`;
  document.getElementById('btn-next').classList.toggle('hidden', !won || game.levelIndex >= LEVELS.length - 1);
  resultOverlay.classList.remove('hidden');
  if (won) audio.win();
  else audio.lose();
  updateHud();
  updateToolbar();
}

// --- main loop --------------------------------------------------------------

let lastTime = 0;
let acc = 0;

function frame(time) {
  requestAnimationFrame(frame);
  if (game.frozen) {
    drawGame(ctx, game.world, game.level, game.parts, {
      tool: game.tool,
      drag: game.dragPreview,
      hover: -1,
      clouds: game.clouds,
      message: game.banner,
    });
    return;
  }
  if (lastTime === 0) lastTime = time;
  let dt = time - lastTime;
  lastTime = time;
  if (dt > 100) dt = 100;
  acc += dt;
  const stepMs = 1000 / 60;
  let steps = 0;
  while (acc >= stepMs && steps < 5) {
    acc -= stepMs;
    steps += 1;
    if (game.mode === 'test') {
      stepWorld(game.world, 0.12);
      game.testState.steps += 1;
      if (game.world.events.some((e) => e.type === 'break')) {
        game.brokeDuringTest = true;
        audio.snap();
      }
      const outcome = checkLevel(game.world, game.level, game.testState);
      if (outcome.status !== 'playing') {
        finishTest(outcome.status === 'won', outcome.detail);
      }
    } else if (game.mode === 'build' || game.mode === 'title') {
      stepWorld(game.world, 0);
    }
  }
  drawGame(ctx, game.world, game.level, game.parts, {
    tool: game.tool,
    drag: game.drag,
    hover: game.hover,
    clouds: game.clouds,
    message: game.banner,
  });
}

// --- shot mode --------------------------------------------------------------

function enterShotMode(shot) {
  titleOverlay.classList.add('hidden');
  game.mode = 'build';
  const label = stageShot(game, shot);
  game.frozen = true;
  document.title = `Girder Grove · ${shot}`;
  updateHud();
  updateToolbar();
  drawGame(ctx, game.world, game.level, game.parts, {
    tool: game.tool,
    drag: game.dragPreview,
    hover: -1,
    clouds: game.clouds,
    message: game.banner,
  });
  window.__shotReady = label;
}

// --- wiring -----------------------------------------------------------------

function wireUi() {
  document.querySelectorAll('#toolbar [data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => setTool(btn.dataset.tool));
  });
  document.getElementById('btn-test').addEventListener('click', startTest);
  document.getElementById('btn-clear').addEventListener('click', () => {
    for (const part of playerParts()) removePart(game.world, part, game.parts);
    audio.click();
    updateHud();
  });
  document.getElementById('btn-restart').addEventListener('click', () => loadLevel(game.levelIndex));
  document.getElementById('btn-start').addEventListener('click', () => {
    titleOverlay.classList.add('hidden');
    game.mode = 'build';
    audio.unlock();
    audio.click();
    updateHud();
  });
  document.getElementById('btn-retry').addEventListener('click', () => {
    resultOverlay.classList.add('hidden');
    loadLevel(game.levelIndex);
  });
  document.getElementById('btn-next').addEventListener('click', () => {
    resultOverlay.classList.add('hidden');
    loadLevel(game.levelIndex + 1);
  });
  document.querySelectorAll('.level-btn').forEach((btn) => {
    btn.addEventListener('click', () => loadLevel(Number(btn.dataset.level)));
  });
  document.getElementById('btn-sound').addEventListener('click', (e) => {
    audio.setEnabled(!audio.isEnabled());
    e.currentTarget.textContent = audio.isEnabled() ? '🔊 音效开' : '🔇 音效关';
  });

  attachPointer(canvas, {
    down(pos) {
      audio.unlock();
      if (game.mode !== 'build') return;
      if (game.tool === 'beam' || game.tool === 'plank' || game.tool === 'rope') {
        game.drag = beginDrag(pos);
      } else {
        handleClick(pos);
      }
    },
    move(pos) {
      if (game.drag) {
        const snapped = snapPosition(game.world, pos);
        game.drag.current = { x: snapped.x, y: snapped.y };
      } else if (game.mode === 'build') {
        game.hover = nearestPoint(game.world, pos.x, pos.y, 16);
      }
    },
    up(pos) {
      if (game.mode !== 'build') return;
      if (game.drag) endDrag(pos);
    },
    leave() {
      game.hover = -1;
    },
  });

  attachKeyboard((e) => {
    if (e.action === 'tool') setTool(e.tool);
    else if (e.action === 'test') startTest();
    else if (e.action === 'restart') loadLevel(game.levelIndex);
    else if (e.action === 'cancel') game.drag = null;
  });
}

// Expose the hooks shots.js needs, then boot.
game.loadLevel = loadLevel;
game.addPart = (part, isPlayer) => {
  if (isPlayer) addPlayerPart(part);
  else game.parts.push(part);
};
game.startTest = () => {
  game.snapshot = snapshotWorld(game.world);
  game.testState = { steps: 0, hold: 0 };
  game.mode = 'test';
};
game.setTool = (t) => {
  game.tool = t;
  updateToolbar();
};
game.setDragPreview = (d) => {
  game.dragPreview = d;
};
game.setBanner = (m) => {
  game.banner = m;
};
game.freeze = () => {
  game.frozen = true;
  game.mode = 'frozen';
};
game.onStep = () => {};

loadLevel(0);
wireUi();
if (game.shot) {
  enterShotMode(game.shot);
} else {
  game.mode = 'title';
  updateHud();
}
requestAnimationFrame(frame);
window.__girderGrove = game;
