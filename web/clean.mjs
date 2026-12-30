// What the website works out about a layout it was sent: a few facts for the leaderboard,
// and a fingerprint to spot the same layout twice.

import { createHash } from 'node:crypto';
import { polygonArea } from '../skills/besthouse/lib/schema/geometry.js';
import { OUTDOOR_ROOM_TYPES } from '../skills/besthouse/lib/schema/defaults.js';

export { cleanHouse, SUBMIT_LIMITS } from '../skills/besthouse/lib/schema/clean.js';

// Numbers about a home that the leaderboard shows and filters by.
export function houseFacts(house) {
  const rooms = house.levels[0].rooms;
  const indoor = rooms.filter((r) => !OUTDOOR_ROOM_TYPES.has(r.type));
  return {
    bedrooms: rooms.filter((r) => r.type === 'bedroom').length,
    area: Math.round(indoor.reduce((sum, r) => sum + Math.abs(polygonArea(r.outline)), 0) * 10) / 10,
  };
}

// The same layout always gives the same fingerprint, whatever it is called, wherever its
// corner sits on the plan and in whatever order its parts are listed.
export function layoutHash(house) {
  const level = house.levels[0];
  let minX = Infinity, minY = Infinity;
  for (const r of level.rooms) for (const p of r.outline) { minX = Math.min(minX, p[0]); minY = Math.min(minY, p[1]); }
  const c = (v) => Math.round(v * 100); // centimeters
  const pt = (p) => `${c(p[0] - minX)},${c(p[1] - minY)}`;
  const outline = (points) => {
    let pts = points.map((p) => [c(p[0] - minX), c(p[1] - minY)]);
    let twice = 0;
    for (let i = 0; i < pts.length; i++) { const q = pts[(i + 1) % pts.length]; twice += pts[i][0] * q[1] - q[0] * pts[i][1]; }
    if (twice < 0) pts = pts.reverse(); // always counter-clockwise
    let first = 0;
    for (let i = 1; i < pts.length; i++) if (pts[i][0] < pts[first][0] || (pts[i][0] === pts[first][0] && pts[i][1] < pts[first][1])) first = i;
    return [...pts.slice(first), ...pts.slice(0, first)].map((p) => p.join(',')).join(';');
  };
  const front = level.doors.find((d) => d.id === house.entrance);
  const parts = [
    `north:${c((((house.north % 360) + 360) % 360) / 100)}`,
    `storey:${house.storey}`,
    `front:${front ? pt(front.at) : ''}`,
    ...level.rooms.map((r) => `room:${r.type}:${outline(r.outline)}${r.walls ? `:${r.walls}` : ''}`).sort(),
    ...level.doors.map((d) => `door:${d.kind || 'door'}:${pt(d.at)}:${c(d.width)}`).sort(),
    ...level.windows.map((w) => `window:${pt(w.at)}:${c(w.width)}:${c(w.sill ?? 0.9)}:${c(w.head ?? 2.1)}:${w.shaded ? 1 : 0}`).sort(),
    ...level.fixtures.map((f) => `fixture:${f.type}:${pt(f.at)}:${(((Math.round(f.rotation || 0)) % 360) + 360) % 360}:${(f.size || []).map(c).join('x')}:${f.mount || ''}${f.railing ? ':railing' : ''}${f.ledge ? `:${outline(f.ledge)}` : ''}`).sort(),
    // only when it was counted, so that homes sent before keep their fingerprint
    ...(house.cleaning ? [`cleaning:${house.cleaning.surfaces.length}:${house.cleaning.legs.length}${house.cleaning.dust === undefined ? '' : `:${house.cleaning.dust}`}`] : []),
    ...(house.cabinets ? [`cabinets:${house.cabinets.map((b) => `${b.room}x${b.size.map(c).join('x')}x${c(b.top - b.bottom)}`).sort().join(';')}`] : []),
  ];
  return createHash('sha256').update(parts.join('\n')).digest('hex');
}
