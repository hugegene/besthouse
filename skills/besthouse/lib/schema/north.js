// Where north is when the plan does not say. The side of the home with the most openings to
// the open air is taken to face north; west is then a quarter turn to the left of it.
//
//            north (assumed): the side with the most window
//        +====[window]====[window]====+
//   west |                            | east
//        +-----------[door]-----------+
//
// An opening is a window onto the open air, or the open outer edge of a yard or balcony.
// The front door does not count. The sides are compared by the total width of their openings.

import { levelWalls, levelBounds, wallSpans, roomAt, mainLevel } from './geometry.js';

// The openings of a home onto the open air: [{ outward: [x, y], width }].
function openings(level) {
  const info = levelWalls(level);
  const list = info.windows.filter((w) => w.onto === null).map((w) => ({ outward: w.outward, width: w.width }));
  wallSpans(level, info).forEach((spans, i) => {
    const { a, b } = info.walls[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    const dir = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    for (const span of spans) {
      if (!span.low) continue;
      const m = (span.from + span.to) / 2, p = [a[0] + dir[0] * m, a[1] + dir[1] * m];
      for (const out of [[-dir[1], dir[0]], [dir[1], -dir[0]]]) {
        const inside = roomAt(level, [p[0] - out[0] * 0.1, p[1] - out[1] * 0.1]);
        if (inside !== null && roomAt(level, [p[0] + out[0] * 0.1, p[1] + out[1] * 0.1]) === null) list.push({ outward: out, width: span.to - span.from });
      }
    }
  });
  return list;
}

/**
 * The assumed `north` value of a home (the compass bearing of the plan's "up" direction) and
 * the width of the openings on the side chosen: { north, meters }. Openings whose directions
 * are within 5 degrees of each other belong to the same side. Equal sides: the one whose
 * outer wall is longest along the plan, then the one nearest to "up", so that the answer
 * never changes from one run to the next. No openings at all: up is north.
 */
export function assumeNorth(house) {
  const level = mainLevel(house);
  const b = levelBounds(level), spanX = b.maxX - b.minX, spanY = b.maxY - b.minY;
  const sides = [];
  for (const o of openings(level)) {
    const angle = ((Math.atan2(o.outward[0], o.outward[1]) * 180) / Math.PI + 360) % 360; // clockwise from "up"
    const same = sides.find((s) => Math.abs(((s.angle - angle + 540) % 360) - 180) < 5);
    if (same) same.meters += o.width;
    else sides.push({ angle, meters: o.width, long: Math.abs(o.outward[1]) * spanX + Math.abs(o.outward[0]) * spanY });
  }
  if (!sides.length) return { north: 0, meters: 0 };
  const fromUp = (s) => Math.min(s.angle, 360 - s.angle);
  const differ = (p, q) => Math.abs(p - q) > 0.01;
  sides.sort((p, q) => (differ(p.meters, q.meters) ? q.meters - p.meters : differ(p.long, q.long) ? q.long - p.long : fromUp(p) - fromUp(q) || p.angle - q.angle));
  return { north: Math.round((360 - sides[0].angle) * 10) / 10 % 360, meters: Math.round(sides[0].meters * 100) / 100 };
}

// The house as it is when it says where north is; otherwise a copy with north assumed and
// marked `northAssumed`. A layout too broken to measure is returned as it is, for the checker.
export function withNorth(house) {
  if (!house || typeof house !== 'object' || (house.north !== undefined && house.north !== null)) return house;
  try {
    return { ...house, north: assumeNorth(house).north, northAssumed: true };
  } catch {
    return house;
  }
}
