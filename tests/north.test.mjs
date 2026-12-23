// Tests for the north direction assumed when a plan does not show one.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assumeNorth, withNorth } from '../skills/besthouse/lib/schema/north.js';
import { bearingOf, levelWalls } from '../skills/besthouse/lib/schema/geometry.js';
import { scoreSun } from '../simulation/engine/sun.js';

const N = [2, 4], S = [2, 0], E = [5, 2], W = [0, 2]; // the middle of each side of a 5 x 4 m room
const home = (windows, extra = []) => ({
  schema: 'besthouse/1', units: 'meters', name: 'Test home', storey: 3, entrance: 'front',
  levels: [{ id: 'main', rooms: [{ id: 'living', type: 'living', outline: [[0, 0], [5, 0], [5, 4], [0, 4]] }, ...extra],
    doors: [{ id: 'front', between: ['living', 'outside'], at: [4.2, 0], width: 1.2 }],
    windows: windows.map(([at, width]) => ({ room: 'living', at, width })), fixtures: [] }],
});

test('the side with the most window faces north, whichever side of the plan it is', () => {
  for (const [at, north] of [[N, 0], [E, 270], [S, 180], [W, 90]]) {
    const house = home([[N, 1], [S, 1], [E, 1], [W, 1]].map(([p, w]) => [p, p === at ? 1.8 : w]));
    assert.equal(assumeNorth(house).north, north);
    const window = levelWalls(house.levels[0]).windows.find((w) => w.at[0] === at[0] && w.at[1] === at[1]);
    assert.equal(bearingOf(withNorth(house), window.outward), 0);
  }
});

test('west is a quarter turn to the left of the assumed north, and the sun scenario uses it', () => {
  const sun = scoreSun(withNorth(home([[N, 2], [W, 1.5]])));
  assert.deepEqual(sun.measured.windows.map((w) => w.faces), ['west']);
  assert.equal(sun.measured.squareMeters, 2.7); // 1.5 m x 1.2 m of glass, times 1.5 for the west
});

test('the open edge of a yard counts as an opening; the front door does not', () => {
  const yard = { id: 'yard', type: 'yard', outline: [[5, 0], [7, 0], [7, 4], [5, 4]] };
  assert.deepEqual(assumeNorth(home([[N, 1]], [yard])), { north: 270, meters: 4 });
  assert.deepEqual(assumeNorth(home([[N, 0.8]])), { north: 0, meters: 0.8 }); // the door is 1.2 m wide
  assert.deepEqual(assumeNorth(home([])), { north: 0, meters: 0 });
});

test('a north that is given is never changed, and a broken layout is left to the checker', () => {
  const given = { ...home([[N, 2]]), north: 123 };
  assert.equal(withNorth(given), given);
  assert.deepEqual(withNorth({ levels: [] }), { levels: [] });
  assert.equal(withNorth(null), null);
});

test('the scripts assume north, say so, and accept the house', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const house = JSON.parse(readFileSync(path.join(root, 'skills/besthouse/examples/flat-good.json'), 'utf8'));
  delete house.north;
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'besthouse-north-')), 'flat.json');
  writeFileSync(file, JSON.stringify(house));
  const run = spawnSync(process.execPath, [path.join(root, 'skills/besthouse/scripts/check.mjs'), file], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stdout);
  assert.match(run.stderr, /taken to face north/);
});
