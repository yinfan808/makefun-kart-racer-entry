// Palm Drift Kart GP — the Palm Coast circuit: a closed Catmull-Rom spline
// sampled into a centreline with arc lengths, kerbs, a start grid, item-box
// rows, boost pads and seeded scenery. Everything is plain data the physics
// and the renderer share, so the minimap, the AI and the lap counter all
// agree on where the road is.

export const TRACK_WIDTH = 168;
export const TOTAL_LAPS = 3;

// Control points of the circuit, clockwise from the start straight.
// The shape mixes a long harbour straight, a fast sweep, a tight infield
// hairpin and a downhill esses so drifting and items both matter.
const CONTROL_POINTS = [
  [1050, 1580], [1720, 1520], [2200, 1280], [2120, 880],
  [2340, 470], [1920, 240], [1440, 430], [1080, 210],
  [680, 300], [360, 640], [660, 960], [430, 1210],
  [420, 1520],
];

const SAMPLES_PER_SPAN = 96;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t
      + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
      + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t
      + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
      + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// A small deterministic PRNG so scenery and item luck are identical on
// every load with the same seed (the screenshot scenes rely on it).
export function seededRandom(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

export function buildTrack() {
  const points = [];
  const n = CONTROL_POINTS.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i + n - 1) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SPAN; j++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, j / SAMPLES_PER_SPAN);
      points.push({ x, y, s: 0, angle: 0, curve: 0 });
    }
  }
  let length = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    a.s = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
  }
  // Smoothed curvature per sample: the AI brakes for it, the renderer
  // paints kerbs only where the road actually bends.
  for (let i = 0; i < points.length; i++) {
    let turn = 0;
    for (let k = -6; k <= 6; k++) {
      const a = points[(i + k + points.length) % points.length].angle;
      const b = points[(i + k + 1 + points.length) % points.length].angle;
      let d = b - a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      turn += d;
    }
    points[i].curve = turn / 13;
  }
  return { points, length, width: TRACK_WIDTH };
}

// The centreline sample nearest to arc length s (wrapping), plus the
// lateral offset applied perpendicular to the road direction.
export function pointAt(track, s, lateral = 0) {
  const len = track.length;
  const wrapped = ((s % len) + len) % len;
  const pts = track.points;
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].s <= wrapped) lo = mid; else hi = mid - 1;
  }
  const a = pts[lo];
  const b = pts[(lo + 1) % pts.length];
  const span = (b.s > a.s ? b.s : b.s + len) - a.s || 1;
  const t = (wrapped - a.s) / span;
  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t;
  const angle = a.angle;
  return {
    x: x + Math.cos(angle + Math.PI / 2) * lateral,
    y: y + Math.sin(angle + Math.PI / 2) * lateral,
    angle,
    curve: a.curve,
    index: lo,
  };
}

// Nearest centreline sample to a world position, searching a window around
// the kart's last known index so a kart on a parallel straight never snaps
// to the wrong leg of the circuit. Returns arc length and signed lateral
// distance (positive = right of the driving direction).
export function locateOnTrack(track, x, y, hintIndex) {
  const pts = track.points;
  const n = pts.length;
  let best = hintIndex;
  let bestDist = Infinity;
  for (let k = -70; k <= 130; k++) {
    const i = (hintIndex + k + n) % n;
    const dx = x - pts[i].x;
    const dy = y - pts[i].y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) { bestDist = d; best = i; }
  }
  const p = pts[best];
  const dx = x - p.x;
  const dy = y - p.y;
  const lateral = dx * Math.cos(p.angle + Math.PI / 2)
    + dy * Math.sin(p.angle + Math.PI / 2);
  const along = dx * Math.cos(p.angle) + dy * Math.sin(p.angle);
  return { index: best, s: p.s + along, lateral, distance: Math.sqrt(bestDist) };
}

// Eight grid slots behind the start line, two abreast, pole on the inside.
export function gridSlots(track) {
  const slots = [];
  for (let i = 0; i < 8; i++) {
    const row = Math.floor(i / 2);
    const side = i % 2 === 0 ? -38 : 38;
    const spot = pointAt(track, -46 - row * 58, side);
    slots.push({ ...spot, s: -46 - row * 58, lateral: side });
  }
  return slots;
}

// Item-box rows across the road and boost pads on corner exits. Fractions
// of the lap, chosen so every lap offers two item fights and two boosts.
export function itemBoxRows(track) {
  const rows = [];
  for (const fraction of [0.16, 0.47, 0.78]) {
    for (const lateral of [-52, 0, 52]) {
      const spot = pointAt(track, fraction * track.length, lateral);
      rows.push({ x: spot.x, y: spot.y, s: fraction * track.length, lateral, taken: 0 });
    }
  }
  return rows;
}

export function boostPads(track) {
  return [0.30, 0.62, 0.93].map((fraction) => {
    const spot = pointAt(track, fraction * track.length, 0);
    return { x: spot.x, y: spot.y, angle: spot.angle, s: fraction * track.length };
  });
}

// Seeded scenery: palms, pines, tyre stacks, flowers and a pond, all kept
// clear of the racing surface. Each entry is {kind, x, y, size, spin}.
export function scatterScenery(track, seed) {
  const random = seededRandom(seed);
  const items = [];
  const clearOfRoad = (x, y, margin) => {
    for (let i = 0; i < track.points.length; i += 6) {
      const p = track.points[i];
      const dx = x - p.x;
      const dy = y - p.y;
      if (dx * dx + dy * dy < margin * margin) return false;
    }
    return true;
  };
  const kinds = ['palm', 'palm', 'pine', 'pine', 'flowers', 'rock'];
  let guard = 0;
  while (items.length < 240 && guard++ < 6000) {
    const x = -260 + random() * 3200;
    const y = -260 + random() * 2250;
    if (!clearOfRoad(x, y, track.width / 2 + 46)) continue;
    items.push({
      kind: kinds[Math.floor(random() * kinds.length)],
      x, y,
      size: 0.75 + random() * 0.8,
      spin: random() * Math.PI * 2,
    });
  }
  // Tyre stacks hug the outside of the sharpest corners.
  for (let i = 0; i < track.points.length; i += 26) {
    const p = track.points[i];
    if (Math.abs(p.curve) < 0.012) continue;
    const side = p.curve > 0 ? -1 : 1;
    const spot = pointAt(track, p.s, side * (track.width / 2 + 26));
    items.push({ kind: 'tyres', x: spot.x, y: spot.y, size: 1, spin: p.angle });
  }
  items.push({ kind: 'pond', x: 1290, y: 1010, size: 1, spin: 0 });
  items.push({ kind: 'grandstand', x: 760, y: 1745, size: 1, spin: 0 });
  return items;
}
