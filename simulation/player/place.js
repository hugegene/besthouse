// Finds floor where a cartoon person can stand (or fall over) without poking through a
// wall or a piece of furniture.

import { NON_BLOCKING_FIXTURES } from '../../skills/besthouse/lib/schema/defaults.js';
import { roomAt, distPointSegment, distPointFixture } from '../../skills/besthouse/lib/schema/geometry.js';

export function makePlacer(level, info, cabinets = []) {
  const blockers = [
    ...(level.fixtures || []).filter((f) => !NON_BLOCKING_FIXTURES.has(f.type) && f.room !== 'outside'),
    ...cabinets.filter((c) => c.bottom < 1.2).map((c) => ({ at: c.at, size: [c.size[0], c.size[1], c.top] })),
  ];

  // How far a point is from the nearest wall or furniture; -1 when it is not on a floor
  // (or not in the room asked for).
  function clearance(p, room = null) {
    const r = roomAt(level, p);
    if (!r || (room && r !== room)) return -1;
    let d = Infinity;
    for (const w of info.walls) d = Math.min(d, distPointSegment(p, w.a, w.b));
    for (const f of blockers) d = Math.min(d, distPointFixture(p, f));
    return d;
  }

  // The point nearest to `want` with at least `need` meters of clearance, keeping
  // `apart` meters away from every point in `avoid`. Falls back to `want` itself.
  function near(want, { need = 0.45, room = null, radius = 2.5, avoid = [], apart = 0.8 } = {}) {
    let best = null, bestD = Infinity;
    for (const min of [need, need * 0.8, need * 0.6]) {
      for (let dx = -radius; dx <= radius + 1e-9; dx += 0.1) {
        for (let dy = -radius; dy <= radius + 1e-9; dy += 0.1) {
          const d = Math.hypot(dx, dy);
          if (d > radius || d >= bestD) continue;
          const p = [want[0] + dx, want[1] + dy];
          if (clearance(p, room) < min) continue;
          if (avoid.some((a) => Math.hypot(a[0] - p[0], a[1] - p[1]) < apart)) continue;
          best = p;
          bestD = d;
        }
      }
      if (best) return best;
    }
    return [want[0], want[1]];
  }

  // The direction (an angle on the plan) in which a body `length` meters long can fall
  // over from p with the most room. `prefer` is the angle to choose when all else is equal.
  function fallAngle(p, length = 1.3, prefer = 0) {
    let best = prefer, bestScore = -Infinity;
    for (let k = 0; k < 16; k++) {
      const a = prefer + (k * Math.PI) / 8;
      let room = Infinity;
      for (const s of [0.4, 0.7, 1.0, 1.3]) {
        if (s > length) break;
        room = Math.min(room, clearance([p[0] + Math.cos(a) * s, p[1] + Math.sin(a) * s]));
      }
      const score = Math.min(room, 0.4) - 0.01 * Math.min(k, 16 - k);
      if (score > bestScore) { bestScore = score; best = a; }
    }
    return best;
  }

  return { clearance, near, fallAngle };
}
