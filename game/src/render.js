// All canvas drawing for Girder Grove. One frame is a pure function of the
// world, the level and the small UI state (selected tool, drag preview), so a
// frozen frame renders exactly the same way every time.
import { LEVELS } from './levels.js';

export const VIEW_W = 960;
export const VIEW_H = 600;

// Precompute cloud puffs from a seed so the sky never flickers or drifts.
export function makeClouds(seed) {
  let a = seed >>> 0;
  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const clouds = [];
  for (let i = 0; i < 6; i++) {
    clouds.push({
      x: 40 + next() * 880,
      y: 30 + next() * 110,
      s: 0.7 + next() * 0.9,
      speed: 0.05 + next() * 0.08,
    });
  }
  return clouds;
}

function drawSky(ctx, clouds, time) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#7ec8f2');
  g.addColorStop(0.6, '#bfe6fa');
  g.addColorStop(1, '#e8f6ff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Sun.
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath();
  ctx.arc(860, 70, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 217, 77, 0.35)';
  ctx.beginPath();
  ctx.arc(860, 70, 48, 0, Math.PI * 2);
  ctx.fill();
  // Clouds drift slowly with simulated time, so a frozen shot is stable.
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (const c of clouds) {
    const cx = ((c.x + time * c.speed) % 1050) - 45;
    ctx.beginPath();
    ctx.ellipse(cx, c.y, 42 * c.s, 16 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 26 * c.s, c.y + 4, 30 * c.s, 12 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 26 * c.s, c.y + 5, 26 * c.s, 11 * c.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills.
  ctx.fillStyle = '#9fd08a';
  ctx.beginPath();
  ctx.moveTo(0, 520);
  ctx.quadraticCurveTo(180, 440, 380, 520);
  ctx.quadraticCurveTo(560, 460, 760, 520);
  ctx.quadraticCurveTo(880, 480, 960, 520);
  ctx.lineTo(960, 600);
  ctx.lineTo(0, 600);
  ctx.closePath();
  ctx.fill();
}

function drawTerrain(ctx, world, level) {
  // Ground slabs.
  for (const g of world.ground) {
    const isPlatform = level.platform && g.x1 === level.platform.x && g.y1 === level.platform.y;
    ctx.fillStyle = isPlatform ? '#7a5a35' : '#8a6a3f';
    const top = g.y1;
    const left = Math.min(g.x1, g.x2);
    const right = Math.max(g.x1, g.x2);
    ctx.fillRect(left, top, right - left, 600 - top);
    ctx.fillStyle = isPlatform ? '#9c7a4a' : '#5fae4e';
    ctx.fillRect(left, top, right - left, 10);
  }
  // River water in the gap.
  if (level.river) {
    const r = level.river;
    ctx.fillStyle = '#3f9fd8';
    ctx.fillRect(r.x1, r.y, r.x2 - r.x1, 600 - r.y);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(r.x1 + 20, r.y + 18, 60, 4);
    ctx.fillRect(r.x1 + 90, r.y + 40, 80, 4);
    ctx.fillRect(r.x1 + 40, r.y + 62, 50, 4);
  }
  // Target height line for the balloon level.
  if (level.holdHeight) {
    ctx.setLineDash([10, 7]);
    ctx.strokeStyle = '#f5c542';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, level.holdHeight);
    ctx.lineTo(VIEW_W, level.holdHeight);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#8a6d1f';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('▲ 目标高度', 12, level.holdHeight - 8);
  }
  // Flag on the far bank.
  if (level.flag) {
    const f = level.flag;
    ctx.strokeStyle = '#5b4636';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(f.x, f.y - 64);
    ctx.stroke();
    ctx.fillStyle = '#e74c3c';
    ctx.beginPath();
    ctx.moveTo(f.x, f.y - 64);
    ctx.lineTo(f.x + 42, f.y - 52);
    ctx.lineTo(f.x, f.y - 40);
    ctx.closePath();
    ctx.fill();
  }
  // Pinned anchor joints glow so the player knows where a beam can grab.
  for (const a of level.anchors) {
    ctx.fillStyle = '#f5c542';
    ctx.strokeStyle = '#8a6d1f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(a.x, a.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8a6d1f';
    ctx.beginPath();
    ctx.arc(a.x, a.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBeam(ctx, a, b, width, color, edge) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return;
  const nx = -dy / len;
  const ny = dx / len;
  ctx.fillStyle = color;
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(a.x + nx * width, a.y + ny * width);
  ctx.lineTo(b.x + nx * width, b.y + ny * width);
  ctx.lineTo(b.x - nx * width, b.y - ny * width);
  ctx.lineTo(a.x - nx * width, a.y - ny * width);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Grain line down the middle.
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function drawPart(ctx, world, part) {
  const pts = (ids) => ids.map((id) => world.points[id]).filter((p) => p && !p.dead);
  if (part.kind === 'beam' || part.kind === 'plank') {
    const [a, b] = pts(part.points);
    if (!a || !b) return;
    if (part.kind === 'beam') drawBeam(ctx, a, b, 4, '#a9743a', '#6e451f');
    else drawBeam(ctx, a, b, 7, '#c98f4e', '#8a5a2b');
    for (const p of [a, b]) {
      ctx.fillStyle = '#5b4636';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (part.kind === 'rope') {
    const [a, b] = pts(part.points);
    if (!a || !b) return;
    ctx.strokeStyle = '#7a6a55';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    return;
  }
  if (part.kind === 'wheel') {
    const [c, ...rim] = pts(part.points);
    if (!c) return;
    ctx.fillStyle = '#333a40';
    ctx.beginPath();
    ctx.arc(c.x, c.y, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath();
    ctx.arc(c.x, c.y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e74c3c';
    ctx.beginPath();
    ctx.arc(c.x, c.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    for (const r of rim) {
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(r.x, r.y);
      ctx.stroke();
    }
    return;
  }
  if (part.kind === 'balloon') {
    const [top] = pts(part.points);
    if (!top) return;
    const at = world.points[part.meta.attach];
    if (at && !at.dead) {
      ctx.strokeStyle = '#7a6a55';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y + 16);
      ctx.lineTo(at.x, at.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#e74c3c';
    ctx.beginPath();
    ctx.ellipse(top.x, top.y, 15, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.ellipse(top.x - 5, top.y - 7, 5, 8, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    ctx.moveTo(top.x - 4, top.y + 17);
    ctx.lineTo(top.x + 4, top.y + 17);
    ctx.lineTo(top.x, top.y + 23);
    ctx.closePath();
    ctx.fill();
    return;
  }
  if (part.kind === 'cart') {
    const [back, front, top] = pts(part.points.slice(0, 3));
    const wheels = pts(part.points.slice(3));
    if (back && front && top) {
      ctx.fillStyle = '#d64541';
      ctx.strokeStyle = '#8e2f2c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(back.x, back.y + 6);
      ctx.lineTo(front.x, front.y + 6);
      ctx.lineTo(front.x - 4, top.y - 2);
      ctx.lineTo(back.x + 4, top.y - 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Driver cab.
      ctx.fillStyle = '#f5d76e';
      ctx.fillRect((back.x + front.x) / 2 - 8, top.y - 14, 16, 14);
    }
    for (const w of wheels) {
      ctx.fillStyle = '#333a40';
      ctx.beginPath();
      ctx.arc(w.x, w.y, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8e8e8';
      ctx.beginPath();
      ctx.arc(w.x, w.y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (part.kind === 'crate') {
    const corners = pts(part.points);
    if (corners.length < 4) return;
    ctx.fillStyle = part.meta.heavy ? '#8e6f3e' : '#d9a441';
    ctx.strokeStyle = '#7a5a1e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (const c of corners.slice(1)) ctx.lineTo(c.x, c.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(122,90,30,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    ctx.lineTo(corners[2].x, corners[2].y);
    ctx.moveTo(corners[1].x, corners[1].y);
    ctx.lineTo(corners[3].x, corners[3].y);
    ctx.stroke();
    return;
  }
}

function drawParticles(ctx, world) {
  for (const pt of world.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / 50);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
}

function drawDragPreview(ctx, drag, tool) {
  if (!drag || !drag.current) return;
  const { start, current } = drag;
  ctx.save();
  ctx.globalAlpha = 0.65;
  ctx.setLineDash([6, 5]);
  if (tool === 'beam') {
    drawBeam(ctx, start, current, 4, '#a9743a', '#6e451f');
  } else if (tool === 'plank') {
    drawBeam(ctx, start, current, 7, '#c98f4e', '#8a5a2b');
  } else if (tool === 'rope') {
    ctx.strokeStyle = '#7a6a55';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(current.x, current.y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#e74c3c';
  ctx.beginPath();
  ctx.arc(current.x, current.y, 5, 0, Math.PI * 2);
  ctx.fill();
}

// Draw one frame. ui carries {tool, drag, hover, clouds, message}.
export function drawGame(ctx, world, level, parts, ui) {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  drawSky(ctx, ui.clouds, world.time);
  drawTerrain(ctx, world, level);
  for (const part of parts) {
    if (!part.removed) drawPart(ctx, world, part);
  }
  drawParticles(ctx, world);
  drawDragPreview(ctx, ui.drag, ui.tool);
  // Hover ring on the joint the mouse is near.
  if (ui.hover && ui.hover >= 0) {
    const p = world.points[ui.hover];
    if (p && !p.dead) {
      ctx.strokeStyle = '#e74c3c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  if (ui.message) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const w = ctx.measureText(ui.message).width + 28;
    ctx.fillRect((VIEW_W - w) / 2, 14, w, 30);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ui.message, VIEW_W / 2, 30);
  }
}

export { LEVELS };
