// Scenario 2, "dirty legs": someone comes home with muddy legs and walks from the front
// door to the nearest shower. How much floor gets dirty on the way?
//
// The trail is 0.6 m wide. Floor in rooms where people sit or sleep (living room, dining
// room, bedrooms, study) counts double; bathrooms and open-air yards do not count at all.

import { CLEAN_ROOM_TYPES, OUTDOOR_ROOM_TYPES } from '../../skills/besthouse/lib/schema/defaults.js';
import { levelWalls, roomAt, mainLevel } from '../../skills/besthouse/lib/schema/geometry.js';
import { buildWalkGrid, cellsAround, cellsNear, spreadFrom, traceRoute, roundPath } from '../../skills/besthouse/lib/schema/walk.js';
import { bandPoints } from './scoring.js';

export const DIRTY_LEGS_RULES = {
  maxPoints: 100,
  trailWidth: 0.6, // meters
  goodArea: 2.5, // at most this many square meters: GOOD
  barelyArea: 9, // at most this many: BARELY; more is FAIL
  reachShower: 0.3,
};

// How much a square meter of dirt counts in each kind of room.
export function dirtWeight(roomType) {
  if (roomType === 'bathroom' || OUTDOOR_ROOM_TYPES.has(roomType)) return 0;
  return CLEAN_ROOM_TYPES.has(roomType) ? 2 : 1;
}

export function scoreDirtyLegs(house) {
  const rules = DIRTY_LEGS_RULES;
  const level = mainLevel(house);
  const wallsInfo = levelWalls(level);
  const base = { id: 'dirty_legs', title: 'Dirty legs', maxPoints: rules.maxPoints };
  const fail = (reason) => ({ ...base, outcome: 'FAIL', points: 0, measured: { squareMeters: null, reason }, cues: null });

  const showers = (level.fixtures || []).filter((f) => f.type === 'shower' || f.type === 'bathtub');
  if (showers.length === 0) return fail('the house has no shower or bathtub');
  const entrance = wallsInfo.doors.find((d) => d.id === house.entrance);
  if (!entrance) return fail('the house has no entrance door');

  const grid = buildWalkGrid(level, wallsInfo);
  // The walk starts just inside the front door.
  const firstRoom = level.rooms.findIndex((r) => entrance.between.includes(r.id));
  const seeds = cellsNear(grid, entrance.at, 0.7, firstRoom);
  if (seeds.length === 0) return fail('there is no room to stand inside the front door');
  const spread = spreadFrom(grid, seeds, { speed: 1 });

  let end = -1;
  let shower = null;
  for (const s of showers) {
    for (const cell of cellsAround(grid, level, s, rules.reachShower)) {
      if (end < 0 || spread.time[cell] < spread.time[end]) { end = cell; shower = s; }
    }
  }
  if (end < 0 || spread.time[end] === Infinity) return fail('there is no walkable route from the front door to a shower');

  const route = traceRoute(grid, spread, end);
  const path = route.path.slice().reverse(); // from the door to the shower
  const typeOf = new Map(level.rooms.map((r) => [r.id, r.type]));

  // Walk the route in 5 cm steps and add up the dirt, room by room.
  const rooms = [];
  let area = 0, walked = 0, dirtyUntil = 0, lastRoom = entrance.between.find((r) => r !== 'outside');
  for (let k = 0; k + 1 < path.length; k++) {
    const len = Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]);
    const n = Math.max(1, Math.ceil(len / 0.05));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const room = roomAt(level, [path[k][0] + (path[k + 1][0] - path[k][0]) * t, path[k][1] + (path[k + 1][1] - path[k][1]) * t]) || lastRoom;
      lastRoom = room;
      const piece = len / n;
      const weight = dirtWeight(typeOf.get(room));
      let entry = rooms[rooms.length - 1];
      if (!entry || entry.room !== room) {
        entry = { room, type: typeOf.get(room), meters: 0, squareMeters: 0 };
        rooms.push(entry);
      }
      entry.meters += piece;
      entry.squareMeters += piece * rules.trailWidth * weight;
      area += piece * rules.trailWidth * weight;
      walked += piece;
      if (weight > 0) dirtyUntil = walked;
    }
  }

  let outcome, quality;
  if (area <= rules.goodArea) { outcome = 'GOOD'; quality = 1 - area / rules.goodArea; }
  else if (area <= rules.barelyArea) { outcome = 'BARELY'; quality = (rules.barelyArea - area) / (rules.barelyArea - rules.goodArea); }
  else { outcome = 'FAIL'; quality = (2 * rules.barelyArea - area) / rules.barelyArea; }

  const r1 = (v) => Math.round(v * 10) / 10;
  return {
    ...base,
    outcome,
    points: bandPoints(rules.maxPoints, outcome, quality),
    measured: {
      squareMeters: r1(area),
      meters: r1(route.meters),
      showerRoom: shower.room,
      rooms: rooms.map((r) => ({ room: r.room, type: r.type, meters: r1(r.meters), squareMeters: r1(r.squareMeters) })),
    },
    cues: {
      path: roundPath(path),
      meters: route.meters,
      dirtyUntil, // meters along the route after which the floor no longer counts (the bathroom)
      shower: { at: shower.at, rotation: shower.rotation || 0, room: shower.room },
      entrance: { at: entrance.at, dir: entrance.dir },
    },
  };
}
