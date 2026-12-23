// Route planning for a big rigid object (a refrigerator, a mattress) carried through a house.
//
// The object is a rectangle seen from above. Its "margin" at a position is how much the
// rectangle could grow on every side before touching a wall; a negative margin means the
// rectangle would have to shrink by that much to fit. The planner searches over positions
// (5 cm steps) and rotations (15 degree steps) for the route whose tightest moment has the
// largest margin. Twice that margin is the "spare width" the scenario reports.

import { segmentsIntersect } from '../../skills/besthouse/lib/schema/geometry.js';
import { Heap } from '../../skills/besthouse/lib/schema/heap.js';

// Signed margin between a rectangle (center cx, cy; rotation given by cos, sin; half sizes
// hx, hy) and the wall segment a-b: the smallest value over the segment's points of
// max(|x| - hx, |y| - hy) in the rectangle's own frame.
function segmentMargin(cx, cy, cos, sin, hx, hy, ax, ay, bx, by) {
  const dax = ax - cx, day = ay - cy, dbx = bx - cx, dby = by - cy;
  const p0x = dax * cos + day * sin, p0y = -dax * sin + day * cos;
  const p1x = dbx * cos + dby * sin, p1y = -dbx * sin + dby * cos;
  const dx = p1x - p0x, dy = p1y - p0y;
  // The function is convex along the segment, so its minimum is at an end or at a kink.
  let best = Math.max(Math.abs(p0x) - hx, Math.abs(p0y) - hy);
  const end = Math.max(Math.abs(p1x) - hx, Math.abs(p1y) - hy);
  if (end < best) best = end;
  const k = hx - hy;
  for (let c = 0; c < 6; c++) {
    let t;
    if (c === 0) { if (dx === 0) continue; t = -p0x / dx; }
    else if (c === 1) { if (dy === 0) continue; t = -p0y / dy; }
    else {
      const sx = c < 4 ? 1 : -1, sy = c % 2 === 0 ? 1 : -1;
      const den = sx * dx - sy * dy;
      if (den === 0) continue;
      t = (k - sx * p0x + sy * p0y) / den;
    }
    if (t <= 0 || t >= 1) continue;
    const g = Math.max(Math.abs(p0x + dx * t) - hx, Math.abs(p0y + dy * t) - hy);
    if (g < best) best = g;
  }
  return best;
}

export function rectangleMargin(walls, x, y, theta, hx, hy, cap = Infinity) {
  const cos = Math.cos(theta), sin = Math.sin(theta);
  let best = cap;
  for (const w of walls) {
    const m = segmentMargin(x, y, cos, sin, hx, hy, w.a[0], w.a[1], w.b[0], w.b[1]);
    if (m < best) best = m;
  }
  return best;
}

/**
 * Plans a route for a rectangle with half sizes `half` = [hx, hy].
 *   walls:   wall pieces from levelWalls()
 *   region:  from makeFreeRegion(); the rectangle's center must stay inside it
 *   start:   [x, y] where the object starts
 *   isGoal:  (x, y) => boolean, true where the object counts as delivered
 *   goalHint: [x, y] and goalRadius, used only to steer the search
 * Returns null when no route exists at all, otherwise:
 *   { margin, route: [{ x, y, theta, margin }], tightIndex, tightAt, jamIndex }
 */
export function planBigObjectRoute({ walls, region, start, isGoal, goalHint, goalRadius = 0, half, step = 0.05, angles = 12, cap = 0.5 }) {
  const [hx, hy] = half;
  const { minX, minY, maxX, maxY } = region.bounds;
  const nx = Math.ceil((maxX - minX) / step) + 1, ny = Math.ceil((maxY - minY) / step) + 1;
  const cells = nx * ny, states = cells * angles;
  const dTheta = Math.PI / angles;
  const px = (i) => minX + i * step, py = (j) => minY + j * step;

  const inside = new Uint8Array(cells);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) inside[j * nx + i] = region.contains([px(i), py(j)]) ? 1 : 0;

  // Walls near each cell, found once per cell and reused for every rotation.
  const reach = Math.hypot(hx, hy) + cap * Math.SQRT2 + step;
  const nearCache = new Array(cells);
  const wallsNear = (cell) => {
    let list = nearCache[cell];
    if (!list) {
      const x = px(cell % nx), y = py(Math.floor(cell / nx));
      list = [];
      for (const w of walls) {
        const vx = w.b[0] - w.a[0], vy = w.b[1] - w.a[1];
        const len2 = vx * vx + vy * vy;
        let t = len2 > 0 ? ((x - w.a[0]) * vx + (y - w.a[1]) * vy) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        if (Math.hypot(x - (w.a[0] + vx * t), y - (w.a[1] + vy * t)) <= reach) list.push(w);
      }
      nearCache[cell] = list;
    }
    return list;
  };

  const cosT = [], sinT = [];
  for (let k = 0; k < angles; k++) { cosT.push(Math.cos(k * dTheta)); sinT.push(Math.sin(k * dTheta)); }

  const marginCache = new Float64Array(states).fill(NaN);
  const marginOf = (s) => {
    let m = marginCache[s];
    if (m === m) return m;
    const cell = s % cells, k = (s - cell) / cells;
    const x = px(cell % nx), y = py(Math.floor(cell / nx));
    m = cap;
    for (const w of wallsNear(cell)) {
      const v = segmentMargin(x, y, cosT[k], sinT[k], hx, hy, w.a[0], w.a[1], w.b[0], w.b[1]);
      if (v < m) m = v;
    }
    marginCache[s] = m;
    return m;
  };

  // A move may not carry the center through a wall. Only tight spots need the test.
  const moveBlocked = (cellA, cellB) => {
    const p = [px(cellA % nx), py(Math.floor(cellA / nx))], q = [px(cellB % nx), py(Math.floor(cellB / nx))];
    for (const w of wallsNear(cellA)) if (segmentsIntersect(p, q, w.a, w.b)) return true;
    return false;
  };

  const shifts = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const neighbours = (s, visit) => {
    const cell = s % cells, k = (s - cell) / cells;
    const i = cell % nx, j = Math.floor(cell / nx);
    const tight = marginOf(s) < step * 2;
    for (let n = 0; n < 8; n++) {
      const ni = i + shifts[n][0], nj = j + shifts[n][1];
      if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
      const nc = nj * nx + ni;
      if (!inside[nc]) continue;
      const ns = k * cells + nc;
      if ((tight || marginOf(ns) < step * 2) && moveBlocked(cell, nc)) continue;
      visit(ns, n < 4 ? step : step * Math.SQRT2, 0);
    }
    visit(((k + 1) % angles) * cells + cell, 0, 1);
    visit(((k + angles - 1) % angles) * cells + cell, 0, 1);
  };

  const startCell = Math.round((start[1] - minY) / step) * nx + Math.round((start[0] - minX) / step);
  if (!inside[startCell]) return null;
  const goalAt = (s) => {
    const cell = s % cells;
    return isGoal(px(cell % nx), py(Math.floor(cell / nx)));
  };

  // Pass 1: the route whose tightest moment is as loose as possible.
  const widest = new Float64Array(states).fill(-Infinity);
  const parent = new Int32Array(states).fill(-1);
  let heap = new Heap();
  for (let k = 0; k < angles; k++) {
    const s = k * cells + startCell;
    widest[s] = marginOf(s);
    heap.push(-widest[s], s);
  }
  let goal = -1;
  while (heap.size) {
    const cur = heap.pop();
    const w = -heap.lastKey;
    if (w < widest[cur]) continue;
    if (goalAt(cur)) { goal = cur; break; }
    neighbours(cur, (ns) => {
      const nw = Math.min(w, marginOf(ns));
      if (nw > widest[ns]) {
        widest[ns] = nw;
        parent[ns] = cur;
        heap.push(-nw, ns);
      }
    });
  }
  if (goal < 0) return null;
  const latticeMargin = widest[goal];

  // The grid makes tight spots look up to one step tighter than they are, so nudge the
  // tightest states of that route off the grid until the tightest one stops improving.
  const chain = [];
  for (let s = goal; s >= 0; s = parent[s]) chain.push(s);
  const refined = new Map();
  const exact = (x, y, th) => rectangleMargin(walls, x, y, th, hx, hy, cap);
  const current = (s) => (refined.has(s) ? refined.get(s) : marginOf(s));
  for (let round = 0; round < 200; round++) {
    let worst = chain[0];
    for (const s of chain) if (current(s) < current(worst)) worst = s;
    if (refined.has(worst) || current(worst) > 0.2) break; // beyond 20 cm the exact value no longer matters
    const cell = worst % cells, k = (worst - cell) / cells;
    let x = px(cell % nx), y = py(Math.floor(cell / nx)), th = k * dTheta;
    const bx = x, by = y, bth = th;
    let best = exact(x, y, th), sx = step / 2, sth = dTheta / 2;
    for (let it = 0; it < 60 && sx > 2e-4; it++) {
      let moved = false;
      for (const [ddx, ddy, ddt] of [[sx, 0, 0], [-sx, 0, 0], [0, sx, 0], [0, -sx, 0], [0, 0, sth], [0, 0, -sth]]) {
        const cx = Math.max(bx - step, Math.min(bx + step, x + ddx));
        const cy = Math.max(by - step, Math.min(by + step, y + ddy));
        const ct = Math.max(bth - dTheta, Math.min(bth + dTheta, th + ddt));
        const m = exact(cx, cy, ct);
        if (m > best + 1e-7) { best = m; x = cx; y = cy; th = ct; moved = true; }
      }
      if (!moved) { sx /= 2; sth /= 2; }
    }
    refined.set(worst, best);
  }
  let margin = Infinity, tightState = chain[0];
  for (const s of chain) {
    if (current(s) < margin) { margin = current(s); tightState = s; }
  }
  const tightCell = tightState % cells;
  const tightAt = [px(tightCell % nx), py(Math.floor(tightCell / nx))];

  // Pass 2: the shortest route that is no tighter than it has to be (this is the one animated).
  const floor = Math.min(latticeMargin, 0.04) - 1e-6;
  const costs = new Float64Array(states).fill(Infinity);
  const from = new Int32Array(states).fill(-1);
  const guess = (s) => {
    const cell = s % cells;
    return Math.max(0, Math.hypot(px(cell % nx) - goalHint[0], py(Math.floor(cell / nx)) - goalHint[1]) - goalRadius);
  };
  heap = new Heap();
  for (let k = 0; k < angles; k++) {
    const s = k * cells + startCell;
    if (marginOf(s) < floor) continue;
    costs[s] = 0;
    heap.push(guess(s), s);
  }
  let end = -1;
  while (heap.size) {
    const cur = heap.pop();
    if (heap.lastKey > costs[cur] + guess(cur) + 1e-4) continue;
    if (goalAt(cur)) { end = cur; break; }
    const base = costs[cur];
    neighbours(cur, (ns, length, turns) => {
      const m = marginOf(ns);
      if (m < floor) return;
      const hug = m < 0.15 ? (0.15 - Math.max(m, 0)) / 0.15 : 0; // prefer the middle of corridors
      const squeeze = m < 0.04 ? (0.04 - m) * 40 : 0; // touch walls only where there is no other way
      const c = base + length * (1 + 3 * hug) + turns * 0.1 + squeeze;
      if (c < costs[ns] - 1e-6) {
        costs[ns] = c;
        from[ns] = cur;
        heap.push(c + guess(ns), ns);
      }
    });
  }
  let order = [];
  if (end >= 0) for (let s = end; s >= 0; s = from[s]) order.push(s);
  else order = chain.slice();
  order.reverse();

  // Rotation states repeat every half turn; unwind them into one continuous angle.
  const route = [];
  let theta = 0, lastK = -1;
  for (const s of order) {
    const cell = s % cells, k = (s - cell) / cells;
    if (lastK < 0) theta = k * dTheta;
    else theta += ((((k - lastK + angles / 2) % angles) + angles) % angles - angles / 2) * dTheta;
    lastK = k;
    route.push({ x: px(cell % nx), y: py(Math.floor(cell / nx)), theta, margin: marginOf(s) });
  }

  // The moment on the animated route that is closest to the true tightest spot.
  let tightIndex = 0, nearest = Infinity;
  for (let i = 0; i < route.length; i++) {
    const d = Math.hypot(route[i].x - tightAt[0], route[i].y - tightAt[1]);
    if (d < nearest) { nearest = d; tightIndex = i; }
  }
  let jamIndex = -1;
  for (let i = 0; i < route.length; i++) if (route[i].margin < 0) { jamIndex = i; break; }

  return { margin, latticeMargin, route, tightIndex, tightAt, jamIndex };
}
