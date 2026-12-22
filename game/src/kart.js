// Kart handling and the rival drivers. A kart is a point with a heading and
// a velocity vector; grip bleeds off the sideways part of the velocity, so
// holding drift keeps that slide alive and charges a mini-turbo. The AI
// aims at a point ahead on the centreline, brakes for curvature, hunts item
// boxes and makes small human mistakes.

import { pointAt, locateOnTrack } from './track.js';

export const RACERS = [
  { name: 'YOU', body: '#ffcf3f', trim: '#e2492f', helmet: '#fff4e0' },
  { name: 'MANGO', body: '#ff8a3d', trim: '#7a2d12', helmet: '#ffe9d2' },
  { name: 'CORAL', body: '#ff5d73', trim: '#8e1f38', helmet: '#ffe3ea' },
  { name: 'LAGOON', body: '#22b8cf', trim: '#0c5a6e', helmet: '#e0fbff' },
  { name: 'PALM', body: '#3fbf5a', trim: '#14532d', helmet: '#e6ffe9' },
  { name: 'GRAPE', body: '#9b5de5', trim: '#4a1d7a', helmet: '#f3e8ff' },
  { name: 'COCOA', body: '#b07d4f', trim: '#5b3a1e', helmet: '#fff1e0' },
  { name: 'PEARL', body: '#e8ecf4', trim: '#5b6b8c', helmet: '#ffffff' },
];

const MAX_SPEED = 430;        // world units per second on tarmac
const BOOST_SPEED = 590;
const GRASS_SPEED = 215;

export function makeKart(index, slot, skill, random) {
  return {
    index,
    name: RACERS[index].name,
    colours: RACERS[index],
    x: slot.x, y: slot.y,
    angle: slot.angle,
    vx: 0, vy: 0,
    steer: 0,
    drifting: false,
    driftCharge: 0,
    boostTime: 0,
    spinTime: 0,
    shieldTime: 0,
    item: null,
    itemRoulette: 0,
    trackIndex: slot.index,
    s: slot.s,
    lateral: slot.lateral,
    lap: 1,
    lapStart: 0,
    lapTimes: [],
    totalProgress: slot.s,
    racePosition: index + 1,
    finished: false,
    finishTime: 0,
    skill,                       // 0..1, AI pace and tidiness
    lane: (random() - 0.5) * 70,
    laneTimer: random() * 4,
    wobble: random() * Math.PI * 2,
    exhaust: 0,
  };
}

export function forwardSpeed(kart) {
  return kart.vx * Math.cos(kart.angle) + kart.vy * Math.sin(kart.angle);
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// One physics step. input = {throttle -1..1, steer -1..1, drift bool}.
// Returns events worth a sound or a particle burst.
export function stepKart(kart, input, track, dt, raceTime) {
  const events = [];
  const fx = Math.cos(kart.angle);
  const fy = Math.sin(kart.angle);
  const speed = forwardSpeed(kart);
  const sideSpeed = -kart.vx * fy + kart.vy * fx;
  const onRoad = Math.abs(kart.lateral) <= track.width / 2 + 6;

  if (kart.spinTime > 0) {
    kart.spinTime -= dt;
    kart.angle += dt * 11;
    kart.vx *= Math.pow(0.12, dt);
    kart.vy *= Math.pow(0.12, dt);
  } else {
    const topSpeed = kart.boostTime > 0 ? BOOST_SPEED
      : onRoad ? MAX_SPEED : GRASS_SPEED;
    const engine = input.throttle > 0 ? 340 : input.throttle < 0 ? -260 : 0;
    if (input.throttle > 0 && speed < topSpeed) {
      kart.vx += fx * engine * dt * (1 - Math.max(0, speed) / (topSpeed * 1.35));
      kart.vy += fy * engine * dt * (1 - Math.max(0, speed) / (topSpeed * 1.35));
    } else if (input.throttle < 0 && speed > -130) {
      kart.vx += fx * engine * dt;
      kart.vy += fy * engine * dt;
    }
    if (kart.boostTime > 0) {
      kart.boostTime -= dt;
      kart.vx += fx * 520 * dt;
      kart.vy += fy * 520 * dt;
    }

    // Steering bites harder at speed; drifting turns sharper and slides.
    const wantDrift = input.drift && Math.abs(input.steer) > 0.25
      && speed > 190 && onRoad;
    if (wantDrift && !kart.drifting) events.push('driftStart');
    if (!wantDrift && kart.drifting && kart.driftCharge > 0.55) {
      kart.boostTime = Math.max(kart.boostTime, 0.45 + kart.driftCharge * 0.5);
      events.push('driftBoost');
    }
    kart.drifting = wantDrift;
    if (kart.drifting) kart.driftCharge = Math.min(1.4, kart.driftCharge + dt);
    else kart.driftCharge = Math.max(0, kart.driftCharge - dt * 3);

    const speedFactor = Math.min(1, Math.abs(speed) / 240);
    const turnRate = (kart.drifting ? 2.55 : 1.95) * speedFactor;
    kart.angle += input.steer * turnRate * dt * (speed < 0 ? -1 : 1);
    kart.steer += (input.steer - kart.steer) * Math.min(1, dt * 10);
  }

  // Grip: kill sideways velocity. Drifting keeps a third of the slide,
  // grass keeps more of it and drags hard.
  const grip = kart.drifting ? 2.1 : onRoad ? 9.5 : 4.2;
  const bleed = Math.min(1, grip * dt);
  kart.vx += fy * sideSpeed * bleed;
  kart.vy += -fx * sideSpeed * bleed;
  const drag = onRoad ? 0.55 : 1.7;
  const keep = Math.pow(0.5, drag * dt * (Math.abs(speed) > 40 ? 1 : 2.2));
  kart.vx *= keep;
  kart.vy *= keep;

  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;

  // Soft fence well out on the grass so nobody gets lost in the palms.
  const located = locateOnTrack(track, kart.x, kart.y, kart.trackIndex);
  kart.trackIndex = located.index;
  kart.lateral = located.lateral;
  if (Math.abs(located.lateral) > track.width / 2 + 150) {
    const spot = pointAt(track, located.s,
      Math.sign(located.lateral) * (track.width / 2 + 150));
    kart.x = spot.x;
    kart.y = spot.y;
    kart.vx *= 0.6;
    kart.vy *= 0.6;
  }

  // Lap and progress bookkeeping. Progress unwraps the centreline so the
  // ranking is a single number per kart.
  const prevS = kart.s;
  kart.s = located.s;
  let delta = kart.s - prevS;
  if (delta < -track.length / 2) delta += track.length;
  if (delta > track.length / 2) delta -= track.length;
  kart.totalProgress += delta;
  kart.shieldTime = Math.max(0, kart.shieldTime - dt);
  kart.exhaust = Math.max(0, kart.exhaust - dt);
  return events;
}

// The rival driver: pure-pursuit steering to a lookahead point, throttle
// from upcoming curvature, a wandering racing lane, and rubber-banding
// gentle enough that a good player still pulls away.
export function aiInput(kart, track, karts, dt, raceTime, random) {
  // Finished karts keep cruising the circuit behind the results board.
  kart.laneTimer -= dt;
  if (kart.laneTimer <= 0) {
    kart.laneTimer = 2.5 + random() * 4;
    kart.lane = (random() - 0.5) * 84;
  }
  const speed = forwardSpeed(kart);
  const lookahead = 90 + Math.max(0, speed) * 0.55;
  const target = pointAt(track, kart.totalProgress + lookahead, kart.lane);
  const wanted = Math.atan2(target.y - kart.y, target.x - kart.x);
  const error = wrapAngle(wanted - kart.angle);
  const steer = Math.max(-1, Math.min(1, error * 2.4));

  // Brake for the tightest curve in the next stretch, by skill.
  let worstCurve = 0;
  for (let ahead = 60; ahead < 420; ahead += 60) {
    const probe = pointAt(track, kart.totalProgress + ahead, 0);
    worstCurve = Math.max(worstCurve, Math.abs(probe.curve));
  }
  const cornerSpeed = 470 - worstCurve * 5200 * (1.12 - kart.skill * 0.35);
  const player = karts[0];
  const gap = kart.totalProgress - player.totalProgress;
  const rubberBand = Math.max(-26, Math.min(30, -gap * 0.012));
  const pace = (0.80 + kart.skill * 0.14) * MAX_SPEED + rubberBand;
  const targetSpeed = Math.min(pace, Math.max(215, cornerSpeed));
  let throttle = speed < targetSpeed ? 1 : speed > targetSpeed + 46 ? -0.7 : 0.25;
  if (kart.finished) throttle = Math.min(throttle, 0.45);
  const drift = Math.abs(error) > 0.42 && speed > 270 && kart.skill > 0.45;
  return { throttle, steer, drift };
}

// Kart-to-kart bumps: circle push-apart with a little velocity swap, so a
// shove into the grass is possible but nobody tunnels through a rival.
export function collideKarts(karts) {
  const bumps = [];
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i];
      const b = karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = 34;
      if (dist === 0 || dist >= minDist) continue;
      const push = (minDist - dist) / 2;
      const nx = dx / dist;
      const ny = dy / dist;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        a.vx += nx * rel * 0.55; a.vy += ny * rel * 0.55;
        b.vx -= nx * rel * 0.55; b.vy -= ny * rel * 0.55;
        bumps.push([a, b, -rel]);
      }
    }
  }
  return bumps;
}
