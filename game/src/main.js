// Palm Drift Kart GP — game loop and race direction. States: menu (the
// whole circuit and grid on show), countdown, racing, paused, results.
// The player drives with keys or mouse; seven rivals are AI. A ?shot=
// query stages deterministic scenes (menu, grid, race, finish) so the
// entry screenshots are real frames of the real game.

import {
  buildTrack, gridSlots, itemBoxRows, boostPads, scatterScenery,
  seededRandom, TOTAL_LAPS,
} from './track.js';
import { makeKart, stepKart, aiInput, collideKarts, forwardSpeed } from './kart.js';
import {
  makeItemState, collectBoxes, tickBoxes, tickRoulette, useItem, stepItems,
} from './items.js';
import { makeAudio } from './audio.js';
import {
  VIEW_W, VIEW_H, drawWorld, drawHud, drawCountdown, drawMenu,
  drawResults, drawPaused, ordinal, formatTime,
} from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const audio = makeAudio();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 7);

const buttons = {
  start: { x: VIEW_W / 2 - 170, y: 512, w: 340, h: 68 },
  again: { x: VIEW_W / 2 - 170, y: 626, w: 340, h: 62 },
  resume: { x: VIEW_W / 2 - 150, y: 340, w: 300, h: 62 },
};

let game;

function newRace() {
  const random = seededRandom(seed * 1000 + 17);
  const track = buildTrack();
  const slots = gridSlots(track);
  // The player starts 4th: close enough to fight for the lead, far enough
  // that the first corner is a proper scramble. Pole goes to the best AI.
  const gridOrder = [3, 0, 1, 2, 4, 5, 6, 7];
  const skills = [1, 0.92, 0.86, 0.8, 0.74, 0.68, 0.62, 0.56];
  const karts = gridOrder.map((slotIndex, racerIndex) =>
    makeKart(racerIndex, slots[slotIndex], skills[racerIndex], random));
  karts.forEach((kart) => { kart.racePosition = gridOrder[kart.index] + 1; });
  return {
    state: 'menu',
    time: 0,
    raceTime: 0,
    countdown: 3.6,
    countdownBeep: 4,
    track,
    karts,
    items: makeItemState(itemBoxRows(track)),
    pads: boostPads(track),
    scenery: scatterScenery(track, seed),
    particles: [],
    random,
    banner: null,
    wrongWay: false,
    finishOrder: [],
    camera: { x: 1300, y: 900, zoom: 0.42 },
    shake: 0,
  };
}

function announce(text, colour = '#ffcf3f', seconds = 2.1) {
  game.banner = { text, colour, until: game.time + seconds };
  statusLine.textContent = text;
}

function spawnParticles(x, y, count, colour, speed, size, life, grow = false) {
  for (let i = 0; i < count; i++) {
    const a = game.random() * Math.PI * 2;
    const v = speed * (0.3 + game.random() * 0.7);
    game.particles.push({
      x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: life * (0.6 + game.random() * 0.7),
      maxLife: life,
      size: size * (0.7 + game.random() * 0.7),
      colour, alpha: 0.85, grow,
    });
  }
  if (game.particles.length > 700) {
    game.particles.splice(0, game.particles.length - 700);
  }
}

// ----------------------------------------------------------------- input

const keys = new Set();
let mouseDown = false;
let mouseX = VIEW_W / 2;

function playerInput() {
  const left = keys.has('arrowleft') || keys.has('a');
  const right = keys.has('arrowright') || keys.has('d');
  const up = keys.has('arrowup') || keys.has('w');
  const down = keys.has('arrowdown') || keys.has('s');
  let steer = (right ? 1 : 0) - (left ? 1 : 0);
  let throttle = (up ? 1 : 0) - (down ? 1 : 0);
  // Mouse driving: hold to accelerate, steer toward the pointer side.
  if (mouseDown && game.state === 'racing') {
    throttle = 1;
    const offset = (mouseX - VIEW_W / 2) / (VIEW_W / 2);
    if (Math.abs(offset) > 0.08) steer = Math.max(-1, Math.min(1, offset * 1.6));
  }
  return {
    throttle,
    steer,
    drift: keys.has('shift') || keys.has('x'),
  };
}

function startRace() {
  audio.unlock();
  if (game.state === 'results' || game.state === 'menu') {
    const keepState = game.state;
    game = newRace();
    game.state = 'countdown';
    game.countdown = 3.6;
    game.countdownBeep = 4;
    void keepState;
  }
}

function firePlayerItem() {
  const player = game.karts[0];
  const event = useItem(game.items, player, game.karts);
  if (!event) return;
  if (event === 'turbo') { audio.boost(); announce('TURBO!', '#ff9f43', 0.9); }
  if (event === 'shield') audio.shield();
  if (event === 'seeker') announce('SEEKER AWAY!', '#e0aaff', 1.1);
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
    event.preventDefault();
  }
  keys.add(key === ' ' ? 'space' : key);
  if (event.repeat) return;
  audio.unlock();
  if (key === 'enter' && (game.state === 'menu' || game.state === 'results')) startRace();
  if ((key === ' ' || key === 'e') && game.state === 'racing') firePlayerItem();
  if (key === 'p' || key === 'escape') {
    if (game.state === 'racing') { game.state = 'paused'; audio.silence(); }
    else if (game.state === 'paused') game.state = 'racing';
  }
  if (key === 'r' && game.state !== 'menu') { game = newRace(); startRace(); }
  if (key === 'm') announce(audio.toggleMute() ? 'SOUND OFF' : 'SOUND ON', '#ffffff', 1);
});
window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  keys.delete(key === ' ' ? 'space' : key);
});

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width * VIEW_W,
    y: (event.clientY - rect.top) / rect.height * VIEW_H,
  };
}
function inside(point, rect) {
  return point.x >= rect.x && point.x <= rect.x + rect.w
    && point.y >= rect.y && point.y <= rect.y + rect.h;
}
canvas.addEventListener('pointerdown', (event) => {
  audio.unlock();
  const point = canvasPoint(event);
  mouseX = point.x;
  if (game.state === 'menu' && inside(point, buttons.start)) { startRace(); return; }
  if (game.state === 'results' && inside(point, buttons.again)) { startRace(); return; }
  if (game.state === 'paused' && inside(point, buttons.resume)) {
    game.state = 'racing';
    return;
  }
  mouseDown = true;
  // A quick click during the race also fires the item.
  if (game.state === 'racing' && game.karts[0].item) firePlayerItem();
});
canvas.addEventListener('pointermove', (event) => { mouseX = canvasPoint(event).x; });
window.addEventListener('pointerup', () => { mouseDown = false; });
window.addEventListener('blur', () => { keys.clear(); mouseDown = false; });

// ------------------------------------------------------------- race logic

function updatePositions() {
  const order = [...game.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  order.forEach((kart, i) => { kart.racePosition = i + 1; });
  return order;
}

function checkLap(kart) {
  const lapProgress = kart.totalProgress / game.track.length;
  const completedLaps = Math.floor(lapProgress);
  if (kart.finished) return;
  if (completedLaps >= TOTAL_LAPS) {
    kart.finished = true;
    kart.finishTime = game.raceTime;
    game.finishOrder.push(kart);
    if (kart.index === 0) {
      announce(kart.racePosition === 1 ? 'YOU WIN!' : 'FINISH!', '#5ee06e', 3);
      audio.fanfare();
      spawnParticles(kart.x, kart.y, 90, 'rgba(255,207,63,A)', 260, 5, 1.4);
      spawnParticles(kart.x, kart.y, 60, 'rgba(124,231,255,A)', 200, 4, 1.6);
      game.state = 'results';
      audio.silence();
    }
    return;
  }
  if (completedLaps + 1 > kart.lap && kart.totalProgress > 0) {
    const lapTime = game.raceTime - kart.lapStart;
    if (lapTime > 5) kart.lapTimes.push(lapTime);
    kart.lapStart = game.raceTime;
    kart.lap = completedLaps + 1;
    if (kart.index === 0) {
      if (kart.lap === TOTAL_LAPS) {
        announce('FINAL LAP!', '#ff5d73', 2.2);
        audio.lap();
      } else if (kart.lap > 1) {
        announce(`LAP ${kart.lap} — ${formatTime(lapTime)}`, '#ffffff', 2);
        audio.lap();
      }
    }
  }
}

function stepRace(dt, autopilot = false) {
  game.raceTime += dt;
  tickBoxes(game.items, dt);
  for (const kart of game.karts) {
    const input = kart.index === 0 && !autopilot
      ? playerInput()
      : aiInput(kart, game.track, game.karts, dt, game.raceTime, game.random);
    const events = stepKart(kart, input, game.track, dt, game.raceTime);
    if (kart.index === 0 && events.includes('driftBoost')) audio.boost();

    // Boost pads.
    for (const pad of game.pads) {
      const dx = kart.x - pad.x;
      const dy = kart.y - pad.y;
      if (dx * dx + dy * dy < 44 * 44 && kart.boostTime < 0.4) {
        kart.boostTime = 0.85;
        if (kart.index === 0) audio.boost();
        spawnParticles(kart.x, kart.y, 10, 'rgba(124,231,255,A)', 130, 4, 0.5);
      }
    }

    if (!kart.finished && collectBoxes(game.items, kart, dt, game.random) && kart.index === 0) {
      audio.pickup();
      spawnParticles(kart.x, kart.y, 14, 'rgba(124,231,255,A)', 150, 4, 0.6);
    }
    if (tickRoulette(kart, dt) && kart.index === 0) audio.itemReady();

    // AI spends items with a little theatre: seekers at once, peels when
    // someone is close behind, turbos on straights.
    if (!kart.finished && (kart.index !== 0 || autopilot) && kart.item
      && game.random() < dt * 0.4) {
      useItem(game.items, kart, game.karts);
    }

    // Drift smoke and boost trail.
    if (kart.drifting && game.random() < 0.75) {
      spawnParticles(
        kart.x - Math.cos(kart.angle) * 18, kart.y - Math.sin(kart.angle) * 18,
        1, kart.driftCharge > 0.55
          ? 'rgba(255,170,60,A)' : 'rgba(240,240,240,A)',
        36, 6, 0.55, true);
    }
    if (kart.boostTime > 0 && game.random() < 0.6) {
      spawnParticles(
        kart.x - Math.cos(kart.angle) * 26, kart.y - Math.sin(kart.angle) * 26,
        1, 'rgba(255,150,70,A)', 30, 5, 0.4, true);
    }
    if (Math.abs(kart.lateral) > game.track.width / 2 + 8
      && Math.abs(forwardSpeed(kart)) > 150 && game.random() < 0.5) {
      spawnParticles(kart.x, kart.y, 1, 'rgba(140,110,70,A)', 70, 5, 0.5, true);
    }
    checkLap(kart);
  }

  for (const [a, b, force] of collideKarts(game.karts)) {
    if ((a.index === 0 || b.index === 0) && force > 60) {
      audio.bump();
      game.shake = Math.min(7, force * 0.03);
    }
    spawnParticles((a.x + b.x) / 2, (a.y + b.y) / 2, 5,
      'rgba(255,220,120,A)', 120, 3.5, 0.4);
  }

  for (const event of stepItems(game.items, game.karts, dt)) {
    spawnParticles(event.kart.x, event.kart.y, 26,
      event.type === 'spinOut' ? 'rgba(255,220,80,A)' : 'rgba(140,225,255,A)',
      190, 5, 0.8);
    if (event.kart.index === 0) {
      audio.spin();
      game.shake = 6;
      announce(event.type === 'spinOut' ? 'SPUN OUT!' : 'SHIELD SAVED YOU!',
        event.type === 'spinOut' ? '#ff5d5d' : '#7ce7ff', 1.4);
    } else if (event.type === 'spinOut') {
      announce(`${event.kart.name} SPUN OUT!`, '#ffffff', 1.3);
    }
  }
  updatePositions();

  // Wrong-way detection for the player.
  const player = game.karts[0];
  const roadAngle = game.track.points[player.trackIndex].angle;
  let headingError = player.angle - roadAngle;
  while (headingError > Math.PI) headingError -= Math.PI * 2;
  while (headingError < -Math.PI) headingError += Math.PI * 2;
  game.wrongWay = Math.abs(headingError) > 2.2
    && forwardSpeed(player) > 90 && !player.finished;
}

function stepParticles(dt) {
  for (const p of game.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.pow(0.2, dt);
    p.vy *= Math.pow(0.2, dt);
  }
  game.particles = game.particles.filter((p) => p.life > 0);
}

function updateCamera(dt) {
  const player = game.karts[0];
  let targetX;
  let targetY;
  let targetZoom;
  if (game.state === 'menu') {
    targetX = 1300; targetY = 920; targetZoom = 0.40;
  } else if (game.state === 'results') {
    targetX = player.x; targetY = player.y; targetZoom = 0.85;
  } else {
    const speedRatio = Math.min(1, Math.abs(forwardSpeed(player)) / 560);
    targetX = player.x + player.vx * 0.42;
    targetY = player.y + player.vy * 0.42;
    targetZoom = 1.02 - speedRatio * 0.22;
  }
  const ease = Math.min(1, dt * (game.state === 'menu' ? 1.6 : 4.2));
  game.camera.x += (targetX - game.camera.x) * ease;
  game.camera.y += (targetY - game.camera.y) * ease;
  game.camera.zoom += (targetZoom - game.camera.zoom) * Math.min(1, dt * 2.4);
  game.shake = Math.max(0, game.shake - dt * 26);
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - frame.last) / 1000 || 0.016);
  frame.last = now;
  // Screenshot scenes freeze the staged moment instead of playing on.
  if (shot) { drawShotFrame(); return; }
  game.time += dt;

  if (game.state === 'countdown') {
    game.countdown -= dt;
    const beep = Math.ceil(game.countdown);
    if (beep !== game.countdownBeep && beep >= 0) {
      game.countdownBeep = beep;
      audio.beep(beep === 0);
    }
    if (game.countdown <= -0.55) {
      game.state = 'racing';
      game.karts.forEach((kart) => { kart.lapStart = 0; });
      announce('GO!', '#5ee06e', 1.1);
    }
  } else if (game.state === 'racing') {
    // Fixed substeps keep the physics honest at any refresh rate.
    let remaining = dt;
    while (remaining > 0) {
      const step = Math.min(remaining, 1 / 120);
      stepRace(step);
      remaining -= step;
      if (game.state !== 'racing') break;
    }
    const player = game.karts[0];
    audio.engine(forwardSpeed(player) / 560, player.boostTime > 0);
  } else if (game.state === 'results') {
    // Rivals keep circulating behind the results board.
    let remaining = dt;
    while (remaining > 0) {
      const step = Math.min(remaining, 1 / 120);
      stepRace(step, true);
      remaining -= step;
    }
  }
  stepParticles(dt);
  updateCamera(dt);

  // Letterbox the 1280x720 stage into whatever window we get.
  const scale = Math.min(innerWidth / VIEW_W, innerHeight / VIEW_H);
  canvas.style.width = `${Math.round(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.round(VIEW_H * scale)}px`;
  canvas.width = Math.round(VIEW_W * scale * devicePixelRatio);
  canvas.height = Math.round(VIEW_H * scale * devicePixelRatio);
  ctx.setTransform(canvas.width / VIEW_W, 0, 0, canvas.height / VIEW_H, 0, 0);
  if (game.shake > 0) {
    ctx.translate((game.random() - 0.5) * game.shake,
      (game.random() - 0.5) * game.shake);
  }
  drawWorld(ctx, game, game.camera);
  if (game.state === 'menu') drawMenu(ctx, game, buttons);
  else if (game.state === 'results') drawResults(ctx, game, buttons);
  else if (game.state === 'paused') { drawHud(ctx, game); drawPaused(ctx, buttons, game.time); }
  else {
    drawHud(ctx, game);
    if (game.state === 'countdown') drawCountdown(ctx, game);
  }
}

// ------------------------------------------------------- screenshot scenes
// ?shot=menu|grid|race|finish stages a deterministic moment of the real
// game (the autopilot drives the player's kart) and freezes it, so the
// entry screenshots show exactly what a player sees.

function stageShot(name) {
  game = newRace();
  if (name === 'menu') {
    game.state = 'menu';
    game.camera = { x: 1300, y: 920, zoom: 0.40 };
    game.time = 2.4;
    return;
  }
  game.state = 'racing';
  if (name === 'grid') {
    game.state = 'countdown';
    game.countdown = 2.4;
    const player = game.karts[0];
    game.camera = { x: player.x + 130, y: player.y - 30, zoom: 0.92 };
    game.time = 1.2;
    return;
  }
  // race / finish: fast-forward the real simulation with an autopilot.
  const seconds = name === 'finish' ? 400 : 21;
  const step = 1 / 60;
  for (let t = 0; t < seconds; t += step) {
    game.time += step;
    stepRace(step, true);
    stepParticles(step);
    if (name === 'race' && t > 18 && !game.karts[0].item
      && game.karts[0].itemRoulette <= 0) {
      game.karts[0].item = 'seeker';
    }
    if (game.state === 'results') break;
  }
  if (name === 'finish' && game.state !== 'results') {
    // Autopilot came home outside the top spot or is still out: close the
    // race out on current standings so the board is complete.
    updatePositions();
    game.karts.forEach((kart) => {
      if (!kart.finished) {
        kart.finished = true;
        kart.finishTime = game.raceTime
          + Math.max(0, (TOTAL_LAPS * game.track.length - kart.totalProgress)) / 380;
      }
    });
    updatePositions();
    game.state = 'results';
  }
  const player = game.karts[0];
  game.camera = {
    x: player.x + player.vx * 0.35,
    y: player.y + player.vy * 0.35,
    zoom: name === 'finish' ? 0.85 : 0.94,
  };
  if (name === 'race') {
    announce(`LAP ${Math.min(player.lap, TOTAL_LAPS)} — ${ordinal(player.racePosition)} PLACE`,
      '#ffffff', 30);
  }
}

function drawShotFrame() {
  const scale = Math.min(innerWidth / VIEW_W, innerHeight / VIEW_H);
  canvas.width = Math.round(VIEW_W * scale * devicePixelRatio);
  canvas.height = Math.round(VIEW_H * scale * devicePixelRatio);
  ctx.setTransform(canvas.width / VIEW_W, 0, 0, canvas.height / VIEW_H, 0, 0);
  drawWorld(ctx, game, game.camera);
  if (game.state === 'menu') drawMenu(ctx, game, buttons);
  else if (game.state === 'results') drawResults(ctx, game, buttons);
  else {
    drawHud(ctx, game);
    if (game.state === 'countdown') drawCountdown(ctx, game);
  }
}

game = newRace();
if (shot) stageShot(shot);
requestAnimationFrame(frame);
