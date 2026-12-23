// Scenario 6, "east / west sun": how much window glass lets the low morning and afternoon
// sun straight into the rooms where people sit and sleep?
//
// Only windows of living rooms, dining rooms, bedrooms and studies count, and only those
// that open onto the open air and are not shaded. A window facing due east or due west
// counts in full; the further it turns toward north or south the less it counts, down to
// nothing at 45 degrees. West counts 1.5 times, because the afternoon sun is hotter.

import { CLEAN_ROOM_TYPES } from '../../skills/besthouse/lib/schema/defaults.js';
import { levelWalls, bearingOf, planDirection, distPointSegment, mainLevel } from '../../skills/besthouse/lib/schema/geometry.js';
import { bandPoints } from './scoring.js';

export const SUN_RULES = {
  maxPoints: 100,
  westFactor: 1.5,
  goodArea: 1, // at most this many weighted square meters of glass: GOOD
  barelyArea: 4, // at most this many: BARELY; more is FAIL
};

// 1 when facing due east or west, fading to 0 at 45 degrees off.
function exposure(bearing) {
  const offEast = Math.abs(((bearing - 90 + 540) % 360) - 180);
  const offWest = Math.abs(((bearing - 270 + 540) % 360) - 180);
  const off = Math.min(offEast, offWest);
  const side = offEast < offWest ? 'east' : 'west';
  return { side, factor: off >= 45 ? 0 : Math.cos((off * 2 * Math.PI) / 180) };
}

export function scoreSun(house) {
  const rules = SUN_RULES;
  const level = mainLevel(house);
  const info = levelWalls(level);
  const base = { id: 'sun', title: 'East / west sun', maxPoints: rules.maxPoints };
  if (typeof house.north !== 'number') {
    return { ...base, outcome: 'FAIL', points: 0, measured: { squareMeters: null, reason: 'the house has no "north" direction' }, cues: null };
  }
  const typeOf = new Map(level.rooms.map((r) => [r.id, r.type]));
  const r2 = (v) => Math.round(v * 100) / 100;

  const list = [];
  for (const w of info.windows) {
    if (!CLEAN_ROOM_TYPES.has(typeOf.get(w.room)) || w.onto !== null) continue;
    const bearing = bearingOf(house, w.outward);
    const { side, factor } = exposure(bearing);
    const glass = w.width * Math.max(0, w.head - w.sill);
    const counted = w.shaded ? 0 : glass * factor * (side === 'west' ? rules.westFactor : 1);
    list.push({ room: w.room, at: w.at, outward: w.outward, width: w.width, bearing: Math.round(bearing), side, glass: r2(glass), shaded: w.shaded, counted: r2(counted) });
  }
  const area = list.reduce((sum, w) => sum + w.counted, 0);

  let outcome, quality;
  if (area <= rules.goodArea) { outcome = 'GOOD'; quality = 1 - area / rules.goodArea; }
  else if (area <= rules.barelyArea) { outcome = 'BARELY'; quality = (rules.barelyArea - area) / (rules.barelyArea - rules.goodArea); }
  else { outcome = 'FAIL'; quality = (2 * rules.barelyArea - area) / rules.barelyArea; }

  // The window shown in the video: the one that lets in the most sun, or, in a house with
  // no such window, the biggest window of a living room or bedroom.
  let shown = null;
  for (const w of list) if (!shown || w.counted > shown.counted || (w.counted === shown.counted && w.glass > shown.glass)) shown = w;
  // Someone to suffer: the bed or sofa of that room nearest to the window.
  let seat = null;
  if (shown) {
    for (const f of level.fixtures || []) {
      if (f.room !== shown.room || !['sofa', 'bed', 'desk'].includes(f.type)) continue;
      const d = Math.hypot(f.at[0] - shown.at[0], f.at[1] - shown.at[1]);
      if (!seat || d < seat.d) seat = { type: f.type, at: f.at, rotation: f.rotation || 0, d };
    }
  }
  // The direction on the plan the sun comes from: the side the shown window faces, or west.
  const side = shown && shown.counted > 0 ? shown.side : 'west';

  return {
    ...base,
    outcome,
    points: bandPoints(rules.maxPoints, outcome, quality),
    measured: {
      squareMeters: Math.round(area * 10) / 10,
      windows: list.filter((w) => w.counted > 0).map((w) => ({ room: w.room, faces: w.side, bearing: w.bearing, glass: w.glass, counted: w.counted })),
      worstRoom: shown && shown.counted > 0 ? shown.room : null,
    },
    cues: {
      window: shown ? { room: shown.room, at: shown.at, outward: shown.outward, width: shown.width, counted: shown.counted } : null,
      seat: seat ? { type: seat.type, at: seat.at, rotation: seat.rotation } : null,
      side,
      sunFrom: planDirection(house, side === 'east' ? 90 : 270).map(r2), // unit vector on the plan pointing toward the sun
    },
  };
}
