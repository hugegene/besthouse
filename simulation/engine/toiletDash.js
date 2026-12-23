// Scenario 1, "toilet dash": how many seconds does it take to run from the farthest
// bed, sofa or desk to the nearest toilet?
//
// The floor is drawn onto a 5 cm grid. A cell is walkable when a person (a circle of
// 0.2 m radius) fits there without touching a wall or furniture. A shortest-time
// search then spreads outward from every toilet, so each cell knows its quickest
// route to a toilet. Each door on the way costs extra seconds.

import { SEAT_FIXTURES } from '../../skills/besthouse/lib/schema/defaults.js';
import { levelWalls, mainLevel } from '../../skills/besthouse/lib/schema/geometry.js';
import { buildWalkGrid, cellsAround, spreadFrom, traceRoute, roundPath } from '../../skills/besthouse/lib/schema/walk.js';
import { bandPoints } from './scoring.js';

export const TOILET_DASH_RULES = {
  maxPoints: 100,
  runSpeed: 2.5, // meters per second
  doorSeconds: 1.5, // extra seconds per door on the route
  goodSeconds: 6, // at most this many seconds: GOOD
  barelySeconds: 10, // at most this many seconds: BARELY; more is FAIL
  gridStep: 0.05,
  personRadius: 0.2,
  furnitureGap: 0.08,
  reachSeat: 0.45, // a person starts within this distance of the bed, sofa or desk
  reachToilet: 0.4, // and has arrived when this close to the toilet
};

export function scoreToiletDash(house) {
  const rules = TOILET_DASH_RULES;
  const level = mainLevel(house);
  const wallsInfo = levelWalls(level);
  const fixtures = level.fixtures || [];
  const toilets = fixtures.filter((f) => f.type === 'toilet');
  const seats = fixtures.filter((f) => SEAT_FIXTURES.has(f.type));
  const base = { id: 'toilet_dash', title: 'Toilet dash', maxPoints: rules.maxPoints };

  if (toilets.length === 0 || seats.length === 0) {
    return {
      ...base, outcome: 'FAIL', points: 0,
      measured: { seconds: null, reason: toilets.length === 0 ? 'the house has no toilet' : 'the house has no bed, sofa or desk' },
      cues: null,
    };
  }

  const grid = buildWalkGrid(level, wallsInfo, rules);
  const realDoors = wallsInfo.doors.filter((d) => d.kind === 'door');

  // Shortest-time search outward from every toilet.
  const seeds = [], groups = [];
  toilets.forEach((t, ti) => {
    for (const cell of cellsAround(grid, level, t, rules.reachToilet)) { seeds.push(cell); groups.push(ti); }
  });
  const spread = spreadFrom(grid, seeds, { speed: rules.runSpeed, doors: realDoors, doorSeconds: rules.doorSeconds, groups });
  const { time, source } = spread;

  // Measure every seat; the worst one is the house's result.
  const runs = [];
  for (const seat of seats) {
    // The person gets up on whichever side of the bed, sofa or desk is quickest.
    let start = -1;
    for (const cell of cellsAround(grid, level, seat, rules.reachSeat)) {
      if (start < 0 || time[cell] < time[start]) start = cell;
    }
    if (start < 0 || time[start] === Infinity) {
      runs.push({ seat, seconds: Infinity });
      continue;
    }
    const { path, meters, doorsCrossed } = traceRoute(grid, spread, start, realDoors);
    const seconds = meters / rules.runSpeed + doorsCrossed.length * rules.doorSeconds;
    runs.push({ seat, seconds, meters, doorsCrossed, path, toilet: toilets[source[start]] });
  }
  runs.sort((a, b) => b.seconds - a.seconds);
  const worst = runs[0];

  if (worst.seconds === Infinity) {
    return {
      ...base, outcome: 'FAIL', points: 0,
      measured: { seconds: null, reason: `no walkable route from the ${worst.seat.type} in "${worst.seat.room}" to a toilet` },
      cues: null,
    };
  }

  const s = worst.seconds;
  let outcome, quality;
  if (s <= rules.goodSeconds) { outcome = 'GOOD'; quality = 1 - s / rules.goodSeconds; }
  else if (s <= rules.barelySeconds) { outcome = 'BARELY'; quality = (rules.barelySeconds - s) / (rules.barelySeconds - rules.goodSeconds); }
  else { outcome = 'FAIL'; quality = (2 * rules.barelySeconds - s) / rules.barelySeconds; }

  // How far along the route the runner is when the time allowed runs out (used by the FAIL animation).
  let budgetMeters = worst.meters;
  if (outcome === 'FAIL') {
    let left = rules.barelySeconds, at = 0;
    for (const d of worst.doorsCrossed) {
      const leg = (d.atMeters - at) / rules.runSpeed;
      if (leg >= left) break;
      left -= leg;
      at = d.atMeters;
      if (rules.doorSeconds >= left) { left = 0; break; }
      left -= rules.doorSeconds;
    }
    budgetMeters = Math.min(worst.meters, at + left * rules.runSpeed);
  }

  const r1 = (v) => Math.round(v * 10) / 10;
  return {
    ...base,
    outcome,
    points: bandPoints(rules.maxPoints, outcome, quality),
    measured: {
      seconds: r1(s),
      meters: r1(worst.meters),
      doors: worst.doorsCrossed.length,
      from: { type: worst.seat.type, room: worst.seat.room },
      toiletRoom: worst.toilet.room,
      allSeats: runs.map((r) => ({ type: r.seat.type, room: r.seat.room, seconds: r.seconds === Infinity ? null : r1(r.seconds) })),
    },
    cues: {
      path: roundPath(worst.path),
      meters: worst.meters,
      budgetMeters,
      doorsCrossed: worst.doorsCrossed,
      seat: { type: worst.seat.type, at: worst.seat.at, rotation: worst.seat.rotation || 0 },
      toilet: { at: worst.toilet.at, rotation: worst.toilet.rotation || 0 },
    },
  };
}
