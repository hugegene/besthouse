// Two criteria about cleaning, measured only in homes sent as a furnished 3D model. The plugin measured the
// model (skills/besthouse/lib/schema/cleaning.js); here the numbers are turned into points.
//
//   dust_catchers  how much open surface can dust settle on, as a percentage of the indoor floor?
//   floor_legs     how many furniture legs stand on every 10 m² of indoor floor, in the way of a cleaning robot?

import { mainLevel, polygonArea } from '../../skills/besthouse/lib/schema/geometry.js';
import { OUTDOOR_ROOM_TYPES } from '../../skills/besthouse/lib/schema/defaults.js';
import { bandPoints, notMeasured } from './scoring.js';

// `full` or less earns every point, `none` or more earns nothing.
export const DUST_RULES = { maxPoints: 100, full: 10, good: 20, barely: 35, none: 70 }; // percent
export const LEGS_RULES = { maxPoints: 100, full: 0, good: 2, barely: 5, none: 15 }; // legs per 10 m²
const FEWEST = 5; // fewer surfaces and cabinets than this: the model has no furniture to speak of

function fewer(base, rules, value, measured, cues) {
  let outcome, quality;
  if (value <= rules.good) { outcome = 'GOOD'; quality = (rules.good - value) / (rules.good - rules.full); }
  else if (value <= rules.barely) { outcome = 'BARELY'; quality = (rules.barely - value) / (rules.barely - rules.good); }
  else { outcome = 'FAIL'; quality = (rules.none - value) / (rules.none - rules.barely); }
  return { ...base, maxPoints: rules.maxPoints, outcome, points: bandPoints(rules.maxPoints, outcome, quality), measured, cues };
}
export const busiest = (items) => {
  const rooms = new Map();
  for (const i of items) rooms.set(i.room, (rooms.get(i.room) || 0) + 1);
  const [room, inRoom] = [...rooms].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] || [null, 0];
  return { room, inRoom };
};

// Where the animation happens: the room with the most of them, or else the biggest room.
export function stage(house, items) {
  const { room } = busiest(items);
  if (room) return room;
  const indoors = mainLevel(house).rooms.filter((r) => !OUTDOOR_ROOM_TYPES.has(r.type));
  return indoors.reduce((best, r) => (polygonArea(r.outline) > polygonArea(best.outline) ? r : best), indoors[0]).id;
}
const inRoom = (items, room, most) => items.filter((i) => i.room === room).slice(0, most);

// What was counted, or null: a floor plan, or a model without furniture to speak of.
export function counted({ cleaning, cabinets }) {
  const n = cleaning ? cleaning.surfaces.length : 0;
  return n && n + (cabinets ? cabinets.length : 0) >= FEWEST ? cleaning : null;
}
const UNKNOWN = 'not measured, because only a furnished 3D model shows this';

const r1 = (v) => Math.round(v * 10) / 10;
const indoorFloor = (house) => mainLevel(house).rooms.filter((r) => !OUTDOOR_ROOM_TYPES.has(r.type)).reduce((sum, r) => sum + Math.abs(polygonArea(r.outline)), 0);

export function scoreDustCatchers(house) {
  const base = { id: 'dust_catchers', title: 'Dust catchers' }, c = counted(house);
  if (!c) return notMeasured(base, DUST_RULES.maxPoints, UNKNOWN);
  if (c.dust === undefined) return notMeasured(base, DUST_RULES.maxPoints, 'not measured, because this home was sent when surfaces were still counted one by one');
  const floor = indoorFloor(house), percent = r1((100 * c.dust) / floor); // judged as it is shown
  const room = stage(house, c.surfaces);
  return fewer(base, DUST_RULES, percent, { percent, squareMeters: r1(c.dust), floorSquareMeters: r1(floor), room }, { room, surfaces: inRoom(c.surfaces, room, 24) });
}

export function scoreFloorLegs(house) {
  const base = { id: 'floor_legs', title: 'Legs on the floor' }, c = counted(house);
  if (!c) return notMeasured(base, LEGS_RULES.maxPoints, UNKNOWN);
  const room = stage(house, c.legs), floor = indoorFloor(house);
  const perTen = r1((10 * c.legs.length) / floor); // judged as it is shown
  return fewer(base, LEGS_RULES, perTen, { count: c.legs.length, perTen, floorSquareMeters: r1(floor), ...busiest(c.legs) }, { room, legs: inRoom(c.legs, room, 80) });
}
