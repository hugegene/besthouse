// Tests for the cabinet criterion: checking a list of cabinets against known shapes, and turning
// their number into points.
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

test('what is not in the model, open, too small, outdoors or listed twice is left out', () => {
  const shelf = [3, 0.05, 0, 4, 0.45, 1.8];
  const open = [box(3, 0.05, 0, 3.02, 0.45, 1.8), box(3.98, 0.05, 0, 4, 0.45, 1.8), box(3, 0.05, 0, 4, 0.07, 1.8), ...[0.4, 0.9, 1.4, 1.78].map((z) => box(3, 0.05, z, 4, 0.45, z + 0.02))].flat();
  const list = [cabinet(...base), cabinet(...base), cabinet(2, 2, 0, 2.6, 2.6, 0.9), cabinet(...shelf), cabinet(1, 0.05, 0, 1.1, 0.15, 0.1), cabinet(6, 1, 0, 6.6, 1.6, 0.9, 'yard'), { ...cabinet(...base), room: 'yard' }, {}, null];
  const { kept, dropped } = check([box(...base), open, box(6, 1, 0, 6.6, 1.6, 0.9)], list);
  assert.equal(kept.length, 1);
  assert.deepEqual(dropped.map((d) => d.why.split(' ')[0]), ['already', 'nothing', 'nothing', 'too', 'yards', 'its', 'needs', 'needs']);
});

test('without a list nothing is said about cabinets', () => {
  assert.equal('cabinets' in measureCleaning(Float64Array.from(shell), house()), false);
});

const one = cabinet(...base);
const cleaning = { source: '3d-model', surfaces: Array.from({ length: 6 }, () => ({ room: 'kitchen', at: [1, 1], height: 0.7, area: 0.5 })), legs: [] };
const having = (n) => ({ ...house(), cleaning, cabinets: Array.from({ length: n }, () => one) });

test('more cabinets score higher, and what was not counted is assumed', () => {
  const points = [0, 2, 5, 8, 12, 18, 24].map((n) => scoreCabinets(having(n)).points);
  assert.deepEqual(points, points.slice().sort((a, b) => a - b));
  assert.equal(new Set(points).size, points.length);
  assert.deepEqual([points[0], points.at(-1), scoreCabinets(having(150)).points], [0, 100, 100]);
  assert.deepEqual([4, 5, 11, 12].map((n) => scoreCabinets(having(n)).outcome), ['FAIL', 'BARELY', 'BARELY', 'GOOD']);
  for (const home of [house(), { ...house(), cabinets: [one] }, { ...house(), cleaning }]) assert.deepEqual([scoreCabinets(home).outcome, scoreCabinets(home).points], ['ASSUMED', 40]);
});

test('the website keeps cabinets only from a furnished 3D model, in rooms of the home', () => {
  const sent = { schema: 'besthouse/1', units: 'meters', north: 0, storey: 1, entrance: 'front', ...having(3) };
  const { house: kept, problems } = cleanHouse(sent);
  assert.deepEqual(problems, []);
  assert.equal(kept.cabinets.length, 3);
  assert.notEqual(layoutHash(kept), layoutHash({ ...kept, cabinets: undefined }));
  assert.equal(cleanHouse({ ...sent, cleaning: undefined }).house.cabinets, undefined);
  assert.match(cleanHouse({ ...sent, cabinets: [{ ...one, room: 'garage' }] }).problems[0], /not a room/);
  assert.match(cleanHouse({ ...sent, ...having(151) }).problems[0], /at most 150/);
});
