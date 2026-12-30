// Tests for the house.json checker, the wall geometry and the two scenario calculations.
// Run with: npm test

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkHouse } from '../skills/besthouse/lib/schema/check.js';
import { levelWalls } from '../skills/besthouse/lib/schema/geometry.js';
import { polygonArea } from '../skills/besthouse/lib/schema/geometry.js';
import { scoreHouse } from '../simulation/engine/index.js';
import { rectangleMargin } from '../simulation/engine/bigObject.js';
import { mixTrack, toWav, SAMPLE_RATE } from '../simulation/sound/synth.js';
import { planSvg } from '../skills/besthouse/lib/schema/planSvg.js';
import { captionText } from '../simulation/caption.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../skills/besthouse/examples/${name}.json`, import.meta.url), 'utf8'));
const scenario = (result, id) => result.scenarios.find((s) => s.id === id);

// The whole house moved sideways: nothing about it changes, so its score must not either.
function shifted(house, dx, dy) {
  const h = structuredClone(house);
  const move = (p) => [p[0] + dx, p[1] + dy];
  for (const level of h.levels) {
    for (const r of level.rooms) r.outline = r.outline.map(move);
    for (const d of level.doors) d.at = move(d.at);
    for (const w of level.windows || []) w.at = move(w.at);
    for (const f of level.fixtures) f.at = move(f.at);
  }
  return h;
}

test('the three demo flats pass the checker', () => {
  for (const name of ['flat-good', 'flat-barely', 'flat-fail']) {
    assert.deepEqual(checkHouse(load(name)).errors, [], name);
  }
});

test('the checker rejects impossible houses with a clear message', () => {
  const broken = (change) => {
    const house = load('flat-good');
    change(house, house.levels[0]);
    return checkHouse(house).errors.join('\n');
  };
  assert.match(broken((h, l) => { l.doors.find((d) => d.id === 'bath1_door').width = 0.4; }), /bath1_door.*0\.4 m wide/);
  assert.match(broken((h, l) => { l.doors = l.doors.filter((d) => d.id !== 'bed1_door'); }), /"bed1" cannot be reached/);
  assert.match(broken((h, l) => { l.rooms.find((r) => r.id === 'kitchen').outline = [[5, 0], [10, 0], [10, 4.5], [5, 4.5]]; }), /overlap/);
  assert.match(broken((h, l) => { l.fixtures.find((f) => f.type === 'toilet').at = [1, 3]; }), /toilet.*not inside room "bath1"/);
  assert.match(broken((h) => { h.entrance = 'nowhere'; }), /"entrance" must name a door/);
  assert.match(broken((h) => { delete h.north; }), /"north" must be a number/);
  assert.match(broken((h) => { h.storey = 2.5; }), /"storey" must be a whole number/);
  assert.match(broken((h, l) => { l.windows[0].at = [3, 3]; }), /window at \[3,3\] is not on (the edge of its room|any room edge)/);
  assert.match(broken((h, l) => { l.doors.find((d) => d.id === 'bed2_door').between = ['hall', 'bed1']; }), /bed2_door.*not on the edge of room "bed1"/);
  assert.match(broken((h, l) => { l.fixtures.find((f) => f.type === 'aircon_outdoor_unit').room = 'kitchen'; }), /must be "outside", in a yard or on a balcony/);
  assert.match(broken((h, l) => { l.fixtures.find((f) => f.type === 'sofa').room = 'outside'; }), /cannot be "outside"/);
  // a wardrobe pushed across the only door of a bedroom
  assert.match(broken((h, l) => { Object.assign(l.fixtures.find((f) => f.type === 'wardrobe'), { at: [3.25, 5.05], rotation: 270 }); }), /nobody can walk into bedroom "bed1"/);
});

test('the example in the format guide is a valid house, and so is its plan drawing', () => {
  const guide = readFileSync(new URL('../skills/besthouse/references/house-format.md', import.meta.url), 'utf8');
  const house = JSON.parse(/```json\n([\s\S]*?)```/.exec(guide)[1]);
  assert.deepEqual(checkHouse(house).errors, []);
  const result = scoreHouse(house);
  for (const s of result.scenarios.slice(0, 10)) assert.ok(s.cues, `${s.id} can be animated`);
  const svg = planSvg(house);
  assert.match(svg, /^<svg /);
  for (const word of ['living', 'kitchen', 'FRONT DOOR', 'window 1.8 m', 'fridge']) assert.ok(svg.includes(word), `the plan shows "${word}"`);
});

test('a toilet right beside its door: the door is still counted, and 5 cm does not change that', () => {
  // A flat read from a plan picture by a test run of the skill. The bathroom door ends 10 cm from
  // a corner and the toilet stands beside it; the route once skipped that door.
  const read = () => JSON.parse(readFileSync(new URL('./houses/three-room-flat.json', import.meta.url), 'utf8'));
  for (const y of [3.6, 3.65, 3.7, 3.75]) {
    const house = read();
    house.levels[0].doors.find((d) => d.id === 'bath_door').at = [5.4, y];
    assert.deepEqual(checkHouse(house).errors, []);
    const dash = scoreHouse(house).scenarios.find((s) => s.id === 'toilet_dash');
    assert.equal(dash.measured.doors, 3, `bathroom door at y ${y}`);
    assert.equal(dash.outcome, 'BARELY');
    for (const seat of dash.measured.allSeats || []) assert.ok(seat.seconds >= 1.5, 'every seat is at least one door away');
  }
  // the sofa pushed back across the bedroom door, as the plan picture shows it
  const house = read();
  house.levels[0].fixtures.find((f) => f.type === 'sofa').at = [3.2, 3.6];
  const { errors } = checkHouse(house);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /nobody can walk into bedroom "bed2", study "study".*sofa in "living" is 0\.\d+ m from the middle of door "bed2_door"/);
});

test('the caption names the total and every scenario', () => {
  const house = load('flat-fail');
  const result = scoreHouse(house);
  const text = captionText(house, result);
  assert.ok(text.startsWith(`My home scored ${result.total} / 1000`));
  for (const s of result.scenarios.filter((x) => !x.assumed)) assert.ok(text.includes(`${s.title}: fail, ${s.points} / ${s.maxPoints}`));
  assert.match(text, /Dust catchers: not measured, points assumed, 40 \/ 100/);
  assert.ok(!/https?:/.test(text), 'no link while there is no website');
  assert.match(captionText(house, result, 'https://example.org'), /Can your home beat it\? https:\/\/example\.org/);
});

test('the checker warns about things a scenario needs', () => {
  const house = load('flat-good');
  house.levels[0].fixtures = house.levels[0].fixtures.filter((f) => !['washing_machine', 'aircon_outdoor_unit'].includes(f.type));
  const { errors, warnings } = checkHouse(house);
  assert.deepEqual(errors, []);
  assert.match(warnings.join('\n'), /no washing machine/);
  assert.match(warnings.join('\n'), /no air-conditioner outdoor unit/);
});

test('walls: a shared wall is drawn once and a door leaves a gap of its own width', () => {
  const level = {
    rooms: [
      { id: 'a', type: 'living', outline: [[0, 0], [4, 0], [4, 3], [0, 3]] },
      { id: 'b', type: 'bedroom', outline: [[4, 0], [8, 0], [8, 3], [4, 3]] },
    ],
    doors: [{ id: 'd', between: ['a', 'b'], at: [4, 1.5], width: 0.8 }],
  };
  const { walls, doors } = levelWalls(level);
  const shared = walls.filter((w) => Math.abs(w.a[0] - 4) < 1e-9 && Math.abs(w.b[0] - 4) < 1e-9);
  assert.equal(shared.length, 2, 'the shared wall splits into the piece below the door and the piece above');
  const ys = shared.flatMap((w) => [w.a[1], w.b[1]]).sort((p, q) => p - q);
  assert.deepEqual(ys.map((v) => +v.toFixed(3)), [0, 1.1, 1.9, 3]);
  assert.deepEqual(shared.map((w) => [w.aDoor, w.bDoor]).flat().filter(Boolean), ['d', 'd']);
  assert.equal(doors[0].width, 0.8);
});

test('margin: a 0.75 m deep refrigerator centred in a 0.8 m doorway has 2.5 cm on each side', () => {
  const walls = [{ a: [-3, 0], b: [-0.4, 0] }, { a: [0.4, 0], b: [3, 0] }];
  // turned so that its 0.75 m depth spans the doorway
  assert.ok(Math.abs(rectangleMargin(walls, 0, 0, Math.PI / 2, 0.45, 0.375) - 0.025) < 1e-9);
  // turned the wrong way (0.9 m across) it is 5 cm too wide on each side
  assert.ok(Math.abs(rectangleMargin(walls, 0, 0, 0, 0.45, 0.375) + 0.05) < 1e-9);
  // well clear of the wall the margin is simply the distance to it
  assert.ok(Math.abs(rectangleMargin(walls, 0, 2, 0, 0.45, 0.375) - (2 - 0.375)) < 1e-9);
});

const IDS = ['toilet_dash', 'dirty_legs', 'fridge_delivery', 'mattress_delivery', 'daylight', 'sun', 'aircon', 'fumes', 'laundry_trek', 'drying_sun'];

test('every home is scored out of 1000, with 40 of 100 points for what a floor plan does not show', () => {
  const house = load('flat-good');
  const plan = scoreHouse(house);
  assert.deepEqual(plan.scenarios.map((s) => s.id), [...IDS, 'dust_catchers', 'floor_legs', 'cabinets', 'hand_wash']);
  assert.deepEqual(plan.scenarios.filter((s) => s.assumed).map((s) => [s.id, s.points]), [['dust_catchers', 40], ['floor_legs', 40], ['cabinets', 40], ['hand_wash', 40]]);
  const earned = plan.scenarios.slice(0, 10).reduce((sum, s) => sum + s.points, 0);
  assert.equal(earned, 896);
  assert.equal(plan.total, Math.round((1000 * (896 + 160)) / 1400));
  assert.equal(plan.maxTotal, 1000);

  const level = house.levels[0], floor = level.rooms.filter((r) => !['yard', 'balcony'].includes(r.type)).reduce((sum, r) => sum + Math.abs(polygonArea(r.outline)), 0), volume = floor * (level.ceilingHeight ?? 2.6);
  // `dust`: open surfaces as a percentage of the floor; `storage`: the percentage of the home that is cabinets
  const measured = (dust, legs, storage = 4) => scoreHouse({ ...house, cabinets: [{ room: 'kitchen', at: [1, 1], size: [1, (storage / 100) * volume], bottom: 0, top: 1 }], cleaning: {
    dust: (dust / 100) * floor, surfaces: Array.from({ length: 12 }, () => ({ room: 'living', at: [1, 1], height: 0.7, area: 0.5 })), legs: Array.from({ length: legs }, () => ({ room: 'living', at: [1, 1], size: 0.05 })),
  } });
  const trip = measured(25, 5).scenarios.at(-1); // from the basin to the balcony
  assert.deepEqual([trip.id, trip.outcome, trip.measured.doors], ['hand_wash', 'BARELY', 2]);
  assert.equal(measured(25, 5).total, Math.round((1000 * (896 + 150 + 40 + trip.points)) / 1400));
  assert.ok(measured(25, 5, 6).total > measured(25, 5, 4).total);
  assert.ok(!measured(25, 5).scenarios.some((s) => s.assumed));
  assert.equal(measured(35, 40).total, Math.round((1000 * (896 + 120 + trip.points)) / 1400), 'the last BARELY is worth as much as not known');
  assert.ok(measured(90, 100).total < plan.total);
});

test('each demo flat lands in the one outcome it was designed for, in all ten scenarios', () => {
  for (const [name, outcome] of [['flat-good', 'GOOD'], ['flat-barely', 'BARELY'], ['flat-fail', 'FAIL']]) {
    const result = scoreHouse(load(name));
    for (const s of result.scenarios.slice(0, 10)) assert.equal(s.outcome, outcome, `${name} ${s.id}: ${JSON.stringify(s.measured).slice(0, 200)}`);
    for (const s of result.scenarios.slice(0, 10)) assert.ok(s.cues, `${name} ${s.id} has animation cues`);
  }
});

test('points stay inside the band of their outcome', () => {
  const bands = { FAIL: [0, 0.39], BARELY: [0.4, 0.69], GOOD: [0.7, 1], ASSUMED: [0.4, 0.4] };
  for (const name of ['flat-good', 'flat-barely', 'flat-fail']) {
    for (const s of scoreHouse(load(name)).scenarios) {
      const share = s.points / s.maxPoints, [lo, hi] = bands[s.outcome];
      assert.ok(share >= lo - 0.005 && share <= hi + 0.005, `${name} ${s.id}: ${s.points} of ${s.maxPoints} is outside the ${s.outcome} band`);
    }
  }
});

test('the measured numbers of the demo flats', () => {
  const m = (name, id) => scenario(scoreHouse(load(name)), id).measured;
  const near = (value, want, slack, what) => assert.ok(Math.abs(value - want) <= slack, `${what}: ${value}, expected about ${want}`);
  near(m('flat-good', 'fridge_delivery').spareCm, 35, 0.5, 'good refrigerator spare');
  near(m('flat-barely', 'fridge_delivery').spareCm, 5, 0.5, 'barely refrigerator spare');
  near(m('flat-fail', 'fridge_delivery').spareCm, -5, 0.5, 'fail refrigerator spare');
  assert.equal(m('flat-good', 'fridge_delivery').tightSpot.door, 'front');
  assert.equal(m('flat-barely', 'fridge_delivery').tightSpot.door, 'kitchen_door');
  assert.equal(m('flat-fail', 'fridge_delivery').tightSpot.door, 'kitchen_door');
  assert.equal(m('flat-good', 'dirty_legs').showerRoom, 'bath2');
  assert.equal(m('flat-fail', 'daylight').room, 'bed2');
  assert.equal(m('flat-good', 'sun').squareMeters, 0);
  near(m('flat-barely', 'sun').squareMeters, 3.6, 0.05, 'barely sun'); // 2.0 m x 1.2 m of west glass, times 1.5
  near(m('flat-fail', 'sun').squareMeters, 6.3, 0.05, 'fail sun'); // 3.6 + 1.5 m x 1.2 m x 1.5
  assert.deepEqual(m('flat-fail', 'laundry_trek').roomsCrossed, ['bed1', 'living']);
  assert.equal(m('flat-fail', 'laundry_trek').doors, 4);
  assert.match(m('flat-good', 'aircon').how, /stands in the balcony/);
  assert.match(m('flat-barely', 'aircon').how, /climbs through the window of "living" onto a ledge with a railing/);
  assert.match(m('flat-fail', 'aircon').how, /climb/);
});

test('east / west sun: turning the house turns the result', () => {
  // The borderline flat has a 2.0 m x 1.2 m living-room window on its left wall and two
  // 1.5 m x 1.2 m bedroom windows on its top wall.
  const house = load('flat-barely');
  const at = (north) => scenario(scoreHouse({ ...house, north }), 'sun').measured.squareMeters;
  assert.equal(at(0), 3.6); // north is up: the living-room window faces west (2.4 m2 x 1.5)
  assert.equal(at(180), 2.4); // south is up: the same window faces east
  assert.equal(at(90), 3.6); // east is up: the two bedroom windows face east (2 x 1.8 m2)
  assert.equal(at(270), 5.4); // west is up: they face west (2 x 1.8 m2 x 1.5)
  assert.equal(at(30), 1.8); // the living-room window is 30 degrees off west: it counts half
});

test('air-conditioner access: the same unit is fine on the ground', () => {
  const house = load('flat-fail');
  assert.equal(scenario(scoreHouse({ ...house, storey: 1 }), 'aircon').outcome, 'GOOD');
});

test('scoring the same house twice gives exactly the same result', () => {
  const house = load('flat-barely');
  assert.equal(JSON.stringify(scoreHouse(house)), JSON.stringify(scoreHouse(house)));
});

test('moving the whole house a few centimetres does not change any outcome', () => {
  for (const name of ['flat-good', 'flat-barely', 'flat-fail']) {
    const base = scoreHouse(load(name));
    for (const [dx, dy] of [[0.013, 0.027], [0.024, -0.011], [-0.037, 0.019]]) {
      const moved = scoreHouse(shifted(load(name), dx, dy));
      for (const id of IDS) assert.equal(scenario(moved, id).outcome, scenario(base, id).outcome, `${name} ${id} moved by ${dx}, ${dy}`);
      const drift = (id, key, slack) => {
        const a = scenario(base, id).measured[key], b = scenario(moved, id).measured[key];
        if (a === null || a === undefined) return;
        assert.ok(Math.abs(a - b) <= slack, `${name} ${id} ${key}: ${a} became ${b} when moved by ${dx}, ${dy}`);
      };
      drift('toilet_dash', 'seconds', 0.2);
      drift('dirty_legs', 'squareMeters', 0.3);
      drift('fridge_delivery', 'spareCm', 0.6);
      drift('mattress_delivery', 'spareCm', 3);
      drift('daylight', 'meters', 0.2);
      drift('sun', 'squareMeters', 0);
      drift('fumes', 'percent', 1.5);
      drift('laundry_trek', 'seconds', 0.3);
      drift('drying_sun', 'hours', 0.1);
    }
  }
});

test('a house with no toilet fails the toilet dash with a reason', () => {
  const house = load('flat-good');
  house.levels[0].fixtures = house.levels[0].fixtures.filter((f) => f.type !== 'toilet');
  const s = scenario(scoreHouse(house), 'toilet_dash');
  assert.equal(s.outcome, 'FAIL');
  assert.equal(s.points, 0);
  assert.match(s.measured.reason, /no toilet/);
});

test('sound: events are mixed into a track of the right length that is not silent', () => {
  const track = mixTrack([{ t: 0.1, name: 'bonk' }, { t: 0.5, name: 'roll', dur: 0.4 }, { t: 1.2, name: 'fail' }], 2.5);
  assert.equal(track.length, Math.ceil(2.5 * SAMPLE_RATE));
  const peak = track.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(peak > 0.2 && peak <= 0.9, `peak ${peak}`);
  assert.equal(track.slice(0, Math.floor(0.09 * SAMPLE_RATE)).reduce((m, v) => Math.max(m, Math.abs(v)), 0), 0, 'nothing plays before the first event');
  const wav = toWav(track);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  assert.equal(wav.length, 44 + track.length * 2);
  assert.throws(() => mixTrack([{ t: 0, name: 'kazoo' }], 1), /unknown sound/);
});

test('inside walls that run exactly through a line of grid points do not make a lit room dark', () => {
  // Two bedrooms, each with its own window, with the wall between them at every 5 cm in turn.
  for (const x of [5.0, 5.05, 5.1, 5.15]) {
    const house = load('flat-good');
    house.levels[0] = {
      id: 'main',
      rooms: [
        { id: 'living', type: 'living', outline: [[0, 0], [10, 0], [10, 4.05], [0, 4.05]] },
        { id: 'bed1', type: 'bedroom', outline: [[0, 4.05], [x, 4.05], [x, 8], [0, 8]] },
        { id: 'bed2', type: 'bedroom', outline: [[x, 4.05], [10, 4.05], [10, 8], [x, 8]] },
      ],
      doors: [
        { id: 'front', between: ['living', 'outside'], at: [1, 0], width: 0.9 },
        { id: 'd1', between: ['living', 'bed1'], at: [2, 4.05], width: 0.9 },
        { id: 'd2', between: ['living', 'bed2'], at: [8, 4.05], width: 0.9 },
      ],
      windows: [
        { room: 'living', at: [5, 0], width: 2 },
        { room: 'bed1', at: [2.5, 8], width: 1.5 },
        { room: 'bed2', at: [7.5, 8], width: 1.5 },
      ],
      fixtures: [],
    };
    house.entrance = 'front';
    const light = scenario(scoreHouse(house), 'daylight');
    assert.ok(light.measured.meters > 3 && light.measured.meters < 7, `wall at ${x}: ${JSON.stringify(light.measured)}`);
  }
});

test('air-conditioner access: a ledge without a railing fails, and an outside corridor is fine', () => {
  const access = (change) => {
    const house = load('flat-barely');
    Object.assign(house.levels[0].fixtures.find((f) => f.type === 'aircon_outdoor_unit'), change);
    assert.deepEqual(checkHouse(house).errors, []);
    return scenario(scoreHouse(house), 'aircon').outcome;
  };
  assert.equal(access({}), 'BARELY');
  assert.equal(access({ railing: false }), 'FAIL');
  assert.equal(access({ railing: false, mount: 'corridor' }), 'GOOD');
  assert.equal(access({ at: [-0.3, 7] }), 'FAIL', 'a railing does not help when no window opens onto the ledge');
});

test('cooking fumes that leave over a low yard wall still reach washing hung outside it', () => {
  const house = load('flat-good');
  house.entrance = 'front';
  house.levels[0] = {
    id: 'main',
    rooms: [
      { id: 'living', type: 'living', outline: [[0, 0], [5, 0], [5, 4], [0, 4]] },
      { id: 'kitchen', type: 'kitchen', outline: [[5, 0], [8, 0], [8, 4], [5, 4]] },
      { id: 'yard', type: 'yard', outline: [[8, 0], [9.5, 0], [9.5, 4], [8, 4]] },
    ],
    doors: [
      { id: 'front', between: ['living', 'outside'], at: [1, 0], width: 0.9 },
      { id: 'k', between: ['living', 'kitchen'], at: [5, 2], width: 0.9 },
      { id: 'y', between: ['kitchen', 'yard'], at: [8, 2], width: 0.9 },
    ],
    windows: [],
    fixtures: [
      { type: 'stove', room: 'kitchen', at: [7.6, 0.8], rotation: 270 },
      { type: 'drying_rack', room: 'outside', at: [9.85, 2], rotation: 90, size: [1.5, 0.45, 1.3] },
    ],
  };
  assert.deepEqual(checkHouse(house).errors, []);
  const near = scenario(scoreHouse(house), 'fumes');
  assert.equal(near.measured.through, 'low wall');
  assert.ok(near.measured.percent > 5, `${near.measured.percent}%`);
  // rods outside the far side of the home are out of the fumes' way
  house.levels[0].fixtures[1].at = [-0.4, 2];
  assert.equal(scenario(scoreHouse(house), 'fumes').measured.percent, 0);
});
