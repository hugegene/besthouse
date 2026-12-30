// Tests for the two cleaning criteria: counting surfaces and legs in shapes whose numbers are
// known, and turning the counts into points.
import test from 'node:test';
import assert from 'node:assert/strict';
import { measureCleaning } from '../skills/besthouse/lib/schema/cleaning.js';
import { cleanHouse } from '../skills/besthouse/lib/schema/clean.js';
import { scoreDustCatchers, scoreFloorLegs } from '../simulation/engine/cleaning.js';

// A 5 x 4 m living room and a 3 x 4 m bedroom beside it, walls 10 cm thick.
const house = () => ({
  levels: [{ rooms: [
    { id: 'living', type: 'living', outline: [[0, 0], [5, 0], [5, 4], [0, 4]] },
    { id: 'bed', type: 'bedroom', outline: [[5, 0], [8, 0], [8, 4], [5, 4]] },
  ], doors: [], windows: [], fixtures: [] }],
});
const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
function box(x0, y0, z0, x1, y1, z1) {
  const p = (x, y, z) => [x, y, z];
  return [
    quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y1, z0), p(x0, y1, z0)), quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)),
    quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1)), quad(p(x0, y1, z0), p(x1, y1, z0), p(x1, y1, z1), p(x0, y1, z1)),
    quad(p(x0, y0, z0), p(x0, y1, z0), p(x0, y1, z1), p(x0, y0, z1)), quad(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1)),
  ].flat();
}
const T = 0.05;
const shell = [
  ...box(-T, -T, -0.2, 8 + T, 4 + T, 0), // the floor slab
  ...box(-T, -T, 0, 8 + T, T, 2.6), ...box(-T, 4 - T, 0, 8 + T, 4 + T, 2.6),
  ...box(-T, T, 0, T, 4 - T, 2.6), ...box(5 - T, T, 0, 5 + T, 4 - T, 2.6), ...box(8 - T, T, 0, 8 + T, 4 - T, 2.6),
];
const table = (x, y, w = 1.4, d = 0.8) => [
  ...box(x, y, 0.71, x + w, y + d, 0.75),
  ...[[0.05, 0.05], [w - 0.1, 0.05], [0.05, d - 0.1], [w - 0.1, d - 0.1]].flatMap(([a, b]) => box(x + a, y + b, 0, x + a + 0.05, y + b + 0.05, 0.71)),
];
const measure = (...parts) => measureCleaning(Float64Array.from([shell, ...parts].flat()), house());
const heights = (m) => m.cleaning.surfaces.map((s) => s.height).sort();

test('an empty home has no surfaces and no legs', () => {
  assert.deepEqual(measure().found, { surfaces: 0, legs: 0 });
});

test('a table is one surface and four legs', () => {
  const m = measure(table(1, 1));
  assert.deepEqual(m.found, { surfaces: 1, legs: 4 });
  assert.equal(m.cleaning.surfaces[0].room, 'living');
  assert.ok(Math.abs(m.cleaning.surfaces[0].area - 1.12) < 0.08, String(m.cleaning.surfaces[0].area));
  assert.ok(Math.abs(m.cleaning.surfaces[0].at[0] - 1.7) < 0.06);
});

test('tables in two closed rooms are both counted, each in its room', () => {
  const m = measure(table(1, 1), table(6, 1));
  assert.deepEqual(m.found, { surfaces: 2, legs: 8 });
  assert.equal(m.cleaning.legs.filter((l) => l.room === 'bed').length, 4);
});

test('a solid cupboard has no legs, and only its top catches dust', () => {
  const m = measure(box(1, 0.1, 0, 2.2, 0.7, 2));
  assert.deepEqual(m.found, { surfaces: 1, legs: 0 });
  assert.deepEqual(heights(m), [2]);
});

test('the area of a table and of a thin sheet is right, and the top of a listed cabinet does not count', () => {
  assert.ok(Math.abs(measure(table(1, 1)).cleaning.dust - 1.12) < 0.08);
  const cupboard = box(1, 0.1, 0, 2.2, 0.7, 0.86), worktop = box(1, 0.1, 0.86, 2.2, 0.72, 0.9);
  const withList = (list, lift = 0) => measureCleaning(Float64Array.from([shell, cupboard, worktop, table(3, 2)].flat().map((v, i) => (i % 3 === 2 ? v + lift : v))), { ...house(), cabinets: list }).cleaning.dust;
  const listed = [{ room: 'living', at: [1.6, 0.4], size: [1.2, 0.6], bottom: 0, top: 0.86 }];
  assert.ok(Math.abs(withList([]) - withList(listed) - 0.74) < 0.1, `${withList([])} ${withList(listed)}`);
  assert.ok(Math.abs(withList(listed) - 1.12) < 0.08);
});

test('open shelves count one by one, and shelves behind closed doors do not', () => {
  const shelves = (closed) => [
    ...box(1, 0.1, 0, 1.02, 0.5, 1.8), ...box(1.98, 0.1, 0, 2, 0.5, 1.8), ...box(1, 0.1, 0, 2, 0.12, 1.8),
    ...[0.4, 0.8, 1.2].flatMap((z) => box(1.02, 0.12, z, 1.98, 0.5, z + 0.02)), ...box(1, 0.1, 1.78, 2, 0.5, 1.8),
    ...(closed ? box(1, 0.5, 0, 2, 0.52, 1.8) : []),
  ];
  assert.deepEqual(measure(shelves(false)).found, { surfaces: 4, legs: 0 });
  assert.deepEqual(measure(shelves(true)).found, { surfaces: 1, legs: 0 });
});

test('a slanted surface counts however steep, an upright one does not', () => {
  const slope = (rise) => quad([1, 1, 0.5], [2, 1, 0.5], [2, 1.6, 0.5 + rise], [1, 1.6, 0.5 + rise]);
  const lean = measure(slope(0.6)); // 45 degrees
  assert.equal(lean.found.surfaces, 1);
  assert.equal(lean.cleaning.surfaces[0].slanted, true);
  for (const rise of [0.6, 1.4]) assert.ok(Math.abs(measure(slope(rise)).cleaning.dust - 0.6) < 0.07, `${rise}: ${measure(slope(rise)).cleaning.dust}`); // 45 and 67 degrees
  assert.equal(measure(quad([1, 1, 0.5], [2, 1, 0.5], [2, 1, 1.5], [1, 1, 1.5])).cleaning.dust, 0);
});

test('rugs, wall tops and thin edges are not surfaces', () => {
  assert.deepEqual(measure(box(1, 1, 0, 3, 3, 0.02), box(2, 2, 0, 2.04, 2.9, 2)).found, { surfaces: 0, legs: 0 });
});

test('the counts are the same when the floor slab is part of the height', () => {
  const lifted = [shell, table(1, 1)].flat().map((v, i) => (i % 3 === 2 ? v + 0.2 : v));
  assert.deepEqual(measureCleaning(Float64Array.from(lifted), house()).found, { surfaces: 1, legs: 4 });
});

test('a low bed that fills most of a small room is not taken for its floor', () => {
  const m = measure(box(5.1, 0.1, 0, 7.6, 3.4, 0.28), box(5.1, 0.1, 0.28, 7.6, 3.4, 0.5));
  assert.deepEqual(m.found, { surfaces: 1, legs: 0 });
  assert.deepEqual(heights(m), [0.5]);
});

// each surface is 1 m² of the 32 m² of floor
const counted = (surfaces, legs) => ({ ...house(), cleaning: {
  source: '3d-model', dust: surfaces, surfaces: Array.from({ length: surfaces }, () => ({ room: 'living', at: [1, 1], height: 0.7, area: 1 })), legs: Array.from({ length: legs }, () => ({ room: 'living', at: [1, 1], size: 0.05 })),
} });

test('fewer surfaces and legs score higher, and what was not counted is assumed', () => {
  const both = (house) => [scoreDustCatchers(house), scoreFloorLegs(house)];
  const total = (s, l) => both(counted(s, l)).reduce((sum, x) => sum + x.points, 0);
  for (const home of [house(), counted(2, 0)]) assert.deepEqual(both(home).map((s) => [s.outcome, s.points, s.assumed]), [['ASSUMED', 40, true], ['ASSUMED', 40, true]]);
  assert.ok(total(5, 4) > total(8, 4) && total(8, 4) > total(15, 4) && total(15, 4) > total(15, 60));
  assert.deepEqual(both(counted(6, 16)).map((s) => s.outcome), ['GOOD', 'BARELY']);
  assert.equal(total(400, 400), 0);
  const big = counted(6, 16); big.levels[0].rooms[1].outline = [[5, 0], [23, 0], [23, 4], [5, 4]];
  assert.deepEqual([scoreFloorLegs(counted(6, 16)).measured.perTen, scoreFloorLegs(big).measured.perTen, scoreFloorLegs(big).outcome], [5, 1.7, 'GOOD'], 'the same legs in a bigger home');
  const old = counted(6, 4); delete old.cleaning.dust;
  assert.equal(scoreDustCatchers(old).outcome, 'ASSUMED', 'counted in the old way');
});

test('counts sent to the website must name rooms of the home and stay within limits', () => {
  const sent = { schema: 'besthouse/1', units: 'meters', north: 0, storey: 1, entrance: 'front', ...house(), ...counted(6, 4) };
  const { house: kept, problems } = cleanHouse(sent);
  assert.deepEqual(problems, []);
  assert.deepEqual([kept.cleaning.surfaces.length, kept.cleaning.legs.length], [6, 4]);
  assert.equal(kept.cleaning.dust, 6);
  sent.cleaning.legs[0].room = 'garage';
  assert.match(cleanHouse(sent).problems[0], /not a room/);
  assert.match(cleanHouse({ ...sent, ...counted(401, 0) }).problems[0], /at most 400/);
});
