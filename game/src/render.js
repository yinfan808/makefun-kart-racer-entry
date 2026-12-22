// All drawing: the circuit (mown grass, kerbs, asphalt, start line and
// grid), scenery, karts with drivers and shadows, item boxes, peels,
// seekers, particles, and the HUD — position, lap counter, item slot,
// speedometer, minimap, banners, menu and results.

import { pointAt, TOTAL_LAPS } from './track.js';
import { ITEMS } from './items.js';
import { forwardSpeed } from './kart.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

export function ordinal(n) { return ORDINALS[n - 1] || `${n}th`; }

export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.-';
  const tenths = Math.round(seconds * 10);
  const m = Math.floor(tenths / 600);
  const s = (tenths - m * 600) / 10;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------- world

function drawGrass(ctx, camera) {
  ctx.fillStyle = '#64b355';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Mown stripes in world space, so the ground reads as moving.
  const stripe = 150;
  const left = camera.x - VIEW_W / 2 / camera.zoom - stripe;
  const right = camera.x + VIEW_W / 2 / camera.zoom + stripe;
  const top = camera.y - VIEW_H / 2 / camera.zoom - stripe;
  const bottom = camera.y + VIEW_H / 2 / camera.zoom + stripe;
  ctx.fillStyle = 'rgba(255,255,220,0.05)';
  for (let x = Math.floor(left / stripe) * stripe; x < right; x += stripe) {
    if (Math.round(x / stripe) % 2 === 0) ctx.fillRect(x, top, stripe, bottom - top);
  }
  ctx.fillStyle = 'rgba(20,70,30,0.05)';
  for (let y = Math.floor(top / stripe) * stripe; y < bottom; y += stripe) {
    if (Math.round(y / stripe) % 2 === 0) ctx.fillRect(left, y, right - left, stripe);
  }
}

function strokeCentreline(ctx, track, width, style, dash = null) {
  ctx.beginPath();
  const pts = track.points;
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 3; i < pts.length; i += 3) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.setLineDash(dash || []);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawRoad(ctx, track, time) {
  // Kerbs: alternating red and white dashes just outside the asphalt.
  strokeCentreline(ctx, track, track.width + 26, '#e8e4da');
  strokeCentreline(ctx, track, track.width + 26, '#d8433a', [46, 46]);
  // Asphalt with a darker worn racing line through the middle.
  strokeCentreline(ctx, track, track.width, '#4a4f5a');
  strokeCentreline(ctx, track, track.width - 34, '#535966');
  strokeCentreline(ctx, track, track.width * 0.52, 'rgba(30,32,40,0.35)');
  // Edge lines and centre dashes.
  strokeCentreline(ctx, track, track.width - 6, 'rgba(255,255,255,0.0)');
  const edge = (side) => {
    ctx.beginPath();
    for (let i = 0; i < track.points.length; i += 3) {
      const p = pointAt(track, track.points[i].s, side * (track.width / 2 - 7));
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.stroke();
  };
  edge(-1); edge(1);
  strokeCentreline(ctx, track, 6, 'rgba(255,240,180,0.75)', [34, 40]);

  // Start/finish chequerboard across the road at s = 0.
  const start = pointAt(track, 0, 0);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle);
  const cell = 14;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < Math.floor(track.width / cell); col++) {
      ctx.fillStyle = (row + col) % 2 ? '#14161c' : '#f5f2e8';
      ctx.fillRect(-cell + row * cell, -track.width / 2 + col * cell, cell, cell);
    }
  }
  ctx.restore();

  // Painted grid slots behind the line.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    const row = Math.floor(i / 2);
    const side = i % 2 === 0 ? -38 : 38;
    const spot = pointAt(track, -46 - row * 58, side);
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.rotate(spot.angle);
    ctx.strokeRect(-26, -19, 52, 38);
    ctx.restore();
  }
  void time;
}

function drawBoostPads(ctx, pads, time) {
  for (const pad of pads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    const pulse = 0.75 + Math.sin(time * 6) * 0.25;
    ctx.fillStyle = `rgba(64,200,255,${0.35 * pulse})`;
    roundedRect(ctx, -34, -52, 68, 104, 12);
    ctx.fill();
    ctx.fillStyle = `rgba(190,240,255,${0.9 * pulse})`;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 22 - 8, -26);
      ctx.lineTo(i * 22 + 14, 0);
      ctx.lineTo(i * 22 - 8, 26);
      ctx.lineTo(i * 22 - 16, 14);
      ctx.lineTo(i * 22 + 2, 0);
      ctx.lineTo(i * 22 - 16, -14);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawScenery(ctx, scenery, camera) {
  const viewR = Math.hypot(VIEW_W, VIEW_H) / 2 / camera.zoom + 220;
  for (const item of scenery) {
    const dx = item.x - camera.x;
    const dy = item.y - camera.y;
    if (dx * dx + dy * dy > viewR * viewR) continue;
    ctx.save();
    ctx.translate(item.x, item.y);
    if (item.kind === 'pond') {
      ctx.fillStyle = '#3d9db8';
      ctx.beginPath(); ctx.ellipse(0, 0, 210, 130, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(-50, -34, 110, 44, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#e8d9a0'; ctx.lineWidth = 12;
      ctx.beginPath(); ctx.ellipse(0, 0, 214, 134, 0.4, 0, Math.PI * 2); ctx.stroke();
    } else if (item.kind === 'grandstand') {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      roundedRect(ctx, -196, -40, 400, 104, 10); ctx.fill();
      ctx.fillStyle = '#f2ede0';
      roundedRect(ctx, -200, -52, 400, 104, 10); ctx.fill();
      const crowd = ['#ff5d73', '#ffcf3f', '#22b8cf', '#3fbf5a', '#9b5de5', '#ff8a3d'];
      for (let row = 0; row < 4; row++) {
        for (let seat = 0; seat < 34; seat++) {
          ctx.fillStyle = crowd[(row * 7 + seat * 3) % crowd.length];
          ctx.beginPath();
          ctx.arc(-182 + seat * 11, -34 + row * 20, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = '#d8433a';
      roundedRect(ctx, -200, -66, 400, 18, 8); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PALM COAST GRAND PRIX', 0, -52);
    } else if (item.kind === 'tyres') {
      ctx.rotate(item.spin);
      for (let i = -1; i <= 1; i++) {
        ctx.fillStyle = i === 0 ? '#f5f2e8' : '#d8433a';
        ctx.beginPath(); ctx.arc(0, i * 20, 13, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#2b2e36';
        ctx.beginPath(); ctx.arc(0, i * 20, 6.5, 0, Math.PI * 2); ctx.fill();
      }
    } else if (item.kind === 'palm') {
      ctx.scale(item.size, item.size);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.beginPath(); ctx.ellipse(14, 12, 34, 20, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.quadraticCurveTo(6, -8, 12, -20); ctx.stroke();
      ctx.strokeStyle = '#2e9e4f'; ctx.lineWidth = 6;
      for (let i = 0; i < 7; i++) {
        const a = item.spin + (i / 7) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(12, -20);
        ctx.quadraticCurveTo(12 + Math.cos(a) * 24, -20 + Math.sin(a) * 24 - 8,
          12 + Math.cos(a) * 40, -20 + Math.sin(a) * 40 + 8);
        ctx.stroke();
      }
      ctx.fillStyle = '#6b4a2a';
      ctx.beginPath(); ctx.arc(9, -17, 4.5, 0, Math.PI * 2); ctx.arc(16, -16, 4.5, 0, Math.PI * 2); ctx.fill();
    } else if (item.kind === 'pine') {
      ctx.scale(item.size, item.size);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.beginPath(); ctx.ellipse(10, 12, 28, 16, 0.4, 0, Math.PI * 2); ctx.fill();
      for (const [r, colour] of [[30, '#1e6b38'], [22, '#278548'], [14, '#33a35c']]) {
        ctx.fillStyle = colour;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(-7, -8, 8, 0, Math.PI * 2); ctx.fill();
    } else if (item.kind === 'flowers') {
      const petals = ['#ff8fb2', '#ffd93d', '#ffffff', '#c86bff'];
      for (let i = 0; i < 9; i++) {
        const a = item.spin + i * 2.4;
        ctx.fillStyle = petals[i % petals.length];
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 16 * item.size, Math.sin(a) * 12 * item.size, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else { // rock
      ctx.scale(item.size, item.size);
      ctx.fillStyle = '#9aa0a8';
      ctx.beginPath();
      ctx.moveTo(-18, 10); ctx.lineTo(-8, -12); ctx.lineTo(10, -16);
      ctx.lineTo(20, 4); ctx.lineTo(12, 13); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath();
      ctx.moveTo(-8, -12); ctx.lineTo(10, -16); ctx.lineTo(6, -2); ctx.lineTo(-4, 0);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

function drawItemBoxes(ctx, boxes, time) {
  for (const box of boxes) {
    if (box.taken > 0) continue;
    const bob = Math.sin(time * 3.4 + box.x * 0.01) * 4;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(0, 18 - bob, 18, 7, 0, 0, Math.PI * 2); ctx.fill();
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
    glow.addColorStop(0, 'rgba(120,230,255,0.55)');
    glow.addColorStop(1, 'rgba(120,230,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(Math.sin(time * 2.2 + box.y * 0.01) * 0.35);
    const hue = ['#ff5d73', '#ffcf3f', '#22b8cf', '#3fbf5a'][
      Math.floor(time * 2 + box.x) % 4];
    ctx.fillStyle = hue;
    roundedRect(ctx, -16, -16, 32, 32, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    roundedRect(ctx, -16, -16, 32, 13, 7); ctx.fill();
    ctx.fillStyle = '#17324a';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 2);
    ctx.restore();
  }
}

function drawPeelsAndSeekers(ctx, state, time) {
  for (const peel of state.peels) {
    ctx.save();
    ctx.translate(peel.x, peel.y);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(2, 5, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f7d117';
    ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (const a of [-0.9, 0, 0.9]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.sin(a) * 14, -Math.cos(a) * 8,
        Math.sin(a) * 19, -Math.cos(a) * 2 + 6);
      ctx.stroke();
    }
    ctx.fillStyle = '#8a6a1e';
    ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (const seeker of state.seekers) {
    ctx.save();
    ctx.translate(seeker.x, seeker.y);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
    glow.addColorStop(0, 'rgba(200,107,255,0.8)');
    glow.addColorStop(1, 'rgba(200,107,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(seeker.angle + time * 9);
    ctx.fillStyle = '#c86bff';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 ? 8 : 15;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

export function drawKart(ctx, kart, time, isPlayer, showTag = true) {
  const { body, trim, helmet } = kart.colours;
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Shadow first, offset from the body so the kart pops off the tarmac.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(4, 7, 27, 17, kart.angle, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(kart.angle);

  // Boost flames behind the exhausts.
  if (kart.boostTime > 0) {
    const flicker = 26 + Math.sin(time * 46 + kart.index) * 9;
    for (const side of [-8, 8]) {
      const flame = ctx.createLinearGradient(-24, side, -24 - flicker, side);
      flame.addColorStop(0, 'rgba(255,240,170,0.95)');
      flame.addColorStop(0.45, 'rgba(255,140,60,0.85)');
      flame.addColorStop(1, 'rgba(255,60,40,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-23, side - 5);
      ctx.lineTo(-24 - flicker, side);
      ctx.lineTo(-23, side + 5);
      ctx.closePath(); ctx.fill();
    }
  }

  // Wheels, front pair turning with the steering.
  ctx.fillStyle = '#1c1e24';
  for (const [wx, wy, front] of [[15, -17, 1], [15, 17, 1], [-16, -18, 0], [-16, 18, 0]]) {
    ctx.save();
    ctx.translate(wx, wy);
    if (front) ctx.rotate(kart.steer * 0.45);
    roundedRect(ctx, -8, -5, 16, 10, 4); ctx.fill();
    ctx.fillStyle = '#c9ced8';
    ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1c1e24';
    ctx.restore();
  }

  // Chassis, nose cone, side pods and rear wing.
  ctx.fillStyle = trim;
  roundedRect(ctx, -25, -15, 14, 30, 5); ctx.fill();          // rear wing slab
  ctx.fillStyle = body;
  roundedRect(ctx, -22, -14, 40, 28, 10); ctx.fill();         // main body
  ctx.beginPath();                                            // nose
  ctx.moveTo(14, -11); ctx.lineTo(31, -4); ctx.lineTo(31, 4); ctx.lineTo(14, 11);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = trim;
  roundedRect(ctx, -6, -17, 20, 7, 3); ctx.fill();            // side pods
  roundedRect(ctx, -6, 10, 20, 7, 3); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  roundedRect(ctx, 12, -4, 15, 8, 4); ctx.fill();             // nose stripe

  // Seat, driver suit and helmet with a visor.
  ctx.fillStyle = '#23262f';
  roundedRect(ctx, -14, -10, 18, 20, 7); ctx.fill();
  ctx.fillStyle = trim;
  ctx.beginPath(); ctx.arc(-4, 0, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = helmet;
  ctx.beginPath(); ctx.arc(-3, 0, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(-3, 0, 8, -0.7, 0.7); ctx.lineTo(-3, 0); ctx.fill();
  ctx.fillStyle = '#17324a';
  roundedRect(ctx, 1, -6, 6, 12, 3); ctx.fill();              // visor

  // Steering wheel the driver is holding.
  ctx.strokeStyle = '#14161c';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(7, 0, 6, 0, Math.PI * 2); ctx.stroke();

  ctx.restore();

  if (kart.shieldTime > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    const pulse = 1 + Math.sin(time * 5) * 0.05;
    ctx.strokeStyle = 'rgba(120,220,255,0.9)';
    ctx.lineWidth = 3;
    ctx.fillStyle = 'rgba(120,220,255,0.16)';
    ctx.beginPath(); ctx.arc(0, 0, 36 * pulse, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(0, 0, 36 * pulse, -2.4, -1.2); ctx.stroke();
    ctx.restore();
  }

  if (!showTag) return;
  // Name tag; the player's gets a bouncing marker arrow as well.
  ctx.save();
  ctx.translate(kart.x, kart.y - 40);
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const label = `${ordinal(kart.racePosition)} ${kart.name}`;
  const w = ctx.measureText(label).width + 14;
  ctx.fillStyle = isPlayer ? 'rgba(255,207,63,0.92)' : 'rgba(16,24,32,0.62)';
  roundedRect(ctx, -w / 2, -11, w, 20, 10); ctx.fill();
  ctx.fillStyle = isPlayer ? '#4a3200' : '#ffffff';
  ctx.fillText(label, 0, 4);
  if (isPlayer) {
    const bounce = Math.sin(time * 5) * 3;
    ctx.fillStyle = '#ffcf3f';
    ctx.beginPath();
    ctx.moveTo(-8, -26 + bounce); ctx.lineTo(8, -26 + bounce); ctx.lineTo(0, -14 + bounce);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

export function drawParticles(ctx, particles) {
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.colour.replace('A', String(alpha * p.alpha));
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (p.grow ? 2 - alpha : 1), 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawWorld(ctx, game, camera) {
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);
  drawGrass(ctx, camera);
  drawRoad(ctx, game.track, game.time);
  drawBoostPads(ctx, game.pads, game.time);
  drawScenery(ctx, game.scenery, camera);
  drawItemBoxes(ctx, game.items.boxes, game.time);
  drawPeelsAndSeekers(ctx, game.items, game.time);
  const sorted = [...game.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, game.time, kart.index === 0);
  drawParticles(ctx, game.particles);
  ctx.restore();

  // Vignette to seat the scene.
  const vignette = ctx.createRadialGradient(
    VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(6,24,20,0.34)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

// ------------------------------------------------------------------- HUD

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(10,26,30,${alpha})`;
  roundedRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawMinimap(ctx, game) {
  const w = 252;
  const h = 196;
  const x = VIEW_W - w - 18;
  const y = 18;
  panel(ctx, x, y, w, h, 0.55);
  const pts = game.track.points;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const scale = Math.min((w - 28) / (maxX - minX), (h - 54) / (maxY - minY));
  const ox = x + w / 2 - (minX + maxX) / 2 * scale;
  const oy = y + h / 2 + 14 - (minY + maxY) / 2 * scale;
  ctx.beginPath();
  pts.forEach((p, i) => {
    const px = ox + p.x * scale;
    const py = oy + p.y * scale;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.lineWidth = 11;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#4a4f5a';
  ctx.stroke();
  // Start line tick.
  const start = pts[0];
  ctx.fillStyle = '#ffcf3f';
  ctx.fillRect(ox + start.x * scale - 2, oy + start.y * scale - 7, 4, 14);
  for (const kart of game.karts) {
    ctx.fillStyle = kart.colours.body;
    ctx.strokeStyle = kart.index === 0 ? '#ffffff' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = kart.index === 0 ? 2.5 : 1.2;
    ctx.beginPath();
    ctx.arc(ox + kart.x * scale, oy + kart.y * scale, kart.index === 0 ? 6 : 4.6, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PALM COAST CIRCUIT', x + w / 2, y + 20);
}

function drawItemSlot(ctx, game) {
  const player = game.karts[0];
  const x = 22;
  const y = VIEW_H - 128;
  panel(ctx, x, y, 108, 108, 0.66);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ITEM  [Space]', x + 54, y + 20);
  const spinning = player.itemRoulette > 0;
  const shown = spinning
    ? Object.keys(ITEMS)[Math.floor(game.time * 14) % Object.keys(ITEMS).length]
    : player.item;
  if (shown) {
    const item = ITEMS[shown];
    ctx.fillStyle = item.colour;
    ctx.beginPath(); ctx.arc(x + 54, y + 56, 27, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(x + 45, y + 46, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#17324a';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.glyph, x + 54, y + 58);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    const suffix = shown === 'triple' && player.tripleLeft ? ` ×${player.tripleLeft}` : '';
    ctx.fillText(spinning ? '···' : item.name + suffix, x + 54, y + 100);
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    roundedRect(ctx, x + 28, y + 30, 52, 52, 12);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('drive through', x + 54, y + 84);
    ctx.fillText('a ? box', x + 54, y + 100);
  }
}

export function drawHud(ctx, game) {
  const player = game.karts[0];
  // Position and lap, top left, big enough to read at a glance.
  panel(ctx, 18, 18, 238, 118, 0.6);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffcf3f';
  ctx.font = '900 62px system-ui, sans-serif';
  ctx.fillText(ordinal(player.racePosition), 34, 84);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 150, 58);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(`TIME ${formatTime(game.raceTime)}`, 150, 84);
  const best = player.lapTimes.length ? Math.min(...player.lapTimes) : null;
  ctx.fillText(`BEST ${best ? formatTime(best) : '--:--.-'}`, 150, 108);
  // Live standings strip under the position panel.
  const order = [...game.karts].sort((a, b) => a.racePosition - b.racePosition);
  order.forEach((kart, i) => {
    const x = 18 + i * 58;
    ctx.fillStyle = kart.index === 0 ? 'rgba(255,207,63,0.92)' : 'rgba(10,26,30,0.6)';
    roundedRect(ctx, x, 146, 52, 30, 9);
    ctx.fill();
    ctx.fillStyle = kart.colours.body;
    ctx.beginPath(); ctx.arc(x + 13, 161, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = kart.index === 0 ? '#4a3200' : '#ffffff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(kart.name.slice(0, 4), x + 23, 165);
  });

  drawMinimap(ctx, game);
  drawItemSlot(ctx, game);

  // Speedometer, bottom right.
  const speed = Math.abs(forwardSpeed(player));
  const kmh = Math.round(speed * 0.36);
  panel(ctx, VIEW_W - 196, VIEW_H - 104, 178, 86, 0.6);
  ctx.textAlign = 'right';
  ctx.fillStyle = player.boostTime > 0 ? '#7ce7ff' : '#ffffff';
  ctx.font = '900 46px system-ui, sans-serif';
  ctx.fillText(String(kmh), VIEW_W - 78, VIEW_H - 44);
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText('km/h', VIEW_W - 34, VIEW_H - 44);
  // Drift charge bar.
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundedRect(ctx, VIEW_W - 182, VIEW_H - 34, 150, 9, 5); ctx.fill();
  if (player.driftCharge > 0.03) {
    ctx.fillStyle = player.driftCharge > 0.55 ? '#ff9f43' : '#4fc3f7';
    roundedRect(ctx, VIEW_W - 182, VIEW_H - 34,
      150 * Math.min(1, player.driftCharge / 1.1), 9, 5);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('DRIFT', VIEW_W - 182, VIEW_H - 40);

  if (game.banner && game.time < game.banner.until) {
    const age = game.banner.until - game.time;
    const scale = age > 1.7 && age < 2.2 ? 1 + (age - 1.7) * 1.6 : 1;
    ctx.save();
    ctx.translate(VIEW_W / 2, 168);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(1, age * 2.2);
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(10,26,30,0.75)';
    ctx.strokeText(game.banner.text, 0, 0);
    ctx.fillStyle = game.banner.colour || '#ffcf3f';
    ctx.fillText(game.banner.text, 0, 0);
    ctx.restore();
  }

  if (game.wrongWay) {
    ctx.fillStyle = Math.floor(game.time * 3) % 2 ? '#ff5d5d' : '#ffffff';
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WRONG WAY!', VIEW_W / 2, 240);
  }
}

export function drawCountdown(ctx, game) {
  const step = Math.min(3, Math.ceil(game.countdown));
  const label = game.countdown > 0 ? String(step) : 'GO!';
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2 - 40);
  const pulse = 1 + (game.countdown % 1) * 0.35;
  ctx.scale(pulse, pulse);
  ctx.font = '900 118px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 18;
  ctx.strokeStyle = 'rgba(10,26,30,0.8)';
  ctx.strokeText(label, 0, 50);
  ctx.fillStyle = label === 'GO!' ? '#5ee06e' : '#ffcf3f';
  ctx.fillText(label, 0, 50);
  ctx.restore();
  // Start lights.
  for (let i = 0; i < 3; i++) {
    const lit = game.countdown > 0 && step <= 3 - i;
    ctx.fillStyle = 'rgba(10,26,30,0.75)';
    ctx.beginPath(); ctx.arc(VIEW_W / 2 - 64 + i * 64, 108, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = game.countdown <= 0 ? '#5ee06e' : lit ? '#ff4747' : '#5a2b2b';
    ctx.beginPath(); ctx.arc(VIEW_W / 2 - 64 + i * 64, 108, 19, 0, Math.PI * 2); ctx.fill();
  }
}

// ------------------------------------------------------------- overlays

export function drawMenu(ctx, game, buttons) {
  ctx.fillStyle = 'rgba(7,30,32,0.42)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.font = '900 92px system-ui, sans-serif';
  ctx.lineWidth = 16;
  ctx.strokeStyle = 'rgba(10,26,30,0.85)';
  ctx.strokeText('PALM DRIFT', VIEW_W / 2, 138);
  const titleGradient = ctx.createLinearGradient(0, 60, 0, 150);
  titleGradient.addColorStop(0, '#fff3b0');
  titleGradient.addColorStop(0.55, '#ffcf3f');
  titleGradient.addColorStop(1, '#ff8a3d');
  ctx.fillStyle = titleGradient;
  ctx.fillText('PALM DRIFT', VIEW_W / 2, 138);
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.lineWidth = 11;
  ctx.strokeText('KART GP', VIEW_W / 2, 202);
  ctx.fillStyle = '#7ce7ff';
  ctx.fillText('KART GP', VIEW_W / 2, 202);
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Eight karts · three laps · one very smug banana', VIEW_W / 2, 244);

  panel(ctx, VIEW_W / 2 - 330, 282, 660, 196, 0.72);
  ctx.font = '19px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  const lines = [
    'Drive      ↑ ↓ ← →   or   W A S D',
    'Drift      hold Shift in corners, release for a mini-turbo',
    'Item       Space / E   (or click) — boxes refill every 6 s',
    'Pause P · Restart R · Sound M',
    'Finish first over 3 laps. The back of the pack draws stronger items,',
    'so no lead is ever quite safe.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 322 + i * 27));

  drawButton(ctx, buttons.start, 'START RACE', game.time);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText('or press Enter', VIEW_W / 2, buttons.start.y + buttons.start.h + 28);
}

export function drawButton(ctx, rect, label, time) {
  const pulse = 1 + Math.sin(time * 4) * 0.02;
  ctx.save();
  ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  roundedRect(ctx, -rect.w / 2, -rect.h / 2 + 6, rect.w, rect.h, 18); ctx.fill();
  const gradient = ctx.createLinearGradient(0, -rect.h / 2, 0, rect.h / 2);
  gradient.addColorStop(0, '#5ee06e');
  gradient.addColorStop(1, '#27a844');
  ctx.fillStyle = gradient;
  roundedRect(ctx, -rect.w / 2, -rect.h / 2, rect.w, rect.h, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 2);
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
}

export function drawResults(ctx, game, buttons) {
  ctx.fillStyle = 'rgba(7,30,32,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const player = game.karts[0];
  ctx.textAlign = 'center';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(10,26,30,0.85)';
  const headline = player.racePosition === 1 ? 'YOU WIN!'
    : `FINISHED ${ordinal(player.racePosition).toUpperCase()}`;
  ctx.strokeText(headline, VIEW_W / 2, 90);
  ctx.fillStyle = player.racePosition === 1 ? '#ffcf3f' : '#ffffff';
  ctx.fillText(headline, VIEW_W / 2, 90);

  // Podium blocks for the top three.
  const order = [...game.karts].sort((a, b) => a.racePosition - b.racePosition);
  const podium = [order[1], order[0], order[2]];
  const heights = [86, 128, 62];
  podium.forEach((kart, i) => {
    if (!kart) return;
    const x = VIEW_W / 2 - 240 + i * 170;
    const y = 342 - heights[i];
    ctx.fillStyle = ['#c9ced8', '#ffcf3f', '#e09a5a'][i];
    roundedRect(ctx, x, y, 150, heights[i], 10); ctx.fill();
    ctx.fillStyle = 'rgba(10,26,30,0.8)';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.fillText(String(kart.racePosition), x + 75, y + 52);
    ctx.save();
    ctx.translate(x + 75, y - 34);
    ctx.scale(1.25, 1.25);
    ctx.translate(-kart.x, -kart.y);
    const savedAngle = kart.angle;
    kart.angle = -Math.PI / 2;
    drawKart(ctx, { ...kart, angle: -Math.PI / 2, racePosition: kart.racePosition },
      game.time, kart.index === 0, false);
    kart.angle = savedAngle;
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText(kart.name, x + 75, y - 88);
  });

  panel(ctx, VIEW_W / 2 - 300, 358, 600, 248, 0.74);
  order.forEach((kart, i) => {
    const y = 392 + i * 27;
    ctx.fillStyle = kart.index === 0 ? '#ffcf3f' : '#ffffff';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${ordinal(i + 1)}`, VIEW_W / 2 - 262, y);
    ctx.fillStyle = kart.colours.body;
    ctx.beginPath(); ctx.arc(VIEW_W / 2 - 196, y - 6, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = kart.index === 0 ? '#ffcf3f' : '#ffffff';
    ctx.fillText(kart.name, VIEW_W / 2 - 176, y);
    ctx.textAlign = 'right';
    const best = kart.lapTimes.length ? Math.min(...kart.lapTimes) : null;
    ctx.fillText(
      kart.finished ? formatTime(kart.finishTime) : 'racing…',
      VIEW_W / 2 + 150, y);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(best ? `best ${formatTime(best)}` : '', VIEW_W / 2 + 262, y);
  });
  drawButton(ctx, buttons.again, 'RACE AGAIN', game.time);
}

export function drawPaused(ctx, buttons, time) {
  ctx.fillStyle = 'rgba(7,30,32,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('PAUSED', VIEW_W / 2, 300);
  drawButton(ctx, buttons.resume, 'RESUME', time);
}
