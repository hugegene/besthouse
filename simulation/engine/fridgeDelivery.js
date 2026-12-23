// Scenario 3, "refrigerator delivery": can a standard refrigerator be wheeled from the
// front door to its spot in the kitchen, and how much width is to spare at the tightest
// point of the best route?

import { STANDARD_REFRIGERATOR } from '../../skills/besthouse/lib/schema/defaults.js';
import { levelWalls, doorJambs, makeFreeRegion, roomAt, distPointSegment, mainLevel } from '../../skills/besthouse/lib/schema/geometry.js';
import { planBigObjectRoute } from './bigObject.js';
import { bandPoints } from './scoring.js';

export const FRIDGE_RULES = {
  maxPoints: 100,
  goodSpareCm: 10, // at least this much spare width: GOOD
  // 0 to goodSpareCm spare: BARELY; does not fit: FAIL
  deliveredWithin: 1.0, // meters from the refrigerator's spot that count as "delivered"
};

export function scoreFridgeDelivery(house) {
  const rules = FRIDGE_RULES;
  const level = mainLevel(house);
  const base = { id: 'fridge_delivery', title: 'Refrigerator delivery', maxPoints: rules.maxPoints };
  const spot = (level.fixtures || []).find((f) => f.type === 'refrigerator');
  const fail = (reason) => ({ ...base, outcome: 'FAIL', points: 0, measured: { spareCm: null, reason }, cues: null });
  if (!spot) return fail('the house has no refrigerator spot');

  const wallsInfo = levelWalls(level);
  const region = makeFreeRegion(level, wallsInfo, house.entrance);
  const obstacles = [...wallsInfo.walls, ...doorJambs(wallsInfo)]; // walls, plus their thickness at each doorway
  if (!region.porch) return fail('the house has no entrance door');

  const half = [STANDARD_REFRIGERATOR.width / 2, STANDARD_REFRIGERATOR.depth / 2];
  const start = [
    region.porch.at[0] + region.porch.outward[0] * 1.3,
    region.porch.at[1] + region.porch.outward[1] * 1.3,
  ];
  const plan = planBigObjectRoute({
    walls: obstacles,
    region,
    start,
    half,
    goalHint: spot.at,
    goalRadius: rules.deliveredWithin,
    isGoal: (x, y) => Math.hypot(x - spot.at[0], y - spot.at[1]) <= rules.deliveredWithin && roomAt(level, [x, y]) === spot.room,
  });
  if (!plan) return fail('there is no route at all from the entrance to the refrigerator spot');

  const spareCm = Math.round(plan.margin * 2 * 1000) / 10;
  let outcome, quality;
  if (spareCm >= rules.goodSpareCm) { outcome = 'GOOD'; quality = (spareCm - rules.goodSpareCm) / 20; }
  else if (spareCm >= 0) { outcome = 'BARELY'; quality = spareCm / rules.goodSpareCm; }
  else { outcome = 'FAIL'; quality = (20 + spareCm) / 20; }

  // Which doorway (if any) is the tight spot?
  const tight = { x: plan.tightAt[0], y: plan.tightAt[1] };
  let tightDoor = null;
  for (const d of wallsInfo.doors) {
    const dd = distPointSegment([tight.x, tight.y], d.a, d.b);
    if (dd < 0.75 && (!tightDoor || dd < tightDoor.dd)) tightDoor = { id: d.id, dd, width: d.width };
  }

  const r3 = (v) => Math.round(v * 1000) / 1000;
  return {
    ...base,
    outcome,
    points: bandPoints(rules.maxPoints, outcome, quality),
    measured: {
      spareCm,
      fits: spareCm >= 0,
      tightSpot: {
        at: [r3(tight.x), r3(tight.y)],
        door: tightDoor ? tightDoor.id : null,
        doorWidth: tightDoor ? tightDoor.width : null,
        room: roomAt(level, [tight.x, tight.y]),
      },
    },
    cues: {
      route: plan.route.map((s) => [r3(s.x), r3(s.y), r3(s.theta)]),
      tightIndex: plan.tightIndex,
      jamIndex: plan.jamIndex,
      tightDoor: tightDoor ? tightDoor.id : null,
      spot: { at: spot.at, rotation: spot.rotation || 0 },
      size: STANDARD_REFRIGERATOR,
    },
  };
}
