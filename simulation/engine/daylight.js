// Scenario 5, "daylight in the deepest spot": how far is the darkest point of the rooms
// people use from the nearest window?
//
// Daylight spreads from every window across the open floor, around corners, like water.
// It passes through openings without a door, and through doors onto a balcony or yard
// (those are glass), but not through ordinary doors or the front door. The floor cell
// that light has to travel farthest to reach is the house's darkest spot.

import { OUTDOOR_ROOM_TYPES } from '../../skills/besthouse/lib/schema/defaults.js';
import { levelWalls, distPointSegment, closestOnSegment, segmentsIntersect, mainLevel } from '../../skills/besthouse/lib/schema/geometry.js';
import { buildAirGrid } from './air.js';
import { Heap } from '../../skills/besthouse/lib/schema/heap.js';
import { bandPoints } from './scoring.js';

export const DAYLIGHT_RULES = {
  maxPoints: 100,
  goodMeters: 5.5, // darkest spot at most this far from a window: GOOD
  barelyMeters: 8, // at most this far: BARELY; farther, or no daylight at all: FAIL
  gridStep: 0.1,
  rooms: ['living', 'dining', 'kitchen', 'bedroom', 'study'], // the rooms that are measured
  minWindowWidth: 0.3,
};

export function scoreDaylight(house) {
  const rules = DAYLIGHT_RULES;
  const level = mainLevel(house);
  const info = levelWalls(level);
  const base = { id: 'daylight', title: 'Daylight', maxPoints: rules.maxPoints };
  const grid = buildAirGrid(level, info, rules.gridStep);
  const { nx, ny, n, step, roomOf, right, up, rightDoor, upDoor, center } = grid;
  const types = level.rooms.map((r) => r.type);
  const outdoor = (r) => r >= 0 && OUTDOOR_ROOM_TYPES.has(types[r]);
  const roomIndex = new Map(level.rooms.map((r, i) => [r.id, i]));

  // Which doors let light through?
  const lightThrough = info.doors.map((d) => {
    if (d.kind === 'opening') return true;
    if (d.between.includes('outside')) return false;
    return d.between.some((id) => outdoor(roomIndex.get(id)));
  });
  const blockers = [...info.walls, ...info.doors.filter((_, k) => !lightThrough[k])];

  // Light starts at windows that open onto the outdoors, and everywhere on balconies and yards.
  const far = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);
  const origin = new Int32Array(n).fill(-1); // which window (index), or -2 for open air
  const heap = new Heap();
  const windows = info.windows.filter((w) => w.width >= rules.minWindowWidth && (w.onto === null || outdoor(roomIndex.get(w.onto))) && !outdoor(roomIndex.get(w.room)));
  windows.forEach((w, wi) => {
    const room = roomIndex.get(w.room);
    for (let idx = 0; idx < n; idx++) {
      if (roomOf[idx] !== room) continue;
      const d = distPointSegment(center(idx), w.a, w.b);
      if (d <= step * 0.75 && d < far[idx]) { far[idx] = d; origin[idx] = wi; }
    }
  });
  for (let idx = 0; idx < n; idx++) if (outdoor(roomOf[idx])) { far[idx] = 0; origin[idx] = -2; }
  for (let idx = 0; idx < n; idx++) if (far[idx] < Infinity) heap.push(far[idx], idx);

  const passable = (door) => door < 0 || lightThrough[door];
  const linkR = (idx) => right[idx] && passable(rightDoor[idx]);
  const linkU = (idx) => up[idx] && passable(upDoor[idx]);
  const open = (a, di, dj) => {
    // Is the single step from cell a in direction (di, dj) open? (one of di, dj is 0)
    if (di === 1) return linkR(a);
    if (di === -1) return linkR(a - 1);
    if (dj === 1) return linkU(a);
    return linkU(a - nx);
  };
  const moves = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (heap.size) {
    const cur = heap.pop();
    const d = heap.lastKey;
    if (d > far[cur]) continue;
    const ci = cur % nx, cj = Math.floor(cur / nx);
    for (const [di, dj] of moves) {
      const ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
      const next = nj * nx + ni;
      if (roomOf[next] < 0) continue;
      let ok;
      if (di === 0 || dj === 0) ok = open(cur, di, dj);
      else ok = open(cur, di, 0) && open(cur + di, 0, dj) && open(cur, 0, dj) && open(cur + dj * nx, di, 0); // both ways round the corner
      if (!ok) continue;
      const nd = d + step * (di !== 0 && dj !== 0 ? Math.SQRT2 : 1);
      if (nd < far[next]) {
        far[next] = nd;
        parent[next] = cur;
        origin[next] = origin[cur];
        heap.push(nd, next);
      }
    }
  }

  // The darkest cell of the measured rooms.
  const measured = new Set(rules.rooms);
  let darkest = -1;
  const darkCells = new Map(); // room index -> cells with no daylight at all
  for (let idx = 0; idx < n; idx++) {
    const r = roomOf[idx];
    if (r < 0 || !measured.has(types[r])) continue;
    if (far[idx] === Infinity) {
      if (!darkCells.has(r)) darkCells.set(r, []);
      darkCells.get(r).push(idx);
    } else if (darkest < 0 || far[idx] > far[darkest]) darkest = idx;
  }
  const r3 = (v) => Math.round(v * 1000) / 1000;

  if (darkCells.size > 0) {
    // A room with no daylight at all: show the middle of the biggest one.
    let room = -1;
    for (const [r, cells] of darkCells) if (room < 0 || cells.length > darkCells.get(room).length) room = r;
    const cells = darkCells.get(room);
    let cx = 0, cy = 0;
    for (const c of cells) { const p = center(c); cx += p[0] / cells.length; cy += p[1] / cells.length; }
    let spot = cells[0];
    for (const c of cells) if (Math.hypot(center(c)[0] - cx, center(c)[1] - cy) < Math.hypot(center(spot)[0] - cx, center(spot)[1] - cy)) spot = c;
    return {
      ...base, outcome: 'FAIL', points: 0,
      measured: { meters: null, room: level.rooms[room].id, reason: `no daylight reaches ${level.rooms[room].type} "${level.rooms[room].id}"` },
      cues: { spot: center(spot).map(r3), room: level.rooms[room].id, path: null, source: null, meters: null },
    };
  }
  if (darkest < 0) {
    return { ...base, outcome: 'FAIL', points: 0, measured: { meters: null, reason: 'the house has no living room, kitchen or bedroom to measure' }, cues: null };
  }

  // The exact length of the light's path: pull the grid route tight around the corners.
  const cells = [];
  for (let c = darkest; c >= 0; c = parent[c]) cells.push(c);
  const pts = cells.map(center);
  const sees = (a, b) => !blockers.some((w) => segmentsIntersect(a, b, w.a, w.b));
  const path = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !sees(pts[i], pts[j])) j--;
    path.push(pts[j]);
    i = j;
  }
  let source;
  const last = path[path.length - 1];
  if (origin[darkest] >= 0) {
    const w = windows[origin[darkest]];
    // Finish at the point of the window nearest to the last corner.
    const before = path.length > 1 ? path[path.length - 2] : last;
    const hit = sees(before, closestOnSegment(before, w.a, w.b)) && path.length > 1 ? closestOnSegment(before, w.a, w.b) : closestOnSegment(last, w.a, w.b);
    if (path.length > 1 && sees(before, hit)) path[path.length - 1] = hit; else path.push(hit);
    source = { kind: 'window', at: w.at, room: w.room, outward: w.outward };
  } else {
    source = { kind: 'outdoor', at: last, room: level.rooms[roomOf[cells[cells.length - 1]]].id };
  }
  let meters = 0;
  for (let k = 0; k + 1 < path.length; k++) meters += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]);

  let outcome, quality;
  if (meters <= rules.goodMeters) { outcome = 'GOOD'; quality = 1 - meters / rules.goodMeters; }
  else if (meters <= rules.barelyMeters) { outcome = 'BARELY'; quality = (rules.barelyMeters - meters) / (rules.barelyMeters - rules.goodMeters); }
  else { outcome = 'FAIL'; quality = (2 * rules.barelyMeters - meters) / rules.barelyMeters; }

  const room = level.rooms[roomOf[darkest]];
  return {
    ...base,
    outcome,
    points: bandPoints(rules.maxPoints, outcome, quality),
    measured: { meters: Math.round(meters * 10) / 10, room: room.id, roomType: room.type, lightFrom: source.kind === 'window' ? `window of "${source.room}"` : `"${source.room}"` },
    cues: {
      spot: center(darkest).map(r3),
      room: room.id,
      path: path.slice().reverse().map((p) => p.map(r3)), // from the light source to the darkest spot
      source,
      meters,
    },
  };
}
