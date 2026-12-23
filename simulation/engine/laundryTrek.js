// Scenario 9, "laundry trek": how much hassle is it to carry a basket of wet washing from
// the washing machine to where the clothes dry?
//
// "Hassle seconds" = walking time at 1 m/s, plus 3 s for every door, plus 5 s for every
// bedroom or living room the route enters.

import { levelWalls, mainLevel, roomBeside } from '../../skills/besthouse/lib/schema/geometry.js';
import { buildWalkGrid, cellsAround, spreadFrom, traceRoute, roundPath } from '../../skills/besthouse/lib/schema/walk.js';
import { bandPoints } from './scoring.js';

export const LAUNDRY_RULES = {
  maxPoints: 100,
  walkSpeed: 1, // meters per second, carrying a heavy basket
  doorSeconds: 3,
  roomSeconds: 5, // for entering a bedroom or a living room with wet washing
  goodSeconds: 5,
  barelySeconds: 15,
  reach: 0.45,
  reachOut: 0.8, // leaning over a low wall to rods outside
};

const PRIVATE_ROOMS = new Set(['bedroom', 'living']);

export function scoreLaundryTrek(house) {
  const rules = LAUNDRY_RULES;
  const level = mainLevel(house);
  const wallsInfo = levelWalls(level);
  const base = { id: 'laundry_trek', title: 'Laundry trek', maxPoints: rules.maxPoints };
  const fail = (reason) => ({ ...base, outcome: 'FAIL', points: 0, measured: { seconds: null, reason }, cues: null });

  const fixtures = level.fixtures || [];
  const washers = fixtures.filter((f) => f.type === 'washing_machine');
  let spots = fixtures.filter((f) => f.type === 'drying_rack');
  if (spots.length === 0) spots = fixtures.filter((f) => f.type === 'dryer');
  if (washers.length === 0) return fail('the house has no washing machine');
  if (spots.length === 0) return fail('the house has no drying rack or dryer');

  const grid = buildWalkGrid(level, wallsInfo);
  const realDoors = wallsInfo.doors.filter((d) => d.kind === 'door');
  const types = level.rooms.map((r) => r.type);
  const seeds = [], groups = [];
  washers.forEach((w, wi) => {
    for (const cell of cellsAround(grid, level, w, rules.reach)) { seeds.push(cell); groups.push(wi); }
  });
  if (seeds.length === 0) return fail('there is no room to stand at the washing machine');
  const spread = spreadFrom(grid, seeds, {
    speed: rules.walkSpeed,
    doors: realDoors,
    doorSeconds: rules.doorSeconds,
    enterSeconds: (from, to) => (PRIVATE_ROOMS.has(types[to]) ? rules.roomSeconds : 0),
    groups,
  });

  let end = -1, spot = null;
  for (const s of spots) {
    // rods that hang outside are filled by leaning over the wall beside them
    const reached = s.room === 'outside' ? { ...s, room: roomBeside(level, s) } : s;
    for (const cell of cellsAround(grid, level, reached, s.room === 'outside' ? rules.reachOut : rules.reach)) {
      if (end < 0 || spread.time[cell] < spread.time[end]) { end = cell; spot = s; }
    }
  }
  if (end < 0 || spread.time[end] === Infinity) return fail('there is no walkable route from the washing machine to the drying spot');

  const route = traceRoute(grid, spread, end, realDoors);
  const path = route.path.slice().reverse(); // from the washing machine to the drying spot
  const washer = washers[spread.source[end]];

  // Which bedrooms and living rooms does the route enter?
  const entered = [];
  let room = grid.roomOf[end];
  const cells = [];
  for (let c = end; c >= 0; c = spread.parent[c]) cells.push(c);
  cells.reverse();
  room = grid.roomOf[cells[0]];
  for (const c of cells) {
    const r = grid.roomOf[c];
    if (r >= 0 && r !== room) {
      if (PRIVATE_ROOMS.has(types[r])) entered.push(level.rooms[r].id);
      room = r;
    }
  }

  const seconds = route.meters / rules.walkSpeed + route.doorsCrossed.length * rules.doorSeconds + entered.length * rules.roomSeconds;
  let outcome, quality;
  if (seconds <= rules.goodSeconds) { outcome = 'GOOD'; quality = 1 - seconds / rules.goodSeconds; }
  else if (seconds <= rules.barelySeconds) { outcome = 'BARELY'; quality = (rules.barelySeconds - seconds) / (rules.barelySeconds - rules.goodSeconds); }
  else { outcome = 'FAIL'; quality = (3 * rules.barelySeconds - seconds) / (2 * rules.barelySeconds); }

  const r1 = (v) => Math.round(v * 10) / 10;
  return {
    ...base,
    outcome,
    points: bandPoints(rules.maxPoints, outcome, quality),
    measured: {
      seconds: r1(seconds),
      meters: r1(route.meters),
      doors: route.doorsCrossed.length,
      roomsCrossed: entered,
      from: washer.room,
      to: spot.room,
      dryingSpot: spot.type,
    },
    cues: {
      path: roundPath(path),
      meters: route.meters,
      doorsCrossed: route.doorsCrossed.map((d) => ({ id: d.id, atMeters: route.meters - d.atMeters })),
      washer: { at: washer.at, rotation: washer.rotation || 0 },
      spot: { at: spot.at, rotation: spot.rotation || 0, type: spot.type },
    },
  };
}
