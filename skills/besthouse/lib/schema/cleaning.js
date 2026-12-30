// Counts what makes a furnished home hard to clean, from the triangles of its 3D model:
//   dust      m² of open surface that dust can settle on, seen from above: everything that does not
//             stand upright, except the floor and the tops of the cabinets listed in house.json
//   surfaces  the pieces of it that are big enough to show in the animation
//   legs      small feet standing on the floor, which a cleaning robot has to go around
// It only measures; what the numbers are worth is decided by the website.
//
// The home is cut into 5 cm cubes. Air spreads from the middle of every room through the empty
// cubes, so the inside of a closed cupboard is never reached and does not count, while the
// shelves of an open one do.

import { levelWalls, mainLevel, roomAt, distPointSegment } from './geometry.js';
import { OUTDOOR_ROOM_TYPES } from './defaults.js';
import { checkCabinets, CABINET_LIMITS } from './cabinets.js';

export const CLEANING_LIMITS = {
  cell: 0.05, // meters, the size of a cube
  minHeight: 0.1, // lower things (rugs, thresholds, shower trays) belong to the floor
  steepest: 89, // degrees from level; anything steeper stands upright
  minArea: 0.01, // m², seen from above; smaller pieces add to `dust` but are not listed
  minWidth: 0.05, // the same for thinner edges (door tops, rails)
  overTop: 0.06, // a worktop this much above the box of its cabinet is still the cabinet's top
  legSize: 0.15, // a foot wider than this is a solid base, not a leg
  legCut: 0.0347, // height above the floor at which feet are looked for
  most: 400, // of each kind are kept, the biggest first
};

const r2 = (v) => Math.round(v * 100) / 100;

// `triangles`: nine numbers each (x, y, height three times), in meters, on the plan's coordinates.
export function measureCleaning(triangles, house) {
  const L = CLEANING_LIMITS, C = L.cell;
  const level = mainLevel(house);
  const ceiling = (level.ceilingHeight ?? 2.6) - 0.1;
  const walls = levelWalls(level).walls;
  const count = triangles.length / 9;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of level.rooms) for (const [x, y] of r.outline) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  const nx = Math.ceil((maxX - minX) / C), ny = Math.ceil((maxY - minY) / C), nz = Math.ceil(ceiling / C) + 2;
  const column = (x, y) => {
    const i = Math.floor((x - minX) / C), j = Math.floor((y - minY) / C);
    return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i;
  };

  // which room each column of cubes stands in (-1: outside, or a yard or balcony), and which are in a wall
  const rooms = level.rooms.filter((r) => !OUTDOOR_ROOM_TYPES.has(r.type));
  const roomIndex = new Map(rooms.map((r, i) => [r.id, i]));
  const roomOf = new Int16Array(nx * ny).fill(-1), inWall = new Uint8Array(nx * ny), roomCells = rooms.map(() => 0);
  const nearWall = (p, reach) => walls.some((w) => distPointSegment(p, w.a, w.b) < reach);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = [minX + (i + 0.5) * C, minY + (j + 0.5) * C], at = j * nx + i;
      const room = roomIndex.get(roomAt(level, p));
      if (room === undefined) continue;
      roomOf[at] = room;
      roomCells[room]++;
      if (nearWall(p, 0.13)) inWall[at] = 1;
    }
  }

  // Walks over a triangle in small steps: visit(x, y, z, area of one step seen from above).
  const T = triangles;
  const upright = new Float32Array(count); // 1: level, 0: standing upright
  const facing = new Float32Array(count * 3); // the direction it faces, on its upper side
  const sweep = (t, visit) => {
    const o = t * 9;
    const P = [0, 3, 6].map((k) => [T[o + k], T[o + k + 1], T[o + k + 2]]);
    const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const sides = [len(P[1], P[2]), len(P[2], P[0]), len(P[0], P[1])];
    const far = sides.indexOf(Math.max(...sides)); // start at the corner opposite the longest side
    const a = P[far], b = P[(far + 1) % 3], c = P[(far + 2) % 3];
    const n = Math.max(1, Math.ceil(len(a, b) / (C / 2))), m = Math.max(1, Math.ceil(len(a, c) / (C / 2)));
    const flat = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / (n * m);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < m; j++) {
        let u = (i + 0.5) / n, v = (j + 0.5) / m;
        if (u + v > 1) { if (n * m > 1) continue; u = v = 1 / 3; }
        visit(a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v, a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v, n * m > 1 ? flat : flat / 2);
      }
    }
  };
  const inReach = (t) => {
    const o = t * 9;
    return Math.max(T[o], T[o + 3], T[o + 6]) >= minX && Math.min(T[o], T[o + 3], T[o + 6]) <= maxX
      && Math.max(T[o + 1], T[o + 4], T[o + 7]) >= minY && Math.min(T[o + 1], T[o + 4], T[o + 7]) <= maxY
      && Math.min(T[o + 2], T[o + 5], T[o + 8]) < ceiling + 0.5;
  };
  for (let t = 0; t < count; t++) {
    const o = t * 9;
    const ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const size = Math.hypot(cx, cy, cz);
    upright[t] = size > 0 ? Math.abs(cz) / size : 0;
    if (size > 0) facing.set([cx, cy, cz].map((v) => (v / size) * (cz < 0 ? -1 : 1)), t * 3);
  }

  // The floor of each room: the level face below 35 cm that covers most of it (the higher one
  // when two cover about as much, as the top and the underside of a floor slab do).
  const layers = rooms.map(() => Array.from({ length: 60 }, () => new Set())); // 1 cm layers from -0.25 m to 0.35 m
  for (let t = 0; t < count; t++) {
    if (upright[t] < 0.99 || !inReach(t) || T[t * 9 + 2] > 0.35) continue;
    sweep(t, (x, y, z) => {
      const at = column(x, y), k = Math.round((z + 0.25) * 100);
      if (at >= 0 && roomOf[at] >= 0 && k >= 0 && k < 60) layers[roomOf[at]][k].add(at);
    });
  }
  const floors = layers.map((l, r) => {
    const most = Math.max(...l.map((s) => s.size));
    if (most < 0.3 * roomCells[r]) return 0;
    for (let k = 59; k >= 0; k--) if (l[k].size > 0.9 * most) return k / 100 - 0.25;
    return 0;
  });

  // Fill the cubes that hold a piece of the model.
  const plane = nx * ny, solid = new Uint8Array(plane * nz);
  const cube = (z) => Math.floor(z / C + 1e-3);
  for (let t = 0; t < count; t++) {
    if (!inReach(t)) continue;
    sweep(t, (x, y, z) => {
      const at = column(x, y);
      if (at < 0 || roomOf[at] < 0) return;
      const k = cube(z - floors[roomOf[at]]);
      if (k >= 0 && k < nz) solid[k * plane + at] = 1;
    });
  }

  // The spot of each room farthest from its walls and from anything standing between two heights.
  const middles = (low, high) => {
    const gap = new Int32Array(plane).fill(-1);
    let ring = [];
    for (let at = 0; at < plane; at++) {
      let blocked = roomOf[at] < 0 || inWall[at];
      for (let k = cube(low); !blocked && k <= Math.min(nz - 1, cube(high)); k++) if (solid[k * plane + at]) blocked = true;
      if (blocked) { gap[at] = 0; ring.push(at); }
    }
    while (ring.length) {
      const next = [];
      for (const at of ring) {
        const i = at % nx;
        for (const b of [i > 0 ? at - 1 : -1, i < nx - 1 ? at + 1 : -1, at - nx, at + nx]) if (b >= 0 && b < plane && gap[b] < 0) { gap[b] = gap[at] + 1; next.push(b); }
      }
      ring = next;
    }
    const best = rooms.map(() => -1);
    for (let at = 0; at < plane; at++) { const r = roomOf[at]; if (r >= 0 && gap[at] > 0 && (best[r] < 0 || gap[at] > gap[best[r]])) best[r] = at; }
    return best.filter((at) => at >= 0);
  };

  // Let the air in, from the middle of every room.
  const air = new Uint8Array(plane * nz);
  const queue = middles(0.5, 1.8).map((at) => cube(0.5) * plane + at);
  for (const c of queue) air[c] = 1;
  while (queue.length) {
    const c = queue.pop(), at = c % plane, i = at % nx;
    for (const b of [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, at >= nx ? c - nx : -1, at < plane - nx ? c + nx : -1, c - plane, c + plane]) {
      if (b < 0 || b >= air.length || air[b] || solid[b] || roomOf[b % plane] < 0) continue;
      air[b] = 1;
      queue.push(b);
    }
  }

  // How much of the inside of a cabinet the air reaches; its outermost cubes are left out.
  const airShare = (c) => {
    const col = column(c.at[0], c.at[1]);
    if (col < 0 || roomOf[col] < 0) return null;
    const range = (from, to) => { const mid = (from + to) / 2; return [Math.min(from + C, mid), Math.max(to - C, mid)]; };
    const [x0, x1] = range(c.at[0] - c.size[0] / 2, c.at[0] + c.size[0] / 2), [y0, y1] = range(c.at[1] - c.size[1] / 2, c.at[1] + c.size[1] / 2);
    const [z0, z1] = range(c.bottom - floors[roomOf[col]], c.top - floors[roomOf[col]]);
    let open = 0, all = 0;
    for (let z = z0; z <= z1 + 1e-6; z += C) for (let y = y0; y <= y1 + 1e-6; y += C) for (let x = x0; x <= x1 + 1e-6; x += C) {
      const at = column(x, y), k = cube(z);
      if (at < 0 || k < 0 || k >= nz) continue;
      all++;
      if (air[k * plane + at]) open++;
    }
    return all ? open / all : 1;
  };
  // Is there a board inside an open cabinet, over at least half of it, with room to put things on it?
  const hasShelf = (c) => {
    const col = column(c.at[0], c.at[1]);
    if (col < 0 || roomOf[col] < 0) return false;
    const floor = floors[roomOf[col]], from = Math.max(1, cube(c.bottom - floor)); // the floor itself is no shelf
    for (let k = from; k < nz && k * C + CABINET_LIMITS.overShelf <= c.top - floor + 1e-6; k++) {
      let held = 0, all = 0;
      for (let y = c.at[1] - c.size[1] / 2 + C / 2; y < c.at[1] + c.size[1] / 2; y += C) for (let x = c.at[0] - c.size[0] / 2 + C / 2; x < c.at[0] + c.size[0] / 2; x += C) {
        const at = column(x, y);
        if (at < 0) continue;
        all++;
        if (solid[k * plane + at]) held++;
      }
      if (all && held / all >= 0.5) return true;
    }
    return false;
  };
  const cabinets = Array.isArray(house.cabinets) ? checkCabinets(house.cabinets, house, airShare, hasShelf) : null;

  // The top of a listed cabinet, with the worktop that lies on it.
  const tops = (cabinets ? cabinets.kept : []).map((c) => {
    const col = column(c.at[0], c.at[1]), top = c.top - floors[roomOf[col]];
    return { room: roomOf[col], x: c.at[0], y: c.at[1], w: c.size[0] / 2 + C, d: c.size[1] / 2 + C, low: top - L.overTop, high: top + L.overTop };
  });
  const onCabinet = (x, y, h, room) => tops.some((c) => c.room === room && h >= c.low && h <= c.high && Math.abs(x - c.x) <= c.w && Math.abs(y - c.y) <= c.d);

  // Dusty cubes: they hold a piece that does not stand upright, with open air above it (or, on a
  // slope, in front of its upper side).
  const steepest = Math.cos((L.steepest * Math.PI) / 180);
  const dusty = new Map(); // cube -> { area, slanted, height }
  const isAir = (x, y, h) => { const at = column(x, y), k = cube(h); return at >= 0 && k >= 0 && k < nz && air[k * plane + at] === 1; };
  for (let t = 0; t < count; t++) {
    if (upright[t] < steepest - 1e-6 || !inReach(t)) continue;
    const slanted = upright[t] < 0.97, [fx, fy, fz] = facing.subarray(t * 3, t * 3 + 3);
    sweep(t, (x, y, z, area) => {
      const at = column(x, y);
      if (at < 0 || roomOf[at] < 0) return;
      const h = z - floors[roomOf[at]], k = cube(h);
      if (h < L.minHeight - 1e-6 || h > ceiling || k + 1 >= nz) return;
      if (!air[(k + 1) * plane + at] && !(slanted && isAir(x + fx * 1.5 * C, y + fy * 1.5 * C, h + fz * 1.5 * C))) return;
      if (onCabinet(x, y, h, roomOf[at])) return;
      const d = dusty.get(k * plane + at) || { area: 0, slanted: 0, height: 0 };
      d.area += area; d.height += h * area;
      if (slanted) d.slanted += area;
      dusty.set(k * plane + at, d);
    });
  }
  // Seen from above, cubes right on top of each other are one piece: together they count once.
  for (const [c, d] of dusty) {
    if (dusty.has(c + plane)) continue;
    let left = C * C;
    for (let b = c, e = d; e; b -= plane, e = dusty.get(b)) { e.counts = Math.min(e.area, left); left -= e.counts; }
  }

  // Dusty cubes that touch make one surface. A step of more than one cube starts a new one,
  // except on a slope.
  const surfaces = [], done = new Set();
  let dust = 0;
  for (const start of dusty.keys()) {
    if (done.has(start)) continue;
    done.add(start);
    const s = { free: false, area: 0, slanted: 0, height: 0, x: 0, y: 0, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, rooms: new Map() };
    const stack = [start];
    while (stack.length) {
      const c = stack.pop(), d = dusty.get(c), at = c % plane, i = at % nx, j = (at - i) / nx, k = (c - at) / plane;
      const area = d.counts;
      if (!inWall[at]) s.free = true;
      s.area += area; s.x += i * area; s.y += j * area;
      s.height += (d.height / d.area) * area; s.slanted += (d.slanted / d.area) * area;
      s.x0 = Math.min(s.x0, i); s.x1 = Math.max(s.x1, i); s.y0 = Math.min(s.y0, j); s.y1 = Math.max(s.y1, j);
      s.rooms.set(roomOf[at], (s.rooms.get(roomOf[at]) || 0) + area);
      const slope = d.slanted > d.area / 2;
      for (let dk = -2; dk <= 2; dk++) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (i + di < 0 || i + di >= nx || j + dj < 0 || j + dj >= ny || k + dk < 0) continue;
        const b = (k + dk) * plane + (j + dj) * nx + i + di, e = dusty.get(b);
        if (!e || done.has(b) || (Math.abs(dk) > 1 && !(slope && e.slanted > e.area / 2))) continue;
        done.add(b);
        stack.push(b);
      }
    }
    if (!s.free) continue; // window sills and skirting boards belong to the wall
    dust += s.area;
    const longest = Math.max(s.x1 - s.x0 + 1, s.y1 - s.y0 + 1) * C;
    if (s.area < L.minArea || s.area / longest < L.minWidth * 0.9) continue;
    const room = [...s.rooms].sort((a, b) => b[1] - a[1])[0][0];
    surfaces.push({
      room: rooms[room].id, at: [r2(minX + (s.x / s.area + 0.5) * C), r2(minY + (s.y / s.area + 0.5) * C)],
      height: r2(s.height / s.area), area: r2(s.area), ...(s.slanted > s.area / 2 ? { slanted: true } : {}),
    });
  }
  surfaces.sort((a, b) => b.area - a.area || a.at[0] - b.at[0] || a.at[1] - b.at[1]);

  const legs = findLegs(T, count, inReach, { minX, minY, maxX, maxY, column, roomOf, rooms, floors, nearWall, starts: middles(0.1, 1.8).map((at) => [minX + ((at % nx) + 0.5) * C, minY + (Math.floor(at / nx) + 0.5) * C]) });
  return {
    cleaning: { source: '3d-model', dust: r2(dust), surfaces: surfaces.slice(0, L.most), legs: legs.slice(0, L.most) },
    found: { surfaces: surfaces.length, legs: legs.length },
    ...(cabinets ? { cabinets } : {}), // only when house.json lists them
  };
}

// Cuts the model just above the floor. Every small closed shape in that cut is a leg.
function findLegs(T, count, inReach, { minX, minY, maxX, maxY, column, roomOf, rooms, floors, nearWall, starts }) {
  const L = CLEANING_LIMITS, F = 0.01; // a 1 cm grid, with an empty border
  const W = Math.ceil((maxX - minX) / F) + 3, H = Math.ceil((maxY - minY) / F) + 3;
  const mark = new Uint8Array(W * H); // 1: cut line, 2: open floor
  for (let t = 0; t < count; t++) {
    if (!inReach(t)) continue;
    const o = t * 9;
    const col = column((T[o] + T[o + 3] + T[o + 6]) / 3, (T[o + 1] + T[o + 4] + T[o + 7]) / 3);
    const z = L.legCut + (col >= 0 && roomOf[col] >= 0 ? floors[roomOf[col]] : 0);
    const hits = [];
    for (const [p, q] of [[0, 3], [3, 6], [6, 0]]) {
      const a = T[o + p + 2] - z, b = T[o + q + 2] - z;
      if (a * b < 0) { const f = a / (a - b); hits.push([T[o + p] + (T[o + q] - T[o + p]) * f, T[o + p + 1] + (T[o + q + 1] - T[o + p + 1]) * f]); }
    }
    if (hits.length !== 2) continue;
    const [a, b] = hits, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (F / 2)));
    for (let s = 0; s <= n; s++) {
      const i = Math.floor((a[0] + ((b[0] - a[0]) * s) / n - minX) / F) + 1, j = Math.floor((a[1] + ((b[1] - a[1]) * s) / n - minY) / F) + 1;
      if (i > 0 && j > 0 && i < W - 1 && j < H - 1) mark[j * W + i] = 1;
    }
  }
  // Open floor is what can be reached between the shapes; a shape inside another is not a leg.
  // Rooms closed off by walls are reached from their own middle.
  const flood = (start) => {
    if (mark[start]) return;
    mark[start] = 2;
    const stack = [start];
    while (stack.length) {
      const c = stack.pop(), i = c % W;
      for (const b of [i > 0 ? c - 1 : -1, i < W - 1 ? c + 1 : -1, c - W, c + W]) if (b >= 0 && b < mark.length && !mark[b]) { mark[b] = 2; stack.push(b); }
    }
  };
  flood(0);
  for (const [x, y] of starts) flood((Math.floor((y - minY) / F) + 1) * W + Math.floor((x - minX) / F) + 1);
  const legs = [], seen = new Uint8Array(mark.length);
  for (let c = 0; c < mark.length; c++) {
    if (mark[c] !== 1 || seen[c]) continue;
    seen[c] = 1;
    const stack = [c];
    let x0 = W, x1 = 0, y0 = H, y1 = 0, open = false;
    while (stack.length) {
      const d = stack.pop(), i = d % W, j = (d - i) / W;
      x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const b = d + dj * W + di;
        if (i + di < 0 || i + di >= W || b < 0 || b >= mark.length) continue;
        if (mark[b] === 2) open = true;
        if (mark[b] === 1 && !seen[b]) { seen[b] = 1; stack.push(b); }
      }
    }
    const size = Math.max(x1 - x0, y1 - y0) * F;
    if (!open || size > L.legSize + F) continue;
    const at = [minX + ((x0 + x1) / 2 - 0.5) * F, minY + ((y0 + y1) / 2 - 0.5) * F], col = column(at[0], at[1]);
    if (col < 0 || roomOf[col] < 0 || nearWall(at, 0.07)) continue; // door frames are in the walls
    legs.push({ room: rooms[roomOf[col]].id, at: at.map(r2), size: r2(size) });
  }
  return legs.sort((a, b) => b.size - a.size || a.at[0] - b.at[0] || a.at[1] - b.at[1]);
}
