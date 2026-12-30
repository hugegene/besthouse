// One criterion about storage, measured only in homes sent as a furnished 3D model: what share of
// the home's volume is cabinets and shelves, closed or open? The plugin lists them and checks each
// one against the shapes of the model (skills/besthouse/lib/schema/cabinets.js); here their
// volume is turned into points.
//
//   percent = 100 x (volume of the cabinets' outer boxes) / (floor of the indoor rooms x ceiling height)

import { mainLevel, polygonArea } from '../../skills/besthouse/lib/schema/geometry.js';
import { OUTDOOR_ROOM_TYPES } from '../../skills/besthouse/lib/schema/defaults.js';
import { volume, overlap } from '../../skills/besthouse/lib/schema/cabinets.js';
import { bandPoints, notMeasured } from './scoring.js';
import { counted, stage } from './cleaning.js';

export const CABINET_RULES = { maxPoints: 100, good: 6, barely: 4, full: 8 }; // percent; `full` or more earns every point

const r1 = (v) => Math.round(v * 10) / 10;

export function scoreCabinets(house) {
  const base = { id: 'cabinets', title: 'Cabinets' }, R = CABINET_RULES;
  if (!counted(house)) return notMeasured(base, R.maxPoints, 'not measured, because only a furnished 3D model shows this');
  // an empty list means "looked, and found none"; no list means nobody looked
  if (!house.cabinets) return notMeasured(base, R.maxPoints, 'not measured, because the cabinets were not counted when this home was sent');
  const level = mainLevel(house), ceiling = level.ceilingHeight ?? 2.6;
  const indoors = level.rooms.filter((r) => !OUTDOOR_ROOM_TYPES.has(r.type)), ids = new Set(indoors.map((r) => r.id));
  const home = indoors.reduce((sum, r) => sum + Math.abs(polygonArea(r.outline)), 0) * ceiling;
  const list = house.cabinets.filter((c) => ids.has(c.room)).map((c) => ({ ...c, bottom: Math.max(0, c.bottom), top: Math.min(ceiling, c.top) }));
  // what two of them share counts once
  let filled = 0;
  list.forEach((c, i) => { filled += Math.max(0, volume(c) - list.slice(0, i).reduce((sum, other) => sum + overlap(c, other), 0)); });
  // judged as it is shown, so that "6 %" is never BARELY
  const percent = Math.min(100, r1((100 * filled) / home));
  let outcome, quality;
  if (percent >= R.good) { outcome = 'GOOD'; quality = (percent - R.good) / (R.full - R.good); }
  else if (percent >= R.barely) { outcome = 'BARELY'; quality = (percent - R.barely) / (R.good - R.barely); }
  else { outcome = 'FAIL'; quality = percent / R.barely; }
  return {
    ...base, maxPoints: R.maxPoints, outcome, points: bandPoints(R.maxPoints, outcome, quality),
    measured: { percent, cubicMeters: r1(filled), homeCubicMeters: Math.round(home), count: list.length, open: list.filter((c) => c.open).length },
    cues: { room: stage(house, []), cabinets: list.sort((a, b) => volume(b) - volume(a)).slice(0, 60) },
  };
}
