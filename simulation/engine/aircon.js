// Scenario 7, "air-conditioner access": how does a technician reach the outdoor unit
// (the compressor) of the air-conditioner to install or repair it?
//
//   GOOD    stands next to it: the unit is on a balcony or in a yard with room to work,
//           or beside an outside corridor, on the ground or on the roof
//   BARELY  climbs through a window onto a ledge with a railing, or leans over the low wall
//           of a balcony or yard with the unit within arm's reach
//   FAIL    the unit hangs outside, above the ground, with no railing, or cannot be reached
//
// Above the ground a technician always starts from inside the home, except where an outside
// corridor passes the unit.
//
// The worst-placed unit counts. A house that lists no unit is scored on the best place
// where one could be put.

import { OUTDOOR_ROOM_TYPES, NON_BLOCKING_FIXTURES } from '../../skills/besthouse/lib/schema/defaults.js';
import { hasLowWalls, levelWalls, airconLedge, roomAt, distPointFixture, distPointSegment, closestOnSegment, pointInFixture, pointInPolygon, mainLevel } from '../../skills/besthouse/lib/schema/geometry.js';
import { bandPoints } from './scoring.js';

export const AIRCON_RULES = {
  maxPoints: 100,
  armReach: 0.8, // meters from a yard's or balcony's low wall to the unit
  minWindow: 0.5, // a window must be at least this wide to climb through
  workSpace: 0.6, // meters of clear floor needed beside a unit to stand and work
};

// Smallest distance between a fixture's footprint and a segment.
function distFixtureSegment(fx, a, b) {
  let best = Infinity;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(len / 0.05));
  for (let k = 0; k <= n; k++) {
    const d = distPointFixture([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], fx);
    if (d < best) best = d;
  }
  return best;
}

export function scoreAircon(house) {
  const rules = AIRCON_RULES;
  const level = mainLevel(house);
  const info = levelWalls(level);
  const base = { id: 'aircon', title: 'Air-conditioner access', maxPoints: rules.maxPoints };
  const storey = house.storey ?? 1;
  const outdoorRooms = level.rooms.filter((r) => OUTDOOR_ROOM_TYPES.has(r.type));
  const units = (level.fixtures || []).filter((f) => f.type === 'aircon_outdoor_unit');
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const windows = info.windows.filter((w) => w.onto === null && w.width >= rules.minWindow);

  // How much clear floor is there to stand on beside a unit in a yard or on a balcony?
  const standingSpot = (unit, room) => {
    const others = (level.fixtures || []).filter((f) => f !== unit && f.room === room.id && !NON_BLOCKING_FIXTURES.has(f.type));
    let best = null, count = 0;
    for (let dx = -1.2; dx <= 1.2001; dx += 0.1) {
      for (let dy = -1.2; dy <= 1.2001; dy += 0.1) {
        const p = [unit.at[0] + dx, unit.at[1] + dy];
        const d = distPointFixture(p, unit);
        if (d < 0.25 || d > rules.workSpace + 0.25 || !pointInPolygon(p, room.outline)) continue;
        if (others.some((f) => pointInFixture(p, f, 0.2))) continue;
        if (info.walls.some((w) => distPointSegment(p, w.a, w.b) < 0.25)) continue;
        count++;
        if (!best || d < best.d) best = { at: p, d };
      }
    }
    return best ? { at: best.at, area: count * 0.01 } : null;
  };

  const judge = (unit) => {
    const room = level.rooms.find((r) => r.id === unit.room);
    if (room && OUTDOOR_ROOM_TYPES.has(room.type)) {
      const stand = standingSpot(unit, room);
      if (stand) return { outcome: 'GOOD', quality: Math.min(1, stand.area / 1.0), how: `stands in the ${room.type} "${room.id}"`, access: { kind: 'stand', room: room.id, at: stand.at.map(r3) } };
      return { outcome: 'BARELY', quality: 0.2, how: `the ${room.type} "${room.id}" has no room to stand beside the unit`, access: { kind: 'squeeze', room: room.id, at: unit.at } };
    }
    if (unit.mount === 'corridor') return { outcome: 'GOOD', quality: 0.5, how: 'stands in the outside corridor', access: { kind: 'corridor', at: unit.at } };
    if (unit.mount === 'ground' || unit.mount === 'roof' || storey <= 1) {
      const where = unit.mount === 'roof' ? 'roof' : 'ground';
      return { outcome: 'GOOD', quality: 0.5, how: `stands on the ${where}`, access: { kind: where, at: unit.at } };
    }
    // On a ledge with a railing: is there a window that opens onto the ledge?
    const ledge = airconLedge(level, info, unit);
    if (ledge && ledge.railing) {
      let door = null;
      for (const w of windows) {
        const mid = [w.at[0] + w.outward[0] * 0.25, w.at[1] + w.outward[1] * 0.25];
        const beside = [w.a, w.at, w.b].some((p) => pointInPolygon([p[0] + w.outward[0] * 0.25, p[1] + w.outward[1] * 0.25], ledge.outline));
        if (!beside) continue;
        const d = distPointFixture(mid, unit);
        if (!door || d < door.d) door = { d, w };
      }
      if (door) {
        return {
          outcome: 'BARELY', quality: Math.max(0, 1 - door.d / 2.5), how: `climbs through the window of "${door.w.room}" onto a ledge with a railing`,
          access: { kind: 'ledge', room: door.w.room, at: door.w.at.map(r3), railing: true },
        };
      }
    }
    // Hanging outside, above the ground: within arm's reach over the low wall of a yard or balcony?
    let reach = null;
    for (const room2 of outdoorRooms.filter(hasLowWalls)) {
      const o = room2.outline;
      for (let i = 0; i < o.length; i++) {
        const a = o[i], b = o[(i + 1) % o.length];
        const d = distFixtureSegment(unit, a, b);
        if (!reach || d < reach.d) reach = { d, kind: 'railing', room: room2.id, at: closestOnSegment(unit.at, a, b), outward: null };
      }
    }
    if (reach && reach.d <= rules.armReach) {
      return {
        outcome: 'BARELY', quality: 1 - reach.d / rules.armReach,
        how: `leans over the low wall of "${reach.room}"`,
        access: { kind: reach.kind, room: reach.room, at: reach.at.map(r3), reachMeters: r3(reach.d) },
      };
    }
    // Nothing within reach: the technician climbs out of the nearest window of any size.
    let exit = null;
    for (const w of info.windows.filter((x) => x.onto === null)) {
      const p = closestOnSegment(unit.at, w.a, w.b);
      const d = Math.hypot(p[0] - unit.at[0], p[1] - unit.at[1]);
      if (!exit || d < exit.d) exit = { d, at: p, room: w.room };
    }
    return {
      outcome: 'FAIL', quality: 1 - (storey - 2) / 8,
      how: `must climb outside ${ledge && ledge.railing ? 'to a ledge that no window opens onto' : 'with no railing'}, ${storey} storeys up`,
      access: { kind: 'climb', room: exit ? exit.room : null, at: exit ? exit.at.map(r3) : null, climbMeters: exit ? r3(exit.d) : null },
    };
  };

  let verdict, unit = null, note = null;
  if (units.length > 0) {
    const rank = { FAIL: 0, BARELY: 1, GOOD: 2 };
    for (const u of units) {
      const v = judge(u);
      if (!verdict || rank[v.outcome] < rank[verdict.outcome] || (rank[v.outcome] === rank[verdict.outcome] && v.quality < verdict.quality)) { verdict = v; unit = u; }
    }
  } else {
    // No unit listed: where is the best place one could go?
    note = 'no outdoor unit is listed, so the best place for one was scored';
    if (outdoorRooms.length > 0) {
      const room = outdoorRooms[0];
      verdict = { outcome: 'GOOD', quality: 0.3, how: `a unit could stand in the ${room.type} "${room.id}"`, access: null };
    } else if (storey <= 1) {
      verdict = { outcome: 'GOOD', quality: 0.3, how: 'a unit could stand on the ground', access: null };
    } else if (windows.length > 0) {
      verdict = { outcome: 'FAIL', quality: 1, how: `a unit could only hang outside the window of "${windows[0].room}", with no railing`, access: null };
    } else {
      verdict = { outcome: 'FAIL', quality: 0.5, how: 'there is nowhere to reach a unit from', access: null };
    }
  }

  // Which wall is the unit on, and which way is "out"?
  let wall = null;
  if (unit) {
    for (const w of info.walls) {
      const p = closestOnSegment(unit.at, w.a, w.b);
      const d = Math.hypot(p[0] - unit.at[0], p[1] - unit.at[1]);
      if (!wall || d < wall.d) wall = { d, at: p, a: w.a, b: w.b };
    }
  }
  // For a unit hanging outside the building: the direction pointing away from the wall.
  let outward = null;
  if (unit && wall && roomAt(level, unit.at) === null) {
    const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]) || 1;
    const n = [-(wall.b[1] - wall.a[1]) / len, (wall.b[0] - wall.a[0]) / len];
    const s = (unit.at[0] - wall.at[0]) * n[0] + (unit.at[1] - wall.at[1]) * n[1];
    outward = s >= 0 ? n : [-n[0], -n[1]];
  }

  return {
    ...base,
    outcome: verdict.outcome,
    points: bandPoints(rules.maxPoints, verdict.outcome, verdict.quality),
    measured: { how: verdict.how, storey, unitRoom: unit ? unit.room : null, units: units.length, ...(note ? { note } : {}) },
    cues: unit ? {
      unit: { at: unit.at, rotation: unit.rotation || 0, room: unit.room },
      access: verdict.access,
      wallPoint: wall ? wall.at.map(r3) : null,
      outward: outward ? outward.map(r3) : null,
      storey,
    } : null,
  };
}
