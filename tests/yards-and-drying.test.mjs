// Tests for the half-height walls of yards and balconies, and for the "sunny laundry" scenario.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkHouse } from '../skills/besthouse/lib/schema/check.js';
import { cleanHouse } from '../skills/besthouse/lib/schema/clean.js';
import { levelWalls, wallSpans } from '../skills/besthouse/lib/schema/geometry.js';
import { scoreDryingSun } from '../simulation/engine/dryingSun.js';
import { layoutHash } from '../web/clean.mjs';

const load = (name) => JSON.parse(readFileSync(new URL(`../skills/besthouse/examples/${name}.json`, import.meta.url), 'utf8'));

// A living room with a yard along its right side, and one drying rack. The top of the plan is north.
const home = ({ rack, windows = [], north = 0, yard = {} }) => ({
  schema: 'besthouse/1', units: 'meters', name: 'Test home', north, storey: 5, entrance: 'front',
  levels: [{
    id: 'main', ceilingHeight: 2.6,
    rooms: [
      { id: 'living', type: 'living', outline: [[0, 0], [6, 0], [6, 6], [0, 6]] },
      { id: 'yard', type: 'yard', outline: [[6, 0], [8, 0], [8, 6], [6, 6]], ...yard },
    ],
    doors: [
      { id: 'front', between: ['living', 'outside'], at: [3, 0], width: 1 },
      { id: 'yard_door', between: ['living', 'yard'], at: [6, 5], width: 0.9 },
    ],
    windows,
    fixtures: [{ type: 'drying_rack', rotation: 90, ...rack }],
  }],
});
const dry = (options) => {
  const house = home(options);
  assert.deepEqual(checkHouse(house).errors, []);
  return scoreDryingSun(house);
};

test('a window drawn on the outer wall of a yard is ignored, with a warning', () => {
  const house = home({ rack: { room: 'yard', at: [7, 3] }, windows: [{ room: 'yard', at: [8, 3], width: 1.5 }, { room: 'living', at: [0, 3], width: 2 }] });
  const info = levelWalls(house.levels[0]);
  assert.deepEqual(info.windows.map((w) => w.room), ['living']);
  assert.equal(info.ignoredWindows.length, 1);
  assert.ok(wallSpans(house.levels[0], info).flat().some((s) => s.low));
  assert.ok(checkHouse(house).warnings.some((w) => /half height and has no windows/.test(w)));
});

test('a window from a room onto the yard is a real window', () => {
  const house = home({ rack: { room: 'yard', at: [7, 3] }, windows: [{ room: 'living', at: [6, 2], width: 1.5 }] });
  assert.equal(levelWalls(house.levels[0]).windows.length, 1);
});

test('a 3D model may show a yard with full walls and windows', () => {
  const house = home({ rack: { room: 'yard', at: [7, 3] }, windows: [{ room: 'yard', at: [8, 3], width: 1.5 }], yard: { walls: 'full' } });
  assert.deepEqual(checkHouse(house).errors, []);
  const info = levelWalls(house.levels[0]);
  assert.equal(info.windows.length, 1);
  assert.ok(wallSpans(house.levels[0], info).flat().every((s) => !s.low));
  // it survives being sent to the website, and is not the same home as the one with low walls
  const { house: sent, problems } = cleanHouse(house);
  assert.deepEqual(problems, []);
  assert.equal(sent.levels[0].rooms[1].walls, 'full');
  const low = structuredClone(sent);
  delete low.levels[0].rooms[1].walls;
  assert.notEqual(layoutHash(sent), layoutHash(low));
  // but only a yard or balcony can say so
  house.levels[0].rooms[0].walls = 'full';
  assert.ok(checkHouse(house).errors.some((e) => /"walls"/.test(e)));
});

test('a home with and without a railing on the air-conditioner ledge are different homes', () => {
  const { house } = cleanHouse(load('flat-barely'));
  const other = structuredClone(house);
  other.levels[0].fixtures.find((f) => f.type === 'aircon_outdoor_unit').railing = false;
  assert.notEqual(layoutHash(house), layoutHash(other));
});

test('sunny laundry: beside the low wall is GOOD, deep in a room is FAIL', () => {
  const yard = dry({ rack: { room: 'yard', at: [7.5, 3] } });
  assert.equal(yard.outcome, 'GOOD');
  assert.equal(yard.measured.nextTo, 'opening');
  const deep = dry({ rack: { room: 'living', at: [3, 3] }, windows: [{ room: 'living', at: [0, 3], width: 3, sill: 0, head: 2.5 }] });
  assert.equal(deep.outcome, 'FAIL');
  assert.equal(deep.measured.nextTo, null);
  assert.ok(deep.measured.hours > 0, 'some low sun does reach it, but it is not next to the window');
});

test('sunny laundry: a window counts, a shaded one lets no direct sun in', () => {
  const at = (shaded) => dry({ rack: { room: 'living', at: [0.6, 3] }, windows: [{ room: 'living', at: [0, 3], width: 2, shaded }] });
  assert.ok(at(false).measured.hours > 2);
  assert.ok(at(true).measured.hours < 0.2, 'only a little low sun through the glass door of the yard');
  assert.equal(at(true).outcome, 'FAIL');
});

test('sunny laundry: the wall of the home itself takes away half of the day', () => {
  // rods outside the right side of the home, which faces east, with a full wall behind them
  const rods = dry({ rack: { room: 'outside', at: [8.3, 3] }, yard: { walls: 'full' } });
  assert.ok(Math.abs(rods.measured.hours - 6) < 0.3, `${rods.measured.hours} hours`);
  assert.ok(rods.cues.sunFrom[0] > 0.9, 'the sun shines from the east');
  const turned = dry({ rack: { room: 'outside', at: [8.3, 3] }, yard: { walls: 'full' }, north: 180 });
  assert.ok(Math.abs(turned.measured.hours - 6) < 0.3, 'the other way round it has the afternoon sun instead');
});

test('sunny laundry: no drying rack scores zero with a reason', () => {
  const house = home({ rack: { room: 'yard', at: [7, 3] } });
  house.levels[0].fixtures = [];
  const s = scoreDryingSun(house);
  assert.equal(s.points, 0);
  assert.match(s.measured.reason, /no drying rack/);
});
