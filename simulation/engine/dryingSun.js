// Scenario 10, "sunny laundry": does the washing hang in direct sunlight, next to a window
// or an opening?
//
// The number is the hours of direct sun a day that fall on the washing, averaged over the
// year. Every home is tested under the same standard sun: the sun of the equator, which
// rises due east, passes overhead and sets due west, a little to the north in the middle of
// the year and a little to the south at the turn of the year. For every half hour of a day in
// each month, straight lines are drawn from the washing toward the sun. A line gets through:
//   - over the low wall of a yard or balcony, under the ceiling
//   - through the glass of a window that is not shaded
//   - through an opening, or the (glass) door of a yard or balcony
// Everything else stops it. The building is taken to go on above the home, so sun never
// comes through a ceiling. Buildings nearby are not known and are ignored.
//
// Washing further than `nextTo` from every window and opening is a FAIL, whatever the sun
// does. With several racks, the sunniest one counts.

import { OUTDOOR_ROOM_TYPES, DEFAULTS } from '../../skills/besthouse/lib/schema/defaults.js';
import { levelWalls, wallSpans, planDirection, closestOnSegment, distPointFixture, fixtureAxes, fixtureSize, mainLevel } from '../../skills/besthouse/lib/schema/geometry.js';
import { bandPoints } from './scoring.js';

export const DRYING_RULES = {
  maxPoints: 100,
  nextTo: 1, // meters from the rack to the nearest window or opening, at most
  goodHours: 3, // at least this much direct sun a day: GOOD
  barelyHours: 1, // at least this much: BARELY; less is FAIL
  bestHours: 6, // full points from here
};

// How far north of the equator the sun stands in the middle of each month, in degrees.
const MONTHS = [-21.3, -13.3, -2.8, 9.4, 18.8, 23.3, 21.5, 13.8, 2.2, -9.6, -19.1, -23.3];
const STEP_HOURS = 0.5;

// The standard sun's positions: compass bearing in degrees and the slope of its light
// (meters up per meter along the ground).
function sunPositions() {
  const out = [];
  for (const month of MONTHS) {
    const d = (month * Math.PI) / 180;
    for (let hour = -6 + STEP_HOURS / 2; hour < 6; hour += STEP_HOURS) {
      const h = (hour * Math.PI) / 12; // before noon the sun is in the east
      const east = -Math.cos(d) * Math.sin(h), north = Math.sin(d), up = Math.cos(d) * Math.cos(h);
      const flat = Math.hypot(east, north);
      out.push({ bearing: (Math.atan2(east, north) * 180) / Math.PI, slope: up / flat, flat });
    }
  }
  return out;
}

// Where the line from p in direction u crosses the stretch a-b, in meters along the line; null when it misses.
function crossing(p, u, a, b) {
  const ex = b[0] - a[0], ey = b[1] - a[1];
  const det = u[0] * ey - u[1] * ex;
  if (Math.abs(det) < 1e-9) return null;
  const qx = a[0] - p[0], qy = a[1] - p[1];
  const along = (qx * ey - qy * ex) / det, k = (qx * u[1] - qy * u[0]) / det;
  return along > 1e-6 && k >= -1e-9 && k <= 1 + 1e-9 ? along : null;
}

export function scoreDryingSun(house) {
  const rules = DRYING_RULES;
  const level = mainLevel(house);
  const info = levelWalls(level);
  const base = { id: 'drying_sun', title: 'Sunny laundry', maxPoints: rules.maxPoints };
  const fail = (reason) => ({ ...base, outcome: 'FAIL', points: 0, measured: { hours: null, reason }, cues: null });
  const racks = (level.fixtures || []).filter((f) => f.type === 'drying_rack');
  if (racks.length === 0) return fail('the house has no drying rack to hang washing on');
  if (typeof house.north !== 'number') return fail('the house has no "north" direction');

  const typeOf = new Map(level.rooms.map((r) => [r.id, r.type]));
  const openAir = (id) => OUTDOOR_ROOM_TYPES.has(typeOf.get(id));
  const ceiling = level.ceilingHeight ?? DEFAULTS.ceilingHeight;

  // Everything a line toward the sun can meet, with the heights between which it gets through.
  const spans = wallSpans(level, info);
  const barriers = [];
  info.walls.forEach((w, k) => {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1, u = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len];
    for (const s of spans[k]) {
      const a = [w.a[0] + u[0] * s.from, w.a[1] + u[1] * s.from], b = [w.a[0] + u[0] * s.to, w.a[1] + u[1] * s.to];
      barriers.push({ a, b, gaps: s.low ? [{ lo: DEFAULTS.parapetHeight, hi: ceiling }] : [], wall: !s.low, low: s.low });
    }
  });
  for (const d of info.doors) {
    const through = d.kind === 'opening' || (!d.between.includes('outside') && d.between.some(openAir));
    barriers.push({ a: d.a, b: d.b, gaps: through ? [{ lo: 0, hi: d.height }] : [] });
  }
  const panes = info.windows.filter((w) => !w.shaded);

  // The windows and openings that washing in a room can hang next to.
  const exits = [
    ...info.windows.filter((w) => w.onto === null || openAir(w.onto)).map((w) => ({ kind: 'window', a: w.a, b: w.b, rooms: [w.room, w.onto] })),
    ...info.doors.filter((d) => !d.between.includes('outside') && d.between.some(openAir)).map((d) => ({ kind: 'opening', a: d.a, b: d.b, rooms: d.between })),
    ...barriers.filter((s) => s.low).map((s) => ({ kind: 'opening', a: s.a, b: s.b, rooms: null })),
  ];
  const sky = sunPositions().map((s) => ({ ...s, dir: planDirection(house, s.bearing) }));

  const readings = racks.map((rack) => {
    const outside = rack.room === 'outside';
    let exit = null;
    for (const e of exits) {
      if (!outside && !(e.rooms ? e.rooms.includes(rack.room) : openAir(rack.room))) continue;
      const at = closestOnSegment(rack.at, e.a, e.b), d = distPointFixture(at, rack);
      if (!exit || d < exit.d) exit = { d, at, kind: e.kind };
    }
    const [w, , h] = fixtureSize(rack), { across } = fixtureAxes(rack);
    const points = [];
    for (const k of [-0.4, -0.2, 0, 0.2, 0.4]) for (const down of [0.3, 0.7]) points.push([rack.at[0] + across[0] * w * k, rack.at[1] + across[1] * w * k, Math.max(0.2, h - down)]);
    let lit = 0;
    const from = [0, 0]; // where the light comes from, all of it added up
    for (const s of sky) {
      let share = 0;
      for (const p of points) {
        const clear = barriers.every((b) => {
          const along = crossing(p, s.dir, b.a, b.b);
          if (along === null) return true;
          const high = p[2] + along * s.slope;
          if (high >= ceiling) return false; // the storey above is in the way
          if (b.gaps.some((g) => high >= g.lo && high <= g.hi)) return true;
          if (!b.wall) return false;
          const at = [p[0] + s.dir[0] * along, p[1] + s.dir[1] * along];
          return panes.some((v) => high >= v.sill && high <= v.head && Math.abs((at[0] - v.at[0]) * v.normal[0] + (at[1] - v.at[1]) * v.normal[1]) < 0.16
            && Math.abs((at[0] - v.at[0]) * v.dir[0] + (at[1] - v.at[1]) * v.dir[1]) <= v.width / 2);
        });
        if (clear) share += 1 / points.length;
      }
      lit += share;
      from[0] += s.dir[0] * s.flat * share;
      from[1] += s.dir[1] * s.flat * share;
    }
    const hours = (lit * STEP_HOURS) / MONTHS.length;
    return { rack, exit, hours, from, next: outside || (exit !== null && exit.d <= rules.nextTo) };
  });
  readings.sort((a, b) => Number(b.next) - Number(a.next) || b.hours - a.hours);
  const { rack, exit, hours, from, next } = readings[0];

  let outcome, quality;
  if (next && hours >= rules.goodHours) { outcome = 'GOOD'; quality = (hours - rules.goodHours) / (rules.bestHours - rules.goodHours); }
  else if (next && hours >= rules.barelyHours) { outcome = 'BARELY'; quality = (hours - rules.barelyHours) / (rules.goodHours - rules.barelyHours); }
  else { outcome = 'FAIL'; quality = (next ? 1 : 0.5) * Math.min(1, hours / rules.barelyHours); }

  // For the video: the side the sun shines from. Light that comes evenly from all sides
  // leaves no clear side, so then it is the side of the nearest opening.
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const unit = (v) => { const l = Math.hypot(v[0], v[1]); return l > 1e-6 ? [r3(v[0] / l), r3(v[1] / l)] : null; };
  const sunFrom = (lit(hours) && unit(from)) || (exit && unit([exit.at[0] - rack.at[0], exit.at[1] - rack.at[1]])) || planDirection(house, 90).map(r3);
  return {
    ...base,
    outcome,
    points: bandPoints(rules.maxPoints, outcome, quality),
    measured: {
      hours: Math.round(hours * 10) / 10,
      room: rack.room,
      nextTo: next ? (rack.room === 'outside' ? 'open air' : exit.kind) : null,
      metersToOpening: rack.room === 'outside' ? 0 : exit ? Math.round(exit.d * 100) / 100 : null,
    },
    cues: {
      rack: { at: rack.at, rotation: rack.rotation || 0, room: rack.room },
      opening: exit && rack.room !== 'outside' ? { at: exit.at.map(r3), kind: exit.kind } : null,
      sunFrom,
    },
  };
}

const lit = (hours) => hours > 0.05;
