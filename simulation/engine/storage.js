// One criterion about storage, measured only in homes sent as a furnished 3D model: how many
// cabinets are there? The plugin lists them and checks each one against the shapes of the model
// (skills/besthouse/lib/schema/cabinets.js); here the count is turned into points.

import { bandPoints, notMeasured } from './scoring.js';
import { counted, busiest, stage } from './cleaning.js';

export const CABINET_RULES = { maxPoints: 100, good: 12, barely: 5, full: 24 }; // `full` cabinets or more earn every point

export function scoreCabinets(house) {
  const base = { id: 'cabinets', title: 'Cabinets' }, R = CABINET_RULES;
  if (!counted(house)) return notMeasured(base, R.maxPoints, 'not measured, because only a furnished 3D model shows this');
  // an empty list means "looked, and found none"; no list means nobody looked
  if (!house.cabinets) return notMeasured(base, R.maxPoints, 'not measured, because the cabinets were not counted when this home was sent');
  const count = house.cabinets.length;
  let outcome, quality;
  if (count >= R.good) { outcome = 'GOOD'; quality = (count - R.good) / (R.full - R.good); }
  else if (count >= R.barely) { outcome = 'BARELY'; quality = (count - R.barely) / (R.good - R.barely); }
  else { outcome = 'FAIL'; quality = count / R.barely; }
  const room = stage(house, house.cabinets);
  return { ...base, maxPoints: R.maxPoints, outcome, points: bandPoints(R.maxPoints, outcome, quality), measured: { count, ...busiest(house.cabinets) }, cues: { room, cabinets: house.cabinets.filter((c) => c.room === room).slice(0, 30) } };
}
