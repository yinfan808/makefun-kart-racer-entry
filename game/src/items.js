// Items: what the glowing boxes hand out, and what happens when they are
// used. The further back you are, the stronger the draw — the classic
// kart-racer catch-up rule, stated plainly so races stay close.

export const ITEMS = {
  turbo: { name: 'Turbo Can', colour: '#ff7847', glyph: '»' },
  shield: { name: 'Bubble Shield', colour: '#4fc3f7', glyph: '◯' },
  peel: { name: 'Banana Peel', colour: '#ffe14d', glyph: '◠' },
  seeker: { name: 'Seeker Orb', colour: '#c86bff', glyph: '◎' },
  triple: { name: 'Triple Turbo', colour: '#ff4d6d', glyph: '»»' },
};

// Weighted draw by race position (1 = leading). Leaders mostly get a peel
// to defend with; the back of the pack gets the fireworks.
export function drawItem(position, random) {
  const table = position <= 2
    ? [['peel', 5], ['shield', 3], ['turbo', 2]]
    : position <= 5
      ? [['turbo', 4], ['shield', 2], ['peel', 2], ['seeker', 2]]
      : [['turbo', 3], ['seeker', 3], ['triple', 2], ['shield', 2]];
  let total = 0;
  for (const [, weight] of table) total += weight;
  let roll = random() * total;
  for (const [item, weight] of table) {
    roll -= weight;
    if (roll <= 0) return item;
  }
  return 'turbo';
}

export function makeItemState(boxes) {
  return { boxes, peels: [], seekers: [] };
}

// Drive over a box: it pops, the roulette spins for a beat, then the item
// lands in the slot. Boxes regrow after six seconds.
export function tickBoxes(state, dt) {
  for (const box of state.boxes) {
    if (box.taken > 0) box.taken = Math.max(0, box.taken - dt);
  }
}

export function collectBoxes(state, kart, dt, random) {
  if (kart.item || kart.itemRoulette > 0 || kart.spinTime > 0) return false;
  for (const box of state.boxes) {
    if (box.taken > 0) continue;
    const dx = kart.x - box.x;
    const dy = kart.y - box.y;
    if (dx * dx + dy * dy < 30 * 30) {
      box.taken = 6;
      kart.itemRoulette = 0.85;
      kart.pendingItem = drawItem(kart.racePosition, random);
      return true;
    }
  }
  return false;
}

export function tickRoulette(kart, dt) {
  if (kart.itemRoulette <= 0) return false;
  kart.itemRoulette -= dt;
  if (kart.itemRoulette <= 0) {
    kart.item = kart.pendingItem;
    kart.pendingItem = null;
    kart.tripleLeft = null;
    return true;
  }
  return false;
}

// Fire the held item. Returns a short event name for sound and banners.
export function useItem(state, kart, karts) {
  const item = kart.item;
  if (!item || kart.spinTime > 0) return null;
  if (item === 'turbo') {
    kart.item = null;
    kart.boostTime = Math.max(kart.boostTime, 1.15);
    return 'turbo';
  }
  if (item === 'triple') {
    kart.tripleLeft = (kart.tripleLeft ?? 3) - 1;
    kart.boostTime = Math.max(kart.boostTime, 1.0);
    if (kart.tripleLeft <= 0) { kart.item = null; kart.tripleLeft = null; }
    return 'turbo';
  }
  if (item === 'shield') {
    kart.item = null;
    kart.shieldTime = 9;
    return 'shield';
  }
  if (item === 'peel') {
    kart.item = null;
    state.peels.push({
      x: kart.x - Math.cos(kart.angle) * 30,
      y: kart.y - Math.sin(kart.angle) * 30,
      owner: kart.index,
      age: 0,
    });
    return 'peel';
  }
  if (item === 'seeker') {
    kart.item = null;
    // Lock onto the kart directly ahead in the standings, if any.
    const ahead = karts
      .filter((other) => other !== kart && !other.finished
        && other.totalProgress > kart.totalProgress)
      .sort((a, b) => a.totalProgress - b.totalProgress)[0];
    state.seekers.push({
      x: kart.x + Math.cos(kart.angle) * 34,
      y: kart.y + Math.sin(kart.angle) * 34,
      angle: kart.angle,
      speed: 520,
      owner: kart.index,
      target: ahead ? ahead.index : -1,
      age: 0,
    });
    return 'seeker';
  }
  return null;
}

function hitKart(kart, events) {
  if (kart.shieldTime > 0) {
    kart.shieldTime = 0;
    events.push({ type: 'shieldPop', kart });
    return;
  }
  kart.spinTime = 1.15;
  kart.boostTime = 0;
  kart.item = null;
  kart.tripleLeft = null;
  kart.itemRoulette = 0;
  events.push({ type: 'spinOut', kart });
}

// Peels wait on the tarmac; seekers home in and fizzle after eight seconds
// or on the first kart they touch (the owner's shield still counts).
export function stepItems(state, karts, dt) {
  const events = [];
  for (const peel of state.peels) peel.age += dt;
  state.peels = state.peels.filter((peel) => {
    if (peel.age > 25) return false;
    for (const kart of karts) {
      if (kart.spinTime > 0) continue;
      if (kart.index === peel.owner && peel.age < 1.2) continue;
      const dx = kart.x - peel.x;
      const dy = kart.y - peel.y;
      if (dx * dx + dy * dy < 26 * 26) {
        hitKart(kart, events);
        return false;
      }
    }
    return true;
  });

  state.seekers = state.seekers.filter((seeker) => {
    seeker.age += dt;
    if (seeker.age > 8) return false;
    const target = karts[seeker.target];
    if (target && !target.finished) {
      const wanted = Math.atan2(target.y - seeker.y, target.x - seeker.x);
      let turn = wanted - seeker.angle;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      seeker.angle += Math.max(-2.6 * dt, Math.min(2.6 * dt, turn));
    }
    seeker.speed = Math.min(660, seeker.speed + 240 * dt);
    seeker.x += Math.cos(seeker.angle) * seeker.speed * dt;
    seeker.y += Math.sin(seeker.angle) * seeker.speed * dt;
    for (const kart of karts) {
      if (kart.spinTime > 0) continue;
      if (kart.index === seeker.owner && seeker.age < 0.6) continue;
      const dx = kart.x - seeker.x;
      const dy = kart.y - seeker.y;
      if (dx * dx + dy * dy < 30 * 30) {
        hitKart(kart, events);
        return false;
      }
    }
    return true;
  });
  return events;
}
