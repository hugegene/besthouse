// Tests for the cabinet criterion: checking a list of cabinets against known shapes, and turning
// their volume into points.
import test from 'node:test';
import assert from 'node:assert/strict';
import { measureCleaning } from '../skills/besthouse/lib/schema/cleaning.js';
import { cleanHouse } from '../skills/besthouse/lib/schema/clean.js';
import { scoreCabinets } from '../simulation/engine/storage.js';
import { layoutHash } from '../web/clean.mjs';

const house = () => ({
  levels: [{ rooms: [
    { id: 'kitchen', type: 'kitchen', outline: [[0, 0], [5, 0], [5, 4], [0, 4]] },
    { id: 'yard', type: 'yard', outline: [[5, 0], [8, 0], [8, 4], [5, 4]] },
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
const shell = [box(-0.05, -0.05, -0.2, 8.05, 4.05, 0), box(-0.05, -0.05, 0, 5.05, 0.05, 2.6)].flat();
const cabinet = (x0, y0, z0, x1, y1, z1, room = 'kitchen') => ({ room, at: [(x0 + x1) / 2, (y0 + y1) / 2], size: [x1 - x0, y1 - y0], bottom: z0, top: z1 });
const check = (parts, cabinets, lift = 0) => measureCleaning(
  Float64Array.from([shell, ...parts].flat().map((v, i) => (i % 3 === 2 ? v + lift : v))),
  { ...house(), cabinets: cabinets.map((c) => c && ({ ...c, bottom: c.bottom + lift, top: c.top + lift })) },
).cabinets;

const base = [1, 0.05, 0, 1.6, 0.65, 0.9], next = [1.6, 0.05, 0, 2.2, 0.65, 0.9], wall = [1, 0.05, 1.4, 1.6, 0.4, 2.1];

test('cabinets on the floor, side by side and on the wall are confirmed, also above a raised floor', () => {
  for (const lift of [0, 0.2]) {
    const { kept, dropped } = check([base, next, wall].map((b) => box(...b)), [base, next, wall].map((b) => cabinet(...b)), lift);
    assert.deepEqual(dropped, []);
    assert.equal(kept.length, 3);
  }
});

test('open shelves count; what is not in the model, a table, too small, outdoors or listed twice is left out', () => {
  const shelf = [3, 0.05, 0, 4, 0.45, 1.8];
  const open = [box(3, 0.05, 0, 3.02, 0.45, 1.8), box(3.98, 0.05, 0, 4, 0.45, 1.8), box(3, 0.05, 0, 4, 0.07, 1.8), ...[0.4, 0.9, 1.4, 1.78].map((z) => box(3, 0.05, z, 4, 0.45, z + 0.02))].flat();
  const table = [box(3, 2, 0.72, 4.2, 2.8, 0.75), ...[[3, 2], [4.15, 2], [3, 2.75], [4.15, 2.75]].map(([x, y]) => box(x, y, 0, x + 0.05, y + 0.05, 0.72))].flat();
  const list = [cabinet(...base), cabinet(...base), cabinet(2, 2, 0, 2.6, 2.6, 0.9), cabinet(...shelf), cabinet(3, 2, 0, 4.2, 2.8, 0.75), cabinet(3, 3.5, 1.4, 4, 3.8, 1.72), cabinet(1, 0.05, 0, 1.1, 0.15, 0.1), cabinet(6, 1, 0, 6.6, 1.6, 0.9, 'yard'), { ...cabinet(...base), room: 'yard' }, {}, null];
  const { kept, dropped } = check([box(...base), open, table, box(3, 3.5, 1.4, 4, 3.8, 1.42), box(6, 1, 0, 6.6, 1.6, 0.9)], list);
  assert.deepEqual(kept.map((c) => !!c.open), [false, true, true]); // the cabinet, the shelves and a single wall board
  assert.deepEqual(dropped.map((d) => d.why.split(' ')[0]), ['already', 'nothing', 'nothing', 'too', 'yards', 'its', 'needs', 'needs']);
});

test('without a list nothing is said about cabinets', () => {
  assert.equal('cabinets' in measureCleaning(Float64Array.from(shell), house()), false);
});

const one = cabinet(...base);
const cleaning = { source: '3d-model', surfaces: Array.from({ length: 6 }, () => ({ room: 'kitchen', at: [1, 1], height: 0.7, area: 0.5 })), legs: [] };
const having = (n) => ({ ...house(), cleaning, cabinets: Array.from({ length: n }, () => one) });
// cabinets of 0.5 m³ that do not touch, in a kitchen of 5 x 4 x 2.5 = 50 m³: 1 % each
const filled = (n, more = {}) => {
  const home = { ...house(), cleaning, cabinets: Array.from({ length: n }, (_, i) => cabinet((i % 5) * 0.9, Math.floor(i / 5) * 1.2, 0, (i % 5) * 0.9 + 0.5, Math.floor(i / 5) * 1.2 + 1, 1)).map((c) => ({ ...c, ...more })) };
  home.levels[0].ceilingHeight = 2.5;
  return home;
};

test('the share of the home that is storage gives the points, and what was not listed is assumed', () => {
  const runs = [0, 2, 3, 4, 5, 6, 8].map((n) => scoreCabinets(filled(n)));
  assert.deepEqual(runs.map((r) => r.measured.percent), [0, 2, 3, 4, 5, 6, 8]);
  assert.deepEqual(runs.map((r) => r.outcome), ['FAIL', 'FAIL', 'FAIL', 'BARELY', 'BARELY', 'GOOD', 'GOOD']);
  const points = runs.map((r) => r.points);
  assert.deepEqual(points, [...new Set(points)].sort((a, b) => a - b));
  assert.deepEqual([points[0], points.at(-1), scoreCabinets(filled(15)).points], [0, 100, 100]);
  assert.equal(scoreCabinets(filled(5, { open: true })).points, points[4], 'open shelves count like closed cabinets');
  assert.equal(scoreCabinets(filled(3, { room: 'yard' })).measured.percent, 0, 'not in a yard');
  const small = filled(1), twice = filled(1); twice.cabinets.push({ ...twice.cabinets[0] });
  assert.equal(scoreCabinets(twice).measured.percent, scoreCabinets(small).measured.percent, 'the same space counts once');
  for (const home of [house(), { ...house(), cabinets: [one] }, { ...house(), cleaning }]) assert.deepEqual([scoreCabinets(home).outcome, scoreCabinets(home).points], ['ASSUMED', 40]);
});

test('the website keeps cabinets only from a furnished 3D model, in rooms of the home', () => {
  const sent = { schema: 'besthouse/1', units: 'meters', north: 0, storey: 1, entrance: 'front', ...having(3) };
  const { house: kept, problems } = cleanHouse(sent);
  assert.deepEqual(problems, []);
  assert.equal(kept.cabinets.length, 3);
  assert.equal(cleanHouse({ ...sent, cabinets: [{ ...one, open: true }] }).house.cabinets[0].open, true);
  assert.notEqual(layoutHash(kept), layoutHash({ ...kept, cabinets: kept.cabinets.map((c) => ({ ...c, top: 2 })) }), 'another size is another home');
  assert.notEqual(layoutHash(kept), layoutHash({ ...kept, cabinets: undefined }));
  assert.equal(cleanHouse({ ...sent, cleaning: undefined }).house.cabinets, undefined);
  assert.match(cleanHouse({ ...sent, cabinets: [{ ...one, room: 'garage' }] }).problems[0], /not a room/);
  assert.match(cleanHouse({ ...sent, ...having(151) }).problems[0], /at most 150/);
});
