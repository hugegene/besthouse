// Scenario 4, "mattress delivery": can a king mattress be carried from the front door into
// every bedroom?
//
// The mattress is carried standing on its long edge, so from above it is a 2.0 m by 0.3 m
// rectangle. The same route planner as for the refrigerator looks for the way in with the
// most room to spare. A mattress is soft, so it can be squashed and bent a little.
//   GOOD    it fits as it is
//   BARELY  it fits only when squashed and bent, by up to 10 cm
//   FAIL    it does not fit even then
// The worst bedroom counts.

import { STANDARD_MATTRESS } from '../../skills/besthouse/lib/schema/defaults.js';
import { levelWalls, doorJambs, makeFreeRegion, roomAt, distPointSegment, pointInPolygon, mainLevel } from '../../skills/besthouse/lib/schema/geometry.js';
import { planBigObjectRoute } from './bigObject.js';
import { bandPoints } from './scoring.js';

export const MATTRESS_RULES = {
  maxPoints: 100,
  squeezeCm: 10, // how much too big the mattress may be and still be forced through
  angles: 24, // rotation steps of 7.5 degrees
  deliveredWithin: 1.3, // meters from the bed (or the middle of the room) that count as "delivered"
};

function centroid(outline) {
  let x = 0, y = 0;
  for (const p of outline) { x += p[0] / outline.length; y += p[1] / outline.length; }
  return [x, y];
}

export function scoreMattressDelivery(house) {
  const rules = MATTRESS_RULES;
  const level = mainLevel(house);
  const base = { id: 'mattress_delivery', title: 'Mattress delivery', maxPoints: rules.maxPoints };
  const fail = (reason) => ({ ...base, outcome: 'FAIL', points: 0, measured: { fits: null, reason }, cues: null });
  const bedrooms = level.rooms.filter((r) => r.type === 'bedroom');
  if (bedrooms.length === 0) return fail('the house has no bedroom');

  const wallsInfo = levelWalls(level);
  const region = makeFreeRegion(level, wallsInfo, house.entrance);
  const obstacles = [...wallsInfo.walls, ...doorJambs(wallsInfo)]; // walls, plus their thickness at each doorway
  if (!region.porch) return fail('the house has no entrance door');
  const start = [region.porch.at[0] + region.porch.outward[0] * 1.3, region.porch.at[1] + region.porch.outward[1] * 1.3];
  const half = [STANDARD_MATTRESS.length / 2, STANDARD_MATTRESS.thickness / 2];

  const rank = { FAIL: 0, BARELY: 1, GOOD: 2 };
  let worst = null;
  const all = [];
  for (const room of bedrooms) {
    const bed = (level.fixtures || []).find((f) => f.type === 'bed' && f.room === room.id);
    const target = bed ? bed.at : centroid(room.outline);
    const run = planBigObjectRoute({
      walls: obstacles,
      region,
      start,
      half,
      angles: rules.angles,
      goalHint: target,
      goalRadius: rules.deliveredWithin,
      isGoal: (x, y) => Math.hypot(x - target[0], y - target[1]) <= rules.deliveredWithin && pointInPolygon([x, y], room.outline),
    });
    if (!run) return fail(`there is no route at all from the entrance to bedroom "${room.id}"`);
    const spareCm = Math.round(run.margin * 2 * 1000) / 10;
    let outcome, quality;
    if (spareCm >= 0) { outcome = 'GOOD'; quality = spareCm / 20; }
    else if (spareCm >= -rules.squeezeCm) { outcome = 'BARELY'; quality = (rules.squeezeCm + spareCm) / rules.squeezeCm; }
    else { outcome = 'FAIL'; quality = (3 * rules.squeezeCm + spareCm) / (2 * rules.squeezeCm); }
    const entry = { room, bed, target, run, outcome, quality, spareCm };
    all.push(entry);
    if (!worst || spareCm < worst.spareCm) worst = entry;
  }

  // Which doorway (if any) is the tight spot?
  const tight = worst.run.tightAt;
  let tightDoor = null;
  for (const d of wallsInfo.doors) {
    const dd = distPointSegment(tight, d.a, d.b);
    if (dd < 1.1 && (!tightDoor || dd < tightDoor.dd)) tightDoor = { id: d.id, dd, width: d.width };
  }
  const r3 = (v) => Math.round(v * 1000) / 1000;
  return {
    ...base,
    outcome: worst.outcome,
    points: bandPoints(rules.maxPoints, worst.outcome, worst.quality),
    measured: {
      spareCm: worst.spareCm, // negative: the mattress is this much too big at the tightest point
      fits: worst.outcome === 'GOOD' ? 'as it is' : worst.outcome === 'BARELY' ? 'only squashed and bent' : 'not at all',
      bedroom: worst.room.id,
      tightSpot: { at: tight.map(r3), door: tightDoor ? tightDoor.id : null, room: roomAt(level, tight) },
      allBedrooms: all.map((e) => ({ room: e.room.id, outcome: e.outcome, spareCm: e.spareCm })),
    },
    cues: {
      route: worst.run.route.map((s) => [r3(s.x), r3(s.y), r3(s.theta)]),
      tightIndex: worst.run.tightIndex,
      jamIndex: worst.run.jamIndex,
      tightDoor: tightDoor ? tightDoor.id : null,
      bedroom: worst.room.id,
      bed: worst.bed ? { at: worst.bed.at, rotation: worst.bed.rotation || 0 } : null,
      target: worst.target,
      size: { length: STANDARD_MATTRESS.length, height: STANDARD_MATTRESS.width, thickness: STANDARD_MATTRESS.thickness },
    },
  };
}
