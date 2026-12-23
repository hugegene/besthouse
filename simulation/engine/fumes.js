// Scenario 8, "cooking fumes": how strongly do the fumes from the stove reach the clothes
// on the drying rack, or the sofa?
//
// Fumes start at the stove and spread through the air of the house on a 10 cm grid. Each
// cell passes fumes to its neighbours; walls stop them, an ordinary door lets a quarter
// through (it is open some of the time), an opening without a door lets everything through.
// Fumes thin out as they travel, quickly in the open air of a yard or balcony and next to
// a window, and a cooker hood over the stove catches most of them at the start. The result
// Fumes that leave through a window or over the low wall of a yard are only gone when they
// miss the washing: they drift on through the open air, thinning out, and are counted where
// they reach a drying rack in the open.
// The result is the strength of the fumes at the worst-hit rack or sofa, as a percentage of their
// strength right at a stove without a hood.

import { OUTDOOR_ROOM_TYPES } from '../../skills/besthouse/lib/schema/defaults.js';
import { levelWalls, wallSpans, closestOnSegment, segmentsIntersect, distPointSegment, distPointFixture, mainLevel } from '../../skills/besthouse/lib/schema/geometry.js';
import { buildAirGrid, eachLink } from './air.js';
import { Heap } from '../../skills/besthouse/lib/schema/heap.js';
import { bandPoints } from './scoring.js';

export const FUMES_RULES = {
  maxPoints: 100,
  goodPercent: 5, // at most this strong at the rack or sofa: GOOD
  barelyPercent: 20, // at most this strong: BARELY; stronger is FAIL
  gridStep: 0.1,
  indoorReach: 3.5, // meters over which fumes thin out indoors
  outdoorReach: 1.2, // meters over which they thin out in a yard or on a balcony
  windowReach: 0.25, // right beside a window that opens onto the outdoors
  doorLeak: 0.25, // share of fumes an ordinary door lets through
  hoodCatch: 0.65, // share of fumes a cooker hood removes at the stove
  sweeps: 2500, // rounds of averaging; enough for the result to stop changing
};

export function scoreFumes(house) {
  const rules = FUMES_RULES;
  const level = mainLevel(house);
  const info = levelWalls(level);
  const base = { id: 'fumes', title: 'Cooking fumes', maxPoints: rules.maxPoints };
  const fixtures = level.fixtures || [];
  const stoves = fixtures.filter((f) => f.type === 'stove');
  if (stoves.length === 0) {
    return { ...base, outcome: 'FAIL', points: 0, measured: { percent: null, reason: 'the house has no stove' }, cues: null };
  }
  const hoods = fixtures.filter((f) => f.type === 'cooker_hood');
  const targets = fixtures.filter((f) => f.type === 'drying_rack' || f.type === 'sofa');

  const grid = buildAirGrid(level, info, rules.gridStep);
  const { nx, n, step, roomOf, center } = grid;
  const types = level.rooms.map((r) => r.type);
  const roomIndex = new Map(level.rooms.map((r, i) => [r.id, i]));

  // How fast fumes thin out in each cell.
  const loss = new Float64Array(n);
  for (let idx = 0; idx < n; idx++) {
    if (roomOf[idx] < 0) continue;
    const reach = OUTDOOR_ROOM_TYPES.has(types[roomOf[idx]]) ? rules.outdoorReach : rules.indoorReach;
    loss[idx] = (step / reach) * (step / reach);
  }
  const openWindows = info.windows.filter((w) => w.onto === null || OUTDOOR_ROOM_TYPES.has(types[roomIndex.get(w.onto)]));
  for (const w of openWindows) {
    const room = roomIndex.get(w.room);
    for (let idx = 0; idx < n; idx++) {
      if (roomOf[idx] === room && distPointSegment(center(idx), w.a, w.b) <= step * 1.5) loss[idx] = (step / rules.windowReach) * (step / rules.windowReach);
    }
  }

  // The stove holds the fumes at a fixed strength.
  const level0 = new Float64Array(n);
  const fixed = new Uint8Array(n);
  for (const stove of stoves) {
    const hooded = hoods.some((h) => Math.hypot(h.at[0] - stove.at[0], h.at[1] - stove.at[1]) <= 0.6);
    const strength = hooded ? 1 - rules.hoodCatch : 1;
    let any = false;
    for (let idx = 0; idx < n; idx++) {
      if (roomOf[idx] >= 0 && distPointFixture(center(idx), stove) <= step * 0.75) {
        fixed[idx] = 1;
        level0[idx] = Math.max(level0[idx], strength);
        any = true;
      }
    }
    if (!any) {
      const idx = grid.cellAt(stove.at);
      fixed[idx] = 1;
      level0[idx] = Math.max(level0[idx], strength);
    }
  }

  // Links between cells, with how much each lets through.
  const doorShare = info.doors.map((d) => (d.kind === 'opening' ? 1 : d.between.includes('outside') ? 0 : rules.doorLeak));
  const share = (door) => (door < 0 ? 1 : doorShare[door]);
  const gR = new Float64Array(n), gU = new Float64Array(n);
  for (let idx = 0; idx < n; idx++) {
    if (grid.right[idx]) gR[idx] = share(grid.rightDoor[idx]);
    if (grid.up[idx]) gU[idx] = share(grid.upDoor[idx]);
  }

  // Settle: every cell takes the weighted average of its neighbours, minus its loss.
  const c = level0.slice();
  const omega = 1.9;
  for (let sweep = 0; sweep < rules.sweeps; sweep++) {
    const forward = sweep % 2 === 0;
    for (let k = 0; k < n; k++) {
      const idx = forward ? k : n - 1 - k;
      if (roomOf[idx] < 0 || fixed[idx]) continue;
      const i = idx % nx;
      let sum = 0, weight = loss[idx];
      const r = gR[idx], l = i > 0 ? gR[idx - 1] : 0, u = gU[idx], d = idx >= nx ? gU[idx - nx] : 0;
      if (r) { sum += r * c[idx + 1]; weight += r; }
      if (l) { sum += l * c[idx - 1]; weight += l; }
      if (u) { sum += u * c[idx + nx]; weight += u; }
      if (d) { sum += d * c[idx - nx]; weight += d; }
      if (weight > 0) c[idx] += omega * (sum / weight - c[idx]);
    }
  }

  // Fumes that leave the home and drift to a rack in the open air.
  const spans = wallSpans(level, info);
  const stretch = (w, s) => {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1, u = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len];
    return { a: [w.a[0] + u[0] * s.from, w.a[1] + u[1] * s.from], b: [w.a[0] + u[0] * s.to, w.a[1] + u[1] * s.to] };
  };
  const tall = [], exits = openWindows.map((w) => ({ kind: 'window', a: w.a, b: w.b, room: roomIndex.get(w.room) }));
  info.walls.forEach((w, k) => spans[k].forEach((s) => (s.low ? exits.push({ kind: 'low wall', room: null, ...stretch(w, s) }) : tall.push(stretch(w, s)))));
  const driftTo = (rack) => {
    if (rack.room !== 'outside' && !OUTDOOR_ROOM_TYPES.has(types[roomIndex.get(rack.room)])) return null;
    const found = [];
    for (const e of exits) {
      if (e.kind === 'low wall' && rack.room !== 'outside') continue; // already in the yard's own air
      const near = closestOnSegment(rack.at, e.a, e.b);
      const d = Math.hypot(rack.at[0] - near[0], rack.at[1] - near[1]) || 1;
      const from = [near[0] + ((rack.at[0] - near[0]) / d) * 0.03, near[1] + ((rack.at[1] - near[1]) / d) * 0.03];
      if (tall.some((w) => segmentsIntersect(from, rack.at, w.a, w.b))) continue;
      const thin = Math.exp(-distPointFixture(near, rack) / rules.outdoorReach);
      for (let idx = 0; idx < n; idx++) {
        if (roomOf[idx] < 0 || (e.room !== null ? roomOf[idx] !== e.room : !OUTDOOR_ROOM_TYPES.has(types[roomOf[idx]])) || c[idx] === 0) continue;
        if (distPointSegment(center(idx), e.a, e.b) > 0.25) continue;
        const strength = c[idx] * thin;
        found.push({ strength, cell: idx, at: closestOnSegment(center(idx), e.a, e.b), kind: e.kind });
      }
    }
    if (!found.length) return null;
    // the strongest reading; for the picture, the way out nearest to the rack among those almost as strong
    const strength = found.reduce((m, f) => Math.max(m, f.strength), 0);
    const off = (f) => Math.hypot(f.at[0] - rack.at[0], f.at[1] - rack.at[1]);
    const way = found.filter((f) => f.strength >= 0.85 * strength).reduce((m, f) => (off(f) < off(m) ? f : m));
    return { ...way, strength };
  };

  // Read the strength at every rack and sofa.
  const readings = targets.map((f) => {
    let best = 0;
    for (let idx = 0; idx < n; idx++) {
      if (roomOf[idx] >= 0 && distPointFixture(center(idx), f) <= 0.15 && c[idx] > best) best = c[idx];
    }
    const drift = f.type === 'drying_rack' ? driftTo(f) : null;
    if (drift && drift.strength > best) best = drift.strength; else if (drift) drift.used = false;
    return { type: f.type, room: f.room, at: f.at, rotation: f.rotation || 0, percent: Math.round(best * 1000) / 10, drift: drift && drift.used !== false ? drift : null };
  });
  readings.sort((a, b) => b.percent - a.percent);
  const worst = readings[0] || null;
  const percent = worst ? worst.percent : 0;

  let outcome, quality;
  if (percent <= rules.goodPercent) { outcome = 'GOOD'; quality = 1 - percent / rules.goodPercent; }
  else if (percent <= rules.barelyPercent) { outcome = 'BARELY'; quality = (rules.barelyPercent - percent) / (rules.barelyPercent - rules.goodPercent); }
  else { outcome = 'FAIL'; quality = (100 - percent) / (100 - rules.barelyPercent); }

  // For the video: the way the fumes travel from the stove to the worst-hit spot (or, when
  // nothing is hit, to the sofa or rack anyway), and a coarse picture of the fume cloud.
  const stove = stoves[0];
  const r3 = (v) => Math.round(v * 1000) / 1000;
  let path = null;
  if (worst) {
    const dist = new Float64Array(n).fill(Infinity);
    const parent = new Int32Array(n).fill(-1);
    const heap = new Heap();
    const start = grid.cellAt(stove.at);
    let goal = -1, goalDist = Infinity;
    dist[start] = 0;
    heap.push(0, start);
    const isGoal = (idx) => (worst.drift ? idx === worst.drift.cell : distPointFixture(center(idx), worst) <= 0.3);
    while (heap.size) {
      const cur = heap.pop();
      if (heap.lastKey > dist[cur]) continue;
      if (isGoal(cur)) { goal = cur; goalDist = dist[cur]; break; }
      eachLink(grid, cur, (next, door) => {
        if (door >= 0 && doorShare[door] === 0) return;
        const nd = dist[cur] + step;
        if (nd < dist[next]) { dist[next] = nd; parent[next] = cur; heap.push(nd, next); }
      });
    }
    if (goal >= 0 && goalDist < Infinity) {
      const cells = [];
      for (let k = goal; k >= 0; k = parent[k]) cells.push(k);
      cells.reverse();
      // Pull the staircase of cells tight around the corners, a hand's width clear of the walls.
      const pts = cells.map(center);
      const clear = (p, q) => {
        const len = Math.hypot(q[0] - p[0], q[1] - p[1]), steps = Math.ceil(len / 0.05);
        for (let s = 0; s <= steps; s++) {
          const m = [p[0] + ((q[0] - p[0]) * s) / Math.max(1, steps), p[1] + ((q[1] - p[1]) * s) / Math.max(1, steps)];
          if (info.walls.some((w) => distPointSegment(m, w.a, w.b) < 0.04)) return false;
        }
        return true;
      };
      const tight = [pts[0]];
      for (let i = 0; i < pts.length - 1;) {
        let j = pts.length - 1;
        while (j > i + 1 && !clear(pts[i], pts[j])) j--;
        tight.push(pts[j]);
        i = j;
      }
      path = tight.map((p) => p.map(r3));
      if (worst.drift) path.push(worst.drift.at.map(r3));
    }
  }
  // The window (or failing that the hood) that takes the fumes away from the stove.
  const stoveRoom = roomIndex.get(stove.room);
  let vent = null;
  for (const w of openWindows) {
    if (roomIndex.get(w.room) !== stoveRoom) continue;
    const d = Math.hypot(w.at[0] - stove.at[0], w.at[1] - stove.at[1]);
    if (!vent || d < vent.d) vent = { d, kind: 'window', at: w.at, outward: w.outward };
  }
  const coarse = 4; // one sample per 40 cm
  const fieldNx = Math.ceil(nx / coarse), fieldNy = Math.ceil(grid.ny / coarse);
  const field = [];
  for (let j = 0; j < fieldNy; j++) {
    for (let i = 0; i < fieldNx; i++) {
      let best = 0;
      for (let dj = 0; dj < coarse; dj++) for (let di = 0; di < coarse; di++) {
        const ii = i * coarse + di, jj = j * coarse + dj;
        if (ii < nx && jj < grid.ny && roomOf[jj * nx + ii] >= 0) best = Math.max(best, c[jj * nx + ii]);
      }
      field.push(Math.round(best * 100) / 100);
    }
  }

  return {
    ...base,
    outcome,
    points: bandPoints(rules.maxPoints, outcome, quality),
    measured: {
      percent,
      reaches: worst ? `${worst.type === 'drying_rack' ? 'drying rack' : 'sofa'} ${worst.room === 'outside' ? 'outside' : `in "${worst.room}"`}` : null,
      through: worst && worst.drift ? worst.drift.kind : null,
      hood: hoods.length > 0,
      all: readings.map((r) => ({ type: r.type, room: r.room, percent: r.percent })),
    },
    cues: {
      stove: { at: stove.at, rotation: stove.rotation || 0, room: stove.room },
      target: worst ? { type: worst.type, at: worst.at, rotation: worst.rotation, room: worst.room, percent: worst.percent } : null,
      drift: worst && worst.drift ? { at: worst.drift.at.map(r3), kind: worst.drift.kind } : null,
      path,
      vent: vent ? { kind: vent.kind, at: vent.at, outward: vent.outward } : hoods.length ? { kind: 'hood', at: stove.at, outward: null } : null,
      field: { x0: r3(grid.x0 + (coarse - 1) * step / 2), y0: r3(grid.y0 + (coarse - 1) * step / 2), step: step * coarse, nx: fieldNx, ny: fieldNy, values: field },
    },
  };
}
