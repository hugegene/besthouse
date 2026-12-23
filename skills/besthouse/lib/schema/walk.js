// Walking routes, shared by the toilet dash, dirty legs and laundry trek scenarios.
//
// The floor is drawn onto a 5 cm grid. A cell is walkable when a person (a circle of
// 0.2 m radius) fits there without touching a wall or furniture. A shortest-time search
// then spreads outward from a set of starting cells.

import { NON_BLOCKING_FIXTURES } from './defaults.js';
import { levelBounds, pointInPolygon, distPointSegment, pointInFixture } from './geometry.js';
import { Heap } from './heap.js';

export const WALK_RULES = {
  gridStep: 0.05,
  personRadius: 0.2,
  furnitureGap: 0.08,
};

// How far inside its room's outline a person must stand to count as "at" a fixture there.
const IN_ROOM_MARGIN = 0.1;

export function buildWalkGrid(level, wallsInfo, rules = WALK_RULES) {
  const step = rules.gridStep;
  const b = levelBounds(level);
  const x0 = b.minX - 0.25, y0 = b.minY - 0.25;
  const nx = Math.ceil((b.maxX - b.minX + 0.5) / step) + 1;
  const ny = Math.ceil((b.maxY - b.minY + 0.5) / step) + 1;
  const free = new Uint8Array(nx * ny);
  const roomOf = new Int16Array(nx * ny).fill(-1);
  const blockers = (level.fixtures || []).filter((f) => !NON_BLOCKING_FIXTURES.has(f.type) && f.room !== 'outside');
  const doorways = wallsInfo.doors;

  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = [x0 + i * step, y0 + j * step];
      let room = -1;
      for (let r = 0; r < level.rooms.length; r++) {
        if (pointInPolygon(p, level.rooms[r].outline)) { room = r; break; }
      }
      const idx = j * nx + i;
      roomOf[idx] = room;
      let inside = room >= 0;
      if (!inside) {
        // A doorway in a thick wall lies between two room outlines.
        for (const d of doorways) {
          const rx = p[0] - d.at[0], ry = p[1] - d.at[1];
          if (Math.abs(rx * d.dir[0] + ry * d.dir[1]) <= d.width / 2 && Math.abs(rx * d.normal[0] + ry * d.normal[1]) <= 0.3) {
            inside = true;
            break;
          }
        }
      }
      if (!inside) continue;
      let ok = true;
      for (const w of wallsInfo.walls) {
        if (distPointSegment(p, w.a, w.b) < rules.personRadius) { ok = false; break; }
      }
      if (!ok) continue;
      for (const f of blockers) {
        if (pointInFixture(p, f, rules.personRadius * 0.5 + rules.furnitureGap)) { ok = false; break; }
      }
      if (ok) free[idx] = 1;
    }
  }
  const cellPoint = (idx) => [x0 + (idx % nx) * step, y0 + Math.floor(idx / nx) * step];
  return { step, x0, y0, nx, ny, free, roomOf, cellPoint };
}

// The walkable cells right next to a fixture, inside the fixture's own room.
// A cell standing in a doorway of that room does not count: a person there has not come in
// yet, and the door would never be counted on their route.
export function cellsAround(grid, level, fx, reach) {
  const roomIndex = level.rooms.findIndex((r) => r.id === fx.room);
  if (roomIndex < 0) return [];
  const outline = level.rooms[roomIndex].outline;
  const wellInside = (p) => {
    for (let k = 0; k < outline.length; k++) {
      if (distPointSegment(p, outline[k], outline[(k + 1) % outline.length]) < IN_ROOM_MARGIN) return false;
    }
    return true;
  };
  const { step, x0, y0, nx, ny, free, roomOf } = grid;
  const out = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const idx = j * nx + i;
      if (!free[idx] || roomOf[idx] !== roomIndex) continue;
      const p = [x0 + i * step, y0 + j * step];
      if (pointInFixture(p, fx, reach) && wellInside(p)) out.push(idx);
    }
  }
  return out;
}

// The walkable cells within `radius` of a point (optionally only those in one room).
export function cellsNear(grid, p, radius, roomIndex = null) {
  const { step, x0, y0, nx, ny, free, roomOf } = grid;
  const out = [];
  const i0 = Math.max(0, Math.floor((p[0] - radius - x0) / step)), i1 = Math.min(nx - 1, Math.ceil((p[0] + radius - x0) / step));
  const j0 = Math.max(0, Math.floor((p[1] - radius - y0) / step)), j1 = Math.min(ny - 1, Math.ceil((p[1] + radius - y0) / step));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const idx = j * nx + i;
      if (!free[idx] || (roomIndex !== null && roomOf[idx] !== roomIndex)) continue;
      if (Math.hypot(x0 + i * step - p[0], y0 + j * step - p[1]) <= radius) out.push(idx);
    }
  }
  return out;
}

const sideOf = (p, door) => ((p[0] - door.at[0]) * door.normal[0] + (p[1] - door.at[1]) * door.normal[1] >= 0 ? 1 : -1);

// Does the straight move p -> q pass through this doorway?
export function crossesDoor(p, q, door) {
  if (sideOf(p, door) === sideOf(q, door)) return false;
  const sp = (p[0] - door.at[0]) * door.normal[0] + (p[1] - door.at[1]) * door.normal[1];
  const sq = (q[0] - door.at[0]) * door.normal[0] + (q[1] - door.at[1]) * door.normal[1];
  const t = sp / (sp - sq);
  const x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t;
  return Math.abs((x - door.at[0]) * door.dir[0] + (y - door.at[1]) * door.dir[1]) <= door.width / 2 + 1e-9;
}

function lineOfSight(grid, a, b) {
  const { step, x0, y0, nx, free } = grid;
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (step * 0.5)));
  for (let k = 0; k <= n; k++) {
    const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n;
    const i = Math.round((x - x0) / step), j = Math.round((y - y0) / step);
    if (!free[j * nx + i]) return false;
  }
  return true;
}

// Removes the staircase steps a grid route has, keeping only the corners it needs.
export function straighten(grid, pts) {
  const out = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !lineOfSight(grid, pts[i], pts[j])) j--;
    out.push(pts[j]);
    i = j;
  }
  return out;
}

/**
 * Shortest-time search outward from `seeds` (cell numbers).
 *   speed:        meters per second
 *   doors:        the doors that cost time to pass (from levelWalls)
 *   doorSeconds:  seconds added for each of those doors
 *   enterSeconds: optional (fromRoomIndex, toRoomIndex) => extra seconds for stepping into a room
 * Returns { time, parent, source }: per cell, the seconds from the nearest seed, the cell it
 * was reached from, and which seed group (the index given in `groups`) it belongs to.
 */
export function spreadFrom(grid, seeds, { speed, doors = [], doorSeconds = 0, enterSeconds = null, groups = null }) {
  const { step, nx, ny, free, roomOf, cellPoint } = grid;

  // Cells close to a doorway are the only ones whose moves can pass through that door.
  const nearDoors = new Map();
  for (const d of doors) {
    for (let idx = 0; idx < nx * ny; idx++) {
      if (!free[idx]) continue;
      if (distPointSegment(cellPoint(idx), d.a, d.b) <= step * 1.5) {
        if (!nearDoors.has(idx)) nearDoors.set(idx, []);
        nearDoors.get(idx).push(d);
      }
    }
  }

  const time = new Float64Array(nx * ny).fill(Infinity);
  const parent = new Int32Array(nx * ny).fill(-1);
  const source = new Int16Array(nx * ny).fill(-1);
  const heap = new Heap();
  seeds.forEach((cell, k) => {
    time[cell] = 0;
    source[cell] = groups ? groups[k] : 0;
    heap.push(0, cell);
  });
  const moves = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (heap.size) {
    const cur = heap.pop();
    const curTime = heap.lastKey;
    if (curTime > time[cur]) continue;
    const ci = cur % nx, cj = Math.floor(cur / nx);
    for (const [di, dj] of moves) {
      const ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
      const next = nj * nx + ni;
      if (!free[next]) continue;
      if (di !== 0 && dj !== 0 && (!free[cj * nx + ni] || !free[nj * nx + ci])) continue; // no cutting corners
      let cost = (step * (di !== 0 && dj !== 0 ? Math.SQRT2 : 1)) / speed;
      const doorsHere = nearDoors.get(cur) || nearDoors.get(next);
      if (doorsHere) {
        const p = cellPoint(cur), q = cellPoint(next);
        for (const d of doors) if (crossesDoor(p, q, d)) cost += doorSeconds;
      }
      if (enterSeconds && roomOf[next] >= 0 && roomOf[next] !== roomOf[cur]) cost += enterSeconds(roomOf[cur], roomOf[next]);
      if (curTime + cost < time[next]) {
        time[next] = curTime + cost;
        parent[next] = cur;
        source[next] = source[cur];
        heap.push(time[next], next);
      }
    }
  }
  return { time, parent, source };
}

/**
 * Follows the search back from `cell` to the seed it came from.
 * Returns { path, meters, doorsCrossed }: the straightened route (starting at `cell`),
 * its length, and each door on it with the distance at which it is passed.
 */
export function traceRoute(grid, spread, cell, doors = []) {
  const cells = [];
  for (let c = cell; c >= 0; c = spread.parent[c]) cells.push(c);
  const path = straighten(grid, cells.map(grid.cellPoint));
  let meters = 0;
  const doorsCrossed = [];
  for (let k = 0; k + 1 < path.length; k++) {
    for (const d of doors) {
      if (crossesDoor(path[k], path[k + 1], d)) doorsCrossed.push({ id: d.id, atMeters: meters + Math.hypot(d.at[0] - path[k][0], d.at[1] - path[k][1]) });
    }
    meters += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]);
  }
  return { path, meters, doorsCrossed };
}

export const roundPath = (path) => path.map((p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);
