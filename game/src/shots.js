// Screenshot staging for Girder Grove. ?shot=cover|build|collapse|drive builds
// a fixed scene, runs a fixed number of physics steps from a fixed seed and
// freezes it, so the same URL always renders the same frame for the maker
// taking the entry's screenshots.
import { addPoint, stepWorld } from './physics.js';
import { beamBetween, createBalloon } from './parts.js';

export const SHOTS = ['cover', 'build', 'collapse', 'drive'];

// A truss bridge across the river: a deck of three beams on two free joints,
// a lower chord and six diagonals. Sturdy enough for the cart to cross.
function buildTrussBridge(game) {
  const { world } = game;
  const [a0, a1] = world.anchorIds;
  const j450 = addPoint(world, 450, 520, { r: 3 });
  const j520 = addPoint(world, 520, 520, { r: 3 });
  const b415 = addPoint(world, 415, 560, { r: 3 });
  const b485 = addPoint(world, 485, 560, { r: 3 });
  const b555 = addPoint(world, 555, 560, { r: 3 });
  const spans = [
    [a0, j450], [j450, j520], [j520, a1],
    [b415, b485], [b485, b555],
    [a0, b415], [b415, j450], [j450, b485], [b485, j520], [j520, b555], [b555, a1],
  ];
  for (const [a, b] of spans) game.addPart(beamBetween(world, a, b, 'beam'), true);
}

// A weak bridge: a shallow V with one low middle joint and no truss. The
// cart's weight drags the middle joint down, and because the beams run
// diagonally the sag stretches them until one snaps.
function buildWeakBridge(game) {
  const { world } = game;
  const [a0, a1] = world.anchorIds;
  const mid = addPoint(world, 480, 560, { r: 3 });
  for (const [a, b] of [[a0, mid], [mid, a1]]) {
    game.addPart(beamBetween(world, a, b, 'beam'), true);
  }
}

// Run the world n fixed steps, driving the cart when a test is running.
function runSteps(game, n) {
  for (let i = 0; i < n; i++) {
    stepWorld(game.world, game.mode === 'test' ? 0.12 : 0);
    game.onStep?.();
  }
}

export function stageShot(game, shot) {
  if (shot === 'cover') {
    game.loadLevel(0);
    buildTrussBridge(game);
    game.startTest();
    runSteps(game, 170);
    game.setBanner('桁架工坊 · 货车正在过桥');
    game.freeze();
    return 'cover: truss bridge, cart mid-river';
  }
  if (shot === 'build') {
    game.loadLevel(0);
    const { world } = game;
    const [a0, a1] = world.anchorIds;
    const j450 = addPoint(world, 450, 520, { r: 3 });
    const j520 = addPoint(world, 520, 520, { r: 3 });
    const b415 = addPoint(world, 415, 560, { r: 3 });
    for (const [a, b] of [[a0, j450], [j450, j520], [a0, b415]]) {
      game.addPart(beamBetween(world, a, b, 'beam'), true);
    }
    runSteps(game, 30);
    // Ghost preview of the next beam, beam tool highlighted.
    game.setTool('beam');
    game.setDragPreview({ start: { x: 520, y: 520 }, current: { x: 580, y: 520 } });
    game.setBanner('搭建中 · 把梁拖到对岸锚点');
    game.freeze();
    return 'build: half-built bridge with beam preview';
  }
  if (shot === 'collapse') {
    game.loadLevel(0);
    buildWeakBridge(game);
    game.startTest();
    // Drive until the first beam snaps, then let the wreck fall a little.
    let brokeAt = -1;
    for (let i = 0; i < 900; i++) {
      stepWorld(game.world, 0.12);
      game.onStep?.();
      if (game.world.breaks > 0 && brokeAt < 0) brokeAt = i;
      if (brokeAt >= 0 && i - brokeAt >= 40) break;
    }
    game.setBanner('垮塌！桥撑不住货车了');
    game.freeze();
    return `collapse: weak bridge snapped after ${brokeAt < 0 ? 'no break in 900 steps' : `${brokeAt} steps`}`;
  }
  if (shot === 'drive') {
    game.loadLevel(1);
    const { world } = game;
    // Three balloons on the crate's corners lift it off the ground.
    const corners = world.crate.points;
    for (const pid of [corners[0], corners[1], corners[2]]) {
      game.addPart(createBalloon(world, pid), true);
    }
    game.startTest();
    runSteps(game, 240);
    game.setBanner('气球吊着货箱升向目标高度');
    game.freeze();
    return 'drive: crate mid-flight on three balloons';
  }
  return null;
}
