// Tests for the hand-wash trip: seconds from the basin to the nearest drying rack.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreHandWash } from '../simulation/engine/handWash.js';
import { scoreDustCatchers, scoreFloorLegs } from '../simulation/engine/cleaning.js';
import { scoreCabinets } from '../simulation/engine/storage.js';
import { describeScenario } from '../simulation/describe.js';

// A bathroom beside a long room, with one door between them.
const at = (type, room, x, y) => ({ type, room, at: [x, y], rotation: 0 });
const basin = at('sink', 'bath', 1, 2.7), near = at('drying_rack', 'living', 3.6, 2.5), far = at('drying_rack', 'living', 20, 2.5);
const home = (fixtures, furnished = true) => ({
  schema: 'besthouse/1', units: 'meters', name: 'x', north: 0, storey: 1, entrance: 'front',
  levels: [{ id: 'main', ceilingHeight: 2.6, rooms: [
    { id: 'bath', type: 'bathroom', outline: [[0, 0], [2, 0], [2, 3], [0, 3]] },
    { id: 'living', type: 'living', outline: [[2, 0], [24, 0], [24, 3], [2, 3]] },
  ], doors: [
    { id: 'front', at: [12, 0], width: 0.9, between: ['living', 'outside'] },
    { id: 'bath_door', at: [2, 1], width: 0.8, between: ['bath', 'living'] },
  ], windows: [], fixtures }],
  ...(furnished ? { cleaning: { source: '3d-model', dust: 3, surfaces: Array.from({ length: 6 }, () => ({ room: 'living', at: [5, 1], height: 0.7, area: 0.5 })), legs: [] } } : {}),
});
const score = (...fixtures) => scoreHandWash(home(fixtures));

test('the time is walking plus 3 seconds for the door, to the nearest rack', () => {
  const s = score(basin, near, far), m = s.measured;
  assert.equal(m.doors, 1);
  assert.ok(Math.abs(m.seconds - (m.meters + 3)) < 0.11);
  assert.equal(s.outcome, 'GOOD');
  assert.equal(m.seconds, score(basin, near).measured.seconds);
  const long = score(basin, far);
  assert.ok(long.measured.seconds > 20);
  assert.equal(long.outcome, 'FAIL');
  assert.ok(long.points < s.points);
  assert.match(describeScenario(s), /hand-washed socks from the basin in "bath" to the nearest drying rack in "living"/);
});

test('a second basin never makes it slower, and a bathroom basin comes before a kitchen sink', () => {
  assert.ok(score(basin, at('sink', 'living', 18, 2.7), far).measured.seconds < score(basin, far).measured.seconds);
  assert.equal(score(basin, at('kitchen_sink', 'living', 18, 2.7), far).measured.washedAt, 'sink');
  assert.equal(score(at('kitchen_sink', 'living', 18, 2.7), far).measured.washedAt, 'kitchen_sink');
});

test('a rack right behind the door is filled from the doorway, and the door still counts', () => {
  const s = score(basin, { ...at('drying_rack', 'living', 2.5, 1.5), size: [0.6, 3, 1.5] });
  assert.equal(s.measured.doors, 1);
  assert.equal(s.outcome, 'GOOD');
});

test('no rack or no basin scores zero, also with a tumble dryer; a floor plan is assumed', () => {
  assert.equal(score(basin, at('dryer', 'living', 4, 2.6)).points, 0);
  assert.match(score(basin).measured.reason, /no drying rack/);
  assert.match(score(near).measured.reason, /no basin/);
  const plan = scoreHandWash(home([basin, near], false));
  assert.deepEqual([plan.outcome, plan.points], ['ASSUMED', 40]);
});

test('the four criteria of a furnished 3D model can be animated, and only then', () => {
  const four = [scoreDustCatchers, scoreFloorLegs, scoreCabinets, scoreHandWash];
  const cabinet = { room: 'living', at: [6, 0.4], size: [1, 0.5], bottom: 0, top: 0.9 };
  const furnished = { ...home([basin, near]), cabinets: [cabinet] };
  const [dust, legs, cabinets, wash] = four.map((run) => run(furnished).cues);
  assert.equal(dust.surfaces.length, 6);
  assert.deepEqual(legs, { room: 'living', legs: [] }); // no legs: the robot still drives, in the biggest room
  assert.deepEqual(cabinets, { room: 'living', cabinets: [cabinet] });
  assert.ok(wash.path.length >= 2 && wash.path[0][0] < 2 && wash.path.at(-1)[0] > 2, 'from the bathroom to the living room');
  assert.deepEqual(four.map((run) => run({ ...home([basin, near], false), cabinets: undefined }).cues), [null, null, null, null]);
});
