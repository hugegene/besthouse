// One criterion about washing by hand, measured only in homes sent as a furnished 3D model: how
// long does it take to carry hand-washed undergarments and socks from the basin to the nearest
// drying rack?
//
// Seconds = walking time at 1 m/s, plus 3 s for every door, opened with wet hands. The things may
// be washed at any basin, so the quickest pair of basin and rack counts: a second bathroom never
// makes a home worse. A tumble dryer does not count, because hand-wash things hang to dry.

import { levelWalls, mainLevel, pointInFixture, roomBeside } from '../../skills/besthouse/lib/schema/geometry.js';
import { buildWalkGrid, cellsAround, cellsNear, roundPath, spreadFrom, traceRoute } from '../../skills/besthouse/lib/schema/walk.js';
import { bandPoints, notMeasured } from './scoring.js';
import { counted } from './cleaning.js';

export const HAND_WASH_RULES = {
  maxPoints: 100,
  walkSpeed: 1, // meters per second
  doorSeconds: 3,
  goodSeconds: 10,
  barelySeconds: 20,
  reach: 0.45,
  reachOut: 0.8, // leaning over a low wall to rods outside
};

// Where things are washed by hand: at a bathroom basin, or else at the next best place.
const BASINS = [['sink'], ['bathtub', 'shower'], ['kitchen_sink']];

export function scoreHandWash(house) {
  const base = { id: 'hand_wash', title: 'Hand-wash trip' }, R = HAND_WASH_RULES;
  if (!counted(house)) return notMeasured(base, R.maxPoints, 'not measured, because it is only measured in a furnished 3D model');
  const fail = (reason) => ({ ...base, maxPoints: R.maxPoints, outcome: 'FAIL', points: 0, measured: { seconds: null, reason }, cues: null });

  const level = mainLevel(house), walls = levelWalls(level), fixtures = level.fixtures || [];
  const basins = BASINS.map((types) => fixtures.filter((f) => types.includes(f.type))).find((found) => found.length) || [];
  const racks = fixtures.filter((f) => f.type === 'drying_rack');
  if (basins.length === 0) return fail('the house has no basin to wash socks in');
  if (racks.length === 0) return fail('the house has no drying rack for hand-washed socks');

  const grid = buildWalkGrid(level, walls), doors = walls.doors.filter((d) => d.kind === 'door');
  const seeds = [], groups = [];
  basins.forEach((basin, i) => {
    for (const cell of cellsAround(grid, level, basin, R.reach)) { seeds.push(cell); groups.push(i); }
  });
  if (seeds.length === 0) return fail('there is no room to stand at the basin');
  const spread = spreadFrom(grid, seeds, { speed: R.walkSpeed, doors, doorSeconds: R.doorSeconds, groups });

  let end = -1, rack = null, doorway = null; // where to stand, which rack, and the doorway stood in, if any
  const consider = (cells, r, door = null) => {
    for (const cell of cells) if (end < 0 || spread.time[cell] < spread.time[end]) { end = cell; rack = r; doorway = door; }
  };
  for (const r of racks) {
    const outside = r.room === 'outside'; // filled by leaning over the wall beside it
    consider(cellsAround(grid, level, outside ? { ...r, room: roomBeside(level, r) } : r, outside ? R.reachOut : R.reach), r);
  }
  if (end < 0 || spread.time[end] === Infinity) {
    // a rack that fills a small yard, right behind its door, is filled from the doorway
    for (const r of racks) for (const d of walls.doors) {
      if (d.between.includes(r.room)) consider(cellsNear(grid, d.at, d.width / 2).filter((c) => pointInFixture(grid.cellPoint(c), r, R.reach)), r, d);
    }
  }
  if (end < 0 || spread.time[end] === Infinity) return fail('there is no walkable route from the basin to a drying rack');

  const route = traceRoute(grid, spread, end, doors), basin = basins[spread.source[end]];
  const opened = new Set(route.doorsCrossed.map((d) => d.id));
  if (doorway && doorway.kind === 'door') opened.add(doorway.id); // opened, though not walked through
  const seconds = route.meters / R.walkSpeed + opened.size * R.doorSeconds;
  let outcome, quality;
  if (seconds <= R.goodSeconds) { outcome = 'GOOD'; quality = 1 - seconds / R.goodSeconds; }
  else if (seconds <= R.barelySeconds) { outcome = 'BARELY'; quality = (R.barelySeconds - seconds) / (R.barelySeconds - R.goodSeconds); }
  else { outcome = 'FAIL'; quality = (3 * R.barelySeconds - seconds) / (2 * R.barelySeconds); }
  const r1 = (v) => Math.round(v * 10) / 10;
  return {
    ...base, maxPoints: R.maxPoints, outcome, points: bandPoints(R.maxPoints, outcome, quality),
    cues: { path: roundPath(route.path.slice().reverse()), basin: { at: basin.at }, spot: { at: rack.at } }, // from the basin to the rack
    measured: { seconds: r1(seconds), meters: r1(route.meters), doors: opened.size, washedAt: basin.type, from: basin.room, to: rack.room },
  };
}
