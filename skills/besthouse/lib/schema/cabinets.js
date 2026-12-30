// Checks the cabinets listed in house.json against the 3D model they were read from. Shapes alone
// cannot tell a cabinet from a sofa, so the list is made by whoever reads the model; this makes
// sure that each one exists, is closed, stands in its room and is listed only once.

import { mainLevel, roomAt } from './geometry.js';

export const CABINET_LIMITS = {
  minWide: 0.25, // meters, the longer side seen from above
  minDeep: 0.15, // the shorter side
  minHigh: 0.25,
  mostAir: 0.4, // more open air than this inside: not closed, so it must have a shelf
  overShelf: 0.15, // room above a shelf to put something on it; a table top has none inside its own box
  sameShare: 0.5, // two that share more than this part of the smaller one are the same cabinet
};

// m³ of a cabinet's outer box, and what two of them share
export const volume = (c) => c.size[0] * c.size[1] * Math.max(0, c.top - c.bottom);
export function overlap(a, b) {
  const along = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  const flat = [0, 1].map((k) => along(a.at[k] - a.size[k] / 2, a.at[k] + a.size[k] / 2, b.at[k] - b.size[k] / 2, b.at[k] + b.size[k] / 2));
  return flat[0] * flat[1] * along(a.bottom, a.top, b.bottom, b.top);
}

const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const isPair = (v) => Array.isArray(v) && v.length === 2 && v.every(isNumber);

// `airShare(cabinet)`: how much of its inside open air reaches, 0 to 1, or null when its place
// was not looked at. `hasShelf(cabinet)`: is there a board inside with room above it?
// Returns { kept, dropped: [{ cabinet, why }] }; open ones are kept with `open: true`.
export function checkCabinets(list, house, airShare, hasShelf = () => false) {
  const L = CABINET_LIMITS, level = mainLevel(house), kept = [], dropped = [];
  const shared = (a, b) => overlap(a, b) / Math.min(volume(a), volume(b));
  const fault = (c) => {
    if (!c || !isPair(c.at) || !isPair(c.size) || !isNumber(c.bottom) || !isNumber(c.top)) return 'needs "room", "at" [x, y], "size" [x, y], "bottom" and "top"';
    if (Math.max(...c.size) < L.minWide || Math.min(...c.size) < L.minDeep || c.top - c.bottom < L.minHigh) return 'too small to be a cabinet';
    if (roomAt(level, c.at) !== c.room) return `its middle is not in room "${c.room}"`;
    const air = airShare(c);
    if (air === null) return 'yards and balconies are left out';
    if (air > L.mostAir && !hasShelf(c)) return 'nothing to keep things in or on is there in the model';
    if (kept.some((k) => shared(k, c) > L.sameShare)) return 'already listed';
    return null;
  };
  for (const c of list) {
    const why = fault(c);
    if (why) dropped.push({ cabinet: c, why });
    else kept.push({ room: c.room, at: c.at, size: c.size, bottom: c.bottom, top: c.top, ...(airShare(c) > L.mostAir ? { open: true } : {}) });
  }
  return { kept, dropped };
}
