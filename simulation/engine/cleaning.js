// Two criteria about cleaning, measured only in homes sent as a furnished 3D model. The plugin measured the
// model (skills/besthouse/lib/schema/cleaning.js); here the counts are turned into points.
//
//   dust_catchers  how many exposed flat or slanted surfaces are there, apart from the floor?
//   floor_legs     how many furniture legs stand on the floor, in the way of a cleaning robot?

import { bandPoints, notMeasured } from './scoring.js';

export const DUST_RULES = { maxPoints: 100, good: 25, barely: 60 };
export const LEGS_RULES = { maxPoints: 100, good: 16, barely: 40 };
const FEWEST = 5; // fewer surfaces than this: the model has no furniture to speak of

function fewer(base, rules, count, measured) {
  let outcome, quality;
  if (count <= rules.good) { outcome = 'GOOD'; quality = 1 - count / rules.good; }
  else if (count <= rules.barely) { outcome = 'BARELY'; quality = (rules.barely - count) / (rules.barely - rules.good); }
  else { outcome = 'FAIL'; quality = (3 * rules.barely - count) / (2 * rules.barely); }
  return { ...base, maxPoints: rules.maxPoints, outcome, points: bandPoints(rules.maxPoints, outcome, quality), measured: { count, ...measured }, cues: null };
}
export const busiest = (items) => {
  const rooms = new Map();
  for (const i of items) rooms.set(i.room, (rooms.get(i.room) || 0) + 1);
  const [room, inRoom] = [...rooms].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] || [null, 0];
  return { room, inRoom };
};

// What was counted, or null: a floor plan, or a model without furniture to speak of.
export const counted = (house) => (house.cleaning && house.cleaning.surfaces.length >= FEWEST ? house.cleaning : null);
const UNKNOWN = 'not measured, because only a furnished 3D model shows this';

export function scoreDustCatchers(house) {
  const base = { id: 'dust_catchers', title: 'Dust catchers' }, c = counted(house);
  if (!c) return notMeasured(base, DUST_RULES.maxPoints, UNKNOWN);
  const area = Math.round(c.surfaces.reduce((sum, s) => sum + s.area, 0) * 10) / 10;
  return fewer(base, DUST_RULES, c.surfaces.length, { squareMeters: area, ...busiest(c.surfaces) });
}

export function scoreFloorLegs(house) {
  const base = { id: 'floor_legs', title: 'Legs on the floor' }, c = counted(house);
  return c ? fewer(base, LEGS_RULES, c.legs.length, busiest(c.legs)) : notMeasured(base, LEGS_RULES.maxPoints, UNKNOWN);
}
