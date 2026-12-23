// Pure 2D geometry shared by the checker, the scenario engine and the 3D builder.
// Plan coordinates: x to the right, y "up" on the drawing, in meters.

import { FIXTURE_SIZES, OUTDOOR_ROOM_TYPES } from './defaults.js';

// A yard or balcony has a half-height outer wall with no windows, unless a 3D model of the
// home shows full walls there and the room says so with "walls": "full".
export function hasLowWalls(room) {
  return !!room && OUTDOOR_ROOM_TYPES.has(room.type) && room.walls !== 'full';
}

export function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function polygonArea(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

export function pointInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function distPointSegment(p, a, b) {
  const vx = b[0] - a[0], vy = b[1] - a[1];
  const len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + vx * t), p[1] - (a[1] + vy * t));
}

function cross(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

// True when segment p1-p2 and segment q1-q2 cross or touch.
export function segmentsIntersect(p1, p2, q1, q2) {
  const d1 = cross(q2[0] - q1[0], q2[1] - q1[1], p1[0] - q1[0], p1[1] - q1[1]);
  const d2 = cross(q2[0] - q1[0], q2[1] - q1[1], p2[0] - q1[0], p2[1] - q1[1]);
  const d3 = cross(p2[0] - p1[0], p2[1] - p1[1], q1[0] - p1[0], q1[1] - p1[1]);
  const d4 = cross(p2[0] - p1[0], p2[1] - p1[1], q2[0] - p1[0], q2[1] - p1[1]);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  const on = (a, b, c) =>
    Math.min(a[0], b[0]) - 1e-12 <= c[0] && c[0] <= Math.max(a[0], b[0]) + 1e-12 &&
    Math.min(a[1], b[1]) - 1e-12 <= c[1] && c[1] <= Math.max(a[1], b[1]) + 1e-12;
  if (d1 === 0 && on(q1, q2, p1)) return true;
  if (d2 === 0 && on(q1, q2, p2)) return true;
  if (d3 === 0 && on(p1, p2, q1)) return true;
  if (d4 === 0 && on(p1, p2, q2)) return true;
  return false;
}

export function boundsOf(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  return { minX, minY, maxX, maxY };
}

export function levelBounds(level) {
  return boundsOf(level.rooms.flatMap((r) => r.outline));
}

export function roomAt(level, p) {
  for (const room of level.rooms) {
    if (pointInPolygon(p, room.outline)) return room.id;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Walls and doors
// ---------------------------------------------------------------------------

const WALL_SNAP = 0.15; // a door or window may sit this far from a room edge and still belong to it

function unionIntervals(list) {
  const sorted = list.slice().sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], iv[1]);
    else out.push([iv[0], iv[1]]);
  }
  return out;
}

function collectLines(level) {
  const lines = new Map();
  for (const room of level.rooms) {
    const o = room.outline;
    for (let i = 0; i < o.length; i++) {
      let a = o[i], b = o[(i + 1) % o.length];
      const len = dist(a, b);
      if (len < 1e-6) continue;
      let dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
      if (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0)) {
        dx = -dx; dy = -dy;
        [a, b] = [b, a];
      }
      const nx = -dy, ny = dx;
      const off = a[0] * nx + a[1] * ny;
      const key = `${Math.round(Math.atan2(dy, dx) * 1e4)}:${Math.round(off * 1e3)}`;
      let line = lines.get(key);
      if (!line) {
        line = { dir: [dx, dy], normal: [nx, ny], off, intervals: [], cuts: [] };
        lines.set(key, line);
      }
      const t0 = a[0] * dx + a[1] * dy, t1 = b[0] * dx + b[1] * dy;
      line.intervals.push([Math.min(t0, t1), Math.max(t0, t1)]);
    }
  }
  return [...lines.values()];
}

// Lines (room edges) that an opening at `at` sits on.
function linesAt(lines, at) {
  const hits = [];
  for (const line of lines) {
    const dn = Math.abs(at[0] * line.normal[0] + at[1] * line.normal[1] - line.off);
    if (dn > WALL_SNAP) continue;
    const t = at[0] * line.dir[0] + at[1] * line.dir[1];
    if (line.intervals.some((iv) => t >= iv[0] - 1e-6 && t <= iv[1] + 1e-6)) hits.push({ line, t, dn });
  }
  return hits.sort((p, q) => p.dn - q.dn);
}

/**
 * Turns a level's room outlines and doors into wall pieces with door gaps.
 * Returns:
 *   walls:   [{ a, b, aDoor, bDoor }]  wall pieces; aDoor / bDoor name the door whose
 *            jamb that end touches (or null when the end is a plain corner)
 *   doors:   [{ id, kind, at, width, height, between, dir, normal, a, b }]
 *   windows: [{ room, at, width, sill, head, shaded, dir, normal, outward, onto, a, b }]
 *   ignoredWindows: windows drawn on the low outer wall of a yard or balcony; there are none there
 *   problems: [string]  openings that are not on any room edge
 */
export function levelWalls(level) {
  const lines = collectLines(level);
  const doors = [];
  const windows = [];
  const ignoredWindows = [];
  const problems = [];
  const lowRoom = (id) => id !== null && hasLowWalls(level.rooms.find((r) => r.id === id));

  for (const door of level.doors || []) {
    const hits = linesAt(lines, door.at);
    if (hits.length === 0) {
      problems.push(`door "${door.id}" at [${door.at}] is not on any room edge`);
      continue;
    }
    const { line } = hits[0];
    const half = door.width / 2;
    for (const h of hits) h.line.cuts.push({ t0: h.t - half, t1: h.t + half, id: door.id });
    doors.push({
      id: door.id,
      kind: door.kind || 'door',
      at: [door.at[0], door.at[1]],
      width: door.width,
      height: door.height ?? 2.0,
      between: door.between,
      dir: line.dir,
      normal: line.normal,
      a: [door.at[0] - line.dir[0] * half, door.at[1] - line.dir[1] * half],
      b: [door.at[0] + line.dir[0] * half, door.at[1] + line.dir[1] * half],
    });
  }

  for (const win of level.windows || []) {
    const hits = linesAt(lines, win.at);
    if (hits.length === 0) {
      problems.push(`window at [${win.at}] is not on any room edge`);
      continue;
    }
    const { line } = hits[0];
    // Which way is "out" of the window's own room, and what lies on that side?
    const probe = (sign) => [win.at[0] + line.normal[0] * 0.3 * sign, win.at[1] + line.normal[1] * 0.3 * sign];
    const sign = roomAt(level, probe(1)) === win.room ? -1 : 1;
    const half = win.width / 2;
    const onto = roomAt(level, probe(sign)); // the room on the other side, or null for the open air
    if ((lowRoom(win.room) && (onto === null || lowRoom(onto))) || (onto === null && lowRoom(roomAt(level, probe(-sign))))) {
      ignoredWindows.push(win);
      continue;
    }
    windows.push({
      room: win.room,
      at: [win.at[0], win.at[1]],
      width: win.width,
      sill: win.sill ?? 0.9,
      head: win.head ?? 2.1,
      shaded: !!win.shaded,
      dir: line.dir,
      normal: line.normal,
      outward: [line.normal[0] * sign, line.normal[1] * sign],
      onto,
      a: [win.at[0] - line.dir[0] * half, win.at[1] - line.dir[1] * half],
      b: [win.at[0] + line.dir[0] * half, win.at[1] + line.dir[1] * half],
    });
  }

  const walls = [];
  for (const line of lines) {
    const point = (t) => [line.dir[0] * t + line.normal[0] * line.off, line.dir[1] * t + line.normal[1] * line.off];
    const cuts = line.cuts.slice().sort((p, q) => p.t0 - q.t0);
    for (const iv of unionIntervals(line.intervals)) {
      let cursor = iv[0];
      let startDoor = null;
      for (const cut of cuts) {
        if (cut.t1 <= iv[0] || cut.t0 >= iv[1]) continue;
        if (cut.t0 > cursor + 1e-6) {
          walls.push({ a: point(cursor), b: point(cut.t0), aDoor: startDoor, bDoor: cut.id });
        }
        if (cut.t1 > cursor) {
          cursor = cut.t1;
          startDoor = cut.id;
        }
      }
      if (iv[1] > cursor + 1e-6) {
        walls.push({ a: point(cursor), b: point(iv[1]), aDoor: startDoor, bDoor: null });
      }
    }
  }
  return { walls, doors, windows, ignoredWindows, problems };
}

/**
 * Real walls are thick, so a big object cannot slip through a doorway at a shallow angle.
 * This returns a short piece of wall across each end of every door gap (as deep as the wall
 * is thick), to add to the wall pieces when planning a route for a big object. The clear
 * width of each door stays exactly as given.
 */
export function doorJambs(wallsInfo, thickness = 0.1) {
  const out = [];
  for (const d of wallsInfo.doors) {
    for (const end of [d.a, d.b]) {
      out.push({
        a: [end[0] - d.normal[0] * thickness / 2, end[1] - d.normal[1] * thickness / 2],
        b: [end[0] + d.normal[0] * thickness / 2, end[1] + d.normal[1] * thickness / 2],
      });
    }
  }
  return out;
}

/**
 * The region an object's center may occupy on a level: inside any room, inside a
 * doorway, or on the porch just outside the entrance door.
 */
export function makeFreeRegion(level, wallsInfo, entranceId) {
  const strips = [];
  for (const d of wallsInfo.doors) {
    strips.push({ at: d.at, dir: d.dir, normal: d.normal, halfAlong: d.width / 2, lo: -0.3, hi: 0.3 });
  }
  let porch = null;
  const entrance = wallsInfo.doors.find((d) => d.id === entranceId);
  if (entrance) {
    const probe = [entrance.at[0] + entrance.normal[0] * 0.3, entrance.at[1] + entrance.normal[1] * 0.3];
    const sign = roomAt(level, probe) ? -1 : 1; // +normal side is outdoors when it is not inside a room
    const outward = [entrance.normal[0] * sign, entrance.normal[1] * sign];
    porch = { at: entrance.at, dir: entrance.dir, outward, halfAlong: entrance.width / 2 + 1.0, depth: 2.2 };
    strips.push({ at: entrance.at, dir: entrance.dir, normal: outward, halfAlong: porch.halfAlong, lo: 0, hi: porch.depth });
  }
  const contains = (p) => {
    for (const room of level.rooms) if (pointInPolygon(p, room.outline)) return true;
    for (const s of strips) {
      const rx = p[0] - s.at[0], ry = p[1] - s.at[1];
      const along = rx * s.dir[0] + ry * s.dir[1];
      const across = rx * s.normal[0] + ry * s.normal[1];
      if (Math.abs(along) <= s.halfAlong && across >= s.lo && across <= s.hi) return true;
    }
    return false;
  };
  const b = levelBounds(level);
  const bounds = { minX: b.minX - 0.5, minY: b.minY - 0.5, maxX: b.maxX + 0.5, maxY: b.maxY + 0.5 };
  if (porch) {
    for (const s of [-1, 1]) {
      for (const d of [0, porch.depth]) {
        const x = porch.at[0] + porch.dir[0] * porch.halfAlong * s + porch.outward[0] * d;
        const y = porch.at[1] + porch.dir[1] * porch.halfAlong * s + porch.outward[1] * d;
        bounds.minX = Math.min(bounds.minX, x - 0.2);
        bounds.maxX = Math.max(bounds.maxX, x + 0.2);
        bounds.minY = Math.min(bounds.minY, y - 0.2);
        bounds.maxY = Math.max(bounds.maxY, y + 0.2);
      }
    }
  }
  return { contains, bounds, porch };
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

export function fixtureSize(fx) {
  return fx.size || FIXTURE_SIZES[fx.type] || [0.6, 0.6, 0.8];
}

// Unit vectors of a fixture: `across` runs along its width, `front` points out of its front face.
export function fixtureAxes(fx) {
  const r = ((fx.rotation || 0) * Math.PI) / 180;
  return { across: [Math.cos(r), Math.sin(r)], front: [Math.sin(r), -Math.cos(r)] };
}

export function fixtureFootprint(fx, grow = 0) {
  const [w, d] = fixtureSize(fx);
  const { across, front } = fixtureAxes(fx);
  const hw = w / 2 + grow, hd = d / 2 + grow;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [
    fx.at[0] + across[0] * hw * sx + front[0] * hd * sy,
    fx.at[1] + across[1] * hw * sx + front[1] * hd * sy,
  ]);
}

export function pointInFixture(p, fx, grow = 0) {
  const [w, d] = fixtureSize(fx);
  const { across, front } = fixtureAxes(fx);
  const rx = p[0] - fx.at[0], ry = p[1] - fx.at[1];
  return Math.abs(rx * across[0] + ry * across[1]) <= w / 2 + grow &&
    Math.abs(rx * front[0] + ry * front[1]) <= d / 2 + grow;
}

export function mainLevel(house) {
  return house.levels[0];
}

// Distance from a point to a fixture's footprint (0 when the point is inside it).
export function distPointFixture(p, fx) {
  const [w, d] = fixtureSize(fx);
  const { across, front } = fixtureAxes(fx);
  const rx = p[0] - fx.at[0], ry = p[1] - fx.at[1];
  const dx = Math.max(0, Math.abs(rx * across[0] + ry * across[1]) - w / 2);
  const dy = Math.max(0, Math.abs(rx * front[0] + ry * front[1]) - d / 2);
  return Math.hypot(dx, dy);
}

// The closest point of segment a-b to p.
export function closestOnSegment(p, a, b) {
  const vx = b[0] - a[0], vy = b[1] - a[1];
  const len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return [a[0] + vx * t, a[1] + vy * t];
}

// Compass bearing (degrees clockwise from north) of a direction drawn on the plan.
// house.north is the bearing of the plan's "up" (+y) direction.
export function bearingOf(house, v) {
  const b = (house.north || 0) + (Math.atan2(v[0], v[1]) * 180) / Math.PI;
  return ((b % 360) + 360) % 360;
}

// The direction on the plan that points toward a compass bearing.
export function planDirection(house, bearing) {
  const r = ((bearing - (house.north || 0)) * Math.PI) / 180;
  return [Math.sin(r), Math.cos(r)];
}

// Splits every wall piece into stretches that are full height or low. The outer edge of a
// yard or balcony is a half-height wall (a parapet), unless a 3D model showed full walls
// there; everything else is a full wall.
// Returns, for each wall of wallsInfo.walls, a list of { from, to, low } in meters along it.
export function wallSpans(level, wallsInfo) {
  const byId = new Map(level.rooms.map((r) => [r.id, r]));
  return wallsInfo.walls.map((w) => {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1e-9;
    const u = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len];
    const cuts = [0, len];
    for (const r of level.rooms) for (const p of r.outline) {
      const t = (p[0] - w.a[0]) * u[0] + (p[1] - w.a[1]) * u[1];
      if (t > 0.01 && t < len - 0.01 && distPointSegment(p, w.a, w.b) < 0.02) cuts.push(t);
    }
    cuts.sort((p, q) => p - q);
    const spans = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
      if (cuts[i + 1] - cuts[i] < 1e-6) continue;
      const m = (cuts[i] + cuts[i + 1]) / 2, p = [w.a[0] + u[0] * m, w.a[1] + u[1] * m];
      const sides = [1, -1].map((k) => roomAt(level, [p[0] - u[1] * 0.1 * k, p[1] + u[0] * 0.1 * k]));
      const open = (id) => id !== null && hasLowWalls(byId.get(id));
      const low = sides.some(open) && sides.every((id) => id === null || open(id));
      const last = spans[spans.length - 1];
      if (last && last.low === low) last.to = cuts[i + 1];
      else spans.push({ from: cuts[i], to: cuts[i + 1], low });
    }
    return spans;
  });
}

// The room from which a drying rack that hangs outside the building is reached: the nearest
// yard or balcony, or else the nearest room. Null when nothing is within 1 meter.
export function roomBeside(level, fx) {
  let best = null;
  for (const r of level.rooms) {
    let d = Infinity;
    r.outline.forEach((p, i) => { d = Math.min(d, distPointSegment(fx.at, p, r.outline[(i + 1) % r.outline.length])); });
    if (d > 1) continue;
    const rank = d + (OUTDOOR_ROOM_TYPES.has(r.type) ? 0 : 1);
    if (!best || rank < best.rank) best = { rank, id: r.id };
  }
  return best ? best.id : null;
}

// The ledge an air-conditioner outdoor unit stands on, when it has a railing or a drawn
// outline: { outline, railing, outward }. Null for a unit on bare brackets.
export function airconLedge(level, wallsInfo, unit) {
  if (unit.room !== 'outside' || (!unit.railing && !unit.ledge)) return null;
  let wall = null;
  for (const w of wallsInfo.walls) {
    const p = closestOnSegment(unit.at, w.a, w.b), d = Math.hypot(p[0] - unit.at[0], p[1] - unit.at[1]);
    if (!wall || d < wall.d) wall = { d, p, w };
  }
  if (!wall) return null;
  const len = Math.hypot(wall.w.b[0] - wall.w.a[0], wall.w.b[1] - wall.w.a[1]) || 1;
  const u = [(wall.w.b[0] - wall.w.a[0]) / len, (wall.w.b[1] - wall.w.a[1]) / len];
  const side = (unit.at[0] - wall.p[0]) * -u[1] + (unit.at[1] - wall.p[1]) * u[0] >= 0 ? 1 : -1;
  const out = [-u[1] * side, u[0] * side];
  const at = (m, n) => [wall.p[0] + u[0] * m + out[0] * n, wall.p[1] + u[1] * m + out[1] * n];
  const outline = unit.ledge || [at(-1.2, 0), at(1.2, 0), at(1.2, Math.max(1, wall.d + 0.4)), at(-1.2, Math.max(1, wall.d + 0.4))];
  return { outline, railing: !!unit.railing, outward: out };
}
